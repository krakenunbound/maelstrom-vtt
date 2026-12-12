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


if __name__ == "__main__":
    unittest.main(verbosity=2)
