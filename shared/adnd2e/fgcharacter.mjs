// Fantasy Grounds (AD&D 2E XML) and Foundry VTT (ARS / OSRIC / 2E JSON) character
// importers for Maelstrom VTT's AD&D 2E sheet.
import { STATS, THIEF_SKILLS, derive } from "./rules.mjs";

const num = (value, fallback = 0) => (Number.isFinite(Number(value)) && value !== "" && value !== null ? Number(value) : fallback);
const rows = (node) => Object.values(node && typeof node === "object" ? node : {}).filter((row) => row && typeof row === "object");
const entries = (node) => Object.entries(node && typeof node === "object" ? node : {}).filter(([, row]) => row && typeof row === "object");
const id = (n) => `id-${String(n).padStart(5, "0")}`;
const text = (v) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
const stripHtml = (value) =>
  String(value ?? "")
    .replace(/<\/p>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

export function isFg2eCharacter(character) {
  return Boolean(
    character &&
      typeof character === "object" &&
      character.abilities?.strength &&
      (character.combat?.thaco !== undefined || character.saves?.paralyzation !== undefined || character.saves?.death !== undefined || character.proficiencies?.nonweapon !== undefined),
  );
}

export function isFoundry2eCharacter(actor) {
  if (!actor || typeof actor !== "object") return false;
  const sys = actor.system ?? actor.data;
  if (!sys || typeof sys !== "object") return false;
  return Boolean(sys.abilities?.str || sys.abilities?.strength) && Boolean(sys.attributes?.thaco !== undefined || sys.saves?.paralyzation || sys.saves?.death || Array.isArray(actor.items));
}

function matchThiefSkillKey(name) {
  const low = String(name ?? "").toLowerCase().replace(/[^a-z]/g, "");
  for (const [key, [label]] of Object.entries(THIEF_SKILLS)) {
    if (low === key || low === label.toLowerCase().replace(/[^a-z]/g, "")) return key;
  }
  if (/pickpocket/.test(low)) return "pickpockets";
  if (/openlock/.test(low)) return "openlocks";
  if (/find.*trap|removetrap/.test(low)) return "findtraps";
  if (/movesilent/.test(low)) return "movesilently";
  if (/hide.*shadow/.test(low)) return "hideinshadows";
  if (/detectnoise|hearnoise/.test(low)) return "detectnoise";
  if (/climbwall/.test(low)) return "climbwalls";
  if (/readlang/.test(low)) return "readlanguages";
  return null;
}

function fgWeaponDamage(w) {
  const list = rows(w.damagelist);
  if (!list.length) return { damage: "", damagelarge: "" };
  const fmt = (row) => {
    let d = String(row.dice ?? "").trim();
    if (!d && row.damageasstring) {
      const m = /(\d*d\d+(?:\s*[+-]\s*\d+)?)/i.exec(String(row.damageasstring));
      if (m) d = m[1].replace(/\s+/g, "");
    }
    if (d && /^d\d+/i.test(d)) d = `1${d}`;
    const b = Math.round(num(row.bonus, 0));
    return d ? (b ? `${d}${b > 0 ? `+${b}` : b}` : d) : "";
  };
  const sm = list.find((r) => !/large/i.test(String(r.type ?? ""))) ?? list[0];
  const lg = list.find((r) => /large/i.test(String(r.type ?? ""))) ?? sm;
  return { damage: fmt(sm), damagelarge: fmt(lg) };
}

export function fromFg2eCharacter(ch) {
  const classes = rows(ch.classes)
    .filter((r) => text(r.name))
    .map((r) => ({
      name: text(r.name),
      level: Math.max(1, Math.round(num(r.level, 1))),
      ...(r.classactive === 0 ? { active: false } : {}),
    }));

  const abilities = Object.fromEntries(
    STATS.map((stat) => {
      const node = ch.abilities?.[stat] ?? {};
      const base = num(node.base ?? node.score ?? node.total, 10);
      const percent = stat === "strength" ? num(node.percent ?? node.percenttotal, 0) : 0;
      return [stat, { base, score: base, ...(percent ? { percent } : {}) }];
    }),
  );

  // Weapon proficiencies (detect "(specialized)" and per-weapon hitadj / dmgadj)
  const weaponProfs = [];
  const weaponRows = {};
  let specialized = "";
  rows(ch.proficiencylist).forEach((row, idx) => {
    const rawName = text(row.name);
    if (!rawName) return;
    const isSpec = /\(speciali[sz]ed\)/i.test(rawName);
    const cleanName = rawName.replace(/\s*\(speciali[sz]ed\)\s*/gi, "").trim();
    if (!cleanName) return;
    weaponProfs.push(cleanName);
    const firstSpec = isSpec && !specialized;
    if (firstSpec) specialized = cleanName;
    // Subtract automatic specialization bonus (+1 hit, +2 dmg) so derive() does not double-count it.
    const hit = Math.round(num(row.hitadj, 0)) - (firstSpec ? 1 : 0);
    const dmg = Math.round(num(row.dmgadj, 0)) - (firstSpec ? 2 : 0);
    weaponRows[String(idx)] = { name: cleanName, ...(hit ? { hit } : {}), ...(dmg ? { dmg } : {}), ...(isSpec ? { specialized: true } : {}) };
  });

  // Nonweapon proficiencies & Thief/Bard percentage skills (FG stores both in skilllist)
  const nonweapon = [];
  const checks = {};
  const thiefTargets = {};
  let nwpIdx = 0;
  for (const row of rows(ch.skilllist)) {
    const rawName = text(row.name);
    if (!rawName) continue;
    const statStr = text(row.stat).toLowerCase();
    if (statStr === "percent" || matchThiefSkillKey(rawName)) {
      const tk = matchThiefSkillKey(rawName);
      if (tk) {
        const total = num(row.total, num(row.base_check, 0) + num(row.adj_class, 0) + num(row.adj_racial, 0) + num(row.adj_stat, 0));
        thiefTargets[tk] = { total, points: Math.max(0, Math.round(num(row.adj_class, 0))) };
      }
      continue;
    }
    const cleanName = rawName.replace(/\s*\[\d+\]\s*$/, "").trim();
    if (!cleanName) continue;
    nonweapon.push(cleanName);
    const stat = STATS.includes(statStr) ? statStr : "";
    const mod = Math.round(num(row.adj_mod, 0));
    checks[String(nwpIdx++)] = { name: cleanName, ...(stat ? { stat, mod } : {}) };
  }

  // Merge weaponlist speedfactor & S/M / L damage onto inventorylist
  const weapons = rows(ch.weaponlist);
  const weaponFor = (key, name) =>
    weapons.find((w) => String(w.shortcut?.recordname ?? "").endsWith(`inventorylist.${key}`)) ??
    weapons.find((w) => text(w.name).toLowerCase() === text(name).toLowerCase());

  const inventorylist = {};
  const usedWeapons = new Set();
  for (const [key, row] of entries(ch.inventorylist)) {
    const clean = Object.fromEntries(Object.entries(row).filter(([f]) => !["locked", "shortcut"].includes(f)));
    const w = weaponFor(key, row.name);
    if (w) {
      usedWeapons.add(w);
      if (!clean.type) clean.type = "Weapon";
      const { damage, damagelarge } = fgWeaponDamage(w);
      if (damage) clean.damage = damagelarge && damagelarge !== damage ? `${damage} / ${damagelarge}` : damage;
      if (w.speedfactor !== undefined) clean.speed = num(w.speedfactor, num(clean.speed, 5));
      if (text(w.attackstat).toLowerCase() === "dexterity" && !clean.subtype) clean.subtype = "Missile";
    }
    inventorylist[key] = clean;
  }
  let extraIdx = Object.keys(inventorylist).length + 1;
  for (const w of weapons) {
    if (usedWeapons.has(w) || !text(w.name)) continue;
    if (/inventorylist\./i.test(String(w.shortcut?.recordname ?? ""))) continue;
    const { damage, damagelarge } = fgWeaponDamage(w);
    inventorylist[id(extraIdx++)] = {
      name: text(w.name),
      type: "Weapon",
      subtype: text(w.attackstat).toLowerCase() === "dexterity" ? "Missile" : "Melee",
      damage: damagelarge && damagelarge !== damage ? `${damage} / ${damagelarge}` : damage || "1d6",
      speed: num(w.speedfactor, 5),
      carried: 2,
      count: 1,
    };
  }

  // Spells from powers (skip non-spell combat abilities like Backstab)
  const spells = [];
  const spellrows = {};
  let spIdx = 0;
  for (const row of rows(ch.powers)) {
    const name = text(row.name);
    if (!name) continue;
    const group = text(row.group).toLowerCase();
    const looksLikeSpell =
      Boolean(row.castingtime || row.components || row.school || row.sphere) ||
      /spell|priest|wizard|arcane|divine|level\s*\d/i.test(group);
    if (!looksLikeSpell) continue;
    if (spells.includes(name)) continue;
    spells.push(name);
    const memorized = Math.max(0, Math.round(num(row.prepared, 0)));
    const cast = Math.max(0, Math.round(num(row.cast, 0)));
    spellrows[String(spIdx++)] = { name, ...(memorized ? { memorized } : {}), ...(cast ? { cast } : {}) };
  }

  // Total XP: sum class XP or take top-level exp
  const classXp = rows(ch.classes).reduce((sum, r) => sum + Math.max(0, num(r.exp, 0)), 0);
  const exp = Math.max(num(ch.exp, 0), classXp);

  const languages = [...new Set(rows(ch.languagelist).map((r) => text(r.name)).filter(Boolean))].join(", ");
  const coins = Object.fromEntries(
    rows(ch.coins)
      .filter((r) => text(r.name))
      .map((r, i) => [id(i + 1), { name: text(r.name).toLowerCase(), amount: num(r.amount, 0) }]),
  );

  // Derive once to compute base thief skills so we can set exact points matching FG totals
  const draft = {
    ruleset: "adnd2e",
    name: text(ch.name) || "Imported character",
    race: text(ch.race) || "Human",
    alignment: text(ch.alignment),
    deity: text(ch.deity),
    gender: text(ch.gender),
    age: text(ch.age),
    height: text(ch.height),
    weight: text(ch.weight),
    senses: text(ch.senses),
    appearance: text(ch.appearance),
    speed: num(ch.speed?.base ?? ch.speed?.total, 12),
    exp,
    abilities,
    classes,
    hp: {
      total: Math.max(1, num(ch.hp?.total, 1)),
      wounds: Math.max(0, num(ch.hp?.wounds, 0)),
      temp: Math.max(0, num(ch.hp?.temporary, 0)),
    },
    profs: {
      weapon: [...new Set(weaponProfs)],
      nonweapon: [...new Set(nonweapon)],
      ...(specialized ? { specialized } : {}),
      weaponrows: weaponRows,
      checks,
    },
    inventorylist,
    coins,
    spells,
    spellrows,
    ...(languages ? { languages } : {}),
    notes: stripHtml(ch.notes ?? ""),
  };

  let derived = derive(draft);
  if (derived.thiefskills && Object.keys(thiefTargets).length) {
    const adjusted = { ...derived.thiefskills };
    for (const [tk, info] of Object.entries(thiefTargets)) {
      if (!adjusted[tk]) continue;
      const baseSum = num(adjusted[tk].base, 0) + num(adjusted[tk].race, 0) + num(adjusted[tk].dex, 0);
      const pts = Math.max(0, info.points || info.total - baseSum);
      adjusted[tk] = { ...adjusted[tk], points: pts };
    }
    derived = derive({ ...draft, thiefskills: adjusted });
  }
  return derived;
}

export function fromFoundry2eCharacter(actor) {
  const sys = actor.system ?? actor.data ?? {};
  const items = Array.isArray(actor.items) ? actor.items : [];
  const itemSys = (it) => it.system ?? it.data ?? {};

  const abilities = Object.fromEntries(
    STATS.map((stat) => {
      const sh = stat.slice(0, 3);
      const node = sys.abilities?.[sh] ?? sys.abilities?.[stat] ?? {};
      const base = num(node.value ?? node.score, 10);
      const percent = stat === "strength" ? num(node.percent, 0) : 0;
      return [stat, { base, score: base, ...(percent ? { percent } : {}) }];
    }),
  );

  const classes = items
    .filter((it) => it.type === "class")
    .map((it) => ({
      name: text(it.name),
      level: Math.max(1, Math.round(num(itemSys(it).levels ?? itemSys(it).level ?? itemSys(it).advancement?.length, 1))),
    }));

  const weaponProfs = [];
  const nonweapon = [];
  const spells = [];
  const inventorylist = {};
  let idx = 1;
  const GEAR = new Set(["weapon", "armor", "item", "equipment", "gear", "container", "potion"]);
  for (const it of items) {
    const d = itemSys(it);
    if (it.type === "proficiency") {
      if (text(it.name)) weaponProfs.push(text(it.name));
    } else if (it.type === "skill") {
      if (text(it.name)) nonweapon.push(text(it.name));
    } else if (it.type === "spell") {
      if (text(it.name)) spells.push(text(it.name));
    } else if (GEAR.has(it.type)) {
      const isWep = it.type === "weapon";
      const isArm = it.type === "armor";
      const equipped = d.location?.state === "equipped" || d.equipped === true;
      inventorylist[id(idx++)] = {
        name: text(it.name),
        type: isWep ? "Weapon" : isArm ? "Armor" : "Gear",
        count: Math.max(1, num(d.quantity, 1)),
        weight: num(d.weight, 0),
        carried: equipped ? 2 : 1,
        ...(isWep && d.damage?.normal ? { damage: d.damage.large ? `${d.damage.normal} / ${d.damage.large}` : String(d.damage.normal) } : {}),
        ...(isWep && d.attack?.speed !== undefined ? { speed: num(d.attack.speed, 5) } : {}),
        ...(isArm && d.protection?.ac !== undefined ? { ac: num(d.protection.ac, 10) } : {}),
        description: stripHtml(d.description?.value ?? d.description ?? ""),
      };
    }
  }

  const curr = sys.currency ?? {};
  const coins = Object.fromEntries(
    ["pp", "gp", "ep", "sp", "cp"]
      .filter((c) => num(curr[c], 0) > 0)
      .map((c, i) => [id(i + 1), { name: c, amount: num(curr[c], 0) }]),
  );

  const details = sys.details ?? {};
  const raceItem = items.find((it) => it.type === "race");

  return derive({
    ruleset: "adnd2e",
    name: text(actor.name) || "Imported character",
    race: text(raceItem?.name || details.race || "Human"),
    alignment: text(details.alignment),
    deity: text(details.deity),
    gender: text(details.sex || details.gender),
    age: text(details.age),
    height: text(details.height),
    weight: text(details.weight),
    exp: num(details.xp?.value ?? details.xp, 0),
    abilities,
    classes,
    hp: {
      total: Math.max(1, num(sys.attributes?.hp?.max, num(sys.attributes?.hp?.value, 1))),
      wounds: Math.max(0, num(sys.attributes?.hp?.max, 0) - num(sys.attributes?.hp?.value, num(sys.attributes?.hp?.max, 0))),
      temp: 0,
    },
    profs: { weapon: [...new Set(weaponProfs)], nonweapon: [...new Set(nonweapon)] },
    inventorylist,
    coins,
    spells: [...new Set(spells)],
    notes: stripHtml(details.biography?.value ?? details.biography ?? ""),
  });
}
