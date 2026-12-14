# Games defined by their books (`game.json` / `ruleset.json`)

> **Custom games (version 2).** Follow [Pack dice and character creation](wiki/pack-dice-and-characters.md) and the [schema reference](wiki/ruleset-reference.md). `dice.tray` preserves order and duplicates. Keep `blank: true` alongside optional `wizard.steps`. Put starting values in `defaults` and calculated fields in `derive`. Test a manual sheet, guided creation, checks and book access as GM and player. The examples in sections 2–5 below cover the version 1 presets.
>
> **Full Creator & Ruleset Developer Guide:** See [docs/creator-guide/README.md](creator-guide/README.md) (or open [docs/creator-guide/index.html](creator-guide/index.html) in a browser). Verified by `npm run universal-ruleset`.

---

Maelstrom plays a game it has no code for when the game's rules book teaches
it. A rules pack carries a
`game.json` (or `ruleset.json`) beside its `records.json`: it says how the game plays. Maelstrom
reads it when it reads the packs, offers the game on the campaign screen, and
a campaign of it sets itself up from it: the character sheet, the character
wizard, the combat tracker, the party sheet's rolls, the coins. **The numbers
come from the books' records**: each class's levels, each monster's line,
each spell and item. Nothing in Maelstrom's code is that game's.

The first game made this way is D&D BECMI: see [becmi-packs.md](becmi-packs.md)
for its records, and [games/becmi.game.json](games/becmi.game.json) for its
definition.

## 1. Where it goes

- In the zip of the game's core rules pack (its first book: BECMI's Set 1),
  at the top, named `game.json`. One pack per game carries it.
- Every pack of the game (the rules books and its adventures) has
  `"ruleset": "<the game's name>"` in its `kraken-pack.json`, the same name as
  `game.json`'s `name`. Those packs show in campaigns of that game only.
- The campaign screen offers only the games whose books are installed: a
  game appears once a pack made for it (not an adventure: its rules, its
  monsters, its setting) is in `Documents/Maelstrom VTT/Packs`, read when
  Maelstrom starts. Worldbuilding needs no books. (Tests list every game with
  `KRAKEN_ALL_GAMES=1`.)
- **Folders > Refresh** (or a restart) reads a new or changed `game.json`.
  A campaign already of the game reads the changed definition when it opens.

## 2. Version 1 game.json for the old-school preset

Everything but `name` has a default (the old-school one: the six abilities,
the five saves, descending AC, THAC0, d6 initiative by side).

```json
{
  "format": "maelstrom-game",
  "version": 1,
  "id": "becmi",
  "name": "D&D BECMI",
  "blurb": "What the campaign screen says about it.",
  "abilities": [{ "key": "strength", "label": "Strength", "short": "STR" }],
  "abilityDice": "3d6",
  "abilitySwap": false,
  "abilityModifiers": [{ "from": 3, "to": 3, "mod": -3 }, { "from": 4, "to": 5, "mod": -2 }],
  "abilityCheck": { "die": "1d20", "atMost": true },
  "saves": [{ "key": "death", "label": "Death Ray or Poison" }, { "key": "spells", "label": "Rods, Staves or Spells", "ability": "wisdom" }],
  "saveDie": "1d20",
  "saveNaturalFail": 1,
  "saveNaturalPass": 20,
  "armorClass": { "descending": true, "unarmored": 9, "ability": "dexterity" },
  "attack": { "by": "thac0", "melee": "strength", "missile": "dexterity", "damage": "strength", "naturalHit": 20, "naturalMiss": 1, "minimumDamage": 1 },
  "initiative": { "die": "1d6", "by": "side", "order": "high", "ability": "" },
  "morale": { "die": "2d6", "atMost": true },
  "hitPoints": { "ability": "constitution", "abilityTo": 9, "deadAt": 0, "minimumPerDie": 1 },
  "skills": { "die": "1d100", "atMost": true, "names": { "openlocks": "Open Locks" } },
  "turning": { "die": "2d6", "affected": "2d6", "affectedPlus": "3d6", "duration": "", "undead": [{ "key": "skeleton", "names": ["Skeleton"] }] },
  "coins": [{ "key": "GP", "name": "Gold", "value": 100 }],
  "startingGold": "3d6*10",
  "encumbrance": { "unit": "cn", "coinsPer": 1 },
  "alignments": ["Lawful", "Neutral", "Chaotic"],
  "maxLevel": 36,
  "classType": "class",
  "saveAs": { "F": "Fighter", "NM": "Normal Man" },
  "tables": { "monsterAttack": "Monster Attack Table", "normalMan": "Normal Man" },
  "normalMan": { "thac0": 20, "saves": { "death": 14 } },
  "monsterThac0": [{ "upTo": 1, "thac0": 19 }],
  "calendar": "gregorian",
  "naturalTests": ["ATTACK", "SAVE", "CHECK", "GROUP SAVE", "GROUP CHECK"]
}
```

| Field | Meaning |
|---|---|
| `id` | Letters and digits; a character of the game keeps `pack<id>` as its game. Never change it once characters exist. |
| `name` | The game's name: the campaign screen's, and every one of its packs' `ruleset`. |
| `profile` | `old-school` (default: everything in this document) or `investigator`: a percentile game with its own sheet, wizard and tracker (section 5). |
| `abilities` | The scores, in the sheet's order. |
| `abilityDice`, `abilitySwap` | How the wizard rolls them (in order), and whether two may be swapped. |
| `abilityEntry` | `rolled` (default) or `typed`: the wizard asks for each score (an Immortal's, carried over from the mortal), 0 to `abilityMax`. |
| `abilityMax` | The highest score; default the top of `abilityModifiers` (at least 18). Rolled scores stay 3 to 18. |
| `abilityModifiers` | The modifier for each range of score. |
| `abilityCheck` | An ability check: the die, at or under the score (`atMost`) or at or above. |
| `saves` | The saving throws, in order; `ability`: an ability whose modifier helps that save (Wisdom against spells). |
| `armorClass` | `descending` (lower is better, armor sets it, a shield and Dexterity lower it) or ascending; unarmored AC. |
| `attack` | `by`: `thac0` (d20 + bonuses at or above THAC0 minus the target's AC) or `bonus` (d20 + attack bonus at or above the AC); the abilities for melee, missiles and damage; the naturals; `weaponDamage` (a monster's attack "by weapon" with no dice: default `1d6`). |
| `initiative` | The die; `by`: `side` (one roll a side) or `creature`; `order`: `high` or `low` first. |
| `morale` | A monster's morale and a retainer's loyalty: the die, at or under. |
| `hitPoints` | The ability added to each hit die, up to which level; after it, the class's fixed gain (its levels' `hitdice`, `"9d8+2"`); dead at `deadAt`. |
| `skills` | A class's percentage skills (a Thief's): the die and the names of the keys its levels give. |
| `turning` | Turning the undead: the die, the hit dice affected, the hit dice a `D+` and a `D#` result reach (`affectedBy: { "D+": "3d6", "D#": "4d6" }`; default one and two dice more than `affected`; `affectedPlus` is the older name for `D+`), how long the turned flee (dice of rounds; empty: the GM ends it), and the undead kinds (each the words in a monster's name that make it that kind). A cleric's levels give the row (`turning`): a number to roll, `T` turned, `D` destroyed, `D+` destroyed with `affectedPlus` hit dice, `-` none. |
| `coins` | The coins, each its worth in the smallest. |
| `startingGold` | The wizard's money roll, in gold. |
| `encumbrance` | The unit things weigh in (the books' `encumbrance` on items) and how many coins make one. |
| `classType` | The record type of the classes (`class`). |
| `saveAs` | The codes a monster's "Save As" uses, each the class it names (`F2`: Fighter 2). |
| `tables` | The two tables the rules read by name from the books (section 3). |
| `normalMan`, `monsterThac0` | The numbers when the books have no such tables. |
| `naturalTests` | The chat tags of the rolls whose natural 20 or 1 is cheered (the die's flare, the fanfare or the trombone). Default: `ATTACK`, `SAVE`, `CHECK`, `GROUP SAVE`, `GROUP CHECK`; a sheet's check or save (no tag) and a free d20 are cheered too. `INIT` and `TABLE` are never kept: initiative and a table's roll are numbers only. `[]`: only a roll with no tag. |

## 3. What the rules read from the books

- **Classes** (`class` records): `primerequisite`, `requirements`,
  `xpbonus`, `hitdie`, `race` (race as class), `maxlevel`, `spellcasting`
  (`arcane` or `divine`), and `levels`, keyed by level, each with `xp`,
  `title`, `hitdice`, `thac0` (or `attackbonus`), `saves`, `spells` (a day by
  spell level), `turning`, `skills` (a percentage, or a chance in six as
  printed, `"1-2"`, rolled on a d6). `xpbonus` is keyed by the prime
  requisite's score, or a list of rules over two abilities
  (`[{ "all": { "strength": 13, "intelligence": 16 }, "bonus": 10 }]`, `any`
  for either one). A level that does not give a value uses
  the nearest level below that does; a later book adds levels to a class by
  writing the class again with only its new levels. A field one book leaves
  empty (`{}`, `[]`, `""`) is filled from another book's; when both give a
  value, the first active book's is kept.
- **Attack ranks** (a class's `attackranks`, keyed by rank: `xp`, `thac0`,
  `saves`): at the class's last level, the highest rank whose experience the
  character has replaces the level's to-hit and saves.
- **Weapon mastery** (an item's `mastery`, keyed `basic` to `grandmaster`,
  each `damage` and `special`): the character's level with the weapon (the
  Inventory tab's select) gives its attack's damage and special.
- **Monsters** (`npc`): `ac`, `hd` (as printed: `"3*"`, `"4+1"`, `"1-1"`,
  `"1/2"`), `thac0` (0 and below too; else the Monster Attack Table by hit dice), `attacks` and
  `damage` (`"2 claws/1 bite"`, `"1d4/1d4/1d8"`), `saveas` (or its own `saves`, by the game's save keys, when its class is not in the game), `morale`, `xp`,
  `hp` (fixed, else rolled from the hit dice), `undead` (its turning kind,
  when its name does not say).
- **Items** (`item`): `type` (`Weapon`, `Armor`, `Gear`...), `cost` (`"10
  gp"` in the game's coins), `encumbrance`, `damage`, `range` (missile), `ac`
  (armor), `acbonus` (a shield), `bonus` (magic).
- **Tables** (`tables`): the **Monster Attack Table** (rows by hit dice,
  `fromrange`/`torange`, the result the THAC0) and the **Normal Man** (a row a
  value: `death: 14`, `thac0: 20`).

## 4. What it gives

- **Campaign screen:** the game, its blurb.
- **Character wizard:** a book's sample character (`pregencharsheet`
  records: taken as printed, its equipment lines matched to the items by
  name, or by its words in the book's own wording: "1 flask oil" is
  "Flask of Oil", "Rope (50′)" is "Rope, 50 Feet", "20 arrows" a "Quiver
  with 20 Arrows"; a bundle such as "Torches, 6" only for that many), or the abilities rolled, a class from the books, money and the
  shop, name and alignment. The host rolls the first hit die and holds
  the books' rules (a class's minimum scores, the money).
- **Sheet:**
  - main: the abilities and their checks, Armor Class, hit points, initiative, load and the saves;
  - combat: the ready weapons, each to hit and its damage;
  - skills, spells (spells a day, the spellbook), the inventory and coins, and notes;
  - the strip: level, experience (the prime requisite's bonus), THAC0, and a modifier box.
- **Tracker:**
  - a monster's hit points from its hit dice, its AC and attacks;
  - attacks by THAC0 against descending AC (or by bonus), damage, saves (a monster as its "Save As" class and level);
  - morale, turning by the cleric's row, dead at 0;
  - initiative by side.
- **Party:** its coins, group saves and checks; experience awarded with
  each character's class bonus (or penalty) added, worked out from the
  active books' class at the time of the award (`[550 XP (+10%)] -> Ana`).
- **Dice:** a natural 20 or 1 cheered on the game's tests only
  (`naturalTests`), never on initiative.
- **End-to-end plan:** `scripts/e2e/rulesets.mjs` has one for D&D BECMI
  (`node scripts/e2e-ruleset.mjs "D&D BECMI"`); it needs the GM's own Set 1
  pack.

What the definition and the records do not cover (a spell's effect, a special
attack, weapon mastery's specials) is the books' text, for the GM to rule.

## 5. The investigator profile

`"profile": "investigator"` plays a percentile investigation game instead
(`shared/packgame/investigator.mjs`, `investigator-manifest.mjs`). Its rules
are in the code; the books give the numbers:

- The abilities are the eight characteristics, keyed `str`, `con`, `siz`,
  `dex`, `app`, `int`, `pow`, `edu` (the keys are fixed; the labels are the
  book's). The wizard rolls `siz`, `int` and `edu` as `2d6+6*5`, the rest as
  `3d6*5`.
- A test is `1d100` at or under the score: regular, hard (half), extreme
  (a fifth); 1 a critical, 100 (96 and over under a score of 50) a fumble;
  up to two bonus or penalty dice (the strip's box), the target chosen in
  the strip's Difficulty.
- Derived: hit points, magic points, move, build, damage bonus, Dodge,
  Sanity, Luck; cash, assets and spending level from Credit Rating and the
  era (`1920s` or `modern`), in `USD`.
- Records: occupations (the `classType` records, listed as Occupations) with
  `formulas` (skill point options, `[{ "edu": 4 }]`), `occupationSkills`,
  `creditRange`; `skill` records with `base` (a number, `"half:dex"` or
  `"edu"`), `key`, `era`; sample investigators (`pregencharsheet`). A ready
  weapon (its `skill`, `damage`, `range`, `impales`) is an attack. An NPC:
  `armor`, `hp`, `abilities.dex.score`, `attacks` with `chance`.
- The wizard: a sample, or name, age and era, the characteristics rolled,
  the age deductions typed (`STR=5, CON=0`), an occupation and its formula.
  Skill points are then set on the sheet's Skills tab.
- The tracker: initiative by DEX, percentile attacks and damage (with the
  damage bonus; an extreme hit's impaling), no morale or turning.

Checked by `node scripts/check-pack-game.mjs` (a made-up game, defined only
by a pack, and the investigator profile's rules). How to make a game this
way, step by step: [skills/ruleset/SKILL.md](../skills/ruleset/SKILL.md).

## 6. The universal custom profile (`"version": 2`, `"profile": "custom"`)

External `.kpack` rulesets using `"profile": "custom"` control the full
desktop and host engine declaratively in `game.json` with zero Maelstrom
engine modifications. See [docs/wiki/ruleset-reference.md](wiki/ruleset-reference.md)
for the complete field reference, including:

- Multi-term dice (`highest-term` for step-die + Wild Die), d10/d6 dice pools
  (`doubleAt`, `botchAt`, `botchCancels`, `poolMod`), roll-over/roll-under,
  and house-rule formulas via `option(key, fallback)`.
- Initiative modes: `standard`, `fixed`, `cards` (54-card Action Deck with
  suit tie-breaking and automatic Joker reshuffle), `popcorn`, and `none`.
- Custom conditions (`actions.customConditions` with `blocksAct` / `skips`),
  declarative health statuses (`combat.health.statuses`), `combat.health.current`
  and `pool-cascade` damage models, and custom Combat Tracker / Party Sheet
  columns (`tracker.columns`, `party.columns`).
- Declarative pack actions (`actions.sheetActions` via `pack-action` /
  `kraken_pack_action`), custom rests (`bookkeeping.rests`), scoped sheet
  theming (`theme`), `rating` dot-pips, `clock` SVG progress clocks,
  `stepper` / `step-die` widgets, custom sidebar record lists (`records`),
  declarative sidebar windows (`windows`), and `choose-records` /
  `allocate-points` character wizard steps.

Verified end-to-end across 3 radically different external `.kpack` systems
(**Iron Frontier**, **Velvet Nocturne**, **Aegis Frame**) with
`node scripts/check-ruleset-independence.mjs` (host/agent) and
`node scripts/check-ruleset-independence-ui.mjs` (real Electron desktop GUI).
