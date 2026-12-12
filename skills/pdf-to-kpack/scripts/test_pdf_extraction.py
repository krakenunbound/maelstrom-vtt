"""Portable acceptance tests. Run with python -I -B skills/pdf-to-kpack/scripts/test_pdf_extraction.py."""

# ruff: noqa: E402
import csv
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import fitz
from PIL import Image, ImageDraw
from pdf_layout import analysis_raster, layout, reading_order
from pdf_source import Word, source_words, number_differences, tesseract, recognize
from pdf_terms import index_terms
from extract_pdf import page_numbers, slug, managed
from build_book_records import build_records


def word(t, x, y, w=0.08, h=0.014, confidence=None):
    return Word(x, y, x + w, y + h, t, (int(y * 1000), int(x * 1000)), confidence=confidence)


class LayoutTests(unittest.TestCase):
    def test_terms_preserve_print_and_separate_variants(self):
        text = "<p>Vael’ith Vael’ith Vael'ith Væl‑Kyr M.P.C. iX3 vael’ith Zh<b>ûl</b></p>"
        blocks = [
            {"kind": "paragraph", "html": text},
            {"kind": "table", "html": "<table><tr><td>Vael’ith</td><td>XY</td></tr></table>"},
        ]
        book = {"pages": [{"page": 4, "blocks": blocks}]}
        lookup = dict(index_terms([book, book]))
        self.assertEqual(lookup["Vael’ith"], [[0, 4, 0, 3], [1, 4, 0, 3]])
        for t in ("Vael'ith", "Væl‑Kyr", "M.P.C.", "iX3", "vael’ith", "Zhûl", "XY"):
            self.assertIn(t, lookup)
        self.assertEqual(blocks[0]["html"], text)

    def test_two_columns_with_spanning_heading(self):
        words = [word("Full title", 0.28, 0.05, 0.44, 0.039)]
        for i in range(12):
            for j in range(4):
                for k in range(2):
                    words.append(word("AB"[k] + str(i), 0.04 + 0.108 * j + 0.5 * k, 0.12 + 0.018 * i, 0.096))
        blocks, cuts, _, _ = layout(words, analysis_raster(Image.new("RGB", (400, 500), "white")), [])
        self.assertEqual(len(cuts), 1)
        html = " ".join(x["html"] for x in reading_order(blocks, cuts))
        self.assertLess(html.index("Full title"), html.index("A0"))
        self.assertLess(html.index("A11"), html.index("B0"))

    def test_range_table(self):
        words = []
        for row, t in enumerate(["1-2", "3-4", "5-6"]):
            y = 0.07 + row * 0.04
            words += [word(t, 0.07, y), word("Result", 0.21, y), word("continued", 0.21, y + 0.016)]
        blocks, _, _, _ = layout(words, analysis_raster(Image.new("RGB", (500, 500), "white")), [])
        self.assertEqual(blocks[0]["cells"][1], ["3-4", "Result continued"])

    def test_ruled_table(self):
        im = Image.new("L", (600, 600), 255)
        pen = ImageDraw.Draw(im)
        for x in (60, 270, 480):
            pen.line([x, 60, x, 240], fill=0, width=2)
        for y in (60, 120, 180, 240):
            pen.line([60, y, 480, y], fill=0, width=2)
        words = [word(text, x, y) for y in (0.14, 0.24, 0.34) for x, text in ((0.18, "one"), (0.55, "two"))]
        blocks, _, _, _ = layout(words, analysis_raster(im.convert("RGB")), [])
        self.assertEqual(blocks[0]["method"], "ruled")
        self.assertEqual(blocks[0]["cells"], [["one", "two"]] * 3)

    def test_numeric_comparison_preserves_original(self):
        left = [word("106", 0.3, 0.12), word("-2", 0.4, 0.33), word("30", 0.4, 0.55)]
        right = [
            word("1D6", 0.3, 0.12, confidence=83),
            word("—2", 0.4, 0.33, confidence=85),
            word("31", 0.4, 0.55, confidence=97),
        ]
        findings = number_differences(left, right)
        self.assertEqual([row["kind"] for row in findings], ["dice", "number"])
        self.assertEqual(left[0].text, "106")

    def test_hidden_and_rotated(self):
        with fitz.open() as d:
            p = d.new_page(width=300, height=400)
            p.insert_text((30, 45), "Invisible text with a full line", render_mode=3)
            p.insert_text((30, 390), "mark")
            p.set_rotation(90)
            words, _, layer, _ = source_words(p)
            self.assertEqual(layer, "hidden OCR")
            self.assertGreater(words[0].cx, 0.8)
            self.assertLess(words[0].cy, 0.3)

    def test_valid_ranges(self):
        self.assertEqual(page_numbers("1,3-5,4", 8), [1, 3, 4, 5])
        for s in ("0", "1-12", "5-2", "1;5", "2,"):
            with self.assertRaises(ValueError):
                page_numbers(s, 8)

    @unittest.skipUnless(tesseract(), "Tesseract not available")
    def test_real_ocr_and_cache(self):
        with TemporaryDirectory() as tmp, fitz.open() as doc:
            pg = doc.new_page(width=420, height=200)
            pg.insert_text((30, 100), "SURVEY 42", fontsize=40)
            found = recognize(pg, Path(tmp), 210, "eng", tesseract())
            self.assertIn("42", [x.text for x in found])
            self.assertEqual(found, recognize(pg, Path(tmp), 210, "eng", None))


class WorkflowTests(unittest.TestCase):
    def run_tool(self, *extra, ok=True):
        proc = subprocess.run(
            [
                sys.executable,
                "-I",
                "-B",
                str(HERE / "extract_pdf.py"),
                str(self.file),
                "--out",
                str(self.out),
                "--ocr",
                "never",
                "--jobs",
                "1",
                *extra,
            ],
            capture_output=True,
            encoding="utf-8",
            errors="replace",
            timeout=60,
        )
        self.assertEqual(proc.returncode == 0, ok, proc.stdout + proc.stderr)
        return proc

    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name)
        self.file = self.base / "A Sample & Test.pdf"
        self.out = self.base / "drafts"
        self.folder = self.out / slug(self.file)
        self.work = self.folder / "work"
        with fitz.open() as doc:
            pg = doc.new_page()
            pg.insert_text((32, 60), "Survey & Maps <keep> </script> 42", fontsize=14)
            doc.new_page()
            doc.save(self.file)

    def test_build_resume_and_source_identity(self):
        self.run_tool("--pages", "1")
        self.assertFalse((self.work / "pages/p0002.html").exists())
        p = self.work / "pages/p0001.html"
        self.assertIn("&lt;/script&gt;", p.read_text("utf8"))
        self.assertNotIn("Maps <keep>", (self.out / "index.html").read_text("utf8"))
        p.write_text("<p>Hand edit</p>", encoding="utf8")
        self.run_tool()
        self.assertEqual(p.read_text(), "<p>Hand edit</p>")
        with (self.work / "ledger.csv").open(encoding="utf8") as f:
            ledger = list(csv.DictReader(f))
        self.assertEqual([r["checked"] for r in ledger], ["", ""])
        self.assertEqual(ledger[1]["content"], "")
        self.assertFalse((self.work / "playtest.md").exists())
        self.assertFalse((self.work / "game.json").exists())
        index = json.loads((self.work / "book-index.json").read_text("utf8"))
        records = build_records(self.work, "Sample", index["chapters"])
        self.assertEqual(len(records), 3)
        self.file.write_bytes(self.file.read_bytes() + b"\n")
        self.run_tool(ok=False)
        self.assertEqual(p.read_text(), "<p>Hand edit</p>")

    def test_preserve_edited_ledger(self):
        path = self.base / "ledger.csv"
        path.write_text("manual")
        managed(path, "changed", "invalid", self.base)
        self.assertEqual(path.read_text(), "manual")
        self.assertEqual((self.base / "proposed-ledger.csv").read_text(), "changed")

    def test_verified_terms_are_scoped_to_a_source_and_never_rewrite_text(self):
        self.run_tool()
        draft = self.work / "pages/p0001.html"
        data = draft.read_bytes()
        source = json.loads((self.folder / "proofing/source.json").read_text("utf8"))
        terms = self.out / "verified-terms.json"
        record = dict(term="Mapz", page=1, book=self.folder.name, sha256=source["sha256"])
        terms.write_text(json.dumps([record]), encoding="utf8")
        self.run_tool()
        self.assertEqual(data, draft.read_bytes())
        review = (self.out / "index.html").read_bytes()
        self.assertIn(b'"term":"Mapz"', review)
        for bad in (dict(page=8), dict(sha256="wrong"), dict(book="foreign")):
            terms.write_text(json.dumps([record | bad]), encoding="utf8")
            self.run_tool(ok=False)
            self.assertEqual((self.out / "index.html").read_bytes(), review)
            self.assertEqual(data, draft.read_bytes())

    def test_rejects_unrelated_output(self):
        self.out.mkdir()
        (self.out / "index.html").write_text("existing")
        self.run_tool(ok=False)
        self.assertEqual((self.out / "index.html").read_text(), "existing")


if __name__ == "__main__":
    unittest.main(verbosity=2)
