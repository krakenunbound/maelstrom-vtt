// Clean-room adventure prose extractor: scans story/room text for coins,
// variable coin ranges, gems, art objects, magic items, and numbered loot
// lists so OCR'd or prose-only adventures produce structured treasure parcels
// and rollable tables without manual re-entry.

const NUMBER_WORDS = {
  a: 1, an: 1, single: 1, one: 1, two: 2, pair: 2, couple: 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, dozen: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
};

const COIN_MAP = {
  cp: "CP", copper: "CP", "copper piece": "CP", "copper pieces": "CP",
  sp: "SP", silver: "SP", "silver piece": "SP", "silver pieces": "SP",
  ep: "EP", electrum: "EP", "electrum piece": "EP", "electrum pieces": "EP",
  gp: "GP", gold: "GP", "gold piece": "GP", "gold pieces": "GP",
  pp: "PP", platinum: "PP", "platinum piece": "PP", "platinum pieces": "PP",
};

const DICE_SIDES = [2, 3, 4, 6, 8, 10, 12, 20, 100];

const NON_TREASURE_TITLE = /\b(?:getting started|conversion notes?|introduction|preface|credits|appendix|glossary|index|table of contents|about the|pronunciation|rumor|rumours|random encounter|wandering monster|calendar|timeline|history of|background)\b/i;

const PRICE_CONTEXT_BEFORE = /\b(?:worth|valued?\s+at|cost(?:s|ing)?|price(?:d\s+at)?|sell(?:s|ing)?\s+for|buy(?:s|ing)?\s+for|pay(?:s|ing)?|fee\s+of|charge(?:s|d)?|rent(?:s|ed)?\s+(?:at|for)|bribe\s+of|reward\s+of|bounty\s+of|ransom\s+of|tax\s+of|fine\s+of|deposit\s+of|at|for|of\s+about|up\s+to|over|under|each|per\s+(?:day|week|month|night|meal|drink|mug|room|bed|person|head|mile|trip|spell|casting|level|hour|pound|lb))\s*$/i;

const PRICE_CONTEXT_AFTER = /^\s*(?:each\b|apiece\b|per\b|a\s+(?:piece|day|week|month|night|shot|dose|pair|set|bolt|rod|gem|stone|pound)\b|weight\b|value\b|worth\b|gem\b|gems\b|jewel\b|jewels\b|stone\b|stones\b|diamond\b|ruby\b|rubies\b|emerald\b|sapphire\b|pearl\b|pearls\b|opal\b|garnet\b|agate\b|zircon\b|citrine\b|topaz\b|amber\b|jade\b|amethyst\b|onyx\b|quartz\b|coral\b|turquoise\b|tourmaline\b|peridot\b|aquamarine\b|ring\b|necklace\b|bracelet\b|brooch\b|pendant\b|chain\b|collar\b|crown\b|tiara\b|goblet\b|chalice\b|cup\b|plate\b|platter\b|bowl\b|box\b|chest\b|statue\b|figurine\b|tapestry\b|rug\b|cloak\b|robe\b|fur\b|pelt\b|art\b|\))/i;

const MAGIC_ITEM_HEADS = [
  "potion", "potions", "scroll", "scrolls", "wand", "wands", "rod", "rods", "staff", "staves",
  "ring", "rings", "amulet", "brooch", "bracers", "boots", "cloak", "cape", "mantle", "robe",
  "gauntlets", "gloves", "girdle", "belt", "helm", "helmet", "hat", "circlet", "periapt",
  "phylactery", "medallion", "necklace", "pendant", "scarab", "talisman", "bag", "pouch",
  "decanter", "dust", "oil", "elixir", "philter", "salve", "ointment", "unguent", "incense",
  "feather token", "figurine", "gem", "horn", "harp", "lyre", "pipes", "chime", "bowl",
  "brazier", "censer", "cube", "crystal ball", "deck", "eyes", "goggles", "horseshoes",
  "ioun stone", "iron flask", "manual", "tome", "libram", "mirror", "pearl", "quiver",
  "rope", "saddle", "wings", "broom", "carpet", "folding boat", "instant fortress",
  "immovable rod", "portable hole", "handy haversack", "heward's handy haversack",
];

const GEAR_FOR_BONUS = [
  "arrow", "arrows", "bolt", "bolts", "bullet", "bullets", "dart", "darts", "javelin", "javelins",
  "dagger", "daggers", "sword", "longsword", "shortsword", "short sword", "broadsword", "bastard sword",
  "greatsword", "two-handed sword", "scimitar", "rapier", "falchion", "axe", "battleaxe", "battle axe",
  "handaxe", "greataxe", "mace", "heavy mace", "light mace", "morningstar", "flail", "warhammer", "hammer",
  "spear", "halberd", "glaive", "trident", "lance", "club", "quarterstaff", "staff", "sling",
  "bow", "longbow", "shortbow", "composite longbow", "composite shortbow", "crossbow",
  "shield", "buckler", "armor", "leather armor", "studded leather", "hide armor", "scale mail",
  "chainmail", "chain mail", "chain shirt", "breastplate", "splint mail", "banded mail",
  "half-plate", "plate mail", "full plate", "elven chain", "ring", "cloak", "amulet", "bracers",
];

function decodeHtml(str) {
  return String(str ?? "")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"');
}

export function stripMarkupToParagraphs(raw) {
  const cleaned = decodeHtml(raw)
    .replace(/<linklist>[\s\S]*?<\/linklist>/gi, "\n")
    .replace(/<listlink>[\s\S]*?<\/listlink>/gi, "\n")
    .replace(/<table>[\s\S]*?<\/table>/gi, "\n")
    .replace(/<h[1-6]?>[\s\S]*?<\/h[1-6]?>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|frame|li|div|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  return cleaned
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length >= 6);
}

/** Convert an inclusive numeric range like "3-18" or "5-20" into a dice expression ("3d6", "5d4"). */
export function rangeToDice(low, high) {
  const a = Number(low);
  const b = Number(high);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a <= 0 || b < a) return "";
  if (a === b) return String(a);
  // Check exact N*dS (e.g. 3-18 => 3d6, 5-20 => 5d4, 2-8 => 2d4, 1-4 => 1d4)
  if (b % a === 0) {
    const sides = b / a;
    if (DICE_SIDES.includes(sides)) return `${a}d${sides}`;
  }
  // Check scaled multiples of 10 or 100 (e.g. 10-60 => 1d6*10, 20-120 => 2d6*10)
  for (const mult of [10, 100, 1000]) {
    if (a % mult === 0 && b % mult === 0) {
      const inner = rangeToDice(a / mult, b / mult);
      if (inner && inner.includes("d")) return `${inner}*${mult}`;
    }
  }
  // Check flat offset 1dS + K (e.g. 2-7 => 1d6+1)
  const span = b - a + 1;
  if (DICE_SIDES.includes(span)) {
    const bonus = a - 1;
    return bonus > 0 ? `1d${span}+${bonus}` : `1d${span}`;
  }
  // Fallback: midpoint integer so it is always directly usable
  return String(Math.round((a + b) / 2));
}

function parseQtyToken(token) {
  if (!token) return 1;
  const t = token.trim().toLowerCase();
  if (/^\d+d\d+(?:[+-]\d+)?$/i.test(t)) return t.toLowerCase();
  const range = /^(\d+)\s*-\s*(\d+)$/.exec(t);
  if (range) return rangeToDice(Number(range[1]), Number(range[2])) || 1;
  if (/^\d[\d,]*$/.test(t)) return Math.max(1, Number(t.replace(/,/g, "")) || 1);
  if (t.startsWith("half a dozen")) return 6;
  if (t.startsWith("a pair of") || t.startsWith("pair of")) return 2;
  if (t.startsWith("a dozen") || t.startsWith("dozen")) return 12;
  if (t in NUMBER_WORDS) return NUMBER_WORDS[t];
  return 1;
}

function titleCase(str) {
  const minor = new Set(["a", "an", "and", "as", "at", "by", "for", "from", "in", "into", "of", "on", "or", "the", "to", "with"]);
  return str
    .trim()
    .replace(/\s+/g, " ")
    .split(" ")
    .map((word, idx) => {
      if (!word) return "";
      if (/^\+\d+$/.test(word) || /^(?:gp|sp|cp|ep|pp)$/i.test(word)) return word.toLowerCase();
      const low = word.toLowerCase();
      if (idx > 0 && minor.has(low)) return low;
      return word[0].toUpperCase() + word.slice(1);
    })
    .join(" ");
}

function cleanItemLabel(raw) {
  let s = raw
    .replace(/^[\s,;:.—-]+|[\s,;:.—-]+$/g, "")
    .replace(/^.*\b(?:holds?|contains?|keeps?|hides?|conceals?)\s+(?:a|an|the)\s+/i, "")
    .replace(/^(?:and|or|also|plus|with|as well as|including|containing|holds?|contains?|has|have|wears?|carries?|carrying|hidden(?:\s+\w+){0,4}\s+(?:are|is)|there\s+(?:are|is)|amidst\s+[^,]+(?:are|is))\s+/i, "")
    .replace(/^(?:a|an|the|some|several|of)\s+/i, "")
    .replace(/\s+(?:which|that)\s+(?:is|are)\s+easily\s+.*$/i, "")
    .replace(/\s+(?:easily\s+)?worth\s+.*$/i, "")
    .replace(/\s+(?:is|are)\s+of\s+high\s+quality$/i, "")
    .replace(/\s*\([^)]*\)\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (s.length > 88) s = s.slice(0, 88).replace(/\s+\S*$/, "");
  return s;
}

function nonIdForMagic(name) {
  const low = name.toLowerCase();
  if (/potion|elixir|philter|oil\b/.test(low)) return "Potion";
  if (/scroll/.test(low)) return "Scroll";
  if (/wand/.test(low)) return "Wand";
  if (/rod/.test(low)) return "Rod";
  if (/staff|staves/.test(low)) return "Staff";
  if (/ring/.test(low)) return "Ring";
  if (/arrow/.test(low)) return "Arrows";
  if (/bolt/.test(low)) return "Crossbow Bolts";
  if (/bullet/.test(low)) return "Sling Bullets";
  if (/dart/.test(low)) return "Darts";
  if (/dagger/.test(low)) return "Dagger";
  if (/longsword/.test(low)) return "Longsword";
  if (/shortsword|short sword/.test(low)) return "Shortsword";
  if (/greatsword|two-handed sword/.test(low)) return "Greatsword";
  if (/bastard sword/.test(low)) return "Bastard Sword";
  if (/sword/.test(low)) return "Sword";
  if (/axe/.test(low)) return "Axe";
  if (/mace/.test(low)) return "Mace";
  if (/hammer/.test(low)) return "Hammer";
  if (/spear|javelin|lance|halberd|glaive|trident/.test(low)) return "Polearm";
  if (/bow/.test(low)) return "Bow";
  if (/shield|buckler/.test(low)) return "Shield";
  if (/armor|mail|plate|leather|chain/.test(low)) return "Armor";
  if (/cloak|cape|mantle/.test(low)) return "Cloak";
  if (/boots/.test(low)) return "Boots";
  if (/bracers/.test(low)) return "Bracers";
  if (/amulet|brooch|necklace|pendant|medallion|periapt|scarab|talisman/.test(low)) return "Jewelry";
  if (/bag|pouch|haversack/.test(low)) return "Bag";
  if (/gauntlets|gloves/.test(low)) return "Gauntlets";
  if (/belt|girdle/.test(low)) return "Belt";
  if (/helm|hat|circlet/.test(low)) return "Helm";
  if (/robe/.test(low)) return "Robe";
  return "Unidentified Magic Item";
}

function addCoin(coins, currency, amount) {
  const cur = COIN_MAP[String(currency).toLowerCase()];
  if (!cur) return;
  const prev = coins.get(cur);
  if (typeof amount === "number") {
    if (!Number.isFinite(amount) || amount <= 0) return;
    if (prev === undefined) coins.set(cur, amount);
    else if (typeof prev === "number") coins.set(cur, prev + amount);
    else coins.set(cur, `${prev}+${amount}`);
  } else if (typeof amount === "string" && amount.trim()) {
    const expr = amount.trim();
    if (prev === undefined) coins.set(cur, expr);
    else coins.set(cur, `${prev}+${expr}`);
  }
}

function extractNumberedLootList(paragraph) {
  // Matches either inline "Roll 1d8 ...: 1, item (detail, 35 gp); 2, item (detail, 1,000 gp); ..."
  // OR multi-item numbered sentences "1. A bottle ... (35 gp) 2. A stoppered vial ... (1,000 gp)"
  const entries = [];
  const inlineRx = /(?:^|[;:.]\s*)(\d{1,2})\s*[,.]\s+([^;]+?)(?=(?:\s*[;.]\s*\d{1,2}\s*[,.]\s+)|$)/g;
  let match;
  while ((match = inlineRx.exec(paragraph)) !== null) {
    const num = Number(match[1]);
    const body = match[2].trim().replace(/[.;]+$/, "");
    if (num >= 1 && num <= 20 && body.length >= 6) {
      entries.push({ num, body });
    }
  }
  if (entries.length < 3) return null;
  // Verify sequential starting at 1
  if (entries[0].num !== 1) return null;
  for (let i = 1; i < entries.length; i++) {
    if (entries[i].num !== entries[i - 1].num + 1) return null;
  }
  // Must actually look like treasure/items (at least half mention gp/sp/cp/pp/worth/magic)
  const treasureCount = entries.filter((e) => /\b\d[\d,]*\s*(?:cp|sp|ep|gp|pp)\b|\bworth\b|\+\s*[1-5]\b|\b(?:potion|scroll|ring|wand|gem|vial|bottle|flask|box|bag|tube)\b/i.test(e.body)).length;
  if (treasureCount < Math.ceil(entries.length / 2)) return null;

  const diceMatch = /\b(?:roll|use)\s+(1?d\d+)\b/i.exec(paragraph);
  const dice = diceMatch ? (diceMatch[1].startsWith("d") ? `1${diceMatch[1]}` : diceMatch[1]).toLowerCase() : `1d${entries.length}`;
  const items = entries.map((entry) => {
    const valMatch = /\b(?:worth\s+)?(\d[\d,]*)\s*(cp|sp|ep|gp|pp)(?:\s+each)?\b/i.exec(entry.body);
    const cost = valMatch ? `${valMatch[1]} ${valMatch[2].toLowerCase()}` : "";
    const qtyMatch = /\b(\d+d\d+|\d+\s*-\s*\d+|\d+)\s+(?=[a-z])/i.exec(entry.body.replace(/\([^)]*\)/g, ""));
    const count = qtyMatch ? parseQtyToken(qtyMatch[1]) : 1;
    const paren = /\(([^)]+)\)/.exec(entry.body);
    const outerName = cleanItemLabel(entry.body.replace(/\([^)]*\)/g, ""));
    let trueName = outerName;
    let nonid = "";
    let identified = 1;
    if (paren) {
      // e.g. "a bottle of dull red powder (phosphorus, 35 gp)" -> identified name "Phosphorus (Bottle of Dull Red Powder)", non-id "Bottle of Dull Red Powder"
      const parts = paren[1].split(",").map((p) => p.trim()).filter((p) => p && !/^(?:worth\s+)?\d[\d,]*\s*(?:cp|sp|ep|gp|pp)(?:\s+(?:each|weight))?$/i.test(p));
      if (parts.length && parts[0].length >= 3 && !/^(?:the set|total|each|approx)/i.test(parts[0])) {
        trueName = `${titleCase(parts[0])} (${titleCase(outerName)})`;
        nonid = titleCase(outerName);
        identified = 0;
      }
    }
    return {
      num: entry.num,
      name: titleCase(trueName || outerName || `Item ${entry.num}`),
      count,
      cost,
      isidentified: identified,
      ...(nonid ? { nonid_name: nonid } : {}),
      raw: entry.body,
    };
  });
  return { dice, entries: items, raw: paragraph };
}

function extractParagraphLoot(paragraph) {
  const coins = new Map();
  const items = [];
  const seenItems = new Set();
  const notes = [];

  const pushItem = (item) => {
    const key = `${item.name.toLowerCase()}|${item.cost || ""}`;
    if (!item.name || item.name.length < 3 || seenItems.has(key)) return;
    seenItems.add(key);
    items.push(item);
  };

  // 1. Check numbered random-find loot list first (e.g. Moathouse Alchemist's Lab 1-8)
  const listHit = extractNumberedLootList(paragraph);
  if (listHit) {
    for (const it of listHit.entries) {
      pushItem({
        name: it.name,
        count: it.count,
        cost: it.cost,
        type: "Treasure",
        subtype: "Valuable",
        isidentified: it.isidentified,
        ...(it.nonid_name ? { nonid_name: it.nonid_name } : {}),
        description: it.raw,
      });
    }
    return { coins, items, table: listHit, notes: [paragraph.slice(0, 220)] };
  }

  // 2. Priced gems/stones in "three 50 gp gems" / "2 100 gp diamonds" format
  const pricedGemRx = /\b(a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\d+d\d+|\d+\s*-\s*\d+|\d+)\s+(\d[\d,]*)\s*(gp|sp|pp|ep|cp)\s+(gems?|jewels?|stones?|diamonds?|rub(?:y|ies)|emeralds?|sapphires?|pearls?|opals?|garnets?|agates?|zircons?|citrines?|topaz(?:es)?|ambers?|jades?|amethysts?|onyxes?|tourmalines?|peridots?|aquamarines?|necklaces?|rings?|bracelets?|brooches?|goblets?|chalices?|cups?|statuettes?|figurines?|tapestries|carpets?|rugs?|furs?|pelts?|art\s+objects?)\b/gi;
  let m;
  while ((m = pricedGemRx.exec(paragraph)) !== null) {
    const count = parseQtyToken(m[1]);
    const val = `${m[2]} ${m[3].toLowerCase()}`;
    const noun = titleCase(m[4].replace(/ies$/i, "y").replace(/s$/i, ""));
    pushItem({ name: `${noun} (${val})`, count, cost: val, type: "Treasure", subtype: "Gem / Art", isidentified: 1 });
  }

  // 3. Named items with explicit worth/parenthetical value:
  //    "an ivory box ... (easily worth 50 gp ...)"
  //    "two bolts of fine cloth worth 60 gp each"
  //    "1-2 citrines (50 gp each)"
  //    "an inlaid wooden box with ivory handles and decorations (45 gp)"
  const clauses = paragraph.split(/(?<=[.!?;])\s+|,\s+(?=(?:and\s+)?(?:a|an|the|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\d+d\d+|\d+\s*-\s*\d+|\d+)\s+[a-z])/i);
  for (const clause of clauses) {
    // Pattern A: "<qty> <item phrase> ( ... worth? <N> gp ... )"
    const parenVal = /(?:^|\b)(a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|a\s+pair\s+of|a\s+dozen|\d+d\d+|\d+\s*-\s*\d+|\d+)\s+([a-z][a-z0-9'\s,-]{2,72}?)\s*\(([^)]*?\b(\d[\d,]*)\s*(gp|sp|pp|ep|cp)\b[^)]*)\)/gi;
    while ((m = parenVal.exec(clause)) !== null) {
      const label = cleanItemLabel(m[2]);
      if (!label || /^(?:cp|sp|ep|gp|pp|coins?|pieces?|gold|silver|copper|platinum|electrum)$/i.test(label)) continue;
      if (/\b(?:hp|ac|dc|hd|xp|level|round|turn|feet|ft|mile|hour|day|damage|attack|save|check|bonus|penalty|cost|rent|fee|price|room|meal|ale|wine|beer|lodging)\b/i.test(label)) continue;
      const count = parseQtyToken(m[1]);
      const cost = `${m[4]} ${m[5].toLowerCase()}`;
      pushItem({ name: titleCase(label), count, cost, type: "Treasure", subtype: "Art / Valuable", isidentified: 1, description: m[3].trim() });
    }
    // Pattern B: "<qty> <item phrase> (which is)? (easily)? worth <N> gp"
    const worthVal = /(?:^|\b)(a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|a\s+pair\s+of|a\s+dozen|\d+d\d+|\d+\s*-\s*\d+|\d+)\s+([a-z][a-z0-9'\s,-]{2,72}?)\s+(?:(?:which|that)\s+(?:is|are)\s+)?(?:easily\s+)?worth\s+(?:about\s+|at\s+least\s+)?(\d[\d,]*)\s*(gp|sp|pp|ep|cp)\b/gi;
    while ((m = worthVal.exec(clause)) !== null) {
      const label = cleanItemLabel(m[2]);
      if (!label || /^(?:cp|sp|ep|gp|pp|coins?|pieces?|gold|silver|copper|platinum|electrum|total|all|each|it|them|this|that|everything)$/i.test(label)) continue;
      if (/\b(?:hp|ac|dc|hd|xp|level|round|turn|feet|ft|mile|hour|day|damage|attack|save|check|bonus|penalty)\b/i.test(label)) continue;
      const count = parseQtyToken(m[1]);
      const cost = `${m[3]} ${m[4].toLowerCase()}`;
      pushItem({ name: titleCase(label), count, cost, type: "Treasure", subtype: "Art / Valuable", isidentified: 1 });
    }
  }

  // 4. Magic items with +1..+5 bonus: "four magical arrows +1", "+1 longsword", "ring of protection +1", "shield +2"
  const gearAlt = GEAR_FOR_BONUS.join("|");
  const bonusAfterRx = new RegExp(`\\b(?:(a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\\d+d\\d+|\\d+\\s*-\\s*\\d+|\\d+)\\s+)?(?:magic(?:al)?\\s+)?((?:[a-z]+\\s+){0,2}(?:${gearAlt}))\\s*\\+\\s*([1-5])\\b`, "gi");
  while ((m = bonusAfterRx.exec(paragraph)) !== null) {
    const count = parseQtyToken(m[1]);
    const base = cleanItemLabel(m[2]);
    if (!base) continue;
    const full = `${titleCase(base)} +${m[3]}`;
    pushItem({ name: full, count, type: "Magic Item", subtype: "Enchanted", isidentified: 0, nonid_name: nonIdForMagic(full) });
  }
  const bonusBeforeRx = new RegExp(`\\b(?:(a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\\d+d\\d+|\\d+\\s*-\\s*\\d+|\\d+)\\s+)?\\+\\s*([1-5])\\s+(?:magic(?:al)?\\s+)?((?:[a-z]+\\s+){0,2}(?:${gearAlt}))\\b`, "gi");
  while ((m = bonusBeforeRx.exec(paragraph)) !== null) {
    const count = parseQtyToken(m[1]);
    const base = cleanItemLabel(m[3]);
    if (!base) continue;
    const full = `${titleCase(base)} +${m[2]}`;
    pushItem({ name: full, count, type: "Magic Item", subtype: "Enchanted", isidentified: 0, nonid_name: nonIdForMagic(full) });
  }

  // 5. Named wondrous / consumable magic items ("potion of healing", "scroll of fireball", "wand of magic missiles", "cloak of elvenkind")
  const magicHeadAlt = MAGIC_ITEM_HEADS.join("|");
  const namedMagicRx = new RegExp(`\\b(?:(a|an|one|two|three|four|five|six|seven|eight|nine|ten|\\d+d\\d+|\\d+\\s*-\\s*\\d+|\\d+)\\s+)?(${magicHeadAlt})\\s+of\\s+([a-z][a-z'\\s-]{2,42}?)(?=[.,;:)\\]]|\\s+(?:and|or|with|which|that|in|on|at|from|to|for|worth|holding|containing)\\b|$)`, "gi");
  while ((m = namedMagicRx.exec(paragraph)) !== null) {
    const count = parseQtyToken(m[1]);
    const tail = m[3].trim().replace(/\s+(?:the|a|an)$/i, "");
    if (!tail || /\b(?:water|oil|wine|ale|beer|food|grain|flour|salt|sand|dirt|ash|coal|wood|iron|gold|silver|copper|coins|gems|holding\s+nothing)\b/i.test(tail)) continue;
    const full = titleCase(`${m[2]} of ${tail}`);
    pushItem({ name: full, count, type: "Magic Item", subtype: titleCase(m[2]), isidentified: 0, nonid_name: nonIdForMagic(full) });
  }

  // 6. Coins (fixed amounts, dice expressions, or ranges like "3-18 sp", "2,000 cp", "37 pp", "5-20 pp")
  //    Skip anything inside parentheses "(50 gp)" or preceded/followed by item price phrasing.
  const coinRx = /\b(\d+d\d+(?:\s*[x×*]\s*\d+)?|\d+\s*-\s*\d+|\d[\d,]*)\s*(cp|sp|ep|gp|pp|copper\s+pieces?|silver\s+pieces?|electrum\s+pieces?|gold\s+pieces?|platinum\s+pieces?)\b/gi;
  while ((m = coinRx.exec(paragraph)) !== null) {
    const before = paragraph.slice(Math.max(0, m.index - 48), m.index);
    const after = paragraph.slice(m.index + m[0].length, Math.min(paragraph.length, m.index + m[0].length + 36));
    // Skip if inside parenthetical value like "(45 gp)" or "(worth 50 gp each)"
    const lastOpen = before.lastIndexOf("(");
    const lastClose = before.lastIndexOf(")");
    if (lastOpen > lastClose) continue;
    if (PRICE_CONTEXT_BEFORE.test(before) || PRICE_CONTEXT_AFTER.test(after)) continue;

    const rawAmt = m[1].trim();
    const cur = m[2].trim();
    let amount;
    if (/d/i.test(rawAmt)) {
      amount = rawAmt.replace(/[x×]/gi, "*").replace(/\s+/g, "").toLowerCase();
    } else if (/^\d+\s*-\s*\d+$/.test(rawAmt)) {
      const [lo, hi] = rawAmt.split("-").map((n) => Number(n.trim()));
      amount = rangeToDice(lo, hi);
      if (/each\s+\w+\s+has\b/i.test(before)) {
        notes.push(`Variable carried coins: ${m[0]}`);
      }
    } else {
      const num = Number(rawAmt.replace(/,/g, ""));
      if (!Number.isFinite(num) || num <= 0 || num > 10_000_000) continue;
      amount = num;
    }
    addCoin(coins, cur, amount);
  }

  return { coins, items, table: null, notes };
}

/**
 * Scan an array of adventure story entries ({ id, name, category?, text, fgPath? })
 * and return proposed Treasure Parcels (and any numbered random loot Tables).
 */
export function extractParcelsFromStories(stories) {
  const proposals = [];
  for (const story of stories ?? []) {
    const title = String(story.name ?? "").trim();
    if (!title || NON_TREASURE_TITLE.test(title)) continue;
    const paragraphs = stripMarkupToParagraphs(story.text ?? "");
    if (!paragraphs.length) continue;

    const totalCoins = new Map();
    const totalItems = [];
    const seen = new Set();
    const tables = [];
    const snippets = [];

    for (const para of paragraphs) {
      // Quick pre-filter so non-treasure prose is skipped fast
      if (!/\b(?:\d[\d,-]*\s*(?:cp|sp|ep|gp|pp|copper|silver|electrum|gold|platinum)|\+\s*[1-5]\b|worth\s+\d|potion\s+of|scroll\s+of|wand\s+of|ring\s+of|cloak\s+of|boots\s+of|staff\s+of|rod\s+of|amulet\s+of|bag\s+of|bracers\s+of)\b/i.test(para)) {
        continue;
      }
      const found = extractParagraphLoot(para);
      let hit = false;
      for (const [cur, amt] of found.coins) {
        addCoin(totalCoins, cur, amt);
        hit = true;
      }
      for (const item of found.items) {
        const key = `${item.name.toLowerCase()}|${item.cost || ""}`;
        if (!seen.has(key)) {
          seen.add(key);
          totalItems.push(item);
          hit = true;
        }
      }
      if (found.table) {
        tables.push(found.table);
        hit = true;
      }
      if (hit) {
        snippets.push(para.length > 260 ? `${para.slice(0, 257)}…` : para);
      }
    }

    if (totalCoins.size === 0 && totalItems.length === 0) continue;

    const coinlist = {};
    const coinOrder = ["PP", "GP", "EP", "SP", "CP"];
    let ci = 1;
    for (const cur of coinOrder) {
      if (!totalCoins.has(cur)) continue;
      coinlist[`id-${String(ci++).padStart(5, "0")}`] = { description: cur, amount: totalCoins.get(cur) };
    }

    const itemlist = {};
    totalItems.forEach((item, idx) => {
      itemlist[`id-${String(idx + 1).padStart(5, "0")}`] = {
        name: item.name,
        count: item.count ?? 1,
        ...(item.cost ? { cost: item.cost } : {}),
        ...(item.type ? { type: item.type } : {}),
        ...(item.subtype ? { subtype: item.subtype } : {}),
        isidentified: item.isidentified === 0 ? 0 : 1,
        ...(item.nonid_name ? { nonid_name: item.nonid_name } : {}),
        ...(item.description ? { description: item.description } : {}),
      };
    });

    const summary = [
      ...Object.values(coinlist).map((c) => `${c.amount} ${c.description}`),
      ...Object.values(itemlist).map((it) => (it.count && it.count !== 1 ? `${it.count} × ${it.name}` : it.name)),
    ].join(", ");

    proposals.push({
      key: story.fgPath || story.id || title,
      storyPath: story.fgPath || "",
      storyId: story.id || "",
      category: story.category || "",
      name: title,
      description: snippets.slice(0, 2).join("\n\n"),
      coinlist,
      itemlist,
      summary,
      tables: tables.map((tbl, idx) => ({
        name: tables.length > 1 ? `${title} — Loot Table ${idx + 1}` : `${title} — Search Finds`,
        dice: tbl.dice,
        rows: tbl.entries.map((e) => ({
          fromrange: e.num,
          torange: e.num,
          result: e.raw,
        })),
      })),
    });
  }
  return proposals;
}
