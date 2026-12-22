"""Regression tests for offline cross-checks using invented examples, without a GPU."""

import argparse
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest

# ruff: noqa: E402
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pdf_model_review import focus_region, parse_region, table_comparison, publish, prepare
from pdf_gemini_review import (
    audit_flags,
    audit_page,
    load_api_key,
    mask_api_key,
    needs_visual_reread,
    parse_visual_blocks,
    save_api_key,
)
from pdf_source import sha256
from pdf_pixel_check import compare, fingerprint, AGREE, SPLIT, UNKNOWN


class EvidenceTests(unittest.TestCase):
    def test_vote_independence(self):
        item = {"original": "106", "alternate": "1D6"}
        for samples, expected in [
            (["1D6", "1D6", "ID6"], AGREE),
            (["106", "106", "106"], SPLIT),
            (["106", "1D6", "ID6"], UNKNOWN),
            (["", "1D6", ""], UNKNOWN),
            (["ID6", "ID6", "ID6"], UNKNOWN),
            (["1D6+", "1D6+", "1D6"], UNKNOWN),
        ]:
            result = compare(item, samples)
            self.assertEqual(result["status"], expected)
            self.assertEqual(result["original"], "106")
        self.assertEqual(set(item), {"original", "alternate"})

    def test_numbers_are_not_dice_by_default(self):
        for value in ("306", "-1", "100%", "16.5", "0", "1,002", "⅓"):
            item = {"original": value, "alternate": "3D6"}
            self.assertEqual(compare(item, [value, value, ""])["status"], SPLIT)
        self.assertNotEqual(fingerprint([item]), fingerprint([{**item, "original": "5"}]))

    def test_region_constraints(self):
        self.assertEqual(focus_region("2:0,0.2,1,.5"), (2, [0, 0.2, 1, 0.5]))
        for spec in ("2:-1,0,1,1", "0:0,0,1,1", "3:0,0,1,nan", "1:0,0,0,1", "1:1,1,1"):
            with self.assertRaises(argparse.ArgumentTypeError):
                focus_region(spec)

    def test_geometry_and_spanning_cells(self):
        raw = (
            '<div data-bbox="0 100 1000 900" data-label="Table"><table>'
            '<tr><td rowspan="2">Xe’na</td><td>5</td></tr><tr><td>6</td></tr></table></div>'
        )
        g = parse_region(raw, [0.1, 0.2, 0.9, 0.6])[0]
        self.assertEqual(g["box"], [0.1, 0.24, 0.9, 0.56])
        self.assertEqual(g["shape"], [2, 2])
        self.assertEqual(g["cells"][-1], [1, 1, 1, 1, "6"])
        self.assertEqual(g["cells"][0][-1], "Xe’na")
        self.assertEqual(
            table_comparison(
                g,
                [
                    dict(kind="table", box=[0.2, 0.3, 0.3, 0.5], cells=[["A", "B"]]),
                    dict(kind="table", box=[0, 0.8, 0.1, 0.9], cells=[["N"]]),
                ],
            ),
            [[1, 2]],
        )
        for bad in (raw[:-6], raw.replace("1000", "2000"), raw.replace('rowspan="2"', 'rowspan="3"')):
            with self.assertRaises(ValueError):
                parse_region(bad, [0, 0, 1, 1])

    def test_read_only_evidence_and_safe_viewer(self):
        with TemporaryDirectory() as directory:
            base = Path(directory)
            pdf = base / "Test.pdf"
            pdf.write_bytes(b"file identity")
            root = base / "reports"
            drafts = base / "drafts"
            proof = drafts / "test" / "proofing"
            for folder in ("scans", "data"):
                (proof / folder).mkdir(parents=True)

            def write(path, data):
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(json.dumps(data), encoding="utf8")

            args = argparse.Namespace(pdf=pdf, out=root, drafts=drafts, focus=[], pages=None)
            source = dict(sha256=sha256(pdf), filename=pdf.name, pages=1, title="</script>")
            write(proof / "source.json", source)
            write(proof / "data/p0001.json", dict(page=1, blocks=[], tables=0, differences=[]))
            (proof / "scans/p0001.webp").touch()
            before = {p: sha256(p) for p in drafts.rglob("*") if p.is_file()}
            prepare(args)
            write(root / "test/p0001.json", dict(page=1, engine="Docling", blocks=[]))
            publish(root, drafts)
            self.assertNotIn('"title":"</script>', (root / "index.html").read_text(encoding="utf8"))
            self.assertEqual(before, {p: sha256(p) for p in drafts.rglob("*") if p.is_file()})
            pdf.write_bytes(b"changed source")
            with self.assertRaises(ValueError):
                prepare(args)
            args.out = drafts / "work"
            with self.assertRaises(ValueError):
                prepare(args)

    def test_gemini_key_storage_and_masking(self):
        with TemporaryDirectory() as directory:
            cfg = Path(directory) / "gemini.json"
            save_api_key("AQ.TestSecretKey123456", path=cfg)
            self.assertTrue(cfg.is_file())
            key, src = load_api_key(explicit=None, path=cfg)
            self.assertEqual(key, "AQ.TestSecretKey123456")
            self.assertEqual(src, str(cfg))
            self.assertEqual(mask_api_key(key), "AQ.Tes…3456")
            save_api_key("", path=cfg)
            self.assertFalse(cfg.exists())

    def test_gemini_audit_flags_and_visual_parsing(self):
        def fake_post(url, api_key, payload, timeout=90, retries=3):
            self.assertEqual(payload["model"], "gemini-decision-2")
            return {
                "answers": {
                    "page_category": {"choice": "statblock", "confidence": 0.94},
                    "reading_order_ok": {"noul": 0.91},
                    "tables_complete": {"noul": 0.52},
                    "numbers_and_dice_ok": {"noul": 0.31},
                    "text_complete": {"noul": 0.88},
                    "has_ocr_glitches": {"noul": 0.84},
                    "draft_fidelity": {"score": 1.35, "confidence": 0.72},
                },
                "usage": {"total_input_tokens": 2500, "total_output_tokens": 0},
            }

        audit = audit_page(b"%PDF-1.4 fake", "AUgnment: Diabolic ID6", "AQ.fake", requester=fake_post)
        self.assertEqual(audit["outputTokens"], 0)
        self.assertEqual(audit["category"], "statblock")
        self.assertTrue(needs_visual_reread(audit))
        flags = audit_flags(audit)
        self.assertIn("Gemini audited", flags)
        self.assertIn("Gemini: Low fidelity", flags)
        self.assertIn("Gemini: Check tables", flags)
        self.assertIn("Gemini: Check numbers/dice", flags)
        self.assertIn("Gemini: OCR glitches", flags)
        self.assertNotIn("Gemini: Check reading order", flags)

        blocks = parse_visual_blocks(
            {
                "blocks": [
                    {"kind": "heading", "box": [50, 50, 950, 120], "text": "Wilport's Headhunters"},
                    {
                        "kind": "table",
                        "box": [0.1, 0.2, 0.9, 0.5],
                        "text": "Grenades",
                        "rows": [["Type", "Cost"], ["Smoke", "70 credits"]],
                    },
                    {"kind": "text", "box": "bad", "text": "Fallback box paragraph"},
                ]
            }
        )
        self.assertEqual(blocks[0]["box"], [0.05, 0.05, 0.95, 0.12])
        self.assertEqual(blocks[1]["shape"], [2, 2])
        self.assertEqual(blocks[1]["cells"][-1], [1, 1, 1, 1, "70 credits"])
        self.assertEqual(blocks[2]["box"], [0.02, 0.02, 0.98, 0.98])

    def test_publish_with_gemini_only_evidence(self):
        with TemporaryDirectory() as directory:
            base = Path(directory)
            pdf = base / "RiftsTest.pdf"
            pdf.write_bytes(b"rifts-source")
            root = base / "reports"
            drafts = base / "drafts"
            proof = drafts / "riftstest" / "proofing"
            for folder in ("scans", "data"):
                (proof / folder).mkdir(parents=True)

            def write(path, data):
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(json.dumps(data), encoding="utf8")

            args = argparse.Namespace(pdf=pdf, out=root, drafts=drafts, focus=[], pages=None)
            write(proof / "source.json", dict(sha256=sha256(pdf), filename=pdf.name, pages=1, title="Rifts"))
            write(proof / "data/p0001.json", dict(page=1, blocks=[], tables=0, differences=[]))
            (proof / "scans/p0001.webp").touch()
            prepare(args)
            write(
                root / "riftstest/gemini/p0001.json",
                {
                    "page": 1,
                    "engine": "Gemini",
                    "fingerprint": "abc",
                    "audit": {
                        "model": "gemini-decision-2",
                        "elapsedMs": 950.0,
                        "inputTokens": 1800,
                        "outputTokens": 0,
                        "category": "table_of_contents",
                        "categoryConfidence": 0.95,
                        "fidelityScore": 1.4,
                        "fidelityConfidence": 0.7,
                        "checks": {
                            "readingOrderOk": 0.9,
                            "tablesComplete": 0.5,
                            "numbersAndDiceOk": 0.4,
                            "textComplete": 0.8,
                            "hasOcrGlitches": 0.85,
                        },
                    },
                    "visual": {
                        "model": "gemini-3.8-flash",
                        "blocks": [
                            {"kind": "heading", "box": [0.1, 0.1, 0.9, 0.2], "text": "</script>TOC"}
                        ],
                    },
                },
            )
            publish(root, drafts)
            idx = json.loads((root / "review-index.json").read_text(encoding="utf8"))
            page_summary = idx["books"][0]["pages"][0]
            self.assertIn("Gemini audited", page_summary["flags"])
            self.assertIn("Gemini visual", page_summary["flags"])
            self.assertEqual(page_summary["gemini"]["category"], "table_of_contents")
            html = (root / "index.html").read_text(encoding="utf8")
            self.assertNotIn("</script>TOC", html)

    def test_retry_delay_parsing(self):
        from pdf_gemini_review import _retry_delay_seconds

        msg = '{"error":{"message":"Rate limit exceeded for model gemini-decision-2. Please retry in 53s.","code":"too_many_requests"}}'
        self.assertEqual(_retry_delay_seconds(429, msg, 0), 55.0)
        self.assertEqual(_retry_delay_seconds(429, "", 0, retry_after="12"), 13.5)
        self.assertEqual(_retry_delay_seconds(503, "unavailable", 1), 3.0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
