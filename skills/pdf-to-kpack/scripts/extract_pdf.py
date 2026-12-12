"""Create private, resumable MVTT book drafts and an offline comparison viewer.

Example: python -I extract_pdf.py "D:/MyBooks" --out "D:/MyProofs" --ocr compare
This extracts and lays out text. It never certifies a page or creates playable rules.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import gzip
import io
import json
import os
from pathlib import Path
import re
import sys
import traceback
import xml.etree.ElementTree as ET
from concurrent.futures import ProcessPoolExecutor, as_completed

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))  # Also support python -I, with no user-site packages.
try:
    import fitz
    from PIL import Image
    from pdf_layout import analysis_raster, area, layout, reading_order
    from pdf_terms import term_data
    from pdf_source import (
        atomic,
        clean,
        needs_ocr,
        number_differences,
        recognize,
        render,
        sha256,
        source_words,
        tesseract,
    )
except ImportError as exc:
    raise SystemExit(
        f"{exc}. Install PyMuPDF, Pillow, numpy and opencv-python-headless in the active environment."
    )

SCHEMA = 1


def dumps(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, obj):
    atomic(path, json.dumps(obj, indent=2, ensure_ascii=False, allow_nan=False) + "\n")


def once(path, data):
    """Never replace a human-edited or pre-existing draft, even on resume."""
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.exists():
        atomic(path, data)


def slug(path):
    name = re.sub(r"[^a-z0-9]+", "-", path.stem.lower()).strip("-")[:80]
    if not name or re.fullmatch(r"con|prn|aux|nul|com\d|lpt\d", name):
        name = "book-" + hashlib.sha256(path.name.encode()).hexdigest()[:10]
    return name


def page_numbers(selection, total):
    if not selection:
        return list(range(1, total + 1))
    result = set()
    for part in selection.split(","):
        m = re.fullmatch(r"(\d+)(?:-(\d+))?", part.strip())
        if not m:
            raise ValueError("Use one-based page numbers, e.g. --pages 1,3-9")
        a, b = int(m[1]), int(m[2] or m[1])
        if not 1 <= a <= b <= total:
            raise ValueError(f"Page selection {part} is outside 1-{total} or reversed")
        result.update(range(a, b + 1))
    return sorted(result)


def webp(im, quality=88):
    buf = io.BytesIO()
    im.save(buf, "WEBP", quality=quality, method=3)
    return buf.getvalue()


def repeated_margins(doc):
    counts = {}
    for page in doc:
        seen = set()
        for x, y, r, b, value, *_ in page.get_text(
            "blocks", flags=fitz.TEXTFLAGS_BLOCKS & ~fitz.TEXT_PRESERVE_IMAGES
        ):
            rect = fitz.Rect(x, y, r, b) * page.rotation_matrix
            if rect.y1 < page.rect.height * 0.052 or rect.y0 > page.rect.height * 0.955:
                key = margin_key(value)
                if 4 <= len(key) <= 110:
                    seen.add(key)
        for key in seen:
            counts[key] = counts.get(key, 0) + 1
    return sorted(k for k, v in counts.items() if v >= max(3, len(doc) * 0.28))


def margin_key(value):
    return re.sub(r"\d+", "#", re.sub(r"\s+", " ", value.strip().casefold()))


def split_margins(words, repeated):
    groups = {}
    for w in words:
        if w.b < 0.058 or w.y > 0.946:
            groups.setdefault(w.line, []).append(w)
    remove = set()
    for group in groups.values():
        t = " ".join(w.text for w in group)
        if (
            margin_key(t) in repeated
            or re.fullmatch(r"[-–— ]*\d{1,4}[-–— ]*", t)
            or (group[0].y > 0.982 and len(group) <= 10)
        ):
            remove.update(group)
    return [w for w in words if w not in remove], [w.text for w in words if w in remove]


def masked_art(page, box):
    """Recover the original transparent image when text wraps into its empty corners."""
    if page.rotation:
        return None
    masks = {x[0]: x[1] for x in page.get_images() if x[1]}
    if not masks:
        return None
    from pdf_source import display_box

    matches = [
        i
        for i in page.get_image_info(xrefs=True)
        if i["xref"] in masks and tuple(box) == display_box(page, i["bbox"])
    ]
    if len(matches) != 1:
        return None
    info = matches[0]
    a, b, c, d, _, _ = info["transform"]
    if b or c or a <= 0 or d <= 0 or info["width"] * info["height"] > 24000000:
        return None
    try:
        ref = info["xref"]
        src = fitz.Pixmap(page.parent, ref)
        if src.alpha:
            src = fitz.Pixmap(src, 0)
        if not src.colorspace or src.colorspace.name != "DeviceRGB":
            src = fitz.Pixmap(fitz.csRGB, src)
        mask = fitz.Pixmap(page.parent, masks[ref])
        if mask.n != 1 or (mask.width, mask.height) != (src.width, src.height):
            return None
        result = Image.frombytes("RGB", (src.width, src.height), src.samples)
        result.putalpha(Image.frombytes("L", result.size, mask.samples))
        return result
    except (ValueError, RuntimeError):
        return None


def page_draft(page, directory, opts):
    num = page.number + 1
    key = f"p{num:04d}"
    proof = directory / "proofing"
    work = directory / "work"
    words, images, layer, hidden = source_words(page)
    mode = opts["ocr"]
    messages = []
    differences = []
    chosen = "PDF"
    before = len(words)
    sparse = needs_ocr(words, layer)
    # Preserve the pre-filter geometry to locate a dropped token or investigate OCR discrepancies.
    original_words = words
    if mode == "always" or (
        mode != "never" and (sparse or (mode == "compare" and layer in ("hidden OCR", "mixed")))
    ):
        ocr = recognize(page, proof / "ocr" / opts["sha256"], opts["dpi"], opts["lang"], opts["tesseract"])
        bad_text = sum("\ufffd" in w.text for w in words) > 0.03 * len(words)
        if mode == "always" or (sparse and (len(ocr) > len(words) or not words or bad_text)):
            if ocr:
                words = ocr
                chosen = "Tesseract"
            else:
                messages.append("OCR found no text")
        elif ocr:
            chosen = "PDF + OCR check"
            differences = number_differences(words, ocr)
        else:
            messages.append("OCR comparison unavailable")
    word_path = f"proofing/words/{key}.json.gz"
    atomic(
        directory / word_path,
        gzip.compress(dumps([[*w.box, w.text, *w.line] for w in original_words]).encode("utf-8"), mtime=0),
    )
    words, removed = split_margins(words, opts["margins"])
    image = render(page, opts["preview_dpi"])
    ink = analysis_raster(image)
    blocks, cuts, frames, art = layout(words, ink, images, opts["columns"])
    preview = f"proofing/scans/{key}.webp"
    atomic(directory / preview, webp(image))
    assets = [word_path]
    if not words:
        # An image-only draft stays visibly flagged. Never mark it as a reviewed facsimile.
        target = f"images/{key}-unresolved.webp"
        once(work / target, webp(image, 94))
        blocks.append(
            {
                "kind": "image",
                "box": (0, 0, 1, 1),
                "html": f"<!-- image: {target} -->",
                "src": "work/" + target,
            }
        )
        assets.append("work/" + target)
        art = []
        messages.append("No text recovered")
    for i, item in enumerate(art, 1):
        box = item["box"]
        auto = not item["intersectsWords"] and area(box) > 0.012
        name = f"{key}-art-{i:02d}.webp"
        target = ("work/images/" if auto else "proofing/art/") + name
        rect = fitz.Rect(*(v * d for v, d in zip(box, (page.rect.width, page.rect.height) * 2)))
        scale = min(3.0, 3200 / max(1, rect.width, rect.height))
        crop = masked_art(page, box) if item["kind"] == "embedded" else None
        if crop is None:
            pix = page.get_pixmap(
                matrix=fitz.Matrix(scale, scale), clip=rect, alpha=False, annots=False, colorspace=fitz.csRGB
            )
            crop = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
        else:
            item["originalMask"] = True
        once(directory / target, webp(crop, 94))
        item.update(src=target, placed=auto)
        assets.append(target)
        if auto:
            blocks.append(
                {"kind": "image", "box": box, "html": f"<!-- image: images/{name} -->", "src": target}
            )
    blocks = reading_order(blocks, cuts)
    html = "\n".join(b["html"] for b in blocks) + "\n"
    ET.fromstring("<root>" + html + "</root>")
    path = f"work/pages/{key}.html"
    once(directory / path, html)
    if len(words) < 20:
        messages.append("Sparse text")
    if differences:
        messages.append("Check numbers")
        if any(v["kind"] == "dice" for v in differences):
            messages.append("Check dice")
    if frames:
        messages.append("Check frames")
    if art:
        messages.append("Check art")
    tables = [b for b in blocks if b["kind"] == "table"]
    if tables:
        messages.append("Check tables")
    suspect = [
        {"text": w.text, "box": w.box, "confidence": w.confidence}
        for w in words
        if (w.confidence is not None and w.confidence < 55) or re.search("[\ufffd\ue000-\uf8ff]", w.text)
    ]
    if suspect:
        messages.append("Uncertain text")
    if any(re.search(r"\w[-\u00ad] [a-z]", b["html"]) for b in blocks):
        messages.append("Check hyphens")
    if page.rotation:
        messages.append("Rotated page")
    if layer in ("hidden OCR", "mixed") and chosen == "PDF":
        messages.append("Embedded OCR")
    headings = [ET.fromstring(b["html"]).text for b in blocks if b["kind"] == "heading"]
    title = opts["titles"].get(num) or (headings[0] if headings else "") or f"Page {num}"
    for b in blocks:
        b["box"] = list(map(float, b["box"]))
    audit = {
        "page": num,
        "key": key,
        "title": title[:120],
        "layer": layer,
        "hiddenRatio": hidden,
        "method": chosen,
        "pdfWords": before,
        "words": len(words),
        "gutters": cuts,
        "rotation": page.rotation,
        "frames": frames,
        "art": art,
        "tables": len(tables),
        "flags": messages,
        "differences": differences,
        "suspect": suspect,
        "excludedMargins": removed,
        "blocks": blocks,
        "preview": preview,
        "path": path,
        "draftHash": hashlib.sha256(html.encode()).hexdigest(),
        "assets": assets,
    }
    write_json(proof / "data" / f"{key}.json", audit)
    return num


def extract_batch(task):
    pdf, directory, opts, nums = task
    errors = {}
    with fitz.open(pdf) as doc:
        for n in nums:
            try:
                page_draft(doc[n - 1], directory, opts)
            except Exception:
                errors[str(n)] = traceback.format_exc(limit=5)
    return errors


def digest(data):
    return hashlib.sha256(data.encode("utf-8")).hexdigest()


def managed(path, data, previous, proof):
    """Keep a human revision and put the new proposal in proofing if they differ."""
    if path.exists() and sha256(path) != previous and sha256(path) != digest(data):
        atomic(proof / ("proposed-" + path.name), data)
        print(f"  Preserved edited {path.name}. See proofing/proposed-{path.name}.", flush=True)
        return previous
    atomic(path, data)
    return digest(data)


def summarize(directory, source, errors):
    proof = directory / "proofing"
    work = directory / "work"
    work.mkdir(exist_ok=True)
    pages = []
    for file in sorted((proof / "data").glob("p*.json")):
        row = read(file)
        if str(row["page"]) in errors:
            continue
        row["edited"] = sha256(directory / row["path"]) != row["draftHash"]
        pages.append(row)
    pages.sort(key=lambda r: r["page"])
    ledger = io.StringIO(newline="")
    writer = csv.writer(ledger, lineterminator="\n")
    writer.writerow("pdf_page printed_folio section pack_record content checked notes".split())
    page_map = {p["page"]: p for p in pages}
    entries = []
    for n in range(1, source["pages"] + 1):
        p = page_map.get(n)
        if p is None:
            writer.writerow([n, "", "", "", "", "", "unprocessed"])
            continue
        entries.append(
            {"key": p["key"], "file": p["path"].removeprefix("work/"), "name": p["title"], "visibility": "gm"}
        )
        writer.writerow(
            [
                n,
                "",
                "",
                "reference.refmanualdata." + p["key"],
                "reflowed" if p["words"] else "",
                "",
                "draft / " + p["method"],
            ]
        )
    index = {"chapters": [{"name": source["title"], "sections": [{"name": "Pages", "pages": entries}]}]}
    statefile = proof / "generated.json"
    state = read(statefile) if statefile.exists() else {}
    for name, data in [
        ("ledger.csv", ledger.getvalue()),
        ("book-index.json", json.dumps(index, ensure_ascii=False, indent=2) + "\n"),
    ]:
        state[name] = managed(work / name, data, state.get(name), proof)
    write_json(statefile, state)
    keys = "page title layer method hiddenRatio words tables flags edited path preview".split()
    report = {
        "source": source,
        "status": "draft",
        "extracted": len(pages),
        "errors": errors,
        "pages": [{k: p[k] for k in keys} for p in pages],
    }
    write_json(proof / "report.json", report)
    print(
        f"  {len(pages)}/{source['pages']} drafts, {sum(p['words'] for p in pages):,} words, "
        f"{sum(p['tables'] for p in pages)} table candidates, {sum(len(p['art']) for p in pages)} art candidates, "
        f"{sum(len(p['differences']) for p in pages)} numeric comparisons flagged. No pages approved.",
        flush=True,
    )
    for p in pages:
        for b in p["blocks"]:
            b.pop("cells", None)
        for k in ("draftHash", "assets", "excludedMargins"):
            p.pop(k, None)
    return {
        "folder": directory.name,
        "sha256": source["sha256"],
        "title": source["title"],
        "total": source["pages"],
        "pages": pages,
    }


def run_book(pdf, root, args):
    folder = root / slug(pdf)
    proof = folder / "proofing"
    metadata = proof / "source.json"
    sha = sha256(pdf)
    with fitz.open(pdf) as doc:
        if doc.needs_pass:
            raise ValueError(f"{pdf.name} is locked. Use an accessible copy.")
        nums = page_numbers(args.pages, len(doc))
        source = {
            "schema": SCHEMA,
            "filename": pdf.name,
            "title": clean(pdf.stem.replace("_", " ")),
            "sha256": sha,
            "pages": len(doc),
            "bookmarks": doc.get_toc(),
            "options": {k: getattr(args, k) for k in ("ocr", "lang", "dpi", "preview_dpi", "columns")},
        }
        if metadata.exists():
            if read(metadata) != source:
                raise ValueError(
                    f"Different PDF or settings in {folder}. Choose a new --out to protect existing work."
                )
        elif (folder / "work").exists() or (proof / "data").exists():
            raise ValueError(f"Existing work in {folder}. Use a new --out.")
        write_json(metadata, source)
        opts = {
            **source["options"],
            "margins": repeated_margins(doc),
            "sha256": sha,
            "tesseract": tesseract(),
            "titles": {n: clean(title) for _, title, n in source["bookmarks"] if n > 0},
        }
    todo = []
    for n in nums:
        f = proof / "data" / f"p{n:04d}.json"
        if f.is_file():
            info = read(f)
            if all((folder / path).is_file() for path in [info["path"], info["preview"], *info["assets"]]):
                continue
        todo.append(n)
    print(f"{pdf.name} | {len(todo)} to extract, {len(nums) - len(todo)} cached", flush=True)
    errors = {}
    tasks = [(pdf, folder, opts, todo[i : i + 5]) for i in range(0, len(todo), 5)]
    done = 0
    if tasks:
        with ProcessPoolExecutor(max_workers=min(len(tasks), args.jobs)) as pool:
            futures = {pool.submit(extract_batch, t): t[-1] for t in tasks}
            for future in as_completed(futures):
                errors.update(future.result())
                done += len(futures[future])
                if done % 25 == 0 or done == len(todo):
                    print(f"  {done}/{len(todo)} processed, {len(errors)} errors", flush=True)
    if errors:
        print("  Failed pages:", ", ".join(errors), file=sys.stderr)
        print(next(iter(errors.values())), file=sys.stderr)
    return summarize(folder, source, errors), bool(errors)


def review(root, books):
    template = (HERE / "proof_reader.html").read_text(encoding="utf8")
    snapshot = {"books": books, **term_data(root, books)}
    data = dumps(snapshot).replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")
    atomic(root / "index.html", template.replace("/*SNAPSHOT*/{}", data))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", type=Path, help="PDF file or directory of PDFs (top level only)")
    parser.add_argument(
        "--out",
        type=Path,
        required=True,
        help="New private directory outside the repository, or a previous extraction",
    )
    parser.add_argument("--pages", help="One-based ranges, e.g. 1-3,17,24-30")
    parser.add_argument("--jobs", type=int, default=min(4, os.cpu_count() or 1), choices=range(1, 17))
    parser.add_argument(
        "--ocr",
        choices=("auto", "compare", "always", "never"),
        default="auto",
        help="auto fills missing text, compare also checks numbers in OCR layers, always re-reads scans",
    )
    parser.add_argument("--lang", default="eng", help="Installed Tesseract language code(s), e.g. eng+deu")
    parser.add_argument("--dpi", type=int, default=255, help="OCR resolution (100-500)")
    parser.add_argument("--preview-dpi", type=int, default=145, help="Review page resolution (72-300)")
    parser.add_argument(
        "--columns",
        type=int,
        choices=(1, 2, 3, 4),
        help="Override automatic reading order with equal-width columns",
    )
    args = parser.parse_args()
    if (
        not re.fullmatch(r"[a-zA-Z0-9_+.-]+", args.lang)
        or not 100 <= args.dpi <= 500
        or not 72 <= args.preview_dpi <= 300
    ):
        parser.error("Invalid language or DPI")
    path = args.pdf.resolve()
    root = args.out.resolve()
    if root.is_relative_to(HERE.parents[2]) or root == path or root == path.parent:
        parser.error(
            "Select a dedicated output directory outside the source tree and separate from the PDF directory."
        )
    pdfs = (
        sorted(
            (p for p in path.iterdir() if p.suffix.lower() == ".pdf" and p.is_file()),
            key=lambda p: p.name.casefold(),
        )
        if path.is_dir()
        else [path]
    )
    if not pdfs or any(not p.is_file() or p.suffix.lower() != ".pdf" for p in pdfs):
        parser.error("No PDF files found")
    if len({slug(p) for p in pdfs}) != len(pdfs):
        parser.error("Normalized book names collide. Use separate output directories.")
    marker = root / "extraction.json"
    batch = {"schema": SCHEMA, "books": [p.name for p in pdfs]}
    if marker.exists() and read(marker) != batch:
        parser.error("This output contains a different book set. Choose a new --out.")
    if not marker.exists() and (root / "index.html").exists():
        parser.error("Refusing to overwrite an unrelated index.html")
    write_json(marker, batch)
    books = []
    failed = False
    for pdf in pdfs:
        try:
            book, err = run_book(pdf, root, args)
            books.append(book)
            failed |= err
        except (ValueError, RuntimeError, OSError) as exc:
            print(str(exc), file=sys.stderr)
            failed = True
    if books and (not failed or not (root / "index.html").exists()):
        try:
            review(root, books)
        except (ValueError, OSError) as exc:
            print(f"Could not update review files. Drafts retained. {exc}", file=sys.stderr)
            return 1
        print(f"Review: {root / 'index.html'}", flush=True)
    return int(failed)


if __name__ == "__main__":
    sys.exit(main())
