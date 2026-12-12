"""Read position-aware PDF text and render local OCR. All boxes use displayed page fractions."""

from __future__ import annotations

import csv
import gzip
import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import tempfile
import unicodedata
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path

import fitz
from PIL import Image


def atomic(path, data):
    """Publish only complete files, even on an interrupted run."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False, suffix=".part") as f:
        tmp = Path(f.name)
        try:
            f.write(data if isinstance(data, bytes) else data.encode("utf-8"))
            f.flush()
        except BaseException:
            f.close()
            tmp.unlink(missing_ok=True)
            raise
    try:
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def sha256(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def clean(text):
    # Normalize ligatures without converting superscript digits, Roman numerals or fractions.
    text = unicodedata.normalize("NFC", text).translate(
        str.maketrans(
            {
                "ﬀ": "ff",
                "ﬁ": "fi",
                "ﬂ": "fl",
                "ﬃ": "ffi",
                "ﬄ": "ffl",
                "\xa0": " ",
            }
        )
    )
    return re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]", "", text).strip()


@dataclass(frozen=True, slots=True)
class Word:
    x: float
    y: float
    r: float
    b: float
    text: str
    line: tuple
    bold: bool = False
    italic: bool = False
    confidence: int | None = None

    @property
    def cx(self):
        return (self.x + self.r) / 2

    @property
    def cy(self):
        return (self.y + self.b) / 2

    @property
    def height(self):
        return self.b - self.y

    @property
    def box(self):
        return self.x, self.y, self.r, self.b


def display_box(page, box):
    bounds = fitz.Rect(box) * page.rotation_matrix & page.rect
    w, h = page.rect.width, page.rect.height
    return tuple(round(v / d, 6) for v, d in zip(bounds, (w, h, w, h)))


def source_words(page):
    traces = page.get_texttrace()
    hidden = sum(len(s["chars"]) for s in traces if s["type"] == 3 or not s.get("opacity", 1))
    total = sum(len(s["chars"]) for s in traces)
    images = [display_box(page, item["bbox"]) for item in page.get_image_info()]
    coverage = max(((r - x) * (b - y) for x, y, r, b in images), default=0)
    words = []
    seen = set()
    flags = fitz.TEXTFLAGS_WORDS & ~fitz.TEXT_PRESERVE_IMAGES
    text = page.get_textpage(flags=flags)
    spans = {
        (block["number"], i): line["spans"]
        for block in text.extractDICT()["blocks"]
        for i, line in enumerate(block.get("lines", []))
    }
    # get_texttrace is authoritative for invisible lettering. The font on a
    # private-use symbol determines its meaning, so never map it globally.
    for x, y, r, b, raw, bi, li, _ in text.extractWORDS():
        value = clean(raw)
        styles = spans.get((bi, li), ())
        if "\uf0d8" in value and any("wingdings" in s["font"].lower() for s in styles):
            value = value.replace("\uf0d8\uf020", "• ").replace("\uf0d8", "•").strip()
        box = display_box(page, (x, y, r, b))
        key = (round(box[0], 3), round(box[1], 3), value)
        if not value or key in seen or box[2] <= box[0] or box[3] <= box[1]:
            continue
        seen.add(key)
        style = next((s["flags"] for s in styles if s["bbox"][0] <= (x + r) / 2 <= s["bbox"][2]), 0)
        words.append(Word(*box, value, (bi, li), bool(style & 16), bool(style & 2)))
    if hidden > total * 0.5:
        layer = "hidden OCR"
    elif hidden:
        layer = "mixed"
    elif coverage > 0.78 and len(words) < 24:
        layer = "image"
    elif words:
        layer = "native"
    else:
        layer = "image" if images else "no text"
    return words, images, layer, round(hidden / max(1, total), 4)


def render(page, dpi, max_pixels=24_000_000):
    # Bound the cost of very large maps.
    rect = page.rect
    zoom = min(dpi / 72, (max_pixels / max(1, rect.get_area())) ** 0.5, 9600 / max(rect.width, rect.height))
    pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), colorspace=fitz.csRGB, alpha=False, annots=False)
    return Image.frombytes("RGB", (pix.width, pix.height), pix.samples)


def tesseract():
    found = os.environ.get("TESSERACT_CMD") or shutil.which("tesseract")
    if not found and os.name == "nt":
        for root in ("ProgramFiles", "LOCALAPPDATA"):
            test = (
                Path(os.environ.get(root, ""))
                / ("Programs" if root == "LOCALAPPDATA" else "")
                / "Tesseract-OCR/tesseract.exe"
            )
            if test.is_file():
                found = str(test)
                break
    return found


def recognize(page, cache, dpi, lang, exe):
    """Use Tesseract TSV, preserving geometry and confidence. Cache only in proofing."""
    path = cache / f"p{page.number + 1:04d}-{dpi}-{lang}.json.gz"
    if path.is_file():
        try:
            rows = json.loads(gzip.decompress(path.read_bytes()))
            return [Word(*row[:5], tuple(row[5]), confidence=row[6]) for row in rows]
        except (OSError, ValueError, IndexError, TypeError, EOFError):
            pass
    if not exe:
        raise RuntimeError(
            "No Tesseract executable. Set TESSERACT_CMD or use --ocr never for text-only drafts."
        )
    im = render(page, dpi)
    data = io.BytesIO()
    im.convert("L").save(data, "PNG", compress_level=1)
    result = subprocess.run(
        [exe, "stdin", "stdout", "-l", lang, "--dpi", str(dpi), "tsv"],
        input=data.getvalue(),
        capture_output=True,
        timeout=180,
        env={**os.environ, "OMP_THREAD_LIMIT": "1"},
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    if result.returncode:
        raise RuntimeError("Tesseract failed: " + result.stderr.decode(errors="replace")[-400:])
    rows = []
    stream = io.StringIO(result.stdout.decode("utf-8", errors="replace"))
    for row in csv.DictReader(stream, delimiter="\t", quoting=csv.QUOTE_NONE):
        if row.get("level") != "5" or not row.get("text"):
            continue
        x, y, w, h = [int(row[k]) for k in ("left", "top", "width", "height")]
        if w * h <= 0 or not clean(row["text"]):
            continue
        line = [int(row[k]) for k in ("block_num", "par_num", "line_num")]
        box = [round(v / d, 6) for v, d in zip((x, y, x + w, y + h), (im.width, im.height) * 2)]
        rows.append([*box, clean(row["text"]), line, round(float(row["conf"]))])
    atomic(path, gzip.compress(json.dumps(rows, ensure_ascii=False).encode("utf-8"), mtime=0))
    return [Word(*row[:5], tuple(row[5]), confidence=row[6]) for row in rows]


def needs_ocr(words, layer):
    bad = sum("\ufffd" in w.text or "\u0000" in w.text for w in words)
    return (
        not words
        or layer == "image"
        or bad > len(words) * 0.03
        or (layer in ("mixed", "hidden OCR") and len(words) < 16)
    )


def number_differences(words, alternative):
    """Compare localized numeric tokens. Never auto-correct, including signs and units."""
    index = defaultdict(list)
    numbers = re.compile(r"[+\-]?\d+(?:[.,]\d+)*%?")
    dice = re.compile(r"\d+\s*[dD]\s*\d+")

    def tokens(value):
        folded = re.sub(r"[−–—]", "-", value)
        return numbers.findall(re.sub(r"([+-])\s+(?=\d)", r"\1", folded))

    for item in alternative:
        index[round(item.cy * 100)].append(item)
    findings = []
    for w in words:
        nums = tokens(w.text)
        if not nums and not re.search(r"[IOilDS]", w.text):
            continue
        row = round(w.cy * 100)
        nearby = [
            v
            for i in range(row - 2, row + 3)
            for v in index[i]
            if abs(w.cy - v.cy) < max(0.005, 0.6 * w.height)
            and w.x - 0.002 < v.cx < w.r + 0.002
            and v.confidence >= 45
        ]
        nearby.sort(key=lambda t: t.x)
        other = " ".join(v.text for v in nearby)
        if not other:
            continue
        other_nums = tokens(other)
        has_dice = bool(dice.search(other) or dice.search(w.text))
        if (nums or other_nums) and (
            other_nums != nums or (has_dice and bool(dice.search(other)) != bool(dice.search(w.text)))
        ):
            findings.append(
                {
                    "box": w.box,
                    "original": w.text,
                    "alternate": other,
                    "kind": "dice" if has_dice else "number",
                }
            )
    return findings
