"""What a conversion lost: every record of a book as Fantasy Grounds has it (A), against the same record in its
Maelstrom pack (B), field by field, for any book. A is read raw, not through Maelstrom's converter, so the
converter's own losses show; it is read as FG shows it (its line breaks, relative and empty links, encodings), so
only real losses are named. A is one of:
  - the module file (.mod: its db.xml and client.xml);
  - a store book FG keeps encrypted, loaded in a running FG with the Kraken Agent Bridge connected (its name);
  - the FG campaign a book was exported from (its db.xml zipped as a .mod, with --campaign: its rules sit at the top,
    the exported book has them under reference; its own play, characters and the tracker, is not the book's).

  python scripts/check-fg-conversion.py "<module.mod>" "<pack.kpack>"               [--json out.json]
  python scripts/check-fg-conversion.py "D&D Ghosts of Saltmarsh" "<pack.kpack>"   (the book loaded in FG)
  python scripts/check-fg-conversion.py "<campaign db.xml as .mod>" "<pack.kpack>" --campaign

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

REPO = Path(__file__).resolve().parent.parent
book, pack = sys.argv[1], sys.argv[2]
out_json = sys.argv[sys.argv.index("--json") + 1] if "--json" in sys.argv else None
ID = re.compile(r"^id-\d+$")
# A: a module file (.mod, read raw from its zip: db.xml and client.xml, as FG loads it), or a book loaded in a running
# FG (its name), read through the Kraken Agent Bridge (a store book FG keeps encrypted).
FROM_FILE = book.lower().endswith(".mod") and os.path.isfile(book)
# --campaign: A is a campaign's db.xml (zipped as a .mod) a book was exported from: its rules sit at the top, not
# under reference, and its own play (characters, the tracker, settings) is not the book's
CAMPAIGN = "--campaign" in sys.argv
CAMPAIGN_ONLY = {"charsheet", "combattracker", "currencies", "export", "languages", "settings", "options", "partysheet", "calendar", "effects", "modifiers", "colorlist", "options", "partyinformation", "ps"}


def batch(steps):
    import fgu_mcp  # noqa: E402
    r = fgu_mcp.call_tool("fgu_batch", {"steps": steps, "timeout": 600})
    if not r.get("ok"):
        raise RuntimeError(json.dumps(r)[:600])
    return [s["data"] for s in r["data"]["steps"]]


def fg_data_folder():
    """Fantasy Grounds' data folder, as Maelstrom finds it (electron/importers/fgModule.cjs fgDataFolder): KRAKEN_FG_DATA,
    else FG's own Data folder setting (the DataDir value alone of HKCU\\Software\\SmiteWorks\\Fantasy Grounds), else
    FG's default. (The GM's choice in Maelstrom's Settings is the app's: set KRAKEN_FG_DATA to the same folder.)"""
    if os.environ.get("KRAKEN_FG_DATA"):
        return Path(os.environ["KRAKEN_FG_DATA"])
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\SmiteWorks\Fantasy Grounds") as key:
            own = Path(os.path.expandvars(str(winreg.QueryValueEx(key, "DataDir")[0])).rstrip("\\/"))
        if own.is_dir():
            return own
    except (ImportError, OSError):
        pass
    return Path(os.environ["APPDATA"]) / "SmiteWorks" / "Fantasy Grounds"


if not FROM_FILE:
    sys.path.insert(0, str(fg_data_folder() / "extensions" / "KrakenAgentBridge" / "server"))

# ---- A: the book as FG has it, raw --------------------------------------------
INDEX = {"library", "list", "lists"}  # FG's sidebar index of the book (and reference.*lists), not records
FILE_ROOTS = {}
if FROM_FILE:
    import zipfile
    with zipfile.ZipFile(book) as z:
        names = {n.lower(): n for n in z.namelist()}
        for part in ("db.xml", "client.xml"):
            if part not in names:
                continue
            # In its own encoding (the file's declaration: iso-8859-1, utf-8...); a file that says iso-8859-1 but holds
            # UTF-8 (Hog’s, written by a tool) is read as UTF-8, as Maelstrom reads it.
            raw = z.read(names[part])
            try:
                text_xml = raw.decode("utf-8")
                root_el = ET.fromstring(re.sub(r"^<\?xml[^>]*\?>", "", text_xml.lstrip("﻿")))
            except (UnicodeDecodeError, ET.ParseError):
                root_el = ET.fromstring(raw)
            for child in root_el:
                if child.tag in FILE_ROOTS:
                    FILE_ROOTS[child.tag].extend(list(child))
                else:
                    FILE_ROOTS[child.tag] = child
    roots = sorted(FILE_ROOTS)
    strip = ""
else:
    strip = "@" + book
    roots = sorted(batch([{"cmd": "call", "args": {"package": "DB", "fn": "getRoot", "args": [book]}},
                          {"cmd": "call", "args": {"package": "DB", "fn": "getChildren", "args": [{"$ref": "1.result.1"}]}}])[1]["result"][0].keys())


def text_of(el):
    """A leaf's value as text: formatted text and links whole (their markup), else its text."""
    kind = el.get("type", "")
    if kind == "formattedtext" or len(el):
        # its words before the first tag too ("Two main subraces...<listlink>")
        return re.sub(r"\s+", " ", (el.text or "") + "".join(ET.tostring(child, encoding="unicode") for child in el)).strip()
    return (el.text or "").strip()


def leaves(el, prefix, out):
    for child in el:
        tag = "#" if ID.match(child.tag) else child.tag
        path = f"{prefix}.{tag}" if prefix else tag
        kind = child.get("type", "")
        # a picture's layers (type image, with children) are fields like any other: looked inside
        if kind in ("formattedtext", "windowreference", "token", "dice", "string", "number") or (kind == "image" and not len(child)) or not len(child):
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
    if FROM_FILE:
        el = FILE_ROOTS[root]
    else:
        xml = batch([{"cmd": "db_xml", "args": {"paths": [root + strip], "strip": strip}}])[0]["xml"][root + strip]
        if not xml:
            continue
        el = ET.fromstring(xml)
    # a root that is one record (FG's <license>: its children are fields, each with a type)
    if len(el) and all(child.get("type") for child in el):
        A[root] = (root, leaves(el, "", {}))
        continue
    for path, rec in records_of(el, root):
        if re.search(r"^reference\.[a-z_]*lists($|\.)", path):
            continue
        # two records of one key (in two categories): the first, as Maelstrom's converter keeps it
        A.setdefault(path, (root, leaves(rec, "", {})))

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
        if "recordname" in value and "class" in value and set(value) <= {"class", "recordname"}:  # a link (a map pin has x and y too)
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


def fg_shows(text):
    """A's value as FG shows it: its written line break (the two characters backslash n) is a line break."""
    return str(text).replace("\\n", "\n")


EMPTY_LINK = {"power", "item", "npc", "spell", "imagewindow", "reference_manualtextwide", "encounter", "battle", "table", "tables"}


def norm(text):
    text = str(text)
    text = re.sub(r"<[^>]+>", " ", text)
    text = text.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", '"').replace("&#39;", "'")
    text = re.sub(r"\s+", " ", text).strip()
    # FG's own notations that mean the same in Maelstrom: a link written "class path" (a path relative to the record,
    # "....inventorylist.id-00002", or ".." too), a path ending "@book" or "@*", a picture "file@book", an empty link
    # (its class alone). A's written line break is read as FG shows it (fg_shows); a literal backslash-n left in B is
    # a loss.
    text = re.sub(r"^[a-z_0-9]+ (\.*[a-z_0-9-]*\.\S*(@.*)?|\.\.)$", r"\1", text, flags=re.I)
    if text.lower() in EMPTY_LINK:
        text = ""
    if re.match(r"^(tokens|images|campaign)/", text, re.I) or re.match(r"^[a-z_0-9]+\.\S+@", text, re.I):
        text = re.sub(r"@[^@]*$", "", text)
    # a campaign's picture ("campaign/images/x.webp") is its exported module's "images/x.webp"
    text = re.sub(r"^campaign/", "", text, flags=re.I)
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
    # A campaign (--campaign: its db.xml as A) keeps its rules at the top (spell.id-00001); the module FG exports
    # from it puts them under reference (reference.spells.id-00001)
    if not rec and CAMPAIGN:
        root, _, key = path.partition(".")
        for section in (f"{root}s", f"{root}es", root, f"{root}data", "equipment" if root == "item" else "", "spells" if root == "spell" else ""):
            if section and B.get(f"reference.{section}.{key}"):
                rec = B[f"reference.{section}.{key}"]
                break
        if not rec and root in CAMPAIGN_ONLY:
            continue
    if not rec:
        # FG's book (reference.refmanualdata) is one node of pages; Maelstrom keeps each page as a record
        if path.endswith(".refmanualdata") and any(k.startswith(path + ".") for k in B):
            continue
        missing[section].append(path)
        continue
    got = flat(rec["data"], "", {})
    got_norm = {k: norm(v) for k, v in got.items()}
    for field, value in fields.items():
        value = fg_shows(value)
        # a coin row of none (FG lists PP to CP empty): Maelstrom keeps only coins there are
        if field in ("locked",) or (CAMPAIGN and field.endswith("allowplayerdrawing")) or value == "" or (field.startswith("coinlist.") and (value in ("0",) or fields.get(field.rsplit(".", 1)[0] + ".amount") in ("0", None))):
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
            # a price Maelstrom gave an item the book prices "Free" or not at all, the book's kept beside it (bookcost)
            if field == "cost" and norm(got.get("bookcost", "")) == a:
                continue
            # an empty link (a class with no record) kept as none
            if re.search(r"(link|shortcut)$", field) and re.fullmatch(r"[a-z_0-9]+", a) and b == "":
                continue
            if field.endswith("token") or (field.endswith("picture") and re.match(r"^(images|tokens|portraits)/", a) and re.match(r"^(images|tokens|portraits|art:)", b)):
                continue
            # numbers written differently (1 and 1.0), dice (1d1 and d1)
            # (a decimal comma, "0,5", is the number 0.5)
            a = re.sub(r"^(-?\d*),(\d+)$", r"\1.\2", a)
            if re.sub(r"^1d", "d", a) == re.sub(r"^1d", "d", b) or (re.fullmatch(r"-?(\d+|\d*\.\d+)", a) and re.fullmatch(r"-?(\d+|\d*\.\d+)", b) and float(a) == float(b)):
                continue
            # where they part, with a little before it
            at = next((i for i, (x, y) in enumerate(zip(a, b)) if x != y), min(len(a), len(b)))
            changed[section][field].append((path, a[max(0, at - 30):at + 60], b[max(0, at - 30):at + 60]))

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
