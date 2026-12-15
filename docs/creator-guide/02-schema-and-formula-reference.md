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

### Tray slots, checks and physical dice

Use `dice.tray` for an ordered list of slots. Keep repeated entries. Valid IDs are `d3`, `d4`, `d6`, `d8`, `d10`, `d12`, `d20`, `d66`, `d100` and `dF`. For exactly two six-sided dice, use `"dice": {"tray": ["d6", "d6"]}`. A check that sums both uses `"die": "2d6"` in its roll rule. `d66` reads tens and units.

With no valid explicit slots, MVTT shows d4, d6, d8, d10, d12, d20 and d100. `dice.extraTray` adds distinct types to that fallback. The GM can override the selection per campaign. Choose **Match** and the game name to test the pack's own tray. Dice art lives in a separate dice pack.

For a physical percentile skill check set `"manualDie": "1d100"` and `"manualKinds": ["skill"]` at the top level. Match the die to the supported check. The GM controls player permission, and each participant opts in with **Type in my own dice**. Hand entry of character scores is independent of these settings.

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
| `mode` | `"roll-over" \| "roll-under" \| "pool-count" \| "pool-highest" \| "highest-term" \| "sum"` | Resolution mechanic (`highest-term` evaluates each dice term separately — e.g. exploding Trait `1{row.die}!` + Wild Die `1d6!` — and keeps the highest term plus modifier). |
| `modifier` | `expr` | Modifier added to roll total (variables: `row`, `key`, `mod`, `option(key, fallback)`, character data). |
| `target` | `expr` | Target number / DC (overridden if caller passes explicit `dc`). |
| `successAt` / `doubleAt` / `botchAt` | `number` | For `pool-count`: face threshold for 1 success (default `5`), optional face threshold for 2 successes (e.g. `10`), and optional botch face (e.g. `1`). |
| `botchCancels` / `poolMod` | `boolean` | For `pool-count`: `botchCancels` subtracts botch dice from successes; `poolMod` adds/subtracts `modifier` directly to the number of dice rolled. |
| `termLabels` | `string[]` | For `highest-term`: labels rendered on RollCard breakdown chips (default `["Trait", "Wild"]`). |
| `naturalSuccess` / `naturalFail` | `number` | Natural die total that forces critical success / failure. |
| `showMargin` / `marginLabel` | `boolean` / `string` | Appends `[Effect +3]` / `[Margin -1]` to chat roll cards. |
| `outcomes` | `{ when, label, success, tone? }[]` | Ordered custom outcome tiers (`tone`: `"crit" \| "success" \| "partial" \| "fail" \| "fumble"`). Variables: `total`, `rawDiceSum`, `natural`, `highest`, `lowest`, `sixes`, `ones`, `successes`, `rawSuccesses`, `botches`, `botch`, `termTotals`, `term1`, `term2`, `termHighest`, `termIndex`, `allTermOnes`, `target`, `margin`, `diceCount`. |
| `tag` / `label` | `string` | Chat tag (`[TASK]`) and label template (`"{row.name}"`). |

### Check the target

For the [Tide Study example](05-pack-dice-and-characters.md), `sourcePath: "skills"` and the key `survey` resolve `row.rating` from `skills.survey.rating`. With `mode: "roll-under"` a roll of 48 fails at 45 and succeeds at 50. Omit `dc` to use that target. Supplying `dc: 0` explicitly replaces it with zero.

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
| `button` | Standalone action or roll button (supports `{ packAction: "<id>" }`) | `hook`, `label`, `title`, `action`, `when`, `disabled` |
| `rating` | Interactive clickable dot pips (`0..max`) for dot-rating systems | `label`, `path`, `max`, `min`, `hook`, `note` |
| `clock` | Interactive SVG segmented progress clock (`4/6/8/10/12` wedges; click `+1`, right-click `-1`) | `label`, `path`, `segments`, `color`, `hook`, `note` |
| `tags` / `links` | Tag pills and record links | `from`, `path`, `label` |
| `load` / `supplies` | Encumbrance bar & rest/rations/ammo bookkeeping controls (including `bookkeeping.rests`) | driven by `bookkeeping` |
| `row` | Side-by-side horizontal grouping of parts | `parts: [...]` |

Interactive field kinds (`FieldSpec.kind`) also include `stepper` (`min`, `max`, `step`) and `step-die` (`steps: ["d4", "d6", "d8", "d10", "d12"]`).

### Scoped Sheet Theming (`theme`), Custom Sidebar Lists (`records`) & Windows (`windows`)

- **`theme`**: `{ accent?, surface?, ink?, muted?, border?, headerBg?, font?, className? }` applies scoped CSS variables directly to the ruleset's character sheet frame without altering other games or the desktop chrome.
- **`records`**: `{ "<type>": { label, group?: "Character" | "Campaign" | "World", icon?, starter? } }` automatically loads custom record types from activated `.kpack` books and adds their list buttons to the sidebar.
- **`windows`**: `[{ id, label, title?, icon?, description?, gm?, actions: [{ id?, label, packAction?, roll?, description?, gmOnly? }] }]` adds declarative ruleset tool windows to the sidebar.

### Automatic Edit Whitelist

Maelstrom automatically walks `sheet.header`, `sheet.top`, and every tab in `sheet.tabs` to build the host's security edit whitelist (`edit: { text, number, string, list, remove }`). Players can immediately edit every editable control on your sheet while unauthorized paths remain safely rejected. You only need an explicit `edit` block if you want to allow extra programmatic paths not shown on the sheet.

---

## 2.6 Combat Tracker (`combat`), Drag-and-Drop (`drop`), Wizard (`wizard`) & Advancement

### `combat` Reference

- **`combat.initiative`**: `{ mode?: "standard" | "fixed" | "cards" | "popcorn" | "none", die, bonus, fixed?, order: "high" | "low", bySide?: boolean, eachRound?: boolean, reshuffleOnJoker?: boolean, noneMessage?: string }` (`cards` deals from a 54-card Action Deck with suit tie-breaking and automatic Joker reshuffle).
- **`combat.health`**:
  - Classic HP/Wounds mode (`damageMode: "wounds"`): `{ max: "hp.total", woundsPath: "hp.wounds", current?: "hull.current", armor: "ac.total", deadAt: 0, dyingAt: 0, statuses?: [{ when, label, color?, percent?, skips? }] }`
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
- **`combat.attack`**: `{ die, advantageDie, disadvantageDie, mode, modifier, target, descending, showMargin, marginLabel, addMarginToDamage, naturalHit, naturalMiss, successAt?, doubleAt?, botchAt?, botchCancels?, poolMod?, outcomes?, attacksPath }`
- **`combat.damage`** accepts `{ minDamage, armorSubtracts, bonus, critMultiplier?, targetScale?, resolve? }`.
- **`combat.npc`**: `{ hp, ac, armor, init, morale, xp, attacksPath }` — expressions evaluated against each NPC record when added to the tracker!
- **`tracker.columns` & `party.columns`**: `[{ label, expr, color? }]` display ruleset-specific stats on Combat Tracker rows and Party Sheet member rows. `party.attack: false` hides the d20 Party Attack control; `party.xpLabel` / `party.xpHelp` customize the advancement tab.
- **`actions.customConditions` & `actions.sheetActions`**:
  - `customConditions`: `[{ id, label, icon?, fx?, tone?, text?, words?, skips?, blocksAct? }]` adds first-class conditions recognized by Effects permissions, inline chips, and tracker turn/action gates.
  - `sheetActions`: `[{ id, label, when?, whenError?, gmOnly?, set?: [{ path, expr, when? }], roll?: { kind?, formula?, label? }, effect?: { label, duration? }, say? }]` executes declarative actions via sheet buttons (`{ packAction: "<id>" }`), PackWindow buttons, or `kraken_pack_action`.
- **`bookkeeping.rests`**: `[{ id, label, gmOnly?, hours?, clearWounds?, healExpr?, set?: [{ path, expr }], reset?: string[], rations?, message? }]` adds custom recovery actions to Supplies and Rest the Party.

### Damage scales and exceptions on a single hit

Use `resolve` when the number on a damage die and the wounds a target takes use different units. This example defines ten dots per ring. Store `band` on the defender and `unit` on each attack row. Set `bridge` to true only on an action that counts in the defender's own units.

```json
{
  "combat": {
    "damage": {
      "targetScale": "band || 'dot'",
      "resolve": "weapon.bridge || weapon.unit == targetScale ? amount : weapon.unit == 'ring' ? amount * 10 : floor(amount / 10)"
    }
  }
}
```

A roll of 3 rings deals 30 dots. A roll of 19 dots deals 1 ring. Two rolls of 6 dots each deal zero rings. Each hit is independent. A Bridge action dealing 3 dots instead deals 3 rings against a ring target. The next ordinary hit uses the usual conversion.

1. The host evaluates `bonus` before rolling. The roll includes applicable bonuses, attack margin when enabled and effects. With `armorSubtracts`, subtract armor reduced by the action's `ap`, down to zero. Otherwise apply `minDamage` (default 1).
2. If supplied, `targetScale` reads the defender's derived character fields or NPC fields, also available as `data`. It must return a finite number or a nonempty name. Give unlinked tracker entries a default if the game supports them. The example defaults to dots. This field requires `resolve`.
3. The host evaluates `resolve` for that defender with `amount` from step 1, the attack row as `weapon`, the attack `margin` (zero without a hit record), and `targetScale` if supplied. Both formulas can use the game's lookup tables. Return a nonnegative safe integer, using an explicit rounding function where needed. Zero remains zero. An invalid result raises an error for that target.
4. The card uses this result as the target's base. Normal damage type modifiers and health rules still apply. The die in chat keeps its original total. Read each target's result separately when targets use different units.

An untargeted roll waits for a target before conversion. Adding a different target to a live card uses the original roll and the new defender. Repeated button presses on an existing row use its stored base. Manual damage and healing already use local units. Omit both formulas for ordinary damage. Hosts predating these fields can ignore them, so verify a known cross-scale roll on the intended host before play.

### `drop` Rules

Array of `{ type, action, into, keyField?, readyIf?, fields?, valueExpr?, summary? }`:
- `action: "append-map"` adds a keyed object row into a map (e.g. `inventorylist` or `skills`).
- `action: "append-list"` appends a unique name/value to an array (e.g. `spellbook` or `powers`).
- `action: "set-field"` sets a single field (e.g. `className` or `career`).

### `wizard` & `build`

Keep `blank: true` in a v2 custom game. With no wizard, **New character** opens a sheet. Adding a `wizard` object with `steps` gives both GMs and players **Character Wizard** and **Blank sheet**. Both use the same `sheet`. Put common initial values in `defaults` and calculations in `derive`. Starting rolls and choices that belong to the wizard stay out of manual creation.

1. Give each step an `id`, `title` and `parts`. For a name the user can type, use a `text` part with `into: "name"` and a `free` input. See the [working example](05-pack-dice-and-characters.md).
2. A `roll-stats` part with `into: "abilities"` writes each stat to `abilities.<key>.score` by default. Match the sheet keys. A stat's `formula` overrides the part formula.
3. Optional `bonusRoll` on the part takes `min`, optional `max`, `formula` and optional `label`. Compare each **initial total** with the inclusive limits. A qualifying score adds one roll. It cannot chain. Labels can include `{label}` and `{formula}`. The `typed` variant with `min` and `max` takes final scores directly and skips the extra roll.
4. Omit `wizard.finish.build` to use `packgame.customBuild`. The builder reads the submitted spec. Use `build.statsPath` and `build.statValueField` for other storage layouts, `build.copyFields` for selected fields and `build.rolls` for starting rolls. Recheck calculated fields after editing the sheet.
5. Multi-pick book records (`kind: "choose-records"`, `{ fromType, into, label?, min?, max?, optional? }`) and point-buy stat allocation (`kind: "allocate-points"`, `{ into, budget, start?, min?, max?, allowUnspent?, stats: [{ key, label, min?, max?, start? }] }`) are built into the core wizard renderer.

A pack describes supported steps as data. It needs no executable extension. For additional part definitions see `WizardPart` in `shared/rulesets/types.d.ts`.

### `advancement`

- Set `"mode": "none"` (with `"noLevelsMessage"`) for skill-based/level-less games (also automatically hides `Level X` on Character Selection).
- For level-based games: `{ mode: "xp" | "milestone", levelPath: "level", maxLevel: 20, nextXp?: expr, hpDie: "{classHitDie}", onLevelUp: [{ set: "hp.total", expr: "hp.total + gain + abilities.con.bonus" }], message: "Now level {level}!" }`.
