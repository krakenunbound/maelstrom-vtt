import { characteristicFormula } from "./investigator.mjs";

export function investigatorManifest(game, base) {
  const roll = (kind, key) => ({ roll: kind, ...(key ? { key } : {}), ...(kind === "skill" ? { keyAs: "skill" } : {}), dc: "difficulty", bonus: "bonusDice" });
  const text = (into, label, placeholder = "") => ({ kind: "text", into, label, aria: label, placeholder, free: { aria: label, placeholder } });
  const fresh = { not: { has: "pregen" } };
  const forNew = (part) => ({ ...part, when: fresh });
  const numeric = (path, label) => ({ path, label, kind: "number" });
  const control = (key, label, options) => ({ kind: "choice", key, label, aria: label, number: true, options: options.map(([value, label]) => ({ value: String(value), label })) });
  const tabs = base.sheet.tabs;
  const stats = game.abilities.map(({ key, label, short }) => ({ key, label: `${label} (${short})`, short, formula: characteristicFormula(key) }));
  return {
    ...base,
    manualDie: "1d100",
    manualKinds: [],
    dice: { tray: game.diceTray ?? ["d4", "d6", "d8", "d10", "d20", "d100"], modifiers: false },
    actions: { spells: "none", saves: { dc: "none" }, damageTypes: false, roundSeconds: 0, friendlyFire: true },
    bookkeeping: undefined,
    records: { [game.classType]: { label: "Occupations" }, skill: { label: "Skills" }, npc: { label: "NPCs" } },
    features: [],
    tracker: {},
    party: { currency: ["USD"], groupCheck: { stats: [], rolls: [{ kind: "check", label: "Check", options: stats.map(({ key, label }) => ({ value: key, label })) }] } },
    sheet: {
      level: "arrange", className: "sheet-5e sheet-35 sheet-2e sheet-bf",
      header: { identity: [{ path: "occupation", label: "Occupation" }, { path: "age", label: "Age", kind: "number" }] },
      top: [{ part: "strip", items: [
        control("difficulty", "Difficulty", [[1, "Regular"], [2, "Hard"], [3, "Extreme"]]),
        { kind: "modifier", key: "bonusDice", label: "Bonus / penalty dice", aria: "Bonus or penalty dice", title: "Positive adds bonus dice; negative adds penalty dice", min: -2, max: 2 },
      ] }],
      tabs: [
        { id: "main", parts: [
          { part: "statBlock", label: "Characteristics", hook: "characteristic", plain: true, rows: stats,
            columns: [{ label: "Full", path: "abilities.{key}.score", field: numeric("abilities.{key}.score", "{key} score") },
              { label: "Half", path: "abilities.{key}.hard" }, { label: "Fifth", path: "abilities.{key}.extreme" }],
            roll: { action: roll("check"), hook: "roll-characteristic", label: "{abilities.{key}.score}%", aria: "Roll {key}" } },
          { part: "derived", boxes: [
            { label: "Hit Points", show: "remaining", path: "hp.total", minus: "hp.wounds", quick: true, fields: [numeric("hp.wounds", "Damage taken")] },
            { label: "Sanity", show: "field", path: "sanity", field: numeric("sanity", "Sanity") },
            { label: "Luck", show: "field", path: "luck", field: numeric("luck", "Luck") },
            { label: "Magic Points", show: "remaining", path: "magic.total", minus: "magic.used", fields: [numeric("magic.used", "Magic points used")] },
            { label: "MOV", show: "value", path: "move" }, { label: "Build", show: "value", path: "build" },
            { label: "Damage Bonus", show: "text", path: "damageBonus", text: "{damageBonus}" },
          ] },
          { part: "button", hook: "roll-sanity", label: "Roll Sanity", action: roll("check", "sanity") },
          { part: "button", hook: "roll-luck", label: "Roll Luck", action: roll("check", "luck") },
        ] },
        { id: "skills", page: "panel", parts: [
          { part: "heading", text: "Skills", hint: "Full / Half / Fifth" },
          { part: "hint", text: "Occupation points {occupationPoints|0}. Personal interest points {interests|0}. Unspent {unspentSkillPoints|0}." },
          { part: "hint", text: "Occupational skills: {occupationSkills}" },
          { part: "list", path: "skills", hook: "skill", name: { path: "name" },
            details: [{ text: "{score}% / {hard}% / {extreme}%" }], fields: [numeric("points", "{name} points")],
            rowActions: [{ hook: "roll-skill", label: "Roll", title: "Roll {name}", action: roll("skill") }] },
        ] },
        { id: "combat", page: "panel", parts: [
          { part: "heading", text: "Attacks", targets: true },
          { part: "list", path: "attacks", hook: "attack", name: { path: "name" }, details: [{ text: "{range}", when: { has: "range" } }],
            rowActions: [{ hook: "attack", label: "{chance}%", action: { ct: "attack", key: "weapon", modifiers: ["difficulty", "bonusDice"] } },
              { hook: "damage", label: "{damage}", action: { ct: "damage-roll", key: "weapon" } }] },
        ] },
        { id: "inventory", page: "panel", parts: [tabs.find(({ id }) => id === "inventory").parts[0],
          { part: "heading", text: "Finances" }, { part: "notes", fields: [numeric("cash", "Cash ($)"), numeric("assets", "Assets ($)")] },
          { part: "hint", text: "Credit Rating {credit|0}%. Spending limit ${spending|0}." },
        ] },
        { id: "notes", page: "panel", parts: [
          { part: "notes", fields: [{ path: "sex", label: "Sex", kind: "text" }, { path: "residence", label: "Residence", kind: "text" }, { path: "birthplace", label: "Birthplace", kind: "text" }] },
          { part: "notes", fields: ["appearance", "ideology", "people", "locations", "possessions", "traits", "keyConnection", "notes"].map((path) => ({ path, label: ({ keyConnection: "Key Connection", appearance: "Personal Description", people: "Significant People", locations: "Meaningful Locations", possessions: "Treasured Possessions", ideology: "Ideology and Beliefs" })[path] ?? path[0].toUpperCase() + path.slice(1), kind: "textarea" })) },
        ] },
      ],
    },
    wizard: {
      hook: game.id, title: "Create an investigator", aria: "Investigator wizard", chat: "[INVESTIGATOR] ",
      empty: { type: game.classType, text: "Activate the Investigator Handbook in Modules to create an investigator." },
      finish: { title: "Complete the investigator", build: "packgame.investigator" },
      steps: [
        { id: "sample", title: "Sample investigator", parts: [{ kind: "choose-record", fromType: "pregencharsheet", into: "pregen", aria: "Sample investigator", placeholder: "Create my own", optional: true }] },
        { id: "details", title: "Identity", parts: [text("name", "Name"), forNew(text("age", "Age")), forNew({ ...text("era", "Era"), free: undefined, options: { values: ["1920s", "modern"] } })] },
        { id: "abilities", title: "Characteristics", parts: [forNew({ kind: "roll-stats", into: "abilities", hook: "investigator-roll-characteristics", formula: "3d6*5", label: "{label} ({formula})", button: "Roll characteristics", stats }),
          forNew(text("deductions", "Age deductions", "STR=5, CON=0")), forNew({ kind: "hint", text: "Allocate the physical deductions for your age. Education improvements and starting Luck are rolled when you finish." })] },
        { id: "occupation", title: "Occupation", parts: [forNew({ kind: "choose-record", fromType: game.classType, into: "occupation", aria: "Occupation", placeholder: "Choose an occupation" }),
          forNew({ kind: "hint", record: "occupation", text: "{formulaText}. Credit Rating: {creditText}. Skills: {occupationSkills}" }),
          forNew(text("formula", "Formula option", "1"))] },
      ],
    },
    edit: {
      text: ["sex", "residence", "birthplace", "appearance", "ideology", "people", "locations", "possessions", "traits", "keyConnection", "notes"],
      number: ["abilities.%.score", "skills.&.points", "hp.wounds", "sanity", "luck", "magic.used", "age", "cash", "assets", "inventorylist.*.(count|carried)"],
      remove: ["inventorylist"],
    },
  };
}
