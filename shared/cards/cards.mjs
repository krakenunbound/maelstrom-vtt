// Ability cards: a character's spells and weapons as cards to lay out, the
// way some tables use printed spell cards. A card is a view of the sheet, never
// its own count: a spell card is spent when no slot of its level or higher is
// left, a cantrip or a weapon never; a long rest gives the slots back and the
// cards stand up again. Used by the Cards window (src/cards) and kraken_cards.

const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const plain = (html) =>
  String(html ?? "")
    .replace(/<\/p>\s*<p>/g, "\n\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .trim();
export const cardKey = (name) =>
  String(name ?? "")
    .toLowerCase()
    .replace(/'/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

// The schools' colours (the card's frame, its glow and its sparks).
export const SCHOOLS = {
  abjuration: { color: "#4f9de8", glyph: "shield" },
  conjuration: { color: "#e8a83c", glyph: "sparkle" },
  divination: { color: "#9fd6e8", glyph: "eye" },
  enchantment: { color: "#e86fbf", glyph: "heart" },
  evocation: { color: "#ef5b35", glyph: "damage" },
  illusion: { color: "#9a6ff0", glyph: "mood" },
  necromancy: { color: "#7fcf6b", glyph: "skull" },
  transmutation: { color: "#d9c255", glyph: "flask" },
  weapon: { color: "#b8b2a6", glyph: "combat" },
  // The other cards' frames (otherCards below).
  item: { color: "#d9a441", glyph: "flask" },
  feature: { color: "#c9b28a", glyph: "shield" },
  asset: { color: "#8fb3c9", glyph: "sparkle" },
  aspect: { color: "#e8c65a", glyph: "sparkle" },
  stunt: { color: "#e88a5a", glyph: "damage" },
  ability: { color: "#c98a4a", glyph: "mood" },
  "swade-power": { color: "#2dd4a8", glyph: "sparkle" },
  "swade-edge": { color: "#f0a83a", glyph: "shield" },
  "swade-cyberware": { color: "#58d5f7", glyph: "combat" },
};
// What the sparks of a cast look like, by its damage type (or healing).
export const SPARKS = { fire: "embers", radiant: "motes", cold: "frost", lightning: "arcs", thunder: "rings", necrotic: "smoke", poison: "smoke", acid: "drops", psychic: "rings", force: "motes", healing: "motes" };

// The slot a spell of `level` would use: its own, else the lowest free one above.
export function freeSlot(slots, level) {
  if (level <= 0) return 0;
  const free = Object.entries(slots ?? {})
    .map(([key, slot]) => [num(String(key).slice(1)), slot])
    .filter(([at, slot]) => at >= level && num(slot?.used) < num(slot?.max))
    .sort((a, b) => a[0] - b[0])[0];
  return free ? free[0] : null;
}

// data: the character's data; spells: the campaign's spell records ({ id, name, data }).
// A character's spell slots by level ({ l1: { max, used } }): 5E's own (a slot of the level or higher, a warlock's
// Pact Magic too), else spells per day, spent at the spell's own level as the cast spends them (combat.cjs): AD&D
// 2E's row per casting class and Basic Fantasy's from 1st level, 3.5E's from level 0 (cantrips and orisons count),
// added up across classes.
const isFiveE = (data) => [data?.slots, data?.pactslots].some((slots) => slots && typeof slots === "object" && Object.keys(slots).length);
export function slotsOf(data) {
  if (isFiveE(data)) {
    // The two pools side by side, as one count a level (the cast spends the spell slots first, then the pact's).
    const out = {};
    for (const slots of [data.slots, data.pactslots])
      for (const [key, slot] of Object.entries(slots ?? {})) {
        const now = out[key] ?? { max: 0, used: 0 };
        out[key] = { max: now.max + num(slot?.max), used: now.used + num(slot?.used) };
      }
    return out;
  }
  const cast = data?.spellcasting;
  const rows = (Array.isArray(cast) ? cast : cast && typeof cast === "object" ? [cast] : []).filter((row) => row && Array.isArray(row.perday));
  // 3.5E's spells a day start at level 0 (it names a class and its stat); 2E's rows and Basic Fantasy's at 1st.
  const fromZero = !Array.isArray(cast) && Boolean(cast?.stat);
  const out = {};
  for (const row of rows) {
    row.perday.forEach((max, index) => {
      if (!(num(max) > 0)) return;
      const key = `l${fromZero ? index : index + 1}`;
      const now = out[key] ?? { max: 0, used: 0 };
      out[key] = { max: now.max + num(max), used: now.used + num(row.used?.[index]) };
    });
  }
  return out;
}
// The slot a spell would use in this game: 5E's of its level or higher; elsewhere only its own level's, and a 3.5E
// cantrip or orison too (its level-0 spells a day). null when none is left; 0 when nothing is spent.
function slotFor(data, slots, level) {
  if (isFiveE(data)) return freeSlot(slots, level);
  const own = slots[`l${level}`];
  if (level <= 0 && !own) return 0;
  return own && num(own.used) < num(own.max) ? level : null;
}
// 2E / Basic Fantasy: memorized copies of a spell ({ total, used, left }), or null when the sheet doesn't memorize.
function memorizedCopies(data, name) {
  const rows = Object.values(data?.spellrows ?? {}).filter((row) => row && typeof row === "object");
  if (!rows.some((row) => num(row.memorized) > 0)) return null;
  const row = rows.find((item) => String(item.name ?? "").toLowerCase() === String(name).toLowerCase());
  const total = row ? Math.max(0, Math.round(num(row.memorized))) : 0;
  const used = row ? Math.min(total, Math.max(0, Math.round(num(row.cast)))) : 0;
  return { total, used, left: Math.max(0, total - used) };
}
function memorizedOut(data, name) {
  const memo = memorizedCopies(data, name);
  return memo !== null && memo.left <= 0;
}

export function cardsFor(data, spells = []) {
  const out = [];
  const slots = slotsOf(data);
  const byName = new Map(spells.map((spell) => [String(spell.name).toLowerCase(), spell]));
  const concentration = String(data?.concentration ?? "");
  // A spell listed twice (from two classes, say) is one card.
  const names = [...new Map((Array.isArray(data?.spells) ? data.spells.map(String) : []).map((name) => [cardKey(name), name])).values()];
  for (const name of names) {
    const spell = byName.get(name.toLowerCase());
    const sd = spell?.data ?? {};
    const level = Math.max(0, Math.round(num(sd.level)));
    const school = String(sd.school ?? "").toLowerCase();
    const rows = Object.values(sd.actions ?? {}).filter((row) => row && typeof row === "object");
    const damage = rows.find((row) => row.type === "damage");
    const damageType = String(Object.values(damage?.damagelist ?? {})[0]?.type ?? "").toLowerCase();
    const heals = rows.some((row) => row.type === "heal");
    const slot = slotFor(data, slots, level);
    const pool = Object.entries(slots)
      .filter(([key]) => num(String(key).slice(1)) === level)
      .map(([, value]) => ({ max: num(value?.max), used: num(value?.used) }))[0] ?? null;
    // How many stacked card copies this spell shows before a rest: memorized copies (2E / Basic Fantasy)
    // take priority, else the spell's own level slot pool (5E / Descending Darkness / 3.5E).
    const memo = memorizedCopies(data, spell?.name ?? name);
    const copies =
      memo !== null
        ? memo.total > 0
          ? memo
          : null
        : pool && pool.max > 0
          ? { total: pool.max, used: Math.min(pool.max, Math.max(0, pool.used)), left: Math.max(0, pool.max - pool.used) }
          : null;
    out.push({
      id: `spell:${cardKey(name)}`,
      kind: "spell",
      name: spell?.name ?? name,
      recordId: spell?.id ?? "",
      level,
      school: SCHOOLS[school] ? school : "evocation",
      castingtime: String(sd.castingtime ?? ""),
      range: String(sd.range ?? ""),
      duration: String(sd.duration ?? ""),
      concentration: /concentration/i.test(String(sd.duration ?? "")),
      concentrating: concentration !== "" && concentration.toLowerCase() === name.toLowerCase(),
      text: plain(sd.description),
      sparks: heals ? "healing" : SPARKS[damageType] ?? "motes",
      art: Boolean(sd.picture || sd.card),
      // Spent: no slot left it may use (a 5E cantrip never is), or (2E) no memorized copy left today.
      spent: slot === null || memorizedOut(data, spell?.name ?? name),
      slot,
      pool,
      copies,
      known: Boolean(spell),
    });
  }
  // Castles & Crusades (SiegeCore): spells & powers in data.powers (skipped if already emitted via data.spells).
  const seenSpells = new Set(names.map((name) => cardKey(name)));
  const guessSchool = (power) => {
    const raw = String(power?.school ?? "").toLowerCase();
    if (SCHOOLS[raw]) return raw;
    const text = `${String(power?.name ?? "")} ${String(power?.shortdescription ?? "")}`.toLowerCase();
    if (/cure|heal|first aid|aid|sanctuary|create water|summon/.test(text)) return "conjuration";
    if (/bless|shield|armor|protection|resist|ward|banish/.test(text)) return "abjuration";
    if (/detect|identify|locate|augury|read|know/.test(text)) return "divination";
    if (/sleep|charm|command|hold|calm|fear|fear/.test(text)) return "enchantment";
    if (/invisib|illusion|blur|mirror|ghost|silent/.test(text)) return "illusion";
    if (/undead|death|necrom|turn|chill|cause/.test(text)) return "necromancy";
    if (/alter|mend|open|feather|haste|slow|polymorph|enlarge/.test(text)) return "transmutation";
    return "evocation";
  };
  for (const [key, power] of Object.entries(data?.powers ?? {})) {
    if (!power || typeof power !== "object" || !power.name) continue;
    const name = String(power.name);
    if (seenSpells.has(cardKey(name))) continue;
    seenSpells.add(cardKey(name));
    const level = Math.max(0, Math.round(num(power.level)));
    const pActions = Object.values(power.actions ?? {}).filter((row) => row && typeof row === "object");
    const heals = pActions.some((row) => Boolean(row.heal)) || /\b(cure|heal|first aid)\b/i.test(name);
    const dmg = pActions.find((row) => Boolean(row.damage));
    const dmgType = String(dmg?.damagetype ?? dmg?.type ?? "").toLowerCase();
    const isAbility = Boolean(power.packagesource);
    const slot = isAbility ? 0 : slotFor(data, slots, level);
    const pool = isAbility
      ? null
      : (Object.entries(slots)
          .filter(([sKey]) => num(String(sKey).slice(1)) === level)
          .map(([, value]) => ({ max: num(value?.max), used: num(value?.used) }))[0] ?? null);
    const copies = pool && pool.max > 0 ? { total: pool.max, used: Math.min(pool.max, Math.max(0, pool.used)), left: Math.max(0, pool.max - pool.used) } : null;
    const saveBit = power.savetext && String(power.savetext).toLowerCase() !== "none" ? ` Save: ${String(power.savetext)}.` : "";
    out.push({
      id: `spell:${cardKey(name)}`,
      kind: "spell",
      name,
      powerKey: key,
      recordId: "",
      level,
      school: guessSchool(power),
      castingtime: String(power.castingtime ?? (isAbility ? "Ability" : "Action")),
      range: String(power.range ?? ""),
      duration: String(power.duration ?? ""),
      concentration: /concentration/i.test(String(power.duration ?? "")),
      concentrating: concentration !== "" && concentration.toLowerCase() === name.toLowerCase(),
      text: `${plain(power.shortdescription || power.description)}${saveBit}`.trim(),
      sparks: heals ? "healing" : SPARKS[dmgType] ?? "motes",
      art: false,
      spent: slot === null,
      slot,
      pool,
      copies,
      known: true,
    });
  }
  for (const [key, attack] of Object.entries(data?.attacks ?? {})) {
    if (!attack || typeof attack !== "object" || !attack.name) continue;
    const bonus = num(attack.bonus);
    out.push({
      id: `weapon:${key}`,
      kind: "weapon",
      name: String(attack.name),
      weapon: key,
      level: 0,
      school: "weapon",
      castingtime: "Action",
      range: String(attack.type ?? "") === "ranged" ? "Ranged" : "Melee",
      duration: "",
      concentration: false,
      concentrating: false,
      text: `${bonus >= 0 ? "+" : ""}${bonus} to hit, ${String(attack.damage ?? attack.dice ?? "")}${attack.dmgtype ? ` ${attack.dmgtype}` : ""} damage.`,
      sparks: "sparks",
      art: false,
      spent: false,
      slot: 0,
      pool: null,
      copies: null,
      known: true,
      damage: String(attack.damage ?? attack.dice ?? ""),
      bonus,
      weaponKind: weaponKind(String(attack.name), String(attack.type ?? "")),
    });
  }
  // Castles & Crusades (SiegeCore): wielded weapons live in inventorylist (carried === 2 with a damage formula).
  if (Object.keys(data?.attacks ?? {}).length === 0 && data?.inventorylist && typeof data.inventorylist === "object") {
    for (const [key, item] of rowsOf(data.inventorylist)) {
      if (!item || typeof item !== "object" || !item.name) continue;
      if (num(item.carried) !== 2 || !String(item.damage ?? "").trim()) continue;
      const name = String(item.name);
      const ranged = String(item.attacktype ?? "").toLowerCase() === "ranged" || /\b(bow|crossbow|sling|dart|javelin|blowgun)\b/i.test(name);
      const bonus = num(data?.attack?.[ranged ? "ranged" : "melee"]?.total) + num(item.bthbonus);
      const damageText = String(item.damage ?? "");
      out.push({
        id: `weapon:${key}`,
        kind: "weapon",
        name,
        weapon: key,
        level: 0,
        school: "weapon",
        castingtime: "Action",
        range: ranged ? "Ranged" : "Melee",
        duration: "",
        concentration: false,
        concentrating: false,
        text: `${bonus >= 0 ? "+" : ""}${bonus} to hit, ${damageText} damage.`,
        sparks: "sparks",
        art: false,
        spent: false,
        slot: 0,
        pool: null,
        copies: null,
        known: true,
        damage: damageText,
        bonus,
        weaponKind: weaponKind(name, ranged ? "ranged" : "melee"),
      });
    }
  }
  out.push(...otherCards(data));
  return out;
}

// What else tables print as cards, from each game's sheet: a d20 character's potions, scrolls,
// wands and kits (used through the Supplies) and class features; Cairn's spellbooks, scrolls and
// relics; Ironsworn's and Starforged's assets; Fate's aspects and stunts; Forged in the Dark's
// special abilities. artKey names its picture (src/assets/cards/<artKey>.webp); group, its row.
const rowsOf = (value) => (Array.isArray(value) ? value.map((row, index) => [String(index), row]) : Object.entries(value && typeof value === "object" ? value : {}));
const ITEM_ART = [
  ["potion", /potion|elixir|philter|philtre|draught|tonic|oil of/i],
  ["scroll", /scroll/i],
  ["wand", /\bwand\b|\brod of\b/i],
  ["kit", /\bkit\b|healer|herbalism|antitoxin/i],
];
const FEATURE_ART = [
  ["feature-divine", /divin|smite|lay on hands|turn undead|channel|blessing|aura|holy|sacred|prayer/i],
  ["feature-primal", /wild shape|rage|beast|nature|primal|druid|ranger|favored|companion|totem/i],
  ["feature-skill", /sneak|cunning|expertise|thie|evasion|reliable|uncanny|skill|lucky|trick/i],
];
const ASSET_ART = [
  ["asset-companion", /companion/i],
  ["asset-ritual", /ritual/i],
  ["asset-combat", /combat/i],
  ["asset-starship", /vehicle|ship/i],
  ["asset-module", /module/i],
];
const pick = (table, text, fallback) => table.find(([, pattern]) => pattern.test(text))?.[0] ?? fallback;
const card = (id, kind, name, artKey, group, text, more = {}) => ({
  id,
  kind,
  name,
  level: 0,
  school: kind,
  castingtime: "",
  range: "",
  duration: "",
  concentration: false,
  concentrating: false,
  text: plain(text),
  sparks: "motes",
  art: false,
  spent: false,
  slot: 0,
  pool: null,
  copies: null,
  known: true,
  recordId: "",
  weapon: "",
  weaponKind: "",
  artKey,
  group,
  ...more,
});
function otherCards(data) {
  const out = [];
  // Inventory: Cairn's spellbooks, scrolls and relics; any game's potions, scrolls, wands and kits.
  for (const [key, item] of rowsOf(data?.inventorylist)) {
    if (!item || typeof item !== "object" || !item.name) continue;
    const name = String(item.name);
    const words = String(item.text ?? item.note ?? item.description ?? "");
    const count = item.count === undefined ? 1 : num(item.count);
    if (["spellbook", "scroll", "relic"].includes(String(item.kind))) {
      out.push(card(`item:${key}`, "item", name, item.kind === "relic" ? "cairn-relic" : item.kind === "scroll" ? "scroll" : "cairn-spellbook", item.kind === "relic" ? "Relics" : "Spellbooks", words));
      continue;
    }
    const art = pick(ITEM_ART, name, "");
    if (!art || count <= 0 || /\bweapon\b/i.test(String(item.type ?? ""))) continue;
    out.push(card(`item:${key}`, "item", name, art, "Items", words || `${count > 1 ? `${count} of them. ` : ""}Use it from here or drag it onto a creature.`, { item: key, use: true, castingtime: "Use" }));
  }
  // A d20 character's class features (5E's list of names, or rows with their words).
  for (const [key, feature] of rowsOf(data?.features)) {
    const name = String(feature?.name ?? feature ?? "").trim();
    if (!name) continue;
    out.push(card(`feature:${key}`, "feature", name, pick(FEATURE_ART, name, "feature-martial"), "Features", String(feature?.text ?? feature?.description ?? "")));
  }
  // Castles & Crusades (SiegeCore): class & race abilities live in data.packages[*].abilities.
  const charLevel = Math.max(1, num(data?.level));
  for (const [pkgKey, pkg] of rowsOf(data?.packages)) {
    if (!pkg || typeof pkg !== "object" || !pkg.abilities) continue;
    const pkgLevel = Math.max(1, num(pkg.level) || charLevel);
    for (const [abKey, ability] of rowsOf(pkg.abilities)) {
      if (!ability || typeof ability !== "object" || !ability.name) continue;
      if (num(ability.level || 1) > pkgLevel) continue;
      const name = String(ability.name).trim();
      if (!name) continue;
      const stat = String(ability.stat ?? "").trim();
      const from = String(pkg.name ?? "").trim();
      const body = String(ability.text ?? ability.description ?? "").trim();
      const desc = body || (stat ? `${from} ability (${stat} check).` : `${from} ability.`);
      out.push(card(`feature:${pkgKey}-${abKey}`, "feature", name, pick(FEATURE_ART, `${name} ${from}`, "feature-martial"), "Features", desc, { castingtime: from }));
    }
  }
  // Ironsworn's and Starforged's assets, by their category.
  for (const [key, asset] of rowsOf(data?.assets)) {
    if (!asset?.name) continue;
    const category = String(asset.category ?? "");
    out.push(card(`asset:${key}`, "asset", String(asset.name), pick(ASSET_ART, category, "asset-path"), "Assets", String(asset.text ?? asset.description ?? category), { castingtime: category }));
  }
  // Fate's aspects (the high concept, the trouble, the rest) and stunts.
  const aspects = data?.aspects && typeof data.aspects === "object" && !Array.isArray(data.aspects) ? data.aspects : {};
  for (const [key, value] of Object.entries(aspects)) {
    const name = String(value && typeof value === "object" ? value.name ?? "" : value ?? "").trim();
    if (!name || !data?.stunts) continue;
    const role = key === "high" || key === "highconcept" ? "High concept" : key === "trouble" ? "Trouble" : "Aspect";
    out.push(card(`aspect:${key}`, "aspect", name, "fate-aspect", "Aspects", `${role}: invoke it for +2 or a reroll (a fate point), or be compelled by it for one.`, { castingtime: role }));
  }
  for (const [key, stunt] of rowsOf(data?.stunts)) {
    const name = String(stunt?.name ?? stunt ?? "").trim();
    if (name) out.push(card(`stunt:${key}`, "stunt", name, "fate-stunt", "Stunts", String(stunt?.text ?? "")));
  }
  // Forged in the Dark's special abilities.
  for (const [key, ability] of rowsOf(data?.abilities)) {
    const name = String(ability?.name ?? "").trim();
    if (name && data?.playbook !== undefined) out.push(card(`ability:${key}`, "ability", name, "forged-ability", "Special abilities", String(ability?.text ?? "")));
  }
  // Savage Worlds (SWADE) & Savage Rifts: Powers, Edges, Cyberware, and readied weapons.
  if (data?.bennies !== undefined || data?.parry !== undefined || String(data?.ruleset ?? "") === "packsavageworlds") {
    for (const [key, power] of rowsOf(data?.powers)) {
      const name = String(power?.name ?? "").trim();
      if (!name) continue;
      const pp = String(power?.powerpoints ?? "").trim();
      const range = String(power?.range ?? "").trim();
      const duration = String(power?.duration ?? "").trim();
      const rank = String(power?.rank ?? "").trim();
      const body = plain(power?.trappings || power?.shortdescription || power?.description || "");
      const meta = [rank, pp ? `${pp} PP` : "", range, duration].filter(Boolean).join(" · ");
      out.push(card(`swade-power:${key}`, "swade-power", name, "swade-power", "Powers", body || meta || "Arcane or Psionic Power.", {
        castingtime: pp ? `${pp} PP` : rank || "Power",
        range,
        duration,
      }));
    }
    for (const [key, edge] of rowsOf(data?.edges)) {
      const name = String(edge?.name ?? "").trim();
      if (!name) continue;
      const kind = String(edge?.type ?? "Edge").trim();
      const prereq = String(edge?.prerequisites ?? "").trim();
      const body = plain(edge?.shortdescription || edge?.benefit || "");
      out.push(card(`swade-edge:${key}`, "swade-edge", name, "swade-edge", "Edges", body || prereq || kind, {
        castingtime: kind,
        range: prereq,
      }));
    }
    for (const [key, cyber] of rowsOf(data?.cyberware)) {
      const name = String(cyber?.name ?? "").trim();
      if (!name) continue;
      const strain = String(cyber?.strain ?? "").trim();
      const body = plain(cyber?.notes || cyber?.text || "");
      out.push(card(`swade-cyberware:${key}`, "swade-cyberware", name, "swade-cyberware", "Cyberware", body || "Installed Savage Rifts Cyberware.", {
        castingtime: strain ? `Strain ${strain}` : "Cyberware",
      }));
    }
  }
  return out;
}

// The kind of weapon a card's picture shows, from its name (the pictures are
// src/assets/cards/<kind>.webp): a ranged weapon with no better match is a bow.
/** @type {[string, RegExp][]} */
const WEAPON_KINDS = [
  // Whole words: a blowgun is not a gun, an elbow not a bow, a moonstone dagger not a sling stone.
  // Science fiction first: a grenade, a heavy weapon (plasma, a launcher, a cannon), an energy weapon (a laser, a blaster).
  ["grenade", /grenade|\bbombs?\b|explosive|satchel charge/],
  ["heavy", /plasma|launcher|cannon|gauss|fusion|heavy (?:rifle|gun|weapon)|flamer|flamethrower/],
  ["energy", /laser|blaster|\bray ?guns?\b|beam|stunner|needler|\bion\b|disruptor|phaser/],
  ["firearm", /pistol|rifle|carbine|\b(?:hand|shot|machine|stun|rail|needle)?guns?\b|revolver|musket/],
  ["crossbow", /crossbow/],
  ["bow", /\b(?:long|short|great|war|hand)?bows?\b/],
  // A blowgun is a simple ranged weapon: a sling's picture, not a firearm's.
  ["sling", /\bslings?\b|\bdarts?\b|\bblowguns?\b|\bblowpipes?\b|\bsling ?stones?\b/],
  ["axe", /axe|hatchet/],
  ["hammer", /hammer|mace|maul|morning ?star|flail|club|cudgel/],
  ["spear", /spear|javelin|trident|pike|halberd|glaive|lance|polearm|partisan/],
  ["staff", /staff|quarterstaff|rod|cane/],
  ["fist", /unarmed|fist|punch|claw|bite|gauntlet|knuckle/],
  ["blade", /sword|dagger|knife|rapier|scimitar|sabre|saber|blade|sickle|cutlass|machete|katana|dirk/],
];
export function weaponKind(name, type = "") {
  const text = name.toLowerCase();
  for (const [kind, pattern] of WEAPON_KINDS) if (pattern.test(text)) return kind;
  return type === "ranged" ? "bow" : "blade";
}

// A long rest's change to the sheet: every slot (and Pact Magic, 2E memorized casts, 3.5E per-day) back, concentration dropped.
export function restChanges(data) {
  const changes = [];
  for (const [key, slot] of Object.entries(data?.slots ?? {})) {
    if (num(slot?.used) > 0) changes.push({ path: `slots.${key}.used`, value: 0 });
  }
  for (const [key, slot] of Object.entries(data?.pactslots ?? {})) {
    if (num(slot?.used) > 0) changes.push({ path: `pactslots.${key}.used`, value: 0 });
  }
  for (const [key, row] of Object.entries(data?.spellrows ?? {})) {
    if (row && typeof row === "object" && num(row.cast) > 0) changes.push({ path: `spellrows.${key}.cast`, value: 0 });
  }
  const cast = data?.spellcasting;
  if (Array.isArray(cast)) {
    cast.forEach((row, index) => {
      if (Array.isArray(row?.used) && row.used.some((v) => num(v) > 0)) {
        changes.push({ path: `spellcasting.${index}.used`, value: row.used.map(() => 0) });
      }
    });
  } else if (cast && typeof cast === "object" && Array.isArray(cast.used) && cast.used.some((v) => num(v) > 0)) {
    changes.push({ path: "spellcasting.used", value: cast.used.map(() => 0) });
  }
  if (data?.concentration) changes.push({ path: "concentration", value: "" });
  return changes;
}
