"""Compile manually checked monster stat blocks into Maelstrom NPC records, by the book's stat-block layout.

--layout becmi (default): D&D BECMI-style stat tables. The source is a JSON of reviewed page and stat group
  definitions; each <!-- monster stats: <key> --> marker in a template page is filled with the checked table.
--layout 5e: D&D 5E / SRD stat blocks, the 2014 layout ("Armor Class 15 (leather armor)", STR..CHA, "Challenge 1/4
  (50 XP)") or the 2024 one ("AC 15 Initiative +2 (12)", "Str 8 -1 -1", "CR 1/4 (XP 50; PB +2)"), read as the app's
  own Import NPC reads them (shared/dnd5e/statblock.mjs).
--layout generic: any game's short block: the name, then labelled values ("AC 13, HP 7 (2d8), Attacks 1 spear,
  Damage 1d6, Move 30'"); lines without a label are the creature's text.
For 5e and generic the source is a text file of checked stat blocks, one after another, each block's first line its
name, blocks separated by a line of three or more dashes (---). Every layout writes monster-records.json.
"""
import argparse
import json
import re
from pathlib import Path
from xml.sax.saxutils import escape

STAT_FIELDS = (
    ("Armor Class", "ac"), ("Hit Dice", "hd"), ("Move", "move"),
    ("Attacks", "attacks"), ("Damage", "damage"), ("No. Appearing", "noappearing"),
    ("Save As", "saveas"), ("Morale", "morale"), ("Treasure Type", "treasure"),
    ("Alignment", "alignment"), ("XP value", "xp"),
)
MARKER = re.compile(r"^<!-- monster stats: ([a-z0-9-]+) -->$", re.MULTILINE)


def render_table(group):
    rows = group["rows"]
    headings = group.get("headings", [])
    columns = len(headings) or 1
    if len(rows) != len(STAT_FIELDS) or any(len(row) != columns for row in rows):
        raise ValueError(f"{group['key']}: each statistic must have a cell for every column")
    markup = ["<table>"]
    if headings:
        markup.append("<tr><th></th>" + "".join(f"<th><i>{escape(label)}</i></th>" for label in headings) + "</tr>")
    for (label, _), row in zip(STAT_FIELDS, rows):
        cells = "".join(f"<td>{escape(cell).replace(chr(10), '<br/>')}</td>" for cell in row)
        markup.append(f"<tr><td>{label}:</td>{cells}</tr>")
    markup.append("</table>")
    return "\n".join(markup)


def dice_from_range(match):
    low, high = map(int, match.groups())
    # Basic DM p. 16 uses a die per minimum point when it maps to a regular die.
    regular = {2, 3, 4, 6, 8, 10, 12, 20, 100}
    for flat in range(low):
        roll_count = low - flat
        faces, remainder = divmod(high - flat, roll_count)
        if not remainder and faces in regular:
            suffix = f"+{flat}" if flat else ""
            return f"{roll_count}d{faces}{suffix}"
    return match.group()


def playable_damage(markup):
    if re.fullmatch(r"By weapon(?: \+ \d+)?", markup, re.IGNORECASE):
        bonus = "".join(markup.split()[2:])
        return f"1d6{bonus} or {markup.lower()}"
    return re.sub(r"(?<![\w-])(\d+)-(\d+)(?![\w-])", dice_from_range, markup)


def records_for_group(group, pack, slug):
    for position, monster in enumerate(group.get("playable", [])):
        if monster is None:
            continue
        column = monster.get("column", position)
        fields = {field: group["rows"][index][column] for index, (_, field) in enumerate(STAT_FIELDS)}
        fields["damage"] = playable_damage(fields["damage"])
        fields.update(monster.get("overrides", {}))
        for field in ("ac", "morale", "xp"):
            try:
                fields[field] = int(fields[field])
            except (TypeError, ValueError):
                fields.pop(field)
        key = monster["id"]
        title = monster["name"]
        yield {
            "id": f"{slug}:npc.{key}", "type": "npc", "name": title,
            "visibility": "gm", "source": pack,
            "data": {"name": title, "fgPath": f"npc.{key}@{pack}", **fields, "text": monster["text"]},
        }


# ---- D&D 5E / SRD: a port of shared/dnd5e/statblock.mjs (the app's Import NPC), field for field.
STATS = ("strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma")
SHORT = {"str": "strength", "dex": "dexterity", "con": "constitution", "int": "intelligence", "wis": "wisdom", "cha": "charisma"}
SECTIONS = (
    (re.compile(r"^traits$", re.I), "traits"),
    (re.compile(r"^actions$", re.I), "actions"),
    (re.compile(r"^bonus actions$", re.I), "bonusactions"),
    (re.compile(r"^reactions$", re.I), "reactions"),
    (re.compile(r"^legendary actions$", re.I), "legendaryactions"),
    (re.compile(r"^lair actions$", re.I), "lairactions"),
    (re.compile(r"^mythic actions$", re.I), "mythicactions"),
)
SIZES = ("tiny", "small", "medium", "large", "huge", "gargantuan")
XP_BY_CR = {"0": 10, "1/8": 25, "1/4": 50, "1/2": 100, "1": 200, "2": 450, "3": 700, "4": 1100, "5": 1800, "6": 2300, "7": 2900,
            "8": 3900, "9": 5000, "10": 5900, "11": 7200, "12": 8400, "13": 10000, "14": 11500, "15": 13000, "16": 15000,
            "17": 18000, "18": 20000, "19": 22000, "20": 25000, "21": 33000, "22": 41000, "23": 50000, "24": 62000,
            "25": 75000, "26": 90000, "27": 105000, "28": 120000, "29": 135000, "30": 155000}
IM = re.I | re.M | re.A


def signed_number(value):
    return int(re.sub(r"\s+", "", re.sub("[−–—]", "-", str(value))))


def bonus_of(score):
    return (score - 10) // 2


def clean_block(text):
    text = str(text or "").replace("\r", "")
    text = re.sub("[−–—]", lambda dash: dash.group() if dash.group() == "—" else "-", text)
    text = re.sub(r"[ \t]+", " ", text)
    return re.sub(r" ?\n ?", "\n", text)


def parse_5e(block):
    """One 5E stat block (2014 or 2024 layout) into an NPC record's data; problems name what it lacks."""
    text = clean_block(block).strip()
    lines = [line.strip() for line in text.split("\n") if line.strip()]
    problems = []
    data = {"name": "", "size": "", "type": "", "alignment": "", "ac": 10, "hp": 1, "hd": "", "speed": "30 ft.", "abilities": {},
            "initiative": {"misc": 0}, "skills": "", "damageresistances": "", "damagevulnerabilities": "", "damageimmunities": "",
            "conditionimmunities": "", "senses": "", "languages": "", "cr": "0", "xp": 0}
    data["name"] = re.sub(r"\s+", " ", lines.pop(0) if lines else "").strip()
    # "Small Humanoid (Goblinoid), Neutral Evil"
    kind = lines.pop(0) if lines and any(lines[0].lower().startswith(size) for size in SIZES) else ""
    if kind:
        left, *alignment = kind.split(",")
        words = left.strip().split(" ")
        size_words = []
        while words and (words[0].lower() in SIZES or words[0].lower() == "or"):
            size_words.append(words.pop(0))
        data["size"] = " ".join(size_words)
        data["type"] = " ".join(words)
        data["alignment"] = ",".join(alignment).strip()
    else:
        problems.append("No size, type and alignment line.")

    header = []
    while lines and not any(pattern.search(lines[0]) for pattern, _ in SECTIONS) and not (
            any(re.match(r"^(challenge|cr)\b", line, re.I | re.A) for line in header) and re.match(r"^[A-Z][^.]{0,70}\.\s", lines[0])):
        header.append(lines.pop(0))
    joined = "\n".join(header)

    ac = re.search(r"(?:armor class|^ac)\s*(\d+)", joined, IM)
    if ac:
        data["ac"] = int(ac.group(1))
    else:
        problems.append("No Armor Class.")
    init = re.search(r"initiative\s*([+-]\s*\d+)", joined, re.I)
    hp = re.search(r"(?:hit points|^hp)\s*(\d+)\s*(\([^)]*\))?", joined, IM)
    if hp:
        data["hp"] = int(hp.group(1))
        data["hd"] = re.sub(r"\s+", " ", hp.group(2)) if hp.group(2) else ""
    else:
        problems.append("No hit points.")
    speed = re.search(r"^speed\s+(.+)$", joined, IM)
    if speed:
        data["speed"] = speed.group(1).strip()

    saves = {}
    modern = list(re.finditer(r"\b(str|dex|con|int|wis|cha)\s+(\d{1,2})\s+([+-]\s*\d+)\s+([+-]\s*\d+)", joined, re.I | re.A))
    if len(modern) >= 6:
        for match in modern:
            stat = SHORT[match.group(1).lower()]
            score = int(match.group(2))
            save = signed_number(match.group(4))
            data["abilities"][stat] = {"score": score, "bonus": bonus_of(score), "savemodifier": save - bonus_of(score)}
            if save != bonus_of(score):
                saves[stat] = save
    else:
        scores = list(re.finditer(r"(\d{1,2})\s*\(\s*([+-]\s*\d+)\s*\)", joined))[:6]
        if len(scores) == 6:
            for stat, match in zip(STATS, scores):
                data["abilities"][stat] = {"score": int(match.group(1)), "bonus": bonus_of(int(match.group(1))), "savemodifier": 0}
        else:
            problems.append("No ability scores (STR to CHA).")
            for stat in STATS:
                data["abilities"][stat] = {"score": 10, "bonus": 0, "savemodifier": 0}
        listed = re.search(r"^saving throws\s+(.+)$", joined, IM)
        for match in re.finditer(r"\b(str|dex|con|int|wis|cha)\w*\s*([+-]\s*\d+)", listed.group(1) if listed else "", re.I | re.A):
            stat = SHORT[match.group(1).lower()[:3]]
            saves[stat] = signed_number(match.group(2))
            data["abilities"][stat]["savemodifier"] = saves[stat] - data["abilities"][stat]["bonus"]
    for stat in STATS:
        data["abilities"].setdefault(stat, {"score": 10, "bonus": 0, "savemodifier": 0})
    save_words = [f"{stat[0].upper()}{stat[1:3]} {'+' if value >= 0 else ''}{value}" for stat, value in saves.items()]
    if save_words:
        data["savingthrows"] = ", ".join(save_words)
    if init:
        data["initiative"] = {"misc": signed_number(init.group(1)) - data["abilities"]["dexterity"]["bonus"]}

    def field(pattern):
        found = re.search(pattern, joined, IM)
        return found.group(1).strip() if found else ""

    data["skills"] = field(r"^skills\s+(.+)$")
    data["damagevulnerabilities"] = field(r"^(?:damage )?vulnerabilities\s+(.+)$")
    data["damageresistances"] = field(r"^(?:damage )?resistances\s+(.+)$")
    # 2024 "Immunities Fire; Charmed, Frightened": damage before the semicolon, conditions after.
    immunities = field(r"^immunities\s+(.+)$")
    if immunities:
        parts = immunities.split(";")
        data["damageimmunities"] = parts[0].strip()
        data["conditionimmunities"] = parts[1].strip() if len(parts) > 1 else ""
    data["damageimmunities"] = data["damageimmunities"] or field(r"^damage immunities\s+(.+)$")
    data["conditionimmunities"] = data["conditionimmunities"] or field(r"^condition immunities\s+(.+)$")
    gear = field(r"^gear\s+(.+)$")
    if gear:
        data["gear"] = gear
    data["senses"] = field(r"^senses\s+(.+)$")
    data["languages"] = field(r"^languages\s+(.+)$")
    cr = re.search(r"^(?:challenge|cr)\s+([\d/]+)\s*(?:\(([^)]*)\))?", joined, IM)
    if cr:
        data["cr"] = cr.group(1)
        xp = re.search(r"([\d,]+)\s*xp|xp\s*([\d,]+)", cr.group(2) or "", re.I)
        data["xp"] = int((xp.group(1) or xp.group(2)).replace(",", "")) if xp else XP_BY_CR.get(cr.group(1), 0)
    else:
        problems.append("No challenge rating.")

    # The entries: "Name. Text..." under their sections; before any section they are traits.
    current = "traits"
    entries = {}
    for line in lines:
        section = next((key for pattern, key in SECTIONS if pattern.search(line)), None)
        if section:
            current = section
            continue
        start = re.match(r"^([A-Z][^.:]{0,80}?(?:\([^)]{0,40}\))?)[.:]\s+(.*)$", line)
        bucket = entries.setdefault(current, [])
        if start and (not bucket or re.search(r"[.!?)\"]$", bucket[-1]["desc"]) or not re.match(r"^[a-z]", start.group(1))):
            bucket.append({"name": start.group(1).strip(), "desc": start.group(2).strip()})
        elif bucket:
            bucket[-1]["desc"] = re.sub(r"(\w)- (\w)", r"\1\2", f"{bucket[-1]['desc']} {line}", flags=re.A)
        else:
            bucket.append({"name": "", "desc": line})
    for key, rows in entries.items():
        kept = [row for row in rows if row["name"] or row["desc"]]
        if kept:
            data[key] = {f"id-{index:05}": row for index, row in enumerate(kept, 1)}
    if not data["name"]:
        problems.append("No name on the first line.")
    return data, problems


# ---- Generic: "Name" then labelled values (AC, HP, Attacks...), in any order, on lines or after commas.
GENERIC_LABELS = (
    ("Armor Class", "ac"), ("AC", "ac"), ("Hit Points", "hp"), ("HP", "hp"), ("Hit Dice", "hd"), ("HD", "hd"),
    ("Attacks", "attacks"), ("Attack", "attacks"), ("Damage", "damage"), ("Movement", "move"), ("Move", "move"),
    ("Speed", "speed"), ("Morale", "morale"), ("Save As", "saveas"), ("Saves", "saves"), ("Alignment", "alignment"),
    ("XP", "xp"), ("Special", "special"),
)
GENERIC_LABEL = re.compile(r"(?:^|(?<=[,;\n]))[ \t]*(" + "|".join(re.escape(label) for label, _ in GENERIC_LABELS) + r")\b[ \t]*:?[ \t]*", re.M)


def parse_generic(block):
    """One short stat block: the name, then labelled values; unlabelled lines become the creature's text."""
    lines = [line.strip() for line in clean_block(block).strip().split("\n") if line.strip()]
    name = re.sub(r"\s+", " ", lines[0]).strip() if lines else ""
    body = "\n".join(lines[1:])
    keys = dict(GENERIC_LABELS)
    data = {"name": name}
    labels = list(GENERIC_LABEL.finditer(body))
    for index, match in enumerate(labels):
        end = labels[index + 1].start() if index + 1 < len(labels) else len(body)
        value = body[match.end():end]
        # A value runs to the next label, or to the end of its line.
        value = value.split("\n")[0].strip().rstrip(",;").strip()
        data[keys[match.group(1)]] = value
    text = [line for line in lines[1:] if not GENERIC_LABEL.match(line)]
    problems = []
    for field, label in (("ac", "AC"), ("hp", "HP")):
        number = re.match(r"(\d+)\s*(?:\((.*)\))?", str(data.get(field, "")))
        if not number:
            problems.append(f"No {label}.")
            continue
        data[field] = int(number.group(1))
        if number.group(2):
            data["actext" if field == "ac" else "hd"] = data.get("actext" if field == "ac" else "hd") or number.group(2).strip()
    if not data.get("attacks"):
        problems.append("No attacks.")
    for field in ("morale", "xp"):
        if field in data:
            number = re.fullmatch(r"([\d,]+)", data[field])
            if number:
                data[field] = int(number.group(1).replace(",", ""))
    if text:
        data["text"] = "".join(f"<p>{escape(line)}</p>" for line in text)
    if not name:
        problems.append("No name on the first line.")
    return data, problems


PARSERS = {"5e": parse_5e, "generic": parse_generic}


def text_records(source_text, layout, pack, slug):
    """Every stat block of a text file (blocks split by a --- line) as an NPC record."""
    records = []
    for block in re.split(r"^\s*-{3,}\s*$", source_text, flags=re.M):
        if not block.strip():
            continue
        data, problems = PARSERS[layout](block)
        if problems:
            raise ValueError(f"{data.get('name') or block.strip()[:40]!r}: {' '.join(problems)}")
        key = re.sub(r"[^a-z0-9]+", "-", data["name"].lower()).strip("-")
        records.append({
            "id": f"{slug}:npc.{key}", "type": "npc", "name": data["name"], "visibility": "gm", "source": pack,
            "data": {"name": data["name"], "fgPath": f"npc.{key}@{pack}", **{k: v for k, v in data.items() if k != "name"}},
        })
    return records


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("source", type=Path, help="becmi: JSON with reviewed page and stat group definitions; 5e, generic: a text file of checked stat blocks split by --- lines")
    parser.add_argument("book", type=Path, help="pack source folder")
    parser.add_argument("--layout", choices=("becmi", "5e", "generic"), default="becmi", help="the book's stat-block layout (default becmi)")
    args = parser.parse_args()
    pack = json.loads((args.book / "kraken-pack.json").read_text(encoding="utf-8"))["name"]
    slug = re.sub(r"[^a-z0-9]+", "-", pack.lower()).strip("-")
    if args.layout != "becmi":
        records = text_records(args.source.read_text(encoding="utf-8"), args.layout, pack, slug)
        if not records:
            raise ValueError(f"{args.source}: no stat blocks")
        if len({record["id"] for record in records}) != len(records):
            raise ValueError("two stat blocks have the same name: give each its own")
        (args.book / "monster-records.json").write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"Wrote {len(records)} NPC records ({args.layout} stat blocks).")
        return
    pages = json.loads(args.source.read_text(encoding="utf-8"))
    records = []
    output_pages = []
    for page in pages:
        by_key = {group["key"]: group for group in page["groups"]}
        html_path = args.source.parent / page["template"]
        markup = html_path.read_text(encoding="utf-8")
        if set(MARKER.findall(markup)) != by_key.keys():
            raise ValueError(f"{html_path}: stat groups and template markers must match")
        output_pages.append((args.book / page["file"], MARKER.sub(lambda match: render_table(by_key[match[1]]), markup)))
        for group in page["groups"]:
            records.extend(records_for_group(group, pack, slug))
    if len({record["id"] for record in records}) != len(records):
        raise ValueError("duplicate NPC record IDs in stat groups")
    for path, markup in output_pages:
        path.write_text(markup, encoding="utf-8")
    (args.book / "monster-records.json").write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Rendered {len(output_pages)} Bestiary pages and wrote {len(records)} NPC records.")


if __name__ == "__main__":
    main()
