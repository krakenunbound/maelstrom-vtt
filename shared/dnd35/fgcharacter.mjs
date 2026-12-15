// Fantasy Grounds (3.5E / PFRPG XML) and Foundry VTT (D35E / pf1 JSON) character
// importers for Maelstrom VTT's D&D 3.5E & Pathfinder 1E sheets.
import { SKILLS, STATS, derive, skillKey } from "./rules.mjs";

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

// Core 3.5E & PF1E class progressions used when a campaign's rulebooks aren't active.
const CLASS_DEFAULTS = {
  barbarian: { hitdie: 12, bab: "good", fort: "good", ref: "poor", will: "poor", classskills: ["climb", "craft", "handleanimal", "intimidate", "jump", "listen", "ride", "survival", "swim"] },
  bard: { hitdie: 6, bab: "average", fort: "poor", ref: "good", will: "good", classskills: ["appraise", "balance", "bluff", "climb", "concentration", "craft", "decipherscript", "diplomacy", "disguise", "escapeartist", "gatherinformation", "hide", "jump", "knowledgearcana", "listen", "movesilently", "perform", "profession", "sensemotive", "sleightofhand", "speaklanguage", "spellcraft", "swim", "tumble", "usemagicdevice"] },
  cleric: { hitdie: 8, bab: "average", fort: "good", ref: "poor", will: "good", classskills: ["concentration", "craft", "diplomacy", "heal", "knowledgearcana", "knowledgehistory", "knowledgereligion", "knowledgeplanes", "profession", "spellcraft"] },
  druid: { hitdie: 8, bab: "average", fort: "good", ref: "poor", will: "good", classskills: ["concentration", "craft", "diplomacy", "handleanimal", "heal", "knowledgenature", "listen", "profession", "ride", "spellcraft", "spot", "survival", "swim"] },
  fighter: { hitdie: 10, bab: "good", fort: "good", ref: "poor", will: "poor", classskills: ["climb", "craft", "handleanimal", "intimidate", "jump", "ride", "swim"] },
  monk: { hitdie: 8, bab: "average", fort: "good", ref: "good", will: "good", classskills: ["balance", "climb", "concentration", "craft", "diplomacy", "escapeartist", "hide", "jump", "knowledgearcana", "knowledgereligion", "listen", "movesilently", "perform", "profession", "sensemotive", "spot", "swim", "tumble"] },
  paladin: { hitdie: 10, bab: "good", fort: "good", ref: "poor", will: "poor", classskills: ["concentration", "craft", "diplomacy", "handleanimal", "heal", "knowledgenobility", "knowledgereligion", "profession", "ride", "sensemotive"] },
  ranger: { hitdie: 8, bab: "good", fort: "good", ref: "good", will: "poor", classskills: ["climb", "concentration", "craft", "handleanimal", "heal", "hide", "jump", "knowledgedungeoneering", "knowledgegeography", "knowledgenature", "listen", "movesilently", "profession", "ride", "search", "spot", "survival", "swim", "userope"] },
  rogue: { hitdie: 6, bab: "average", fort: "poor", ref: "good", will: "poor", classskills: ["appraise", "balance", "bluff", "climb", "craft", "decipherscript", "diplomacy", "disabledevice", "disguise", "escapeartist", "forgery", "gatherinformation", "hide", "intimidate", "jump", "knowledgelocal", "listen", "movesilently", "openlock", "perform", "profession", "search", "sensemotive", "sleightofhand", "spot", "swim", "tumble", "usemagicdevice", "userope"] },
  sorcerer: { hitdie: 4, bab: "poor", fort: "poor", ref: "poor", will: "good", classskills: ["bluff", "concentration", "craft", "knowledgearcana", "profession", "spellcraft"] },
  wizard: { hitdie: 4, bab: "poor", fort: "poor", ref: "poor", will: "good", classskills: ["concentration", "craft", "decipherscript", "knowledgearcana", "knowledgedungeoneering", "knowledgegeography", "knowledgehistory", "knowledgelocal", "knowledgenature", "knowledgenobility", "knowledgereligion", "knowledgeplanes", "profession", "spellcraft"] },
};

function classSpecFor(name, level, extra = {}) {
  const key = String(name ?? "").toLowerCase().replace(/[^a-z]/g, "");
  const def = CLASS_DEFAULTS[key] ?? { hitdie: 8, bab: "average", fort: "poor", ref: "poor", will: "poor", classskills: [] };
  return {
    name: String(name ?? "").trim() || "Adventurer",
    level: Math.max(1, Math.round(num(level, 1))),
    hitdie: num(extra.hitdie, def.hitdie),
    bab: extra.bab || def.bab,
    fort: extra.fort || def.fort,
    ref: extra.ref || def.ref,
    will: extra.will || def.will,
    classskills: Array.isArray(extra.classskills) && extra.classskills.length ? extra.classskills : def.classskills,
  };
}

export function isFg35Character(character) {
  return Boolean(
    character &&
      typeof character === "object" &&
      character.abilities?.strength &&
      (character.saves?.fortitude || character.attackbonus || character.skilllist) &&
      !character.attributes &&
      !character.combat?.thaco,
  );
}

export function isFoundry35Character(actor) {
  if (!actor || typeof actor !== "object") return false;
  const sys = actor.system ?? actor.data;
  if (!sys || typeof sys !== "object") return false;
  // PF1 / D35E Foundry actors have abilities.str & attributes.saves (fort/ref/will) or classes with bab/savingThrows
  const hasSaves = Boolean(sys.attributes?.savingThrows?.fort || sys.attributes?.saves?.fort || sys.saves?.fort);
  const hasAbilities = Boolean(sys.abilities?.str || sys.abilities?.strength);
  const hasItems = Array.isArray(actor.items);
  return hasAbilities && (hasSaves || hasItems);
}

function weaponDamageText(weapon) {
  const dmgRows = rows(weapon.damagelist);
  if (!dmgRows.length) return "";
  const first = dmgRows[0];
  let dice = String(first.dice ?? "").trim();
  if (dice && !/^\d+d/i.test(dice) && /^d\d+/i.test(dice)) dice = `1${dice}`;
  const bonus = Math.round(num(first.bonus, 0));
  if (!dice) return "";
  return bonus ? `${dice}${bonus > 0 ? `+${bonus}` : bonus}` : dice;
}

function weaponCritText(weapon) {
  const range = Math.round(num(weapon.critatkrange, 20));
  const mult = Math.round(num(rows(weapon.damagelist)[0]?.critmult, 2));
  const rPart = range < 20 ? `${range}-20` : "20";
  return mult !== 2 || range < 20 ? `${rPart}/x${mult}` : "x2";
}

export function fromFg35Character(ch, { rulesetId = "dnd35" } = {}) {
  const classes = rows(ch.classes).map((row) => classSpecFor(row.name, row.level));
  const abilities = Object.fromEntries(STATS.map((stat) => [stat, { score: num(ch.abilities?.[stat]?.score, 10) }]));

  // Skills: FG 3.5E stores { label, sublabel, ranks, misc, state (1 = class skill), statname }
  const skills = {};
  const classSkillSet = new Set();
  for (const row of rows(ch.skilllist)) {
    const fullLabel = row.sublabel ? `${row.label} (${row.sublabel})` : String(row.label ?? row.name ?? "");
    const key = skillKey(fullLabel);
    if (!key || !SKILLS[key]) continue;
    const ranks = Math.max(0, num(row.ranks, 0));
    const misc = num(row.misc, 0);
    if (num(row.state, 0) > 0) classSkillSet.add(key);
    if (ranks > 0 || misc !== 0) {
      const prev = skills[key];
      skills[key] = {
        ranks: Math.max(prev?.ranks ?? 0, ranks),
        misc: (prev?.misc ?? 0) + misc,
      };
    }
  }
  if (classes.length && classSkillSet.size) {
    classes[0].classskills = [...new Set([...classes[0].classskills, ...classSkillSet])];
  }

  // Merge weaponlist info onto matching inventorylist items (by shortcut recordname or name)
  const weapons = rows(ch.weaponlist);
  const weaponFor = (key, itemName) =>
    weapons.find((w) => String(w.shortcut?.recordname ?? "").endsWith(`inventorylist.${key}`)) ??
    weapons.find((w) => String(w.name ?? "").trim().toLowerCase() === String(itemName ?? "").trim().toLowerCase());

  const inventorylist = {};
  const matchedWeapons = new Set();
  for (const [key, row] of entries(ch.inventorylist)) {
    const clean = Object.fromEntries(Object.entries(row).filter(([f]) => !["locked", "shortcut"].includes(f)));
    const w = weaponFor(key, row.name);
    if (w) {
      matchedWeapons.add(w);
      if (!clean.type) clean.type = "Weapon";
      if (!clean.damage) clean.damage = weaponDamageText(w);
      if (!clean.critical) clean.critical = weaponCritText(w);
      if (!clean.damagetype) clean.damagetype = String(rows(w.damagelist)[0]?.type ?? "");
      if (num(w.type, 0) === 1 && !clean.subtype) clean.subtype = "Ranged";
      if (num(w.bonus, 0) && !clean.bonus) clean.bonus = num(w.bonus, 0);
    }
    inventorylist[key] = clean;
  }
  // Include any weaponlist entries that weren't linked to an inventorylist item (skip secondary modes of an existing item)
  let extraIdx = Object.keys(inventorylist).length + 1;
  for (const w of weapons) {
    if (matchedWeapons.has(w) || !text(w.name)) continue;
    if (/inventorylist\./i.test(String(w.shortcut?.recordname ?? ""))) continue;
    inventorylist[id(extraIdx++)] = {
      name: text(w.name),
      type: "Weapon",
      subtype: num(w.type, 0) === 1 ? "Ranged" : "Melee",
      damage: weaponDamageText(w) || "1d6",
      critical: weaponCritText(w),
      damagetype: String(rows(w.damagelist)[0]?.type ?? ""),
      bonus: num(w.bonus, 0),
      carried: 2,
      count: 1,
    };
  }

  // Spells from spellset.*.levels.*.spells.*
  const spellsSet = new Set();
  for (const set of rows(ch.spellset)) {
    for (const lvl of rows(set.levels)) {
      for (const sp of rows(lvl.spells)) {
        const spName = text(sp.name);
        if (spName) spellsSet.add(spName);
      }
    }
  }

  const feats = [...new Set(rows(ch.featlist).map((r) => text(r.name)).filter(Boolean))];
  const features = [
    ...rows(ch.specialabilitylist).map((r) => ({ name: text(r.name), level: num(r.level, 1), class: text(r.source) })),
    ...rows(ch.traitlist).map((r) => ({ name: text(r.name), level: 1, class: text(r.source || ch.race) })),
  ].filter((f) => f.name);
  const proficiencies = [...new Set(rows(ch.proficiencylist).map((r) => text(r.name)).filter(Boolean))];
  const languages = [...new Set(rows(ch.languagelist).map((r) => text(r.name)).filter(Boolean))];

  const coins = Object.fromEntries(
    rows(ch.coins)
      .filter((r) => text(r.name))
      .map((r, i) => [id(i + 1), { name: text(r.name).toLowerCase(), amount: num(r.amount, 0) }]),
  );

  const acSrc = ch.ac?.sources ?? {};
  const ac = {
    natural: num(acSrc.naturalarmor, 0),
    deflection: num(acSrc.deflection, 0),
    dodge: num(acSrc.dodge, 0),
    misc: num(acSrc.misc, 0) + num(acSrc.temporary, 0),
  };

  const saves = {
    fortitude: { misc: num(ch.saves?.fortitude?.misc, 0) + num(ch.saves?.fortitude?.temporary, 0) },
    reflex: { misc: num(ch.saves?.reflex?.misc, 0) + num(ch.saves?.reflex?.temporary, 0) },
    will: { misc: num(ch.saves?.will?.misc, 0) + num(ch.saves?.will?.temporary, 0) },
  };

  const raw = {
    ruleset: rulesetId,
    name: text(ch.name) || "Imported character",
    race: text(ch.race),
    size: text(ch.size) || "Medium",
    alignment: text(ch.alignment),
    deity: text(ch.deity),
    gender: text(ch.gender),
    age: text(ch.age),
    height: text(ch.height),
    weight: text(ch.weight),
    senses: text(ch.senses),
    appearance: text(ch.appearance),
    speed: `${num(ch.speed?.total ?? ch.speed?.base, 30)} ft.`,
    exp: num(ch.exp, 0),
    abilities,
    classes,
    hp: {
      total: Math.max(1, num(ch.hp?.total, 1)),
      wounds: Math.max(0, num(ch.hp?.wounds, 0)),
      nonlethal: Math.max(0, num(ch.hp?.nonlethal, 0)),
      temp: Math.max(0, num(ch.hp?.temporary, 0)),
    },
    ac,
    saves,
    initiative: { misc: num(ch.initiative?.misc, 0) + num(ch.initiative?.temporary, 0) },
    skills,
    feats,
    features,
    proficiencies,
    languages: languages.join(", "),
    inventorylist,
    coins,
    spells: [...spellsSet],
    notes: stripHtml(ch.notes ?? ""),
  };

  return derive(raw);
}

export function fromFoundry35Character(actor, { rulesetId = "dnd35" } = {}) {
  const sys = actor.system ?? actor.data ?? {};
  const items = Array.isArray(actor.items) ? actor.items : [];
  const itemSys = (it) => it.system ?? it.data ?? {};
  const shortMap = { str: "strength", dex: "dexterity", con: "constitution", int: "intelligence", wis: "wisdom", cha: "charisma" };

  const abilities = Object.fromEntries(
    STATS.map((stat) => {
      const sh = stat.slice(0, 3);
      const node = sys.abilities?.[sh] ?? sys.abilities?.[stat] ?? {};
      return [stat, { score: num(node.value ?? node.total ?? node.score, 10) }];
    }),
  );

  const classes = items
    .filter((it) => it.type === "class")
    .map((it) => {
      const d = itemSys(it);
      return classSpecFor(it.name, d.level ?? d.levels ?? 1, {
        hitdie: num(d.hd ?? d.hitDie, undefined),
        bab: text(d.bab),
        fort: text(d.savingThrows?.fort?.value ?? d.savingThrows?.fort),
        ref: text(d.savingThrows?.ref?.value ?? d.savingThrows?.ref),
        will: text(d.savingThrows?.will?.value ?? d.savingThrows?.will),
      });
    });

  // Foundry pf1/D35E skills map short keys (acr, clm, per, dip, etc.) or full names
  const FOUNDRY_SKILLS = {
    apr: "appraise", blf: "bluff", clm: "climb", crf: "craft", dip: "diplomacy", dev: "disabledevice",
    dis: "disguise", esc: "escapeartist", han: "handleanimal", hea: "heal", int: "intimidate",
    kar: "knowledgearcana", kdu: "knowledgedungeoneering", kge: "knowledgegeography", khi: "knowledgehistory",
    klo: "knowledgelocal", kna: "knowledgenature", kno: "knowledgenobility", kpl: "knowledgeplanes",
    kre: "knowledgereligion", lin: "speaklanguage", per: "spot", prf: "perform", pro: "profession",
    rid: "ride", sen: "sensemotive", slt: "sleightofhand", spl: "spellcraft", ste: "hide",
    sur: "survival", swm: "swim", umd: "usemagicdevice", acr: "tumble",
  };
  const skills = {};
  for (const [k, row] of entries(sys.skills)) {
    const mapped = FOUNDRY_SKILLS[k.toLowerCase()] ?? skillKey(row.name || k);
    if (!mapped || !SKILLS[mapped]) continue;
    const ranks = Math.max(0, num(row.rank ?? row.ranks, 0));
    // In Foundry D35E/PF1, row.mod is the total skill bonus (ranks + ability + misc), not misc.
    const misc = num(row.misc ?? row.bonus, 0);
    if (ranks > 0 || misc !== 0) skills[mapped] = { ranks, misc };
  }

  const inventorylist = {};
  const feats = [];
  const features = [];
  const spells = [];
  let idx = 1;
  const GEAR = new Set(["weapon", "equipment", "armor", "consumable", "loot", "container", "backpack", "item", "gear"]);
  for (const it of items) {
    const d = itemSys(it);
    if (it.type === "feat") {
      if (d.subType === "classFeat" || d.featType === "classFeat") features.push({ name: text(it.name), level: 1, class: "" });
      else if (text(it.name)) feats.push(text(it.name));
    } else if (it.type === "spell") {
      if (text(it.name)) spells.push(text(it.name));
    } else if (GEAR.has(it.type)) {
      const equipped = d.equipped === true || d.equipped?.value === true || d.carried === true;
      const isWep = it.type === "weapon";
      const isArm = it.type === "armor" || (it.type === "equipment" && (d.subType === "armor" || d.subType === "shield" || num(d.armor?.value, 0) > 0));
      const dmgFormula = text(d.damage?.parts?.[0]?.[0] ?? d.actions?.[0]?.damage?.parts?.[0]?.formula ?? d.damage?.value ?? d.damage);
      inventorylist[id(idx++)] = {
        name: text(it.name),
        type: isWep ? "Weapon" : isArm ? "Armor" : "Adventuring Gear",
        subtype: text(d.subType || d.weaponSubtype || d.armor?.type),
        count: Math.max(1, num(d.quantity?.value ?? d.quantity, 1)),
        weight: num(d.weight?.value ?? d.weight, 0),
        carried: equipped ? 2 : 1,
        ...(isWep && dmgFormula ? { damage: dmgFormula.replace(/\s+/g, "") } : {}),
        ...(isWep && num(d.enh, 0) ? { bonus: num(d.enh, 0) } : {}),
        ...(isArm && num(d.armor?.value, 0) ? { ac: num(d.armor.value, 0) } : {}),
        ...(isArm && num(d.armor?.dex, null) !== null ? { maxstatbonus: num(d.armor.dex, 99) } : {}),
        ...(isArm && num(d.armor?.acp, 0) ? { checkpenalty: -Math.abs(num(d.armor.acp, 0)) } : {}),
        description: stripHtml(d.description?.value ?? d.description ?? ""),
      };
    }
  }

  const curr = sys.currency ?? {};
  const coins = Object.fromEntries(
    ["pp", "gp", "sp", "cp"]
      .filter((c) => num(curr[c]?.value ?? curr[c], 0) > 0)
      .map((c, i) => [id(i + 1), { name: c, amount: num(curr[c]?.value ?? curr[c], 0) }]),
  );

  const details = sys.details ?? {};
  const raceItem = items.find((it) => it.type === "race");
  const langObj = sys.traits?.languages;
  const langs = [
    ...(Array.isArray(langObj?.value) ? langObj.value : []),
    ...String(langObj?.custom ?? "").split(/[;,]/),
  ].map((s) => text(s)).filter(Boolean);

  return derive({
    ruleset: rulesetId,
    name: text(actor.name) || "Imported character",
    race: text(raceItem?.name || details.race?.name || details.race),
    size: text(sys.traits?.size) || "Medium",
    alignment: text(details.alignment),
    deity: text(details.deity),
    gender: text(details.gender),
    age: text(details.age),
    height: text(details.height),
    weight: text(details.weight),
    speed: `${num(sys.attributes?.speed?.land?.base ?? sys.attributes?.speed?.land?.total, 30)} ft.`,
    exp: num(details.xp?.value ?? details.xp, 0),
    abilities,
    classes,
    hp: {
      total: Math.max(1, num(sys.attributes?.hp?.max, num(sys.attributes?.hp?.value, 1))),
      wounds: Math.max(0, num(sys.attributes?.hp?.max, 0) - num(sys.attributes?.hp?.value, num(sys.attributes?.hp?.max, 0))),
      temp: Math.max(0, num(sys.attributes?.hp?.temp, 0)),
      nonlethal: Math.max(0, num(sys.attributes?.hp?.nonlethal, 0)),
    },
    ac: {
      natural: num(sys.attributes?.naturalAC, 0),
      deflection: 0,
      dodge: 0,
      misc: 0,
    },
    skills,
    feats: [...new Set(feats)],
    features,
    languages: langs.join(", "),
    inventorylist,
    coins,
    spells: [...new Set(spells)],
    notes: stripHtml(details.biography?.value ?? details.biography ?? ""),
  });
}
