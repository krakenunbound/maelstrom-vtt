"""Index observed spellings in the source snapshot without ranking or correcting them."""

import json
import re
import xml.etree.ElementTree as ET

from pdf_source import atomic


# Retain internal punctuation, apostrophes, accented letters and mixed-case identifiers.
# Use Unicode word characters and combining marks. Do not case-fold the stored keys.
PART = r"[^\W_][\w\u0300-\u036f]*"
TOKEN = re.compile(rf"(?:[^\W\d_]\.)+[^\W\d_]\.?(?!\w)|{PART}(?:[-'’‘ʼ·‐‑./]{PART})*")


def block_text(node):
    """Keep inline styles contiguous, but separate adjacent table cells."""
    parts = [node.text or ""]
    for child in node:
        if child.tag in ("tr", "th", "td", "br", "li", "p", "h"):
            parts.append(" ")
        parts.extend((block_text(child), child.tail or ""))
    return "".join(parts)


def index_terms(books):
    # Each hit stores book index, PDF page, first block index and frequency on that page.
    # A list of pairs avoids treating any observed word as an object property in the viewer.
    terms = {}
    for i, book in enumerate(books):
        for page in book["pages"]:
            seen = {}
            for j, block in enumerate(page["blocks"]):
                if block["kind"] == "image":
                    continue
                text = block_text(ET.fromstring(block["html"]))
                for match in TOKEN.finditer(text):
                    word = match.group()
                    if not any(c.isalpha() for c in word):
                        continue
                    if word not in seen:
                        seen[word] = [i, page["page"], j, 0]
                        terms.setdefault(word, []).append(seen[word])
                    seen[word][3] += 1
    return sorted(terms.items(), key=lambda t: (t[0].casefold(), t[0]))


def read_verified(root, books):
    """Only accept explicit, cited observations for a PDF in this extraction."""
    path = root / "verified-terms.json"
    if not path.is_file():
        return []
    rows = json.loads(path.read_text(encoding="utf-8-sig"))
    sources = {b["folder"]: (b["sha256"], {p["page"] for p in b["pages"]}) for b in books}
    if not isinstance(rows, list):
        raise ValueError("Expected a list in verified-terms.json")
    for i, row in enumerate(rows, 1):
        if (
            not isinstance(row, dict)
            or not isinstance(row.get("term"), str)
            or not 1 <= len(row["term"].strip()) <= 160
            or not isinstance(row.get("book"), str)
            or row["book"] not in sources
            or row.get("sha256") != sources[row["book"]][0]
            or type(row.get("page")) is not int
            or row["page"] not in sources[row["book"]][1]
        ):
            raise ValueError(f"Check spelling and PDF citation in verified-terms.json entry {i}")
    return rows


def term_data(root, books):
    """Keep observations separate from the optional, manually verified list."""
    confirmed = read_verified(root, books)
    entries = index_terms(books)
    data = {
        "books": [b["folder"] for b in books],
        "hitFields": ["bookIndex", "pdfPage", "firstBlockIndex", "occurrences"],
        "entries": entries,
    }
    atomic(root / "term-index.json", json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")
    return {"entries": entries, "verified": confirmed}
