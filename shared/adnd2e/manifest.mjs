// @ts-check
// AD&D 2E, from the GM's 2E books. Its sheet is the core's parts
// (docs/core-ui-design.md, migration step 6), arranged its own way, as FG's
// 2E sheet rearranges CoreRPG's: its own tab order (Main, Combat, Skills,
// Spells, Inventory, Notes), a level per class in the strip, THAC0, the
// abilities with their tables' notes, the five saves under them, weapon and
// nonweapon proficiencies, thief skills by points, spells a day per casting
// class. Its own are two formatters (src/rulesets/adnd2e.tsx). The host's
// edit whitelist (electron/adnd2e.cjs) is built from `edit` below.
import { MAX_LEVEL, SAVE_NAMES, SAVES, STATS } from "./rules.mjs";
import { SAVES as PARTY_SAVES, STATS as PARTY_STATS, THIEF_SKILLS as PARTY_SKILLS } from "./rules.mjs";
// The party sheet's group rolls: what the game checks, saves and its skills (D6).
const titleOf = (/** @type {string} */ word) => word[0].toUpperCase() + word.slice(1);

const titled = (/** @type {string} */ word) => word[0].toUpperCase() + word.slice(1);
// A roll with the strip's modifier ("mod": added to a save, taken off an ability check or a thief skill's d100).
/** @param {"save" | "check" | "skill" | "proficiency"} roll (proficiency: this game's own, its rollKinds) @param {Record<string, unknown>} [more] */
const roll = (roll, more = {}) => ({ roll, bonus: "mod", ...more });
/** @type {Record<string, string>} */
const SAVE_WORDS = SAVE_NAMES;
// What each ability's table gives at its score, as small boxes beside it (the Player's Handbook's tables).
/** @type {Record<string, import("../rulesets/types").DetailBox[]>} */
// An ability table's roll (its box: key "strength.bendbars"), the strip's modifier taken off.
/** @type {import("../rulesets/types").ActionCall} */
const TABLE_ROLL = { roll: "table", keyAs: "skill", bonus: "mod" };
/** @type {Record<string, import("../rulesets/types").DetailBox[]>} */
const ABILITY_BOXES = {
  strength: [
    { label: "Hit", path: "hitadj", format: "signed", title: "Hit probability adjustment" },
    { label: "Dmg", path: "dmgadj", format: "signed", title: "Damage adjustment" },
    { label: "Allow", path: "weightallow", title: "Weight allowance (lb.)" },
    { label: "Doors", path: "opendoors", format: "text", title: "Open doors (locked doors in brackets)", roll: { action: TABLE_ROLL, title: "Roll to open a stuck door: d20 at or under (a locked one, the number in brackets, too)" } },
    { label: "Bars", path: "bendbars", format: "percent", title: "Bend bars / lift gates", roll: { action: TABLE_ROLL, title: "Roll to bend bars or lift a gate: d100 at or under" } },
  ],
  dexterity: [
    { label: "Reaction", path: "reactionadj", format: "signed", title: "Reaction adjustment (surprise)" },
    { label: "Missile", path: "missileadj", format: "signed", title: "Missile attack adjustment" },
    { label: "Defense", path: "defenseadj", format: "signed", title: "Defensive adjustment (to Armor Class)" },
  ],
  constitution: [
    { label: "HP", path: "hitpointadj", format: "signed", title: "Hit point adjustment a level" },
    { label: "Warrior", path: "warriorhpadj", format: "signed", title: "Hit point adjustment a level for warriors" },
    { label: "Shock", path: "systemshock", format: "percent", title: "System shock", roll: { action: TABLE_ROLL, title: "Roll system shock: d100 at or under" } },
    { label: "Res.", path: "resurrectionsurvival", format: "percent", title: "Resurrection survival", roll: { action: TABLE_ROLL, title: "Roll resurrection survival: d100 at or under" } },
  ],
  intelligence: [
    { label: "Lang.", path: "languages", title: "Number of languages" },
    { label: "Spell lvl", path: "spelllevel", format: "dash", title: "Highest spell level (wizards)" },
    { label: "Learn", path: "learn", format: "percent", title: "Chance to learn a spell", roll: { action: TABLE_ROLL, title: "Roll to learn a spell: d100 at or under" } },
    { label: "Max", path: "maxspells", format: "all", title: "Most spells known a level" },
  ],
  wisdom: [
    { label: "Magic def.", path: "magicdefenseadj", format: "signed", title: "Magical defense adjustment" },
    { label: "Bonus", path: "spellbonus", format: "text", title: "Bonus spells (priests)" },
    { label: "Failure", path: "failure", format: "percent", title: "Chance of spell failure (priests)", roll: { action: TABLE_ROLL, title: "Roll for spell failure: the spell fails on a d100 at or under" } },
  ],
  charisma: [
    { label: "Hench.", path: "maxhench", title: "Most henchmen" },
    { label: "Loyalty", path: "loyalty", format: "signed", title: "Loyalty base" },
    { label: "Reaction", path: "reaction", format: "signed", title: "Reaction adjustment" },
  ],
};
const ORDINAL = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th"];

/** @type {import("../rulesets/types").RulesetManifest} */
export default {
  id: "adnd2e",
  manualDie: "1d20",
  // Its initiative, damage and the rest are other dice: the host's.
  manualKinds: ["check", "save", "attack"],
  // Where a character keeps its classes (FG's classes list), for the roster, Character Selection and spells.
  classes: { rows: "classes", name: "name", level: "level" },
  // Spells name their tradition in type (FG's 2E: Arcane for mages and bards, Divine for priests).
  spells: { casters: { field: "type", traditions: { Arcane: "\\b(mage|wizard|magic[- ]user|illusionist|bard|abjurer|conjurer|diviner|enchanter|invoker|necromancer|transmuter|wild mage|elementalist)\\b", Divine: "\\b(cleric|priest|druid|paladin|ranger|shaman|crusader|specialty priest)\\b" } } },
  names: ["AD&D 2E"],
  // The one who runs the game, as the game calls them (the UI's words for the GM).
  gm: "DM",
  blurb: "Second Edition with your 2E books: THAC0 and descending Armor Class, the five saving throws, d10 initiative lowest first, thief skills, multi-classing, your books' pregenerated characters.",
  engine: "shared/adnd2e/rules.mjs",
  host: { module: "electron/adnd2e.cjs" },
  // The modifier box's keys beside the chat (shared/rulesets/modifiers.mjs).
  dice: { modifiers: { presets: ["plus2", "minus2", "max", "half"] } },
  sheet: {
    level: "arrange",
    className: "sheet-5e sheet-35 sheet-2e",
    art: "race",
    header: {
      identity: [
        { path: "race", label: "Race" },
        { path: "classes", label: "Class", hook: "class", join: { item: "{name} {level|0}", sep: " / " } },
        { path: "alignment", label: "Alignment", kind: "text" },
      ],
    },
    top: [
      {
        part: "strip",
        items: [
          { kind: "levels", path: "classes", exp: "exp", next: "expnext", max: MAX_LEVEL, title: "{name}: {exp|0} of {expnext|nz:—} XP", buttonTitle: "Level up as a {name|lower}: the host rolls the hit die", hook: "adnd2e.classKey" },
          { kind: "xp", path: "exp", next: "expnext", label: "Experience" },
          { kind: "value", label: "THAC0", path: "thaco", hook: "thaco", title: "To Hit Armor Class 0: an attack hits when d20 + modifiers reaches THAC0 - the target's AC. Click: a plain attack roll at each target (no weapon)", action: { ct: "attack", args: { weapon: "basic" } } },
          { kind: "modifier", key: "mod", label: "Mod", aria: "Roll modifier", title: "A modifier for the next roll: added to a save, taken off an ability check or a thief skill's d100", min: -20, max: 20 },
        ],
      },
    ],
    tabs: [
      {
        id: "main",
        parts: [
          {
            part: "row",
            className: "cc-main-grid five-main d2e-main",
            parts: [
              {
                part: "statBlock",
                label: "Abilities",
                hook: "ability",
                plain: true,
                rowClass: "five-ability d2e-ability",
                rows: STATS.map((key) => ({ key, label: titled(key) })),
                columns: [
                  {
                    label: "Score",
                    path: "abilities.{key}.base",
                    field: { kind: "number", label: "{key} score", title: "The score as rolled (a lasting adjustment or a set score: Notes, Ability and save details)" },
                    wrap: "d2e-score",
                    // A warrior's 18 Strength has its percentile (18/76).
                    extra: {
                      when: { all: [{ is: { path: "key", values: ["strength"] } }, { is: { path: "abilities.strength.score", values: ["18"] } }, { some: { path: "classes", cond: { is: { path: "group", values: ["warrior"] } } } }] },
                      before: "/",
                      field: { path: "abilities.strength.percent", kind: "number", label: "Exceptional strength" },
                    },
                  },
                  { label: "Temp", path: "abilities.{key}.temp", field: { kind: "number", label: "{key} temporary", title: "A temporary change (a spell, a potion): on the score while it lasts" } },
                  { label: "Check", roll: { action: roll("check"), hook: "roll-check", label: "{abilities.{key}.score|0}", icon: "die", title: "Roll a {key} check: d20 at or under {abilities.{key}.score|0} (the score now)", aria: "{key} check" } },
                ],
                // What each ability's table gives at this score, as small boxes beside it.
                rowBoxes: { row: "abilities.{key}", boxes: ABILITY_BOXES },
              },
              {
                part: "statBlock",
                label: "Saving throws",
                hook: "save",
                base: "cc-panel d2e-saves",
                heading: { text: "Saving throws", hint: "misc · roll d20 at or above" },
                rowClass: "five-ability d35-save",
                rowTitle: "Base {saves.{key}.base|0}[, racial -{saves.{key}.racial}][, misc -{saves.{key}.misc}]",
                plain: true,
                rows: SAVES.map((key) => ({ key, label: SAVE_WORDS[key] })),
                columns: [
                  { label: "Misc", path: "saves.{key}.misc", field: { kind: "number", label: "{key} misc" } },
                  { label: "Temp", path: "saves.{key}.temp", field: { kind: "number", label: "{key} temporary", title: "A temporary bonus (a spell, a ring): off the number needed" } },
                ],
                roll: { action: roll("save", { fight: true }), hook: "roll-save", className: "cc-save", label: "{saves.{key}.total|0}", title: "Roll a save: d20 at or above {saves.{key}.total|0}", aria: "{key} save" },
                notes: "savenotes",
              },
          {
            part: "derived",
            className: "d2e-combat",
            boxes: [
                  {
                    label: "Armor Class",
                    show: "shield",
                    path: "ac.total",
                    hook: "ac",
                    title: "Armor {ac.armor|0}, shield -{ac.shield|0}, magic -{ac.magic|0}, Dexterity {ac.dex|signed}, misc {ac.misc|signed}",
                    lines: [{ sep: " · ", items: [{ before: "Rear", value: "ac.rear" }, { before: "No shield", value: "ac.shieldless" }, { before: "Misc", field: { path: "ac.misc", kind: "number", label: "AC misc" } }] }],
                  },
                  {
                    label: "Hit Points",
                    show: "remaining",
                    path: "hp.total",
                    plus: "hp.temp",
                    minus: "hp.wounds",
                    quick: true,
                    hook: "hp",
                    danger: true,
                    lines: [{ items: [{ before: "Wounds", field: { path: "hp.wounds", kind: "number", label: "Wounds" } }, { before: "Temp", field: { path: "hp.temp", kind: "number", label: "Temporary hit points" } }] }],
                    states: [
                      { status: "Dead", atMost: -10, text: "Dead." },
                      { status: "Dying", atMost: 0, when: { not: { positive: "stable" } }, text: "Dying: unconscious, 1 hit point lost each round until someone binds the wounds; dead at -10." },
                      { status: "Unconscious", atMost: 0, text: "Unconscious: the wounds are bound; no longer dying." },
                    ],
                  },
                  {
                    label: "Initiative",
                    show: "value",
                    path: "initiative.total",
                    hook: "init",
                    format: "signed",
                    title: "d10 + this, lowest acts first (a weapon's INIT on the Combat tab rolls with its speed factor instead)",
                    actions: [{ hook: "roll-init", label: "d10", title: "Roll initiative: d10 {initiative.total|signed} onto the combat tracker", action: { ct: "init" } }],
                  },
                  {
                    label: "Surprise",
                    show: "value",
                    path: "surprise.total",
                    hook: "surprise",
                    title: "Surprised on a d10 (+ Dexterity reaction adjustment) at or under this",
                    lines: [{ items: [{ before: "Misc", field: { path: "surprise.misc", kind: "number", label: "Surprise misc" } }] }],
                    actions: [{ hook: "roll-surprise", label: "d10", title: "Roll for surprise: d10 {abilities.dexterity.reactionadj|signed}, surprised at {surprise.total|0} or under", action: { roll: "surprise", bonus: "mod" } }],
                  },
                  { label: "Movement", show: "field", path: "movement", field: { path: "movement", kind: "number", label: "Movement" } },
            ],
          },
            ],
          },
        ],
      },
      {
        id: "combat",
        page: "panel",
        parts: [
          { part: "heading", text: ["Attacks "], targets: true },
          { part: "hint", text: ["THAC0 ", "{thaco|0}", ": d20 + to-hit at or above THAC0 - the target's AC. Attacks a round ", "{rate|1/1}", "."] },
          {
            part: "list",
            path: "attacks",
            hook: "attack",
            className: "five-attacks",
            fields: [{ path: "hands", kind: "grip", number: true, allowDrop: true, label: "{name} grip", title: "1-Handed, 2-Handed (Bastard Sword 2H dice & speed), Off-Hand, or Drop", options: [{ value: "1", label: "1-Handed" }, { value: "2", label: "2-Handed" }, { value: "3", label: "Off-Hand" }] }],
            head: { fields: ["Grip"], name: "Weapon", actions: ["Init", "Attack", "Damage"] },
            name: { path: "name", bold: true, flat: true },
            smalls: [
              { place: "name", text: "(nonproficient)", title: "Not proficient", when: { is: { path: "proficient", values: ["false"] } } },
            ],
            rowActions: [
              { hook: "init", className: "d2e-init", label: "{speed|0}", title: "Initiative with the {name}: d10 + its speed factor ({speed|0}), the lowest acts first", action: { ct: "init", key: "weapon" } },
              { hook: "attack", label: "{tohit|signed}", title: "One attack roll at each target", action: { ct: "attack", key: "weapon" } },
              { hook: "full-attack", label: "{rate}", title: "A full round's attacks ({rate}) at the first target", when: { not: { is: { path: "rate", values: ["1/1"] } } }, action: { ct: "attack", key: "weapon", args: { full: true } } },
              { hook: "damage", label: ["{damage}", " / ", "{damagelarge}"], title: "Damage roll: Small or Medium / Large (by the target)", action: { ct: "damage-roll", key: "weapon" } },
            ],
          },
          // Quick notes (a reminder for the fight: a held action, a readied spell, a grudge).
          { part: "notes", fields: [{ path: "quicknotes", label: "Quick notes", kind: "textarea" }] },
          { part: "heading", text: ["To hit each Armor Class"], hint: ["d20 at or above, before modifiers"] },
          { part: "list", path: "thacomatrix", hook: "thaco-ac", className: "d2e-matrix", name: { path: "ac", bold: true, flat: true }, smalls: [{ place: "name", text: ["{need}"], title: "The d20 roll that hits this Armor Class" }] },
          { part: "heading", text: ["Weapon proficiencies "], hint: ["{profs.weaponslots|0}", " slots; nonproficient ", "{profs.penalty|signed}", " to hit"] },
          {
            part: "list",
            path: "profs.weaponrows",
            rows: "index",
            hook: "weapon-prof",
            className: "five-items d2e-proficiencies",
            fields: [
              { path: "hit", kind: "number", label: "{name} to hit", title: "Its own to-hit adjustment (a kit's, a training's): on every weapon it covers" },
              { path: "dmg", kind: "number", label: "{name} damage", title: "Its own damage adjustment: on every weapon it covers" },
            ],
            head: { select: "", fields: ["Hit", "Dmg"], name: "Proficiency", end: "" },
            name: { path: "name", flat: true },
            smalls: [
              { place: "name", text: "specialized (+1 hit, +2 damage)", title: "Weapon specialization", when: { has: "specialized" } },
              { place: "name", text: ["{weapons}"], title: "The weapons it covers, carried", when: { has: "weapons" } },
            ],
          },
          { part: "notes", fields: [{ path: "profs.weapon", label: "Weapon proficiencies", kind: "textarea", lines: true, bare: true }] },
          { part: "hint", text: "Add or take away weapon proficiencies here, one a line (a weapon, or a group: Swords, Bows). Without one, a weapon takes the class's nonproficiency penalty." },
        ],
      },
      {
        id: "skills",
        page: "panel",
        parts: [
          { part: "heading", text: ["{skillclass|Thief}", " skills "], hint: ["d100 at or under; ", "{thiefskills|sum:points}", " of ", "{skillpoints|0}", " points spent"], when: { rows: "thiefskills" } },
          {
            part: "skills",
            path: "thiefskills",
            hook: "skill",
            className: "five-skills d2e-skills",
            rowTitle: "Base {base|0}, race {race|signed}, Dexterity {dex|signed}, points {points|0}, misc {misc|signed}",
            field: { path: "points", kind: "number", label: "{name} points" },
            name: "name",
            roll: { action: roll("skill", { keyAs: "skill" }), hook: "roll-skill", label: ["{total|0}", "%"], aria: "Roll {name}" },
            when: { rows: "thiefskills" },
          },
          { part: "heading", text: ["Nonweapon proficiencies "], hint: ["{profs.nonweaponslots|0}", " slots"] },
          {
            part: "list",
            path: "profs.checks",
            rows: "index",
            hook: "proficiency",
            className: "five-items d2e-proficiencies",
            name: { path: "name", flat: true },
            fields: [
              { path: "stat", kind: "select", label: "{name} ability", title: "The ability it checks (from its book; change it if your table rules so)", options: [{ value: "", label: "—" }, ...STATS.map((key) => ({ value: key, label: key.slice(0, 3).toUpperCase() }))] },
              { path: "misc", kind: "number", label: "{name} modifier", title: "Your own modifier (a kit's, a race's, armor's): added to the target" },
            ],
            head: { select: "", fields: ["Ability", "Misc"], name: "Proficiency and target", end: "" },
            smalls: [
              { place: "name", text: ["{target}"], title: "Roll at or under: the ability score + its book's modifier + misc", when: { has: "short" } },
              { place: "name", text: "no check", title: "Its book gives it no ability check (pick one if your table rolls it)", when: { not: { has: "short" } } },
            ],
            rowActions: [{ hook: "roll-proficiency", className: "cc-roll-die", label: "d20", when: { has: "short" }, title: "Roll a {name} check: d20 at or under its ability, with its modifier (from its book)", action: roll("proficiency", { keyAs: "skill" }) }],
          },
          { part: "notes", fields: [{ path: "profs.nonweapon", label: "Nonweapon proficiencies", kind: "textarea", lines: true, bare: true }] },
          { part: "hint", text: "Add or take away proficiencies here, one a line. Each row above rolls its ability check (d20 at or under its target: the ability score, its book's modifier and your misc; the strip's Mod too)." },
        ],
      },
      {
        id: "spells",
        page: "panel",
        parts: [
          {
            part: "track",
            style: "boxes",
            each: "spellcasting",
            className: "d35-perday",
            attr: { name: "perday", value: "{class}" },
            intro: ["{class}", " (", { if: { is: { path: "kind", values: ["arcane"] } }, then: "wizard", else: "priest" }, " spells a day). Click a box to use a spell of that level, again to get it back."],
            max: "perday",
            used: "used",
            rowClass: "d35-slots",
            rowHook: "spell-level",
            labels: ORDINAL,
            aria: "{class} {label} level spell {n}",
            when: { rows: "spellcasting" },
          },
          { part: "hint", text: "This character casts no spells (yet: paladins from 9th level, rangers from 8th, bards from 2nd).", when: { not: { rows: "spellcasting" } } },
          { part: "heading", text: "Spells known or memorized" },
          { part: "notes", fields: [{ path: "spells", label: "Spells", kind: "textarea", lines: true, bare: true }] },
          { part: "custom", component: "core.spellCasts" },
          { part: "hint", text: "One spell a line, or drop a spell on the sheet." },
        ],
      },
      {
        id: "inventory",
        page: "panel",
        parts: [
          {
            part: "list",
            path: "inventorylist",
            hook: "item",
            // A count or carried of 0 shows as 1, as the hand-made sheet did.
            select: { path: "carried", kind: "select", number: true, label: "{name} carried", title: "Equipped, carried or not carried", options: [{ value: "2", label: "Equipped" }, { value: "1", label: "Carried" }, { value: "0", label: "Not carried" }], default: 1 },
            fields: [{ path: "count", kind: "number", label: "{name} count", default: 1, zeroIsEmpty: true }],
            name: { path: "name" },
            head: { select: "Status", fields: ["#"], name: "Item" },
            details: [{ text: "{subtype}", when: { not: { isNull: "subtype" } } }, { text: "{type}", when: { isNull: "subtype" } }],
            remove: { aria: "Drop {name}", title: "Drop it" },
          },
          { part: "coins", path: "coins", aria: "{name}", upper: true },
        ],
      },
      {
        id: "notes",
        page: "panel",
        parts: [
          // The race, classes and kit as links to their books' records (all their abilities in the words of the book).
          // FG's details windows, in one place: each ability's lasting adjustment and a score set outright, each save's number set outright.
          { part: "heading", text: "Ability and save details", hint: "the score now: as rolled + adjustment + temporary, or the set score" },
          {
            part: "statBlock",
            label: "Ability details",
            hook: "ability-detail",
            plain: true,
            rowClass: "five-ability d2e-ability-detail",
            rows: STATS.map((key) => ({ key, label: titled(key) })),
            columns: [
              { label: "Rolled", path: "abilities.{key}.base", field: { label: "{key} rolled" } },
              { label: "Adj", path: "abilities.{key}.adj", field: { kind: "number", label: "{key} adjustment", title: "A lasting change (a wish, a manual): on the score for good" } },
              { label: "Set", path: "abilities.{key}.set", field: { kind: "number", label: "{key} set", title: "A score set outright (gauntlets of ogre power: 18/00 Strength); 0: none" } },
              { label: "Now", path: "abilities.{key}.score", field: { label: "{key} now" } },
            ],
          },
          {
            part: "statBlock",
            label: "Save details",
            hook: "save-detail",
            plain: true,
            rowClass: "five-ability d2e-save-detail",
            rows: SAVES.map((key) => ({ key, label: SAVE_WORDS[key] })),
            columns: [
              { label: "Base", path: "saves.{key}.base", field: { label: "{key} base" } },
              { label: "Set", path: "saves.{key}.set", field: { kind: "number", label: "{key} save set", title: "The number needed set outright; 0: none" } },
              { label: "Needs", path: "saves.{key}.total", field: { label: "{key} needs" } },
            ],
          },
          // Each feature on its own row: the race's traits, the classes' features up to their levels (hover: its words).
          { part: "heading", text: "Features", hint: "from the race and classes in the books" },
          { part: "list", path: "features", hook: "feature", className: "five-items d2e-features", name: { path: "name", bold: true, flat: true, title: ["text"] }, small: ["{from}"], empty: "None yet: the race's and class's records come from the active books." },
          { part: "links", label: "Abilities", hook: "abilities", items: [{ label: "Race", type: "race", path: "race" }, { label: "Class", type: "class", path: "classes", field: "name" }, { label: "Kit", type: ["background", "kit"], path: "kit" }] },
          { part: "notes", fields: [{ path: "deity", kind: "text", label: "Deity" }, { path: "languages", kind: "text", label: "Languages" }] },
          { part: "hint", text: ["Infravision ", "{infravision}", " feet."], when: { positive: "infravision" } },
          { part: "notes", fields: [{ path: "notes", kind: "textarea", label: "Notes", bare: true, fieldClass: "tall" }] },
        ],
      },
    ],
  },
  // What the sheet may change (the host's whitelist, electron/adnd2e.cjs): "*" one id-n key, "#" a digit, "%" a word,
  // "(a|b)" either; lists: one item a line; remove: the lists whose rows the sheet may drop.
  edit: {
    text: ["playername", "alignment", "deity", "appearance", "notes", "background", "race", "gender", "age", "height", "weight", "languages", "quicknotes"],
    number: [
      "abilities.(strength|dexterity|constitution|intelligence|wisdom|charisma).(score|base|adj|temp|set)",
      "abilities.strength.percent",
      "saves.(paralyzation|rod|petrification|breath|spell).(misc|temp|set)",
      "thiefskills.%.(points|misc)",
      "hp.(total|wounds|temp)",
      "exp",
      "ac.misc",
      "initiative.misc",
      "surprise.misc",
      "profs.checks.#+.misc",
      "profs.weaponrows.#+.(hit|dmg)",
      "spellrows.#+.memorized",
      "movement",
      "stable",
      "spellcasting.#.used.#",
      "coins.*.amount",
      "inventorylist.*.(count|carried)",
      "attacks.*.hands",
    ],
    // The container an item is in (FG's location), set by dragging it onto a backpack on the sheet.
    string: ["inventorylist.*.location", "profs.checks.#+.stat"],
    list: ["spells", "profs.(weapon|nonweapon)"],
    remove: ["inventorylist"],
  },
  wizard: "adnd2e.wizard",
  blank: false,
  features: ["turnUndead", "multiAttack", "dying.save", "thiefSkills", "spellbooks"],
  // Its own kinds of sheet roll, past check, save, skill and morale (its host's check2e rolls them).
  rollKinds: ["proficiency", "table", "surprise"],
  // d10 initiative, the lowest acts first.
  initiativeOrder: "low",
  initiativeDie: 10,
  party: { currency: ["PP", "GP", "EP", "SP", "CP"], xp: "xp", groupCheck: { stats: [], rolls: [{ kind: "save", label: "Save", options: PARTY_SAVES.map((value) => ({ value, label: titleOf(value) })) }, { kind: "check", label: "Check", options: PARTY_STATS.map((value) => ({ value, label: titleOf(value) })) }, { kind: "skill", label: "Thief skill", options: Object.entries(PARTY_SKILLS).map(([value, row]) => ({ value, label: String(row[0]) })) }] } },
  tracker: {
    saves: { keys: ["paralyzation", "rod", "petrification", "breath", "spell"], modLabel: "Mod", modAria: "Save modifier", button: "Roll save" },
    // The header's buttons for your own creature: Surprise (a character's: d10 + its Dexterity reaction
    // adjustment, surprised at or under its surprise number), initiative (d10 + its sheet's; a weapon's INIT
    // on the sheet rolls with that weapon's speed), Delay (on its turn: wait, act later with Act now).
    ownActions: [
      { hook: "own-surprise", label: "Surprise", title: "Roll {name}'s surprise: d10 + Dexterity reaction adjustment, surprised at or under the surprise number", when: { character: true }, call: { roll: "surprise" } },
      { hook: "own-init", label: "Initiative", title: "Roll {name}'s initiative: d10 + the sheet's modifier, lowest first (a weapon's INIT on the sheet rolls with its speed factor)", call: { ct: "init" } },
      { hook: "own-delay", label: "Delay", title: "Delay {name}'s turn: wait out of the order, then act later with Act now", when: { all: [{ activeTurn: true }, { not: { has: "delayed" } }] }, call: { ct: "delay" } },
    ],
    rowActions: [
      // Binding the wounds stops the dying's bleeding.
      { hook: "stabilize", label: "Bind wounds", title: "Bind their wounds: unconscious, no longer losing a hit point each round", when: { all: [{ status: "Dying" }, { any: [{ gm: true }, { viewerHasCharacter: true }] }] }, call: { ct: "stabilize", with: "viewer" } },
      // A cleric (a paladin from 3rd level) turns the undead it targets, or every undead foe.
      { hook: "turn-undead", label: "Turn undead", title: "Turn undead as a level {turns} cleric: target the undead first, or every undead foe is tried", when: { all: [{ has: "turns" }, { gmOrMine: true }, { activeTurn: true }] }, call: { ct: "turn-undead", with: "record" } },
    ],
  },
  settings: [{ component: "adnd2e.wizardSetting", gm: true }],
  calendar: "greyhawk",
};
