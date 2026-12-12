---
name: ruleset
description: Adapt a tabletop game's rules to Maelstrom VTT so they lay on top of the core system and are formatted by it: the core's sheet, character wizard, combat tracker, party sheet and chat, with the game changing only its parts. Covers both routes in the code (a game defined by its books through a pack's game.json, and a built-in ruleset in code), the manifest fields, what a ruleset may and may not change, the tests to add, and the definition of done. Use it whenever an agent adds a new game, extends one, or checks a ruleset.
---

# Rulesets: laying a game on the Maelstrom core

This file is the procedure for teaching Maelstrom VTT (MVTT) a game. Paths are
from the repository root. When an older document disagrees with the code, the
code wins; this file names the code it was written from, so check it there.

Contents: 1 The principle · 2 Pick the route · 3 Route A, a game defined by its
books · 4 Route B, a built-in ruleset in code · 5 What the core formats, and
what a ruleset may change · 6 Dice, roll keys and naturals · 7 Tests and the
definition of done · 8 Light and dark themes in every game · 9 Known gaps

## 1. The principle

Maelstrom has **one core UI**: the character sheet frame, the character
wizard, the combat tracker, the party sheet and the chat. A ruleset is data
that the core reads. It lists its tabs and arranges the core's parts on them;
it changes parts; it never brings its own sheet design.

Rules that hold for every game:

- **A ruleset means everything.** The wizard, buying gear in the game's own
  coin, every sheet field, parcels in its coin, experience (or the game's own
  advancement), its dice, its portraits. It is done only when the 1-to-19
  end-to-end run passes (section 7).
- **The ruleset dictates its roll keys.** The modifier keys beside the chat are
  the game's: D&D 3.5E shows no ADV/DIS because the game has none.
- **A natural 20 is cheered only on tests** (attacks, saves, checks), declared
  per game (section 6). Never on initiative or a table roll.
- **Every UI action has an agent tool** (`kraken_*`) and a test.
  `npm run coverage` checks it.
- UI labels say **Races**, never "Species", in every game. Data keys and open
  game text stay as they are.
- Never describe a feature as being "like" another VTT's.
- Animations and video-game effects are GM opt-in toggles only.

Read for intent (not as the build): `docs/core-ui-design.md` sections 4 and
7.4 (where the build differs from the design), and `docs/adapting-content.md`
sections 5 and 6.

## 2. Pick the route

Maelstrom VTT is **ruleset-pack driven**: any tabletop RPG should be built as a drop-in `.kpack` carrying a declarative `game.json` (or `ruleset.json`) with **`"version": 2, "profile": "custom"`** — zero MVTT engine code edits required! See [docs/creator-guide/README.md](../../docs/creator-guide/README.md) (and its browsable [index.html](../../docs/creator-guide/index.html)).

| Question | Route A (PRIMARY): Drop-in Ruleset `.kpack` (`game.json` / `ruleset.json`) | Route B: Built-in ruleset in code |
|---|---|---|
| **Any tabletop RPG** (2d6 Cepheus/Traveller-style, modern d20, OSR, dice pools, PbtA, Fate-like, roll-under percentile, homebrew)? | **YES — use `"version": 2, "profile": "custom"`** (`shared/packgame/custom.mjs` + safe formula engine `expr.mjs`)! | Only if building a brand-new core engine widget no declarative `Part` or formula can express. |
| Classic B/X / BECMI-style d20 shortcut? | Yes: `"profile": "old-school"` (`version: 1`) | Possible, but use A |
| Percentile investigation shortcut? | Yes: `"profile": "investigator"` (`version: 1`) | Possible, but use A |
| Can it accept adventures from another ruleset (e.g. Traveller adventures in a Cepheus Engine game)? | **Yes**: set `"acceptFrom": ["Traveller"]` in `game.json`! | Requires editing `electron/books.cjs` |
| Does it need code changes in Maelstrom? | **No.** Drop the `.kpack` in `Packs/` and refresh. | Yes. Many files (section 4) |

Decide:

1. **Always start with Route A (`"version": 2, "profile": "custom"`)**. Define `defaults`, `lookupTables`, `derive`, `rolls`, `combat`, `sheet`, `wizard`, `drop`, and `advancement` in `game.json` (or `ruleset.json`). Run `npm run kpack:make` and `npm run kpack:check` (and reference `scripts/check-universal-ruleset.mjs` for 3 complete worked archetypes).
2. Use `"old-school"` or `"investigator"` shortcuts only if your game matches those exact v1 presets.
3. Only touch MVTT source code (Route B) if the user explicitly asks to add a new core engine capability or ship a built-in ruleset.

## 3. Route A: a game defined by its books (game.json)

### Version 2 custom game checklist

Run the [three-file example](../../docs/wiki/pack-dice-and-characters.md)
when learning this path. Use the [field reference](../../docs/wiki/ruleset-reference.md)
for the actual game. The preset examples below apply only to version 1.

1. Establish the edition and locate any existing definition. Use only one
   defining core pack, with `kind: "rules"`. All books use the exact `name`
   as `ruleset`. Never solve a missing game by relabelling it `Any`.
2. Read the source dice list, rolls and exceptions. Set `dice.tray` to one
   entry per physical slot, keeping order and repeated dice. Two d6s use
   `["d6","d6"]`. Put `2d6` in the roll formula for a sum and `d66` for
   tens and units. Use `manualDie` and `manualKinds` for applicable physical
   checks. Test with the campaign tray set to match the game.
3. Keep `blank: true`. Use `defaults` and `derive` for both routes. Design
   `wizard.steps` from the book's actual creation steps. Give the name
   `text` part `into: "name"` and a `free` input. Match the `roll-stats`
   keys to the sheet. `bonusRoll` runs at most once per stat, based on the
   initial total and inclusive limits. Test both edges and adjacent values.
   Hand-entered final scores must not acquire a second bonus.
4. Build as GM and as a browser player. Test hand entry, the wizard when
   provided, an edit and reopening the sheet. Compare the target on each
   check with the underlying row. Omit `dc` for the game's default. A zero
   value sets a real override. Check a shared table before and after access
   is withdrawn. Use the full book and record path.
5. Retest the exact rebuilt candidate. Fix conversion errors in the pack's
   inputs. If a valid minimal pack fails or the format lacks a mechanic,
   record it separately with the expected and observed behavior. During
   conversion, leave the engine unchanged. Source-specific verification
   and repair procedures still apply.

### 3.1 How it works (the code)

- `shared/packgame/definition.mjs` `readGame(raw)` reads `game.json`, fills
  every default and throws on what cannot be played (no `name`, a wrong
  `format`, a newer `version`). The character id is `pack<id>` (letters and
  digits, at most 40 characters).
- `shared/packgame/manifest.mjs` `manifestOf(game)` turns the definition into
  a normal `RulesetManifest` (`shared/rulesets/types.d.ts`): the core's sheet,
  wizard, tracker and party rolls, arranged from the definition. With
  `"profile": "investigator"` it hands over to
  `shared/packgame/investigator-manifest.mjs`.
- `shared/packgame/register.mjs` `registerPackGame(raw)` registers it in
  `shared/rulesets/registry.mjs` (`registerGame`). The host does this when it
  reads the packs, and every seat does it from the host's welcome. The game
  joins the campaign screen just before Worldbuilding.
- `shared/packgame/rules.mjs` is the engine for every such game: `derive`,
  `testOf`, `buildFromSpec`, `fromPregen`, `levelUp`, `npcStats`,
  `monsterThac0`, `savesAs`, `turnAgainst`. `shared/packgame/investigator.mjs`
  is the investigator profile's (`deriveInvestigator`, `buildInvestigator`,
  `percentileResult`, `percentileWithDice`, `investigatorDamage`).
- `electron/packGame.cjs` is the host side: `buildPg` (wizard and
  `kraken_build_character`), `checkPg` (saves, checks, skills, loyalty),
  `levelUpPg`, `editPg` (the sheet's edits, whitelisted by the manifest's
  `edit`). Its combat factory in `electron/combat/oldSchool.cjs` reads
  the registered book game and selects the functions for its profile.
- `scripts/kpack-make.mjs` puts a `game.json` from the folder into the zip and
  refuses it when `game.name` is not the pack's `ruleset`.
  `scripts/kpack-check.mjs` checks the same.

### 3.2 Steps

1. **Name the game.** Choose `name` (shown on the campaign screen) and `id`.
   Never change `id` once characters exist: characters keep `pack<id>`.
2. **Pick the profile.** Use `version: 2` and `profile: "custom"` for a
   new definition. For an exact version 1 match, use `old-school`
   or `investigator` (section 3.5).
3. **Write `game.json`** (v2 checklist above, v1 in section 3.3). Leave out every field whose default
   is right.
4. **Make the rules pack folder**: `kraken-pack.json` (`"kind": "rules"`,
   `"ruleset"` exactly the game's `name`), `records.json`, `game.json`, and
   the pictures. One pack per game carries `game.json`: its core rules book.
5. **Write the records the rules read** (section 3.4): classes with their
   level tables, items with costs in the game's coins, monsters, the two
   tables, sample characters if the book has them. Copy shapes from
   `scripts/check-pack-game.mjs` (a made-up game built entirely in records)
   and from `docs/pack-games.md` section 3.
6. **Every other pack of the game** (bestiary, adventures) has
   `"ruleset": "<the game's name>"` in `kraken-pack.json` and no `game.json`.
7. **Make it**: `npm run kpack:make -- "<folder>" --out "<a test folder>"`.
   Without `--out` it writes into the GM's real `Documents/Maelstrom VTT/Packs`;
   do that only when the user asks for the pack to be installed.
8. **Check it**: `npm run kpack:check -- "<pack.kpack>"` and
   `npm run pack-lists -- "<pack.kpack>"`.
9. **Prove it plays**: section 7.

### 3.3 Version 1 game.json for the old-school preset

Minimal example (an invented game; it reads and builds a manifest with
`readGame` and `manifestOf`):

```json
{
  "format": "maelstrom-game",
  "version": 1,
  "id": "lanternblade",
  "name": "Lantern & Blade",
  "blurb": "An old-school game played from its own books.",
  "abilities": [
    { "key": "might", "label": "Might", "short": "MIG" },
    { "key": "grace", "label": "Grace", "short": "GRA" },
    { "key": "wits", "label": "Wits", "short": "WIT" },
    { "key": "nerve", "label": "Nerve", "short": "NRV" }
  ],
  "abilityDice": "3d6",
  "abilityModifiers": [{ "from": 3, "to": 5, "mod": -2 }, { "from": 6, "to": 8, "mod": -1 }, { "from": 9, "to": 12, "mod": 0 }, { "from": 13, "to": 15, "mod": 1 }, { "from": 16, "to": 18, "mod": 2 }],
  "saves": [{ "key": "body", "label": "Body" }, { "key": "mind", "label": "Mind", "ability": "wits" }],
  "armorClass": { "descending": false, "unarmored": 10, "ability": "grace" },
  "attack": { "by": "bonus", "melee": "might", "missile": "grace", "damage": "might" },
  "initiative": { "die": "1d6", "by": "side", "order": "high" },
  "hitPoints": { "ability": "nerve", "abilityTo": 9 },
  "coins": [{ "key": "GP", "name": "Gold", "value": 10 }, { "key": "SP", "name": "Silver", "value": 1 }],
  "startingGold": "3d6*10",
  "encumbrance": { "unit": "lb", "coinsPer": 10 },
  "alignments": ["Law", "Neutral", "Chaos"],
  "maxLevel": 12
}
```

What each field does (defaults from `readGame`):

| Field | Default | What the core does with it |
|---|---|---|
| `name` (required) | none | Campaign screen name; every pack of the game uses it as `ruleset` |
| `id` | slug of `name` | Character id `pack<id>` |
| `profile` | `old-school` | `investigator` switches the whole manifest (3.5) |
| `blurb` | "<name>, played from its own books." | Campaign screen text |
| `abilities` | the six classic abilities | Sheet stat block rows, wizard roll boxes, group check options |
| `abilityDice`, `abilitySwap`, `abilityEntry`, `abilityMax` | `3d6`, false, `rolled`, top of the modifier table (at least 18) | Wizard's `roll-stats` part (`typed` asks for each score) |
| `abilityModifiers` | 3: -3 ... 18: +3 | Every modifier on the sheet |
| `abilityCheck` | `{ "die": "1d20", "atMost": true }` | Check rolls and their tooltip |
| `saves`, `saveDie`, `saveNaturalFail`, `saveNaturalPass` | five classic saves, `1d20`, 1, 20 | Saves block, tracker's Roll save, party group save |
| `armorClass` | descending, unarmored 9, Dexterity | AC box (shield), item details |
| `attack` | `thac0`, Strength / Dexterity / Strength, natural 20 / 1, minimum damage 1, `weaponDamage` `1d6` | Strip shows THAC0 or AB; tracker attacks |
| `initiative` | `1d6`, by side, high first | Tracker; manifest `initiativeDie`, `initiativeOrder` |
| `morale` | `2d6` at or under | Tracker's Morale button, the Notes tab's loyalty roll |
| `hitPoints` | Constitution to level 9, dead at 0, at least 1 a die | Build and level up |
| `skills` | none | A Skills tab and the `thiefSkills` feature |
| `turning` | none | Turn undead on the tracker (`turnUndead` feature) |
| `coins` | PP 500, GP 100, EP 50, SP 10, CP 1 | Sheet coins, party currency, shop prices, parcels |
| `startingGold` | `3d6*10` | Wizard's money roll |
| `encumbrance` | `cn`, 1 coin each | Load box, item weights |
| `alignments` | Lawful, Neutral, Chaotic | Wizard's alignment list |
| `maxLevel` | 36 | Level-up button stops here |
| `classType` | `class` | The record type the wizard offers as classes |
| `saveAs`, `tables`, `normalMan`, `monsterThac0` | classic codes and table names | How monsters attack and save |
| `calendar` | `gregorian` | The campaign calendar (`shared/calendars.mjs` ids) |

The full field list, with BECMI's values, is `docs/pack-games.md` section 2
and `docs/games/becmi.game.json`.

### 3.4 Records the old-school profile reads

- **Classes** (type `class`, or `classType`): `hitdie`, `primerequisite`,
  `requirements`, `xpbonus`, `race` (race as class), `maxlevel`,
  `spellcasting` (`arcane` or `divine`), and `levels` keyed by level:
  `xp`, `title`, `hitdice`, `thac0` or `attackbonus`, `saves` (by the
  game's save keys), `spells`, `turning`, `skills`. A level that gives no
  value uses the nearest level below that does.
- **Items** (`item`): `type` (`Weapon`, `Armor`, `Gear`...), `cost` in the
  game's coins (`"10 gp"`), `encumbrance`, `damage`, `range`, `ac`,
  `acbonus` (shield), `bonus`. The wizard's shop leaves out `Treasure`,
  `Magic Item` and `Service`.
- **Monsters** (`npc`): `ac`, `hd` as printed, `thac0` (optional), `attacks`,
  `damage`, `saveas` or `saves`, `morale`, `xp`, `hp`, `undead`.
- **Tables** (`tables`): the Monster Attack Table and the Normal Man, by the
  names in `tables`.
- **Sample characters** (`pregencharsheet`): the wizard's first step.

Example class (invented numbers):

```json
{ "id": "lantern-blade-rules:class.warden", "type": "class", "name": "Warden", "visibility": "all", "source": "Lantern & Blade Rules",
  "data": { "name": "Warden", "fgPath": "class.warden@Lantern & Blade Rules", "hitdie": "d8", "primerequisite": "Might",
    "levels": { "1": { "xp": 0, "title": "Watcher", "hitdice": "1d8", "attackbonus": 1, "saves": { "body": 14, "mind": 16 } },
                "2": { "xp": 2000, "title": "Guard", "hitdice": "2d8", "attackbonus": 1, "saves": { "body": 13, "mind": 15 } } } } }
```

### 3.5 The investigator profile

`"profile": "investigator"` builds a different manifest
(`investigator-manifest.mjs`). Its rules are fixed in
`shared/packgame/investigator.mjs`; a book cannot change them.

- **Abilities**: the eight keys `str`, `con`, `siz`, `dex`, `app`, `int`,
  `pow`, `edu` (fixed in code: give exactly these keys, any labels). `siz`,
  `int`, `edu` roll `2d6+6*5`; the rest `3d6*5`.
- **Tests**: `1d100` at or under; regular, hard (half), extreme (a fifth);
  1 is critical; 100 (or 96+ under a score of 50) is a fumble. Bonus or
  penalty dice from -2 to +2 (the strip's box). The strip's Difficulty choice
  sends the target.
- **Derived**: hit points, magic points, move, build, damage bonus, Dodge,
  Sanity (capped by the mythos skill), Luck.
- **Money**: party currency `USD`; cash, assets and spending level from the
  Credit Rating skill and the era.
- **Eras**: only `1920s` and `modern`.
- **Records it reads**: occupations (type `classType`, listed as
  "Occupations") with `formulas` (a list of `{ "edu": 4 }`-style options,
  multipliers 1 to 4), `occupationSkills`, `creditRange`; `skill` records with
  `base` (a number, `"half:dex"` or `"edu"`), `key`, `era`,
  `specializationsOnly`; `pregencharsheet` samples. Weapons are inventory
  items with `skill`, `damage` (`"1d6+DB"`, `"half DB"`), `range`,
  `malfunction`, `impales`; a ready one (`carried` 2) becomes an attack.
  NPCs: `armor`, `hp`, `abilities.dex.score`, `attacks` with `chance`.
- **Wizard**: sample, identity (name, age, era), characteristics rolled,
  age deductions typed as `STR=5, CON=0`, occupation and its formula. There is
  no shop and no skill-point step: skill points are typed on the sheet's
  Skills tab (`skills.<key>.points`).
- **Tracker**: initiative by DEX; percentile attacks; dying and unconscious
  creatures cannot act; no morale, no turning.

## 4. Route B: a built-in ruleset in code

### 4.1 The files a game has

Model a new game on the nearest one: **Cairn** (simple, its wizard on the
core wizard), **Basic Fantasy** (old-school d20 on core parts), **AD&D 2E**
(full). `<id>` is a plain lower-case word (`check-manifests.mjs` requires it).

| File | Holds |
|---|---|
| `shared/<id>/manifest.mjs` | Data only: `id`, `names`, `blurb`, `engine`, `host`, `sheet`, `wizard`, `tracker`, `party`, `features`, `edit`, `dice`, `records`, `naturalTests`... (`shared/rulesets/types.d.ts` documents every field) |
| `shared/<id>/rules.mjs` | The engine: `derive` (every number from scores, class and gear), building from the wizard's spec, `testOf` (each roll's die and target), level up |
| `shared/<id>/actions.mjs` | `ActionsSpec`: how spells are read, save DCs, damage types, round length, conditions, lights |
| `shared/<id>/bookkeeping.mjs` | `BookkeepingSpec`: ammunition, consumables, rations, light, exhaustion, encumbrance, rests |
| `electron/<id>.cjs` | The host: build, check, level up, edit; exports `EDIT_PATHS = editPaths(MANIFEST.edit)` (`shared/rulesets/edit.mjs`) and `hooks` (section 4.2, item 2) |
| `src/rulesets/<id>.tsx` | Only what core parts cannot draw, registered in `src/rulesets/parts.tsx` |
| `games/<game>/` | The game's shipped books, built into packs (`npm run build-games`, `npm run build-packs`; see `games/README.md`). Open-licensed games only |
| `scripts/check-<id>.mjs` | The Node check (section 7) |

### 4.2 Where a new game must be registered

There is no plugin loader. Part of the host asks the game's `hooks` (item 2); the
rest still branches by name and by `data.ruleset`.
Grep a model game end to end (`grep -rn "isBf\|dbf()\|\"Basic Fantasy\"" electron shared src scripts`)
and add the new game at each place:

1. `shared/rulesets/registry.mjs`: import the manifest, its actions and
   bookkeeping; add it to `MANIFESTS`, `ACTIONS`, `BOOKS`; add its name(s) to
   `CAMPAIGN_RULESETS` (the campaign screen's order).
2. `electron/<id>.cjs` exports `hooks`, and `electron/rulesetHooks.cjs` lists
   the module in `MODULES` (`docs/core-ui-design.md` 4.7.1 has the shape;
   copy `electron/cairn.cjs`'s). `isRecord` and `isCampaign` find the game;
   `check`, `levelUp` (a function, or a string when the game has no levels),
   `edit`, `drop` and `importCharacter` are what `electron/siege.cjs` asks
   (it has no game branches); `combat` is what `combat.cjs` asks (item 5). A
   hook left out gets the core's (C&C's) behaviour.
3. `electron/tableServer.cjs`: the `build-character` message handler
   dispatches on `isXRuleset(ruleset)`.
4. `electron/agent/tools.cjs`: `kraken_build_character` and the level-up
   tool dispatch the same way.
5. Register the combat factory on the game's host hooks as described in
   [combat rulesets](../../docs/combat-rulesets.md). Reuse compatible mechanics
   or supply a module under electron/combat/. Keep the shared tracker independent
   of game names and tracker IDs. Run the custom-game regression and the
   relevant game and player tests.
6. `electron/party.cjs`: `awardXP` (games without experience throw a clear
   message; bonuses such as a prime requisite's are applied here) and the
   member summary.
7. `electron/books.cjs` `FG_RULESETS` (which modules are the game's),
   `electron/packs.cjs` `KRAKEN_RULESET` (a module's ruleset name to the
   game's), `scripts/kpack-check.mjs` `RULESETS`.
8. `shared/characters/art.mjs` (which portrait art fits the game),
   `shared/map/deathMarkers.mjs` (`creatureTypes`), `src/ui/themes.ts`
   `suggestedThemeForRuleset` (by manifest id).
9. `src/rulesets/index.tsx` `WIZARDS` / `PANELS` only for a whole component
   the manifest names by Ref; `src/rulesets/parts.tsx` `CUSTOM_PARTS`,
   `FORMATS`, `WIZARD_FUNCTIONS` for parts, formatters and the wizard's build.
10. `scripts/e2e/rulesets.mjs` `RULESETS`: the game's end-to-end plan.
11. `package.json`: `"<id>": "node scripts/check-<id>.mjs"`.
12. `docs/feature-parity.md`, `docs/included-games.md` (a shipped game), the
    CHANGELOG's Next section.

### 4.3 Steps

1. **List every control** the published game's character sheet and combat
   need: each value, each roll, each tab, initiative, attacks, damage, saves,
   dying, advancement, money, load. Keep the list in
   `docs/feature-parity.md`.
2. **Write `rules.mjs`** first, with its Node check: `derive`, `testOf`, the
   build from a spec, level up. Pure functions; no UI.
3. **Write the manifest** on core parts (section 4.4). Start from the model
   game's manifest and change only what the game changes.
4. **Write the host module** `electron/<id>.cjs` (copy
   `electron/bfrpg.cjs`'s shape: `rulesX`, `buildX`, `checkX`, `levelUpX`,
   `editX`, `isX`, `isXRuleset`, `RULESET_NAME`, `EDIT_PATHS`, `hooks`). Every die is
   the host's (`table.act`, `table.roll`), posted with `table.postRoll`
   carrying `result` and `against`.
5. **Register it** everywhere in 4.2.
6. **The wizard**: a `WizardSpec` in the manifest on the core wizard
   (`src/core/wizard/WizardRenderer.tsx`, parts in `Steps.tsx`), its
   `finish.build` a Ref in `WIZARD_FUNCTIONS.builds` that shapes the spec for
   `build-character`. A whole wizard component (`"<id>.wizard"` in `WIZARDS`)
   is the older way; use it only when the core parts truly cannot do a step,
   and say why.
7. **Bookkeeping, actions, calendar**: fill `bookkeeping.mjs` and
   `actions.mjs`; set `calendar`.
8. **Agent tools**: every new button's message needs its tool in
   `scripts/check-coverage.mjs`'s map; a game message (`host.message`) maps to
   `host.tool`.
9. **Books**: the game's open books under `games/<game>/`, or the GM's own
   packs (never committed).
10. **Tests and done**: section 7.

### 4.4 The manifest: fields that matter

A minimal shape (cut down from `shared/bfrpg/manifest.mjs`; a real manifest
fills every tab):

```js
// shared/lantern/manifest.mjs
const roll = (kind, more = {}) => ({ roll: kind, bonus: "mod", ...more });
export default {
  id: "lantern",
  names: ["Lantern & Blade"],
  blurb: "What the campaign screen says.",
  engine: "shared/lantern/rules.mjs",
  host: { module: "electron/lantern.cjs" },
  classes: { field: "className", level: "level" },
  records: { race: { label: "Races" }, npc: { label: "Monsters" } },
  manualDie: "1d20",
  manualKinds: ["check", "save", "attack"],
  initiativeDie: 6,
  initiativeOrder: "high",
  dice: { modifiers: { presets: ["plus2", "minus2", "max", "half"] } },
  naturalTests: ["ATTACK", "SAVE", "CHECK"],
  features: ["morale", "encumbrance"],
  party: { currency: ["GP", "SP"], xp: "xp", groupCheck: { stats: [], rolls: [{ kind: "save", label: "Save", options: [{ value: "body", label: "Body" }] }] } },
  tracker: { saves: { keys: ["body", "mind"], modLabel: "Mod", modAria: "Save modifier", button: "Roll save" } },
  calendar: "gregorian",
  sheet: {
    level: "arrange",
    className: "sheet-5e sheet-35 sheet-2e sheet-bf",
    art: "race",
    header: { identity: [{ path: "className", label: "Class and level", hook: "class", show: "{className} {level|1}" }] },
    top: [{ part: "strip", items: [{ kind: "modifier", key: "mod", label: "Mod", aria: "Roll modifier", title: "A modifier for the next roll", min: -20, max: 20 }] }],
    tabs: [
      { id: "main", parts: [
        { part: "statBlock", label: "Abilities", hook: "ability", plain: true,
          rows: [{ key: "might", label: "Might" }],
          columns: [{ label: "Score", path: "abilities.{key}.score", field: { kind: "number", label: "{key} score" } }],
          roll: { action: roll("check"), hook: "roll-check", label: "{abilities.{key}.bonus|signed}", aria: "{key} check" } },
      ] },
      { id: "inventory", page: "panel", parts: [{ part: "coins", path: "coins", aria: "{name}", upper: true }] },
    ],
  },
  wizard: { hook: "lantern", title: "New character", aria: "Character wizard", chat: "[CHARGEN] ",
    finish: { title: "Every step done first", build: "lantern.build" }, steps: [] },
  edit: { text: ["notes"], number: ["abilities.(might|grace).score", "coins.*.amount", "inventorylist.*.(count|carried)"], remove: ["inventorylist"] },
};
```

Field by field, what matters most:

- `id` is `data.ruleset` on every record of the game; `names` are campaign
  names (a variant adds a name with its own changes in `variants`).
- `engine` and `host.module` must exist (`check-manifests.mjs` checks them).
  The host does not load `host.module` from the manifest: the game's module is
  required by name in the files of 4.2. `host.message` and `host.tool` name a
  game message and its agent tool.
- `sheet.level: "arrange"` lays the core parts on the game's tabs.
  `sheet.className` keeps a game's own look (colours, paper) on the same
  frame. Parts (`types.d.ts` `Part`): `statBlock`, `derived`, `track`,
  `strip`, `list`, `skills`, `coins`, `load`, `supplies`, `notes`, `links`,
  `tags`, `heading`, `hint`, `button`, `row`, `advancement`, `custom`.
- `wizard`: a `WizardSpec` (steps of parts: `choose-record`, `text`,
  `record-tables`, `roll`, `roll-table`, `roll-stats`, `check`, `shop`,
  `hint`, `row`) or a Ref.
- `tracker`: `rowActions`, `headerActions`, `ownActions`, `saves`,
  `initiative`, `reaction`, `attacks`; `replace` only for a game with no
  initiative (Forged's Score panel).
- `party`: `currency` (the coins parcels and the party sheet use; `[]` for
  none), `xp` (`xp`, `growth`, `milestone`, `none`), `groupCheck`, `tabs`.
- `features`: optional slots (`registry.mjs` `FEATURES`). A feature not
  listed renders nothing. Core code asks `has(manifest, "morale")`, never
  which game it is.
- `edit`: the sheet's whitelist, as globs: `*` a list row id (`id-00001`),
  `#` a digit, `%` a word, `&` a key with digits and dashes, `(a|b)` either.
  Every field a player can type into must match it, and the host's
  `EDIT_PATHS` must equal it: `check-manifests.mjs` fails otherwise.
- `classes`, `spells.casters`, `encounter` (XP and CR fields), `labels`,
  `settings` (house rules), `windows`, `strips`, `rollKinds` (sheet roll
  kinds beyond check, save, skill and morale), `levelUpChoices`.

### 4.5 Rolls, bookkeeping and actions

- **Every sheet roll enters the host through one door**: the `siege-check`
  message to `electron/siege.cjs` `siegeCheck` (named after the Castles &
  Crusades SIEGE engine, its first game), which hands a record of another game
  to that game's `checkX` by `isX(record)`. A sheet `roll` action's kind
  (`check`, `save`, `skill`, `morale`, or one of `rollKinds`) and key arrive
  there. Tracker rolls go through `electron/combat.cjs` (`ct` messages).
- **Encumbrance, rests, rations, light, ammunition**:
  `shared/<id>/bookkeeping.mjs` (`BookkeepingSpec` in `types.d.ts`), read by
  `shared/bookkeeping` and the Supplies part. A game without one of them sets
  it to `false`. Encumbrance by weight (`mode: "weight"`, `unit`, `max`,
  `levels`) or worked out by the engine (`mode: "derived"`, Basic Fantasy's):

  ```js
  encumbrance: { mode: "derived", unit: "lb.", used: "load", speed: "movement", levelPath: "encumbrance", offFlag: true,
    levels: [{ id: "light", label: "Lightly loaded", upTo: "loads.light" }, { id: "heavy", label: "Heavily loaded", upTo: "loads.heavy", tone: "warn" }, { id: "over", label: "Overloaded", tone: "bad" }],
    max: "loads.heavy" },
  ```

  List `encumbrance` in `features` too.
- **Targeting, spells, effects**: `shared/<id>/actions.mjs` (`ActionsSpec`):
  `spells` (how its spells are read: `fg5e`, `fg2e`, `text`, `powers`,
  `none`), `saves.dc`, `damageTypes`, `roundSeconds`, `friendlyFire`, and the
  core conditions, buffs and lights it lists.
- **Currency and experience**: `party.currency` is the coin list parcels,
  the party sheet and the sheet's coins use; the wizard's shop prices in the
  game's coin. `party.xp` picks the advancement; `electron/party.cjs`
  `awardXP` splits an award into each member's `data.exp` unless the game
  has its own branch there. A class's experience bonus is added for Basic
  Fantasy (`data.xpbonus`) and for every pack game (route A: `xpBonusOf` on
  the active books' class at award time, a penalty too; the sheet is worked
  out again).

## 5. What the core formats, and what a ruleset may change

The core always gives, and a ruleset must not replace:

- The sheet frame: header with the large portrait and token, identity boxes,
  the tab rail on the right, panels, number boxes with the die on rollable
  ones, the `data-*` hooks and aria-labels tests and agents use.
- The wizard frame: numbered steps, every die the host's in chat, Finish
  sending `build-character` (so `kraken_build_character` takes the same spec).
- The tracker frame: core columns (token, name, faction, initiative, health,
  effects, targets), rounds, next and previous.
- The party sheet: main, inventory, order, XP tabs; parcels; group rolls.
- Chat roll cards, the dice tray, manual dice, the modifier keys bar.
- Light and dark themes (section 8).

A ruleset may:

- choose its tabs and arrange core parts on them, with its own paths;
- add a custom part (`{ part: "custom", component: "<id>.<Name>" }`) for
  what parts cannot express, keeping the core's look;
- keep its colours and paper with `sheet.className`;
- add tracker buttons, header controls, party tabs, windows and strips
  through the manifest;
- name its own words (`labels`, advancement words such as Growth or
  Milestones), its coins, its dice and modifier keys, its calendar.

A ruleset must not:

- ship its own whole sheet design or a second frame;
- invent hooks: a part takes hooks from the manifest or the documented
  default;
- roll dice on the client: every roll is the host's;
- show "Species" as a label;
- add a feature by checking the game's name in core UI code.

## 6. Dice, roll keys and naturals

- **Roll keys**: `dice.modifiers.presets` lists the keys from
  `shared/rulesets/modifiers.mjs` `KEYS` the game shows (`adv`, `dis`, `boon`,
  `bane`, `plus1`, `plus2`, `minus2`, `plus5`, `minus5`, `opp`, `cover`,
  `scover`, `crit`, `max`, `half`) or its own objects. `false` shows none;
  `kinds` limits which rolls read them. Absent: `plus2`, `minus2`. Keys of
  one `group` exclude each other. List only what the game has.
- **Manual dice**: `manualDie` and `manualKinds` say which rolls a player may
  type in.
- **Naturals**: `naturalTests` lists the chat tags (`ATTACK`, `SAVE`,
  `CHECK`, `SKILL`, `DEATH SAVE`...) on which a natural 20 or 1 is cheered
  (`shared/rulesets/naturals.mjs` `naturalCheered`). Absent: every d20 thrown
  alone is cheered, initiative included. A route B game declares it; today
  only D&D 5E does. Route A: `game.json`'s `naturalTests` (default `ATTACK`,
  `SAVE`, `CHECK`, `GROUP SAVE`, `GROUP CHECK`; `INIT` and `TABLE` are
  dropped), passed to the manifest by `shared/packgame/manifest.mjs`.
- **Extra dice**: `dice.extraTray` (Fate's `dF`).

## 7. Tests and the definition of done

Node checks (safe to run any time):

1. `node scripts/check-<id>.mjs` (route B; package script `npm run <id>`):
   the host's rules on a test table: build from the wizard's spec, every roll
   kind, `derive`, level up, the edit whitelist (allowed and refused), the
   tracker's attack, damage, save, death, morale. Model:
   `scripts/check-bfrpg.mjs`.
2. Route A: extend `scripts/check-pack-game.mjs` (`npm run pack-game`) when
   you add a definition field or a profile rule; it builds a made-up game from
   records only. Run it after any change in `shared/packgame/`.
3. `npm run coverage`: every UI action has its agent tool, and
   `check-manifests.mjs` (Refs resolve, hooks unique, edit whitelist equals
   the host's, names on the campaign screen).
4. `npm run kpack:check -- <pack>` and `npm run pack-lists -- <pack>` for
   every pack of the game.

UI checks (heavy: they launch the app; run one at a time, only when the
machine is free, and warn the user first):

5. A `scripts/verify-<id>-ui.mjs` (model `scripts/verify-bfrpg-ui.mjs`).
6. **The end-to-end run**, `node scripts/e2e-ruleset.mjs "<campaign name>"`.
   Add a plan to `scripts/e2e/rulesets.mjs` `RULESETS`:
   - `books`: the books made active; `map(ctx)`: a map on the table;
   - `wizard(ctx)`: the player's clicks through the wizard, gear bought;
   - `bought`: the check that the gear arrived (`checkBought`);
   - `enemy(ctx)`: a creature on the tracker (`trackerNpc`, `libraryNpc`);
   - `parcel(ctx)`: a parcel in the game's coin (`handParcel`,
     `libraryParcel`); `xp`: the award, or `null` for a game without XP;
   - optional: `ruleset` (when the plan's name is not the campaign name),
     `shipped`, `received`, `fight`, `playerAttack`, `tracker`, `extra`,
     `noGear`, `share`, `parcelReached`.
   The run's steps: 1 launch, 2 campaign and books, 3 full screen, 4 a map,
   5-6 a player in Chrome, 7 the wizard, 8 every sheet field filled, 11 a
   portrait, 12 custom dice, 13 the map shared, 14 the token, 14b tracker and
   party sheet, 15 an enemy, 16 the fight, 17 a parcel, 18 the parcel and
   experience to the character, 19 saved and kept (plus `extra`).

**Done means all of these:**

- [ ] Every control on the published sheet and tracker is in the manifest,
      listed in `docs/feature-parity.md`.
- [ ] Wizard: every step of the book's character creation, money rolled,
      gear bought in the game's coins.
- [ ] Every sheet field typed into and kept (`edit` matches).
- [ ] Every roll from the sheet, the tracker and the party sheet works, with
      the game's keys only and naturals cheered only on tests.
- [ ] Parcels in the game's coin; experience (or its advancement) awarded.
- [ ] Portraits and tokens fit the game (`shared/characters/art.mjs`).
- [ ] Node checks and `npm run coverage` pass.
- [ ] `scripts/e2e-ruleset.mjs` passes for the game with 0 problems.
- [ ] Light and dark themes checked (section 8), GM and player.
- [ ] `docs/feature-parity.md` and the CHANGELOG's Next section updated.

## 8. Light and dark themes in every game

Every new look, and every new game, must read well in light and dark themes,
and must not break any other game. Shoot them (on test profiles, never the
GM's own campaign):

1. `node scripts/shot-sheets.mjs make <root> "<game>"` once, then
   `shoot`, `wizard`, `tracker` and `flow` `<root> <out> "<game>" --themes
   light,dark`: the GM at full screen and the player in Chrome at
   2560x1440, in `parchment` and `modern-light` (light) and `""` Maelstrom
   and `dungeon` (dark); each shot's name ends in `-theme-<id>`. `--dry`
   prints what would be shot and opens nothing. Any theme id, `maelstrom`
   or `all` works too (`scripts/lib/shot-args.mjs`).
2. By hand (`kraken_table_options` `theme`), what the script does not
   shoot: the party sheet and a roll card in chat, in the same themes.
3. Look for: text that does not contrast with its background, inputs that
   vanish, a missing or empty tab, icons that disappear, overflow.
4. When a change touches shared CSS or a core part, repeat for every game on
   the campaign screen, not only the one you worked on.
5. Fix the cause in the shared CSS or the part, not with a per-game patch.

## 9. Known gaps (as of 1.0.1; check the code before relying on them)

- The one pack game with an end-to-end plan (`scripts/e2e/rulesets.mjs`,
  D&D BECMI) needs the GM's own Set 1 pack; no pack game ships with
  Maelstrom, so no plan of one is `shipped`.
- `src/ui/themes.ts` `suggestedThemeForRuleset` names ids (`cc`, `becmi`,
  `coc`) that are not real manifest ids (`cnc`, `packbecmi`).
- Combat now delegates to the game's combat factory. The party, agent tools
  and character-building paths still have some game-specific branching.

When you find a rule the core lacks for content you are adapting, build it in
the core (or the engine) rather than only reporting it.
