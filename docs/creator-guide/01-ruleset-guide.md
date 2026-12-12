# Chapter 1: Building a Drop-In Ruleset Pack

## 1.1 How Maelstrom Core Works

Maelstrom VTT separates the **Core Tabletop Engine** from **Game Rulesets**:

- **Maelstrom Core** provides the desktop, maps, lighting, tokens, 3D dice physics & seeded RNG, chat cards, Book Reader, Combat Tracker frame, Character Sheet frame, Character Wizard frame, Party Sheet, Audio mixer, and multiplayer WebSocket sync.
- **A Ruleset Pack (`.kpack`)** carries a `game.json` (or `ruleset.json`) file at the root of the archive. That single JSON file instructs Maelstrom Core how to configure itself for your game:
  - What dice appear on the chat tray and which modifier buttons sit beside chat
  - What tabs, stat blocks, derived boxes, skill rows, resource tracks, and lists appear on every Character Sheet
  - How derived numbers (ability modifiers, UPP hex codes, Armor Class, skill totals, weapon attacks, encumbrance) are computed safely on every edit
  - How rolls resolve (roll-over, roll-under, dice-pool highest die, dice-pool success counting, Advantage/Disadvantage, Boon/Bane, margins/Effects, and tiered outcomes)
  - How the Combat Tracker calculates initiative, attacks, damage, armor subtraction, characteristic damage cascades, saves, morale, and NPC stats
  - How a manual sheet starts, how the optional Character Wizard builds a character and how dragging items/skills/spells onto a sheet behaves

When the GM drops a ruleset `.kpack` into `Documents/Maelstrom VTT/Packs/` and starts a campaign:
1. The host discovers `game.json` / `ruleset.json` and validates every formula.
2. The game appears automatically on the **New Campaign** screen.
3. Whenever a player joins from any web browser, the host sends the ruleset definition in the welcome handshake so the player's browser renders the exact same sheet, dice tray, wizard, and modifier bar with **zero installation on the player's side**.

---

For a complete file-by-file exercise, see [Pack dice and character creation](05-pack-dice-and-characters.md). Only the defining core rules book carries `game.json`. A supplement or adventure sets the exact same `ruleset` and leaves out both `game.json` and its alias `ruleset.json`.

## 1.2 Anatomy of a Ruleset `.kpack`

A `.kpack` is a standard ZIP archive with the `.kpack` extension:

```text
MyGame Core.kpack
├── kraken-pack.json   # Required: pack metadata (name, title, ruleset, kind)
├── game.json          # Required (or ruleset.json): declarative ruleset definition
├── records.json       # Required: JSON array of game records (items, classes, NPCs, book pages...)
├── cover.webp         # Optional: cover image displayed in Library & Modules
└── images/            # Optional: portraits, tokens, maps, book illustrations
```

### Minimal `kraken-pack.json`

```json
{
  "format": "kraken-pack",
  "version": 3,
  "name": "Frontier 2d6 Core",
  "title": "Frontier 2d6 Core Rules",
  "ruleset": "Frontier 2d6",
  "kind": "rules",
  "group": "Core Rules",
  "order": "01",
  "hasBook": true,
  "hasStory": false,
  "cover": "cover.webp",
  "author": "Your Name"
}
```

> **Critical Rule:** `kraken-pack.json`'s `"ruleset"` MUST exactly match `game.json`'s `"name"`. Every companion book or adventure for this game uses the same `"ruleset"` string and omits `game.json`.

---

## 1.3 Choosing a Ruleset Profile

Maelstrom supports three profiles in `game.json`:

| Profile | When to Use It | Version |
|---|---|---|
| **`"custom"`** | Use for a new game with its own sheet, dice and roll rules. Check that the available steps cover the book's creation rules and document any steps that need manual play. | `2` |
| `"old-school"` | Quick shortcut for classic B/X / BECMI-style d20 games with THAC0, 5 classic saves, race-as-class, and turning tables. | `1` |
| `"investigator"` | Quick shortcut for 1920s/modern percentile investigation games (8 characteristics, regular/hard/extreme thresholds, bonus/penalty dice). | `1` |

When `"version": 2` is set (or `"profile": "custom"`, or `sheet`/`rolls`/`derive` are present), Maelstrom automatically activates the **Universal Declarative Ruleset Engine**.

---

## 1.4 Cross-Compatible Adventures (`acceptFrom`)

Many tabletop ecosystems share adventure compatibility (for example, Cepheus Engine campaigns running Traveller adventures, or an OSR ruleset running classic adventures).

Add `"acceptFrom"` to your `game.json`:

```json
{
  "name": "Frontier 2d6",
  "acceptFrom": ["Traveller", "Cepheus Engine"]
}
```

Any module or adventure `.kpack` tagged with `"ruleset": "Traveller"` or `"ruleset": "Cepheus Engine"` will automatically appear in the **Modules** list of a **Frontier 2d6** campaign — ready to activate and play immediately, without modifying the adventure pack!

---

## 1.5 Three Complete Starter Templates

### Archetype A: 2d6 Hard Sci-Fi (Cepheus / Traveller-Style)

Demonstrates:
- `d6`, `d3`, `d66` dice tray + `Boon` (`3d6kh2`) and `Bane` (`3d6kl2`) modifier keys
- Lookup table `range(score, 'dm')` and UPP `hex()` concatenation
- `Effect = total - 8` with tiered outcomes (`EXCEPTIONAL SUCCESS` / `SUCCESS` / `FAILURE` / `EXCEPTIONAL FAILURE`)
- Combat with `addMarginToDamage: true`, `armorSubtracts: true` (minus weapon AP), and `END -> STR -> DEX` cascading characteristic damage (`damageMode: "pool-cascade"`)
- `acceptFrom: ["Traveller", "Cepheus Engine"]`

```json
{
  "format": "maelstrom-game",
  "version": 2,
  "profile": "custom",
  "id": "frontier2d6",
  "name": "Frontier 2d6",
  "gm": "Referee",
  "blurb": "2d6 hard sci-fi with UPP characteristics, Boon/Bane dice, and Effect margins.",
  "acceptFrom": ["Traveller", "Cepheus Engine"],
  "dice": {
    "tray": ["d6", "d3", "d66"],
    "modifiers": { "presets": ["boon", "bane", "plus1", "plus2", "minus2"] }
  },
  "coins": [{ "key": "Cr", "name": "Credits", "value": 1 }],
  "party": { "currency": ["Cr"], "xp": "none" },
  "advancement": {
    "mode": "none",
    "noLevelsMessage": "Characters advance skills through study and downtime training."
  },
  "lookupTables": {
    "dm": [[0,0,-3],[1,2,-2],[3,5,-1],[6,8,0],[9,11,1],[12,14,2],[15,99,3]]
  },
  "defaults": {
    "career": "Scout",
    "abilities": {
      "str": { "score": 7, "current": 7 },
      "dex": { "score": 8, "current": 8 },
      "end": { "score": 7, "current": 7 },
      "int": { "score": 9, "current": 9 },
      "edu": { "score": 8, "current": 8 },
      "soc": { "score": 6, "current": 6 }
    },
    "skills": {
      "pilot": { "name": "Pilot", "rank": 1, "stat": "dex" },
      "guncombat": { "name": "Gun Combat", "rank": 1, "stat": "dex" }
    },
    "inventorylist": {},
    "notes": ""
  },
  "derive": [
    {
      "forEach": "abilities",
      "set": {
        "current": "has(row.current) || row.current == 0 ? clamp(row.current, 0, row.score) : row.score",
        "bonus": "range(row.current, 'dm')",
        "hex": "hex(row.score)"
      }
    },
    {
      "set": "upp",
      "expr": "concat(abilities.str.hex, abilities.dex.hex, abilities.end.hex, abilities.int.hex, abilities.edu.hex, abilities.soc.hex)"
    },
    { "forEach": "skills", "set": { "total": "row.rank + abilities[row.stat].bonus" } },
    { "set": "armor.total", "expr": "maxOf(inventorylist, 'protection', 'carried == 2')" },
    { "set": "initiative.total", "expr": "max(abilities.dex.bonus, abilities.int.bonus)" },
    {
      "buildList": "attacks",
      "from": "inventorylist",
      "where": "row.carried == 2 && has(row.damage)",
      "map": {
        "name": "row.name",
        "damage": "row.damage",
        "ap": "num(row.ap, 0)",
        "bonus": "abilities.dex.bonus + num(skills[row.skill].rank, 0)",
        "range": "str(row.range)"
      }
    }
  ],
  "rolls": {
    "check": {
      "die": "2d6", "advantageDie": "3d6kh2", "disadvantageDie": "3d6kl2",
      "mode": "roll-over", "modifier": "row.bonus + mod", "target": "8",
      "showMargin": true, "marginLabel": "Effect", "tag": "CHECK", "label": "{upper(key)} check",
      "outcomes": [
        { "when": "margin >= 6", "label": "EXCEPTIONAL SUCCESS", "success": true },
        { "when": "margin >= 0", "label": "SUCCESS", "success": true },
        { "when": "margin <= -6", "label": "EXCEPTIONAL FAILURE", "success": false },
        { "when": "true", "label": "FAILURE", "success": false }
      ]
    },
    "skill": {
      "die": "2d6", "advantageDie": "3d6kh2", "disadvantageDie": "3d6kl2",
      "mode": "roll-over", "modifier": "row.total + mod", "target": "8",
      "showMargin": true, "marginLabel": "Effect", "tag": "TASK", "label": "{row.name}",
      "outcomes": [
        { "when": "margin >= 6", "label": "EXCEPTIONAL SUCCESS", "success": true },
        { "when": "margin >= 0", "label": "SUCCESS", "success": true },
        { "when": "margin <= -6", "label": "EXCEPTIONAL FAILURE", "success": false },
        { "when": "true", "label": "FAILURE", "success": false }
      ]
    }
  },
  "combat": {
    "initiative": { "die": "2d6", "bonus": "initiative.total", "order": "high" },
    "health": {
      "damageMode": "pool-cascade",
      "cascadePaths": ["abilities.end.current", "abilities.str.current", "abilities.dex.current"],
      "maxPaths": ["abilities.end.score", "abilities.str.score", "abilities.dex.score"],
      "armor": "armor.total", "deadAt": 0, "dyingAt": 0
    },
    "attack": {
      "die": "2d6", "advantageDie": "3d6kh2", "disadvantageDie": "3d6kl2",
      "mode": "roll-over", "modifier": "weapon.bonus + mod", "target": "8",
      "showMargin": true, "marginLabel": "Effect", "addMarginToDamage": true
    },
    "damage": { "armorSubtracts": true, "minDamage": 0 },
    "npc": { "hp": "hits", "ac": "armor", "armor": "armor", "init": "init", "attacksPath": "attacks" }
  }
}
```

### Archetype B: Modern d20 Fantasy

Demonstrates `floor((score - 10) / 2)`, `lookupRecord` reading class hit dice from active books, `2d20kh1` Advantage / `2d20kl1` Disadvantage, natural 20 / natural 1, ascending AC, and declarative Level-Up:

```json
{
  "format": "maelstrom-game",
  "version": 2,
  "profile": "custom",
  "id": "ironcrownd20",
  "name": "Ironcrown d20",
  "blurb": "Heroic d20 fantasy with advantage/disadvantage and book-driven classes.",
  "dice": { "modifiers": { "presets": ["adv", "dis", "plus2", "minus2"] } },
  "coins": [{ "key": "GP", "name": "Gold", "value": 100 }, { "key": "SP", "name": "Silver", "value": 10 }, { "key": "CP", "name": "Copper", "value": 1 }],
  "party": { "currency": ["GP", "SP", "CP"], "xp": "xp" },
  "defaults": {
    "className": "Fighter", "level": 1, "exp": 0,
    "abilities": { "str": { "score": 14 }, "dex": { "score": 12 }, "con": { "score": 14 }, "int": { "score": 10 }, "wis": { "score": 10 }, "cha": { "score": 10 } },
    "hp": { "total": 12, "wounds": 0 },
    "inventorylist": {}
  },
  "derive": [
    { "lookupRecord": { "type": "class", "namePath": "className", "into": "_cls" } },
    { "forEach": "abilities", "set": { "bonus": "floor((row.score - 10) / 2)" } },
    { "set": "proficiency", "expr": "2 + floor((level - 1) / 4)" },
    { "set": "ac.total", "expr": "10 + abilities.dex.bonus + maxOf(inventorylist, 'acBonus', 'carried == 2')" },
    { "set": "initiative.total", "expr": "abilities.dex.bonus" },
    { "set": "classHitDie", "expr": "coalesce(_cls.hitdie, '1d8')" },
    {
      "buildList": "attacks",
      "from": "inventorylist",
      "where": "row.carried == 2 && has(row.damage)",
      "map": { "name": "row.name", "bonus": "abilities.str.bonus + proficiency", "damage": "row.damage", "damageBonus": "abilities.str.bonus" }
    }
  ],
  "rolls": {
    "check": { "die": "1d20", "advantageDie": "2d20kh1", "disadvantageDie": "2d20kl1", "mode": "roll-over", "modifier": "row.bonus + mod", "target": "10", "naturalSuccess": 20, "naturalFail": 1, "tag": "CHECK", "label": "{upper(key)} check" },
    "save": { "die": "1d20", "advantageDie": "2d20kh1", "disadvantageDie": "2d20kl1", "mode": "roll-over", "modifier": "abilities[key].bonus + proficiency + mod", "target": "12", "naturalSuccess": 20, "naturalFail": 1, "tag": "SAVE", "label": "{upper(key)} save" }
  },
  "combat": {
    "initiative": { "die": "1d20", "bonus": "initiative.total", "order": "high" },
    "health": { "max": "hp.total", "woundsPath": "hp.wounds", "armor": "ac.total", "deadAt": 0, "dyingAt": 0 },
    "attack": { "die": "1d20", "advantageDie": "2d20kh1", "disadvantageDie": "2d20kl1", "mode": "roll-over", "modifier": "weapon.bonus + mod", "target": "target.ac", "naturalHit": 20, "naturalMiss": 1 },
    "damage": { "minDamage": 1, "armorSubtracts": false }
  },
  "advancement": {
    "mode": "xp", "levelPath": "level", "maxLevel": 20, "hpDie": "{classHitDie}",
    "onLevelUp": [{ "set": "hp.total", "expr": "hp.total + gain + abilities.con.bonus" }],
    "message": "Now level {level} {className} (HP {hp.total}, Prof +{proficiency})."
  }
}
```

### Archetype C: Dice Pool / Narrative

Demonstrates dynamic pool sizing (`{max(1, row.dots + mod)}d6`), `pool-highest` (two 6s = CRITICAL, single 6 = FULL SUCCESS, 4–5 = PARTIAL, 1–3 = MISS), `pool-count` (count 5+ successes), and custom roll kinds (`action`, `fortune`):

```json
{
  "format": "maelstrom-game",
  "version": 2,
  "profile": "custom",
  "id": "shadowclock",
  "name": "Shadowclock",
  "party": { "currency": [], "xp": "none" },
  "defaults": {
    "actions": { "prowl": { "name": "Prowl", "dots": 2 }, "wreck": { "name": "Wreck", "dots": 1 } },
    "hp": { "total": 6, "wounds": 0 }
  },
  "rolls": {
    "action": {
      "sourcePath": "actions",
      "die": "{max(1, row.dots + mod)}d6",
      "mode": "pool-highest",
      "tag": "ACTION",
      "label": "{row.name}",
      "outcomes": [
        { "when": "sixes >= 2", "label": "CRITICAL", "success": true },
        { "when": "highest == 6", "label": "FULL SUCCESS", "success": true },
        { "when": "highest >= 4", "label": "PARTIAL SUCCESS", "success": true },
        { "when": "true", "label": "BAD OUTCOME", "success": false }
      ]
    },
    "fortune": {
      "die": "{max(1, mod)}d6",
      "mode": "pool-count",
      "successAt": 5,
      "target": "2",
      "tag": "FORTUNE",
      "label": "Fortune pool"
    }
  }
}
```

---

## 1.6 Packaging, Validating, and Installing

1. Place `kraken-pack.json`, `game.json` (or `ruleset.json`), `records.json`, and any art files in a build folder.
2. Package and automatically run validation:
   ```bash
   npm run kpack:make -- "./my-ruleset-folder" --out "./dist-packs"
   ```
   *(Omit `--out` to install directly into `Documents/Maelstrom VTT/Packs/<Ruleset>/`.)*
3. Check any `.kpack` at any time:
   ```bash
   npm run kpack:check -- "./dist-packs/My Game/My Game Core.kpack"
   npm run pack-lists -- "./dist-packs/My Game/My Game Core.kpack"
   ```
   Check the archive, then exercise it in MVTT. Neither command plays through the wizard or proves that a rule matches the book.
4. Drop the `.kpack` into `Documents/Maelstrom VTT/Packs/<Game Name>/` and click **Folders → Refresh** (or restart MVTT).
5. Select the game for a test campaign and activate the book. Compare the dice, default sheet and wizard with the source rules. Roll a check from a GM sheet and a browser player's sheet. Test a book table before and after changing access. Record actual rolls and any unsupported step.
