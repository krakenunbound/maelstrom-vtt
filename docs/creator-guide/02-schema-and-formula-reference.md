# Chapter 2: Schema, Formulas, Sheet Parts, Rolls & Combat Reference

This chapter is the complete technical reference for `game.json` / `ruleset.json` (`"format": "maelstrom-game"`, `"version": 2`, `"profile": "custom"`).

---

## 2.1 Top-Level `game.json` Fields

| Field | Type | Default | Purpose |
|---|---|---|---|
| `format` | `"maelstrom-game"` | `"maelstrom-game"` | Identifies a Maelstrom ruleset definition. |
| `version` | `number` | `2` | `2` enables the Universal Declarative Ruleset Engine (`1` is legacy old-school/investigator). |
| `profile` | `"custom" \| "old-school" \| "investigator"` | `"custom"` (v2) | Engine profile. Use `"custom"` for full declarative control. |
| `id` | `string` | slug of `name` | Lowercase letters/digits. Characters store `data.ruleset = "pack<id>"`. **Never change after characters exist.** |
| `name` | `string` *(required)* | — | Display name on the Campaign Screen and `ruleset` value in companion `.kpack` files. |
| `blurb` | `string` | auto | One-sentence description shown on the Campaign Screen. |
| `gm` | `string` | `"GM"` | Title for the game master (`"DM"`, `"Referee"`, `"Keeper"`, `"MC"`). |
| `acceptFrom` | `string[]` | `[]` | Other ruleset names whose modules/adventures can be opened inside campaigns of this ruleset. |
| `blank` | `boolean` | `true` | Allow creating blank characters (using `defaults`) without running the wizard. |
| `calendar` | `string` | `"gregorian"` | Campaign calendar ID (`gregorian`, `harptos`, `greyhawk`, `imperial`, etc.). |
| `combatLabel` | `string` | `""` | Custom name for the Combat Tracker (e.g. `"Score"`). |
| `dice` | `object` | standard d4–d100 | `{ tray, extraTray, resultWords, modifiers: { presets, kinds } }`. |
| `manualDie` / `manualKinds` | `string` / `string[]` | — | Die prompted when players enable "Type in my own dice" (e.g. `"2d6"`). |
| `naturalTests` | `string[]` | — | Chat tags whose natural extremes trigger fanfare/flare (e.g. `["ATTACK", "SAVE", "CHECK"]`). |
| `coins` | `{ key, name, value }[]` | `[]` | Currency units and relative values (for sheet coins, party sheet, parcels, shop). |
| `party` | `{ currency, xp, groupCheck }` | `{ currency: coins, xp: "xp", groupCheck: false }` | Party Sheet config. `xp`: `"xp"`, `"growth"`, `"milestone"`, or `"none"`. |
| `records` | `Record<type, { label, filters, fields }>` | `{}` | Customize sidebar labels, filters, and editable fields per record type (never use `"Species"` — UI standard is `"Races"`). |
| `labels` | `Record<string, string>` | `{}` | UI wording overrides. |
| `features` | `FeatureId[]` | `[]` | Optional core feature toggles (`morale`, `encumbrance`, `clocks`, `starships`, `spellbooks`, etc.). |
| `settings` | `SettingSpec[]` | `[]` | Custom GM house-rule toggles/selects shown in **Settings → House Rules**. |
| `lookupTables` | `Record<string, RangeTable \| Map>` | `{}` | Named tables queried by `range(val, 'name')` and `lookup('name', key)` in formulas. |
| `defaults` | `object` | `{}` | Initial data skeleton merged into new characters before `derive` runs. |
| `derive` | `DeriveStep[]` | `[]` | Ordered declarative formula steps run on build, edit, drop, and before rolls. |
| `rolls` | `Record<kind, RollRule>` | `{}` | Roll mechanics keyed by kind (`check`, `save`, `skill`, `morale`, or any custom kind). |
| `sheet` | `SheetSpec` | auto fallback | Declarative character sheet layout using Maelstrom's 18 core parts. |
| `edit` | `EditSpec` | **auto-derived from `sheet`** | Optional extra edit path globs merged on top of the auto-extracted sheet whitelist. |
| `wizard` | `WizardSpec` | — | Declarative step-by-step character creation wizard. |
| `build` | `BuildSpec` | `{}` | Maps wizard/agent `spec` fields into a new character before `derive`. |
| `combat` | `CombatSpec` | d20 defaults | Initiative, health/damage cascade, attacks, damage, saves, morale, and NPC stat mapping. |
| `tracker` | `TrackerSpec` | auto from `combat` | Custom Combat Tracker buttons and save panel. |
| `drop` | `DropRule[]` | item/skill/spell defaults | What happens when a player or GM drags records onto a character sheet. |
| `advancement` | `AdvancementSpec` | `{}` | Level-up rules (`mode`, `hpDie`, `onLevelUp`) or `"none"`. |
| `actions` / `bookkeeping` | `ActionsSpec` / `BookkeepingSpec` | lightweight defaults | Rests, encumbrance, ammo, rations, light, conditions, and round length. |

---

## 2.2 Safe Formula & Expression Engine

All formulas run inside Maelstrom's deterministic AST evaluator (`shared/packgame/expr.mjs`). There is **no `eval`**, **no arbitrary JavaScript**, and prototype keys (`__proto__`, `constructor`, `prototype`) are blocked. Missing paths safely evaluate to `undefined` (or `0` in math).

### Operators (highest to lowest precedence)

1. Grouping & member access: `( ... )`, `a.b.c`, `a[expr]`, `fn(a, b)`
2. Unary: `-x`, `+x`, `!x`
3. Multiplicative: `*`, `/`, `%` *(division by 0 returns `0`)*
4. Additive: `+`, `-` *(`+` concatenates if either side is a string)*
5. Relational: `<`, `<=`, `>`, `>=`
6. Equality: `==`, `!=` *(strings compare case-insensitively)*
7. Logical: `&&`, `||`
8. Conditional ternary: `cond ? thenVal : elseVal`

### Built-in Functions

| Category | Function | Example | Result |
|---|---|---|---|
| **Math** | `floor(x)`, `ceil(x)`, `round(x)`, `abs(x)`, `int(x)` | `floor((abilities.str.score - 10) / 2)` | `+2` for score 15 |
| **Bounds** | `min(a, ...)`, `max(a, ...)`, `clamp(x, lo, hi)` | `clamp(row.current, 0, row.score)` | Keeps current in `[0, score]` |
| **Coercion** | `num(x, fallback)`, `str(x)` | `num(row.ap, 0)` | Numeric value or `0` |
| **Formatting** | `signed(x)`, `hex(x)` | `hex(10)` / `signed(2)` | `"A"` / `"+2"` |
| **Strings** | `upper(s)`, `lower(s)`, `trim(s)`, `concat(...)`, `join(arr, sep)` | `concat(abilities.str.hex, abilities.dex.hex)` | `"7A"` |
| **Testing** | `has(v)`, `len(v)`, `includes(hay, needle)`, `match(str, regex)` | `match(row.type, 'weapon')` | `true` / `false` |
| **Branching** | `if(cond, a, b)`, `coalesce(a, b, ...)` | `coalesce(_cls.hitdie, '1d8')` | First non-empty value |
| **Tables** | `range(val, 'tableName', fallback?)` | `range(row.score, 'dm')` | Looks up `[from, to, value]` table |
| **Maps** | `lookup('mapName', key, fallback?)` | `lookup('rankBonus', rank, 0)` | Case-insensitive map lookup |
| **Aggregation** | `sum(col, valExpr, condExpr?)` | `sum(inventorylist, 'weight * count', 'carried > 0')` | Total carried weight |
| **Counting** | `count(col, condExpr?)` | `count(inventorylist, 'carried == 2')` | Count of equipped items |
| **Extrema** | `maxOf(col, valExpr, condExpr?)`, `minOf(...)`, `firstOf(...)` | `maxOf(inventorylist, 'protection', 'carried == 2')` | Best worn armor protection |

---

## 2.3 Declarative `derive` Pipeline

`derive` is an array of steps executed in order on every build, edit, drop, and roll. Five step shapes are supported:

1. **Compute a single path (`set`)**:
   ```json
   { "set": "proficiency", "expr": "2 + floor((level - 1) / 4)", "when": "level >= 1" }
   ```
2. **Compute fields across a map or array (`forEach`)**:
   ```json
   {
     "forEach": "abilities",
     "as": "row",
     "keyAs": "key",
     "set": { "bonus": "floor((row.score - 10) / 2)" }
   }
   ```
3. **Build a derived collection (`buildList`)** — e.g. project ready weapons from `inventorylist` into `attacks`:
   ```json
   {
     "buildList": "attacks",
     "from": "inventorylist",
     "where": "row.carried == 2 && has(row.damage)",
     "map": {
       "name": "row.name",
       "bonus": "abilities.str.bonus + proficiency",
       "damage": "row.damage",
       "damageBonus": "abilities.str.bonus"
     }
   }
   ```
4. **Read a live record from active books (`lookupRecord`)**:
   ```json
   { "lookupRecord": { "type": "class", "namePath": "className", "into": "_cls" } }
   ```
   Transient `_cls` is available to all later `derive` steps and is automatically stripped before saving.
5. **Conditional cleanup (`delete`)**:
   ```json
   { "delete": "spellcasting", "when": "!has(_cls.spellcasting)" }
   ```

---

## 2.4 Dice Formulas & Declarative `rolls`

### Maelstrom Dice Engine Syntax

Every die roll runs on the host's seeded cryptographic PRNG (`electron/dice.cjs`) and syncs to 3D dice on all screens:

| Syntax | Meaning | Example |
|---|---|---|
| `NdS` | Roll `N` dice of `S` sides | `2d6`, `1d20`, `1d100`, `1d%` |
| `khN` / `klN` / `dhN` / `dlN` | Keep highest/lowest, drop highest/lowest | `2d20kh1` (Adv), `3d6kh2` (Boon), `4d6dl1` |
| `dF` | Fate/Fudge dice (`-1`, `0`, `+1`) | `4dF` |
| `d66` | Two d6 read as tens and units (`11`–`66`) | `1d66` |
| `!` / `x` / `xo` | Exploding dice (`xo`: explode once) | `3d6!`, `4d6xo` |
| `rN` / `rrN` | Reroll once / reroll recursively | `2d6r1`, `1d20rr1` |
| `cs>=N` / `cf<=N` | Count successes / subtract failures | `6d10cs>=7` |
| `ms>=N` | Margin of success | `2d6ms>=8` |
| `minN` / `maxN` | Clamp die faces | `4d6min2` |
| `...*N` | Multiply total (e.g. starting gold) | `3d6*10` |

### `rolls.<kind>` Rule Reference

Any key in `rolls` (`check`, `save`, `skill`, `morale`, or custom kinds like `action`, `move`, `fortune`, `psionic`) is automatically registered in `rollKinds` and callable from sheet buttons and `kraken_siege_check`.

| Field | Type | Description |
|---|---|---|
| `sourcePath` | `string` | Optional character map to look up `row` from (defaults to `skills`, `saves`, `abilities`, `<kind>`, or `<kind>s`). |
| `die` | `string` | Dice formula template with `{expr}` interpolation (e.g. `"2d6"`, `"{max(1, row.dots + mod)}d6"`). |
| `advantageDie` | `string` | Die formula used when `advantage`/`boon` modifier is active (e.g. `"2d20kh1"` or `"3d6kh2"`). |
| `disadvantageDie` | `string` | Die formula used when `disadvantage`/`bane` modifier is active (e.g. `"2d20kl1"` or `"3d6kl2"`). |
| `mode` | `"roll-over" \| "roll-under" \| "pool-count" \| "pool-highest" \| "sum"` | Resolution mechanic. |
| `modifier` | `expr` | Modifier added to roll total (variables: `row`, `key`, `mod`, character data). |
| `target` | `expr` | Target number / DC (overridden if caller passes explicit `dc`). |
| `successAt` | `number` | For `pool-count`: minimum die face that counts as a success (default `5`). |
| `naturalSuccess` / `naturalFail` | `number` | Natural die total that forces critical success / failure. |
| `showMargin` / `marginLabel` | `boolean` / `string` | Appends `[Effect +3]` / `[Margin -1]` to chat roll cards. |
| `outcomes` | `{ when, label, success }[]` | Ordered custom outcome tiers. Variables available: `total`, `rawDiceSum`, `natural`, `highest`, `lowest`, `sixes`, `ones`, `successes`, `target`, `margin`, `diceCount`. |
| `tag` / `label` | `string` | Chat tag (`[TASK]`) and label template (`"{row.name}"`). |

### Modifier Presets (`dice.modifiers.presets`)

Built-in preset keys available for any ruleset: `adv`, `dis`, `boon`, `bane`, `plus1`, `plus2`, `minus2`, `plus5`, `minus5`, `opp`, `cover`, `scover`, `crit`, `max`, `half`.

---

## 2.5 Declarative Character Sheet (`sheet`)

Every custom sheet uses Maelstrom's core frame (`"level": "arrange"`). Recommended `sheet.className` values for crisp light & dark theme styling: `"sheet-5e"` (classic tabletop boxes) or `"sheet-mgt2"` (clean sci-fi layout).

### Core Sheet Parts

| `part` | Purpose | Key Properties |
|---|---|---|
| `statBlock` | Ability scores, saves, or attributes table with inline roll buttons | `label`, `hook`, `rowClass` (`"five-ability"`), `rows: [{ key, label }]`, `columns`, `roll` |
| `derived` | Framed vital/derived boxes (HP, AC, Armor, Initiative, Speed) | `className` (`"five-vitals"`), `boxes: [{ label, path, className: "five-box", field?, extra? }]` |
| `skills` | Skill or action rows with rank/misc inputs and click-to-roll buttons | `path`, `hook`, `field`, `name`, `roll`, `rowTitle` |
| `list` | Dynamic collections (Inventory, Attacks, Powers, Features) | `path`, `hook`, `select`, `fields`, `name`, `details`, `rowActions`, `remove`, `empty` |
| `track` | Clickable dot/box resource tracks (Spell slots, Stress, Clocks, Ammo) | `style` (`"boxes"` / `"dots"`), `max`, `used`, `labels`, `aria` |
| `strip` | Horizontal bar above tabs (Modifier box, Level, XP, quick controls) | `items: [{ kind: "modifier" \| "field" \| "text", ... }]` |
| `coins` | Currency boxes synced with Party Sheet & parcels | `path` (`"coins"`), `upper` |
| `notes` | Text inputs, number boxes, selects, and textareas (`lines: true` for line lists) | `fields: [{ path, label, kind, bare?, lines?, edit? }]` |
| `heading` / `hint` | Section headings (with `targets: true` badge) and formatted hint lines | `text`, `hint`, `when` |
| `button` | Standalone action or roll button | `hook`, `label`, `title`, `action`, `when`, `disabled` |
| `tags` / `links` | Tag pills and record links | `path`, `label` |
| `load` / `supplies` | Encumbrance bar & rest/rations/ammo bookkeeping controls | driven by `bookkeeping` |
| `row` | Side-by-side horizontal grouping of parts | `parts: [...]` |

### Automatic Edit Whitelist

Maelstrom automatically walks `sheet.header`, `sheet.top`, and every tab in `sheet.tabs` to build the host's security edit whitelist (`edit: { text, number, string, list, remove }`). Players can immediately edit every editable control on your sheet while unauthorized paths remain safely rejected. You only need an explicit `edit` block if you want to allow extra programmatic paths not shown on the sheet.

---

## 2.6 Combat Tracker (`combat`), Drag-and-Drop (`drop`), Wizard (`wizard`) & Advancement

### `combat` Reference

- **`combat.initiative`**: `{ die, bonus, fixed?, order: "high" | "low", bySide: boolean }`
- **`combat.health`**:
  - Classic HP/Wounds mode (`damageMode: "wounds"`): `{ max: "hp.total", woundsPath: "hp.wounds", armor: "ac.total", deadAt: 0, dyingAt: 0 }`
  - Characteristic Pool Cascade mode (`damageMode: "pool-cascade"`, e.g. Cepheus / Traveller):
    ```json
    {
      "damageMode": "pool-cascade",
      "cascadePaths": ["abilities.end.current", "abilities.str.current", "abilities.dex.current"],
      "maxPaths": ["abilities.end.score", "abilities.str.score", "abilities.dex.score"],
      "armor": "armor.total",
      "deadAt": 0
    }
    ```
- **`combat.attack`**: `{ die, advantageDie, disadvantageDie, mode, modifier, target, descending, showMargin, marginLabel, addMarginToDamage, naturalHit, naturalMiss, attacksPath }`
- **`combat.damage`**: `{ minDamage, armorSubtracts, bonus }` *(if `armorSubtracts: true`, target armor minus weapon `ap` is deducted from every hit)*
- **`combat.npc`**: `{ hp, ac, armor, init, morale, xp, attacksPath }` — expressions evaluated against each NPC record when added to the tracker!

### `drop` Rules

Array of `{ type, action, into, keyField?, readyIf?, fields?, valueExpr?, summary? }`:
- `action: "append-map"` adds a keyed object row into a map (e.g. `inventorylist` or `skills`).
- `action: "append-list"` appends a unique name/value to an array (e.g. `spellbook` or `powers`).
- `action: "set-field"` sets a single field (e.g. `className` or `career`).

### `wizard` & `build`

Declare steps using Maelstrom's core `WizardPart` kinds (`choose-record`, `roll-stats`, `roll`, `roll-table`, `record-tables`, `text`, `check`, `shop`, `hint`, `row`). Leave `wizard.finish.build` omitted (or set `"packgame.customBuild"`) — Maelstrom automatically sends the completed wizard spec to `buildCustomCharacter`, applies `build` (`statsPath`, `statValueField`, `copyFields`, `rolls`), buys shop items, and runs `derive`!

### `advancement`

- Set `"mode": "none"` (with `"noLevelsMessage"`) for skill-based/level-less games.
- For level-based games: `{ mode: "xp" | "milestone", levelPath: "level", maxLevel: 20, hpDie: "{classHitDie}", onLevelUp: [{ set: "hp.total", expr: "hp.total + gain + abilities.con.bonus" }], message: "Now level {level}!" }`.
