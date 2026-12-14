// Three radically different external .kpack ruleset definitions used by
// scripts/check-ruleset-independence.mjs and scripts/check-ruleset-independence-ui.mjs.
// Every mechanic, sheet layout, theme, sidebar record list, window, wizard,
// dice mode, initiative mode, health status, rest, and pack action is declared
// purely in game.json + pack records with ZERO Maelstrom engine code changes.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { zipSync, strToU8 } from "fflate";

const require = createRequire(import.meta.url);
const { FORMAT, VERSION } = require("../../electron/packs.cjs");

export const IRON_FRONTIER_GAME = {
  format: "maelstrom-game",
  version: 2,
  profile: "custom",
  id: "ironfrontier",
  name: "Iron Frontier",
  gm: "Marshal",
  blurb: "Step-die + Wild Die pulp western with 54-card Action Deck initiative.",
  theme: {
    accent: "#a8441e",
    surface: "#f6efe2",
    ink: "#281c14",
    muted: "#6d5846",
    border: "#b58b58",
    headerBg: "#eadbc2",
  },
  abilities: [
    { key: "agility", label: "Agility", short: "AGI" },
    { key: "smarts", label: "Smarts", short: "SMA" },
    { key: "spirit", label: "Spirit", short: "SPI" },
    { key: "strength", label: "Strength", short: "STR" },
    { key: "vigor", label: "Vigor", short: "VIG" },
  ],
  coins: [
    { key: "SOV", name: "Sovereigns", value: 20 },
    { key: "SHL", name: "Shillings", value: 1 },
  ],
  records: {
    edge: { label: "Edges", group: "Character", icon: "sparkle", starter: { rank: "Novice", effect: "" } },
    hindrance: { label: "Hindrances", group: "Character", icon: "flag", starter: { severity: "Minor", effect: "" } },
  },
  windows: [
    {
      id: "marshal-deck",
      label: "Marshal's Deck",
      title: "Marshal's Deck",
      icon: "crown",
      description: "Quick frontier table actions and Grit spending.",
      actions: [
        { id: "spend-grit-btn", label: "Spend Grit", packAction: "spend-grit", description: "Spend 1 Grit to steady your nerve (+2 to next check)." },
        { id: "fate-die", label: "Frontier Luck Roll", roll: "1d6!", description: "Roll an exploding luck die." },
      ],
    },
  ],
  party: {
    currency: ["SOV", "SHL"],
    xp: "xp",
    attack: false,
    columns: [
      { label: "Parry", expr: "parry" },
      { label: "Grit", expr: "grit" },
    ],
  },
  tracker: {
    columns: [
      { label: "Parry", expr: "parry" },
      { label: "Grit", expr: "grit" },
    ],
  },
  defaults: {
    archetype: "Gunslinger",
    level: 1,
    grit: 3,
    wounds: 0,
    hp: { total: 4, wounds: 0 },
    heat: 1,
    reputation: 2,
    abilities: {
      agility: { die: "d8", score: 8 },
      smarts: { die: "d6", score: 6 },
      spirit: { die: "d8", score: 8 },
      strength: { die: "d6", score: 6 },
      vigor: { die: "d8", score: 8 },
    },
    skills: {
      shooting: { name: "Shooting", die: "d8", stat: "agility" },
      fighting: { name: "Fighting", die: "d8", stat: "agility" },
    },
    edges: [],
    attacks: {
      revolver: { name: "Peacemaker", die: "d8", damage: "2d6", bonus: 0, type: "ranged" },
    },
    inventorylist: {},
    notes: "",
  },
  derive: [
    { set: "parry", expr: "2 + floor(num(abilities.agility.score, 6) / 2)" },
    { set: "toughness", expr: "2 + floor(num(abilities.vigor.score, 6) / 2)" },
    { set: "ac.total", expr: "parry" },
    { set: "hp.total", expr: "4" },
  ],
  rolls: {
    check: {
      die: "1{row.die}!+1d6!",
      mode: "highest-term",
      termLabels: ["Trait", "Wild"],
      modifier: "mod - min(3, num(wounds, 0))",
      target: "4",
      showMargin: true,
      marginLabel: "Margin",
      tag: "TRAIT",
      label: "{upper(key)}",
      outcomes: [
        { when: "allTermOnes", label: "CRITICAL FAILURE", success: false, tone: "fumble" },
        { when: "margin >= 4", label: "RAISE", success: true, tone: "crit" },
        { when: "total >= target", label: "SUCCESS", success: true, tone: "success" },
        { when: "true", label: "FAILURE", success: false, tone: "fail" },
      ],
    },
    skill: {
      die: "1{row.die}!+1d6!",
      mode: "highest-term",
      termLabels: ["Skill", "Wild"],
      modifier: "mod - min(3, num(wounds, 0))",
      target: "4",
      showMargin: true,
      tag: "SKILL",
      label: "{row.name}",
      outcomes: [
        { when: "allTermOnes", label: "CRITICAL FAILURE", success: false, tone: "fumble" },
        { when: "margin >= 4", label: "RAISE", success: true, tone: "crit" },
        { when: "total >= target", label: "SUCCESS", success: true, tone: "success" },
        { when: "true", label: "FAILURE", success: false, tone: "fail" },
      ],
    },
  },
  combat: {
    initiative: { mode: "cards", reshuffleOnJoker: true, eachRound: true },
    health: {
      max: "4",
      woundsPath: "wounds",
      armor: "parry",
      deadAt: 0,
      dyingAt: 1,
      statuses: [
        { when: "wounds >= 4", label: "Incapacitated", color: "#b42318", percent: 1, skips: true },
        { when: "conditions.shaken", label: "Shaken", color: "#d97706", percent: 0.5 },
        { when: "wounds > 0", label: "Wounded", color: "#c26d18", percent: 0.4 },
        { when: "true", label: "Healthy", color: "#15803d", percent: 0 },
      ],
    },
    attack: {
      die: "1{weapon.die}!+1d6!",
      mode: "highest-term",
      termLabels: ["Attack", "Wild"],
      modifier: "weapon.bonus + mod",
      target: "target.ac",
      showMargin: true,
      outcomes: [
        { when: "allTermOnes", label: "CRITICAL MISS", success: false, tone: "fumble" },
        { when: "margin >= 4", label: "RAISE HIT", success: true, tone: "crit" },
        { when: "total >= target", label: "HIT", success: true, tone: "success" },
        { when: "true", label: "MISS", success: false, tone: "fail" },
      ],
    },
    damage: { minDamage: 1 },
    npc: { hp: "4", ac: "parry", init: "0", attacksPath: "attacks" },
  },
  actions: {
    roundSeconds: 6,
    customConditions: [
      { id: "shaken", label: "Shaken", icon: "stun", fx: "stars", tone: "bad", text: "Shaken: distracted until recovered." },
      { id: "hogtied", label: "Hogtied", icon: "restrained", fx: "chains", tone: "bad", text: "Bound tight and cannot act.", blocksAct: true, skips: true },
    ],
    sheetActions: [
      {
        id: "spend-grit",
        label: "Spend Grit",
        when: "grit > 0",
        whenError: "No Grit remaining.",
        set: [{ path: "grit", expr: "grit - 1" }],
        effect: { label: "Grit Surge; CHECK: 2", duration: 1 },
        say: "Spends 1 Grit to steady their nerve ({grit} Grit remaining).",
      },
    ],
  },
  sheet: {
    level: "arrange",
    header: {
      identity: [
        { path: "archetype", label: "Archetype", kind: "text" },
        { path: "grit", label: "Grit", kind: "stepper", min: 0, max: 5, hook: "grit" },
      ],
    },
    tabs: [
      {
        id: "main",
        label: "Main",
        parts: [
          {
            part: "derived",
            boxes: [
              { label: "Parry", show: "value", path: "parry", hook: "parry" },
              { label: "Toughness", show: "value", path: "toughness", hook: "toughness" },
              { label: "Wounds", show: "value", path: "wounds", hook: "wounds" },
            ],
          },
          {
            part: "statBlock",
            label: "Traits",
            hook: "traits",
            rows: [
              { key: "agility", label: "Agility", short: "AGI" },
              { key: "smarts", label: "Smarts", short: "SMA" },
              { key: "spirit", label: "Spirit", short: "SPI" },
              { key: "strength", label: "Strength", short: "STR" },
              { key: "vigor", label: "Vigor", short: "VIG" },
            ],
            columns: [
              { label: "Die", path: "abilities.{key}.die", field: { label: "{key} die", kind: "step-die", steps: ["d4", "d6", "d8", "d10", "d12"] } },
              {
                label: "Roll",
                roll: {
                  hook: "roll-trait",
                  label: "Roll",
                  action: { roll: "check" },
                },
              },
            ],
          },
          { part: "button", hook: "spend-grit", label: "Spend Grit", action: { packAction: "spend-grit" } },
          { part: "rating", label: "Reputation", path: "reputation", max: 5, hook: "reputation" },
          { part: "clock", label: "Wanted Heat", path: "heat", segments: 6, hook: "heat", color: "#a8441e" },
        ],
      },
      {
        id: "combat",
        label: "Combat",
        parts: [
          {
            part: "list",
            label: "Weapons",
            path: "attacks",
            hook: "weapon",
            name: { path: "name", bold: true },
            rowActions: [
              { hook: "attack", label: "Attack", action: { ct: "attack", key: "weapon" } },
              { hook: "damage", label: "Damage", action: { ct: "damage-roll", key: "weapon" } },
            ],
          },
        ],
      },
    ],
  },
  wizard: {
    hook: "ironfrontier",
    title: "New Iron Frontier Drifter",
    aria: "Iron Frontier character wizard",
    chat: "[FRONTIER] ",
    finish: { title: "Create drifter", build: "packgame.customBuild" },
    steps: [
      {
        id: "identity",
        title: "Name & Edges",
        parts: [
          { kind: "text", into: "name", label: "Name", aria: "Character name", placeholder: "Name", free: { aria: "Character name", placeholder: "e.g. Silas Vance" } },
          { kind: "choose-records", fromType: "edge", into: "edges", label: "Starting Edges", min: 1, max: 2 },
        ],
      },
    ],
  },
};

export const IRON_FRONTIER_RECORDS = [
  { type: "edge", name: "Quick Draw", data: { rank: "Novice", effect: "Draw weapon as a free action." } },
  { type: "edge", name: "Marksman", data: { rank: "Seasoned", effect: "+1 to Shooting when aiming." } },
  { type: "edge", name: "Nerves of Steel", data: { rank: "Novice", effect: "Ignore 1 point of wound penalties." } },
  { type: "hindrance", name: "Wanted", data: { severity: "Major", effect: "A bounty hangs over your head." } },
  { type: "npc", name: "Bandit Outlaw", data: { parry: 5, attacks: [{ name: "Six-Shooter", die: "d6", damage: "2d6", bonus: 0 }] } },
];

export const VELVET_NOCTURNE_GAME = {
  format: "maelstrom-game",
  version: 2,
  profile: "custom",
  id: "velvetnocturne",
  name: "Velvet Nocturne",
  gm: "Storyteller",
  blurb: "Gothic d10 dice-pool chronicle with dot ratings, clocks, point-buy wizard, and Feeding rests.",
  theme: {
    accent: "#9f1239",
    surface: "#1a1319",
    ink: "#f4e8ed",
    muted: "#b99aa8",
    border: "#5c2539",
    headerBg: "#2a1622",
  },
  abilities: [
    { key: "brawn", label: "Brawn", short: "BRN" },
    { key: "wits", label: "Wits", short: "WIT" },
    { key: "presence", label: "Presence", short: "PRE" },
  ],
  records: {
    clan: { label: "Clans", group: "Character", icon: "crown" },
    discipline: { label: "Disciplines", group: "Character", icon: "wand" },
  },
  advancement: { mode: "none", noLevelsMessage: "Velvet Nocturne advances via Chronicle Beats, not levels." },
  party: {
    currency: [],
    xp: "milestone",
    xpLabel: "Chronicle",
    xpHelp: "Advance your Kindred at major Chronicle Beats.",
    attack: false,
    columns: [
      { label: "Clan", expr: "clan" },
      { label: "Hunger", expr: "hunger" },
    ],
  },
  defaults: {
    clan: "Ventrue",
    hunger: 2,
    hp: { total: 6, wounds: 0 },
    defense: 2,
    abilities: {
      brawn: { rating: 2, score: 2 },
      wits: { rating: 3, score: 3 },
      presence: { rating: 2, score: 2 },
    },
    disciplines: [],
    attacks: {
      fangs: { name: "Bite", pool: 4, damage: "1d4", bonus: 0 },
    },
    inventorylist: {},
  },
  derive: [
    { set: "defense", expr: "max(1, num(abilities.wits.rating, 1))" },
    { set: "ac.total", expr: "defense" },
  ],
  rolls: {
    check: {
      die: "{row.rating}d10",
      mode: "pool-count",
      successAt: 6,
      doubleAt: 10,
      botchAt: 1,
      botchCancels: true,
      poolMod: true,
      modifier: "mod",
      target: "1",
      tag: "POOL",
      label: "{upper(key)}",
      outcomes: [
        { when: "botch", label: "MESSY BOTCH", success: false, tone: "fumble" },
        { when: "successes >= 4", label: "CRITICAL", success: true, tone: "crit" },
        { when: "successes >= target", label: "SUCCESS", success: true, tone: "success" },
        { when: "true", label: "FAILURE", success: false, tone: "fail" },
      ],
    },
  },
  combat: {
    initiative: { mode: "fixed", fixed: "abilities.wits.rating + abilities.presence.rating" },
    health: { max: "6", woundsPath: "hp.wounds", armor: "defense", deadAt: 0, dyingAt: 0 },
    attack: {
      die: "{weapon.pool}d10",
      mode: "pool-count",
      successAt: 6,
      doubleAt: 10,
      botchAt: 1,
      botchCancels: true,
      poolMod: true,
      modifier: "weapon.bonus + mod",
      target: "target.defense",
      naturalHit: 10,
    },
    damage: { minDamage: 1, critMultiplier: 2 },
    npc: { hp: "6", ac: "defense", init: "4", attacksPath: "attacks" },
  },
  bookkeeping: {
    rests: [
      {
        id: "feed",
        label: "Hunt & Feed",
        hours: 1,
        healExpr: "3",
        set: [{ path: "hunger", expr: "max(0, num(hunger, 0) - 2)" }],
        message: "Feeds in the shadows (Hunger now {hunger})",
      },
    ],
  },
  build: {
    statsPath: "abilities",
    statValueField: "rating",
  },
  sheet: {
    level: "arrange",
    header: {
      identity: [{ path: "clan", label: "Clan", kind: "text" }],
    },
    tabs: [
      {
        id: "main",
        label: "Kindred",
        parts: [
          { part: "rating", label: "Brawn", path: "abilities.brawn.rating", max: 5, hook: "brawn" },
          { part: "rating", label: "Wits", path: "abilities.wits.rating", max: 5, hook: "wits" },
          { part: "rating", label: "Presence", path: "abilities.presence.rating", max: 5, hook: "presence" },
          { part: "clock", label: "Hunger", path: "hunger", segments: 6, hook: "hunger", color: "#9f1239" },
          { part: "tags", label: "Disciplines", hook: "disciplines", from: ["disciplines"] },
          { part: "supplies" },
        ],
      },
    ],
  },
  wizard: {
    hook: "velvetnocturne",
    title: "Embrace a New Kindred",
    aria: "Velvet Nocturne character wizard",
    chat: "[NOCTURNE] ",
    finish: { title: "Complete Embrace", build: "packgame.customBuild" },
    steps: [
      {
        id: "embrace",
        title: "Lineage & Attributes",
        parts: [
          { kind: "text", into: "name", label: "Name", aria: "Kindred name", placeholder: "Name", free: { aria: "Kindred name", placeholder: "e.g. Lilith Thorne" } },
          { kind: "choose-record", fromType: "clan", into: "clan", aria: "Choose clan", placeholder: "Select a Clan…" },
          {
            kind: "allocate-points",
            into: "abilities",
            label: "Attribute Dots",
            budget: 4,
            min: 1,
            max: 5,
            start: 1,
            stats: [
              { key: "brawn", label: "Brawn" },
              { key: "wits", label: "Wits" },
              { key: "presence", label: "Presence" },
            ],
          },
          { kind: "choose-records", fromType: "discipline", into: "disciplines", label: "Starting Disciplines", min: 2, max: 2 },
        ],
      },
    ],
  },
};

export const VELVET_NOCTURNE_RECORDS = [
  { type: "clan", name: "Ventrue", data: { bane: "Refined palate." } },
  { type: "clan", name: "Nosferatu", data: { bane: "Monstrous visage." } },
  { type: "discipline", name: "Dominate", data: { text: "Command mortal minds." } },
  { type: "discipline", name: "Obfuscate", data: { text: "Step unseen through shadows." } },
  { type: "discipline", name: "Celerity", data: { text: "Supernatural speed." } },
  { type: "npc", name: "Hunter Acolyte", data: { hp: 6, defense: 2, attacks: [{ name: "Stake", pool: 3, damage: "1d4", bonus: 0 }] } },
];

export const AEGIS_FRAME_GAME = {
  format: "maelstrom-game",
  version: 2,
  profile: "custom",
  id: "aegisframe",
  name: "Aegis Frame",
  gm: "Commander",
  blurb: "Tactical mecha d100 roll-under with house-rule options, ammo tracking, and current-hull vitals.",
  settings: [
    { key: "difficultyShift", label: "Tactical Difficulty Shift", kind: "select", default: "0", options: [{ value: "-20", label: "Harsh (-20%)" }, { value: "0", label: "Standard (0%)" }, { value: "20", label: "Heroic (+20%)" }] },
  ],
  abilities: [
    { key: "piloting", label: "Piloting", short: "PIL" },
    { key: "gunnery", label: "Gunnery", short: "GUN" },
    { key: "systems", label: "Systems", short: "SYS" },
  ],
  defaults: {
    callsign: "Valkyrie-01",
    hull: { max: 20, current: 20 },
    ac: { total: 4 },
    abilities: {
      piloting: { score: 65 },
      gunnery: { score: 60 },
      systems: { score: 55 },
    },
    inventorylist: {
      "id-00001": { name: "Rail Rifle", type: "Weapon", subtype: "Ranged", damage: "2d6", carried: 2, count: 1 },
      "id-00002": { name: "Rail Slugs", type: "Ammunition", count: 3, carried: 1 },
    },
  },
  derive: [
    {
      buildList: "attacks",
      from: "inventorylist",
      where: "row.carried == 2 && has(row.damage)",
      map: { name: "row.name", damage: "row.damage", bonus: "0", type: "'ranged'" },
    },
  ],
  rolls: {
    check: {
      die: "1d100",
      mode: "roll-under",
      modifier: "0",
      target: "row.score + num(option('difficultyShift', 0), 0) + mod",
      showMargin: true,
      marginLabel: "DoS",
      tag: "PILOT",
      label: "{upper(key)}",
      outcomes: [
        { when: "total <= floor(target / 5)", label: "EXTREME SUCCESS", success: true, tone: "crit" },
        { when: "total <= target", label: "SUCCESS", success: true, tone: "success" },
        { when: "total >= 96", label: "SYSTEM FUMBLE", success: false, tone: "fumble" },
        { when: "true", label: "FAILURE", success: false, tone: "fail" },
      ],
    },
  },
  combat: {
    initiative: { mode: "none", noneMessage: "Aegis Frame resolves turns simultaneously without initiative rolls." },
    health: { max: "hull.max", current: "hull.current", armor: "ac.total", deadAt: 0, dyingAt: 0 },
    attack: {
      die: "1d100",
      mode: "roll-under",
      modifier: "0",
      target: "abilities.gunnery.score + num(option('difficultyShift', 0), 0) + mod",
      showMargin: true,
    },
    damage: { minDamage: 1 },
    npc: { hp: "12", ac: "2", init: "0", attacksPath: "attacks" },
  },
  bookkeeping: {
    ammo: {
      low: 2,
      kinds: [{ id: "slugs", label: "Rail Slugs", launcher: "rail rifle", ammo: "rail slugs", recover: 0.5 }],
    },
  },
  sheet: {
    level: "arrange",
    header: { identity: [{ path: "callsign", label: "Callsign", kind: "text" }] },
    tabs: [
      {
        id: "main",
        label: "Frame",
        parts: [
          {
            part: "derived",
            boxes: [{ label: "Hull", show: "value", path: "hull.current", hook: "hull" }],
          },
          { part: "supplies" },
        ],
      },
    ],
  },
};

export const AEGIS_FRAME_RECORDS = [
  { type: "npc", name: "Drone Interceptor", data: { hp: 12, ac: 2, attacks: [{ name: "Pulse Cannon", damage: "1d6", bonus: 0 }] } },
];

export function writePackZip(outDir, fileName, title, game, records = []) {
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, `${fileName}.kpack`);
  const fullRecords = records.map((rec, idx) => ({
    id: rec.id || `${game.id}:${rec.type}.${idx + 1}`,
    visibility: rec.visibility || (rec.type === "npc" ? "gm" : "all"),
    source: rec.source || title,
    ...rec,
  }));
  fs.writeFileSync(
    outPath,
    zipSync({
      "kraken-pack.json": strToU8(
        JSON.stringify({
          format: FORMAT,
          version: VERSION,
          name: title,
          title,
          ruleset: game.name,
          kind: "rules",
          hasBook: false,
        }),
      ),
      "game.json": strToU8(JSON.stringify(game, null, 2)),
      "records.json": strToU8(JSON.stringify(fullRecords, null, 2)),
    }),
  );
  return outPath;
}
