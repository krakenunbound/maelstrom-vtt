// Fantasy Grounds (MGT2 XML) and Foundry VTT (mgt2e / twodsix JSON) character
// importers for Maelstrom VTT's Traveller (Mongoose 2nd Edition) sheet.
import { STATS, derive, skillKey } from "./rules.mjs";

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

export function isFgMgt2Character(character) {
  return Boolean(
    character &&
      typeof character === "object" &&
      character.attributes &&
      (character.attributes.endurance !== undefined || character.attributes.education !== undefined || character.attributes.social !== undefined || character.homeworld !== undefined || character.careerhistorylist !== undefined),
  );
}

export function isFoundryMgt2Character(actor) {
  if (!actor || typeof actor !== "object") return false;
  const sys = actor.system ?? actor.data;
  if (!sys || typeof sys !== "object") return false;
  const chars = sys.characteristics ?? sys.attributes;
  return Boolean(chars && (chars.END || chars.end || chars.endurance || chars.EDU || chars.edu || chars.education || chars.SOC || chars.soc || chars.socialStanding));
}

function inferWeaponSkill(item) {
  const sub = `${text(item.subtype)} ${text(item.name)}`.toLowerCase();
  if (/energy|laser|plasma|stunner/.test(sub)) return "Gun Combat (Energy)";
  if (/slug|pistol|rifle|shotgun|smg|carbine|revolver|autopistol/.test(sub)) return "Gun Combat (Slug)";
  if (/archaic|bow|crossbow/.test(sub)) return "Gun Combat (Archaic)";
  if (/heavy|rocket|grenade|launcher|autocannon/.test(sub)) return "Heavy Weapons (Portable)";
  if (/blade|sword|dagger|knife|cutlass/.test(sub)) return "Melee (Blade)";
  if (/club|baton|staff|bludgeon|mace/.test(sub)) return "Melee (Bludgeon)";
  return "Gun Combat (Slug)";
}

export function fromFgMgt2Character(ch) {
  const attr = ch.attributes ?? {};
  const characteristics = {
    str: { score: num(attr.strength, 7) },
    dex: { score: num(attr.dexterity, 7) },
    end: { score: num(attr.endurance, 7) },
    int: { score: num(attr.intelligence, 7) },
    edu: { score: num(attr.education, 7) },
    soc: { score: num(attr.social, 7) },
  };

  // Skills: FG MGT2 stores rows like "Gun Combat (slug)" with numeric level
  const skills = {};
  for (const row of rows(ch.skilllist)) {
    const rawName = text(row.name);
    if (!rawName) continue;
    const parsed = skillKey(rawName);
    if (!parsed.key) continue;
    const level = Math.max(0, Math.min(6, Math.round(num(row.level, 0))));
    const prev = skills[parsed.key];
    if (!prev || level > prev.level) skills[parsed.key] = { name: rawName, level };
  }

  // Careers
  const careers = rows(ch.careerhistorylist)
    .map((row) => {
      const termsMatch = /(\d+)\s*term/i.exec(text(row.events));
      const terms = termsMatch ? Math.max(1, Number(termsMatch[1])) : Math.max(1, Math.round(num(row.terms, 1)));
      const name = text(row.branch || row.career);
      const assignment = text(row.career && row.branch && row.career !== row.branch ? row.career : "");
      return {
        name,
        terms,
        rank: Math.max(0, Math.round(num(row.rank, 0))),
        ...(assignment ? { assignment } : {}),
        ...(text(row.title) ? { title: text(row.title) } : {}),
      };
    })
    .filter((c) => c.name);

  // Inventory (weapons, armour, gear)
  const inventorylist = {};
  for (const [key, row] of entries(ch.inventorylist)) {
    const typeStr = text(row.type);
    const isWep = /weapon/i.test(typeStr) || Boolean(row.damage);
    const isArm = /armou?r/i.test(typeStr) || num(row.protection, -1) > 0;
    const prot = num(row.protection, -1);
    inventorylist[key] = {
      name: text(row.name),
      type: isWep ? "Weapon" : isArm ? "Armour" : typeStr || "Gear",
      subtype: text(row.subtype),
      count: Math.max(1, num(row.count, 1)),
      weight: num(row.mass ?? row.weight, 0),
      cost: text(row.cost),
      carried: num(row.carried, 1),
      ...(isWep
        ? {
            damage: text(row.damage).replace(/d6/gi, "D").replace(/\s+/g, " ") || "2D",
            skill: text(row.skill) || inferWeaponSkill(row),
            range: text(row.range) || (/melee/i.test(text(row.subtype)) ? "Melee" : "Medium"),
            ...(num(row.magazine, 0) ? { magazine: num(row.magazine, 0), ammo: num(row.ammo, num(row.magazine, 0)) } : {}),
            ...(text(row.auto) ? { traits: `Auto ${text(row.auto)}` } : {}),
          }
        : {}),
      ...(isArm && prot > 0 ? { protection: prot } : {}),
      description: stripHtml(row.notes ?? row.description ?? ""),
    };
  }

  // If character had armour_rating set without an equipped armour item in inventorylist, preserve it
  const hasEquippedArmour = Object.values(inventorylist).some((it) => it.type === "Armour" && num(it.carried, 1) >= 2 && num(it.protection, 0) > 0);
  if (!hasEquippedArmour && num(ch.armour_rating, 0) > 0) {
    inventorylist[id(Object.keys(inventorylist).length + 1)] = {
      name: text(ch.armour) || "Armour",
      type: "Armour",
      protection: num(ch.armour_rating, 0),
      carried: 2,
      count: 1,
    };
  }

  const cash = Math.max(0, Math.round(num(String(ch.cashonhand ?? "0").replace(/[^0-9.-]/g, ""), 0)));
  const coins = cash > 0 ? { "id-00001": { name: "Cr", amount: cash } } : {};

  // Compute physical wounds if woundtrack reduced any of STR/DEX/END
  const wt = ch.woundtrack ?? {};
  const wounds =
    Math.max(0, characteristics.str.score - num(wt.str, characteristics.str.score)) +
    Math.max(0, characteristics.dex.score - num(wt.dex, characteristics.dex.score)) +
    Math.max(0, characteristics.end.score - num(wt.end, characteristics.end.score));

  const notesParts = [stripHtml(ch.background ?? ""), stripHtml(ch.notes ?? "")].filter(Boolean);

  return derive({
    ruleset: "mgt2",
    name: text(ch.name) || "Imported Traveller",
    species: text(ch.race) || "Human",
    race: text(ch.race) || "Human",
    homeworld: text(ch.homeworld),
    gender: text(ch.gender),
    age: num(ch.age, 18),
    characteristics,
    skills,
    careers,
    packages: Object.fromEntries(careers.map((c, i) => [id(i + 1), { name: c.name, packagetype: "Class", level: Math.max(1, c.terms || 1) }])),
    hp: { wounds },
    inventorylist,
    coins,
    credits: cash,
    notes: notesParts.join("\n\n"),
  });
}

export function fromFoundryMgt2Character(actor) {
  const sys = actor.system ?? actor.data ?? {};
  const items = Array.isArray(actor.items) ? actor.items : [];
  const itemSys = (it) => it.system ?? it.data ?? {};
  const rawChars = sys.characteristics ?? {};
  const LONG_STAT = { str: "strength", dex: "dexterity", end: "endurance", int: "intelligence", edu: "education", soc: "socialStanding" };
  const getStat = (key) => {
    const node = rawChars[key] ?? rawChars[key.toUpperCase()] ?? rawChars[key.slice(0, 1).toUpperCase() + key.slice(1)] ?? rawChars[LONG_STAT[key]] ?? {};
    return num(node.value ?? node.current ?? node.score, 7);
  };
  const characteristics = Object.fromEntries(STATS.map((s) => [s, { score: getStat(s) }]));

  const skills = {};
  // Foundry mgt2e stores skills as an object map under system.skills (with nested specialities).
  if (sys.skills && typeof sys.skills === "object" && !Array.isArray(sys.skills)) {
    for (const [k, row] of Object.entries(sys.skills)) {
      if (!row || typeof row !== "object") continue;
      const baseName = text(row.label ?? row.name) || k.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());
      const baseVal = num(row.value ?? row.level, -3);
      if (row.trained === true || baseVal >= 0) {
        const parsed = skillKey(baseName);
        if (parsed.key) skills[parsed.key] = { name: baseName, level: Math.max(0, Math.min(6, Math.round(Math.max(0, baseVal)))) };
      }
      if (row.specialities && typeof row.specialities === "object") {
        for (const [sk, srow] of Object.entries(row.specialities)) {
          if (!srow || typeof srow !== "object") continue;
          const sv = num(srow.value ?? srow.level, -3);
          if (srow.trained === true || sv >= 0) {
            const specName = text(srow.label ?? srow.name) || sk.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());
            const full = `${baseName} (${specName})`;
            const parsed = skillKey(full);
            if (parsed.key) skills[parsed.key] = { name: full, level: Math.max(0, Math.min(6, Math.round(Math.max(0, sv)))) };
          }
        }
      }
    }
  }
  const inventorylist = {};
  let idx = 1;
  const GEAR = new Set(["weapon", "armor", "armour", "equipment", "gear", "consumable", "computer", "augment", "tool", "junk"]);
  for (const it of items) {
    const d = itemSys(it);
    if (it.type === "skill") {
      const parsed = skillKey(it.name);
      const level = Math.max(0, Math.min(6, Math.round(num(d.value ?? d.level, 0))));
      if (parsed.key) skills[parsed.key] = { name: text(it.name), level };
    } else if (GEAR.has(it.type)) {
      const isWep = it.type === "weapon";
      const isArm = it.type === "armor" || it.type === "armour";
      const equipped = d.equipped === "equipped" || d.equipped === true || d.status === "equipped";
      inventorylist[id(idx++)] = {
        name: text(it.name),
        type: isWep ? "Weapon" : isArm ? "Armour" : "Gear",
        count: Math.max(1, num(d.quantity, 1)),
        weight: num(d.weight ?? d.mass, 0),
        carried: equipped ? 2 : 1,
        ...(isWep ? { damage: text(d.weapon?.damage ?? d.damage).replace(/d6/gi, "D") || "2D", skill: text(d.weapon?.skill ?? d.skill) || inferWeaponSkill({ name: it.name, subtype: d.weaponType }), range: text(d.weapon?.range ?? d.range) || "Medium" } : {}),
        ...(isArm ? { protection: num(d.armour?.protection ?? d.armor ?? d.protection, 0) } : {}),
        description: stripHtml(d.description?.value ?? d.description ?? ""),
      };
    }
  }

  const careers = [];
  if (Array.isArray(sys.careers)) {
    for (const c of sys.careers) {
      if (!c || typeof c !== "object") continue;
      const name = text(c.name ?? c.career);
      if (!name) continue;
      careers.push({
        name,
        assignment: text(c.assignment ?? c.branch),
        terms: Math.max(1, num(c.terms ?? c.term, 1)),
        rank: Math.max(0, num(c.rank, 0)),
        title: text(c.title ?? c.rankTitle),
      });
    }
  }
  for (const it of items) {
    if (it.type !== "career" && it.type !== "term") continue;
    const d = itemSys(it);
    const name = text(it.name ?? d.career);
    if (!name) continue;
    careers.push({
      name,
      assignment: text(d.assignment ?? d.branch),
      terms: Math.max(1, num(d.terms ?? d.term, 1)),
      rank: Math.max(0, num(d.rank, 0)),
      title: text(d.title ?? d.rankTitle),
    });
  }

  const cash = Math.max(0, Math.round(num(sys.finance?.cash ?? sys.finances?.cash ?? sys.credits ?? sys.cash, 0)));
  const coins = cash > 0 ? { "id-00001": { name: "Cr", amount: cash } } : {};

  return derive({
    ruleset: "mgt2",
    name: text(actor.name) || "Imported Traveller",
    species: text(sys.species || sys.race || "Human"),
    race: text(sys.species || sys.race || "Human"),
    homeworld: text(sys.homeWorld || sys.homeworld),
    gender: text(sys.gender),
    age: num(sys.age?.value ?? sys.age, 18),
    characteristics,
    skills,
    careers,
    packages: Object.fromEntries(careers.map((c, i) => [id(i + 1), { name: c.name, packagetype: "Class", level: Math.max(1, c.terms || 1) }])),
    inventorylist,
    coins,
    credits: cash,
    notes: stripHtml(sys.notes ?? sys.bio ?? ""),
  });
}
