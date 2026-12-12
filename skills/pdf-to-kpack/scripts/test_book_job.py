"""Offline conversion regressions. Uses invented data and a disposable isolated job."""

# ruff: noqa: E402
from io import BytesIO
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import fitz
from PIL import Image
import book_job as b
from extract_pdf import masked_art
from pdf_layout import range_tables
from pdf_source import Word, display_box
from pack_games import discover


class ConversionTests(unittest.TestCase):
    def setUp(self):
        self.area = tempfile.TemporaryDirectory()
        self.addCleanup(self.area.cleanup)
        self.base = Path(self.area.name).resolve()
        self.j = self.base / "job"
        self.w = self.j / "work"
        self.pdf = self.base / "test.pdf"
        with fitz.open() as doc:
            doc.new_page().insert_text(
                (50, 55),
                "New ground\nThe tide turns at noon. A small boat can sail through the narrow entrance at dawn.",
            )
            doc.save(self.pdf)

    def test_masked_art(self):
        with fitz.open() as d:
            p = d.new_page()
            image = Image.new("RGBA", (80, 80), (0, 54, 100, 255))
            image.paste((0, 0, 0, 0), (0, 0, 40, 40))
            buf = BytesIO()
            image.save(buf, format="PNG")
            box = fitz.Rect(10, 10, 90, 90)
            p.insert_image(box, stream=buf.getvalue())
            p.insert_text((12, 25), "Other")
            crop = masked_art(p, display_box(p, box))
            self.assertEqual(crop.getpixel((9, 10))[3], 0)
            self.assertEqual(crop.getpixel((68, 50)), (0, 54, 100, 255))
            p.set_rotation(90)
            self.assertIsNone(masked_art(p, display_box(p, box)))

    def test_open_band(self):
        def table(labels):
            lines = [
                [
                    Word(x, 0.05 * i, x + 0.07, 0.05 * i + 0.018, t, (i, int(x * 100)))
                    for t, x in [(n, 0.1), ("row", 0.25)]
                ]
                for i, n in enumerate(labels)
            ]
            return range_tables(lines)[0]

        rows = table(["1-2", "3-4", "5-6", "7+"])
        self.assertEqual(rows[0]["cells"][-1], ["7+", "row"])
        self.assertFalse(table(["1+", "2+", "3+"]))
        self.assertEqual(len(table(["1-2", "3-4", "5-6", "12+"])[0]["cells"]), 3)

    def test_discovery(self):
        pack = self.base / "fiction.kpack"
        with zipfile.ZipFile(pack, "w") as f:
            f.writestr("game.json", json.dumps({"name": "A different world"}))
            f.writestr("nested/game.json", '{"name":"Invalid"}')
        self.assertEqual(discover([pack, pack]), ["A different world"])
        env = b.runtime_env(self.j)
        env["KRAKEN_PACKS"] = str(self.base)
        r = subprocess.run(
            ["node", HERE / "verify-conversion.mjs", "--games"],
            env=env,
            capture_output=True,
            text=True,
            check=True,
        )
        self.assertIn("A different world", r.stdout)
        self.assertNotIn("Invalid", r.stdout)

    def test_blank_probe_uses_actual_archive(self):
        pack = self.base / "test.kpack"
        with zipfile.ZipFile(pack, "w") as f:
            f.writestr(
                "game.json",
                json.dumps(
                    dict(
                        format="maelstrom-game",
                        version=2,
                        profile="custom",
                        name="Example sea",
                        id="sea",
                        blank=True,
                        abilities=[dict(key="tide", label="Tide")],
                    )
                ),
            )
        result = json.loads(
            subprocess.check_output(
                ["node", HERE / "check_book_character.mjs", pack], env=b.runtime_env(self.j)
            )
        )
        self.assertEqual(result["sha256"], b.sha256(pack))
        self.assertEqual([t["role"] for t in result["tests"]], ["dm", "player"])
        for test in result["tests"]:
            self.assertEqual(test["expected"], "packsea")
            self.assertEqual(test["pass"], test["actual"] == "packsea")

    def test_mcp_fresh_extraction_and_scope(self):
        messages = [("initialize", dict(protocolVersion="2025-06-18")), ("tools/list", {})]
        for name, args in [
            ("start", {}),
            ("page", dict(number=1, image=True)),
            ("put", dict(path="../bad.json", text="{}")),
            ("page", dict(number=2)),
            ("put", dict(path="work/notes.md", text="Review")),
            ("start", {"pdf": "different.pdf"}),
            ("status", {}),
        ]:
            messages.append(("tools/call", dict(name="book_" + name, arguments=args)))
        req = [
            dict(jsonrpc="2.0", id=i, method=method, params=params)
            for i, (method, params) in enumerate(messages)
        ]
        req.insert(1, dict(jsonrpc="2.0", method="notifications/initialized"))
        data = "".join(json.dumps(r) + "\n" for r in req)
        r = subprocess.run(
            [
                sys.executable,
                "-I",
                "-B",
                HERE / "book_mcp.py",
                "--job",
                self.j,
                "--pdf",
                self.pdf,
                "--models",
                "off",
            ],
            input=data,
            text=True,
            capture_output=True,
            timeout=100,
            check=True,
        )
        replies = [json.loads(line)["result"] for line in r.stdout.splitlines()]
        self.assertEqual(len(replies), len(messages))
        self.assertEqual(replies[0]["protocolVersion"], "2025-06-18")
        self.assertEqual({x["name"] for x in replies[1]["tools"]}, {"book_" + x for x in b.ACTIONS})
        self.assertEqual(json.loads(replies[2]["content"][0]["text"])["remaining"], 1)
        self.assertEqual(replies[3]["content"][1]["mimeType"], "image/png")
        self.assertIn("tide", replies[3]["content"][0]["text"])
        for i in (4, 5, 7):
            self.assertTrue(replies[i]["isError"])
        self.assertFalse((self.base / "bad.json").exists())
        self.assertEqual((self.w / "notes.md").read_text(), "Review")
        self.assertFalse(json.loads(replies[8]["content"][0]["text"])["ready"])
        self.pdf.write_bytes(b"new edition")
        with self.assertRaisesRegex(ValueError, "Changed PDF"):
            b.start(self.j, self.pdf)

    def test_refuse_nonempty_directory_and_source_tree(self):
        with self.assertRaisesRegex(ValueError, "outside"):
            b.dispatch("status", HERE)
        self.j.mkdir()
        (self.j / "previous").write_text("old")
        with self.assertRaisesRegex(ValueError, "empty"):
            b.start(self.j, self.pdf)

    def fake_job(self):
        # Minimal fixture only for checking release state transitions. No real PDF is approved.
        j, w = self.j, self.w
        for name in ["work/pages", "reviews", "evidence", "history", "test/home/Packs"]:
            (j / name).mkdir(parents=True)
        b.write_json(
            j / "job.json",
            dict(
                initialized=True,
                source=str(self.pdf),
                sha256=b.sha256(self.pdf),
                pages=1,
                key="test",
                drafts=str(j / "ex"),
                review=str(j / "models"),
                cleanGames="",
            ),
        )
        b.write_json(
            w / "book-index.json",
            dict(chapters=[dict(sections=[dict(pages=[dict(key="p0001", file="pages/p0001.html")])])]),
        )
        (w / "pages/p0001.html").write_text("<p>Test</p>")
        (w / "notes.md").write_text("Notes")
        b.write_json(w / "inventory.json", dict(things=[]))
        b.write_json(
            j / "plan.json",
            dict(
                title="Fixture",
                game="Example",
                kind="rules",
                role="supplement",
                cases=[dict(id="open", action="Open", expected="Test", page=1)],
            ),
        )
        (w / "ledger.csv").write_text(
            "pdf_page,printed_folio,section,pack_record,content,checked,notes\n1,1,Section,p0001,reflowed,yes,Fixture\n"
        )
        pack = j / "test/home/Packs/mock.kpack"
        pack.write_bytes(b"mock")
        b.write_json(
            j / "candidate.json",
            dict(path=str(pack), inputs=b.identity(w), sha256=b.sha256(pack), plan=b.sha256(j / "plan.json")),
        )
        b.write_json(
            j / "reviews/1.json",
            dict(page=1, source=b.sha256(self.pdf), digest=b.review_hash(w, b.ledger(w)[0])),
        )
        (j / "evidence/mock.txt").write_text("fixture")
        self.report = dict(
            sha256=b.sha256(pack),
            build="fixture",
            campaign="fixture",
            active=["Fixture"],
            tests=[dict(id="open", role="GM", actual="Test", evidence="mock.txt", verdict="pass")],
        )
        b.write_json(j / "observations.json", self.report)

    @patch.object(b, "run", return_value="DONE: simulated gate")
    def test_gate_alone_cannot_release(self, run):
        self.fake_job()
        self.report["issues"] = [dict(reason="additional failure", evidence="mock.txt")]
        b.write_json(self.j / "observations.json", self.report)
        self.assertFalse(b.verify(self.j)["ready"])
        self.assertEqual(b.status(self.j)["blocked"], ["additional failure"])
        self.assertFalse((self.j / "ready").exists())
        self.report.pop("issues")
        self.report["tests"][0]["verdict"] = "untested"
        b.write_json(self.j / "observations.json", self.report)
        self.assertFalse(b.verify(self.j)["ready"])
        self.report["tests"] *= 2
        b.write_json(self.j / "observations.json", self.report)
        with self.assertRaisesRegex(ValueError, "repeated"):
            b.verify(self.j)

    @patch.object(b, "run", return_value="DONE: simulated gate")
    def test_release_and_stale_inputs(self, run):
        self.fake_job()
        self.assertTrue(b.verify(self.j)["ready"])
        self.assertTrue(b.status(self.j)["ready"])
        (self.j / "evidence/mock.txt").write_text("changed")
        self.assertFalse(b.status(self.j)["ready"])
        b.put(self.j, "work/pages/p0001.html", "<p>Changed</p>")
        self.assertEqual(b.status(self.j)["remaining"], 1)
        self.assertIsNone(b.status(self.j)["candidate"])
        self.assertFalse(list((self.j / "ready").glob("*.kpack")))
        with self.assertRaisesRegex(ValueError, "Rebuild"):
            b.verify(self.j)

    def test_reject_stale_evidence(self):
        self.fake_job()
        self.report["sha256"] = "different"
        b.write_json(self.j / "observations.json", self.report)
        with self.assertRaisesRegex(ValueError, "tested archive"):
            b.verify(self.j)
        (self.j / "reviews/1.json").unlink()
        self.assertEqual(b.status(self.j)["remaining"], 1)
        self.assertNotIn("Verified", b.status(self.j)["next"])


if __name__ == "__main__":
    unittest.main()
