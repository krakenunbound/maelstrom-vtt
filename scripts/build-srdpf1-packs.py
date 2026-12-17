#!/usr/bin/env python3
"""
Build 4 standalone, OGL v1.0a-compliant, richly illustrated & magazine-formatted
bundled Pathfinder 1E SRD books in games/packs/PFRPG/.

Sources:
- Pure first-party Paizo PRD Open Game Content (devonjones/PSRD-Data SQLite DBs)
- Bespoke crimson-and-brass covers in games/srd-pf1/covers/
- Fresh ComfyUI paintings in games/srd-pf1/art/ (monsters, tokens, spell schools, prestige classes)
- Borrowed custom Kraken 3.5e artwork (races, classes, skills, chapters, items, magic items, monsters)

Formatting:
- Uses native MVTT Book Reader formattedtext markup (<h>, <list><li>, <frame>, <table>, <b>, <i>, <linklist>)
- Multi-block editorial spreads (imageright, imageleft, image banners, parchment-framed tables)
- Proper image.layers.layer.bitmap blocks + registered image records for the Images & Maps tab

Usage:
    python scripts/build-srdpf1-packs.py
"""

from __future__ import annotations

import html
import io
import json
import os
import re
import sqlite3
import urllib.request
import zipfile
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "games" / "packs" / "PFRPG"
SRD35_DIR = ROOT / "games" / "packs" / "D&D 3.5E"
KRAKEN_35E_DIR = Path(r"C:\Users\The Kraken\Documents\Maelstrom VTT\Packs\D&D 3.5E")
COVERS_DIR = ROOT / "games" / "srd-pf1" / "covers"
COMFY_ART_DIR = ROOT / "games" / "srd-pf1" / "art"
GAME_DEF_FILE = ROOT / "games" / "srd-pf1" / "PFRPG.game.json"

SCRATCH_PSRD = Path(
    r"C:\Users\The Kraken\.gemini\antigravity\brain\2ede2ac4-263a-46a7-8aef-aed74ad8182b\scratch\psrd"
)
CACHE_PSRD = ROOT / ".cache" / "psrd"
PSRD_DIR = SCRATCH_PSRD if (SCRATCH_PSRD / "book-cr.db").exists() else CACHE_PSRD

PSRD_BASE_URL = "https://raw.githubusercontent.com/devonjones/PSRD-Data/master/"
PSRD_DBS = ["book-cr.db", "book-b1.db", "book-ogl.db"]

LIST_OF = {
    "refpage": "pages",
    "npc": "npcs",
    "item": "items",
    "spell": "spells",
    "spelldesc": "spells",
    "encounter": "story",
    "story": "story",
    "battle": "encounters",
    "treasureparcels": "parcels",
    "table": "tables",
    "tables": "tables",
    "image": "images",
    "class": "classes",
    "race": "races",
    "feat": "feats",
    "skill": "skills",
    "specialability": "other",
    "license": "other",
    "refindex": "other",
}

OGL_1_0A_FT = """<h>OPEN GAME LICENSE Version 1.0a</h>
<p>The following text is the property of Wizards of the Coast, Inc. and is Copyright 2000 Wizards of the Coast, Inc ("Wizards"). All Rights Reserved.</p>
<list>
<li><b>1. Definitions:</b> (a) "Contributors" means the copyright and/or trademark owners who have contributed Open Game Content; (b) "Derivative Material" means copyrighted material including derivative works and translations (including into other computer languages), potation, modification, correction, addition, extension, upgrade, improvement, compilation, abridgment or other form in which an existing work may be recast, transformed or adapted; (c) "Distribute" means to reproduce, license, rent, lease, sell, broadcast, publicly display, transmit or otherwise distribute; (d) "Open Game Content" means the game mechanic and includes the methods, procedures, processes and routines to the extent such content does not embody the Product Identity and is an enhancement over the prior art and any additional content clearly identified as Open Game Content by the Contributor, and means any work covered by this License, including translations and derivative works under copyright law, but specifically excludes Product Identity. (e) "Product Identity" means product and product line names, logos and identifying marks including trade dress; artifacts, creatures, characters, stories, storylines, plots, thematic elements, dialogue, incidents, language, artwork, symbols, designs, depictions, likenesses, formats, poses, concepts, themes and graphic, photographic and other visual or audio representations; names and descriptions of characters, spells, enchantments, personalities, teams, personas, likenesses and special abilities; places, locations, environments, creatures, equipment, magical or supernatural abilities or effects, logos, symbols, or graphic designs; and any other trademark or registered trademark clearly identified as Product identity by the owner of the Product Identity, and which specifically excludes the Open Game Content; (f) "Trademark" means the logos, names, mark, sign, motto, designs that are used by a Contributor to identify itself or its products or the associated products contributed to the Open Game License by the Contributor; (g) "Use", "Used" or "Using" means to use, Distribute, copy, edit, format, modify, translate and otherwise create Derivative Material of Open Game Content; (h) "You" or "Your" means the licensee in terms of this agreement.</li>
<li><b>2. The License:</b> This License applies to any Open Game Content that contains a notice indicating that the Open Game Content may only be Used under and in terms of this License. You must affix such a notice to any Open Game Content that you Use. No terms may be added to or subtracted from this License except as described by the License itself. No other terms or conditions may be applied to any Open Game Content distributed using this License.</li>
<li><b>3. Offer and Acceptance:</b> By Using the Open Game Content You indicate Your acceptance of the terms of this License.</li>
<li><b>4. Grant and Consideration:</b> In consideration for agreeing to use this License, the Contributors grant You a perpetual, worldwide, royalty-free, non-exclusive license with the exact terms of this License to Use, the Open Game Content.</li>
<li><b>5. Representation of Authority to Contribute:</b> If You are contributing original material as Open Game Content, You represent that Your Contributions are Your original creation and/or You have sufficient rights to grant the rights conveyed by this License.</li>
<li><b>6. Notice of License Copyright:</b> You must update the COPYRIGHT NOTICE portion of this License to include the exact text of the COPYRIGHT NOTICE of any Open Game Content You are copying, modifying or distributing, and You must add the title, the copyright date, and the copyright holder's name to the COPYRIGHT NOTICE of any original Open Game Content you Distribute.</li>
<li><b>7. Use of Product Identity:</b> You agree not to Use any Product Identity, including as an indication as to compatibility, except as expressly licensed in another, independent Agreement with the owner of each element of that Product Identity. You agree not to indicate compatibility or co-adaptability with any Trademark or Registered Trademark in conjunction with a work containing Open Game Content except as expressly licensed in another, independent Agreement with the owner of such Trademark or Registered Trademark. The use of any Product Identity in Open Game Content does not constitute a challenge to the ownership of that Product Identity. The owner of any Product Identity used in Open Game Content shall retain all rights, title and interest in and to that Product Identity.</li>
<li><b>8. Identification:</b> If you distribute Open Game Content You must clearly indicate which portions of the work that you are distributing are Open Game Content.</li>
<li><b>9. Updating the License:</b> Wizards or its designated Agents may publish updated versions of this License. You may use any authorized version of this License to copy, modify and distribute any Open Game Content originally distributed under any version of this License.</li>
<li><b>10. Copy of this License:</b> You MUST include a copy of this License with every copy of the Open Game Content You distribute.</li>
<li><b>11. Use of Contributor Credits:</b> You may not market or advertise the Open Game Content using the name of any Contributor unless You have written permission from the Contributor to do so.</li>
<li><b>12. Inability to Comply:</b> If it is impossible for You to comply with any of the terms of this License with respect to some or all of the Open Game Content due to statute, judicial order, or governmental regulation then You may not Use any Open Game Content so affected.</li>
<li><b>13. Termination:</b> This License will terminate automatically if You fail to comply with all terms herein and fail to cure such breach within 30 days of becoming aware of the breach. All sublicenses shall survive the termination of this License.</li>
<li><b>14. Reformation:</b> If any provision of this License is held to be unenforceable, such provision shall be reformed only to the extent necessary to make it enforceable.</li>
</list>
<h>15. COPYRIGHT NOTICE</h>
<frame>
<p>Open Game License v 1.0a Copyright 2000, Wizards of the Coast, Inc.</p>
<p>System Reference Document. Copyright 2000, Wizards of the Coast, Inc.; Authors Jonathan Tweet, Monte Cook, Skip Williams, based on material by E. Gary Gygax and Dave Arneson.</p>
<p>Pathfinder Roleplaying Game Reference Document. © 2011, Paizo Publishing, LLC; Author: Paizo Publishing, LLC.</p>
<p>Pathfinder Roleplaying Game Core Rulebook. © 2009, Paizo Publishing, LLC; Author: Jason Bulmahn, based on material by Jonathan Tweet, Monte Cook, and Skip Williams.</p>
<p>Pathfinder Roleplaying Game Bestiary. © 2009, Paizo Publishing, LLC; Author: Jason Bulmahn, based on material by Jonathan Tweet, Monte Cook, and Skip Williams.</p>
<p>SRD PF1 Compendium for Maelstrom VTT. Open Game Content compiled and formatted for Maelstrom VTT under OGL v1.0a. Original cover art, illustrations, portraits, tokens, and Maelstrom VTT packaging are Product Identity of Maelstrom VTT.</p>
</frame>
"""


def ensure_psrd_dbs() -> None:
    PSRD_DIR.mkdir(parents=True, exist_ok=True)
    for name in PSRD_DBS:
        dest = PSRD_DIR / name
        if not dest.exists():
            print(f"Downloading {name} from PSRD-Data...")
            req = urllib.request.Request(
                PSRD_BASE_URL + name, headers={"User-Agent": "Maelstrom-VTT-SRD-Builder/1.0"}
            )
            with urllib.request.urlopen(req, timeout=60) as r, open(dest, "wb") as f:
                f.write(r.read())


def slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", str(s or "").lower()).strip("-") or "item"


def norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", str(s or "").lower())


def strip_tags(s: str) -> str:
    txt = re.sub(r"<[^>]+>", " ", str(s or ""))
    txt = html.unescape(txt)
    return re.sub(r"\s+", " ", txt).strip()


def esc_xml(s: str) -> str:
    return (
        str(s or "")
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def scrub_pi(text: str, *, as_ft: bool = True) -> str:
    """Scrub Paizo Product Identity & convert HTML into native MVTT formattedtext tags (<h>, <list>, <b>, <i>, <table>)."""
    if not text:
        return ""
    out = str(text)
    # Remove/neutralize trademark & publisher mentions in rules text
    out = re.sub(r"\bPathfinder\s+Chronicler\b", "Chronicler", out, flags=re.I)
    out = re.sub(r"\bPathfinder\s+Roleplaying\s+Game\b", "PFRPG", out, flags=re.I)
    out = re.sub(r"\bPathfinder\s+RPG\b", "PFRPG", out, flags=re.I)
    out = re.sub(r"\bPathfinder\s+Society\b", "Explorers' Guild", out, flags=re.I)
    out = re.sub(r"\bPathfinder\b", "PFRPG", out, flags=re.I)
    out = re.sub(r"\bPaizo(?:\s+Publishing(?:,?\s*LLC)?)?\b", "the publisher", out, flags=re.I)
    out = re.sub(r"\bFantasy\s+Grounds\b", "Maelstrom VTT", out, flags=re.I)
    out = re.sub(r"\bSmiteWorks(?:\s+USA(?:,?\s*LLC)?)?\b", "Maelstrom VTT", out, flags=re.I)
    # Normalize entities into clean UTF-8 (XML-safe)
    out = out.replace("&mdash;", "—").replace("&mdash", "—")
    out = out.replace("&ndash;", "–").replace("&ndash", "–")
    out = out.replace("&ldquo;", "“").replace("&rdquo;", "”")
    out = out.replace("&lsquo;", "‘").replace("&rsquo;", "’")
    out = out.replace("&times;", "×").replace("&nbsp;", " ")
    out = out.replace("&frac12;", "1/2").replace("&frac14;", "1/4").replace("&frac34;", "3/4")
    # Remove dead external <a href="..."> links (preserve text)
    out = re.sub(r"<a\b[^>]*>([\s\S]*?)</a>", r"\1", out, flags=re.I)
    if as_ft:
        # Convert HTML headings & lists into MVTT formattedtext tags!
        out = re.sub(r"<h[1-6]\b[^>]*>", "<h>", out, flags=re.I)
        out = re.sub(r"</h[1-6]>", "</h>", out, flags=re.I)
        out = re.sub(r"<(?:ul|ol)\b[^>]*>", "<list>", out, flags=re.I)
        out = re.sub(r"</(?:ul|ol)>", "</list>", out, flags=re.I)
        out = re.sub(r"<blockquote\b[^>]*>", "<frame>", out, flags=re.I)
        out = re.sub(r"</blockquote>", "</frame>", out, flags=re.I)
        # Preserve colspan on td/th, strip class/id/style everywhere else
        def clean_td(m: re.Match[str]) -> str:
            tag = m.group(1).lower()
            attrs = m.group(2)
            cs = re.search(r'colspan\s*=\s*["\']?(\d+)', attrs, re.I)
            return f'<{tag} colspan="{cs.group(1)}">' if cs else f"<{tag}>"
        out = re.sub(r"<(td|th)\b([^>]*)>", clean_td, out, flags=re.I)
        out = re.sub(r"<(p|table|tr|li|b|i|em|strong|sup|sub|u)\b[^>]*>", r"<\1>", out, flags=re.I)
        out = re.sub(r"<caption\b[^>]*>([\s\S]*?)</caption>", r"<h>\1</h>", out, flags=re.I)
        out = re.sub(r"</?(?:thead|tbody|tfoot|div|span)\b[^>]*>", "", out, flags=re.I)
        # Fix bold-header captions that sat inside <table> -> move caption before table
        out = re.sub(r"<table>\s*<h>([^<]+)</h>", r"<h>\1</h>\n<table>", out, flags=re.I)
        # Ensure bare ampersands are XML-escaped
        out = re.sub(r"&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)", "&amp;", out)
    return out.strip()


def make_covers(cover_path: Path) -> tuple[bytes, bytes]:
    img = Image.open(cover_path).convert("RGB")

    def to_webp(max_w: int, max_h: int, quality: int = 84) -> bytes:
        copy = img.copy()
        copy.thumbnail((max_w, max_h), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        copy.save(buf, format="WEBP", quality=quality, method=6)
        return buf.getvalue()

    return to_webp(360, 540, 84), to_webp(720, 1080, 86)


def img_obj(rel_path: str) -> dict[str, Any]:
    """Exact MVTT/FG layered image object format required by electron/books.cjs bitmapIn()."""
    return {
        "color": "#FFFFFFFF",
        "layers": {
            "layer": {
                "name": Path(rel_path).name,
                "id": "0",
                "parentid": "-1",
                "type": "image",
                "bitmap": rel_path,
            }
        },
    }


def make_image_record(prefix: str, book_name: str, rel_path: str, title: str, visibility: str = "all", category: str = "Illustrations") -> dict[str, Any]:
    fg_path = f"image.img_{slug(Path(rel_path).stem)}"
    return {
        "id": f"{prefix}:{fg_path}"[:160],
        "type": "image",
        "name": title,
        "visibility": visibility,
        "source": book_name,
        "data": {
            "name": title,
            "image": img_obj(rel_path),
            "fgCategory": category,
            "fgPath": f"{fg_path}@{book_name}",
        },
    }


# ---------- Comprehensive Kraken + ComfyUI Art Library ----------

MONSTER_SYNONYMS: dict[str, list[str]] = {
    "aasimar": ["Planetouched, Aasimar, 1st-level Warrior", "Planetouched, Aasimar", "Aasimar"],
    "tiefling": ["Planetouched, Tiefling, 1st-level Warrior", "Planetouched, Tiefling", "Tiefling"],
    "bear, grizzly": ["Bear, Brown", "Brown Bear", "Bear, Black"],
    "centipede, giant": ["Monstrous Centipede, Medium", "Monstrous Centipede"],
    "centipede, house": ["Monstrous Centipede, Tiny", "Monstrous Centipede"],
    "scorpion, giant": ["Monstrous Scorpion, Large", "Monstrous Scorpion"],
    "spider, giant": ["Monstrous Spider, Medium", "Monstrous Spider"],
    "dolphin, orca": ["Whale, Orca", "Orca"],
    "dolphin": ["Porpoise", "Whale"],
    "dracolisk": ["Basilisk", "Half-Dragon"],
    "frog, giant": ["Giant Frog", "Toad"],
    "frog, poison": ["Toad"],
    "goblin": ["Goblin", "Goblin, 1st-Level Warrior"],
    "hobgoblin": ["Hobgoblin, 1st-Level Warrior", "Hobgoblin"],
    "kobold": ["Kobold", "Kobold, 1st-Level Warrior"],
    "orc": ["Orc", "Orc, 1st-Level Warrior"],
    "drow": ["Drow, 1st-Level Warrior", "Elf, Drow", "Drow"],
    "drow noble": ["Drow, 1st-Level Warrior", "Elf, Drow"],
    "duergar": ["Dwarf, Duergar", "Duergar"],
    "svirfneblin": ["Svirfneblin, 1st-Level Warrior", "Gnome, Svirfneblin"],
    "merfolk": ["Merfolk, 1st-Level Warrior", "Merfolk"],
    "hydra": ["Hydra, Five-Headed", "Hydra, Seven-Headed"],
    "kyton": ["Devil, Chain (Kyton)", "Chain devil"],
    "familiar, viper": ["Snake, Tiny Viper", "Snake, Small Viper"],
    "snake, venomous": ["Snake, Medium Viper", "Snake, Large Viper"],
    "herd animal, aurochs": ["Bison"],
    "skeletal champion": ["Human Warrior Skeleton", "Skeleton"],
    "werewolf": ["Lycanthrope, Werewolf, Hybrid Form", "Lycanthrope, Werewolf, Human Form"],
    "wererat (human form)": ["Lycanthrope, Wererat, Human Form"],
    "wererat (hybrid form)": ["Lycanthrope, Wererat, Hybrid Form"],
    "swarm, wasp": ["Swarm, Hellwasp", "Giant Wasp"],
    "swarm, army ant": ["Giant Ant, Worker", "Swarm, Locust"],
    "horse": ["Horse, Light", "Horse, Heavy"],
    "pony": ["Pony"],
    "dog": ["Dog", "Dog, Riding"],
    "dog, riding": ["Dog, Riding", "Riding Dog"],
    "octopus": ["Octopus"],
    "octopus, giant": ["Octopus, Giant"],
    "squid": ["Squid"],
    "squid, giant": ["Squid, Giant"],
    "rat, dire": ["Rat, Dire", "Dire Rat"],
    "wasp, giant": ["Giant Wasp", "Wasp, Giant"],
    "bat swarm": ["Swarm, Bat", "Bat Swarm"],
    "centipede swarm": ["Swarm, Centipede", "Centipede Swarm"],
    "spider swarm": ["Swarm, Spider", "Spider Swarm"],
    "rat swarm": ["Swarm, Rat", "Rat Swarm"],
}

SKILL_ART_MAP: dict[str, str] = {
    "acrobatics": "Tumble.webp",
    "appraise": "Appraise.webp",
    "bluff": "Bluff.webp",
    "climb": "Climb.webp",
    "craft": "Craft.webp",
    "diplomacy": "Deplomacy.webp",
    "disable device": "Disable Device.webp",
    "disguise": "Disguise.webp",
    "escape artist": "Escape Artist.webp",
    "fly": "Jump.webp",
    "handle animal": "Animal Handling.webp",
    "heal": "Heal.webp",
    "intimidate": "Intimidate.webp",
    "knowledge": "Knowledge.webp",
    "linguistics": "Desciper Script.webp",
    "perception": "Spot.webp",
    "perform": "Perform.webp",
    "profession": "Profession.webp",
    "ride": "Riding.webp",
    "sense motive": "Sense Motive.webp",
    "sleight of hand": "Slight of Hand.webp",
    "spellcraft": "Spellcraft.webp",
    "stealth": "Hide.webp",
    "survival": "Survival.webp",
    "swim": "Swim.webp",
    "use magic device": "Use Magic Device.webp",
}

RACE_ART_MAP: dict[str, str] = {
    "dwarf": "images/Dwarves.webp",
    "elf": "images/Elves.webp",
    "gnome": "images/Gnomes.webp",
    "half-elf": "images/Half-Elves.webp",
    "half-orc": "images/Half-Orcs.webp",
    "halfling": "images/Halflings.webp",
    "human": "images/Humans.webp",
}

CLASS_ART_MAP: dict[str, str] = {
    "barbarian": "images/chapter-three-classes/Barbarian.webp",
    "bard": "images/chapter-three-classes/Bard.webp",
    "cleric": "images/chapter-three-classes/Cleric.webp",
    "druid": "images/chapter-three-classes/Druid.webp",
    "fighter": "images/chapter-three-classes/Fighter.webp",
    "monk": "images/chapter-three-classes/Monk.webp",
    "paladin": "images/chapter-three-classes/Paladin.webp",
    "ranger": "images/chapter-three-classes/Ranger.webp",
    "rogue": "images/chapter-three-classes/Rogue.webp",
    "sorcerer": "images/chapter-three-classes/Sorcerer2.webp",
    "wizard": "images/chapter-three-classes/Wizard.webp",
}


class ArtLibrary:
    """Combines freshly rendered ComfyUI art + all of the Kraken's custom 3.5e book art libraries."""

    def __init__(self) -> None:
        self.item_art: dict[str, tuple[str, bytes]] = {}
        self.magic_art: dict[str, tuple[str, bytes]] = {}
        self.monster_portraits: dict[str, tuple[str, bytes, str]] = {}
        self.monster_tokens: dict[str, tuple[str, bytes, str]] = {}
        self.phb_art: dict[str, bytes] = {}
        self.dmg_art: dict[str, bytes] = {}
        self.spells_art: dict[str, bytes] = {}
        self.comfy_monsters: dict[str, bytes] = {}
        self.comfy_tokens: dict[str, bytes] = {}
        self.comfy_schools: dict[str, bytes] = {}
        self.comfy_prestige: dict[str, bytes] = {}
        self._load()

    def _load(self) -> None:
        # 1. Load freshly rendered ComfyUI art (highest priority for PF1-specific entries!)
        for folder, target in (
            (COMFY_ART_DIR / "monsters", self.comfy_monsters),
            (COMFY_ART_DIR / "tokens", self.comfy_tokens),
            (COMFY_ART_DIR / "schools", self.comfy_schools),
            (COMFY_ART_DIR / "prestige", self.comfy_prestige),
        ):
            if folder.is_dir():
                for p in folder.glob("*.webp"):
                    stem = re.sub(r"_token$", "", p.stem, flags=re.I)
                    target[norm(stem)] = p.read_bytes()

        # 2. Load bundled SRD 3.5 item/magic/spell/monster WebP art
        basic = SRD35_DIR / "SRD 3.5 Basic Rules.kpack"
        if basic.exists():
            with zipfile.ZipFile(basic) as z:
                for n in z.namelist():
                    if n.startswith("images/item/") and n.endswith(".webp"):
                        self.item_art[norm(Path(n).stem)] = (n, z.read(n))

        magic = SRD35_DIR / "SRD 3.5 Magic Items.kpack"
        if magic.exists():
            with zipfile.ZipFile(magic) as z:
                for n in z.namelist():
                    if n.startswith("images/") and n.endswith(".webp") and n != "images/cover.webp":
                        self.magic_art[norm(Path(n).stem)] = (n, z.read(n))

        sp35 = SRD35_DIR / "SRD 3.5 Spells.kpack"
        if sp35.exists():
            with zipfile.ZipFile(sp35) as z:
                for n in z.namelist():
                    if n.startswith("images/art/") and n.endswith(".webp"):
                        self.spells_art[Path(n).name] = z.read(n)

        # 3. Load Kraken's custom 3.5e PHB & DMG art
        if KRAKEN_35E_DIR.is_dir():
            for p in KRAKEN_35E_DIR.glob("*.kpack"):
                if p.name.startswith("D&D 3.5e Player"):
                    with zipfile.ZipFile(p) as z:
                        for n in z.namelist():
                            if n.endswith(".webp") and n.startswith("images/"):
                                self.phb_art[n] = z.read(n)
                elif p.name.startswith("D&D 3.5e Dungeon"):
                    with zipfile.ZipFile(p) as z:
                        for n in z.namelist():
                            if n.endswith(".webp") and n.startswith("images/"):
                                self.dmg_art[n] = z.read(n)

        # 4. Load ALL 3 Kraken monster libraries (SRD 3.5 Monsters + Custom MM v1 + Creature Codex)
        monster_packs = [
            SRD35_DIR / "SRD 3.5 Monsters.kpack",
            KRAKEN_35E_DIR / "D&D 3.5e Monster Manual v1.kpack",
            KRAKEN_35E_DIR / "Descending Darkness Creature Codex.kpack",
        ]
        for mp in monster_packs:
            if not mp.exists():
                continue
            with zipfile.ZipFile(mp) as z:
                for n in z.namelist():
                    if not n.lower().endswith(".webp") or n in ("thumbnail.webp", "images/cover.webp"):
                        continue
                    stem = Path(n).stem
                    low = stem.lower()
                    if "token" in low or n.startswith("tokens/"):
                        clean = re.sub(r"[\s_-]*token$", "", stem, flags=re.I).strip()
                        k = norm(clean)
                        if k and k not in self.monster_tokens:
                            self.monster_tokens[k] = (f"tokens/{slug(clean)}_token.webp", z.read(n), clean)
                    else:
                        clean = re.sub(r"[\s_-]*portrait$", "", stem, flags=re.I).strip()
                        k = norm(clean)
                        if k and k not in self.monster_portraits:
                            self.monster_portraits[k] = (f"images/portraits/{slug(clean)}.webp", z.read(n), clean)

    def get_phb(self, rel: str) -> bytes | None:
        if rel in self.phb_art:
            return self.phb_art[rel]
        low = rel.lower()
        for k, v in self.phb_art.items():
            if k.lower() == low or Path(k).name.lower() == Path(rel).name.lower():
                return v
        return None

    def get_dmg(self, rel: str) -> bytes | None:
        if rel in self.dmg_art:
            return self.dmg_art[rel]
        low = rel.lower()
        for k, v in self.dmg_art.items():
            if k.lower() == low or Path(k).name.lower() == Path(rel).name.lower():
                return v
        return None

    def find_prestige(self, cname: str) -> tuple[str, bytes] | None:
        k = norm(f"prestige-{slug(cname)}")
        if k in self.comfy_prestige:
            return f"images/classes/{slug(cname)}.webp", self.comfy_prestige[k]
        return None

    def find_school(self, school_name: str) -> tuple[str, bytes] | None:
        k = norm(f"school-{slug(school_name)}")
        if k in self.comfy_schools:
            return f"images/schools/{slug(school_name)}.webp", self.comfy_schools[k]
        return None

    def _lookup_simple(self, pool: dict[str, tuple[str, bytes]], name: str) -> tuple[str, bytes] | None:
        if not name:
            return None
        cands = [name]
        no_p = re.sub(r"\s*\([^)]*\)", "", name).strip()
        if no_p != name:
            cands.append(no_p)
        if "," in no_p:
            parts = [p.strip() for p in no_p.split(",", 1)]
            cands += [f"{parts[1]} {parts[0]}", parts[0]]
        for c in list(cands):
            if c.lower().endswith("s") and len(c) > 4:
                cands.append(c[:-1])
        for c in cands:
            k = norm(c)
            if k in pool:
                return pool[k]
        return None

    def find_item(self, name: str) -> tuple[str, bytes] | None:
        return self._lookup_simple(self.item_art, name) or self._lookup_simple(self.magic_art, name)

    def find_magic(self, name: str, subtype: str = "") -> tuple[str, bytes] | None:
        hit = self._lookup_simple(self.magic_art, name) or self._lookup_simple(self.item_art, name)
        if hit:
            return hit
        sub_low = (subtype or "").lower()
        for kw in ("armor", "weapon", "potion", "ring", "rod", "staff", "wand", "scroll", "shield"):
            if kw in sub_low or kw in name.lower():
                for probe in (kw + "s", kw):
                    if norm(probe) in self.magic_art:
                        return self.magic_art[norm(probe)]
        return None

    def _lookup_monster_pool(self, pool: dict[str, tuple[str, bytes, str]], name: str) -> tuple[str, bytes] | None:
        low = name.lower().strip()
        cands = [name]
        if low in MONSTER_SYNONYMS:
            cands = MONSTER_SYNONYMS[low] + cands
        dm = re.match(r"Dragon,\s*(?:Chromatic|Metallic),\s*([A-Za-z]+)", name, re.I)
        if dm:
            col = dm.group(1)
            cands = [f"Dragon, {col}", f"{col} Dragon", f"{col} Dragon, Adult", f"Dragon, {col}, Adult"] + cands
        em = re.match(r"Elemental,\s*([A-Za-z]+)(?:,\s*([A-Za-z]+))?", name, re.I)
        if em:
            el, sz = em.group(1), em.group(2) or ""
            cands = [f"{el} Elemental, {sz}".strip(", "), f"{el} Elemental", f"Elemental, {el}"] + cands
        no_p = re.sub(r"\s*\([^)]*\)", "", name).strip()
        if no_p != name:
            cands.append(no_p)
        if "," in no_p:
            parts = [x.strip() for x in no_p.split(",")]
            a, b = parts[0], parts[1]
            cands += [f"{b} {a}", f"{a}, Giant {b}", f"Giant {b} {a}", f"{b}, {a}", b, a]
        else:
            cands += [f"Giant {no_p}", no_p.replace("Giant ", "").strip()]
        for c in list(cands):
            if c.lower().endswith("s") and len(c) > 4:
                cands.append(c[:-1])
        for c in cands:
            k = norm(c)
            if k in pool:
                return pool[k][0], pool[k][1]
        w_exact = set(re.sub(r"[^a-z0-9]+", " ", no_p.lower()).split())
        for _, (rel, raw, cl) in pool.items():
            w2 = set(re.sub(r"[^a-z0-9]+", " ", cl.lower()).split())
            if w_exact and w_exact.issubset(w2) and len(w2) <= len(w_exact) + 1:
                return rel, raw
            if dm and dm.group(1).lower() in w2 and "dragon" in w2:
                return rel, raw
        return None

    def find_monster(self, name: str) -> tuple[tuple[str, bytes] | None, tuple[str, bytes] | None]:
        # 1. Fresh ComfyUI bespoke render first (for unique PF1 monsters!)
        ck = norm(slug(name))
        if ck in self.comfy_monsters:
            p = (f"images/portraits/{slug(name)}.webp", self.comfy_monsters[ck])
            t = (f"tokens/{slug(name)}_token.webp", self.comfy_tokens[ck]) if ck in self.comfy_tokens else None
            return p, t
        # 2. Kraken's 3.5e monster art libraries (758 portraits, 684 tokens!)
        p = self._lookup_monster_pool(self.monster_portraits, name)
        t = self._lookup_monster_pool(self.monster_tokens, name)
        return p, t


class SimpleTableParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.rows: list[tuple[bool, list[str]]] = []
        self._in_tr = False
        self._in_cell = False
        self._in_sup = False
        self._is_header_row = False
        self._cells: list[str] = []
        self._buf: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        if t == "tr":
            self._in_tr = True
            self._cells = []
            self._is_header_row = False
        elif t in ("td", "th") and self._in_tr:
            self._in_cell = True
            self._buf = []
            if t == "th":
                self._is_header_row = True
        elif t == "sup":
            self._in_sup = True

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t == "sup":
            self._in_sup = False
        elif t in ("td", "th") and self._in_cell:
            self._in_cell = False
            txt = html.unescape("".join(self._buf))
            txt = re.sub(r"\s+", " ", txt).strip()
            self._cells.append(txt)
        elif t == "tr" and self._in_tr:
            self._in_tr = False
            if self._cells:
                self.rows.append((self._is_header_row, self._cells))

    def handle_data(self, data: str) -> None:
        if self._in_cell and not self._in_sup:
            self._buf.append(data)


def parse_html_table(html_str: str) -> list[tuple[bool, list[str]]]:
    p = SimpleTableParser()
    p.feed(html_str or "")
    return p.rows


# ---------- Rich Multi-Block Book Page Builder ----------

def make_blocks_page(
    prefix: str,
    book_name: str,
    page_key: str,
    title: str,
    blocks_list: list[dict[str, Any]],
    visibility: str = "all",
    keywords: str = "",
) -> dict[str, Any]:
    fg_path = f"reference.refmanualdata.{page_key}"
    blocks: dict[str, Any] = {}
    for i, blk in enumerate(blocks_list, 1):
        b = dict(blk)
        b["order"] = i
        blocks[f"id-{i:05d}"] = b
    return {
        "id": f"{prefix}:{fg_path}"[:160],
        "type": "refpage",
        "name": title,
        "visibility": visibility,
        "source": book_name,
        "data": {
            "name": title,
            "keywords": keywords or title.lower(),
            "blocks": blocks,
            "fgPath": f"{fg_path}@{book_name}",
        },
    }


def blk_text(ft: str, frame: str = "noframe") -> dict[str, Any]:
    return {"blocktype": "singletext", "align": "left", "frame": frame, "text": ft}


def blk_image(rel_path: str, caption: str = "", size: str = "520,320") -> dict[str, Any]:
    return {
        "blocktype": "image",
        "align": "center",
        "size": size,
        "image": img_obj(rel_path),
        "caption": caption,
        "text": "",
    }


def blk_imageright(ft: str, rel_path: str, caption: str = "", scale: int = 88) -> dict[str, Any]:
    return {
        "blocktype": "imageright",
        "align": "left,right",
        "scale": scale,
        "image": img_obj(rel_path),
        "caption": caption,
        "text": ft,
    }


def blk_imageleft(ft: str, rel_path: str, caption: str = "", scale: int = 88) -> dict[str, Any]:
    return {
        "blocktype": "imageleft",
        "align": "left,right",
        "scale": scale,
        "image": img_obj(rel_path),
        "caption": caption,
        "text": ft,
    }


def make_refindex(
    prefix: str,
    book_name: str,
    chapters: list[tuple[str, list[tuple[str, str]]]],
    visibility: str = "all",
) -> dict[str, Any]:
    ch_map: dict[str, Any] = {}
    for ci, (ch_title, pages) in enumerate(chapters, 1):
        sub_pages: dict[str, Any] = {}
        for pi, (pkey, ptitle) in enumerate(pages, 1):
            sub_pages[f"id-{pi:05d}"] = {
                "name": ptitle,
                "keywords": ptitle.lower(),
                "listlink": {
                    "class": "reference_manualtextwide",
                    "recordname": f"reference.refmanualdata.{pkey}@{book_name}",
                },
            }
        ch_map[f"id-{ci:05d}"] = {
            "name": ch_title,
            "subchapters": {
                "id-00001": {
                    "name": ch_title,
                    "refpages": sub_pages,
                }
            },
        }
    return {
        "id": f"{prefix}:reference.refmanualindex",
        "type": "refindex",
        "name": "refmanualindex",
        "visibility": visibility,
        "source": book_name,
        "data": {
            "chapters": ch_map,
            "fgPath": f"reference.refmanualindex@{book_name}",
        },
    }


def make_license_record(prefix: str, book_name: str) -> dict[str, Any]:
    return {
        "id": f"{prefix}:license",
        "type": "license",
        "name": "Open Game License v1.0a",
        "visibility": "all",
        "source": book_name,
        "data": {
            "name": "Open Game License v1.0a",
            "text": OGL_1_0A_FT,
            "fgPath": f"license@{book_name}",
        },
    }


def write_kpack(
    out_file: Path,
    book_name: str,
    title: str,
    for_players: bool,
    records: list[dict[str, Any]],
    media: dict[str, bytes],
    cover_file: Path,
    order: int = 1,
    game_def: dict[str, Any] | None = None,
) -> None:
    thumb_bytes, cover_bytes = make_covers(cover_file)
    all_media = {"thumbnail.webp": thumb_bytes, "images/cover.webp": cover_bytes, **media}

    lists: dict[str, int] = {}
    for rec in records:
        bucket = LIST_OF.get(rec.get("type", ""), "other")
        lists[bucket] = lists.get(bucket, 0) + 1

    manifest: dict[str, Any] = {
        "format": "kraken-pack",
        "version": 3,
        "name": book_name,
        "title": title,
        "ruleset": "PFRPG",
        "author": "Maelstrom VTT (OGL v1.0a)",
        "category": "SRD PF1",
        "kind": "rules",
        "group": "SRD PF1",
        "order": str(order),
        "forPlayers": for_players,
        "hasBook": True,
        "thumbnail": "thumbnail.webp",
        "lists": lists,
    }
    if game_def:
        manifest["definesGame"] = game_def.get("name", "PFRPG")

    out_file.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(out_file, "w") as z:
        z.writestr("kraken-pack.json", json.dumps(manifest, indent=2, ensure_ascii=False), zipfile.ZIP_DEFLATED)
        z.writestr("records.json", json.dumps(records, ensure_ascii=False), zipfile.ZIP_DEFLATED)
        if game_def:
            z.writestr("game.json", json.dumps(game_def, indent=2, ensure_ascii=False), zipfile.ZIP_DEFLATED)
        for rel, data in sorted(all_media.items()):
            z.writestr(rel, data, zipfile.ZIP_STORED)

    size_mb = out_file.stat().st_size / (1024 * 1024)
    print(f"BUILT {out_file.name}: {len(records)} records, {len(all_media)} media, {size_mb:.2f} MB (forPlayers={for_players})")


# ---------- Magazine-Quality SQLite Subtree Formatter ----------

SHORT_BULLET_LABELS = {
    "class skill", "bonus spells", "bonus feats", "bloodline arcana", "bloodline powers",
    "prerequisites", "benefit", "benefits", "normal", "special", "check", "action",
    "try again", "untrained", "restriction", "granted powers", "domain spells",
    "opposition schools", "school powers", "associated school", "replacement powers",
    "alignment", "hit die", "starting wealth", "class skills",
}


def render_subtree_blocks(
    con: sqlite3.Connection,
    root_id: int,
    max_depth: int = 4,
    skip_names: set[str] | None = None,
    include_root_desc: bool = True,
) -> list[dict[str, Any]]:
    """
    Render a PSRD SQLite section tree into clean, magazine-grade MVTT blocks:
    - Tables go into dedicated parchment-framed (frame='page') blocks so they pop visually
    - Short key-value subsections (Class Skill, Bonus Spells, Bonus Feats, etc.) format as crisp
      indented <list><li><b>Label:</b> text</li></list> bullets!
    - Major headings use <h>...</h> (MVTT's styled brass section header)
    - Flavor descriptions use <frame>...</frame> or <i>...</i>
    """
    row = con.execute("SELECT lft, rgt FROM sections WHERE section_id=?", (root_id,)).fetchone()
    if not row:
        return []
    lft, rgt = row
    nodes = con.execute(
        "SELECT section_id, parent_id, type, name, description, body, lft FROM sections WHERE lft>=? AND rgt<=? ORDER BY lft",
        (lft, rgt),
    ).fetchall()

    depth_map: dict[int, int] = {root_id: 0}
    blocks: list[dict[str, Any]] = []
    cur_parts: list[str] = []
    cur_bullets: list[str] = []
    skip_subtrees: set[int] = set()

    def flush_bullets() -> None:
        nonlocal cur_bullets
        if cur_bullets:
            cur_parts.append("<list>\n" + "\n".join(f"<li>{b}</li>" for b in cur_bullets) + "\n</list>")
            cur_bullets = []

    def flush_text() -> None:
        nonlocal cur_parts
        flush_bullets()
        if cur_parts:
            blocks.append(blk_text("\n".join(cur_parts)))
            cur_parts = []

    for sid, pid, stype, name, desc, body, _ in nodes:
        if pid in skip_subtrees:
            skip_subtrees.add(sid)
            continue
        if stype in ("link", "embed"):
            continue
        depth = 0 if sid == root_id else depth_map.get(pid, 1) + 1
        depth_map[sid] = depth
        if depth > max_depth:
            continue
        clean_name = scrub_pi(name or "", as_ft=False)
        if skip_names and sid != root_id and clean_name.lower() in skip_names:
            skip_subtrees.add(sid)
            continue

        clean_body = scrub_pi(body or "", as_ft=True)
        clean_desc = scrub_pi(strip_tags(desc or ""), as_ft=False)

        # Standalone table section -> parchment-framed callout block!
        if stype == "table" and clean_body and "<table" in clean_body.lower():
            flush_text()
            t_ft = f"<h>{esc_xml(clean_name)}</h>\n{clean_body}" if clean_name and "<h>" not in clean_body[:40].lower() else clean_body
            blocks.append(blk_text(t_ft, frame="page"))
            continue

        # Short key-value sub-section (like Sorcerer's Class Skill / Bonus Spells / Bonus Feats / Bloodline Arcana)
        if sid != root_id and clean_name and clean_name.lower() in SHORT_BULLET_LABELS and clean_body and "<table" not in clean_body.lower():
            inner = re.sub(r"^<p>([\s\S]*)</p>$", r"\1", clean_body.strip())
            if "</p><p>" not in inner and len(inner) < 750:
                cur_bullets.append(f"<b>{esc_xml(clean_name)}:</b> {inner}")
                continue

        flush_bullets()

        if sid != root_id and clean_name:
            if depth <= 2:
                cur_parts.append(f"<h>{esc_xml(clean_name)}</h>")
            else:
                # Sub-feature heading: bold lead-in paragraph if body starts with <p>, else crisp <h>
                if clean_body.startswith("<p>") and "</p>" in clean_body:
                    first_end = clean_body.find("</p>")
                    first_inner = clean_body[3:first_end]
                    rest = clean_body[first_end + 4:].strip()
                    cur_parts.append(f"<p><b>{esc_xml(clean_name)}:</b> {first_inner}</p>")
                    if rest:
                        cur_parts.append(rest)
                    continue
                cur_parts.append(f"<h>{esc_xml(clean_name)}</h>")

        if clean_desc and (include_root_desc or sid != root_id):
            cur_parts.append(f"<p><i>{esc_xml(clean_desc)}</i></p>")
        if clean_body:
            # If a prose block contains an embedded <table>, split it into a framed table block cleanly!
            if "<table" in clean_body.lower() and "</table>" in clean_body.lower():
                segs = re.split(r"(<table\b[\s\S]*?</table>)", clean_body, flags=re.I)
                for seg in segs:
                    seg = seg.strip()
                    if not seg:
                        continue
                    if seg.lower().startswith("<table"):
                        flush_text()
                        blocks.append(blk_text(seg, frame="page"))
                    else:
                        cur_parts.append(seg)
            else:
                cur_parts.append(clean_body)

    flush_text()
    return blocks


def render_subtree_ft(con: sqlite3.Connection, root_id: int, max_depth: int = 3, include_root_desc: bool = True) -> str:
    """Compact formattedtext string for record .data.text fields."""
    blks = render_subtree_blocks(con, root_id, max_depth=max_depth, include_root_desc=include_root_desc)
    return "\n".join(b.get("text", "") for b in blks if b.get("text"))


# ---------- 1. SRD PF1 Basic Rules ----------

RACE_SINGULAR = {
    "Dwarves": "Dwarf", "Elves": "Elf", "Gnomes": "Gnome",
    "Half-Elves": "Half-Elf", "Half-Orcs": "Half-Orc", "Halflings": "Halfling", "Humans": "Human",
}

RACE_MOD_TEXT = {
    "Dwarf": "+2 Constitution, +2 Wisdom, –2 Charisma",
    "Elf": "+2 Dexterity, +2 Intelligence, –2 Constitution",
    "Gnome": "+2 Constitution, +2 Charisma, –2 Strength",
    "Half-Elf": "+2 to one ability score of your choice",
    "Half-Orc": "+2 to one ability score of your choice",
    "Halfling": "+2 Dexterity, +2 Charisma, –2 Strength",
    "Human": "+2 to one ability score of your choice",
}

CLASS_META: dict[str, dict[str, Any]] = {
    "Barbarian": {"hd": "d12", "bab": "Fast", "fort": "Good", "ref": "Bad", "will": "Bad", "skills": 4, "wealth": "3d6 × 10 gp (avg. 105 gp)", "type": "base"},
    "Bard": {"hd": "d8", "bab": "Medium", "fort": "Bad", "ref": "Good", "will": "Good", "skills": 6, "wealth": "3d6 × 10 gp (avg. 105 gp)", "type": "base"},
    "Cleric": {"hd": "d8", "bab": "Medium", "fort": "Good", "ref": "Bad", "will": "Good", "skills": 2, "wealth": "4d6 × 10 gp (avg. 140 gp)", "type": "base"},
    "Druid": {"hd": "d8", "bab": "Medium", "fort": "Good", "ref": "Bad", "will": "Good", "skills": 4, "wealth": "2d6 × 10 gp (avg. 70 gp)", "type": "base"},
    "Fighter": {"hd": "d10", "bab": "Fast", "fort": "Good", "ref": "Bad", "will": "Bad", "skills": 2, "wealth": "5d6 × 10 gp (avg. 175 gp)", "type": "base"},
    "Monk": {"hd": "d8", "bab": "Medium", "fort": "Good", "ref": "Good", "will": "Good", "skills": 4, "wealth": "1d6 × 10 gp (avg. 35 gp)", "type": "base"},
    "Paladin": {"hd": "d10", "bab": "Fast", "fort": "Good", "ref": "Bad", "will": "Good", "skills": 2, "wealth": "5d6 × 10 gp (avg. 175 gp)", "type": "base"},
    "Ranger": {"hd": "d10", "bab": "Fast", "fort": "Good", "ref": "Good", "will": "Bad", "skills": 6, "wealth": "5d6 × 10 gp (avg. 175 gp)", "type": "base"},
    "Rogue": {"hd": "d8", "bab": "Medium", "fort": "Bad", "ref": "Good", "will": "Bad", "skills": 8, "wealth": "4d6 × 10 gp (avg. 140 gp)", "type": "base"},
    "Sorcerer": {"hd": "d6", "bab": "Slow", "fort": "Bad", "ref": "Bad", "will": "Good", "skills": 2, "wealth": "2d6 × 10 gp (avg. 70 gp)", "type": "base"},
    "Wizard": {"hd": "d6", "bab": "Slow", "fort": "Bad", "ref": "Bad", "will": "Good", "skills": 2, "wealth": "2d6 × 10 gp (avg. 70 gp)", "type": "base"},
    "Arcane Archer": {"hd": "d10", "bab": "Fast", "fort": "Good", "ref": "Good", "will": "Bad", "skills": 4, "wealth": "", "type": "prestige"},
    "Arcane Trickster": {"hd": "d6", "bab": "Slow", "fort": "Bad", "ref": "Good", "will": "Good", "skills": 4, "wealth": "", "type": "prestige"},
    "Assassin": {"hd": "d8", "bab": "Medium", "fort": "Bad", "ref": "Good", "will": "Bad", "skills": 4, "wealth": "", "type": "prestige"},
    "Dragon Disciple": {"hd": "d12", "bab": "Medium", "fort": "Good", "ref": "Bad", "will": "Good", "skills": 2, "wealth": "", "type": "prestige"},
    "Duelist": {"hd": "d10", "bab": "Fast", "fort": "Bad", "ref": "Good", "will": "Bad", "skills": 4, "wealth": "", "type": "prestige"},
    "Eldritch Knight": {"hd": "d10", "bab": "Fast", "fort": "Good", "ref": "Bad", "will": "Bad", "skills": 2, "wealth": "", "type": "prestige"},
    "Loremaster": {"hd": "d6", "bab": "Slow", "fort": "Bad", "ref": "Bad", "will": "Good", "skills": 4, "wealth": "", "type": "prestige"},
    "Mystic Theurge": {"hd": "d6", "bab": "Slow", "fort": "Bad", "ref": "Bad", "will": "Good", "skills": 2, "wealth": "", "type": "prestige"},
    "Chronicler": {"hd": "d8", "bab": "Medium", "fort": "Bad", "ref": "Good", "will": "Good", "skills": 8, "wealth": "", "type": "prestige"},
    "Shadowdancer": {"hd": "d8", "bab": "Medium", "fort": "Bad", "ref": "Good", "will": "Bad", "skills": 6, "wealth": "", "type": "prestige"},
    "Adept": {"hd": "d6", "bab": "Slow", "fort": "Bad", "ref": "Bad", "will": "Good", "skills": 2, "wealth": "2d6 × 10 gp", "type": "npc"},
    "Aristocrat": {"hd": "d8", "bab": "Medium", "fort": "Bad", "ref": "Bad", "will": "Good", "skills": 4, "wealth": "4d6 × 10 gp", "type": "npc"},
    "Commoner": {"hd": "d6", "bab": "Slow", "fort": "Bad", "ref": "Bad", "will": "Bad", "skills": 2, "wealth": "1d6 × 10 gp", "type": "npc"},
    "Expert": {"hd": "d8", "bab": "Medium", "fort": "Bad", "ref": "Bad", "will": "Good", "skills": 6, "wealth": "3d6 × 10 gp", "type": "npc"},
    "Warrior": {"hd": "d10", "bab": "Fast", "fort": "Good", "ref": "Bad", "will": "Bad", "skills": 2, "wealth": "3d6 × 10 gp", "type": "npc"},
}

RULES_CHAPTER_ART: dict[str, list[tuple[str, str, str]]] = {
    "getting started": [("phb", "images/Character Creation.webp", "Character Creation")],
    "classes": [("phb", "images/chapter-three-classes/the-classes-20260623-104325.webp", "Adventuring Classes")],
    "using skills": [("phb", "images/chapter-four-skills/Skill Checks.webp", "Skill Checks")],
    "feats": [("phb", "images/chapter-five-feats/Feats Chapter Header.webp", "Feats & Mastery")],
    "equipment": [
        ("phb", "images/chapter-seven-equipment/Chapter Header Equipment.webp", "Armory & Equipment"),
        ("phb", "images/chapter-seven-equipment/Weapons.webp", "Weapons of the Realm"),
        ("phb", "images/chapter-seven-equipment/Heavy Armor.webp", "Armor & Shields"),
    ],
    "additional rules": [
        ("phb", "images/chapter-nine-adventuring/Chapter Nine Adventuring.webp", "Exploration & Adventuring"),
        ("phb", "images/chapter-nine-adventuring/Vision and Light.webp", "Vision and Light"),
    ],
    "combat": [
        ("phb", "images/chapter-eight-combat/Combat.webp", "Tactical Combat"),
        ("phb", "images/chapter-eight-combat/The Battle Grid.webp", "The Battle Grid"),
        ("phb", "images/chapter-eight-combat/Flanking.webp", "Flanking & Positioning"),
    ],
    "magic": [("phb", "images/chapter-ten-magic/Chapter Ten Magic.webp", "Arcane & Divine Magic")],
    "gamemastering": [
        ("dmg", "images/chapter-one-running-the-game/Deep-Immersion Storytelling.webp", "Gamemastering"),
        ("dmg", "images/chapter-three-adventures/elements-of-a-trap-trap-corridor.webp", "Traps & Hazards"),
    ],
    "environment": [
        ("dmg", "images/chapter-eight-glossary/environment-1.webp", "Wilderness & Environment"),
        ("dmg", "images/chapter-eight-glossary/environment-2.webp", "Environmental Hazards"),
    ],
    "glossary": [("phb", "images/appendix-general-guidelines-and-glossary/General Guidelines and Glossary.webp", "Conditions & Glossary")],
}


def build_basic_rules(cr: sqlite3.Connection, art: ArtLibrary, game_def: dict[str, Any]) -> None:
    book = "SRD PF1 Basic Rules"
    prefix = "srd-pf1-basic-rules"
    records: list[dict[str, Any]] = []
    media: dict[str, bytes] = {}
    registered_imgs: set[str] = set()
    chapters: list[tuple[str, list[tuple[str, str]]]] = []

    def reg_img(rel_path: str, img_bytes: bytes, title: str, cat: str = "Illustrations") -> str:
        media[rel_path] = img_bytes
        if rel_path not in registered_imgs:
            registered_imgs.add(rel_path)
            records.append(make_image_record(prefix, book, rel_path, title, visibility="all", category=cat))
        return rel_path

    def add_page(ch_list: list[tuple[str, str]], key: str, title: str, blks: list[dict[str, Any]]) -> None:
        ch_list.append((key, title))
        records.append(make_blocks_page(prefix, book, key, title, blks, visibility="all"))

    # Front Matter
    front: list[tuple[str, str]] = []
    add_page(front, "refpage_cover", book, [
        blk_image("images/cover.webp", book, size="440,660"),
        blk_text(
            "<h>Welcome to SRD PF1: Basic Rules</h>"
            "<frame><p><b>SRD PF1: Basic Rules</b> is a complete, richly illustrated Open Game Content reference for 1st Edition PFRPG — covering Races, Classes, Skills, Feats, Equipment, Combat, Magic, Gamemastering, Environment, and Conditions. Compiled natively for Maelstrom VTT under the Open Game License v1.0a.</p></frame>",
            frame="page",
        ),
    ])
    add_page(front, "refpage_ogl", "Open Game License v1.0a", [blk_text(OGL_1_0A_FT)])
    chapters.append(("Introduction & License", front))

    # 1. Races (7 Core Races — ALL illustrated with imageright spreads!)
    race_pages: list[tuple[str, str]] = []
    for sid, raw_name, desc, body in cr.execute("SELECT section_id, name, description, body FROM sections WHERE type='race' ORDER BY name").fetchall():
        rname = RACE_SINGULAR.get(raw_name, raw_name)
        lft, rgt = cr.execute("SELECT lft, rgt FROM sections WHERE section_id=?", (sid,)).fetchone()
        traits_rows = cr.execute(
            "SELECT name, body FROM sections WHERE lft>? AND rgt<? AND type='racial_trait' ORDER BY lft",
            (lft, rgt),
        ).fetchall()
        traits_map: dict[str, Any] = {
            "id-00001": {"name": "Ability Score Racial Traits", "text": f"<p>{RACE_MOD_TEXT.get(rname, 'Balanced ability scores.')}</p>"}
        }
        traits_bullets = [f"<li><b>Ability Scores:</b> {esc_xml(RACE_MOD_TEXT.get(rname, 'Balanced'))}</li>"]
        for idx, (tname, tbody) in enumerate(traits_rows, 2):
            tn = scrub_pi(tname or f"Trait {idx}", as_ft=False)
            tb = scrub_pi(tbody or "", as_ft=True)
            traits_map[f"id-{idx:05d}"] = {"name": tn, "text": tb}
            inner = re.sub(r"^<p>([\s\S]*)</p>$", r"\1", tb.strip())
            if inner:
                traits_bullets.append(f"<li><b>{esc_xml(tn)}:</b> {inner}</li>")

        size = "Small" if rname in ("Gnome", "Halfling") else "Medium"
        speed = "20 ft." if rname in ("Dwarf", "Gnome", "Halfling") else "30 ft."
        fg_path = f"reference.races.{slug(rname)}"

        # Race artwork
        race_rel = ""
        phb_key = RACE_ART_MAP.get(rname.lower(), "")
        r_bytes = art.get_phb(phb_key) if phb_key else None
        if r_bytes:
            race_rel = reg_img(f"images/races/{slug(rname)}.webp", r_bytes, rname, "Races")

        lead_ft = (
            f'<linklist><link class="race" recordname="{esc_xml(fg_path)}@{book}">Race: {esc_xml(rname)}</link></linklist>\n'
            f"<table>"
            f"<tr><td><b>Ability Modifiers</b></td><td>{esc_xml(RACE_MOD_TEXT.get(rname, '—'))}</td></tr>"
            f"<tr><td><b>Size</b></td><td>{size}</td></tr>"
            f"<tr><td><b>Base Speed</b></td><td>{speed}</td></tr>"
            f"</table>"
        )
        intro_desc = strip_tags(scrub_pi(desc or body or "", as_ft=False))
        if intro_desc:
            lead_ft += f"\n<frame><p><i>{esc_xml(intro_desc)}</i></p></frame>"

        page_blks: list[dict[str, Any]] = [
            blk_imageright(lead_ft, race_rel, rname, scale=88) if race_rel else blk_text(lead_ft),
            blk_text(f"<h>{esc_xml(rname)} Racial Traits</h>\n<list>\n" + "\n".join(traits_bullets) + "\n</list>", frame="page"),
        ]
        # Append lore subsections (Physical Description, Society, Relations, Alignment, Adventurers)
        lore_blks = render_subtree_blocks(cr, sid, max_depth=2, skip_names={f"{rname.lower()} racial traits", "racial traits"})
        page_blks.extend(lore_blks)

        records.append({
            "id": f"{prefix}:{fg_path}",
            "type": "race",
            "name": rname,
            "visibility": "all",
            "source": book,
            "data": {
                "name": rname,
                "size": size,
                "speed": speed,
                "summary": intro_desc[:260],
                "traits": traits_map,
                **({"picture": race_rel} if race_rel else {}),
                "text": "\n".join(b.get("text", "") for b in page_blks if b.get("text")),
                "fgPath": f"{fg_path}@{book}",
            },
        })
        add_page(race_pages, f"refpage_race_{slug(rname)}", rname, page_blks)
    chapters.append(("Chapter 1: Races", race_pages))

    # 2. Classes (26 Core, Prestige & NPC classes — ALL Core & Prestige illustrated!)
    class_pages: list[tuple[str, str]] = []
    for sid, raw_name, desc, body, align, hd in cr.execute(
        "SELECT s.section_id, s.name, s.description, s.body, cd.alignment, cd.hit_die "
        "FROM sections s JOIN class_details cd ON s.section_id=cd.section_id ORDER BY s.name"
    ).fetchall():
        cname = scrub_pi(raw_name, as_ft=False)
        meta = CLASS_META.get(cname, {"hd": hd or "d8", "bab": "Medium", "fort": "Bad", "ref": "Bad", "will": "Bad", "skills": 2, "wealth": "3d6 × 10 gp", "type": "base"})
        lft, rgt = cr.execute("SELECT lft, rgt FROM sections WHERE section_id=?", (sid,)).fetchone()
        cs_row = cr.execute("SELECT body FROM sections WHERE lft>? AND rgt<? AND name='Class Skills' LIMIT 1", (lft, rgt)).fetchone()
        class_skills_txt = strip_tags(scrub_pi(cs_row[0], as_ft=False)) if cs_row and cs_row[0] else ""
        role_row = cr.execute("SELECT body FROM sections WHERE lft>? AND rgt<? AND name='Role' LIMIT 1", (lft, rgt)).fetchone()
        role_txt = strip_tags(scrub_pi((role_row[0] if role_row and role_row[0] else desc or body or ""), as_ft=False))

        cf_parent = cr.execute("SELECT lft, rgt FROM sections WHERE lft>? AND rgt<? AND name='Class Features' LIMIT 1", (lft, rgt)).fetchone()
        features_map: dict[str, Any] = {}
        if cf_parent:
            for fname, fbody in cr.execute("SELECT name, body FROM sections WHERE lft>? AND rgt<? AND name IS NOT NULL AND body IS NOT NULL ORDER BY lft", cf_parent).fetchall():
                clean_fbody = scrub_pi(fbody, as_ft=True)
                lvl_m = re.search(r"\bAt\s+(\d+)(?:st|nd|rd|th)\s+level\b", strip_tags(clean_fbody), re.I)
                lvl = int(lvl_m.group(1)) if lvl_m else 1
                features_map[f"{slug(fname)}_{lvl}"] = {"name": scrub_pi(fname, as_ft=False), "level": lvl, "text": clean_fbody}

        fg_path = f"reference.classes.{slug(cname)}"
        # Class artwork (Kraken PHB for Core 11, fresh ComfyUI for Prestige 10!)
        cls_rel = ""
        if cname.lower() in CLASS_ART_MAP:
            c_bytes = art.get_phb(CLASS_ART_MAP[cname.lower()])
            if c_bytes:
                cls_rel = reg_img(f"images/classes/{slug(cname)}.webp", c_bytes, cname, "Classes")
        else:
            p_hit = art.find_prestige(cname)
            if p_hit:
                cls_rel = reg_img(p_hit[0], p_hit[1], cname, "Classes")

        saves_str = f"Fort {meta['fort']}, Ref {meta['ref']}, Will {meta['will']}"
        lead_ft = (
            f'<linklist><link class="class" recordname="{esc_xml(fg_path)}@{book}">Class: {esc_xml(cname)}</link></linklist>\n'
            f"<table>"
            f"<tr><td><b>Hit Die</b></td><td>{esc_xml(meta['hd'])}</td></tr>"
            f"<tr><td><b>Base Attack Bonus</b></td><td>{esc_xml(meta['bab'])}</td></tr>"
            f"<tr><td><b>Saving Throws</b></td><td>{saves_str}</td></tr>"
            f"<tr><td><b>Skill Ranks / Level</b></td><td>{meta['skills']} + Int modifier</td></tr>"
            f"<tr><td><b>Alignment</b></td><td>{esc_xml(scrub_pi(align or 'Any', as_ft=False))}</td></tr>"
            + (f"<tr><td><b>Starting Wealth</b></td><td>{esc_xml(meta['wealth'])}</td></tr>" if meta["wealth"] else "")
            + "</table>"
        )
        if role_txt:
            lead_ft += f"\n<frame><p><b>Role:</b> {esc_xml(role_txt)}</p></frame>"

        page_blks = [blk_imageright(lead_ft, cls_rel, cname, scale=88) if cls_rel else blk_text(lead_ft)]
        # Full class progression table & features rendered cleanly with <h>, <list>, and parchment-framed tables!
        sub_blks = render_subtree_blocks(cr, sid, max_depth=4, skip_names={"role", "starting wealth"})
        page_blks.extend(sub_blks)

        records.append({
            "id": f"{prefix}:{fg_path}",
            "type": "class",
            "name": cname,
            "visibility": "all",
            "source": book,
            "data": {
                "name": cname,
                "hitdie": meta["hd"],
                "bab": meta["bab"],
                "fort": meta["fort"],
                "ref": meta["ref"],
                "will": meta["will"],
                "skillranks": meta["skills"],
                "classskills": class_skills_txt,
                "startingwealth": meta["wealth"].replace(" × ", "x"),
                "classtype": meta["type"],
                "alignment": scrub_pi(align or "Any", as_ft=False),
                "summary": role_txt[:260],
                "classfeatures": features_map,
                **({"picture": cls_rel} if cls_rel else {}),
                "text": "\n".join(b.get("text", "") for b in page_blks if b.get("text")),
                "fgPath": f"{fg_path}@{book}",
            },
        })
        add_page(class_pages, f"refpage_class_{slug(cname)}", cname, page_blks)
    chapters.append(("Chapter 2: Classes", class_pages))

    # 3. Skills (26 PF1 Skills — ALL 26 illustrated from Kraken's custom PHB!)
    skill_pages: list[tuple[str, str]] = []
    for sid, sname, attr, acp, trained in cr.execute(
        "SELECT s.section_id, s.name, sa.attribute, sa.armor_check_penalty, sa.trained_only "
        "FROM sections s JOIN skill_attributes sa ON s.section_id=sa.section_id ORDER BY s.name"
    ).fetchall():
        clean_name = scrub_pi(sname, as_ft=False)
        fg_path = f"reference.skills.{slug(clean_name)}"
        sk_rel = ""
        sk_file = SKILL_ART_MAP.get(clean_name.lower(), "")
        if sk_file:
            s_bytes = art.get_phb(f"images/chapter-four-skills/{sk_file}")
            if s_bytes:
                sk_rel = reg_img(f"images/skills/{slug(clean_name)}.webp", s_bytes, clean_name, "Skills")

        lead_ft = (
            f'<linklist><link class="skill" recordname="{esc_xml(fg_path)}@{book}">Skill: {esc_xml(clean_name)}</link></linklist>\n'
            f"<table>"
            f"<tr><td><b>Key Ability</b></td><td>{esc_xml(str(attr or '—').upper())}</td></tr>"
            f"<tr><td><b>Trained Only</b></td><td>{'Yes' if trained else 'No'}</td></tr>"
            f"<tr><td><b>Armor Check Penalty</b></td><td>{'Yes' if acp else 'No'}</td></tr>"
            f"</table>"
        )
        page_blks = [blk_imageright(lead_ft, sk_rel, clean_name, scale=85) if sk_rel else blk_text(lead_ft)]
        page_blks.extend(render_subtree_blocks(cr, sid, max_depth=3))

        records.append({
            "id": f"{prefix}:{fg_path}",
            "type": "skill",
            "name": clean_name,
            "visibility": "all",
            "source": book,
            "data": {
                "name": clean_name,
                "stat": str(attr or "").lower(),
                "armorcheckmultiplier": 1 if acp else 0,
                "trainedonly": 1 if trained else 0,
                **({"picture": sk_rel} if sk_rel else {}),
                "text": "\n".join(b.get("text", "") for b in page_blks if b.get("text")),
                "fgPath": f"{fg_path}@{book}",
            },
        })
        add_page(skill_pages, f"refpage_skill_{slug(clean_name)}", clean_name, page_blks)
    chapters.append(("Chapter 3: Skills", skill_pages))

    # 4. Feats (175 Core Feats — structured <h> + <list> bullets + Feats banner!)
    feat_pages: list[tuple[str, str]] = []
    feat_banner = ""
    fb_bytes = art.get_phb("images/chapter-five-feats/Feats Chapter Header.webp")
    if fb_bytes:
        feat_banner = reg_img("images/chapters/feats-banner.webp", fb_bytes, "Feats & Mastery", "Chapters")

    feat_buckets: dict[str, list[str]] = {}
    for sid, fname, desc in cr.execute("SELECT section_id, name, description FROM sections WHERE type='feat' ORDER BY name").fetchall():
        clean_name = scrub_pi(fname, as_ft=False)
        ftypes = [r[0] for r in cr.execute("SELECT feat_type FROM feat_types WHERE section_id=?", (sid,)).fetchall() if r[0]]
        ftype_str = ", ".join(ftypes) or "General"
        lft, rgt = cr.execute("SELECT lft, rgt FROM sections WHERE section_id=?", (sid,)).fetchone()
        prereq = benefit = normal = special = ""
        for cname_sub, cbody in cr.execute("SELECT name, body FROM sections WHERE lft>? AND rgt<? ORDER BY lft", (lft, rgt)).fetchall():
            low = (cname_sub or "").lower()
            txt = scrub_pi(cbody or "", as_ft=True)
            if "prerequisite" in low:
                prereq = strip_tags(txt)
            elif "benefit" in low:
                benefit += txt
            elif "normal" in low:
                normal += txt
            elif "special" in low:
                special += txt
        summary = scrub_pi(desc or "", as_ft=False)
        fg_path = f"reference.feats.{slug(clean_name)}"
        records.append({
            "id": f"{prefix}:{fg_path}",
            "type": "feat",
            "name": clean_name,
            "visibility": "all",
            "source": book,
            "data": {
                "name": clean_name,
                "type": ftype_str,
                "prerequisites": prereq,
                "summary": summary,
                "benefit": benefit or f"<p>{esc_xml(summary)}</p>",
                "normal": normal,
                "special": special,
                "fgPath": f"{fg_path}@{book}",
            },
        })
        bullets = []
        if prereq:
            bullets.append(f"<li><b>Prerequisites:</b> {esc_xml(prereq)}</li>")
        b_inner = re.sub(r"^<p>([\s\S]*)</p>$", r"\1", (benefit or f"<p>{esc_xml(summary)}</p>").strip())
        bullets.append(f"<li><b>Benefit:</b> {b_inner}</li>")
        if normal:
            bullets.append(f"<li><b>Normal:</b> {esc_xml(strip_tags(normal))}</li>")
        if special:
            bullets.append(f"<li><b>Special:</b> {esc_xml(strip_tags(special))}</li>")

        entry_ft = (
            f'<h>{esc_xml(clean_name)} ({esc_xml(ftype_str)})</h>\n'
            f'<linklist><link class="feat" recordname="{esc_xml(fg_path)}@{book}">Feat: {esc_xml(clean_name)}</link></linklist>\n'
            + (f"<p><i>{esc_xml(summary)}</i></p>\n" if summary else "")
            + "<list>\n" + "\n".join(bullets) + "\n</list>"
        )
        letter = clean_name[0].upper() if clean_name else "A"
        feat_buckets.setdefault(letter, []).append(entry_ft)

    for idx_l, letter in enumerate(sorted(feat_buckets)):
        blks = [blk_image(feat_banner, "Feats & Mastery")] if (idx_l == 0 and feat_banner) else []
        blks.append(blk_text("\n".join(feat_buckets[letter])))
        add_page(feat_pages, f"refpage_feats_{letter.lower()}", f"Feats: {letter}", blks)
    chapters.append(("Chapter 4: Feats", feat_pages))

    # 5. Mundane Equipment (Weapons, Armor & Shields, Adventuring Gear)
    seen_items: set[str] = set()
    borrowed_item_art = 0

    def add_item(iname: str, itype: str, isubtype: str, fields: dict[str, Any], keep_bundle: bool = False) -> None:
        nonlocal borrowed_item_art
        base_name = scrub_pi(re.sub(r"\s*\(\d+\)\s*$", "", iname).strip(), as_ft=False)
        clean_name = scrub_pi(iname.strip(), as_ft=False) if keep_bundle else base_name
        if not clean_name or clean_name.lower() in seen_items:
            return
        seen_items.add(clean_name.lower())
        data: dict[str, Any] = {
            "name": clean_name, "type": itype, "subtype": isubtype, **fields,
            "fgPath": f"reference.equipment.{slug(clean_name)}@{book}",
        }
        hit = art.find_item(base_name) or art.find_item(clean_name)
        if hit:
            rel_path, img_bytes = hit
            media[rel_path] = img_bytes
            data["picture"] = rel_path
            borrowed_item_art += 1
        records.append({
            "id": f"{prefix}:reference.equipment.{slug(clean_name)}",
            "type": "item", "name": clean_name, "visibility": "all", "source": book, "data": data,
        })

    wrow = cr.execute("SELECT body FROM sections WHERE name='Table: Weapons' AND type='table' LIMIT 1").fetchone()
    if wrow and wrow[0]:
        cur_sub = "Simple Weapons"
        for is_hdr, cells in parse_html_table(wrow[0]):
            if len(cells) == 1 and cells[0]:
                cur_sub = cells[0]
                continue
            if is_hdr or len(cells) < 8:
                continue
            wname, cost, dmg_s, dmg_m, crit, rng, wt, wtype = cells[:8]
            if not wname or wname.lower() in ("simple weapons", "martial weapons", "exotic weapons"):
                continue
            no_dmg = dmg_m in ("—", "-", "", "–") and dmg_s in ("—", "-", "", "–")
            if no_dmg and re.search(r"\b(arrows?|bolts?|bullets?|blowgun)\b", wname, re.I):
                add_item(wname, "Ammunition", "Ammunition", {
                    "cost": cost, "weight": wt,
                }, keep_bundle=True)
                continue
            add_item(wname, "Weapon", cur_sub, {
                "cost": cost, "damage": "" if no_dmg else (dmg_m if dmg_m not in ("—", "-", "–") else dmg_s),
                "damagesmall": "" if no_dmg else dmg_s, "critical": crit, "range": rng, "weight": wt, "damagetype": wtype,
            })

    arow = cr.execute("SELECT body FROM sections WHERE name='Table: Armor and Shields' AND type='table' LIMIT 1").fetchone()
    if arow and arow[0]:
        cur_sub = "Light Armor"
        for is_hdr, cells in parse_html_table(arow[0]):
            if len(cells) == 1 and cells[0]:
                cur_sub = cells[0]
                continue
            if is_hdr or len(cells) < 8:
                continue
            aname, cost, bonus, maxdex, acp, asf = cells[:6]
            wt = cells[-1]
            ac_num = int(re.sub(r"[^0-9-]", "", bonus) or 0)
            is_shield = "shield" in cur_sub.lower() or "buckler" in aname.lower()
            add_item(aname, "Shield" if is_shield else "Armor", cur_sub, {
                "cost": cost, "ac": ac_num, "acBonus": 0 if is_shield else ac_num, "shieldBonus": ac_num if is_shield else 0,
                "maxstatbonus": maxdex, "checkpenalty": acp, "spellfailure": asf, "weight": wt,
            })

    grow = cr.execute("SELECT body FROM sections WHERE name='Table: Goods and Services' AND type='table' LIMIT 1").fetchone()
    if grow and grow[0]:
        cur_sub = "Adventuring Gear"
        for is_hdr, cells in parse_html_table(grow[0]):
            if len(cells) == 1 and cells[0]:
                cur_sub = cells[0]
                continue
            if is_hdr or len(cells) < 3:
                continue
            gname, cost, wt = cells[:3]
            if not gname or gname.lower() == "item":
                continue
            add_item(gname, "Adventuring Gear", cur_sub, {"cost": cost, "weight": wt})

    # 6. Core Rules Chapters — with bespoke chapter banners & tactical illustrations!
    rules_pages: list[tuple[str, str]] = []
    for sid, rname in cr.execute("SELECT section_id, name FROM sections WHERE parent_id=2658 AND type='section' ORDER BY lft").fetchall():
        clean_title = scrub_pi(rname, as_ft=False)
        ch_blks: list[dict[str, Any]] = []
        art_specs = RULES_CHAPTER_ART.get(clean_title.lower(), [])
        extra_imgs: list[tuple[str, str]] = []
        for idx_a, (src_kind, src_rel, cap) in enumerate(art_specs):
            raw_b = art.get_phb(src_rel) if src_kind == "phb" else art.get_dmg(src_rel)
            if not raw_b:
                continue
            dst_rel = reg_img(f"images/chapters/{slug(clean_title)}_{idx_a + 1}.webp", raw_b, cap, "Chapters")
            if idx_a == 0:
                ch_blks.append(blk_image(dst_rel, cap))
            else:
                extra_imgs.append((dst_rel, cap))

        body_blks = render_subtree_blocks(cr, sid, max_depth=3)
        # Intersperse secondary chapter illustrations cleanly every ~3 blocks!
        if extra_imgs and len(body_blks) >= 2:
            step = max(1, len(body_blks) // (len(extra_imgs) + 1))
            ei = 0
            for bi, b in enumerate(body_blks):
                ch_blks.append(b)
                if ei < len(extra_imgs) and (bi + 1) % step == 0:
                    ch_blks.append(blk_image(extra_imgs[ei][0], extra_imgs[ei][1]))
                    ei += 1
        else:
            ch_blks.extend(body_blks)
        add_page(rules_pages, f"refpage_rules_{slug(clean_title)}", clean_title, ch_blks)
    chapters.append(("Chapter 5: Core Rules & Play", rules_pages))

    # 7. Core Traps (33)
    for sid, tname, cr_val, ttype, perc, dis, trig, reset, eff in cr.execute(
        "SELECT s.section_id, s.name, t.cr, t.trap_type, t.perception, t.disable_device, t.trigger, t.reset, t.effect "
        "FROM sections s JOIN trap_details t ON s.section_id=t.section_id ORDER BY s.name"
    ).fetchall():
        clean_name = scrub_pi(tname, as_ft=False)
        fg_path = f"reference.traps.{slug(clean_name)}"
        records.append({
            "id": f"{prefix}:{fg_path}", "type": "npc", "name": clean_name, "visibility": "gm", "source": book,
            "data": {
                "name": clean_name, "type": f"Trap ({scrub_pi(ttype or 'mechanical', as_ft=False)})",
                "cr": str(cr_val or "1"),
                "text": f"<list><li><b>Type:</b> {esc_xml(scrub_pi(ttype or 'mechanical', as_ft=False))}</li><li><b>Perception:</b> {esc_xml(scrub_pi(perc or '', as_ft=False))}</li><li><b>Disable Device:</b> {esc_xml(scrub_pi(dis or '', as_ft=False))}</li><li><b>Trigger:</b> {esc_xml(scrub_pi(trig or '', as_ft=False))}</li><li><b>Reset:</b> {esc_xml(scrub_pi(reset or '', as_ft=False))}</li><li><b>Effect:</b> {esc_xml(scrub_pi(eff or '', as_ft=False))}</li></list>",
                "fgPath": f"{fg_path}@{book}",
            },
        })

    records.append(make_license_record(prefix, book))
    records.insert(0, make_refindex(prefix, book, chapters, visibility="all"))
    print(f"  SRD PF1 Basic Rules: {len(registered_imgs)} book illustrations + {borrowed_item_art} item icons.")
    write_kpack(OUT_DIR / f"{book}.kpack", book, book, True, records, media, COVERS_DIR / "basic-rules.jpg", order=1, game_def=game_def)


# ---------- 2. SRD PF1 Spells ----------

def build_spells(cr: sqlite3.Connection, art: ArtLibrary) -> None:
    book = "SRD PF1 Spells"
    prefix = "srd-pf1-spells"
    records: list[dict[str, Any]] = []
    media: dict[str, bytes] = {}
    registered_imgs: set[str] = set()
    chapters: list[tuple[str, list[tuple[str, str]]]] = []

    def reg_img(rel: str, b: bytes, title: str, cat: str = "Spell Schools") -> str:
        media[rel] = b
        if rel not in registered_imgs:
            registered_imgs.add(rel)
            records.append(make_image_record(prefix, book, rel, title, visibility="all", category=cat))
        return rel

    front: list[tuple[str, str]] = []
    front_blks = [
        blk_image("images/cover.webp", book, size="440,660"),
        blk_text(
            "<h>Arcane &amp; Divine Grimoire</h>"
            "<frame><p><b>SRD PF1: Spells</b> compiles all 623 Core Open Game Content spells — organized by Class Spell Lists, Schools of Magic, and complete A–Z spell descriptions with clickable spell records for Maelstrom VTT.</p></frame>",
            frame="page",
        ),
    ]
    records.append(make_blocks_page(prefix, book, "refpage_cover", book, front_blks))
    front.append(("refpage_cover", book))
    records.append(make_blocks_page(prefix, book, "refpage_ogl", "Open Game License v1.0a", [blk_text(OGL_1_0A_FT)]))
    front.append(("refpage_ogl", "Open Game License v1.0a"))
    chapters.append(("Introduction & License", front))

    # Schools of Magic gallery chapter (using our 8 bespoke ComfyUI Arcane Spell School paintings!)
    school_pages: list[tuple[str, str]] = []
    by_school: dict[str, list[tuple[str, str, str]]] = {}
    by_letter: dict[str, list[str]] = {}
    by_class: dict[str, dict[int, list[str]]] = {}

    sql = (
        "SELECT s.section_id, s.name, s.description, s.body, "
        "sd.school, sd.subschool_text, sd.descriptor_text, sd.level_text, "
        "sd.component_text, sd.casting_time, sd.range, sd.duration, sd.saving_throw, sd.spell_resistance "
        "FROM sections s JOIN spell_details sd ON s.section_id=sd.section_id ORDER BY s.name"
    )
    for row in cr.execute(sql).fetchall():
        sid, sname, desc, body, school, subschool, descriptor, lvl_txt, comp, cast_t, rng, dur, save, sr = row
        clean_name = scrub_pi(sname, as_ft=False)
        lists_rows = cr.execute("SELECT class, level FROM spell_lists WHERE section_id=? ORDER BY class", (sid,)).fetchall()
        level_parts = []
        for cls_name, lvl in lists_rows:
            c_clean = scrub_pi(cls_name or "", as_ft=False)
            if not c_clean:
                continue
            level_parts.append(f"{c_clean} {lvl}")
            by_class.setdefault(c_clean, {}).setdefault(int(lvl), []).append(clean_name)
        level_str = ", ".join(level_parts) if level_parts else scrub_pi(lvl_txt or "", as_ft=False)

        eff_rows = cr.execute("SELECT name, description FROM spell_effects WHERE section_id=?", (sid,)).fetchall()
        effect_str = "; ".join(f"{scrub_pi(en, as_ft=False)}: {scrub_pi(ed, as_ft=False)}" for en, ed in eff_rows if ed)
        base_school = scrub_pi(school or "Universal", as_ft=False).capitalize()
        school_full = base_school
        if subschool:
            school_full += f" ({scrub_pi(subschool, as_ft=False)})"
        if descriptor:
            school_full += f" [{scrub_pi(descriptor, as_ft=False)}]"

        full_body = render_subtree_ft(cr, sid, max_depth=3, include_root_desc=False) or scrub_pi(body or "", as_ft=True)
        short_desc = strip_tags(scrub_pi(desc or "", as_ft=False)) or strip_tags(full_body)[:160]
        fg_path = f"reference.spells.{slug(clean_name)}"

        records.append({
            "id": f"{prefix}:{fg_path}", "type": "spell", "name": clean_name, "visibility": "all", "source": book,
            "data": {
                "name": clean_name, "level": level_str, "school": school_full,
                "castingtime": scrub_pi(cast_t or "", as_ft=False), "components": scrub_pi(comp or "", as_ft=False),
                "range": scrub_pi(rng or "", as_ft=False), "effect": effect_str,
                "duration": scrub_pi(dur or "", as_ft=False), "save": scrub_pi(save or "", as_ft=False),
                "sr": scrub_pi(sr or "", as_ft=False), "shortdescription": short_desc,
                "description": full_body, "fgPath": f"{fg_path}@{book}",
            },
        })

        by_school.setdefault(base_school, []).append((clean_name, fg_path, level_str))
        letter = clean_name[0].upper() if clean_name else "A"
        meta_bullets = [
            f"<li><b>School:</b> {esc_xml(school_full)} · <b>Level:</b> {esc_xml(level_str)}</li>",
            f"<li><b>Casting Time:</b> {esc_xml(scrub_pi(cast_t or '', as_ft=False))} · <b>Components:</b> {esc_xml(scrub_pi(comp or '', as_ft=False))}</li>",
            f"<li><b>Range:</b> {esc_xml(scrub_pi(rng or '', as_ft=False))} · <b>Duration:</b> {esc_xml(scrub_pi(dur or '', as_ft=False))}"
            + (f" · <b>Save:</b> {esc_xml(scrub_pi(save, as_ft=False))}" if save else "")
            + (f" · <b>SR:</b> {esc_xml(scrub_pi(sr, as_ft=False))}" if sr else "")
            + "</li>",
        ]
        if effect_str:
            meta_bullets.append(f"<li><b>Target / Area / Effect:</b> {esc_xml(effect_str)}</li>")
        spell_ft = (
            f'<h>{esc_xml(clean_name)}</h>\n'
            f'<linklist><link class="spell" recordname="{esc_xml(fg_path)}@{book}">Spell: {esc_xml(clean_name)}</link></linklist>\n'
            f"<list>\n" + "\n".join(meta_bullets) + "\n</list>\n"
            + full_body
        )
        by_letter.setdefault(letter, []).append(spell_ft)

    # Illustrated Schools of Magic Chapter
    for sname in sorted(by_school):
        blks: list[dict[str, Any]] = []
        hit = art.find_school(sname)
        if hit:
            rel = reg_img(hit[0], hit[1], f"School of {sname}", "Spell Schools")
            blks.append(blk_image(rel, f"School of {sname}"))
        items_li = [
            f'<li><link class="spell" recordname="{esc_xml(fp)}@{book}">{esc_xml(sn)}</link> — <i>{esc_xml(lv)}</i></li>'
            for sn, fp, lv in sorted(by_school[sname])
        ]
        blks.append(blk_text(f"<h>{esc_xml(sname)} Spells ({len(items_li)})</h>\n<list>\n" + "\n".join(items_li) + "\n</list>"))
        pkey = f"refpage_school_{slug(sname)}"
        records.append(make_blocks_page(prefix, book, pkey, f"School: {sname}", blks))
        school_pages.append((pkey, f"School: {sname}"))
    chapters.append(("Schools of Magic", school_pages))

    # Class Spell Lists Chapter (with class portraits!)
    core_casters = ["Bard", "Cleric", "Druid", "Paladin", "Ranger", "Sorcerer", "Wizard"]
    cls_pages: list[tuple[str, str]] = []
    for cname in core_casters:
        if cname not in by_class:
            continue
        blks = []
        c_bytes = art.get_phb(CLASS_ART_MAP.get(cname.lower(), ""))
        cls_rel = reg_img(f"images/classes/{slug(cname)}.webp", c_bytes, f"{cname} Spells", "Classes") if c_bytes else ""
        list_parts = [f"<h>{cname} Spell List</h>"]
        for lvl in sorted(by_class[cname]):
            links = ", ".join(
                f'<link class="spell" recordname="reference.spells.{slug(sn)}@{book}">{esc_xml(sn)}</link>'
                for sn in sorted(set(by_class[cname][lvl]))
            )
            list_parts.append(f"<p><b>Level {lvl}:</b> {links}</p>")
        ft = "\n".join(list_parts)
        blks.append(blk_imageright(ft, cls_rel, f"{cname} Spellcasting") if cls_rel else blk_text(ft))
        pkey = f"refpage_list_{slug(cname)}"
        records.append(make_blocks_page(prefix, book, pkey, f"{cname} Spells", blks))
        cls_pages.append((pkey, f"{cname} Spells"))
    chapters.append(("Class Spell Lists", cls_pages))

    # A-Z Spells Chapter
    az_pages: list[tuple[str, str]] = []
    school_imgs = [art.find_school(s) for s in ["Abjuration", "Conjuration", "Divination", "Enchantment", "Evocation", "Illusion", "Necromancy", "Transmutation"]]
    school_imgs = [x for x in school_imgs if x]
    for idx_l, letter in enumerate(sorted(by_letter)):
        blks = []
        if school_imgs and idx_l % 3 == 0:
            s_rel, s_bytes = school_imgs[(idx_l // 3) % len(school_imgs)]
            reg_img(s_rel, s_bytes, f"Spells: {letter}", "Spell Schools")
            blks.append(blk_image(s_rel, f"Arcane & Divine Spells ({letter})"))
        blks.append(blk_text("\n".join(by_letter[letter])))
        pkey = f"refpage_spells_{letter.lower()}"
        records.append(make_blocks_page(prefix, book, pkey, f"Spells: {letter}", blks))
        az_pages.append((pkey, f"Spells: {letter}"))
    chapters.append(("Spell Descriptions (A–Z)", az_pages))

    records.append(make_license_record(prefix, book))
    records.insert(0, make_refindex(prefix, book, chapters, visibility="all"))
    print(f"  SRD PF1 Spells: {len(registered_imgs)} illustrated spell school & class plates.")
    write_kpack(OUT_DIR / f"{book}.kpack", book, book, True, records, media, COVERS_DIR / "spells.jpg", order=2)


# ---------- 3. SRD PF1 Magic Items ----------

def build_magic_items(cr: sqlite3.Connection, art: ArtLibrary) -> None:
    book = "SRD PF1 Magic Items"
    prefix = "srd-pf1-magic-items"
    records: list[dict[str, Any]] = []
    media: dict[str, bytes] = {}
    registered_imgs: set[str] = set()
    chapters: list[tuple[str, list[tuple[str, str]]]] = []

    def reg_img(rel: str, b: bytes, title: str, cat: str = "Magic Items") -> str:
        media[rel] = b
        if rel not in registered_imgs:
            registered_imgs.add(rel)
            records.append(make_image_record(prefix, book, rel, title, visibility="gm", category=cat))
        return rel

    front: list[tuple[str, str]] = []
    records.append(make_blocks_page(prefix, book, "refpage_cover", book, [
        blk_image("images/cover.webp", book, size="440,660"),
        blk_text(
            "<h>Vault of Enchanted Relics</h>"
            "<frame><p><b>SRD PF1: Magic Items</b> catalogs 590 Core Open Game Content magic armor, shields, weapons, potions, rings, rods, scrolls, staves, wands, and wondrous items — complete with custom artwork and construction rules for Maelstrom VTT.</p></frame>",
            frame="page",
        ),
    ], visibility="gm"))
    front.append(("refpage_cover", book))
    records.append(make_blocks_page(prefix, book, "refpage_ogl", "Open Game License v1.0a", [blk_text(OGL_1_0A_FT)], visibility="all"))
    front.append(("refpage_ogl", "Open Game License v1.0a"))
    chapters.append(("Introduction & License", front))

    by_cat: dict[str, list[tuple[str, str, str]]] = {}
    borrowed_art = 0
    seen: set[str] = set()

    sql = (
        "SELECT s.section_id, s.name, s.subtype, s.body, id.aura, id.slot, id.cl, id.price, id.weight "
        "FROM sections s JOIN item_details id ON s.section_id=id.section_id ORDER BY s.name"
    )
    for sid, iname, sub, body, aura, slot, cl, price, weight in cr.execute(sql).fetchall():
        clean_name = scrub_pi(iname or "", as_ft=False)
        if not clean_name or clean_name.lower() in seen:
            continue
        seen.add(clean_name.lower())
        sub_clean = scrub_pi(sub or slot or "Wondrous Item", as_ft=False).strip()
        low_sub = sub_clean.lower()
        if "armor" in low_sub:
            itype, cat_label = "Armor", "Magic Armor"
        elif "shield" in low_sub:
            itype, cat_label = "Shield", "Magic Shields"
        elif "weapon" in low_sub:
            itype, cat_label = "Weapon", "Magic Weapons"
        elif "ring" in low_sub:
            itype, cat_label = "Ring", "Rings"
        elif "rod" in low_sub:
            itype, cat_label = "Rod", "Rods"
        elif "staff" in low_sub or "staves" in low_sub:
            itype, cat_label = "Staff", "Staves"
        elif "wand" in low_sub:
            itype, cat_label = "Wand", "Wands"
        elif "potion" in low_sub:
            itype, cat_label = "Potion", "Potions"
        elif "scroll" in low_sub:
            itype, cat_label = "Scroll", "Scrolls"
        else:
            itype, cat_label = "Wondrous Item", "Wondrous Items"

        full_body = render_subtree_ft(cr, sid, max_depth=3, include_root_desc=False) or scrub_pi(body or "", as_ft=True)
        misc = cr.execute("SELECT field, value FROM item_misc WHERE section_id=?", (sid,)).fetchall()
        if misc:
            req_items = [f"<li><b>{esc_xml(scrub_pi(f, as_ft=False))}:</b> {esc_xml(scrub_pi(v, as_ft=False))}</li>" for f, v in misc if f and v]
            if req_items:
                full_body += "\n<list>\n" + "\n".join(req_items) + "\n</list>"

        fg_path = f"reference.magicitems.{slug(clean_name)}"
        data: dict[str, Any] = {
            "name": clean_name, "type": itype, "subtype": "Magic", "isMagic": 1,
            "aura": scrub_pi(aura or "", as_ft=False), "slot": scrub_pi(slot or "", as_ft=False),
            "cl": scrub_pi(cl or "", as_ft=False), "cost": scrub_pi(price or "", as_ft=False),
            "weight": scrub_pi(weight or "", as_ft=False), "description": full_body,
            "fgPath": f"{fg_path}@{book}",
        }
        item_rel = ""
        hit = art.find_magic(clean_name, cat_label)
        if hit:
            rel_path, img_bytes = hit
            media[rel_path] = img_bytes
            data["picture"] = rel_path
            item_rel = rel_path
            borrowed_art += 1

        records.append({"id": f"{prefix}:{fg_path}", "type": "item", "name": clean_name, "visibility": "gm", "source": book, "data": data})
        item_ft = (
            f'<h>{esc_xml(clean_name)}</h>\n'
            f'<linklist><link class="item" recordname="{esc_xml(fg_path)}@{book}">Item: {esc_xml(clean_name)}</link></linklist>\n'
            f"<table><tr><td><b>Aura</b></td><td>{esc_xml(data['aura'] or '—')}</td><td><b>CL</b></td><td>{esc_xml(data['cl'] or '—')}</td></tr>"
            f"<tr><td><b>Slot</b></td><td>{esc_xml(data['slot'] or 'none')}</td><td><b>Price / Weight</b></td><td>{esc_xml(data['cost'] or '—')} / {esc_xml(data['weight'] or '—')}</td></tr></table>\n"
            + full_body
        )
        by_cat.setdefault(cat_label, []).append((clean_name, item_ft, item_rel))

    cat_pages: list[tuple[str, str]] = []
    for cat_label in sorted(by_cat):
        entries = by_cat[cat_label]
        blks: list[dict[str, Any]] = []
        # Category hero illustration from SRD 3.5 Magic Items art!
        hero_hit = art.find_magic(cat_label, cat_label)
        if hero_hit:
            reg_img(hero_hit[0], hero_hit[1], cat_label, "Magic Items")
            blks.append(blk_image(hero_hit[0], cat_label))
        # Render illustrated entries with imageright on unique item art, grouped cleanly
        chunk_ft: list[str] = []
        shown_unique: set[str] = set()
        for cname_i, ift, irel in entries:
            if irel and "/item/" in irel and irel not in shown_unique and len(shown_unique) < 25:
                if chunk_ft:
                    blks.append(blk_text("\n".join(chunk_ft)))
                    chunk_ft = []
                shown_unique.add(irel)
                reg_img(irel, media[irel], cname_i, cat_label)
                blks.append(blk_imageright(ift, irel, cname_i, scale=75))
            else:
                chunk_ft.append(ift)
        if chunk_ft:
            blks.append(blk_text("\n".join(chunk_ft)))
        pkey = f"refpage_cat_{slug(cat_label)}"
        records.append(make_blocks_page(prefix, book, pkey, cat_label, blks, visibility="gm"))
        cat_pages.append((pkey, cat_label))
    chapters.append(("Magic Items by Category", cat_pages))

    records.append(make_license_record(prefix, book))
    records.insert(0, make_refindex(prefix, book, chapters, visibility="gm"))
    print(f"  SRD PF1 Magic Items: {len(registered_imgs)} book illustrations + {borrowed_art} item icons.")
    write_kpack(OUT_DIR / f"{book}.kpack", book, book, False, records, media, COVERS_DIR / "magic-items.jpg", order=3)


# ---------- 4. SRD PF1 Bestiary ----------

def parse_int(val: Any, default: int = 0) -> int:
    m = re.search(r"-?\d+", str(val or ""))
    return int(m.group(0)) if m else default


def parse_attacks(melee: str, ranged: str) -> dict[str, Any]:
    out: dict[str, Any] = {}
    idx = 1
    for kind, line in (("melee", melee or ""), ("ranged", ranged or "")):
        if not line:
            continue
        for part in re.split(r",|\bor\b|\band\b", line):
            m = re.search(r"([A-Za-z0-9 '\-]+?)\s+([+-]\d+(?:/[+-]\d+)*)\s*\(([^)]+)\)", part.strip())
            if not m:
                continue
            aname = m.group(1).strip()
            bonus = parse_int(m.group(2).split("/")[0], 0)
            dmg_m = re.search(r"\d+d\d+(?:\s*[+-]\s*\d+)?", m.group(3))
            dmg = dmg_m.group(0).replace(" ", "") if dmg_m else "1d6"
            out[f"id-{idx:05d}"] = {"name": scrub_pi(aname, as_ft=False), "bonus": bonus, "damage": dmg, "type": kind}
            idx += 1
    return out


def build_bestiary(b1: sqlite3.Connection, art: ArtLibrary) -> None:
    book = "SRD PF1 Bestiary"
    prefix = "srd-pf1-bestiary"
    records: list[dict[str, Any]] = []
    media: dict[str, bytes] = {}
    registered_imgs: set[str] = set()
    chapters: list[tuple[str, list[tuple[str, str]]]] = []

    def reg_img(rel: str, b: bytes, title: str, cat: str = "Bestiary Portraits") -> str:
        media[rel] = b
        if rel not in registered_imgs:
            registered_imgs.add(rel)
            records.append(make_image_record(prefix, book, rel, title, visibility="gm", category=cat))
        return rel

    front: list[tuple[str, str]] = []
    records.append(make_blocks_page(prefix, book, "refpage_cover", book, [
        blk_image("images/cover.webp", book, size="440,660"),
        blk_text(
            "<h>Tome of Monsters &amp; Beasts</h>"
            "<frame><p><b>SRD PF1: Bestiary</b> features 357 complete Open Game Content monsters with full stat blocks, Combat Tracker-ready attacks, special abilities, ecology lore, and custom portraits &amp; map tokens.</p></frame>",
            frame="page",
        ),
    ], visibility="gm"))
    front.append(("refpage_cover", book))
    records.append(make_blocks_page(prefix, book, "refpage_ogl", "Open Game License v1.0a", [blk_text(OGL_1_0A_FT)], visibility="all"))
    front.append(("refpage_ogl", "Open Game License v1.0a"))
    chapters.append(("Introduction & License", front))

    # Bestiary Monster Feats (13)
    for sid, fname, desc in b1.execute("SELECT section_id, name, description FROM sections WHERE type='feat' ORDER BY name").fetchall():
        clean_name = scrub_pi(fname, as_ft=False)
        ftypes = [r[0] for r in b1.execute("SELECT feat_type FROM feat_types WHERE section_id=?", (sid,)).fetchall() if r[0]]
        fg_path = f"reference.feats.{slug(clean_name)}"
        records.append({
            "id": f"{prefix}:{fg_path}", "type": "feat", "name": clean_name, "visibility": "gm", "source": book,
            "data": {
                "name": clean_name, "type": ", ".join(ftypes) or "Monster",
                "summary": scrub_pi(desc or "", as_ft=False),
                "benefit": render_subtree_ft(b1, sid, max_depth=3),
                "fgPath": f"{fg_path}@{book}",
            },
        })

    # 357 Bestiary Creatures — EVERY SINGLE ONE with clean table statblock + imageright portrait!
    by_letter: dict[str, list[tuple[str, str, list[dict[str, Any]]]]] = {}
    matched_portraits = 0
    matched_tokens = 0
    seen_npc: set[str] = set()

    cols = (
        "s.section_id, s.name, s.description, s.body, "
        "cd.cr, cd.xp, cd.alignment, cd.size, cd.creature_type, cd.creature_subtype, "
        "cd.init, cd.senses, cd.aura, cd.ac, cd.hp, cd.fortitude, cd.reflex, cd.will, "
        "cd.defensive_abilities, cd.dr, cd.resist, cd.immune, cd.sr, cd.weaknesses, "
        "cd.speed, cd.melee, cd.ranged, cd.space, cd.reach, cd.special_attacks, "
        "cd.strength, cd.dexterity, cd.constitution, cd.intelligence, cd.wisdom, cd.charisma, "
        "cd.base_attack, cd.cmb, cd.cmd, cd.feats, cd.skills, cd.languages, cd.special_qualities, "
        "cd.environment, cd.organization, cd.treasure, cd.hit_dice"
    )
    for row in b1.execute(f"SELECT {cols} FROM sections s JOIN creature_details cd ON s.section_id=cd.section_id ORDER BY s.name").fetchall():
        (
            sid, cname_raw, desc, body,
            cr_val, xp_val, align, size, ctype, csub,
            init_v, senses, aura, ac_txt, hp_txt, fort, ref, will,
            def_ab, dr, resist, immune, sr, weak,
            speed, melee, ranged, space, reach, spec_atk,
            str_v, dex_v, con_v, int_v, wis_v, cha_v,
            bab_v, cmb_v, cmd_v, feats, skills, langs, sq,
            env, org, treas, hd_v,
        ) = row
        cname = scrub_pi(cname_raw or "", as_ft=False)
        if not cname or cname.lower() in seen_npc:
            continue
        seen_npc.add(cname.lower())

        type_line = " ".join(x for x in (scrub_pi(size or "", as_ft=False), scrub_pi(ctype or "", as_ft=False)) if x)
        if csub:
            type_line += f" ({scrub_pi(csub, as_ft=False)})"
        hp_num = parse_int(hp_txt, 1)
        ac_num = parse_int(ac_txt, 10)
        init_num = parse_int(init_v, 0)
        xp_num = parse_int(str(xp_val or "").replace(",", ""), 0)

        sp_rows = b1.execute("SELECT name, body FROM creature_spells WHERE section_id=?", (sid,)).fetchall()
        spells_ft = "\n".join(f"<p><b>{esc_xml(scrub_pi(sn or 'Spells', as_ft=False))}:</b> {scrub_pi(sb or '', as_ft=True)}</p>" for sn, sb in sp_rows if sb)
        lore_blks = render_subtree_blocks(b1, sid, max_depth=3)

        attacks = parse_attacks(melee or "", ranged or "")
        fg_path = f"reference.npc.{slug(cname)}"
        npc_data: dict[str, Any] = {
            "name": cname, "cr": str(cr_val or "1"), "xp": xp_num,
            "alignment": scrub_pi(align or "", as_ft=False), "size": scrub_pi(size or "Medium", as_ft=False),
            "type": type_line or "Creature", "init": init_num, "senses": scrub_pi(senses or "", as_ft=False),
            "aura": scrub_pi(aura or "", as_ft=False), "ac": ac_num, "actext": scrub_pi(ac_txt or str(ac_num), as_ft=False),
            "hp": hp_num, "hd": scrub_pi(hp_txt or hd_v or "", as_ft=False),
            "fortitudesave": parse_int(fort, 0), "reflexsave": parse_int(ref, 0), "willsave": parse_int(will, 0),
            "defensiveabilities": scrub_pi(def_ab or "", as_ft=False), "dr": scrub_pi(dr or "", as_ft=False),
            "resist": scrub_pi(resist or "", as_ft=False), "immune": scrub_pi(immune or "", as_ft=False),
            "sr": scrub_pi(sr or "", as_ft=False), "weaknesses": scrub_pi(weak or "", as_ft=False),
            "speed": scrub_pi(speed or "30 ft.", as_ft=False), "atk": scrub_pi(melee or ranged or "", as_ft=False),
            "fullatk": scrub_pi("; ".join(x for x in (melee, ranged) if x), as_ft=False),
            "space": scrub_pi(space or "5 ft.", as_ft=False), "reach": scrub_pi(reach or "5 ft.", as_ft=False),
            "specialattacks": scrub_pi(spec_atk or "", as_ft=False),
            "strength": parse_int(str_v, 10), "dexterity": parse_int(dex_v, 10), "constitution": parse_int(con_v, 10),
            "intelligence": parse_int(int_v, 10), "wisdom": parse_int(wis_v, 10), "charisma": parse_int(cha_v, 10),
            "babgrp": f"Base Atk {scrub_pi(bab_v or '+0', as_ft=False)}; CMB {scrub_pi(cmb_v or '+0', as_ft=False)}; CMD {scrub_pi(cmd_v or '10', as_ft=False)}",
            "feats": scrub_pi(feats or "", as_ft=False), "skills": scrub_pi(skills or "", as_ft=False),
            "languages": scrub_pi(langs or "", as_ft=False), "sq": scrub_pi(sq or "", as_ft=False),
            "environment": scrub_pi(env or "", as_ft=False), "organization": scrub_pi(org or "", as_ft=False),
            "treasure": scrub_pi(treas or "", as_ft=False), "attacks": attacks,
            "text": (spells_ft + "\n" if spells_ft else "") + "\n".join(b.get("text", "") for b in lore_blks if b.get("text")),
            "fgCategory": "Bestiary 1", "fgPath": f"{fg_path}@{book}",
        }

        portrait_hit, token_hit = art.find_monster(cname)
        portrait_rel = ""
        if portrait_hit:
            p_rel, p_bytes = portrait_hit
            portrait_rel = reg_img(p_rel, p_bytes, cname, "Bestiary Portraits")
            npc_data["picture"] = portrait_rel
            matched_portraits += 1
        if token_hit:
            t_rel, t_bytes = token_hit
            media[t_rel] = t_bytes
            npc_data["token"] = t_rel
            matched_tokens += 1

        records.append({"id": f"{prefix}:{fg_path}", "type": "npc", "name": cname, "visibility": "gm", "source": book, "data": npc_data})

        # Magazine-quality Bestiary statblock table + imageright portrait!
        def row_tr(lbl: str, val: str) -> str:
            return f"<tr><td><b>{lbl}</b></td><td>{esc_xml(val)}</td></tr>" if val else ""

        defenses = "; ".join(x for x in (
            f"DR {scrub_pi(dr, as_ft=False)}" if dr else "",
            f"Immune {scrub_pi(immune, as_ft=False)}" if immune else "",
            f"Resist {scrub_pi(resist, as_ft=False)}" if resist else "",
            f"SR {scrub_pi(sr, as_ft=False)}" if sr else "",
            f"Defensive {scrub_pi(def_ab, as_ft=False)}" if def_ab else "",
            f"Weaknesses {scrub_pi(weak, as_ft=False)}" if weak else "",
        ) if x)
        stat_table = (
            f'<linklist><link class="npc" recordname="{esc_xml(fg_path)}@{book}">NPC: {esc_xml(cname)} (CR {esc_xml(str(cr_val or "1"))})</link></linklist>\n'
            "<table>"
            + row_tr("CR / XP", f"CR {cr_val or '1'} ({xp_num:,} XP)")
            + row_tr("Type", f"{scrub_pi(align or '', as_ft=False)} {type_line}".strip())
            + row_tr("Init / Senses", f"{init_num:+d}; {scrub_pi(senses or '—', as_ft=False)}")
            + row_tr("Armor Class", scrub_pi(ac_txt or str(ac_num), as_ft=False))
            + row_tr("Hit Points", scrub_pi(hp_txt or str(hp_num), as_ft=False))
            + row_tr("Saves", f"Fort {fort or '+0'}, Ref {ref or '+0'}, Will {will or '+0'}")
            + row_tr("Defenses", defenses)
            + row_tr("Speed", scrub_pi(speed or "30 ft.", as_ft=False))
            + row_tr("Melee", scrub_pi(melee or "", as_ft=False))
            + row_tr("Ranged", scrub_pi(ranged or "", as_ft=False))
            + row_tr("Special Attacks", scrub_pi(spec_atk or "", as_ft=False))
            + row_tr("Abilities", f"Str {str_v or '—'}, Dex {dex_v or '—'}, Con {con_v or '—'}, Int {int_v or '—'}, Wis {wis_v or '—'}, Cha {cha_v or '—'}")
            + row_tr("BAB / CMB / CMD", f"{scrub_pi(bab_v or '+0', as_ft=False)} / {scrub_pi(cmb_v or '+0', as_ft=False)} / {scrub_pi(cmd_v or '10', as_ft=False)}")
            + row_tr("Feats", scrub_pi(feats or "", as_ft=False))
            + row_tr("Skills", scrub_pi(skills or "", as_ft=False))
            + row_tr("Languages", scrub_pi(langs or "", as_ft=False))
            + row_tr("Special Qualities", scrub_pi(sq or "", as_ft=False))
            + row_tr("Ecology", "; ".join(x for x in (
                f"Env: {scrub_pi(env, as_ft=False)}" if env else "",
                f"Org: {scrub_pi(org, as_ft=False)}" if org else "",
                f"Treasure: {scrub_pi(treas, as_ft=False)}" if treas else "",
            ) if x))
            + "</table>"
        )

        page_blks = [blk_imageright(stat_table, portrait_rel, cname, scale=90) if portrait_rel else blk_text(stat_table)]
        if spells_ft:
            page_blks.append(blk_text(f"<h>Spell-Like &amp; Spellcasting Abilities</h>\n{spells_ft}", frame="page"))
        page_blks.extend(lore_blks)

        letter = cname[0].upper() if cname else "A"
        by_letter.setdefault(letter, []).append((slug(cname), cname, page_blks))

    for letter in sorted(by_letter):
        pages_for_letter: list[tuple[str, str]] = []
        for s_slug, cname, p_blks in by_letter[letter]:
            pkey = f"refpage_npc_{s_slug}"
            records.append(make_blocks_page(prefix, book, pkey, cname, p_blks, visibility="gm"))
            pages_for_letter.append((pkey, cname))
        chapters.append((f"Creatures: {letter}", pages_for_letter))

    records.append(make_license_record(prefix, book))
    records.insert(0, make_refindex(prefix, book, chapters, visibility="gm"))
    print(f"  SRD PF1 Bestiary: {matched_portraits}/357 portraits ({len(registered_imgs)} unique) & {matched_tokens}/357 tokens!")
    write_kpack(OUT_DIR / f"{book}.kpack", book, book, False, records, media, COVERS_DIR / "bestiary.jpg", order=4)


def main() -> None:
    ensure_psrd_dbs()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    game_def = json.loads(GAME_DEF_FILE.read_text(encoding="utf-8"))
    art = ArtLibrary()

    cr = sqlite3.connect(PSRD_DIR / "book-cr.db")
    b1 = sqlite3.connect(PSRD_DIR / "book-b1.db")
    try:
        build_basic_rules(cr, art, game_def)
        build_spells(cr, art)
        build_magic_items(cr, art)
        build_bestiary(b1, art)
    finally:
        cr.close()
        b1.close()

    print("ALL 4 ILLUSTRATED SRD PF1 PACKS BUILT CLEANLY IN:", OUT_DIR)


if __name__ == "__main__":
    main()
