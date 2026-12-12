"""Agent-facing, local PDF jobs. Commands return a single JSON object. See ../SKILL.md."""

from __future__ import annotations

import argparse
from collections import Counter
import csv
import hashlib
import io
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time
import zipfile

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
sys.path.insert(0, str(HERE))
from extract_pdf import read, slug, write_json  # noqa: E402
from pdf_source import atomic, sha256  # noqa: E402

KINDS = ("rules", "adventure", "setting", "maps", "art", "tools", "other")
ROLES = ("core", "supplement", "adventure", "players", "gm", "setting", "aid")
KEY = re.compile("[a-z0-9][a-z0-9-]*")
MODEL_PY = Path(REPO.anchor) / "workspace/mvtt-pdf-models/Scripts/python.exe"
GUIDE = HERE.parent / "SKILL.md"


def require(p, message):
    if not p:
        raise ValueError(message)


def child(root, name):
    require(
        name and not Path(name).is_absolute() and not Path(name).drive and ".." not in Path(name).parts,
        f"Unsafe job path: {name}",
    )
    path = (root / name).resolve()
    require(path.is_relative_to(root.resolve()) and path != root.resolve(), f"Unsafe job path: {name}")
    return path


def hash_json(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def identity(work):
    # Review notes, generated records and execution logs are not build inputs.
    paths = [
        f
        for f in work.rglob("*")
        if f.is_file() and f.name not in ("playtest.md", "records.json", "ledger.csv")
    ]
    return hash_json({f.relative_to(work).as_posix(): sha256(f) for f in paths})


def runtime_env(root):
    rt = root / "test"
    home = rt / "home"
    env = dict(
        os.environ,
        KRAKEN_HOME=str(home),
        KRAKEN_PACKS=str(home / "Packs"),
        KRAKEN_FG_DATA=str(rt / "empty-fg"),
        KRAKEN_AGENT_PORT="0",
        KRAKEN_AGENT_FILE=str(rt / "profile" / "agent.json"),
        KRAKEN_BIND="127.0.0.1",
        PYTHONIOENCODING="utf-8",
        PYTHONDONTWRITEBYTECODE="1",
        npm_config_update_notifier="false",
    )
    for k in ("KRAKEN_ALL_GAMES", "ELECTRON_RUN_AS_NODE"):
        env.pop(k, None)
    paths = [str(Path(sys.executable).parent)]
    env["PATH"] = os.pathsep.join([*paths, os.environ.get("PATH", "")])
    return env


def run(root, key, cmd, env=None):
    log = root / "logs" / (key + ".txt")
    log.parent.mkdir(exist_ok=True)
    with log.open("w", encoding="utf8") as f:
        proc = subprocess.run(
            [str(x) for x in cmd],
            cwd=REPO,
            stdout=f,
            stderr=subprocess.STDOUT,
            env=env or runtime_env(root),
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    output = log.read_text(encoding="utf8", errors="replace")
    if proc.returncode:
        raise ValueError(f"{key} failed. See {log}\n{output[-1700:]}")
    return output


def npm(key, *args):
    return [shutil.which("npm.cmd" if os.name == "nt" else "npm") or "npm", "run", key, "--", *args]


def start(root, pdf, drafts=None, review=None, models="auto", **_):
    pdf = Path(pdf).resolve()
    require(pdf.is_file() and pdf.suffix.lower() == ".pdf", "Choose one PDF. Use a separate job per book.")
    require(not pdf.is_relative_to(root), "The source PDF must be outside the job.")
    name = slug(pdf)
    marker = root / "job.json"
    if marker.exists():
        cfg = read(marker)
        require(
            cfg["source"] == str(pdf) and cfg["sha256"] == sha256(pdf),
            "Changed PDF or different edition. Use a new job.",
        )
        if cfg.get("initialized"):
            return status(root)
    else:
        require(not root.exists() or not any(root.iterdir()), "Use an empty private job directory.")
        root.mkdir(parents=True, exist_ok=True)
        cfg = dict(
            version=1,
            source=str(pdf),
            sha256=sha256(pdf),
            key=name,
            drafts=str(Path(drafts).resolve() if drafts else root / "extraction"),
            review=str(Path(review).resolve() if review else root / "model-review"),
            ownDrafts=not drafts,
            ownReview=not review,
            models=models,
        )
        write_json(marker, cfg)
    ex = Path(cfg["drafts"])
    review = Path(cfg["review"])
    if cfg["ownDrafts"]:
        run(
            root,
            "extract",
            [sys.executable, "-I", "-B", HERE / "extract_pdf.py", pdf, "--out", ex, "--ocr", "compare"],
        )
    proof = ex / name / "proofing"
    src = read(proof / "source.json")
    require(src["sha256"] == cfg["sha256"], "Extraction belongs to a different PDF")
    report = read(proof / "report.json")
    require(
        not report["errors"] and report["extracted"] == src["pages"], "Complete extraction before importing."
    )
    if cfg["ownReview"] and cfg["models"] != "off":
        try:
            run(
                root,
                "models",
                [
                    MODEL_PY if MODEL_PY.is_file() else sys.executable,
                    "-I",
                    "-B",
                    HERE / "pdf_model_review.py",
                    pdf,
                    "--out",
                    review,
                    "--drafts",
                    ex,
                    "--numbers",
                    "required" if cfg["models"] == "required" else "auto",
                ],
            )
        except ValueError as e:
            if cfg["models"] == "required":
                raise
            cfg["modelWarning"] = str(e)
    if (review / "review-index.json").is_file():
        source = next((b for b in read(review / "review-index.json")["books"] if b["folder"] == name), None)
        require(source and source["sha256"] == cfg["sha256"], "Model review source mismatch.")
        if {page["page"] for page in source["pages"]} != set(range(1, src["pages"] + 1)):
            require(cfg["models"] != "required", "Required model review is missing pages.")
            cfg["modelWarning"] = "Partial model coverage. Check missing pages in print."
    elif not cfg["ownReview"] or cfg["models"] == "required":
        raise ValueError("Missing model review index.")
    else:
        cfg.setdefault("modelWarning", "No model review. Compare all pages with print.")
    work = root / "work"
    if not work.exists():
        staging = root / "pending-work"
        shutil.copytree(ex / name / "work", staging, dirs_exist_ok=True)
        staging.rename(work)
    for p in ("test/empty-fg", "test/home/Packs", "test/profile", "evidence", "history", "reviews"):
        (root / p).mkdir(parents=True, exist_ok=True)
    games = run(root, "games-before", npm("kpack:verify", "--games"))
    if "Discovery warning:" in games:
        cfg["discoveryWarning"] = "Inspect unreadable archives in logs/games-before.txt."
    cfg.update(initialized=True, pages=src["pages"], cleanGames=games.strip().splitlines()[-1])
    write_json(marker, cfg)
    return status(root)


def job(root):
    cfg = read(root / "job.json")
    require(cfg.get("initialized"), "Resume start before continuing.")
    return cfg, root / "work"


def ledger(w):
    with (w / "ledger.csv").open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def resolve_pages(w, row, entries=None):
    keys = [
        k.strip().removeprefix("reference.refmanualdata.") for k in row["pack_record"].split(";") if k.strip()
    ]
    if entries is None:
        entries = [
            p for c in read(w / "book-index.json")["chapters"] for s in c["sections"] for p in s["pages"]
        ]
    paths = [child(w, p["file"]) for p in entries if p["key"] in keys]
    require(
        len(paths) == len(keys) and (keys or row["content"] == "blank"), "Page has no valid book-index target"
    )
    return paths


def page(root, number, **_):
    cfg, w = job(root)
    require(1 <= number <= cfg["pages"], "Number outside PDF")
    proof = Path(cfg["drafts"]) / cfg["key"] / "proofing"
    key = f"p{number:04d}"
    report = read(proof / "data" / (key + ".json"))
    row = ledger(w)[number - 1]
    model = Path(cfg["review"]) / "review-index.json"
    checks = {}
    if model.exists():
        b = next(b for b in read(model)["books"] if b["folder"] == cfg["key"])
        checks = next((p for p in b["pages"] if p["page"] == number), {})
    return dict(
        page=number,
        ledger=row,
        scan=str(proof / "scans" / (key + ".webp")),
        drafts=list(map(str, resolve_pages(w, row))),
        flags=report["flags"],
        numeric=len(report["differences"]),
        layout=str(proof / "data" / (key + ".json")),
        comparison=checks,
        comparisonRoot=str(model.parent),
    )


def plan(root):
    cfg, w = job(root)
    p = read(root / "plan.json")
    for k in ("title", "game", "role", "kind", "cases"):
        require(p.get(k), f"plan.json needs {k}")
    for k in ("title", "game"):
        require(
            p[k].strip() not in (".", "..")
            and p[k] == p[k].strip()
            and not re.search(r'[\\/:*?"<>|\x00-\x1f]', p[k]),
            "Use safe stable title/game identifiers, displayTitle for punctuation.",
        )
    require(p["kind"] in KINDS and p["role"] in ROLES and p["game"] != "Any", "Check kind, role or game")
    require(
        len({c["id"] for c in p["cases"]}) == len(p["cases"])
        and all(
            isinstance(c.get("id"), str)
            and c["id"].strip()
            and c.get("expected")
            and c.get("action")
            and type(c["page"]) is int
            and 1 <= c["page"] <= cfg["pages"]
            for c in p["cases"]
        ),
        "Each source case needs a unique id, PDF page, action and expected outcome.",
    )
    return p


def status(root, **_):
    cfg, w = job(root)
    rows = ledger(w)
    require(
        [r["pdf_page"] for r in rows] == list(map(str, range(1, cfg["pages"] + 1))),
        "Ledger does not cover this PDF.",
    )
    todo = []
    shared = None
    for i, r in enumerate(rows, 1):
        review = root / f"reviews/{i}.json"
        if r["checked"] == "yes" and review.is_file():
            if shared is None:
                shared = review_inputs(w)
            proof = read(review)
            if (
                proof.get("source") == cfg["sha256"]
                and proof.get("page") == i
                and proof.get("digest") == review_hash(w, r, shared)
            ):
                continue
        todo.append(i)
    missing = [n for n in ("plan.json", "work/inventory.json", "work/notes.md") if not (root / n).is_file()]
    current = root / "candidate.json"
    candidate = read(current) if current.exists() else None
    if candidate and not fresh(root, w, candidate):
        candidate = None
    source_ok = Path(cfg["source"]).is_file() and sha256(Path(cfg["source"])) == cfg["sha256"]
    observed = root / "observations.json"
    played = candidate and observed.is_file() and read(observed).get("sha256") == candidate["sha256"]
    if not source_ok:
        step = "Changed or missing PDF. Restore the source or start a separate job."
    elif missing:
        step = "Inventory the source and record expected tests before building. See sections 2, 4 and 8."
    elif not candidate:
        step = "Inspect and repair work files. Run build for a private candidate."
    elif todo:
        step = (
            "Compare print with the built pages. Correct the work and rebuild, or record each reviewed page."
        )
    elif not played:
        step = "Play this candidate in the isolated GUI. Record actual case results and evidence."
    else:
        step = "Run verify with this candidate."
    verified = root / "verdict.json"
    verdict = read(verified) if verified.exists() else {}
    if (
        source_ok
        and played
        and verdict.get("sha256") == candidate["sha256"]
        and verdict.get("blocked")
        and verdict.get("report") == sha256(observed)
    ):
        step = "Investigate the recorded playtest failure under section 11.1 before release."
    if (
        candidate
        and not todo
        and verdict.get("sha256") == candidate["sha256"]
        and (root / "observations.json").is_file()
        and verdict.get("report") == sha256(root / "observations.json")
        and verdict.get("ledger") == sha256(w / "ledger.csv")
        and verdict.get("ready")
        and (w / "playtest.md").is_file()
        and verdict.get("playtest") == sha256(w / "playtest.md")
        and source_ok
        and all(
            child(root / "evidence", path).is_file() and sha256(child(root / "evidence", path)) == value
            for path, value in verdict["evidence"].items()
        )
        and (root / "ready" / Path(candidate["path"]).name).is_file()
        and sha256(root / "ready" / Path(candidate["path"]).name) == candidate["sha256"]
    ):
        step = "Verified and playtested"
    return dict(
        job=str(root),
        pdf=cfg["source"],
        sha256=cfg["sha256"],
        work=str(w),
        guide=str(GUIDE),
        initialGames=cfg["cleanGames"],
        pages=len(rows),
        remaining=len(todo),
        firstUnchecked=todo[0] if todo else None,
        missing=missing,
        next=step,
        candidate=candidate,
        blocked=verdict.get("blocked", []) if played and verdict.get("report") == sha256(observed) else [],
        ready=step == "Verified and playtested",
        warnings=[cfg[k] for k in ("modelWarning", "discoveryWarning") if cfg.get(k)],
        review=str(Path(cfg["drafts"]) / "index.html"),
        crossCheck=str(Path(cfg["review"]) / "index.html"),
    )


def fresh(root, w, c):
    f = Path(c["path"])
    return (
        f.resolve().is_relative_to((root / "test/home/Packs").resolve())
        and f.is_file()
        and sha256(f) == c["sha256"]
        and identity(w) == c["inputs"]
        and (root / "plan.json").is_file()
        and sha256(root / "plan.json") == c["plan"]
    )


def approve(root, number, note, folio="", section="", **_):
    cfg, w = job(root)
    page(root, number)
    c = read(root / "candidate.json")
    require(fresh(root, w, c), "Candidate has changed. Rebuild and compare the affected page.")
    require(sha256(Path(cfg["source"])) == cfg["sha256"], "PDF changed")
    require(
        note and section and note.strip() and section.strip(),
        "Record a section and a visual comparison note.",
    )
    rows = ledger(w)
    row = rows[number - 1]
    require(
        row["content"] in ("reflowed", "blank") or row["content"].startswith("facsimile:"),
        "Resolve the page type first.",
    )
    row.update(checked="yes", notes=note, printed_folio=folio, section=section)
    f = io.StringIO(newline="")
    writer = csv.DictWriter(f, fieldnames=list(row), lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    write_json(
        root / f"reviews/{number}.json",
        dict(page=number, source=cfg["sha256"], pack=c["sha256"], digest=review_hash(w, row), note=note),
    )
    retire(root)
    atomic(w / "ledger.csv", f.getvalue())
    return dict(reviewed=number, remaining=status(root)["remaining"])


def review_inputs(w):
    # One pass over shared art per verification, even for a large book.
    return (
        [p for c in read(w / "book-index.json")["chapters"] for s in c["sections"] for p in s["pages"]],
        sha256(w / "book-index.json"),
        [
            (p.relative_to(w).as_posix(), sha256(p))
            for p in sorted(w.rglob("*"))
            if p.suffix.lower() in (".webp", ".png", ".jpg", ".jpeg", ".gif", ".webm", ".mp4")
        ],
    )


def review_hash(w, row, shared=None):
    entries, index, media = shared or review_inputs(w)
    return hash_json([row, [sha256(f) for f in resolve_pages(w, row, entries)], index, media])


def retire(root):
    # Never leave an older release in ready/ after an edit, rebuild or failed retest.
    verdict = root / "verdict.json"
    if not verdict.is_file() or not read(verdict).get("ready"):
        return
    for path in (root / "ready").glob("*.kpack"):
        require(
            sha256(path) == read(verdict)["sha256"], "Unrecognized file in ready. Preserve it separately."
        )
        archive = root / "history" / str(time.time_ns()) / "withdrawn"
        archive.mkdir(parents=True)
        path.rename(archive / path.name)
    verdict.rename(root / "history" / f"{time.time_ns()}-verdict.json")


def make_extras(w, p):
    """Expand reviewed data only. Each printed table and rollable record share a checked specification."""
    title = p["title"]
    prefix = re.sub("[^a-z0-9]+", "-", title.lower()).strip("-")
    require(prefix, "Choose a stable ASCII-compatible title.")
    result = []

    def add(kind, key, name, data, visibility):
        require(KEY.fullmatch(key) and re.fullmatch(r"[a-z][a-z0-9_]*", kind), "Invalid record key/type")
        require(visibility in ("gm", "all", "owner"), "Invalid visibility")
        path = f"{kind}.{key}"
        result.append(
            dict(
                id=f"{prefix}:{path}",
                source=title,
                type=kind,
                name=name,
                visibility=visibility,
                data={**data, "name": name, "fgPath": path + "@" + title},
            )
        )

    specs = w / "record-specs.json"
    for item in read(specs) if specs.is_file() else []:
        add(item["type"], item["key"], item["name"], item["data"], item.get("visibility", "gm"))
    for file in sorted((w / "tables").glob("*.json")):
        for t in read(file):
            rows = {
                f"id-{i:05}": dict(fromrange=a, torange=b, results={"id-00001": {"result": text}})
                for i, (a, b, text) in enumerate(t["rows"], 1)
            }
            add(
                "tables",
                t["key"],
                t["title"],
                dict(dice=t["dice"], mod=0, resultscols=1, labelcol1=t["label"], tablerows=rows),
                t.get("visibility", "gm"),
            )
    if result or (w / "generated-extras.json").exists():
        target = w / "extra-records.json"
        marker = w / "generated-extras.json"
        require(
            not target.exists() or (marker.exists() and read(marker)["sha256"] == sha256(target)),
            "Existing hand-edited extras. Reconcile them with record-specs.json before generating.",
        )
        write_json(target, result)
        write_json(marker, {"sha256": sha256(target)})


def build(root, **_):
    cfg, w = job(root)
    require(sha256(Path(cfg["source"])) == cfg["sha256"], "PDF changed")
    p = plan(root)
    retire(root)
    inv = read(w / "inventory.json")
    require(
        (w / "notes.md").is_file()
        and (w / "notes.md").read_text(encoding="utf-8-sig").strip()
        and inv["things"]
        and all(
            t.get("type") and t.get("name") and type(t.get("page")) is int and 1 <= t["page"] <= cfg["pages"]
            for t in inv["things"]
        ),
        "Inventory and source expectations are required",
    )
    game = w / "game.json"
    if game.is_file():
        definition = read(game)
        require(
            definition.get("format") == "maelstrom-game"
            and definition.get("id")
            and definition.get("blank", True) is True
            and p["role"] == "core"
            and p["kind"] == "rules"
            and definition["name"] == p["game"]
            and definition.get("version") == 2
            and definition.get("profile") == "custom",
            "Check the defining core and custom profile",
        )
        require(
            inv.get("approvedByUser", {}).get("gameJson") == p["game"], "See section 2 for a defining core."
        )
    require(not (w / "ruleset.json").exists(), "PDF packs use game.json")
    cover = p.get("cover", "images/cover.webp")
    require(child(w, cover).is_file(), "Provide a cover from the PDF in work/images/cover.webp")
    manifest = dict(
        format="kraken-pack",
        version=3,
        name=p["title"],
        title=p.get("displayTitle", p["title"]),
        ruleset=p["game"],
        kind=p["kind"],
        group=p.get("group", ""),
        cover=cover,
        **{"from": {"kind": "pdf", "name": Path(cfg["source"]).name}},
    )
    for key in ("author", "order", "parent", "calendar"):
        if key in p:
            manifest[key] = p[key]
    target = w / "kraken-pack.json"
    if target.is_file():
        old = read(target)
        require(
            old.get("name") == p["title"] and old.get("ruleset") == p["game"],
            "Conflicting work manifest. Start a separate job.",
        )
    write_json(target, manifest)
    for chapter in read(w / "book-index.json")["chapters"]:
        for section in chapter["sections"]:
            for entry in section["pages"]:
                require(child(w, entry["file"]).is_file(), "Missing indexed fragment")
    if list((w / "tables").glob("*.json")):
        run(root, "tables", [sys.executable, "-I", "-B", HERE / "check_roll_tables.py", w])
    make_extras(w, p)
    run(root, "records", [sys.executable, "-I", "-B", HERE / "build_book_records.py", w])
    records = read(w / "records.json")
    want = Counter((r["type"], r["name"]) for r in inv["things"])
    got = Counter((r["type"], r["name"]) for r in records)
    require(not want - got, f"Missing inventory records: {list((want - got).elements())[:10]}")
    env = runtime_env(root)
    packs = Path(env["KRAKEN_PACKS"])
    candidate = child(packs, p["game"] + "/" + p["title"] + ".kpack")
    if candidate.exists():
        prev = read(root / "candidate.json") if (root / "candidate.json").is_file() else {}
        require(
            prev.get("path") == str(candidate) and prev.get("sha256") == sha256(candidate),
            "An unrelated or changed pack occupies this path. Preserve it and isolate the test.",
        )
    stage = root / "history" / str(time.time_ns())
    stage.mkdir()
    run(root, "make", npm("kpack:make", w, "--out", stage))
    files = list(stage.glob("*/*.kpack"))
    require(len(files) == 1, "Expected one archive in the staging directory")
    f = files[0]
    with zipfile.ZipFile(f) as z:
        require(
            json.loads(z.read("records.json")) == records
            and all(
                json.loads(z.read("kraken-pack.json")).get(k) == v
                for k, v in manifest.items()
                if k != "group"
            )
            and ("game.json" in z.namelist()) == game.is_file(),
            "Builder disagreement. Preserve this archive.",
        )
        if game.is_file():
            require(json.loads(z.read("game.json")) == read(game), "Game changed in the archive")
    run(root, "archive", npm("kpack:check", f))
    run(root, "reader", ["node", HERE / "check_book_reader.mjs", REPO, f])
    run(root, "lists", npm("pack-lists", f))
    atomic(candidate, f.read_bytes())
    c = dict(
        path=str(candidate),
        preserved=str(f),
        sha256=sha256(f),
        plan=sha256(root / "plan.json"),
        inputs=identity(w),
        counts=dict(Counter(r["type"] for r in records)),
    )
    write_json(root / "candidate.json", c)
    games = run(root, "games-after", npm("kpack:verify", "--games"))
    require("Discovery warning:" not in games, "Inspect logs/games-after.txt before testing.")
    require(
        p["game"] in games.strip().splitlines()[-1].removeprefix("Games Maelstrom plays: ").split(", "),
        "Game not discovered in the isolated folder. Check the defining pack and edition.",
    )
    return status(root)


def probe(root, **_):
    """Check the packed game's manual constructor without accessing campaign state."""
    cfg, w = job(root)
    c = read(root / "candidate.json")
    require(
        fresh(root, w, c) and sha256(Path(cfg["source"])) == cfg["sha256"], "Test the unchanged candidate."
    )
    diagnostic = json.loads(run(root, "character", ["node", HERE / "check_book_character.mjs", c["path"]]))
    require(diagnostic["sha256"] == c["sha256"], "Candidate changed during diagnostics.")
    return diagnostic


def observe(root, **_):
    """Record a diagnostic test independently of page review or release."""
    cfg, w = job(root)
    c = read(root / "candidate.json")
    require(
        fresh(root, w, c) and sha256(Path(cfg["source"])) == cfg["sha256"],
        "Rebuild after a source or work change.",
    )
    retire(root)
    report = read(root / "observations.json")
    require(
        isinstance(report.get("active"), list) and isinstance(report.get("tests"), list),
        "Specify active packs and tests as lists.",
    )
    require(
        report["sha256"] == c["sha256"] and report.get("build") and report.get("campaign"),
        "Playtest must identify the tested archive, MVTT build and campaign.",
    )
    cases = {t["id"]: t for t in plan(root)["cases"]}
    tests = report["tests"]
    require(Counter(t["id"] for t in tests) == Counter(cases.keys()), "Missing, repeated or unknown test IDs")
    lines = [
        "# Playtest",
        f"Campaign {report['campaign']}",
        f"Build {report['build']}",
        f"Pack SHA-256 {c['sha256']}",
        "Active packs " + ", ".join(report["active"]),
    ]
    require(plan(root)["title"] in report["active"], "The candidate must be active during the play test.")
    for t in tests:
        case = cases[t["id"]]
        proof = child(root / "evidence", t["evidence"])
        require(
            proof.is_file()
            and proof.stat().st_size
            and t["role"]
            and t["actual"].strip()
            and t["verdict"] in ("pass", "fail", "blocked", "untested"),
            f"Case {t['id']} lacks GUI evidence. Diagnose using section 11.1.",
        )
        lines.extend(
            [
                f"## {t['id']} · PDF {case['page']}",
                f"{t['role']} — {case['action']}",
                "Expected " + case["expected"],
                "Observed " + t["actual"],
                f"Evidence {proof.name} {sha256(proof)}",
                "Verdict " + t["verdict"],
            ]
        )
    blocked = [t["id"] for t in tests if t["verdict"] != "pass"]
    for finding in report.get("issues", []):
        require(
            finding["reason"].strip()
            and finding["evidence"]
            and child(root / "evidence", finding["evidence"]).is_file(),
            "Record evidence and the reason for each issue.",
        )
        blocked.append(finding["reason"])
        lines.append("Additional failure " + finding["reason"] + " (" + finding["evidence"] + ")")
    if (w / "game.json").is_file():
        diagnostic = probe(root)
        require(len(diagnostic["tests"]) == 2, "Missing manual character diagnostics.")
        for check in diagnostic["tests"]:
            lines.append("Host blank check " + json.dumps(check, ensure_ascii=False))
            if not check["pass"]:
                blocked.append(
                    "Manual character mismatch for "
                    + check["role"]
                    + ". Compare with GUI and logs/character.txt."
                )
    atomic(w / "playtest.md", "\n".join(lines) + "\n")
    result = dict(
        ready=False,
        sha256=c["sha256"],
        blocked=blocked,
        report=sha256(root / "observations.json"),
        ledger=sha256(w / "ledger.csv"),
        playtest=sha256(w / "playtest.md"),
        evidence={t["evidence"]: sha256(child(root / "evidence", t["evidence"])) for t in tests},
    )
    write_json(root / "verdict.json", result)
    return result


def verify(root, **_):
    cfg, w = job(root)
    c = read(root / "candidate.json")
    result = observe(root)
    require(not status(root)["remaining"], "Finish page comparisons first.")
    output = run(root, "verify", npm("kpack:verify", c["path"], "--pdf", cfg["source"], "--work", w))
    require(re.search(r"^DONE:", output, re.M), "Verifier did not print DONE")
    require(fresh(root, w, c), "Archive or inputs changed during verification")
    require(
        sha256(root / "observations.json") == result["report"]
        and sha256(w / "ledger.csv") == result["ledger"]
        and sha256(w / "playtest.md") == result["playtest"]
        and sha256(Path(cfg["source"])) == cfg["sha256"]
        and all(
            sha256(child(root / "evidence", name)) == digest for name, digest in result["evidence"].items()
        ),
        "Evidence or source changed during verification.",
    )
    if result["blocked"]:
        return dict(**result, verification=output)
    target = root / "ready" / Path(c["path"]).name
    require(not target.exists(), "An unrelated file occupies the release path.")
    data = Path(c["path"]).read_bytes()
    require(hashlib.sha256(data).hexdigest() == c["sha256"], "Candidate changed during release.")
    atomic(target, data)
    write_json(root / "verdict.json", {**result, "ready": True})
    return dict(ready=True, path=str(target), sha256=c["sha256"], verification=output)


def put(root, path, text, **_):
    """Write authoring inputs only. The agent can also author these files directly."""
    job(root)
    require(
        re.fullmatch(
            r"(?:plan|observations)\.json|work/(?:(?:game|inventory|book-index|record-specs)\.json|notes\.md|pages/[a-z0-9-]+\.html|tables/[a-z0-9-]+\.json)",
            path,
        ),
        "Unsupported authoring path",
    )
    dest = child(root, path)
    if path.endswith(".json"):
        json.loads(text)
    retire(root)
    if dest.is_file():
        atomic(root / "history" / str(time.time_ns()) / path, dest.read_bytes())
    atomic(dest, text)
    return dict(path=str(dest), sha256=sha256(dest))


ACTIONS = {f.__name__: f for f in (start, status, page, put, build, approve, probe, observe, verify)}


def dispatch(action, job, **values):
    root = Path(job).resolve()
    require(
        not root.is_relative_to(REPO) and root != Path(root.anchor),
        "Use a dedicated job outside the source tree.",
    )
    if action in ("page", "approve"):
        require(type(values.get("number")) is int, "Supply a PDF page number.")
    if action == "start":
        require(values.get("pdf"), "Supply a PDF path.")
    if action == "put":
        require(
            values.get("path") and isinstance(values.get("text"), str), "Supply an authoring path and text."
        )
    return ACTIONS[action](root, **values)


if __name__ == "__main__":
    a = argparse.ArgumentParser(description=__doc__)
    a.add_argument("action", choices=ACTIONS)
    a.add_argument("--job", required=True, type=Path)
    a.add_argument("--pdf")
    a.add_argument("--drafts")
    a.add_argument("--review")
    a.add_argument("--models", choices=["auto", "required", "off"], default="auto")
    a.add_argument("--number", type=int)
    a.add_argument("--note")
    a.add_argument("--folio", default="")
    a.add_argument("--section")
    a.add_argument("--path")
    a.add_argument("--text")
    try:
        args = a.parse_args()
        result = dispatch(**vars(args))
        print(json.dumps(result, ensure_ascii=True))
        if args.action == "verify" and not result["ready"]:
            sys.exit(2)
    except Exception as e:
        print(json.dumps({"error": str(e), "action": "Check the first discrepancy using section 11.1."}))
        sys.exit(1)
