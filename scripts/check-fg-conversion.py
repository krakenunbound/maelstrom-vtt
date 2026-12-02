"""What a conversion lost: every record of a book as Fantasy Grounds has it (A), against the same record in its
Maelstrom pack (B), field by field. For any book: FG must be running with the book loaded and the Kraken Agent
Bridge connected. A is read raw from FG (the bridge's db_xml), not through Maelstrom's converter, so the
converter's own losses show.

  python scripts/check-fg-conversion.py "D&D Ghosts of Saltmarsh" "<pack.kpack>"   [--json out.json]

Prints, per section: records in A, records missing from B, and each field that A has and B lost or changed
(how many records, with an example), most first. Exit 1 when anything is lost."""
import json
import os
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(os.environ["APPDATA"]) / "SmiteWorks" / "Fantasy Grounds" / "extensions" / "KrakenAgentBridge" / "server"))
import fgu_mcp  # noqa: E402

REPO = Path(__file__).resolve().parent.parent
book, pack = sys.argv[1], sys.argv[2]
out_json = sys.argv[sys.argv.index("--json") + 1] if "--json" in sys.argv else None
ID = re.compile(r"^id-\d+$")


def batch(steps):
    r = fgu_mcp.call_tool("fgu_batch", {"steps": steps, "timeout": 600})
    if not r.get("ok"):
        raise RuntimeError(json.dumps(r)[:600])
    return [s["data"] for s in r["data"]["steps"]]


# ---- A: the book in FG, raw ---------------------------------------------------
strip = "@" + book
roots = sorted(batch([{"cmd": "call", "args": {"package": "DB", "fn": "getRoot", "args": [book]}},
                      {"cmd": "call", "args": {"package": "DB", "fn": "getChildren", "args": [{"$ref": "1.result.1"}]}}])[1]["result"][0].keys())
INDEX = {"library", "list"}  # FG's sidebar index of the book, not records


def text_of(el):
    """A leaf's value as text: formatted text and links whole (their markup), else its text."""
    kind = el.get("type", "")
    if kind == "formattedtext" or len(el):
        return re.sub(r"\s+", " ", "".join(ET.tostring(child, encoding="unicode") for child in el) or (el.text or "")).strip()
    return (el.text or "").strip()


def leaves(el, prefix, out):
    for child in el:
        tag = "#" if ID.match(child.tag) else child.tag
        path = f"{prefix}.{tag}" if prefix else tag
        kind = child.get("type", "")
        if kind in ("formattedtext", "windowreference", "token", "image", "dice", "string", "number") or not len(child):
            out[path] = text_of(child)
        else:
            leaves(child, path, out)
    return out


def records_of(section_el, section, depth=0):
    """A section's records: an element with a name of its own; a category (FG's <category>) or a container
    (a rulebook's reference.npcdata, reference.classdata...) is looked inside."""
    for child in section_el:
        if child.tag == "category":
            yield from records_of(child, section, depth)
        elif len(child):
            named = child.find("name") is not None and not len(child.find("name"))
            if child.tag == "refmanualindex":
                yield f"{section}.{child.tag}", child   # the book's contents, one record
            elif not named and depth < 2 and all(len(grand) for grand in child):
                yield from records_of(child, f"{section}.{child.tag}", depth + 1)
            else:
                yield f"{section}.{child.tag}", child


A = {}
for root in roots:
    if root in INDEX:
        continue
    xml = batch([{"cmd": "db_xml", "args": {"paths": [root + strip], "strip": strip}}])[0]["xml"][root + strip]
    if not xml:
        continue
    el = ET.fromstring(xml)
    for path, rec in records_of(el, root):
        A[path] = (root, leaves(rec, "", {}))

# ---- B: the pack, as Maelstrom reads it --------------------------------------
dump = subprocess.run(["node", "-e", f"""
const fm = require({json.dumps(str(REPO / 'electron' / 'importers' / 'fgModule.cjs'))});
const r = fm.readModule({json.dumps(pack)});
const out = {{}};
for (const x of r.records) if (x.data && x.data.fgPath) out[String(x.data.fgPath).split('@')[0]] = {{ type: x.type, name: x.name, data: x.data }};
process.stdout.write(JSON.stringify(out));
"""], capture_output=True, text=True, encoding="utf-8", cwd=REPO, timeout=600)
if dump.returncode:
    raise RuntimeError(dump.stderr[-800:])
B = json.loads(dump.stdout)


def flat(value, prefix, out):
    if isinstance(value, dict):
        if "recordname" in value and "class" in value:  # a link
            out[prefix] = value.get("recordname", "")
            return out
        for key, child in value.items():
            if key in ("fgPath", "fgCategory"):
                continue
            tag = "#" if ID.match(key) else key
            flat(child, f"{prefix}.{tag}" if prefix else tag, out)
    elif isinstance(value, list):
        for child in value:
            flat(child, prefix, out)
    else:
        out[prefix] = "" if value is None else str(value)
    return out


def norm(text):
    text = str(text)
    text = re.sub(r"<[^>]+>", " ", text)
    text = text.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", '"').replace("&#39;", "'")
    text = re.sub(r"\s+", " ", text).strip()
    # FG's own notations that mean the same in Maelstrom: a link written "class path", a path ending "@book" or "@*",
    # a picture "file@book". (FG's written line break is NOT forgiven: B must hold a real line break, as FG shows it.)
    text = re.sub(r"^[a-z_0-9]+ ([a-z_0-9]+\.\S+(@.*)?)$", r"\1", text, flags=re.I)
    if re.match(r"^(tokens|images|campaign)/", text, re.I) or re.match(r"^[a-z_0-9]+\.\S+@", text, re.I):
        text = re.sub(r"@[^@]*$", "", text)
    # FG's dice as a list ("d6,d6", "d12,d8") is Maelstrom's count ("2d6", "d12+d8")
    if re.fullmatch(r"(d\d+,)+d\d+", text, re.I):
        sides = text.lower().split(",")
        text = f"{len(sides)}{sides[0]}" if len(set(sides)) == 1 else "+".join(sides)
    text = re.sub(r"\+ ", "+", text)
    return re.sub(r"\s+", " ", text).strip().lower()


lost = defaultdict(lambda: defaultdict(list))      # section -> field -> [record]
changed = defaultdict(lambda: defaultdict(list))
missing = defaultdict(list)
total = defaultdict(int)
for path, (section, fields) in A.items():
    total[section] += 1
    rec = B.get(path)
    if not rec:
        # FG's book (reference.refmanualdata) is one node of pages; Maelstrom keeps each page as a record
        if path.endswith(".refmanualdata") and any(k.startswith(path + ".") for k in B):
            continue
        missing[section].append(path)
        continue
    got = flat(rec["data"], "", {})
    got_norm = {k: norm(v) for k, v in got.items()}
    for field, value in fields.items():
        # a coin row of none (FG lists PP to CP empty): Maelstrom keeps only coins there are
        if field in ("locked",) or value == "" or (field.startswith("coinlist.") and (value in ("0",) or fields.get(field.rsplit(".", 1)[0] + ".amount") in ("0", None))):
            continue
        if field not in got:
            # a field kept under another spelling (FG's dice element as text) counts as kept when its value is there
            if norm(value) and any(v == norm(value) for v in got_norm.values()):
                continue
            lost[section][field].append(path)
        elif norm(value) != got_norm[field] and not (norm(value).replace(" ", "") == got_norm[field].replace(" ", "")):
            a, b = norm(value), got_norm[field]
            # A token's picture swapped for a better one (FG's stand-in letter token, Maelstrom's own creature art):
            # the art, not the record's data
            if field.endswith("token"):
                continue
            # numbers written differently (1 and 1.0), dice (1d1 and d1)
            if re.sub(r"^1d", "d", a) == re.sub(r"^1d", "d", b) or (re.fullmatch(r"-?\d+(\.\d+)?", a) and re.fullmatch(r"-?\d+(\.\d+)?", b) and float(a) == float(b)):
                continue
            changed[section][field].append((path, a[:80], b[:80]))

bad = 0
report = {}
for section in sorted(total):
    lines = []
    if missing[section]:
        lines.append(f"  MISSING records: {len(missing[section])} (e.g. {missing[section][:3]})")
    for field, recs in sorted(lost[section].items(), key=lambda kv: -len(kv[1])):
        lines.append(f"  lost   {field}: {len(recs)} records (e.g. {recs[0]})")
    for field, recs in sorted(changed[section].items(), key=lambda kv: -len(kv[1])):
        p, a, b = recs[0]
        lines.append(f"  change {field}: {len(recs)} records (e.g. {p}: FG {a!r} -> MVTT {b!r})")
    bad += bool(lines)
    print(f"{'FAIL' if lines else 'ok'} {section}: {total[section]} records")
    for line in lines[:25]:
        print(line)
    if len(lines) > 25:
        print(f"  ...and {len(lines) - 25} more fields")
    report[section] = {"records": total[section], "missing": missing[section], "lost": {k: v for k, v in lost[section].items()}, "changed": {k: v for k, v in changed[section].items()}}
if out_json:
    Path(out_json).write_text(json.dumps(report, indent=1), encoding="utf-8")
sys.exit(1 if bad else 0)
