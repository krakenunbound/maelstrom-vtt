#!/usr/bin/env node
// Enrich Maelstrom VTT .kpack book(s) into true hyperlinked VTT manuals:
// 1. Rebuilds flat or broken Table of Contents pages into clickable, draggable <linklist> links
//    organized by chapter from the pack's own refmanualindex.
// 2. Repairs broken local FG links (e.g. dead encounter.id-* / hiddenstory.id-* links) by
//    matching their label to the pack's actual refpage / record.
// 3. Cleans redundant repeated title paragraphs (<p><b>Page Title</b></p> directly under <h2>)
//    and obvious scan/OCR typos.
// 4. Syncs empty encounter records from their matching refpage or npc/image records.
// 5. Adds explicit FG-style <linklist> cards at the top of subject pages (magic items, equipment,
//    rollable tables, spells, monsters, classes, races, skills, kits/backgrounds).
// 6. Replaces dead printed page-number references ("see page 27", "DMG, p. 103", "Table 26 on
//    page 39 of the Player's Handbook") with live clickable links to the actual VTT section,
//    table, or chapter (same-book or cross-book).
// 7. Adds clean, first-mention-per-page cross-references across book pages (both standalone
//    refpage records and inline refindex pages) and record descriptions:
//    - Internal chapters, appendices, and numbered tables
//    - Cross-book monsters (NPCs), spells, magic items, weapons/armor/gear, classes, races,
//      skills, kits, and sibling rulebooks.
// 8. Updates manifest.contents accurately and preserves a pristine backup in .enrich-backup/.
//
// Usage:
//   node scripts/enrich-kpack.mjs "<pack.kpack>" [more packs...] [--dry] [--audit] [--from-backup] [--packs-dir "<dir>"]

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { unzipSync, zipSync, strFromU8, strToU8 } = require("fflate");
const { DOMParser } = require("@xmldom/xmldom");
const packs = require("../electron/packs.cjs");

const rawArgs = process.argv.slice(2);
const dryRun = rawArgs.includes("--dry");
const auditMode = rawArgs.includes("--audit");
const fromBackup = rawArgs.includes("--from-backup");
const explicitDirs = [];
const packArgs = [];
for (let i = 0; i < rawArgs.length; i++) {
  if (rawArgs[i] === "--packs-dir" && i + 1 < rawArgs.length) {
    explicitDirs.push(path.resolve(rawArgs[++i]));
  } else if (!rawArgs[i].startsWith("--")) {
    packArgs.push(rawArgs[i]);
  }
}

if (!packArgs.length) {
  console.error('Usage: node scripts/enrich-kpack.mjs "<pack.kpack>" [...] [--dry] [--audit] [--from-backup] [--packs-dir "<dir>" ...]');
  process.exit(1);
}

const targetFiles = packArgs.map((p) => path.resolve(p));
for (const f of targetFiles) {
  if (!fs.existsSync(f)) {
    console.error(`Pack not found: ${f}`);
    process.exit(1);
  }
}
const packsDirs = explicitDirs.length ? [...new Set(explicitDirs)] : [...new Set(targetFiles.map((f) => path.dirname(f)))];

// ---------- Helpers ----------

const norm = (s) =>
  String(s ?? "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/<[^>]+>/g, " ")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/gi, " ")
    .trim()
    .toLowerCase();

const escXml = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const escRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const byOrder = (obj) =>
  Object.entries(obj && typeof obj === "object" ? obj : {})
    .filter(([, v]) => v && typeof v === "object")
    .sort((a, b) => (Number(a[1].order) || 0) - (Number(b[1].order) || 0) || a[0].localeCompare(b[0]));

const chaptersOf = (data) => {
  if (data?.chapters && typeof data.chapters === "object") return data.chapters;
  if (data?.category?.chapters && typeof data.category.chapters === "object") return data.category.chapters;
  return {};
};

const OCR_FIXES = [
  [/\bOId\b/g, "Old"],
  [/\bCampaignDetail\b/g, "Campaign Detail"],
  [/\bMountsTrained\b/g, "Mounts Trained"],
  [/\bCharging and Opponent\b/g, "Charging an Opponent"],
  [/\bPlayer's Handbood\b/g, "Player's Handbook"],
  [/\bthe the\b/g, "the"],
];

const cleanHeadingDashes = (s) => String(s ?? "").replace(/(\S)\s*--\s*/g, "$1 — ").replace(/\s+/g, " ").trim();

const WORD_NUM = {
  one: "1", two: "2", three: "3", four: "4", five: "5", six: "6",
  seven: "7", eight: "8", nine: "9", ten: "10", eleven: "11", twelve: "12",
  thirteen: "13", fourteen: "14", fifteen: "15", sixteen: "16",
};
const parseChapterNum = (token) => {
  const t = String(token ?? "").trim().toLowerCase();
  return WORD_NUM[t] || (/^\d+$/.test(t) ? t : "");
};

// Clean Windows-1252 C1 control chars (U+0080-U+009F) and UTF-8-in-Latin-1 mojibake
// left in community/legacy FG .mod XML files (e.g. â\x80\x9c, â\x80(tm), &quot;\x9d).
const CP1252_C1 = {
  0x80: "\u20ac", 0x82: "\u201a", 0x83: "\u0192", 0x84: "\u201e", 0x85: "\u2026",
  0x86: "\u2020", 0x87: "\u2021", 0x88: "\u02c6", 0x89: "\u2030", 0x8a: "\u0160",
  0x8b: "\u2039", 0x8c: "\u0152", 0x8e: "\u017d", 0x91: "\u2018", 0x92: "\u2019",
  0x93: "\u201c", 0x94: "\u201d", 0x95: "\u2022", 0x96: "\u2013", 0x97: "\u2014",
  0x98: "\u02dc", 0x99: "\u2122", 0x9a: "\u0161", 0x9b: "\u203a", 0x9c: "\u0153",
  0x9e: "\u017e", 0x9f: "\u0178",
};
function cleanMojibakeAndC1(str) {
  if (typeof str !== "string") return { text: str, changed: false };
  if (!/[\x80-\x9f]|â\x80/.test(str)) return { text: str, changed: false };
  let out = str;
  // 1. Common UTF-8-as-Latin1 smart punctuation sequences
  out = out
    .replace(/â\x80\x9c/g, "\u201c")
    .replace(/â\x80\x9d/g, "\u201d")
    .replace(/â\x80\x99/g, "\u2019")
    .replace(/â\x80\x98/g, "\u2018")
    .replace(/â\x80\x93/g, "\u2013")
    .replace(/â\x80\x94/g, "\u2014")
    .replace(/â\x80\xa6/g, "\u2026")
    .replace(/â\x80\(tm\)/gi, "\u2019")
    .replace(/â\x80\u2122/g, "\u2019")
    .replace(/â\x80\u0153/g, "\u201c")
    .replace(/â\x80\u009d/g, "\u201d")
    .replace(/(&quot;|")\x9d/g, "$1")
    .replace(/\x9c(&quot;|")/g, "$1");
  // 2. Remaining raw C1 bytes -> cp1252 equivalent (strip undefined C1 slots 0x81/0x8D/0x8F/0x90/0x9D)
  out = out.replace(/[\x80-\x9f]/g, (ch) => CP1252_C1[ch.charCodeAt(0)] ?? "");
  return { text: out, changed: out !== str };
}

// Strip Fantasy Grounds / SmiteWorks conversion credit blocks while preserving all original
// publisher credits (TSR, Inc., Wizards of the Coast LLC, Open Gaming License, authors, artists).
function scrubFgBranding(str) {
  if (typeof str !== "string") return { text: str, changed: false };
  let out = str;
  const c1 = cleanMojibakeAndC1(out);
  out = c1.text;
  if (!/smite\s*works|fantasy\s*grounds|fantasygrounds\.com|\bfgu\b|\bfg\s+notes?\b|maelstrom\s+vtt'(?!s)/i.test(out)) {
    return { text: out, changed: out !== str };
  }
  // 1. Remove any <table> containing "Fantasy Grounds Module" or "Smiteworks"
  out = out.replace(/<table\b[^>]*>[\s\S]*?<\/table>/gi, (tbl) =>
    /fantasy\s*grounds\s*module|smite\s*works/i.test(tbl) ? "" : tbl
  );
  // 2. Remove paragraph-style "Fantasy Grounds Module" ... "©20xx Smiteworks..." blocks (e.g. Tome of Magic Credits)
  out = out.replace(
    /(?:<h>\s*Fantasy\s+Grounds\s+Module\s*<\/h>|<p>\s*<b>\s*Fantasy\s+Grounds\s+Module\s*<\/b>\s*<\/p>)[\s\S]*?(?:smite\s*works[^<]*<\/p>)/gi,
    ""
  );
  // 3. Remove any remaining standalone <p> mentioning SmiteWorks, fantasygrounds.com, or "Fantasy Grounds conversion:" (even with nested <i>/<b> tags)
  out = out.replace(/<p\b[^>]*>(?:(?!(?:<\/p>|<p\b))[\s\S])*?(?:smite\s*works|fantasygrounds\.com|fantasy\s+grounds\s+conversion\s*:)(?:(?!(?:<\/p>|<p\b))[\s\S])*?<\/p>/gi, "");
  // 4. Replace remaining prose mentions of Fantasy Grounds / FGU / FG Note(s) with Maelstrom VTT
  out = out.replace(/this\s+Fantasy\s+Grounds\s+(Player'?s?\s+Handbook|Dungeon\s+Master'?s?\s+Guide|Monster\s+Manual)\s+module/gi, "this $1 module");
  out = out.replace(/Fantasy\s+Grounds\s+Adapt(?:at)?ion/gi, "Maelstrom VTT Adaptation");
  out = out.replace(/Fantasy\s+Grounds\s+(?:Unity|II|Classic)/gi, "Maelstrom VTT");
  out = out.replace(/Fantasy\s+Grounds'/gi, "Maelstrom VTT's");
  out = out.replace(/Maelstrom\s+VTT'(?!s)/gi, "Maelstrom VTT's");
  out = out.replace(/Fantasy\s+Grounds/gi, "Maelstrom VTT");
  out = out.replace(/\bFGU\b/g, "Maelstrom VTT");
  out = out.replace(/\bFG\s+NOTE\b/g, "VTT NOTE");
  out = out.replace(/\bFG\s+Note\b/g, "VTT Note");
  out = out.replace(/\bFG\s+note\b/g, "VTT note");
  out = out.replace(/\bFG\s+notes\b/gi, "VTT notes");
  out = out.replace(/Smite\s*Works(?:\s+USA,?\s*LLC\.?)?/gi, "Maelstrom VTT");
  // Trim trailing empty <p/> left right after stripping a credits table
  out = out.replace(/(?:\s*<p\s*\/>\s*)+$/g, "");
  return { text: out, changed: out !== str };
}

function scrubFgObjectStrings(obj) {
  let changed = false;
  const walk = (val) => {
    if (!val || typeof val !== "object") return;
    for (const [k, v] of Object.entries(val)) {
      if (k === "fgPath" || k === "recordname" || k === "id") continue;
      if (typeof v === "string") {
        const res = scrubFgBranding(v);
        if (res.changed) {
          val[k] = res.text;
          changed = true;
        }
      } else if (v && typeof v === "object") {
        walk(v);
      }
    }
  };
  walk(obj);
  return changed;
}

function fixOcr(text) {
  let out = text;
  let fixes = 0;
  for (const [re, rep] of OCR_FIXES) {
    const next = out.replace(re, rep);
    if (next !== out) {
      fixes++;
      out = next;
    }
  }
  return { text: out, fixes };
}

// Common English words that collide with short monster/spell/item/skill/kit names when unitalicized.
const AMBIGUOUS_PLAIN = new Set([
  "ant", "ape", "badger", "bat", "bear", "bee", "beetle", "boar", "bull", "camel", "cat", "centipede",
  "chicken", "cow", "crab", "crocodile", "crow", "deer", "dog", "dolphin", "donkey", "dragon", "duck",
  "eagle", "eel", "elephant", "elk", "falcon", "fish", "flea", "fly", "fox", "frog", "giant", "goat",
  "goose", "golem", "gorilla", "hawk", "herd", "horse", "hound", "hyena", "insect", "jackal", "jaguar",
  "leech", "leopard", "lion", "lizard", "lynx", "mammoth", "man", "men", "monkey", "moose", "moth",
  "mouse", "mule", "octopus", "otter", "owl", "ox", "panther", "parrot", "pig", "piranha", "pony",
  "porcupine", "ram", "rat", "raven", "ray", "rhino", "scorpion", "seal", "serpent", "shark", "sheep",
  "shrew", "skunk", "slug", "snake", "spider", "squid", "squirrel", "stag", "swallow", "swan", "tiger",
  "toad", "tortoise", "turtle", "viper", "vulture", "walrus", "wasp", "weasel", "whale", "wolf",
  "wolverine", "worm", "zebra", "ghost", "ghosts", "shadow", "shadows", "spirit", "spirits", "shade",
  "shades", "wisp", "wisps", "arcane", "knight", "guard", "bandit", "pirate", "merchant", "noble",
  "peasant", "priest", "wizard", "soldier", "assassin", "spy", "sage", "thief", "bard", "fighter",
  "ranger", "paladin", "druid", "cleric", "mage", "monk", "barbarian", "berserker", "nomad", "dervish",
  "pilgrim", "beggar", "servant", "slave", "master", "lord", "king", "queen", "prince", "princess",
  "duke", "baron", "captain", "general", "scout", "hunter", "trapper", "guide", "sailor", "mariner",
  "fisherman", "farmer", "miner", "smith", "elemental", "undead", "demon", "devil", "angel", "plant",
  "fungus", "mold", "slime", "ooze", "jelly", "pudding", "bird", "beast", "creature", "monster",
  "animal", "humanoid", "human", "elf", "dwarf", "gnome", "halfling", "goblinoid", "orcish", "elven",
  "dwarven", "aid", "air", "alarm", "armor", "arrow", "arrows", "axe", "bag", "ball", "band", "bane",
  "bark", "barrel", "basket", "bell", "belt", "blade", "blanket", "bless", "blindness", "blink", "block",
  "blood", "blur", "boat", "bolt", "bolts", "bone", "book", "boots", "bottle", "bow", "bowl", "box",
  "bracers", "bread", "brewing", "bridge", "brooch", "broom", "bucket", "buckler", "call", "calm",
  "candle", "cape", "cap", "carpet", "cart", "case", "cask", "chain", "chalk", "chant", "charm",
  "chest", "chill", "chime", "circle", "cloak", "clock", "cloth", "cloud", "club", "coat", "coin",
  "cold", "color", "command", "commune", "compass", "cone", "confusion", "contact", "cooking", "cord",
  "crown", "crystal", "cube", "cup", "cure", "curse", "dancing", "darkness", "dart", "darts",
  "deafness", "death", "deck", "delay", "demand", "detect", "dig", "direction", "disc", "disguise",
  "disk", "dispel", "distance", "divination", "divine", "dominate", "doom", "door", "doors", "draft",
  "dream", "dreams", "drink", "drinking", "drum", "drums", "dust", "earth", "earthquake", "egg",
  "elixir", "enchant", "endurance", "energy", "entangle", "enlarge", "erase", "escape", "etiquette",
  "evil", "eye", "eyes", "fade", "fall", "familiar", "fan", "fear", "feast", "feather", "feed", "field",
  "figurine", "find", "finger", "fire", "fishing", "flame", "flask", "flesh", "flint", "float",
  "flower", "flute", "fog", "food", "force", "forge", "forgery", "form", "fortress", "freedom",
  "freeze", "friend", "friends", "frost", "fruit", "gaming", "garb", "gate", "gauntlets", "gaze",
  "gem", "gems", "girdle", "glass", "globe", "gloves", "glow", "glue", "glyph", "gold", "good",
  "grain", "grease", "growth", "hammer", "hand", "hands", "harm", "harp", "haste", "hat", "hatchet",
  "heal", "healing", "heat", "helm", "helmet", "herb", "herbs", "hero", "hide", "history", "hold",
  "hole", "holy", "hood", "hook", "horn", "horseshoe", "hunting", "ice", "identify", "idol", "illusion",
  "image", "imprisonment", "incense", "ink", "iron", "jar", "jewel", "juggling", "jump", "jumping",
  "key", "knife", "knock", "lamp", "lance", "language", "languages", "lantern", "leather", "legend",
  "lens", "letter", "life", "light", "lightning", "line", "link", "list", "lock", "looting", "lore",
  "luck", "lute", "lyre", "magic", "mail", "mantle", "manual", "map", "mark", "mask", "mass", "maze",
  "meal", "meat", "medallion", "meld", "memory", "mend", "mending", "message", "metal", "mind",
  "mining", "mirage", "mirror", "missile", "mist", "moon", "mount", "move", "music", "nail", "name",
  "neck", "necklace", "needle", "net", "night", "observation", "oil", "ointment", "orb", "order",
  "pack", "pad", "page", "paint", "paper", "parchment", "part", "pass", "path", "pearl", "pen",
  "pendant", "perfume", "pet", "pick", "pike", "pill", "pillar", "pin", "pipe", "pipes", "pit", "pitch",
  "plate", "poetry", "point", "poison", "pole", "polish", "pool", "portal", "potion", "potions",
  "pottery", "pouch", "powder", "power", "prayer", "prism", "protection", "purify", "quiver", "rage",
  "rain", "raise", "ration", "rations", "ray", "read", "reading", "recall", "reduce", "regeneration",
  "religion", "remove", "repair", "repulsion", "resist", "resistance", "rest", "restoration", "return",
  "reverse", "riding", "ring", "rings", "robe", "robes", "rock", "rod", "rods", "rope", "rug", "rune",
  "running", "sack", "saddle", "sail", "salt", "sanctuary", "sand", "sandals", "sash", "saw", "scale",
  "scarab", "scepter", "scroll", "scrolls", "scythe", "seal", "search", "secret", "see", "seed", "seek",
  "sending", "sense", "sentry", "shape", "shatter", "shield", "shields", "shift", "ship", "shirt",
  "shoe", "shoes", "shovel", "shroud", "sickle", "sight", "sign", "signal", "silence", "silk", "silver",
  "singing", "skin", "skull", "sleep", "sling", "slippers", "slow", "smelting", "smoke", "snare", "snow",
  "soap", "song", "sound", "spade", "spark", "speak", "spear", "speed", "spell", "spells", "sphere",
  "spike", "spikes", "spindle", "staff", "staves", "star", "statue", "steel", "step", "stick", "stone",
  "stones", "stop", "storm", "strength", "strike", "string", "sun", "survival", "swimming", "sword",
  "swords", "symbol", "table", "tailoring", "talisman", "target", "tent", "theft", "thong", "thorn",
  "thought", "thread", "throne", "throw", "thunder", "time", "tome", "tongue", "tongues", "tool",
  "tools", "torch", "touch", "tower", "tracking", "trade", "trailing", "trap", "travel", "treasure",
  "tree", "trick", "true", "trumpet", "tube", "tumbling", "turn", "turning", "twine", "unseen", "urn",
  "veil", "venom", "vest", "vial", "vision", "voice", "wagon", "wall", "wand", "wands", "ward",
  "warmth", "water", "wave", "wax", "weapon", "weapons", "weather", "weaving", "web", "wedge",
  "weight", "well", "wheel", "whip", "whistle", "wind", "wine", "wing", "wings", "wire", "wish",
  "wishes", "wood", "word", "words", "work", "world", "wound", "wounds", "wrath", "writing", "zone",
  "alertness", "squire", "scholar", "acrobat", "amazon", "gladiator", "outlaw", "swashbuckler",
  "cavalier", "samurai", "myrmidon", "charlatan", "gypsy", "jester", "minstrel", "skald", "thespian",
  "tinker", "stalker", "warden", "avenger", "inquisitor", "medic", "witch", "alchemist", "amazon",
  "commoner", "commoners", "veteran", "veterans", "acolyte", "acolytes",
  "spell scroll", "spell scrolls", "spell level", "spell levels",
  "ioun stone", "ioun stones", "figurine of wondrous power", "figurines of wondrous power",
]);

const SAFE_SINGLE_SPELLS = new Set([
  "antipathy", "atonement", "augury", "banishment", "blasphemy", "clairaudience", "clairvoyance",
  "cloudkill", "contagion", "contingency", "disintegrate", "enthrall", "exorcism", "eyebite",
  "feeblemind", "fireball", "fireshield", "firestorm", "geas", "hallucination", "hypnotism",
  "invisibility", "levitate", "levitation", "misdirection", "nondetection", "passwall",
  "permanency", "phantasm", "polymorph", "pyrotechnics", "reincarnate", "resurrection",
  "scrying", "shapechange", "simulacrum", "stoneskin", "telekinesis", "teleport", "teleportation",
  "thaumaturgy", "transmute",
]);

// Words that are too generic even inside <i>...</i> (only match if followed by " spell" / " spells").
const STRICT_SPELL_SUFFIX_ONLY = new Set([
  "aid", "air", "alarm", "armor", "bless", "blink", "blur", "calm", "chant", "charm", "command",
  "commune", "confusion", "darkness", "death", "dig", "divination", "doom", "dream", "emotion",
  "enchantment", "enlarge", "erase", "fear", "fly", "friends", "gate", "grease", "harm", "haste",
  "heal", "hold", "identify", "illusion", "item", "jump", "knock", "legend", "light", "magic",
  "maze", "mending", "message", "mirage", "moment", "morale", "poison", "prayer", "quest", "reduce",
  "regeneration", "repulsion", "restoration", "sanctuary", "seeking", "sending", "shatter",
  "shield", "silence", "sleep", "slow", "suggestion", "symbol", "tongues", "weakness", "web",
]);

const SAFE_SINGLE_SKILLS = new Set([
  "agriculture", "appraising", "armorer", "astrology", "blacksmithing", "bowyer", "carpentry",
  "charioteering", "cobbling", "engineering", "etiquette", "fletcher", "heraldry", "herbalism",
  "jousting", "leatherworking", "mountaineering", "navigation", "seamanship", "spellcraft",
  "stonemasonry", "tailoring", "ventriloquism", "weaponsmithing",
]);

const SAFE_SINGLE_ITEMS = new Set([
  "warhammer", "halberd", "glaive", "scimitar", "quarterstaff", "trident", "javelin", "crossbow",
  "caltrops", "tinderbox", "longsword", "broadsword", "shortsword", "longbow", "shortbow",
  "battleaxe", "handaxe", "morningstar", "chainmail", "platemail", "scalemail", "splintmail",
  "bandedmail", "ringmail", "bardiche", "bec de corbin", "bill-guisarme", "fauchard", "guisarme",
  "lucern hammer", "partisan", "ranseur", "spetum", "voulge", "khopesh", "katana", "wakizashi",
  "shuriken", "nunchaku", "bo stick", "cestus", "garrote", "arquebus", "blowgun", "bola", "cutlass",
  "rapier", "sabre", "stiletto", "dirk", "falchion", "flamberge", "claymore", "espadon",
  "brigandine", "astrolabe", "sextant", "spyglass", "hourglass", "manacles", "crowbar", "piton",
]);

const EXTRA_WEAPON_SYNONYMS = {
  "long sword": ["longsword", "longswords"],
  "longsword": ["long sword", "long swords"],
  "broad sword": ["broadsword", "broadswords"],
  "short sword": ["shortsword", "shortswords"],
  "bastard sword": ["bastard swords"],
  "two-handed sword": ["two-handed swords"],
  "long bow": ["longbow", "longbows"],
  "short bow": ["shortbow", "shortbows"],
  "composite long bow": ["composite longbow", "composite longbows"],
  "composite short bow": ["composite shortbow", "composite shortbows"],
  "battle axe": ["battleaxe", "battleaxes", "battle-axe"],
  "hand axe": ["handaxe", "handaxes", "hand-axe"],
  "morning star": ["morningstar", "morningstars"],
  "warhammer": ["war hammer", "war hammers"],
  "chain mail": ["chainmail"],
  "chainmail": ["chain mail"],
  "plate mail": ["platemail"],
  "scale mail": ["scalemail"],
  "splint mail": ["splintmail"],
  "banded mail": ["bandedmail"],
  "ring mail": ["ringmail"],
};

function packPriority(fileName) {
  const low = path.basename(fileName).toLowerCase();
  if (/player'?s?\s+handbook|^dd\s+phb\b|^set\s+1[_:\s]|^srd\s+3\.5\s+basic/i.test(low)) return 1;
  if (/dungeon\s+master'?s?\s+guide|^dd\s+dungeon\s+masters\s+guide|^set\s+2[_:\s]|^srd\s+3\.5\s+magic/i.test(low)) return 2;
  if (/monst(?:rous|er)\s+manual|^dd\s+mm\b|^set\s+3[_:\s]|^srd\s+3\.5\s+monsters/i.test(low)) return 3;
  if (/^3\.5e-(?:basicrules|spells|magicitems|monsters)|^dd5e\s+srd\b|^set\s+4[_:\s]|^srd\s+3\.5\s+spells/i.test(low)) return 4;
  if (/tome\s+of\s+magic|adventurer'?s?\s+compendium|^dd\s+basic\s+rules|^set\s+5[_:\s]/.test(low)) return 5;
  if (/demihuman\s+deities|vault\s+of\s+the\s+kraken|the\s+common\s+room|champions\s+of\s+mystara|wrath\s+of\s+the\s+immortals|dnd2024freerules/.test(low)) return 6;
  if (/complete\s+/.test(low) && !/world\s+of\s+greyhawk/.test(low)) return 7;
  if (/monsters\s+of\s+myth/.test(low)) return 8;
  return 20;
}

const isCoreOrSupplement = (filePath) => {
  const base = path.basename(filePath).toLowerCase();
  if (/descending\s+darkness|apeira\s+astra/.test(base)) return false;
  if (/^ad&d 2e (players handbook|dungeon master guide|monstrous manual|tome of magic|demihuman deities|complete )/.test(base)) return true;
  if (/^complete book of necromancers/.test(base)) return true;
  if (/^osric - monsters of myth/.test(base)) return true;
  if (/^d&d 3\.5e (player's handbook|dungeon master's guide|monster manual|adventurer's compendium|the common room)/.test(base)) return true;
  if (/^3\.5e-(basicrules|magicitems|monsters|spells)\.kpack$/.test(base)) return true;
  if (/^srd 3\.5 /.test(base)) return true;
  if (/^vault of the kraken/.test(base) && /3\.5e|player's guide/.test(base)) return true;
  if (/^set [1-5][_: ]/.test(base)) return true;
  if (/^(champions of mystara|wrath of the immortals)/.test(base)) return true;
  if (/^(dd phb deluxe|dd dungeon masters guide|dd mm monster manual|dd5e srd |dd basic rules|dnd2024freerules)/.test(base)) return true;
  return false;
};

const NPC_MODIFIER_TAIL_RE = /^(?:very\s+young|young\s+adult|mature\s+adult|very\s+old|great\s+wyrm|wyrmling|juvenile|adult|old|ancient|wyrm|hatchling|human\s+form|hybrid\s+form|animal\s+form|\w+\s+form|human\s+warrior|human\s+commoner|\d+(?:st|nd|rd|th)-level\s+\w+|small|medium|large|huge|gargantuan|colossal|tiny|diminutive|fine|elder|greater|lesser|average|noble|advanced\s+.*)$/i;

function expandAliases(name, type) {
  const out = new Set();
  const clean = String(name ?? "").replace(/\s*\[\d+\]\s*$/, "").trim();
  if (!clean) return [];
  const noParen = clean.replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim();
  const addWithPlural = (phrase) => {
    const p = phrase.trim();
    if (!p || p.length < 3) return;
    // Never emit dangling-preposition aliases like "Murder of" or "Magic Circle Against"
    if (/\b(?:of|the|a|an|in|on|at|to|for|with|from|by|and|or|against)$/i.test(p)) return;
    // Skip pluralizing single-word generic animals/nouns already blocked in AMBIGUOUS_PLAIN (keep classes & races!)
    if (type !== "class" && type !== "race" && !p.includes(" ") && AMBIGUOUS_PLAIN.has(p.toLowerCase())) return;
    out.add(p);
    if (type === "npc" || type === "item" || type === "class" || type === "race") {
      if (/\bdwarf$/i.test(p)) out.add(p.replace(/dwarf$/i, "dwarves"));
      else if (/\belf$/i.test(p)) out.add(p.replace(/elf$/i, "elves"));
      else if (/\bwolf$/i.test(p)) out.add(p.replace(/wolf$/i, "wolves"));
      else if (/\bthief$/i.test(p)) out.add(p.replace(/thief$/i, "thieves"));
      else if (/\bstaff$/i.test(p)) out.add(p.replace(/staff$/i, "staves"));
      else if (/\bman$/i.test(p)) out.add(p.replace(/man$/i, "men"));
      else if (/\blouse$/i.test(p)) out.add(p.replace(/louse$/i, "lice"));
      else if (/(?:s|x|z|ch|sh)$/i.test(p)) out.add(p + "es");
      else if (/[^aeiou]y$/i.test(p)) out.add(p.slice(0, -1) + "ies");
      else if (!/s$/i.test(p)) out.add(p + "s");
    }
  };
  if (!noParen.includes(",")) {
    addWithPlural(noParen);
    if (type === "npc" && /^human\s+warrior\s+skeleton$/i.test(noParen)) addWithPlural("Skeleton");
  } else {
    const parts = noParen.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length === 2) {
      // Natural order ONLY (never raw "Dwarf, Duergar" which falsely matches "dwarf, duergar" across commas!)
      addWithPlural(`${parts[1]} ${parts[0]}`);
      if (/^(potion|oil|ring|rod|staff|wand|scroll|cloak|boots|helm|amulet|horn|bag|dust|elixir|manual|tome|bracers|gauntlets|girdle|robe|mirror|bowl|brazier|censer|chime|cube|deck|gem|ioun|necklace|pearl|periapt|phylactery|scarab|sphere|stone|talisman)$/i.test(parts[0])) {
        addWithPlural(`${parts[0]} of ${parts[1]}`);
      }
      // Iconic base/sub-creature names (guard against age categories, forms, & class-level tails!)
      if (type === "npc") {
        if (parts[1].includes(" ") && !NPC_MODIFIER_TAIL_RE.test(parts[1])) addWithPlural(parts[1]);
        else if (/^(duergar|drow|svirfneblin|dracolisk|pit fiend|balor|marilith|glabrezu|vrock|hezrou|nalfeshnee|cornugon|gelugon|hamatula|osylvth|erinyes|abishai|baatezu|tanar'ri)$/i.test(parts[1])) {
          addWithPlural(parts[1]);
        }
        if (/^(skeleton)$/i.test(parts[0]) && /human\s+warrior/i.test(parts[1])) {
          addWithPlural("Skeleton");
        } else if (/^(zombie)$/i.test(parts[0]) && /human\s+commoner/i.test(parts[1])) {
          addWithPlural("Zombie");
        } else if (/^(basilisk|gargoyle|golem|hydra|lycanthrope|mummy|vampire|werewolf|wight|wraith|ghoul|ankheg|bulette|chimera|cockatrice|doppelganger|efreeti|djinni|gorgon|griffon|harpy|imp|kraken|manticore|medusa|minotaur|otyugh|owlbear|pegasus|rakshasa|roc|roper|salamander|sphinx|stirge|tarrasque|treant|troglodyte|unicorn|wyvern)$/i.test(parts[0])) {
          addWithPlural(parts[0]);
        }
      }
    } else if (parts.length === 3) {
      if (type === "npc" && /^(dragon|giant|golem|elemental|lycanthrope|beetle|bat|bear|snake|spider|baatezu|tanarri|yugoloth|genie|sphinx|beholder)/i.test(parts[0])) {
        if (!NPC_MODIFIER_TAIL_RE.test(parts[2])) {
          addWithPlural(`${parts[2]} ${parts[0]}`);
          if (parts[2].includes(" ")) addWithPlural(parts[2]);
        } else if (!NPC_MODIFIER_TAIL_RE.test(parts[1])) {
          addWithPlural(`${parts[2]} ${parts[1]} ${parts[0]}`);
        }
      } else {
        addWithPlural(`${parts[2]} ${parts[1]} ${parts[0]}`);
      }
    }
  }
  // Common AD&D 2E aliases for iconic MM monsters & PHB skills
  if (type === "npc" && /^mind flayer$/i.test(noParen)) addWithPlural("Illithid");
  if (type === "npc" && /^pegasus$/i.test(noParen)) out.add("pegasi");
  if (type === "skill" && /^blind[- ]fighting$/i.test(noParen)) {
    out.add("blind-fighting");
    out.add("blind fighting");
  }
  return [...out];
}

// ---------- 1. Build Shared Cross-Ruleset Index Once Across All Sibling Packs ----------

const siblingSet = new Set();
for (const dir of packsDirs) {
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith(".kpack") || f.startsWith(".")) continue;
    const full = path.resolve(path.join(dir, f));
    if (isCoreOrSupplement(full) || targetFiles.includes(full)) siblingSet.add(full);
  }
}
const siblingFiles = [...siblingSet].sort((a, b) => packPriority(a) - packPriority(b));

const globalEntityIndex = new Map(); // lowercase term -> { cls, recordname, displayName, kind, priority, contextOnly?, srcName }
const bookMeta = new Map(); // packName -> { name, firstPage, tocPage, chaptersByNum, appendicesByNum, tablesByNum, pageByTableNum, pageByPrintedNum, chapterPrintedPages, pagesByNorm, pagesList }

function registerGlobal(term, entry) {
  const key = term.trim().toLowerCase();
  if (!key || key.length < 3) return;
  const existing = globalEntityIndex.get(key);
  if (!existing || entry.priority < existing.priority) {
    globalEntityIndex.set(key, entry);
  }
}

console.log(`Building shared ruleset index across ${siblingFiles.length} packs in ${packsDirs.length} folder(s)...`);

for (const file of siblingFiles) {
  const prio = packPriority(file);
  let p;
  try {
    p = packs.readPack(file);
  } catch {
    continue;
  }
  const srcName = p.manifest?.name ?? p.info?.name ?? "";
  if (!srcName) continue;

  const meta = {
    name: srcName,
    firstPage: "",
    tocPage: "",
    chaptersByNum: new Map(),
    appendicesByNum: new Map(),
    tablesByNum: new Map(),
    pageByTableNum: new Map(),
    pageByPrintedNum: new Map(), // printed page number "42" -> { name, fgPath }
    chapterPrintedPages: new Map(), // fgPath -> Map("42" -> { name, fgPath }) for multi-booklet BECMI sets
    pagesByNorm: new Map(),
    pagesList: [],
  };

  // Index refpages across ALL refindex records (5E modules like PHB Deluxe & DMG can have 3-4 refindex records!)
  const refIndices = p.records.filter((r) => r.type === "refindex");
  const refPages = p.records.filter((r) => r.type === "refpage");
  const indexedPaths = new Set();
  const addIndexedPage = (pg, chMap, chIdx, chTotal = 0) => {
    const rn = pg?.listlink?.recordname;
    if (!rn) return "";
    const fullRn = rn.includes("@") ? rn : `${rn}@${srcName}`;
    indexedPaths.add(fullRn.split("@")[0]);
    const pName = String(pg.name ?? "").trim();
    if (!meta.firstPage) meta.firstPage = fullRn;
    if (/^(table of )?contents$/i.test(pName) && !meta.tocPage) meta.tocPage = fullRn;
    const kn = norm(pName);
    if (kn && !meta.pagesByNorm.has(kn)) meta.pagesByNorm.set(kn, { name: pName, fgPath: fullRn });
    if (pName && !meta.pagesList.some((x) => x.fgPath === fullRn)) {
      meta.pagesList.push({ name: pName, norm: kn, fgPath: fullRn });
    }
    const tm = /\bTable\s+(\d{1,3}(?:-\d{1,2})?)\b/i.exec(pName);
    if (tm && !meta.pageByTableNum.has(tm[1])) {
      meta.pageByTableNum.set(tm[1], { name: pName, fgPath: fullRn, cls: "reference_manualtextwide" });
    }
    // Parse exact printed page numbers embedded in PDF-converted page titles ("Title — p. 12", "Title — pp. 14–16")
    const pm = /(?:—|--|-)\s*(?:pp?\.)\s*(\d{1,3})(?:\s*[–\-]\s*(\d{1,3}))?\s*$/i.exec(pName);
    if (pm) {
      const lo = Number(pm[1]);
      const hi = pm[2] ? Math.min(lo + 10, Number(pm[2])) : lo;
      for (let pn = lo; pn <= hi; pn++) {
        const key = String(pn);
        if (!meta.pageByPrintedNum.has(key)) meta.pageByPrintedNum.set(key, { name: pName, fgPath: fullRn });
        if (chMap && !chMap.has(key)) chMap.set(key, { name: pName, fgPath: fullRn });
      }
    } else if (/^Set\s+[1-5]:/i.test(srcName) && typeof chIdx === "number" && chIdx >= 2 && chTotal <= 80) {
      // BECMI Set 1–5 booklet pages run 1:1 with PDF order (index 2 = p. 1, index 3 = p. 2, ...) when chapter isn't split into solo entries
      const key = String(chIdx - 1);
      if (!meta.pageByPrintedNum.has(key)) meta.pageByPrintedNum.set(key, { name: pName, fgPath: fullRn });
      if (chMap && !chMap.has(key)) chMap.set(key, { name: pName, fgPath: fullRn });
    }
    return fullRn;
  };
  for (const refIdx of refIndices) {
    if (!refIdx?.data) continue;
    const chs = chaptersOf(refIdx.data);
    for (const [, ch] of byOrder(chs)) {
      const chName = String(ch.name ?? "").trim();
      let firstChPage = "";
      const chPageMap = new Map();
      const chPages = [];
      const chTotal = byOrder(ch.refpages).length + byOrder(ch.subchapters).reduce((sum, [, sc]) => sum + byOrder(sc.refpages).length, 0);
      let chIdx = 0;
      for (const [, pg] of byOrder(ch.refpages)) {
        const fullRn = addIndexedPage(pg, chPageMap, chIdx++, chTotal);
        if (fullRn) {
          chPages.push(fullRn);
          if (!firstChPage) firstChPage = fullRn;
        }
      }
      for (const [, sc] of byOrder(ch.subchapters)) {
        for (const [, pg] of byOrder(sc.refpages)) {
          const fullRn = addIndexedPage(pg, chPageMap, chIdx++, chTotal);
          if (fullRn) {
            chPages.push(fullRn);
            if (!firstChPage) firstChPage = fullRn;
          }
        }
      }
      if (chPageMap.size) {
        for (const fp of chPages) meta.chapterPrintedPages.set(fp, chPageMap);
      }
      if (!firstChPage) continue;
      const cm = /^Chapter\s+(\d+|One|Two|Three|Four|Five|Six|Seven|Eight|Nine|Ten|Eleven|Twelve|Thirteen|Fourteen|Fifteen|Sixteen)\b/i.exec(chName);
      if (cm) {
        const cn = parseChapterNum(cm[1]);
        if (cn && !meta.chaptersByNum.has(cn)) meta.chaptersByNum.set(cn, { name: chName, fgPath: firstChPage });
      }
      const am = /^Appendix\s+(\d+|[A-Z])\b/i.exec(chName) || (/^Appendix\b/i.test(chName) ? ["", "1"] : null);
      if (am && !meta.appendicesByNum.has(am[1].toUpperCase())) {
        meta.appendicesByNum.set(am[1].toUpperCase(), { name: chName, fgPath: firstChPage });
      }
    }
  }
  // Only fall back to standalone refpages when a book has NO refindex (prevents linking to unlisted orphan refpages!)
  if (!indexedPaths.size) {
    for (const rp of refPages) {
      const fp = rp.data?.fgPath;
      if (!fp) continue;
      const kn = norm(rp.name);
      if (kn && !meta.pagesByNorm.has(kn)) meta.pagesByNorm.set(kn, { name: rp.name, fgPath: fp });
      meta.pagesList.push({ name: rp.name, norm: kn, fgPath: fp });
      if (!meta.firstPage) meta.firstPage = fp;
      if (/^(table of )?contents$/i.test(String(rp.name ?? "").trim())) meta.tocPage = fp;
      const tm = /\bTable\s+(\d{1,3}(?:-\d{1,2})?)\b/i.exec(rp.name || "");
      if (tm && !meta.pageByTableNum.has(tm[1])) {
        meta.pageByTableNum.set(tm[1], { name: rp.name, fgPath: fp, cls: "reference_manualtextwide" });
      }
    }
  }

  // Only add records from core/supplement books into the cross-book global entity index
  // (adventures should link TO core books, not pollute core rules with adventure-specific NPCs)
  const indexIntoGlobal = isCoreOrSupplement(file);

  for (const r of p.records) {
    const fgPath = r.data?.fgPath;
    if (!fgPath) continue;
    const type = r.type;
    if (type === "table" || type === "tables") {
      const m = /\bTable\s+(\d{1,3}(?:-\d{1,2})?)\b/i.exec(r.name || "");
      if (m) {
        const num = m[1];
        const prev = meta.tablesByNum.get(num);
        if (!prev || (!r.name.includes(",") && prev.name.includes(",")) || r.name.length < prev.name.length) {
          meta.tablesByNum.set(num, { name: r.name, fgPath, cls: "table" });
        }
      }
      continue;
    }
    if (!indexIntoGlobal) continue;
    const normType = type === "spelldesc" ? "spell" : type;
    if (!["npc", "spell", "item", "class", "race", "skill", "feat", "background"].includes(normType)) continue;
    if (!r.name || r.name.length < 3) continue;

    let subPrio = prio * 10;
    if (normType === "npc" && /\((adult|old|very old|venerable|wyrm|great wyrm|hatchling|very young|young)\)/i.test(r.name)) subPrio += 3;
    if (normType === "npc" && /\(juvenile\)/i.test(r.name)) subPrio += 1;
    if (normType === "npc" && (/familiar\)/i.test(r.name) || /\(Castle Mistamere/i.test(r.name))) continue;
    if (normType === "npc" && /^(?:barbarian|bard|cleric|druid|fighter|monk|paladin|ranger|rogue|sorcerer|wizard|adept|aristocrat|commoner|expert|warrior)\s+\d+/i.test(r.name)) continue;
    if (normType === "item" && (/\((?:poor|broken|alignment)\)/i.test(r.name) || /^Spell,\s+\d+(?:st|nd|rd|th)?-level$/i.test(r.name))) continue;

    const aliases = expandAliases(r.name, normType);
    for (const a of aliases) {
      const low = a.toLowerCase();
      if (normType === "item" && EXTRA_WEAPON_SYNONYMS[low]) {
        for (const syn of EXTRA_WEAPON_SYNONYMS[low]) {
          registerGlobal(syn, { cls: "item", recordname: fgPath, displayName: r.name, kind: "item", priority: subPrio + 1, srcName });
        }
      }
      const words = low.split(/\s+/);
      const isSingle = words.length === 1;
      if (normType === "class" || normType === "race") {
        if (low === "human" || low === "humans") continue;
        if (prio > 1 && (isSingle || AMBIGUOUS_PLAIN.has(low))) continue;
        registerGlobal(low, { cls: normType, recordname: fgPath, displayName: r.name, kind: normType, priority: subPrio + 2, srcName });
        continue;
      }
      if (normType === "feat") {
        // Multi-word feats (Power Attack, Weapon Focus, Craft Construct, Quicken Spell, etc.) are super clean!
        if (isSingle || AMBIGUOUS_PLAIN.has(low) || low.length < 8) continue;
        if (low === "armor proficiency" || low === "shield proficiency" || low === "ability score improvement" || low === "magic initiate") continue;
        registerGlobal(low, { cls: "feat", recordname: fgPath, displayName: r.name, kind: "feat", priority: subPrio + 3, srcName });
        continue;
      }
      if (normType === "background") {
        if (isSingle || AMBIGUOUS_PLAIN.has(low) || low.length < 10) continue;
        if (/^(the |a |an )/.test(low)) continue;
        registerGlobal(low, { cls: "background", recordname: fgPath, displayName: r.name, kind: "class", priority: subPrio + 6, srcName });
        continue;
      }
      if (normType === "skill") {
        if (isSingle && !SAFE_SINGLE_SKILLS.has(low)) continue;
        if (AMBIGUOUS_PLAIN.has(low)) continue;
        registerGlobal(low, { cls: "skill", recordname: fgPath, displayName: r.name, kind: "skill", priority: subPrio + 5, srcName });
        continue;
      }
      if (normType === "spell") {
        if (isSingle) {
          if (SAFE_SINGLE_SPELLS.has(low)) {
            registerGlobal(low, { cls: "spell", recordname: fgPath, displayName: r.name, kind: "spell", priority: subPrio, srcName });
          } else if (low.length >= 3 && !["for", "the", "and", "all", "one", "two", "age", "air", "day", "end", "eye", "man", "map", "oil", "way"].includes(low)) {
            registerGlobal(low, { cls: "spell", recordname: fgPath, displayName: r.name, kind: "spell", priority: subPrio, contextOnly: true, requireSpellWord: STRICT_SPELL_SUFFIX_ONLY.has(low), srcName });
          }
          continue;
        }
        if (AMBIGUOUS_PLAIN.has(low)) continue;
        if (low === "spell resistance" || low === "darkvision" || low === "infravision" || low === "magic weapon") {
          registerGlobal(low, { cls: "spell", recordname: fgPath, displayName: r.name, kind: "spell", priority: subPrio, contextOnly: true, requireSpellWord: false, srcName });
          continue;
        }
        registerGlobal(low, { cls: "spell", recordname: fgPath, displayName: r.name, kind: "spell", priority: subPrio, srcName });
        continue;
      }
      if (normType === "npc") {
        if (AMBIGUOUS_PLAIN.has(low)) continue;
        if (isSingle && low.length < 5) continue;
        if (/^(common|small|large|medium|normal|wild|domestic)\s+(man|men|woman|dog|cat|bird|fish|horse|cow|pig|rat|bat)$/i.test(low)) continue;
        registerGlobal(low, { cls: "npc", recordname: fgPath, displayName: r.name, kind: "npc", priority: subPrio + 1, srcName });
        continue;
      }
      if (normType === "item") {
        if (AMBIGUOUS_PLAIN.has(low)) continue;
        if (isSingle && !SAFE_SINGLE_ITEMS.has(low)) continue;
        if (/^(small|large|medium|iron|steel|wood|wooden|leather|cloth|silk|gold|silver|copper|glass|clay|stone)\s+(box|bag|sack|pot|pan|cup|bowl|case|chest|door|key|ring|rod|staff|wand|shield|armor|sword|axe|bow|arrow|bolt|coin|piece|gem|book|scroll|potion|vial|flask|bottle|jar|rope|chain|nail|spike|pin|hook|pipe|lamp|lantern|torch|candle|oil|cloth|cloak|robe|boots|gloves|belt|hat|helm|cap|mask|mirror|horn|drum|flute|lute|harp)s?$/i.test(low)) continue;
        registerGlobal(low, { cls: "item", recordname: fgPath, displayName: r.name, kind: "item", priority: subPrio + 2, srcName });
      }
    }
  }

  bookMeta.set(srcName, meta);
}

// ---------- 2. Cross-Book Alias & Printed Page-Number Maps (Verified Against Live Packs) ----------

function findBookPage(bookName, keywords) {
  const m = bookMeta.get(bookName);
  if (!m) return null;
  for (const kw of keywords) {
    const kn = norm(kw);
    if (m.pagesByNorm.has(kn)) return m.pagesByNorm.get(kn);
  }
  for (const kw of keywords) {
    const kn = norm(kw);
    const hit = m.pagesList.find((p) => p.norm.includes(kn));
    if (hit) return { name: hit.name, fgPath: hit.fgPath };
  }
  return m.tocPage ? { name: m.name, fgPath: m.tocPage } : m.firstPage ? { name: m.name, fgPath: m.firstPage } : null;
}

// Dynamically detect the active ruleset's core PHB / DMG / MM & BECMI Set 1–5 book names
const PHB_NAME = [...bookMeta.keys()].find((k) => /player'?s?\s+handbook|^DD PHB\b/i.test(k)) || "AD&D 2E Players Handbook";
const DMG_NAME = [...bookMeta.keys()].find((k) => /dungeon\s+master'?s?\s+guide/i.test(k)) || "AD&D 2E Dungeon Master Guide";
const MM_NAME = [...bookMeta.keys()].find((k) => /monst(?:rous|er)\s+manual/i.test(k)) || "AD&D 2E Monstrous Manual";
const BECMI_BASIC = [...bookMeta.keys()].find((k) => /^Set\s+1:/i.test(k)) || "Set 1: Basic Rules";
const BECMI_EXPERT = [...bookMeta.keys()].find((k) => /^Set\s+2:/i.test(k)) || "Set 2: Expert Rules";
const BECMI_COMPANION = [...bookMeta.keys()].find((k) => /^Set\s+3:/i.test(k)) || "Set 3: Companion Rules";
const BECMI_MASTER = [...bookMeta.keys()].find((k) => /^Set\s+4:/i.test(k)) || "Set 4: Master Rules";
const BECMI_IMMORTALS = [...bookMeta.keys()].find((k) => /^Set\s+5:/i.test(k)) || "Set 5: Immortals Rules";
const IS_35E = /3\.5e/i.test(PHB_NAME) || /3\.5e/i.test(DMG_NAME);

// Verified printed page -> VTT page resolver for AD&D 2E, D&D 3.5E, and D&D BECMI Set 1–5
function resolvePrintedBookPage(bookName, pageNum, selfPath = "") {
  const n = Number(pageNum);
  if (!Number.isFinite(n)) return null;
  const bm = bookMeta.get(bookName);
  // 1. Exact printed page lookup (covers ALL PDF-converted BECMI books & boxed sets!)
  if (bm) {
    const chMap = selfPath ? bm.chapterPrintedPages?.get(selfPath) : null;
    if (chMap?.has(String(n))) return chMap.get(String(n));
    if (bm.pageByPrintedNum?.has(String(n))) return bm.pageByPrintedNum.get(String(n));
  }
  if (bookName === BECMI_BASIC) {
    if (n >= 13 && n <= 22) return findBookPage(BECMI_BASIC, ["Solo Adventure", "Start here"]);
    if (n >= 23 && n <= 33) return findBookPage(BECMI_BASIC, ["Fighter", "Cleric", "Magic-User", "Thief"]);
    if (n >= 34 && n <= 47) return findBookPage(BECMI_BASIC, ["Dwarf", "Elf", "Halfling", "Spells"]);
    if (n >= 48 && n <= 54) return findBookPage(BECMI_BASIC, ["Equipment", "Alignment", "Encumbrance", "Adjustments"]);
    if (n >= 55 && n <= 64) return findBookPage(BECMI_BASIC, ["Combat", "Experience", "Adventuring"]);
  }
  if (IS_35E) {
    if (bookName === PHB_NAME) {
      const m = bookMeta.get(PHB_NAME);
      if (!m) return null;
      if (n >= 6 && n <= 10) return m.chaptersByNum.get("1") || findBookPage(PHB_NAME, ["Abilities"]);
      if (n >= 11 && n <= 21) return m.chaptersByNum.get("2") || findBookPage(PHB_NAME, ["Races"]);
      if (n >= 22 && n <= 60) return m.chaptersByNum.get("3") || findBookPage(PHB_NAME, ["Classes"]);
      if (n >= 61 && n <= 86) return m.chaptersByNum.get("4") || findBookPage(PHB_NAME, ["Skills"]);
      if (n >= 87 && n <= 102) return m.chaptersByNum.get("5") || findBookPage(PHB_NAME, ["Feats"]);
      if (n >= 103 && n <= 110) return m.chaptersByNum.get("6") || findBookPage(PHB_NAME, ["Description", "Alignment"]);
      if (n >= 111 && n <= 132) return m.chaptersByNum.get("7") || findBookPage(PHB_NAME, ["Equipment"]);
      if (n >= 133 && n <= 160) return m.chaptersByNum.get("8") || findBookPage(PHB_NAME, ["Combat"]);
      if (n >= 161 && n <= 168) return findBookPage(PHB_NAME, ["Breaking and Entering", "Smashing an Object", "Table 9-9", "Adventuring"]);
      if (n >= 169 && n <= 180) return m.chaptersByNum.get("10") || findBookPage(PHB_NAME, ["Magic"]);
      if (n >= 181) return m.chaptersByNum.get("11") || findBookPage(PHB_NAME, ["Spells"]);
    }
    if (bookName === DMG_NAME) {
      const m = bookMeta.get(DMG_NAME);
      if (!m) return null;
      if (n >= 1 && n <= 35) return m.chaptersByNum.get("1") || findBookPage(DMG_NAME, ["Running the Game"]);
      if (n >= 36 && n <= 47) return m.chaptersByNum.get("2") || findBookPage(DMG_NAME, ["Using the Rules", "Experience"]);
      if (n >= 48 && n <= 66) return m.chaptersByNum.get("3") || findBookPage(DMG_NAME, ["Adventures", "Water", "Ships"]);
      if (n >= 67 && n <= 95) return findBookPage(DMG_NAME, ["Dungeon Terrain", "Walls", "Doors", "Traps", "Adventures"]);
      if (n >= 96 && n <= 109) return m.chaptersByNum.get("4") || findBookPage(DMG_NAME, ["Nonplayer Characters", "NPCs"]);
      if (n >= 110 && n <= 126) return findBookPage(DMG_NAME, ["Sample Traps", "Mechanical Traps", "Traps"]);
      if (n >= 127 && n <= 175) return m.chaptersByNum.get("5") || findBookPage(DMG_NAME, ["Campaigns"]);
      if (n >= 176 && n <= 200) return m.chaptersByNum.get("6") || findBookPage(DMG_NAME, ["Prestige Classes", "Characters"]);
      if (n >= 201 && n <= 288) return m.chaptersByNum.get("7") || findBookPage(DMG_NAME, ["Magic Items"]);
      if (n >= 289 && n <= 295) return findBookPage(DMG_NAME, ["Special Abilities", "Disease", "Glossary"]);
      if (n >= 296 && n <= 298) return findBookPage(DMG_NAME, ["Poison"]);
      if (n >= 299 && n <= 305) return findBookPage(DMG_NAME, ["Suffocation", "Drowning", "Conditions", "Glossary"]);
      return findBookPage(DMG_NAME, ["Glossary", "Using the Rules"]);
    }
    if (bookName === MM_NAME) {
      if (n >= 303 && n <= 305) return findBookPage(MM_NAME, ["Craft Construct", "Monster Feats", "Feats"]);
      if (n >= 290 && n <= 316) return findBookPage(MM_NAME, ["Special Abilities", "Types", "Glossary", "Improving Monsters"]);
      return findBookPage(MM_NAME, ["Table of Contents", "Introduction"]);
    }
  }
  if (bookName === PHB_NAME) {
    const m = bookMeta.get(PHB_NAME);
    if (!m) return null;
    if (n >= 14 && n <= 15) return findBookPage(PHB_NAME, ["Strength", "Chapter 1"]);
    if (n === 16) return m.pageByTableNum.get("4") || findBookPage(PHB_NAME, ["Intelligence", "Table 4"]);
    if (n >= 17 && n <= 19) return findBookPage(PHB_NAME, ["Wisdom", "Charisma", "Ability Scores"]);
    if (n >= 20 && n <= 24) return m.chaptersByNum.get("2") || findBookPage(PHB_NAME, ["Player Character Races"]);
    if (n >= 25 && n <= 26) return findBookPage(PHB_NAME, ["Fighter", "Warrior"]);
    if (n === 27) return findBookPage(PHB_NAME, ["Paladin"]);
    if (n >= 28 && n <= 29) return findBookPage(PHB_NAME, ["Ranger"]);
    if (n >= 30 && n <= 32) return findBookPage(PHB_NAME, ["Wizard", "Mage"]);
    if (n >= 33 && n <= 34) return findBookPage(PHB_NAME, ["Priest", "Cleric", "Experience Levels"]);
    if (n >= 35 && n <= 37) return findBookPage(PHB_NAME, ["Druid"]);
    if (n >= 38 && n <= 40) return m.pageByTableNum.get("26") || findBookPage(PHB_NAME, ["Thief", "Thieving Skill"]);
    if (n >= 41 && n <= 43) return findBookPage(PHB_NAME, ["Bard", "Charisma"]);
    if (n >= 44 && n <= 49) return m.chaptersByNum.get("4") || findBookPage(PHB_NAME, ["Alignment"]);
    if (n >= 50 && n <= 56) return m.pageByTableNum.get("37") || findBookPage(PHB_NAME, ["Nonweapon Proficiencies", "Proficiencies"]);
    if (n >= 57 && n <= 64) return findBookPage(PHB_NAME, ["Nonweapon Proficiency Descriptions", "Proficiencies"]);
    if (n >= 65 && n <= 75) return m.chaptersByNum.get("6") || findBookPage(PHB_NAME, ["Money and Equipment"]);
    if (n >= 76 && n <= 79) return findBookPage(PHB_NAME, ["Encumbrance", "Transport", "Animals"]);
    if (n >= 80 && n <= 86) return m.chaptersByNum.get("7") || findBookPage(PHB_NAME, ["Magic"]);
    if (n >= 87 && n <= 108) return m.chaptersByNum.get("9") || findBookPage(PHB_NAME, ["Combat"]);
    if (n >= 109 && n <= 124) return findBookPage(PHB_NAME, ["Experience", "Vision", "Time and Movement"]);
    if (n >= 125) return findBookPage(PHB_NAME, ["Wizard Spells", "Priest Spells", "Spells"]);
  }
  if (bookName === DMG_NAME) {
    const m = bookMeta.get(DMG_NAME);
    if (!m) return null;
    if (n >= 12 && n <= 15) return m.pageByTableNum.get("7") || findBookPage(DMG_NAME, ["Racial Level Restrictions", "Table 7"]);
    if (n >= 16 && n <= 23) return m.chaptersByNum.get("3") || findBookPage(DMG_NAME, ["Player Character Classes"]);
    if (n >= 24 && n <= 31) return m.chaptersByNum.get("4") || findBookPage(DMG_NAME, ["Alignment"]);
    if (n >= 32 && n <= 35) return findBookPage(DMG_NAME, ["Expenses", "Money and Equipment"]);
    if (n === 36) return findBookPage(DMG_NAME, ["Horse Quality", "Quality of Equipment"]);
    if (n >= 37 && n <= 39) return findBookPage(DMG_NAME, ["Damaging Equipment", "Magic"]);
    if (n >= 40 && n <= 49) return m.chaptersByNum.get("7") || findBookPage(DMG_NAME, ["Magic"]);
    if (n >= 50 && n <= 71) return m.chaptersByNum.get("9") || findBookPage(DMG_NAME, ["Combat"]);
    if (n >= 72 && n <= 74) return findBookPage(DMG_NAME, ["Poison", "Special Damage"]);
    if (n >= 75 && n <= 82) return findBookPage(DMG_NAME, ["Healing", "Character Death", "Combat"]);
    if (n >= 83 && n <= 95) return m.chaptersByNum.get("10") || findBookPage(DMG_NAME, ["Treasure and Magical Items"]);
    if (n >= 96 && n <= 106) return m.pageByTableNum.get("56") || findBookPage(DMG_NAME, ["Encounter Reactions", "Encounters"]);
    if (n >= 107 && n <= 122) return m.chaptersByNum.get("12") || findBookPage(DMG_NAME, ["NPCs", "Hirelings"]);
    if (n >= 123 && n <= 134) return findBookPage(DMG_NAME, ["Disease", "Time and Movement"]);
    if (n >= 135 && n <= 145) return m.tablesByNum.get("88") || findBookPage(DMG_NAME, ["Magical Items", "Table 88"]);
    if (n >= 146) return m.appendicesByNum.get("3") || findBookPage(DMG_NAME, ["Magical Item Descriptions"]);
  }
  if (bookName === MM_NAME) {
    return findBookPage(MM_NAME, ["The Monsters", "Contents"]);
  }
  const m = bookMeta.get(bookName);
  if (!m) return null;
  // Estimate section proportionally by printed page number (most Complete Handbooks are ~128 pages)
  if (m.pagesList.length > 5 && n > 0 && n <= 160) {
    const frac = Math.min(0.95, Math.max(0.02, n / 128));
    const idx = Math.min(m.pagesList.length - 1, Math.floor(frac * m.pagesList.length));
    return m.pagesList[idx];
  }
  return m.tocPage ? { name: m.name, fgPath: m.tocPage } : m.firstPage ? { name: m.name, fgPath: m.firstPage } : null;
}

// Book name regex aliases -> canonical pack name
const BOOK_ALIASES = [
  [/^(?:the\s+)?Player'?s?\s+Handboo[kd]$/i, PHB_NAME],
  [/^(?:the\s+)?PHB?$/i, PHB_NAME],
  [/^(?:the\s+)?Dungeon\s+Master'?s?\s+Guide$/i, DMG_NAME],
  [/^(?:the\s+)?DMG$/i, DMG_NAME],
  [/^(?:the\s+)?Monst(?:rous|er)\s+Manual$/i, MM_NAME],
  [/^(?:the\s+)?MM$/i, MM_NAME],
  [/^(?:the\s+)?(?:D&D\s+)?Basic\s+(?:Set|Rules|Rulebook)$/i, BECMI_BASIC],
  [/^(?:the\s+)?Player'?s?\s+Manual$/i, BECMI_BASIC],
  [/^(?:the\s+)?Dungeon\s+Master'?s?\s+Rulebook$/i, BECMI_BASIC],
  [/^(?:the\s+)?(?:D&D\s+)?Expert\s+(?:Set|Rules|Rulebook)$/i, BECMI_EXPERT],
  [/^(?:the\s+)?(?:D&D\s+)?Companion\s+(?:Set|Rules|Rulebook)$/i, BECMI_COMPANION],
  [/^(?:the\s+)?(?:Players?|Dungeon\s+Masters?)\s+Companion$/i, BECMI_COMPANION],
  [/^(?:the\s+)?(?:D&D\s+)?Master\s+(?:Set|Rules|Rulebook)$/i, BECMI_MASTER],
  [/^(?:the\s+)?(?:D&D\s+)?Immortals?\s+(?:Set|Rules|Rulebook)$/i, BECMI_IMMORTALS],
  [/^(?:the\s+)?Tome\s+of\s+Magic$/i, "AD&D 2E Tome of Magic"],
  [/^(?:the\s+)?Demihuman\s+Deities$/i, "AD&D 2E Demihuman Deities"],
  [/^(?:the\s+)?Complete\s+Barbarian'?s?\s+Handbook$/i, "AD&D 2E Complete Barbarian's Handbook"],
  [/^(?:the\s+)?Complete\s+Bard'?s?\s+Handbook$/i, "AD&D 2E Complete Bard's Handbook"],
  [/^(?:the\s+)?Complete\s+Book\s+of\s+Dwarves$/i, "AD&D 2E Complete Book of Dwarves"],
  [/^(?:the\s+)?Complete\s+Book\s+of\s+Elves$/i, "AD&D 2E Complete Book of Elves"],
  [/^(?:the\s+)?Complete\s+Book\s+of\s+Gnomes\s+and\s+Halflings$/i, "AD&D 2E Complete Book of Gnomes and Halflings"],
  [/^(?:the\s+)?Complete\s+Book\s+of\s+Humanoids$/i, "AD&D 2E Complete Book of Humanoids"],
  [/^(?:the\s+)?Complete\s+Druid'?s?\s+Handbook$/i, "AD&D 2E Complete Druid's Handbook"],
  [/^(?:the\s+)?Complete\s+Fighter'?s?\s+Handbook$/i, "AD&D 2E Complete Fighter's Handbook"],
  [/^(?:the\s+)?Complete\s+Paladin'?s?\s+Handbook$/i, "AD&D 2E Complete Paladin's Handbook"],
  [/^(?:the\s+)?Complete\s+Priest'?s?\s+Handbook$/i, "AD&D 2E Complete Priest's Handbook"],
  [/^(?:the\s+)?Complete\s+Ranger'?s?\s+Handbook$/i, "AD&D 2E Complete Ranger's Handbook"],
  [/^(?:the\s+)?Complete\s+Thief'?s?\s+Handbook$/i, "AD&D 2E Complete Thief's Handbook"],
  [/^(?:the\s+)?Complete\s+Wizard'?s?\s+Handbook$/i, "AD&D 2E Complete Wizard's Handbook"],
  [/^(?:the\s+)?Complete\s+Book\s+of\s+Necromancers$/i, "Complete Book of Necromancers 2e"],
];

function matchBookName(str) {
  const s = str.trim();
  for (const [re, canon] of BOOK_ALIASES) {
    if (re.test(s) && bookMeta.has(canon)) return canon;
  }
  return "";
}

const BOOK_NAME_SRC = [
  "Player's Handbook", "Players Handbook", "Player's Handbood",
  "Dungeon Master's Guide", "Dungeon Masters Guide", "Dungeon Master Guide",
  "Monstrous Manual", "Monster Manual", "Tome of Magic", "Demihuman Deities",
  "Complete Barbarian's Handbook", "Complete Bard's Handbook",
  "Complete Book of Dwarves", "Complete Book of Elves",
  "Complete Book of Gnomes and Halflings", "Complete Book of Humanoids",
  "Complete Druid's Handbook", "Complete Fighter's Handbook",
  "Complete Paladin's Handbook", "Complete Priest's Handbook",
  "Complete Ranger's Handbook", "Complete Thief's Handbook",
  "Complete Wizard's Handbook", "Complete Book of Necromancers",
  "D&D Basic Set", "D&D Basic Rules", "Basic Set", "Basic Rules", "Basic Rulebook",
  "Player's Manual", "Players Manual", "Dungeon Master's Rulebook", "Dungeon Masters Rulebook",
  "D&D Expert Set", "D&D Expert Rules", "Expert Set", "Expert Rules", "Expert Rulebook",
  "D&D Companion Set", "D&D Companion Rules", "Companion Set", "Companion Rules",
  "Players Companion", "Dungeon Masters Companion",
  "D&D Master Set", "D&D Master Rules", "Master Set", "Master Rules",
  "D&D Immortals Set", "D&D Immortals Rules", "Immortals Set", "Immortals Rules",
  "PHB", "DMG", "MM", "PH",
].map(escRegex).join("|");

// Cross-book page citation patterns (strictly guarded against "pop. 4,789"!):
const XBOOK_PAGE_RE1 = new RegExp(
  `\\b((?:the\\s+)?(?:${BOOK_NAME_SRC}))(?:\\s*,?\\s*|\\s*\\(\\s*)(?<![A-Za-z])(?:pages?|pp?\\.)\\s*(\\d{1,3})(?:\\s*(?:[\\-\\u2013,]|through|to)\\s*\\d{1,3})?\\s*\\)?`,
  "gi"
);
const XBOOK_PAGE_RE2 = new RegExp(
  `(?<![A-Za-z])(?:on\\s+|see\\s+)?(?:pages?|pp?\\.)\\s*(\\d{1,3})(?:\\s*(?:[\\-\\u2013,]|through|to)\\s*\\d{1,3})?\\s+(?:of|in)\\s+(?:the\\s+)?(${BOOK_NAME_SRC})\\b`,
  "gi"
);
// Standalone same-book page citations (never match "pop. 4,789", "PDF p. 2", or "— p. 3"!)
const SAME_BOOK_PAGE_RE = /(?<![A-Za-z])(?:(?:see|on|in|turn\s+to)\s+)?(?<!PDF\s)(?<!—\s*)(?:pages?|pp?\.)\s*(\d{1,3})(?:\s*[\-\u2013,]\s*\d{1,3})?\b/gi;

// Compile global entity matchers once
const plainTerms = [];
const contextTerms = [];
for (const [term, entry] of globalEntityIndex.entries()) {
  if (entry.contextOnly) contextTerms.push(term);
  else plainTerms.push(term);
}
plainTerms.sort((a, b) => b.length - a.length);
contextTerms.sort((a, b) => b.length - a.length);

function buildMatchers(terms, chunkSize = 400) {
  const out = [];
  for (let i = 0; i < terms.length; i += chunkSize) {
    const slice = terms.slice(i, i + chunkSize).map(escRegex);
    out.push(new RegExp(`(?<![A-Za-z0-9\\-])(${slice.join("|")})(?![A-Za-z0-9\\-])`, "gi"));
  }
  return out;
}

const plainMatchers = buildMatchers(plainTerms);
const contextSpellRegex = contextTerms.length
  ? new RegExp(`(?<![A-Za-z0-9\\-])(${contextTerms.map(escRegex).join("|")})(?![A-Za-z0-9\\-])`, "gi")
  : null;

const CHAPTER_REF_RE = /\bChapter\s+(\d{1,2}|One|Two|Three|Four|Five|Six|Seven|Eight|Nine|Ten|Eleven|Twelve|Thirteen|Fourteen|Fifteen|Sixteen)(?:\s*[:\-–—]\s*[A-Z][A-Za-z0-9 ,'"&\-–—]+)?\b/g;
const APPENDIX_REF_RE = /\bAppendix(?:\s+(\d{1,2}|[A-Z]))?(?:\s*:\s*[A-Z][A-Za-z0-9 ,'"&\-–—]+)?\b/g;
const TABLE_REF_RE = /\bTable\s+(\d{1,3}(?:-\d{1,2})?)\b/g;

console.log(`Shared index ready: ${globalEntityIndex.size} terms across ${bookMeta.size} books.\n`);

// ---------- 3. Enrich One Pack ----------

function parseXmlFragment(xml) {
  const parser = new DOMParser({ errorHandler: { warning: () => {}, error: () => {}, fatalError: () => {} } });
  const doc = parser.parseFromString(`<root>${xml}</root>`, "text/xml");
  return doc?.documentElement ?? null;
}

function serializeChildren(node) {
  let out = "";
  for (let c = node.firstChild; c; c = c.nextSibling) {
    if (c.nodeType === 3 || c.nodeType === 4) {
      out += escXml(c.nodeValue ?? "");
    } else if (c.nodeType === 1) {
      const tag = c.tagName;
      let attrs = "";
      if (c.attributes) {
        for (let i = 0; i < c.attributes.length; i++) {
          const a = c.attributes[i];
          attrs += ` ${a.name}="${escXml(a.value)}"`;
        }
      }
      const inner = serializeChildren(c);
      if (!inner && (tag === "br" || tag === "p")) out += tag === "br" ? "<br/>" : "<p/>";
      else out += `<${tag}${attrs}>${inner}</${tag}>`;
    }
  }
  return out;
}

const LIST_OF = {
  refpage: "pages", npc: "npcs", item: "items", spell: "spells", spelldesc: "spells",
  encounter: "story", story: "story", storytemplate: "story", battle: "encounters",
  battlerandom: "encounters", treasureparcels: "parcels", treasureparcel: "parcels",
  table: "tables", tables: "tables", image: "images", quest: "quests", vehicle: "vehicles",
  location: "locations", class: "classes", race: "races", feat: "feats", skill: "skills",
  pregencharsheet: "characters", card: "cards", deck: "cards", note: "notes", effect: "effects",
};

function enrichPack(packFile) {
  const backupDir = path.join(path.dirname(packFile), ".enrich-backup");
  const backupFile = path.join(backupDir, path.basename(packFile));
  const sourceFile = fromBackup && fs.existsSync(backupFile) ? backupFile : packFile;

  const rawBytes = fs.readFileSync(sourceFile);
  const zipEntries = unzipSync(rawBytes);
  const manifest = JSON.parse(strFromU8(zipEntries["kraken-pack.json"]));
  let records = JSON.parse(strFromU8(zipEntries["records.json"]));
  const packName = manifest.name;

  // Remove standalone "Fantasy Grounds Conversion" credit pages/encounters (e.g. Gnomes & Halflings)
  const removedFgPaths = new Set();
  records = records.filter((r) => {
    const cleanName = String(r.name ?? "").replace(/^\d+(?:\.\d+)*\s+/, "").trim();
    if (/^Fantasy\s+Grounds\s+Conversion$/i.test(cleanName)) {
      if (r.data?.fgPath) removedFgPaths.add(r.data.fgPath.split("@")[0]);
      return false;
    }
    return true;
  });
  const refIdxPre = records.find((r) => r.type === "refindex");
  if (refIdxPre?.data) {
    for (const [, ch] of byOrder(chaptersOf(refIdxPre.data))) {
      for (const [, sc] of byOrder(ch.subchapters)) {
        if (!sc.refpages || typeof sc.refpages !== "object") continue;
        for (const [pk, pg] of Object.entries(sc.refpages)) {
          const rn = String(pg?.listlink?.recordname ?? "").split("@")[0];
          if (/^Fantasy\s+Grounds\s+Conversion$/i.test(String(pg?.name ?? "").trim()) || removedFgPaths.has(rn)) {
            delete sc.refpages[pk];
          }
        }
      }
    }
  }
  const ownMeta = bookMeta.get(packName) || {
    name: packName, firstPage: "", tocPage: "", chaptersByNum: new Map(), appendicesByNum: new Map(),
    tablesByNum: new Map(), pageByTableNum: new Map(), pagesByNorm: new Map(), pagesList: [],
  };

  // Build local record lookup tables for repair + subject card linking
  const ownByPath = new Map();
  const ownByNorm = new Map(); // normalized name -> [ { type, name, fgPath } ]
  const ownItemVariants = new Map();
  for (const r of records) {
    const fp = r.data?.fgPath;
    if (!fp) continue;
    ownByPath.set(fp.split("@")[0], r);
    const k = norm(r.name);
    if (k) {
      if (!ownByNorm.has(k)) ownByNorm.set(k, []);
      ownByNorm.get(k).push({ type: r.type, name: r.name, fgPath: fp });
    }
    if (["item", "spell", "spelldesc", "npc", "class", "race", "skill", "feat", "specialability", "background"].includes(r.type)) {
      const baseNoParen = String(r.name ?? "").replace(/\s*\([^)]*\)\s*$/, "").replace(/\s*\[\d+\]\s*$/, "").trim();
      for (const variant of [r.name, baseNoParen]) {
        const kv = norm(variant);
        if (kv) {
          if (!ownItemVariants.has(kv)) ownItemVariants.set(kv, []);
          if (!ownItemVariants.get(kv).some((x) => x.fgPath === fp)) {
            ownItemVariants.get(kv).push({ type: r.type, name: r.name, fgPath: fp });
          }
        }
      }
      if (baseNoParen.includes(",")) {
        const [head, ...rest] = baseNoParen.split(",").map((s) => s.trim());
        const tail = rest.join(" ");
        for (const alt of [`${tail} ${head}`, `${head} of ${tail}`]) {
          const ka = norm(alt);
          if (ka) {
            if (!ownItemVariants.has(ka)) ownItemVariants.set(ka, []);
            if (!ownItemVariants.get(ka).some((x) => x.fgPath === fp)) {
              ownItemVariants.get(ka).push({ type: r.type, name: r.name, fgPath: fp });
            }
          }
        }
      }
    }
  }

  const refIndex = records.find((r) => r.type === "refindex");
  const refPages = records.filter((r) => r.type === "refpage");
  // Also gather inline pages inside refindex (like Demihuman Deities & Monsters of Myth)
  const inlinePages = [];
  if (refIndex?.data) {
    for (const [, ch] of byOrder(chaptersOf(refIndex.data))) {
      for (const [, sc] of byOrder(ch.subchapters)) {
        for (const [, pg] of byOrder(sc.refpages)) {
          if (pg && (pg.blocks || typeof pg.text === "string")) {
            const rn = pg.listlink?.recordname || "";
            const fp = rn ? (rn.includes("@") ? rn : `${rn}@${packName}`) : "";
            inlinePages.push({ name: pg.name || "", data: pg, fgPath: fp });
          }
        }
      }
    }
  }

  const stats = {
    pack: path.basename(packFile),
    contentsRebuilt: 0,
    contentsLinks: 0,
    brokenLinksFixed: 0,
    pageRefsReplaced: 0,
    dupTitlesRemoved: 0,
    ocrFixes: 0,
    emptyStoriesSynced: 0,
    cardsAdded: 0,
    inlineLinks: { chapter: 0, table: 0, pageRef: 0, npc: 0, spell: 0, item: 0, class: 0, race: 0, skill: 0, feat: 0 },
    pagesTouched: 0,
    recordsTouched: 0,
  };
  const auditPairs = { pageRef: new Map(), npc: new Map(), spell: new Map(), item: new Map(), feat: new Map(), skill: new Map() };

  // Find a matching page in ownMeta from surrounding clause context for a same-book "page N" reference
  function resolveSameBookPageRef(fullText, matchIdx, matchLen, pageNum, selfPath = "") {
    const before = fullText.slice(Math.max(0, matchIdx - 90), matchIdx);
    const after = fullText.slice(matchIdx + matchLen, Math.min(fullText.length, matchIdx + matchLen + 60));

    // 0. Special 3.5E cross-book monster statblock shorthand: "Craft Construct (see page 303)" -> MM v1 Craft Construct / Skills and Feats
    if (IS_35E && Number(pageNum) >= 303 && Number(pageNum) <= 305 && /Craft\s+Construct\s*\(\s*$/i.test(before)) {
      const mmHit = findBookPage(MM_NAME, ["Craft Construct", "Monster Feats", "Skills and Feats"]);
      if (mmHit) return { target: mmHit, label: `Monster Manual: ${mmHit.name}` };
    }
    // 0b. If a sibling core rulebook (PHB/DMG/MM) was named right before "(e.g. page 126)", resolve against that book!
    const prevBook = new RegExp(`\\b(${BOOK_NAME_SRC})\\b`, "gi");
    let lastBook = "";
    let bm;
    while ((bm = prevBook.exec(before.slice(-65))) !== null) lastBook = bm[1];
    if (lastBook) {
      const canon = matchBookName(lastBook);
      if (canon && canon !== packName) {
        const hit = resolvePrintedBookPage(canon, pageNum);
        if (hit) return { target: hit, label: `${lastBook}: ${hit.name}` };
      }
    }
    // 1. Quoted title immediately before ("Self-Administered Penalties," on p. 43)
    const qm = /"([^"]{3,50})"[\s,]*$/i.exec(before);
    if (qm) {
      const hit = findBookPage(packName, [qm[1]]);
      if (hit) return { target: hit, label: hit.name };
    }
    // 2. "see <Topic>, p. N" or "(see <Topic>, page N)"
    const sm = /\bsee\s+(?:the\s+)?([A-Z][A-Za-z0-9 '&\-]{2,45}),?\s*(?:on\s+)?$/i.exec(before);
    if (sm && !/^(page|p|pp)$/i.test(sm[1].trim())) {
      const hit = findBookPage(packName, [sm[1].trim()]);
      if (hit) return { target: hit, label: hit.name };
    }
    // 3. "Appendix ... on page N"
    if (/\bAppendix\b/i.test(before)) {
      const app = ownMeta.appendicesByNum.get("1") || [...ownMeta.appendicesByNum.values()][0];
      if (app) return { target: app, label: app.name };
    }
    // 4. "Chapter N ... (page X)" -> chapter already matched if before, or match right here
    const cm = /\bChapter\s+(\d{1,2})\b/i.exec(before.slice(-30));
    if (cm && ownMeta.chaptersByNum.has(cm[1])) {
      const ch = ownMeta.chaptersByNum.get(cm[1]);
      return { target: ch, label: ch.name };
    }
    // 5. "Table N ... on page X"
    const tm = /\bTable\s+(\d{1,3})\b/i.exec(before.slice(-50));
    if (tm) {
      const tbl = ownMeta.tablesByNum.get(tm[1]) || ownMeta.pageByTableNum.get(tm[1]);
      if (tbl) return { target: tbl, label: tbl.name, cls: tbl.cls };
    }
    // 6. Topic words right before or right after ("for more about patrons", "abandoning kits (p. 42)", "artificial limbs (see page 106)")
    const contextWords = `${before.slice(-55)} ${after.slice(0, 45)}`;
    // Try matching any refpage title (length >= 5) that appears verbatim in contextWords
    let bestPage = null;
    for (const p of ownMeta.pagesList) {
      if (p.norm.length < 5 || p.norm === "contents" || p.norm === "table of contents" || p.norm === "introduction") continue;
      if (new RegExp(`(?<![a-z0-9])${escRegex(p.norm)}(?![a-z0-9])`, "i").test(norm(contextWords))) {
        if (!bestPage || p.norm.length > bestPage.norm.length) bestPage = p;
      }
    }
    if (bestPage) return { target: bestPage, label: bestPage.name };

    // 7. Exact printed-page lookup (for BECMI / PDF-converted books) or proportional fallback
    const est = resolvePrintedBookPage(packName, pageNum, selfPath);
    if (est) return { target: est, label: est.name };
    return null;
  }

  function linkifyText(text, { selfPath, linkedTargets, inItalic }) {
    const candidates = [];

    // 0. Replace cross-book printed page-number citations ("Player's Handbook, page 58", "DMG, p. 103", "page 39 of the Player's Handbook")
    for (const re of [XBOOK_PAGE_RE1, XBOOK_PAGE_RE2]) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(text)) !== null) {
        const isForm1 = re === XBOOK_PAGE_RE1;
        const rawBook = isForm1 ? m[1] : m[2];
        const pageNum = isForm1 ? m[2] : m[1];
        const canonBook = matchBookName(rawBook);
        if (!canonBook) continue;
        // Check if text just before mentions a specific Table N or Chapter N in that book!
        const before = text.slice(Math.max(0, m.index - 45), m.index);
        const bm = bookMeta.get(canonBook);
        let target = null;
        let cls = "reference_manualtextwide";
        let label = "";
        const tm = /\bTable\s+(\d{1,3})\b/i.exec(before);
        const cm = /\bChapter\s+(\d{1,2})\b/i.exec(before);
        if (tm && bm && (bm.tablesByNum.has(tm[1]) || bm.pageByTableNum.has(tm[1]))) {
          const t = bm.tablesByNum.get(tm[1]) || bm.pageByTableNum.get(tm[1]);
          target = t;
          cls = t.cls;
          label = `${rawBook.replace(/^the\s+/i, "")}: ${t.name}`;
        } else if (cm && bm?.chaptersByNum.has(cm[1])) {
          target = bm.chaptersByNum.get(cm[1]);
          label = `${rawBook.replace(/^the\s+/i, "")}: ${target.name}`;
        } else {
          target = resolvePrintedBookPage(canonBook, pageNum);
          if (target) label = `${rawBook.replace(/^the\s+/i, "")}: ${target.name}`;
        }
        if (!target || target.fgPath === selfPath) continue;
        // Preserve trailing ')' if XBOOK_PAGE_RE1 consumed an opening '(' without matching ')'
        const rawMatch = m[0];
        const keepCloseParen = rawMatch.endsWith(")") && !rawMatch.includes("(");
        const endIdx = keepCloseParen ? m.index + rawMatch.length - 1 : m.index + rawMatch.length;
        candidates.push({
          start: m.index,
          end: endIdx,
          cls,
          recordname: target.fgPath,
          displayName: target.name,
          replaceText: label,
          cat: "pageRef",
          prio: -2,
        });
      }
    }

    // 0b. Replace same-book printed page-number citations ("see page 117", "(p. 42)", "on page 9")
    SAME_BOOK_PAGE_RE.lastIndex = 0;
    let pm;
    while ((pm = SAME_BOOK_PAGE_RE.exec(text)) !== null) {
      // Skip if already covered by a cross-book page citation
      if (candidates.some((c) => pm.index >= c.start && pm.index < c.end)) continue;
      // Skip if immediately followed by "of the <other book>"
      if (/^\s+of\s+(?:the\s+)?[A-Z]/i.test(text.slice(pm.index + pm[0].length, pm.index + pm[0].length + 25))) continue;
      const resolved = resolveSameBookPageRef(text, pm.index, pm[0].length, pm[1], selfPath);
      if (!resolved || !resolved.target || resolved.target.fgPath === selfPath) continue;
      const prefix = /^\s*(see|on|in|turn\s+to)\s+/i.exec(pm[0])?.[1];
      const replaceText = prefix ? `${prefix === "turn to" ? "see" : prefix} ${resolved.label}` : resolved.label;
      candidates.push({
        start: pm.index,
        end: pm.index + pm[0].length,
        cls: resolved.cls || "reference_manualtextwide",
        recordname: resolved.target.fgPath,
        displayName: resolved.label,
        replaceText,
        cat: "pageRef",
        prio: -1,
      });
    }

    // 1. Structural internal refs: Chapter N / Chapter One..Twelve, Appendix N, Table N / Table N-M
    for (const m of text.matchAll(CHAPTER_REF_RE)) {
      const chKey = parseChapterNum(m[1]);
      const target = ownMeta.chaptersByNum.get(chKey);
      if (!target || target.fgPath === selfPath || linkedTargets.has(target.fgPath)) continue;
      let matchLen = `Chapter ${m[1]}`.length;
      if (m[0].length > matchLen && m[0].toLowerCase().startsWith(target.name.toLowerCase())) {
        matchLen = target.name.length;
      }
      candidates.push({ start: m.index, end: m.index + matchLen, cls: "reference_manualtextwide", recordname: target.fgPath, displayName: target.name, cat: "chapter", prio: 0 });
    }
    for (const m of text.matchAll(APPENDIX_REF_RE)) {
      const key = (m[1] || "1").toUpperCase();
      const target = ownMeta.appendicesByNum.get(key) || [...ownMeta.appendicesByNum.values()][0];
      if (!target || target.fgPath === selfPath || linkedTargets.has(target.fgPath)) continue;
      let matchLen = (m[1] ? `Appendix ${m[1]}` : "Appendix").length;
      if (m[0].length > matchLen && m[0].toLowerCase().startsWith(target.name.toLowerCase())) {
        matchLen = target.name.length;
      }
      candidates.push({ start: m.index, end: m.index + matchLen, cls: "reference_manualtextwide", recordname: target.fgPath, displayName: target.name, cat: "chapter", prio: 0 });
    }
    for (const m of text.matchAll(TABLE_REF_RE)) {
      // Skip if followed closely by "of the Player's Handbook" / "(DMG" (handled as cross-book table!)
      const after = text.slice(m.index + m[0].length, m.index + m[0].length + 40);
      if (/(?:of\s+(?:the\s+)?(?:Player|Dungeon|PHB?|DMG|Complete|Tome)|\(\s*(?:PHB?|DMG|Player|Dungeon))/i.test(after)) continue;
      const target = ownMeta.tablesByNum.get(m[1]) || ownMeta.pageByTableNum.get(m[1]);
      if (!target || target.fgPath === selfPath || linkedTargets.has(target.fgPath)) continue;
      candidates.push({ start: m.index, end: m.index + m[0].length, cls: target.cls, recordname: target.fgPath, displayName: target.name, cat: "table", prio: 0 });
    }

    // 2. Contextual short spells (inside <i>...</i> or followed by " spell")
    if (contextSpellRegex) {
      for (const m of text.matchAll(contextSpellRegex)) {
        const after = text.slice(m.index + m[0].length, m.index + m[0].length + 12);
        const entry = globalEntityIndex.get(m[1].toLowerCase());
        if (!entry || entry.recordname === selfPath || linkedTargets.has(entry.recordname)) continue;
        const hasSpellWord = /^\s+spells?\b/i.test(after);
        if (entry.requireSpellWord ? !hasSpellWord : !(inItalic || hasSpellWord)) continue;
        candidates.push({ start: m.index, end: m.index + m[0].length, cls: entry.cls, recordname: entry.recordname, displayName: entry.displayName, cat: entry.kind, prio: 1 });
      }
    }

    // 3. Unambiguous cross-ruleset entities
    for (const re of plainMatchers) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(text)) !== null) {
        const entry = globalEntityIndex.get(m[1].toLowerCase());
        if (!entry || entry.recordname === selfPath || linkedTargets.has(entry.recordname)) continue;
        candidates.push({ start: m.index, end: m.index + m[0].length, cls: entry.cls, recordname: entry.recordname, displayName: entry.displayName, cat: entry.kind, prio: 2 });
      }
    }

    if (!candidates.length) return null;
    candidates.sort((a, b) => a.start - b.start || a.prio - b.prio || (b.end - b.start) - (a.end - a.start));

    const chosen = [];
    let cursor = 0;
    for (const c of candidates) {
      if (c.start < cursor) continue;
      // Page refs always replace even if target was linked earlier, otherwise first-mention-per-page
      if (c.cat !== "pageRef" && linkedTargets.has(c.recordname)) continue;
      linkedTargets.add(c.recordname);
      chosen.push(c);
      cursor = c.end;
    }
    if (!chosen.length) return null;

    let out = "";
    let pos = 0;
    for (const c of chosen) {
      if (c.start > pos) out += escXml(text.slice(pos, c.start));
      const linkLabel = c.replaceText || text.slice(c.start, c.end);
      out += `<link class="${escXml(c.cls)}" recordname="${escXml(c.recordname)}">${escXml(linkLabel)}</link>`;
      stats.inlineLinks[c.cat] = (stats.inlineLinks[c.cat] || 0) + 1;
      if (c.cat === "pageRef") stats.pageRefsReplaced++;
      if (auditMode && auditPairs[c.cat]) {
        const pairKey = `${text.slice(c.start, c.end).toLowerCase()} => ${c.displayName || c.recordname}`;
        auditPairs[c.cat].set(pairKey, (auditPairs[c.cat].get(pairKey) || 0) + 1);
      }
      pos = c.end;
    }
    if (pos < text.length) out += escXml(text.slice(pos));
    return out;
  }

  // Repair a broken local <link> (e.g. Humanoids' encounter.id-* or Bard's hiddenstory.id-*)
  function tryRepairLink(cls, rn, labelText) {
    if (!rn || rn.startsWith(".")) return null;
    const [inner, mod] = rn.split("@");
    if (mod && mod !== "*" && mod !== packName) return null; // external book link
    // Check if local target already exists
    if (ownByPath.has(inner)) return null;
    if (ownByPath.has(`reference.${inner}`)) return { cls, rn: `reference.${inner}@${packName}` };
    if (/^reference\./.test(inner) && ownByPath.has(inner.replace(/^reference\./, ""))) {
      return { cls, rn: `${inner.replace(/^reference\./, "")}@${packName}` };
    }
    // Dead local link! Try matching by label text against this pack's refpages or records
    const cleanLabel = String(labelText ?? "").replace(/^(?:Table|Story|NPC|Item|Spell|Map)\s*:\s*/i, "").trim();
    const k = norm(cleanLabel);
    if (!k) return null;
    // Try chapter number
    const cm = /^Chapter\s+(\d{1,2})\b/i.exec(cleanLabel);
    if (cm && ownMeta.chaptersByNum.has(cm[1])) {
      return { cls: "reference_manualtextwide", rn: ownMeta.chaptersByNum.get(cm[1]).fgPath };
    }
    // Try exact refpage match
    if (ownMeta.pagesByNorm.has(k)) {
      return { cls: "reference_manualtextwide", rn: ownMeta.pagesByNorm.get(k).fgPath };
    }
    // Try prefix/fuzzy refpage match
    const fuzzyPage = ownMeta.pagesList.find((p) => p.norm === k || (k.length >= 6 && (p.norm.includes(k) || k.includes(p.norm))));
    if (fuzzyPage) {
      return { cls: "reference_manualtextwide", rn: fuzzyPage.fgPath };
    }
    // Try any own record by name
    const recHits = ownByNorm.get(k);
    if (recHits?.length) {
      const pick = recHits[0];
      const newCls = pick.type === "refpage" ? "reference_manualtextwide" : pick.type === "tables" ? "table" : pick.type;
      return { cls: newCls, rn: pick.fgPath };
    }
    return null;
  }

  const SKIP_TAGS = new Set(["linklist", "listlink", "h", "th", "frameid"]);

  // Pre-normalize XML before DOM walk:
  // 1. Unwrap <i>Book Name</i> inside printed page citations ("on page 39 of the <i>Player's Handbook</i>" -> plain text so XBOOK_PAGE_RE matches cleanly!)
  // 2. Convert standalone <p><b>Subheading</b></p> (<= 65 chars, no sentence punctuation) into semantic <h>Subheading</h>
  // 3. Convert runs of <p>* bullet...</p> paragraphs into proper <list><li>...</li></list>
  function preNormalizeXml(xml) {
    let out = xml;
    // Unwrap <i>...</i> around known book names adjacent to page numbers
    out = out.replace(
      new RegExp(`((?:pages?|pp?\\.)\\s*\\d{1,3}(?:\\s*[\\-\\u2013,]\\s*\\d{1,3})?\\s+of\\s+(?:the\\s+)?)<i>\\s*(${BOOK_NAME_SRC})\\s*<\\/i>`, "gi"),
      "$1$2"
    );
    out = out.replace(
      new RegExp(`<i>\\s*((?:the\\s+)?(?:${BOOK_NAME_SRC}))\\s*<\\/i>((?:\\s*,?\\s*|\\s*\\(\\s*)(?:pages?|pp?\\.)\\s*\\d{1,3})`, "gi"),
      "$1$2"
    );
    // Clean "--" inside <h> headings
    out = out.replace(/<h>([^<]*)<\/h>/gi, (_, inner) => `<h>${cleanHeadingDashes(inner)}</h>`);
    // Convert standalone bold subheadings <p><b>Title</b></p> into <h>Title</h> (skip trailing ':' label lines that introduce inline blocks if short? Actually <h> looks great for section headers!)
    out = out.replace(/<p>\s*<b>([^<]{3,65})<\/b>\s*<\/p>/gi, (whole, inner) => {
      const t = inner.trim();
      if (/[.!?]$/.test(t) || /^\d+$/.test(t)) return whole;
      return `<h>${cleanHeadingDashes(t.replace(/:$/, ""))}</h>`;
    });
    // Convert consecutive <p>* ...</p> asterisk bullet lines into <list><li>...</li></list>
    out = out.replace(/(?:<p>\s*\*\s+[\s\S]*?<\/p>\s*){2,}/g, (block) => {
      const items = [...block.matchAll(/<p>\s*\*\s+([\s\S]*?)<\/p>/g)].map((m) => `<li>${m[1].trim()}</li>`);
      return items.length >= 2 ? `<list>${items.join("")}</list>` : block;
    });
    return out;
  }

  function enrichXmlFragment(xml, { selfPath, linkedTargets, pageNameNorm = "" }) {
    if (!xml || typeof xml !== "string") return { xml, changed: false };
    const pre = preNormalizeXml(xml);
    let changed = pre !== xml;
    const root = parseXmlFragment(pre);
    if (!root) return { xml, changed: false };

    const walk = (node, inItalic = false, inLeadBold = false) => {
      let out = "";
      for (let c = node.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3 || c.nodeType === 4) {
          const raw = c.nodeValue ?? "";
          const { text: fixed, fixes } = fixOcr(raw);
          if (fixes) {
            stats.ocrFixes += fixes;
            changed = true;
          }
          // Skip linking inside a leading <b>Page Title: </b> when it matches the page's own title
          if (inLeadBold && pageNameNorm && norm(fixed).replace(/:$/, "") === pageNameNorm) {
            out += escXml(fixed);
            continue;
          }
          const linked = linkifyText(fixed, { selfPath, linkedTargets, inItalic });
          if (linked !== null) {
            out += linked;
            changed = true;
          } else {
            out += escXml(fixed);
          }
        } else if (c.nodeType === 1) {
          const tag = c.tagName.toLowerCase();
          if (tag === "link") {
            let cls = c.getAttribute("class") || "";
            let rn = c.getAttribute("recordname") || "";
            const labelText = c.textContent || "";
            const repaired = tryRepairLink(cls, rn, labelText);
            if (repaired) {
              cls = repaired.cls;
              rn = repaired.rn;
              stats.brokenLinksFixed++;
              changed = true;
            }
            // If still dead (missing class + missing record, e.g. empty FG link), unwrap to plain text instead of dead span
            const [innerRn, modRn] = rn.split("@");
            const isLocal = !modRn || modRn === packName;
            if (!cls && (!rn || (isLocal && !ownByPath.has(innerRn) && !ownByPath.has(`reference.${innerRn}`)))) {
              const fallback = tryRepairLink("item", rn || "missing", labelText);
              if (fallback) {
                cls = fallback.cls;
                rn = fallback.rn;
                stats.brokenLinksFixed++;
                changed = true;
              } else {
                out += serializeChildren(c);
                stats.brokenLinksFixed++;
                changed = true;
                continue;
              }
            }
            if (rn) linkedTargets.add(rn.includes("@") ? rn : `${rn}@${packName}`);
            const inner = serializeChildren(c);
            out += `<link class="${escXml(cls)}" recordname="${escXml(rn)}">${inner}</link>`;
            continue;
          }
          let attrs = "";
          if (c.attributes) {
            for (let i = 0; i < c.attributes.length; i++) {
              const a = c.attributes[i];
              attrs += ` ${a.name}="${escXml(a.value)}"`;
            }
          }
          if (SKIP_TAGS.has(tag)) {
            if (tag === "linklist" || tag === "listlink") {
              const inner = walk(c, inItalic, false);
              out += `<${c.tagName}${attrs}>${inner}</${c.tagName}>`;
            } else {
              const inner = serializeChildren(c);
              out += inner ? `<${c.tagName}${attrs}>${inner}</${c.tagName}>` : `<${c.tagName}${attrs}/>`;
            }
          } else if (tag === "br") {
            out += "<br/>";
          } else {
            const isBoldLead = tag === "b" && node.tagName?.toLowerCase() === "p" && c === node.firstChild;
            const inner = walk(c, inItalic || tag === "i" || tag === "em", isBoldLead);
            out += inner ? `<${c.tagName}${attrs}>${inner}</${c.tagName}>` : `<${c.tagName}${attrs}/>`;
          }
        }
      }
      return out;
    };

    const result = walk(root, false, false);
    return { xml: changed ? result : xml, changed };
  }

  function rebuildTableOfContents(pageData, selfPath) {
    if (!refIndex?.data) return false;
    const blocks = pageData?.blocks;
    if (!blocks || typeof blocks !== "object") return false;
    const existingXml = Object.values(blocks).map((b) => b?.text || "").join(" ");
    const existingLinks = [...existingXml.matchAll(/recordname="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
    const validLinks = existingLinks.filter((rn) => {
      const [inner, mod] = rn.split("@");
      if (mod && mod !== "*" && mod !== packName) return true;
      return ownByPath.has(inner) || ownByPath.has(`reference.${inner}`) || /^reference\.refmanualdata\./.test(inner);
    });
    // Never overwrite a combined Title/Credits/Dedication/Logo TOC page (like BECMI Set 1 Red Box p. 1)
    const hasArtOrCredits = Object.values(blocks).some((b) => b?.blocktype === "image" || b?.image) || /dedication|copyright|illustrations\s+by|all\s+rights\s+reserved/i.test(existingXml);
    if (hasArtOrCredits) return false;
    // Rebuild if flat (< 15 valid links) OR if > 50% of its links are dead FG encounter links
    if (validLinks.length >= 15 && validLinks.length >= existingLinks.length * 0.8) return false;

    const parts = [];
    parts.push(`<h>${escXml(manifest.title || packName)} — Table of Contents</h>`);
    parts.push(`<p>Click any chapter or subject below to jump directly to it, or drag its icon onto a Note or your Quick Access bar.</p>`);

    let linkCount = 0;
    for (const [, ch] of byOrder(chaptersOf(refIndex.data))) {
      const chName = String(ch.name ?? "").trim();
      if (!chName) continue;
      const chapterLinks = [];
      for (const [, sc] of byOrder(ch.subchapters)) {
        for (const [, pg] of byOrder(sc.refpages)) {
          const rn = pg?.listlink?.recordname;
          const pName = String(pg?.name ?? "").trim();
          if (!rn || !pName) continue;
          if (selfPath && rn.split("@")[0] === selfPath.split("@")[0]) continue;
          const fullRn = rn.includes("@") ? rn : `${rn}@${packName}`;
          chapterLinks.push(`<link class="reference_manualtextwide" recordname="${escXml(fullRn)}">${escXml(pName)}</link>`);
          linkCount++;
        }
      }
      if (!chapterLinks.length) continue;
      parts.push(`<h>${escXml(chName)}</h>`);
      parts.push(`<linklist>${chapterLinks.join("")}</linklist>`);
    }
    if (linkCount < 5) return false;
    pageData.blocks = {
      "id-00001": { align: "left", blocktype: "singletext", frame: "noframe", order: 1, text: parts.join("\n") },
    };
    stats.contentsRebuilt++;
    stats.contentsLinks += linkCount;
    return true;
  }

  function stripRedundantTitle(xml, pageName) {
    if (!xml || !pageName) return { xml, removed: false };
    const targetNorm = norm(pageName);
    const m = xml.match(/^\s*(?:<p>\s*<b>\s*([^<]+?)\s*<\/b>\s*<\/p>|<h>\s*([^<]+?)\s*<\/h>)\s*/i);
    if (!m) return { xml, removed: false };
    const found = (m[1] || m[2] || "").trim();
    if (norm(found) === targetNorm) return { xml: xml.slice(m[0].length), removed: true };
    return { xml, removed: false };
  }

  function findMatchingOwnRecords(pageName) {
    const clean = String(pageName ?? "").trim();
    const candidates = [clean];
    // Strip PHB/Tome of Magic spell suffix: "Gaze Reflection, Wizard Spell Level 1" -> "Gaze Reflection"
    const sm = /^(.+?),\s*(?:Wizard|Priest|Arcane|Divine)\s+Spell\s+Level\s+\d+$/i.exec(clean);
    if (sm) candidates.push(sm[1].trim());
    // Strip Demihuman Deities specialty priest wrapper: "Specialty Priests (Luckmaidens)" -> "Luckmaidens", "Luckmaiden"
    const spm = /^Specialty\s+Priests?\s*\(([^)]+)\)$/i.exec(clean);
    if (spm) {
      const inner = spm[1].trim();
      candidates.push(inner);
      if (/s$/i.test(inner)) candidates.push(inner.slice(0, -1));
    }
    // Strip trailing 3.5E feat/skill tags: "Power Attack [General]", "Quicken Spell [Metamagic]", "Craft (Alchemy)"
    const noBracket = clean.replace(/\s*\[[^\]]+\]\s*$/, "").trim();
    if (noBracket && noBracket !== clean) candidates.push(noBracket);
    // Strip DMG inverted magic item category suffix: "Clairaudience-- Potion"
    const m = /^(.+?)\s*(?:--|—)\s*(Potion|Oil|Scroll|Ring|Rod|Staff|Wand|Armor|Shield|Weapon|Sword|Miscellaneous Magic)$/i.exec(clean);
    if (m) {
      const [, itemPart, catPart] = m;
      candidates.push(`${catPart} ${itemPart}`, `${catPart} of ${itemPart}`, `${itemPart} ${catPart}`, itemPart);
    }
    for (const cand of candidates) {
      const k = norm(cand);
      if (k && k.length >= 3 && ownItemVariants.has(k)) return ownItemVariants.get(k);
    }
    return [];
  }

  // Known file set inside the zip so we can prune broken/missing image blocks (e.g. Necromancers Page 41/48)
  const zipFileSet = new Set(Object.keys(zipEntries).map((k) => k.toLowerCase()));

  function processPageObj(pageName, pageData, selfPath, setName) {
    const isToc = /^(table of )?contents$/i.test(String(pageName ?? "").trim());
    if (isToc && rebuildTableOfContents(pageData, selfPath)) {
      stats.pagesTouched++;
      return;
    }
    let pageChanged = false;
    const linkedTargets = new Set();
    if (selfPath) linkedTargets.add(selfPath);

    // 1. Prune broken image blocks whose bitmap is completely absent from the zip
    if (pageData.blocks && typeof pageData.blocks === "object") {
      for (const [bk, block] of Object.entries(pageData.blocks)) {
        const bmp = block?.image?.layers?.layer?.bitmap || (Array.isArray(block?.image?.layers?.layer) ? block.image.layers.layer.find((l) => l?.bitmap)?.bitmap : "");
        if (bmp && !zipFileSet.has(String(bmp).replace(/^\/+/, "").replaceAll("\\", "/").toLowerCase()) && !block.text && !block.text2) {
          delete pageData.blocks[bk];
          pageChanged = true;
        }
      }
    }

    // 2. Pre-seed ALL existing link targets across the entire page BEFORE adding cards or inline links
    const seedLinksFrom = (str) => {
      if (typeof str !== "string") return;
      for (const lm of str.matchAll(/recordname="([^"]+)"/g)) {
        const rn = lm[1].replace(/&amp;/g, "&");
        linkedTargets.add(rn.includes("@") ? rn : `${rn}@${packName}`);
      }
    };
    seedLinksFrom(pageData.text);
    const blockList = pageData.blocks && typeof pageData.blocks === "object" ? byOrder(pageData.blocks) : [];
    for (const [, block] of blockList) {
      seedLinksFrom(block.text);
      seedLinksFrom(block.text2);
    }

    // 3. Determine first text container and attach explicit <linklist> cards FIRST so body doesn't double-link them!
    let firstTextObj = typeof pageData.text === "string" && pageData.text.trim() ? pageData : blockList.find(([, b]) => typeof b.text === "string" && b.text.trim())?.[1] || null;
    const pendingCards = [];
    if (firstTextObj) {
      const tm = /\bTable\s+(\d{1,3}(?:-\d{1,2})?)\b/i.exec(pageName || "");
      if (tm) {
        const tbl = ownMeta.tablesByNum.get(tm[1]);
        if (tbl && !linkedTargets.has(tbl.fgPath)) {
          pendingCards.push(`<link class="table" recordname="${escXml(tbl.fgPath)}">Roll ${escXml(cleanHeadingDashes(tbl.name))}</link>`);
          linkedTargets.add(tbl.fgPath);
          stats.cardsAdded++;
        }
      }
      const matchedRecs = findMatchingOwnRecords(pageName || "");
      if (matchedRecs.length && matchedRecs.length <= 12) {
        const seen = new Set();
        for (const rec of matchedRecs) {
          if (seen.has(rec.fgPath) || linkedTargets.has(rec.fgPath)) continue;
          seen.add(rec.fgPath);
          const cls = rec.type === "tables" ? "table" : rec.type;
          pendingCards.push(`<link class="${escXml(cls)}" recordname="${escXml(rec.fgPath)}">${escXml(rec.name)}</link>`);
          linkedTargets.add(rec.fgPath);
          stats.cardsAdded++;
        }
      }
    }

    const baseTitleNorm = norm(String(pageName ?? "").replace(/,\s*(?:Wizard|Priest)\s+Spell\s+Level\s+\d+$/i, ""));

    const processTextField = (obj, field, isFirst) => {
      if (typeof obj[field] !== "string" || !obj[field].trim()) return false;
      let xml = obj[field];
      const scrubbed = scrubFgBranding(xml);
      if (scrubbed.changed) {
        xml = scrubbed.text;
        pageChanged = true;
      }
      if (isFirst) {
        const stripped = stripRedundantTitle(xml, pageName);
        if (stripped.removed && stripped.xml.trim()) {
          xml = stripped.xml;
          stats.dupTitlesRemoved++;
          pageChanged = true;
        }
      }
      const enriched = enrichXmlFragment(xml, { selfPath, linkedTargets, pageNameNorm: baseTitleNorm });
      if (enriched.changed) {
        xml = enriched.xml;
        pageChanged = true;
      }
      obj[field] = xml;
      return true;
    };

    let firstSeen = false;
    if (typeof pageData.text === "string" && pageData.text.trim()) {
      processTextField(pageData, "text", true);
      firstSeen = true;
    }
    for (const [, block] of blockList) {
      for (const field of ["text", "text2"]) {
        if (typeof block[field] !== "string" || !block[field].trim()) continue;
        const isFirst = !firstSeen && field === "text";
        processTextField(block, field, isFirst);
        if (isFirst) firstSeen = true;
      }
    }

    if (pendingCards.length && firstTextObj && typeof firstTextObj.text === "string") {
      firstTextObj.text = `<linklist>${pendingCards.join("")}</linklist>\n${firstTextObj.text}`;
      pageChanged = true;
    }

    const fixedName = cleanHeadingDashes(fixOcr(scrubFgBranding(pageName || "").text).text);
    if (fixedName && fixedName !== pageName) {
      setName(fixedName);
      stats.ocrFixes++;
      pageChanged = true;
    }
    if (pageChanged) stats.pagesTouched++;
  }

  // Enrich standalone refpages
  for (const page of refPages) {
    processPageObj(page.name, page.data, page.data?.fgPath || "", (next) => {
      page.name = next;
      if (page.data?.name) page.data.name = next;
    });
  }
  // Enrich inline refindex pages (Demihuman Deities, Monsters of Myth)
  for (const ip of inlinePages) {
    processPageObj(ip.name, ip.data, ip.fgPath, (next) => {
      ip.data.name = next;
    });
  }

  // Scrub FG/SmiteWorks/FGU branding from top-level record names & refindex metadata too!
  for (const r of records) {
    if (typeof r.name === "string") {
      const sn = scrubFgBranding(r.name);
      if (sn.changed) r.name = sn.text;
    }
    if (r.type === "refindex") {
      scrubFgObjectStrings(r.data);
    }
    if (r.type === "refpage" && r.data) {
      for (const mk of ["name", "group", "subgroup"]) {
        if (typeof r.data[mk] === "string") {
          const sm = scrubFgBranding(r.data[mk]);
          if (sm.changed) r.data[mk] = sm.text;
        }
      }
    }
    // Repair stale FG "campaign/" prefix on image bitmaps when the stripped path exists in the zip
    if (r.type === "image" && r.data?.image?.layers?.layer) {
      const layers = Array.isArray(r.data.image.layers.layer) ? r.data.image.layers.layer : [r.data.image.layers.layer];
      for (const layer of layers) {
        if (typeof layer?.bitmap === "string" && /^campaign\//i.test(layer.bitmap)) {
          const stripped = layer.bitmap.replace(/^campaign\//i, "");
          if (!zipFileSet.has(layer.bitmap.toLowerCase()) && zipFileSet.has(stripped.toLowerCase())) {
            layer.bitmap = stripped;
            stats.brokenLinksFixed++;
          }
        }
      }
    }
    if (r.type === "hiddenstory" || r.type === "license" || r.type === "table" || r.type === "tables") {
      if (scrubFgObjectStrings(r.data)) stats.recordsTouched++;
      continue;
    }
    if (!["item", "spell", "spelldesc", "npc", "class", "race", "skill", "feat", "specialability", "background", "encounter", "story"].includes(r.type)) {
      if (r.type !== "refindex" && r.type !== "refpage" && scrubFgObjectStrings(r.data)) stats.recordsTouched++;
      continue;
    }
    const selfPath = r.data?.fgPath || "";
    const linkedTargets = new Set([selfPath]);
    let recChanged = scrubFgObjectStrings(r.data);

    // Fix stale librarylink self-pointers on NPCs (e.g. Temple of Elemental Evil npc.id-03084 -> actual fgPath)
    if (r.data?.librarylink?.recordname && selfPath) {
      const lrn = String(r.data.librarylink.recordname).split("@")[0];
      if (!ownByPath.has(lrn) && !ownByPath.has(`reference.${lrn}`)) {
        r.data.librarylink.recordname = selfPath.split("@")[0];
        stats.brokenLinksFixed++;
        recChanged = true;
      }
    }

    // Sync empty encounter from matching refpage or matching npcs/image (fixes DMG Saving Throw Priority & MM Fish)
    if (r.type === "encounter" && !(typeof r.data?.text === "string" && r.data.text.trim())) {
      const cleanTitle = String(r.name ?? "").replace(/^\d+(?:\.\d+)*\s+/, "").trim();
      const matchPage = refPages.find((p) => norm(p.name) === norm(cleanTitle));
      if (matchPage) {
        const combined = byOrder(matchPage.data?.blocks)
          .map(([, b]) => [b.text, b.text2].filter((s) => typeof s === "string" && s.trim()).join("\n"))
          .filter(Boolean)
          .join("\n");
        if (combined.trim()) {
          r.data.text = combined;
          stats.emptyStoriesSynced++;
          recChanged = true;
        }
      } else {
        // Fallback: link matching NPCs/images of that name (e.g. MM "Fish")
        const npcs = records.filter((x) => x.type === "npc" && norm(x.name).startsWith(norm(cleanTitle)));
        const imgs = records.filter((x) => x.type === "image" && norm(x.name) === norm(cleanTitle));
        if (npcs.length || imgs.length) {
          const links = [
            ...imgs.map((x) => `<link class="imagewindow" recordname="${escXml(x.data.fgPath)}">${escXml(x.name)}</link>`),
            ...npcs.slice(0, 20).map((x) => `<link class="npc" recordname="${escXml(x.data.fgPath)}">${escXml(x.name)}</link>`),
          ];
          r.data.text = `<h>${escXml(cleanTitle)}</h>\n<linklist>${links.join("")}</linklist>`;
          stats.emptyStoriesSynced++;
          recChanged = true;
        }
      }
    }

    for (const field of ["description", "text"]) {
      const val = r.data?.[field];
      if (typeof val !== "string" || !/<(p|h|list|table|frame|link)\b/i.test(val)) continue;
      const enriched = enrichXmlFragment(val, { selfPath, linkedTargets });
      if (enriched.changed) {
        r.data[field] = enriched.xml;
        recChanged = true;
      }
    }

    // Also enrich nested ability/feature text inside classes/races/backgrounds (FG 2E stores kit abilities in abilitylist!)
    for (const listKey of ["abilitylist", "abilities", "features", "traits", "specialabilities"]) {
      const listObj = r.data?.[listKey];
      if (!listObj || typeof listObj !== "object") continue;
      for (const item of Object.values(listObj)) {
        if (!item || typeof item !== "object") continue;
        for (const f of ["text", "description", "desc"]) {
          const val = item[f];
          if (typeof val !== "string" || !val.trim()) continue;
          // Support both formatted XML and plain strings (kits in Dwarves/Elves/Druids put page refs in plain text!)
          const isXml = /<(p|h|list|table|frame|link)\b/i.test(val);
          if (isXml) {
            const enriched = enrichXmlFragment(val, { selfPath, linkedTargets });
            if (enriched.changed) {
              item[f] = enriched.xml;
              recChanged = true;
            }
          }
        }
      }
    }

    // For Monstrous Manual / Monsters of Myth encounter lore entries, prepend clickable NPC card(s)
    if (r.type === "encounter" && typeof r.data?.text === "string" && r.data.text.trim()) {
      const cleanTitle = String(r.name ?? "").replace(/^\d+(?:\.\d+)*\s+/, "").trim();
      const matchedNpcs = (ownItemVariants.get(norm(cleanTitle)) || []).filter((x) => x.type === "npc");
      if (matchedNpcs.length && matchedNpcs.length <= 12) {
        const cards = matchedNpcs
          .filter((x) => !linkedTargets.has(x.fgPath) && !r.data.text.includes(x.fgPath.split("@")[0]))
          .map((x) => `<link class="npc" recordname="${escXml(x.fgPath)}">${escXml(x.name)}</link>`);
        if (cards.length) {
          r.data.text = `<linklist>${cards.join("")}</linklist>\n${r.data.text}`;
          stats.cardsAdded += cards.length;
          recChanged = true;
        }
      }
    }

    if (recChanged) stats.recordsTouched++;
  }

  // Fix OCR & ugly '--' dashes in refindex entry titles
  if (refIndex?.data) {
    for (const [, ch] of byOrder(chaptersOf(refIndex.data))) {
      if (typeof ch.name === "string") {
        const cf = cleanHeadingDashes(fixOcr(ch.name).text);
        if (cf && cf !== ch.name) ch.name = cf;
      }
      for (const [, sc] of byOrder(ch.subchapters)) {
        if (typeof sc.name === "string") {
          const sf = cleanHeadingDashes(fixOcr(sc.name).text);
          if (sf && sf !== sc.name) sc.name = sf;
        }
        for (const [, pg] of byOrder(sc.refpages)) {
          if (typeof pg.name === "string") {
            const nf = cleanHeadingDashes(fixOcr(pg.name).text);
            if (nf && nf !== pg.name) {
              pg.name = nf;
              stats.ocrFixes++;
            }
          }
          if (typeof pg.keywords === "string" && /smite\s*works|fantasy\s+grounds|fantasygrounds|\bfgu\b/i.test(pg.keywords)) {
            pg.keywords = pg.keywords
              .split(/\s+/)
              .filter((w) => !/^(?:smiteworks|fantasy|grounds|fantasygrounds|fgu|celestian)$/i.test(w))
              .join(" ");
          }
        }
      }
    }
  }

  // Scrub any Fantasy Grounds / SmiteWorks / FGU branding from manifest metadata while crediting copyright holders
  if (typeof manifest.author === "string" && /smite\s*works|fantasy\s*grounds|\bfgu\b/i.test(manifest.author)) {
    if (/3\.5e/i.test(manifest.ruleset || packName)) {
      manifest.author = "Wizards of the Coast (3.5E SRD)";
    } else if (/5e|dd5e/i.test(manifest.ruleset || packName)) {
      manifest.author = "Wizards of the Coast LLC (5E SRD)";
    } else {
      manifest.author = manifest.author
        .replace(/;\s*[^;]*(?:fantasy\s*grounds|\bfgu\b)[^;]*/gi, "")
        .replace(/\b(?:Fantasy\s+Grounds(?:\s+Unity)?|FGU|Smite\s*Works(?:\s+USA,?\s*LLC\.?)?)\b/gi, "")
        .replace(/\s{2,}/g, " ")
        .trim() || "TSR, Inc. / Wizards of the Coast";
    }
  }
  if (typeof manifest.description === "string") {
    const ds = scrubFgBranding(manifest.description);
    if (ds.changed) manifest.description = ds.text;
  }

  // Update manifest.contents accurately
  const newContents = {};
  for (const r of records) {
    const k = LIST_OF[r.type] ?? "other";
    newContents[k] = (newContents[k] ?? 0) + 1;
  }
  manifest.contents = newContents;
  manifest.records = records.length;

  const totalInline = Object.values(stats.inlineLinks).reduce((a, b) => a + b, 0);
  console.log(
    `${stats.pack.padEnd(48)} | toc=${stats.contentsLinks} cards=${stats.cardsAdded} pageRefs=${stats.pageRefsReplaced} fixed=${stats.brokenLinksFixed} dupTitle=${stats.dupTitlesRemoved} inline=${totalInline} (npc:${stats.inlineLinks.npc} spl:${stats.inlineLinks.spell} itm:${stats.inlineLinks.item} ft:${stats.inlineLinks.feat} tbl:${stats.inlineLinks.table} ch:${stats.inlineLinks.chapter} cls:${stats.inlineLinks.class} rac:${stats.inlineLinks.race} skl:${stats.inlineLinks.skill})`
  );

  if (auditMode) {
    for (const [cat, map] of Object.entries(auditPairs)) {
      const top = [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
      if (!top.length) continue;
      console.log(`    [audit ${cat}] ` + top.map(([k, v]) => `${v}x(${k})`).join(" | "));
    }
  }

  if (dryRun) return stats;

  fs.mkdirSync(backupDir, { recursive: true });
  if (!fs.existsSync(backupFile)) {
    fs.copyFileSync(packFile, backupFile);
  }

  const outZip = {};
  const COMPRESSED = /\.(png|webp|jpe?g|gif|webm|mp4|ogg|mp3|wav|m4a)$/i;
  for (const [name, bytes] of Object.entries(zipEntries)) {
    if (name === "records.json" || name === "kraken-pack.json") continue;
    outZip[name] = COMPRESSED.test(name) ? [bytes, { level: 0 }] : [bytes, { level: 6 }];
  }
  outZip["kraken-pack.json"] = [strToU8(JSON.stringify(manifest, null, 2)), { level: 6 }];
  outZip["records.json"] = [strToU8(JSON.stringify(records)), { level: 6 }];

  const tmpFile = `${packFile}.enrich.tmp`;
  fs.writeFileSync(tmpFile, zipSync(outZip));
  fs.renameSync(tmpFile, packFile);
  return stats;
}

const totals = { packs: 0, toc: 0, cards: 0, pageRefs: 0, fixed: 0, dupTitles: 0, inline: 0 };
for (const f of targetFiles) {
  const s = enrichPack(f);
  totals.packs++;
  totals.toc += s.contentsLinks;
  totals.cards += s.cardsAdded;
  totals.pageRefs += s.pageRefsReplaced;
  totals.fixed += s.brokenLinksFixed;
  totals.dupTitles += s.dupTitlesRemoved;
  totals.inline += Object.values(s.inlineLinks).reduce((a, b) => a + b, 0);
}
console.log(`\n=== SUMMARY (${totals.packs} packs${dryRun ? " — DRY RUN" : ""}) ===`);
console.log(JSON.stringify(totals));
