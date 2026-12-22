"""Offline, optional layout and region readings for an existing PDF draft. No approval or draft writes."""

from __future__ import annotations

# Isolated Python needs an explicit path for the sibling helpers.
# ruff: noqa: E402
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
import io
import json
import os
from pathlib import Path
import re
import sys
import threading
import xml.etree.ElementTree as ET

import fitz
from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from extract_pdf import page_numbers, read, write_json, slug
from pdf_gemini_review import (
    DEFAULT_DECISION_MODEL,
    DEFAULT_VISUAL_MODEL,
    audit_flags,
    audit_page,
    draft_fingerprint,
    draft_plain_text,
    load_api_key,
    needs_visual_reread,
    single_page_pdf_bytes,
    visual_read_page,
)
from pdf_source import atomic, sha256
from pdf_pixel_check import Reader, weights, fingerprint

for env in (
    "HF_HUB_OFFLINE",
    "TRANSFORMERS_OFFLINE",
    "HF_HUB_DISABLE_TELEMETRY",
    "HF_HUB_DISABLE_PROGRESS_BARS",
    "DO_NOT_TRACK",
):
    os.environ[env] = "1"


def focus_region(spec):
    try:
        n, coords = spec.split(":", 1)
        x, y, r, b = (float(v) for v in coords.split(","))
        if int(n) >= 1 and 0 <= x < r <= 1 and 0 <= y < b <= 1:
            return int(n), [x, y, r, b]
    except ValueError:
        pass
    raise argparse.ArgumentTypeError("Use PAGE:left,top,right,bottom with fractions inside 0..1")


def make_converter(device):
    from docling.document_converter import DocumentConverter, PdfFormatOption
    from docling.datamodel.base_models import InputFormat
    from docling.datamodel.pipeline_options import PdfPipelineOptions, TableFormerMode
    from docling.datamodel.accelerator_options import AcceleratorOptions, AcceleratorDevice

    opts = PdfPipelineOptions(
        do_ocr=False, do_table_structure=True, enable_remote_services=False, allow_external_plugins=False
    )
    opts.accelerator_options = AcceleratorOptions(device=AcceleratorDevice(device))
    opts.table_structure_options.mode = TableFormerMode.ACCURATE
    return DocumentConverter(
        allowed_formats=[InputFormat.PDF],
        format_options={InputFormat.PDF: PdfFormatOption(pipeline_options=opts)},
    )


def layout_groups(doc, index):
    """Preserve the model's reading order, including associations between captions and art."""
    size = doc.pages[index].size
    groups = []
    for item, _ in doc.iterate_items(page_no=index):
        prov = next((p for p in item.prov if p.page_no == index), None)
        if prov is None:
            continue
        box = prov.bbox.to_top_left_origin(page_height=size.height)
        x, y, r, b = [
            round(min(1, max(0, a / d)), 6)
            for a, d in zip((box.l, box.t, box.r, box.b), (size.width, size.height) * 2)
        ]
        if x >= r or y >= b:
            continue
        kind = item.label.value
        obj = dict(kind=kind, box=[x, y, r, b], text=getattr(item, "text", ""))
        if (
            kind in ("table", "document_index")
            and hasattr(item, "data")
            and hasattr(item.data, "table_cells")
        ):
            # A spanned cell appears once, even when it covers many source columns.
            data = item.data
            obj["shape"] = [data.num_rows, data.num_cols]
            obj["cells"] = [
                [c.start_row_offset_idx, c.start_col_offset_idx, c.row_span, c.col_span, c.text]
                for c in data.table_cells
            ]
        if getattr(item, "captions", None):
            obj["captions"] = [ref.resolve(doc).text for ref in item.captions]
        groups.append(obj)
    return groups


def docling_batch(converter, source, pages):
    from docling_core.types.io import DocumentStream
    from docling.datamodel.base_models import ConversionStatus

    with fitz.open() as part:
        for num in pages:
            part.insert_pdf(source, from_page=num - 1, to_page=num - 1, links=False, annots=False)
        stream = DocumentStream(name="sample.pdf", stream=io.BytesIO(part.tobytes()))
    result = converter.convert(stream)
    if result.status != ConversionStatus.SUCCESS or len(result.document.pages) != len(pages):
        raise RuntimeError(f"Docling returned {result.status} for {len(pages)} pages")
    return {n: layout_groups(result.document, i) for i, n in enumerate(pages, 1)}


def chandra_model():
    from huggingface_hub import snapshot_download
    import torch

    if not torch.cuda.is_available():
        raise ValueError("Region review needs a local CUDA GPU. Layout review also runs on CPU.")
    path = snapshot_download(repo_id="datalab-to/chandra-ocr-2", local_files_only=True)
    os.environ["MODEL_CHECKPOINT"] = path
    os.environ["TORCH_DEVICE"] = "cuda"
    from chandra.model.hf import load_model

    model = load_model()
    model.generation_config.do_sample = False
    return model


def parse_region(raw, box):
    """Extract plain text and cell coordinates only. Never execute or insert generated HTML."""
    from bs4 import BeautifulSoup

    soup = BeautifulSoup(raw, "html.parser")
    blocks = []
    left, top, right, bottom = box
    for div in soup.select("div[data-bbox]"):
        values = div.get("data-bbox", "").split()
        if len(values) != 4 or not all(v.isdecimal() and len(v) <= 4 for v in values):
            raise ValueError("Invalid region coordinates. Use a narrower crop.")
        x, y, r, b = (int(v) / 1000 for v in values)
        if not (0 <= x < r <= 1 and 0 <= y < b <= 1):
            raise ValueError("Region extends beyond the crop.")
        bb = [
            round(offset + q * (end - offset), 6)
            for q, offset, end in ((x, left, right), (y, top, bottom), (r, left, right), (b, top, bottom))
        ]
        obj = dict(
            kind=div.get("data-label", "text").lower().replace("-", "_"),
            box=bb,
            text=div.get_text(" ", strip=True),
        )
        rows = div.select("tr")
        if rows:
            cells = []
            used = set()
            for i, row in enumerate(rows):
                j = 0
                for c in row.find_all(["td", "th"], recursive=False):
                    while (i, j) in used:
                        j += 1
                    rs, cs = (int(c.get(a, 1)) for a in ("rowspan", "colspan"))
                    if not (1 <= rs <= len(rows) - i and 1 <= cs <= 128 and j + cs <= 128):
                        raise ValueError("Invalid table span in region reading")
                    cells.append([i, j, rs, cs, c.get_text(" ", strip=True)])
                    used.update((ri, ci) for ri in range(i, i + rs) for ci in range(j, j + cs))
                    j += cs
            if not cells:
                raise ValueError("No cells recovered in region table")
            obj.update(
                kind="table",
                cells=cells,
                shape=[len(rows), max(j + cs for i, j, rs, cs, t in cells)],
                text="",
            )
        blocks.append(obj)
    if not blocks or not raw.strip().endswith("</div>"):
        raise ValueError("Incomplete reading. Try a narrower crop.")
    return blocks


def read_region(model, page, box):
    from chandra.model.hf import generate_hf
    from chandra.model.schema import BatchInputItem

    dims = (page.rect.width, page.rect.height) * 2
    rect = fitz.Rect(*(a * b for a, b in zip(box, dims)))
    scale = min(4.0, 2250 / max(rect.width, rect.height))
    pix = page.get_pixmap(
        matrix=fitz.Matrix(scale, scale), clip=rect, alpha=False, annots=False, colorspace=fitz.csRGB
    )
    image = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
    result = generate_hf(
        [BatchInputItem(image=image, prompt_type="ocr_layout")], model, max_output_tokens=3400
    )[0]
    if result.error or result.token_count >= 3400:
        raise ValueError("Incomplete model reading. Try a smaller region.")
    return parse_region(result.raw, box)


def prepare(args):
    root = args.out.resolve()
    drafts = args.drafts.resolve()
    inp = args.pdf.resolve()
    if root.is_relative_to(HERE.parents[2]) or root.is_relative_to(drafts) or inp.is_relative_to(root):
        raise ValueError("Use a separate, dedicated review directory outside the draft and project.")
    pdfs = (
        sorted(
            (p for p in inp.iterdir() if p.suffix.lower() == ".pdf" and p.is_file()),
            key=lambda p: p.name.casefold(),
        )
        if inp.is_dir()
        else [inp]
    )
    if not pdfs or any(not p.is_file() or p.suffix.lower() != ".pdf" for p in pdfs):
        raise ValueError("No PDF inputs.")
    if args.focus and (len(pdfs) != 1 or args.pages):
        raise ValueError("Use --focus on one PDF without --pages. Each region includes its page number.")
    books = []
    for pdf in pdfs:
        name = slug(pdf)
        proof = drafts / name / "proofing"
        source = read(proof / "source.json")
        if source["filename"] != pdf.name or source["sha256"] != sha256(pdf):
            raise ValueError(f"{pdf.name} differs from the draft. Keep editions separate.")
        pages = (
            sorted(set(n for n, box in args.focus))
            if args.focus
            else page_numbers(args.pages, source["pages"])
        )
        if any(n > source["pages"] or not (proof / "data" / f"p{n:04d}.json").is_file() for n in pages):
            raise ValueError(f"Missing extraction pages for {pdf.name}. Complete extraction first.")
        books.append((pdf, name, source, pages))
    if len({b[1] for b in books}) != len(books):
        raise ValueError("Conflicting book keys.")
    marker = root / "model-review.json"
    identity = {"schema": 1, "books": {name: source["sha256"] for _, name, source, _ in books}}
    if marker.exists():
        previous = read(marker)
        if previous.get("schema") != 1 or any(
            previous.get("books", {}).get(n) != h for n, h in identity["books"].items()
        ):
            raise ValueError("Review folder belongs to different sources. Choose a new folder.")
    else:
        if root.exists() and any(root.iterdir()):
            raise ValueError("Refusing to overwrite an unrelated directory.")
        write_json(marker, identity)
    return root, drafts, books


def check_numbers(root, drafts, books, mode):
    if mode == "off":
        return
    paths = weights()
    reader = None
    for pdf, name, source, pages in books:
        tasks = []
        for n in pages:
            key = f"p{n:04d}.json"
            differences = read(drafts / name / "proofing" / "data" / key)["differences"]
            if not differences:
                continue
            cache = root / name / "numbers" / key
            sig = fingerprint(differences)
            if cache.is_file() and read(cache).get("fingerprint") == sig:
                continue
            tasks.append((n, cache, sig, differences))
        if not tasks:
            continue
        if not paths:
            message = "Pixel cross-check needs local PP-OCRv4 recognition weights and ONNX Runtime."
            if mode == "required":
                raise ValueError(message)
            print(message + " Running layout only.")
            return
        if reader is None:
            reader = Reader(paths)
        print(f"{name} | checking {sum(len(t[3]) for t in tasks)} numeric differences", flush=True)
        with fitz.open(pdf) as doc:
            for i, (n, cache, sig, differences) in enumerate(tasks, 1):
                items = reader.check(doc[n - 1], differences)
                write_json(cache, dict(page=n, fingerprint=sig, engine="PP-OCRv4", checks=items))
                if i % 25 == 0 or i == len(tasks):
                    print(f"  {i}/{len(tasks)} pages", flush=True)


def run_gemini_review(
    root, drafts, books, mode, decision_model, visual_model, api_key, workers, failed
):
    if mode == "off":
        return
    key, _ = load_api_key(api_key)
    if not key:
        raise ValueError(
            "Gemini API key not configured. Set GEMINI_API_KEY or save a key in Extract-PDF.cmd -> API key."
        )
    max_workers = max(1, min(8, int(workers or 1)))
    for pdf, name, source, pages in books:
        out_dir = root / name / "gemini"
        todo = []
        with fitz.open(pdf) as doc:
            for n in pages:
                key_name = f"p{n:04d}.json"
                draft = read(drafts / name / "proofing" / "data" / key_name)
                sig = draft_fingerprint(draft)
                cache = out_dir / key_name
                existing = read(cache) if cache.is_file() else {}
                have_audit = (
                    existing.get("fingerprint") == sig
                    and isinstance(existing.get("audit"), dict)
                    and existing["audit"].get("model") == decision_model
                )
                have_visual = (
                    existing.get("fingerprint") == sig
                    and isinstance(existing.get("visual"), dict)
                    and existing["visual"].get("model") == visual_model
                )
                want_visual_now = mode == "visual-all" or (
                    mode == "visual" and have_audit and needs_visual_reread(existing.get("audit"))
                )
                if have_audit and (mode == "audit" or not want_visual_now or have_visual):
                    continue
                todo.append(
                    (
                        n,
                        cache,
                        sig,
                        single_page_pdf_bytes(doc, n),
                        draft_plain_text(draft),
                        existing if existing.get("fingerprint") == sig else {},
                        have_audit,
                        have_visual,
                    )
                )
        print(f"{name} | Gemini ({mode}): {len(todo)} page(s) to evaluate", flush=True)
        if not todo:
            continue

        visual_gate = threading.Semaphore(2)

        def process_one(item):
            n, cache, sig, pdf_bytes, draft_text, existing, have_audit, have_visual = item
            record = {
                "page": n,
                "engine": "Gemini",
                "fingerprint": sig,
            }
            if have_audit:
                record["audit"] = existing["audit"]
            else:
                record["audit"] = audit_page(pdf_bytes, draft_text, key, model=decision_model)
                write_json(cache, record)
            run_visual = mode == "visual-all" or (
                mode == "visual" and needs_visual_reread(record["audit"])
            )
            if run_visual:
                if have_visual:
                    record["visual"] = existing["visual"]
                else:
                    with visual_gate:
                        record["visual"] = visual_read_page(pdf_bytes, key, model=visual_model)
            elif "visual" in existing:
                record["visual"] = existing["visual"]
            write_json(cache, record)
            return n, record

        done = 0
        with ThreadPoolExecutor(max_workers=max_workers) as pool:
            futures = {pool.submit(process_one, item): item[0] for item in todo}
            for fut in as_completed(futures):
                n = futures[fut]
                try:
                    _, rec = fut.result()
                    done += 1
                    fid = rec["audit"].get("fidelityScore", 0.0)
                    vis = " + visual" if "visual" in rec else ""
                    print(
                        f"  Gemini {done}/{len(todo)} · p.{n} fidelity={fid:.2f}/3{vis}",
                        flush=True,
                    )
                except Exception as exc:
                    failed.append((name, n, f"Gemini: {exc}"))
                    print(f"  Gemini p.{n} failed: {exc}", file=sys.stderr, flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", type=Path)
    parser.add_argument(
        "--drafts", type=Path, required=True, help="Extractor output containing extraction.json"
    )
    parser.add_argument("--out", type=Path, required=True, help="Separate private model review directory")
    parser.add_argument("--pages", help="One-based page numbers and ranges (default all)")
    parser.add_argument(
        "--focus",
        type=focus_region,
        action="append",
        default=[],
        help="Read a difficult region with Chandra. PAGE:left,top,right,bottom. Repeat as needed.",
    )
    parser.add_argument("--device", choices=["auto", "cpu", "cuda"], default="auto")
    parser.add_argument(
        "--numbers",
        choices=["auto", "off", "required"],
        default="auto",
        help="Cross-check existing numeric differences with a separate local recognizer",
    )
    parser.add_argument(
        "--gemini",
        choices=["off", "audit", "visual", "visual-all"],
        default="off",
        help="Optional cloud cross-check via Google Gemini Decision 2 (and optional Flash visual re-read)",
    )
    parser.add_argument(
        "--gemini-model",
        default=DEFAULT_DECISION_MODEL,
        help="Gemini Decisions API model ID (default: gemini-decision-2)",
    )
    parser.add_argument(
        "--gemini-visual-model",
        default=DEFAULT_VISUAL_MODEL,
        help="Gemini model ID for visual page re-reads in --gemini visual/visual-all modes",
    )
    parser.add_argument("--gemini-key", default=None, help="Optional Gemini API key override")
    parser.add_argument(
        "--gemini-workers",
        type=int,
        default=4,
        help="Concurrent Gemini page requests (1-8, default 4)",
    )
    parser.add_argument(
        "--skip-local",
        action="store_true",
        help="Skip local Docling layout pass (for Gemini-only runs without local model weights)",
    )
    args = parser.parse_args()
    root, drafts, books = prepare(args)
    if not args.focus and not args.skip_local:
        check_numbers(root, drafts, books, args.numbers)
    model = None
    failed = []
    if not args.skip_local or args.focus:
        for pdf, name, source, pages in books:
            folder = root / name
            jobs = []
            if args.focus:
                for n, box in args.focus:
                    path = folder / f"p{n:04d}-{'_'.join(str(v) for v in box)}.json"
                    if not path.exists():
                        jobs.append((n, box, path))
            else:
                jobs = [n for n in pages if not (folder / f"p{n:04d}.json").exists()]
            print(f"{name} | {len(jobs)} new readings", flush=True)
            if not jobs:
                continue
            if model is None:
                model = chandra_model() if args.focus else make_converter(args.device)
            with fitz.open(pdf) as doc:
                if args.focus:
                    for n, box, path in jobs:
                        try:
                            groups = read_region(model, doc[n - 1], box)
                            write_json(path, dict(page=n, engine="Chandra", region=box, blocks=groups))
                            print(f"  p.{n} {box} {len(groups)} blocks", flush=True)
                        except Exception as exc:
                            failed.append((name, n, str(exc)))
                else:
                    for start in range(0, len(jobs), 8):
                        batch = jobs[start : start + 8]
                        try:
                            readings = docling_batch(model, doc, batch)
                        except Exception as exc:
                            failed.append((name, batch, str(exc)))
                            print(f"  {batch} failed: {exc}", file=sys.stderr, flush=True)
                            continue
                        for n, groups in readings.items():
                            write_json(
                                folder / f"p{n:04d}.json", dict(page=n, engine="Docling", blocks=groups)
                            )
                        print(f"  {min(start + 8, len(jobs))}/{len(jobs)}", flush=True)
    if args.gemini != "off":
        run_gemini_review(
            root,
            drafts,
            books,
            args.gemini,
            args.gemini_model,
            args.gemini_visual_model,
            args.gemini_key,
            args.gemini_workers,
            failed,
        )
    publish(root, drafts)
    if failed:
        print(f"{len(failed)} incomplete jobs. First failure: {failed[0]}", file=sys.stderr)
    return int(bool(failed))


def table_comparison(group, blocks):
    """Compare shapes at the same location. Never assume overlapping tables have identical scope."""
    x, y, r, b = group["box"]
    aligned = []
    for block in blocks:
        if block["kind"] != "table":
            continue
        u, v, w, h = block["box"]
        overlap = max(0, min(r, w) - max(x, u)) * max(0, min(b, h) - max(y, v))
        smaller = min((r - x) * (b - y), (w - u) * (h - v))
        if smaller > 0 and overlap / smaller >= 0.6:
            aligned.append([len(block["cells"]), max((len(row) for row in block["cells"]), default=0)])
    return aligned


def summarize_page(drafts, name, folder, number, paths):
    key = f"p{number:04d}"
    proof = drafts / name / "proofing"
    draft = read(proof / "data" / (key + ".json"))
    preview = proof / "scans" / (key + ".webp")
    if not preview.is_file() or draft["page"] != number:
        raise ValueError(f"Missing or invalid reference for {name}/{key}")
    layout = None
    regions = []
    for path in paths:
        job = read(path)
        if job["page"] != number:
            raise ValueError(f"Page identity mismatch in {path.name}")
        if job["engine"] == "Chandra":
            regions.append(job)
        else:
            layout = job["blocks"]
    focused = [g for r in regions for g in r["blocks"]]
    counts = Counter(b["kind"] for b in layout or [])
    flags = []
    mismatches = []
    gemini_audit = None
    gemini_visual = []
    gemini_visual_model = None
    gemini_path = folder / "gemini" / (key + ".json")
    if gemini_path.is_file():
        grec = read(gemini_path)
        if grec.get("page") != number:
            raise ValueError(f"Page identity mismatch in {gemini_path.name}")
        if isinstance(grec.get("audit"), dict):
            gemini_audit = grec["audit"]
        if isinstance(grec.get("visual"), dict):
            gemini_visual = grec["visual"].get("blocks") or []
            gemini_visual_model = grec["visual"].get("model")
    for origin, groups in (("Docling", layout or []), ("Chandra", focused), ("Gemini", gemini_visual)):
        for g in groups:
            if g["kind"] == "table" and "shape" in g:
                matched = table_comparison(g, draft["blocks"])
                g["draftShapes"] = matched
                if matched != [g["shape"]]:
                    mismatches.append(
                        dict(engine=origin, box=g["box"], shape=g["shape"], draftShapes=matched)
                    )
    if mismatches:
        flags.append("Table shapes differ")
    if layout is not None and counts["table"] != draft["tables"]:
        flags.append("Table counts differ")
    if (
        draft["tables"]
        or counts["table"]
        or any(g["kind"] == "table" for region in regions for g in region["blocks"])
        or any(g["kind"] == "table" for g in gemini_visual)
    ):
        flags.append("Tables")
    if counts["picture"] or counts["caption"]:
        flags.append("Pictures or captions")
    if draft["differences"]:
        flags.append("Numeric checks")
    numbers = []
    evidence = folder / "numbers" / (key + ".json")
    if evidence.exists():
        check = read(evidence)
        if check.get("fingerprint") == fingerprint(draft["differences"]) and check["page"] == number:
            numbers = check["checks"]
    split = Counter(v["status"] for v in numbers)
    flags.extend(split.keys())
    if gemini_audit:
        flags.extend(audit_flags(gemini_audit))
    if gemini_visual:
        flags.append("Gemini visual")
    if not layout and not gemini_audit and not gemini_visual:
        flags.append("No layout blocks")
    if regions:
        flags.append("Focused readings")
    summary = dict(
        page=number,
        flags=flags,
        files=[name + "/" + p.name for p in paths],
        comparisons=dict(split),
        shapeDifferences=mismatches,
        counts=dict(counts),
        draftTables=draft["tables"],
        numericChecks=len(draft["differences"]),
        focusedTables=sum(g["kind"] == "table" for r in regions for g in r["blocks"]),
    )
    if numbers:
        summary["files"].append(name + "/numbers/" + key + ".json")
    if gemini_path.is_file():
        summary["files"].append(name + "/gemini/" + key + ".json")
        summary["gemini"] = {
            "category": gemini_audit.get("category") if gemini_audit else None,
            "fidelityScore": gemini_audit.get("fidelityScore") if gemini_audit else None,
            "checks": gemini_audit.get("checks") if gemini_audit else None,
            "visualBlocks": len(gemini_visual),
            "visualModel": gemini_visual_model,
        }
    # Build a safe text-only view of the extraction snapshot. Do not load user edits as HTML.
    original = []
    for block in draft["blocks"]:
        b = dict(kind=block["kind"], box=block["box"], text="")
        if "cells" in block:
            b["cells"] = [[i, j, 1, 1, v] for i, row in enumerate(block["cells"]) for j, v in enumerate(row)]
        elif b["kind"] != "image":
            b["text"] = "".join(ET.fromstring(block["html"]).itertext())
        original.append(b)
    return summary, dict(
        **summary,
        preview=preview.as_uri(),
        layout=layout or [],
        original=original,
        focused=focused,
        numbers=numbers,
        geminiAudit=gemini_audit,
        geminiVisual=gemini_visual,
    )


def publish(root, drafts):
    marker = read(root / "model-review.json")
    out = []
    report = []
    for name, digest in marker["books"].items():
        if not re.fullmatch(r"[a-z0-9-]+", name):
            raise ValueError("Invalid book key")
        source = read(drafts / name / "proofing" / "source.json")
        if digest != source["sha256"]:
            raise ValueError("Review folder belongs to different sources.")
        folder = root / name
        by_page = {}
        for path in sorted(folder.glob("p*.json")):
            match = re.fullmatch(r"p(\d+)(?:-[\d.e+_-]+)?\.json", path.name)
            if match:
                by_page.setdefault(int(match[1]), []).append(path)
        gemini_dir = folder / "gemini"
        if gemini_dir.is_dir():
            for path in sorted(gemini_dir.glob("p*.json")):
                match = re.fullmatch(r"p(\d+)\.json", path.name)
                if match:
                    by_page.setdefault(int(match[1]), [])
        pages = []
        summary = []
        for n, paths in sorted(by_page.items()):
            desc, info = summarize_page(drafts, name, folder, n, paths)
            pages.append(info)
            summary.append(desc)
        report.append(dict(folder=name, sha256=digest, total=source["pages"], pages=summary))
        if pages:
            out.append(dict(folder=name, title=source["title"], pages=pages))
    if not out:
        raise ValueError("No successful model readings to display.")
    tpl = (HERE / "model_review.html").read_text(encoding="utf8")
    json_data = json.dumps(out, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
    data = json_data.replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")
    write_json(root / "review-index.json", dict(status="unverified", books=report))
    atomic(root / "index.html", tpl.replace("/*READINGS*/[]", data))
    print(f"Offline comparison: {root / 'index.html'}")


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (ImportError, OSError, ValueError, RuntimeError) as exc:
        sys.exit(f"Offline review unavailable: {exc}")
