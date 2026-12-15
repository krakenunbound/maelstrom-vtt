"use strict";
// Multi-system Foundry VTT stat-block, item, spell, feat, and pregen character
// adapters for every tabletop system Maelstrom VTT supports beyond dnd5e:
//   - Castles & Crusades (castles-and-crusades, siegecore, cnc)
//   - D&D 3.5E (D35E) & Pathfinder 1e (pf1, pf1e)
//   - AD&D 2E (ars)
//   - Traveller (mgt2e, twodsix)
//   - Cairn (cairn)
//   - Basic Fantasy (basicfantasyrpg)
//   - Ironsworn / Starforged (foundry-ironsworn, foundry-starforged, starforged)
//   - Fate Core / Accelerated (fate-core-official, ModularFate)
//   - Forged in the Dark (blades-in-the-dark)
//
// Each adapter maps Foundry's document fields straight into the exact field
// names Maelstrom's combat engines (shared/*/rules.mjs) and sheets read, so
// imported creatures, spells, items, and pregen PCs play immediately at the
// table without manual stat re-entry.

const num = (v, fallback = 0) => {
  if (v === "" || v === null || v === undefined) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const list = (v) => (Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v) : v == null ? [] : [v]);
const signed = (n) => (n >= 0 ? `+${n}` : String(n));
const rows = (array) => Object.fromEntries(array.map((row, index) => [`id-${String(index + 1).padStart(5, "0")}`, row]));
const title = (t) => String(t ?? "").replace(/\b\w/g, (c) => c.toUpperCase());
const firstStr = (...vals) => {
  for (const v of vals) {
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
};

const SYSTEM_ADAPTER = {
  "castles-and-crusades": "siege",
  siegecore: "siege",
  cnc: "siege",
  d35e: "d35",
  pf1: "d35",
  pf1e: "d35",
  ars: "adnd2e",
  mgt2e: "mgt2",
  twodsix: "mgt2",
  cairn: "cairn",
  basicfantasyrpg: "basicfantasy",
  "foundry-ironsworn": "ironsworn",
  "foundry-starforged": "ironsworn",
  starforged: "ironsworn",
  "fate-core-official": "fate",
  modularfate: "fate",
  "blades-in-the-dark": "fitd",
};

function adapterFor(system) {
  return SYSTEM_ADAPTER[String(system ?? "").trim().toLowerCase()] ?? "";
}

function attachMedia(data, doc, media, placeholder) {
  const pic = placeholder?.(doc.img) ? "" : media(doc.img);
  const tok = placeholder?.(doc.prototypeToken?.texture?.src) ? "" : media(doc.prototypeToken?.texture?.src);
  if (pic) data.picture = pic;
  if (tok) data.token = tok;
  return data;
}

function readBio(doc, richText, link, picture) {
  const s = doc.system ?? {};
  const html = firstStr(
    s.description?.value,
    typeof s.description === "string" ? s.description : "",
    s.details?.biography?.value,
    s.details?.biography,
    s.details?.publicNotes,
    s.biography?.value,
    typeof s.biography === "string" ? s.biography : "",
    s.notes?.value,
    typeof s.notes === "string" ? s.notes : "",
  );
  return richText(html, link, picture);
}

// --- Castles & Crusades (SiegeCore) ---------------------------------------------------
function siegeNpc(actor, { media, placeholder, link, picture, richText }) {
  const s = actor.system ?? {};
  const acVal = num(s.ac?.total ?? s.ac?.value ?? s.armorClass?.value ?? s.attributes?.ac?.value ?? s.ac, 10);
  const hpVal = num(s.hp?.max ?? s.hp?.value ?? s.attributes?.hp?.max ?? s.attributes?.hp?.value ?? s.hptotal, 1);
  const hdStr = firstStr(s.hd?.value, s.hd, s.hitDice, s.details?.hd, s.attributes?.hd);
  const hdNum = parseInt(hdStr, 10);
  const bthVal = num(s.bth?.value ?? s.bth ?? s.attributes?.bth?.value ?? s.combat?.bth, Number.isFinite(hdNum) ? hdNum : 0);
  const saveRaw = firstStr(s.saves?.value, s.saves, s.primeset, s.details?.saves).toUpperCase();
  const primeset = saveRaw.includes("BOTH") || (saveRaw.includes("P") && saveRaw.includes("M"))
    ? "both"
    : saveRaw.includes("M")
      ? "mental"
      : saveRaw.includes("P")
        ? "physical"
        : "";
  const attacks = {};
  let n = 0;
  for (const item of list(actor.items)) {
    if (!/weapon|attack|action/i.test(String(item.type ?? ""))) continue;
    const is = item.system ?? {};
    const damage = firstStr(is.damage?.value, is.damage?.formula, typeof is.damage === "string" ? is.damage : "", "1d6");
    const ranged = /ranged|bow|crossbow|sling|thrown/i.test(`${item.name} ${is.type ?? ""} ${is.range ?? ""}`);
    attacks[`a${String(++n).padStart(2, "0")}`] = {
      name: item.name,
      bth: num(is.bth ?? is.bonus ?? is.attackBonus, 0),
      attacktype: ranged ? "ranged" : "melee",
      damage,
    };
  }
  const data = {
    name: actor.name,
    ac: { total: acVal },
    hptotal: Math.max(1, hpVal),
    hd: hdStr || `${Math.max(1, bthVal)}d8`,
    bth: bthVal,
    primeset,
    speed: firstStr(s.speed?.value, s.speed, s.movement?.value, s.movement, "30 ft."),
    alignment: firstStr(s.alignment?.value, s.alignment, s.details?.alignment),
    intelligence: firstStr(s.intelligence?.value, s.intelligence, s.details?.intelligence),
    size: firstStr(s.size?.value, s.size, s.traits?.size, "Medium"),
    type: firstStr(s.type?.value, s.details?.type, "Creature"),
    xp: num(s.xp?.value ?? s.xp ?? s.details?.xp, 0),
    specialabilities: firstStr(s.specialabilities, s.specialAbilities, s.details?.special),
    text: readBio(actor, richText, link, picture),
    ...(n > 0 ? { attacks } : {}),
  };
  return attachMedia(data, actor, media, placeholder);
}

function siegeCharacter(actor, { media, link, picture, richText }) {
  const s = actor.system ?? {};
  const AB = { str: "strength", dex: "dexterity", con: "constitution", int: "intelligence", wis: "wisdom", cha: "charisma" };
  const abilities = {};
  for (const [short, full] of Object.entries(AB)) {
    const src = s.abilities?.[short] ?? s.abilities?.[full] ?? s.attributes?.[short] ?? s.attributes?.[full] ?? {};
    abilities[full] = {
      score: num(src.value ?? src.score ?? src, 10),
      prime: src.prime || src.isPrime ? 1 : 0,
    };
  }
  const items = list(actor.items);
  const sheet = {
    name: actor.name,
    race: firstStr(s.race?.value, s.race, s.details?.race),
    class: firstStr(s.class?.value, s.class, s.details?.class),
    level: num(s.level?.value ?? s.level ?? s.details?.level, 1),
    alignment: firstStr(s.alignment?.value, s.alignment, s.details?.alignment),
    hp: { total: Math.max(1, num(s.hp?.max ?? s.hp?.value ?? s.attributes?.hp?.max, 8)) },
    ac: { total: num(s.ac?.total ?? s.ac?.value ?? s.attributes?.ac?.value, 10) },
    bth: num(s.bth?.value ?? s.bth ?? s.attributes?.bth?.value, 0),
    abilities,
    inventorylist: rows(items.filter((i) => !/spell/i.test(i.type)).map((i) => ({ name: i.name, count: num(i.system?.quantity, 1), weight: num(i.system?.weight, 0) }))),
    spells: rows(items.filter((i) => /spell/i.test(i.type)).map((i) => ({ name: i.name, level: num(i.system?.level, 0) }))),
    notes: readBio(actor, richText, link, picture),
  };
  return attachMedia(sheet, actor, media);
}

// --- D&D 3.5E (D35E) & Pathfinder 1e (pf1) --------------------------------------------
function d35Npc(actor, { media, placeholder, link, picture, richText }) {
  const s = actor.system ?? {};
  const ab = (short, full) => num(s.abilities?.[short]?.total ?? s.abilities?.[short]?.value ?? s.abilities?.[full]?.value ?? 10, 10);
  const acTotal = num(s.attributes?.ac?.normal?.total ?? s.attributes?.ac?.normal?.value ?? s.attributes?.ac?.value ?? s.ac?.total ?? s.ac, 10);
  const acTouch = num(s.attributes?.ac?.touch?.total ?? s.attributes?.ac?.touch?.value, acTotal);
  const acFlat = num(s.attributes?.ac?.flatFooted?.total ?? s.attributes?.ac?.flatFooted?.value, acTotal);
  const bab = num(s.attributes?.bab?.total ?? s.attributes?.bab?.value ?? s.bab, 0);
  const grp = num(s.attributes?.cmb?.total ?? s.attributes?.cmb?.value ?? s.attributes?.grapple?.total ?? bab, bab);
  const fort = num(s.attributes?.savingThrows?.fort?.total ?? s.attributes?.savingThrows?.fort?.value ?? s.saves?.fort?.total ?? s.saves?.fort, 0);
  const ref = num(s.attributes?.savingThrows?.ref?.total ?? s.attributes?.savingThrows?.ref?.value ?? s.saves?.ref?.total ?? s.saves?.ref, 0);
  const will = num(s.attributes?.savingThrows?.will?.total ?? s.attributes?.savingThrows?.will?.value ?? s.saves?.will?.total ?? s.saves?.will, 0);
  const hpMax = num(s.attributes?.hp?.max ?? s.attributes?.hp?.value ?? s.hp?.max ?? s.hp, 1);
  const init = num(s.attributes?.init?.total ?? s.attributes?.init?.value, Math.floor((ab("dex", "dexterity") - 10) / 2));

  // Build FG-style attack strings that shared/dnd35/rules.mjs parseAttacks() parses natively!
  const atkParts = [];
  for (const item of list(actor.items)) {
    if (!/attack|weapon/i.test(String(item.type ?? ""))) continue;
    const is = item.system ?? {};
    const action = list(is.actions)[0] ?? is;
    const bonus = num(action.attackBonus ?? is.attackBonus ?? is.bonus, bab);
    const dmgPart = list(action.damage?.parts ?? is.damage?.parts)[0];
    const dmg = Array.isArray(dmgPart)
      ? String(dmgPart[0] ?? "1d6")
      : firstStr(dmgPart?.formula, is.damage?.formula, typeof is.damage === "string" ? is.damage : "", "1d6");
    const critRange = num(action.ability?.critRange ?? is.critRange, 20);
    const critMult = num(action.ability?.critMult ?? is.critMult, 2);
    const crit = critRange < 20 || critMult > 2 ? `/${critRange < 20 ? `${critRange}-20` : ""}x${critMult}` : "";
    atkParts.push(`${item.name} ${signed(bonus)} melee (${dmg}${crit})`);
  }
  const atkLine = atkParts.join(" and ") || firstStr(s.attributes?.attacks, s.atk);

  const skillParts = [];
  for (const [k, sk] of Object.entries(s.skills ?? {})) {
    const modVal = num(sk?.mod ?? sk?.total ?? sk?.value, NaN);
    if (Number.isFinite(modVal) && (sk?.rank > 0 || sk?.ranks > 0 || modVal !== 0)) {
      skillParts.push(`${title(sk?.name || k)} ${signed(modVal)}`);
    }
  }
  const feats = list(actor.items).filter((i) => i.type === "feat").map((i) => i.name).join(", ");
  const speed = s.attributes?.speed?.land?.total
    ? `${s.attributes.speed.land.total} ft.`
    : firstStr(s.attributes?.speed?.value, s.speed, "30 ft.");
  const cr = s.details?.cr?.total ?? s.details?.cr?.base ?? s.details?.cr ?? "";

  const data = {
    name: actor.name,
    strength: ab("str", "strength"),
    dexterity: ab("dex", "dexterity"),
    constitution: ab("con", "constitution"),
    intelligence: ab("int", "intelligence"),
    wisdom: ab("wis", "wisdom"),
    charisma: ab("cha", "charisma"),
    ac: `${acTotal}, touch ${acTouch}, flat-footed ${acFlat}`,
    hp: Math.max(1, hpMax),
    hd: firstStr(s.attributes?.hd?.total ? `${s.attributes.hd.total}d8` : "", s.details?.hd, s.hd),
    init,
    speed,
    babgrp: `${signed(bab)}/${signed(grp)}`,
    fortitudesave: fort,
    reflexsave: ref,
    willsave: will,
    atk: atkLine,
    fullatk: atkLine,
    cr: cr === "" ? "" : String(cr),
    xp: num(s.details?.xp?.value ?? s.details?.xp, 0),
    size: title(firstStr(s.traits?.size, s.size, "Medium")),
    type: firstStr(s.details?.type?.value, s.details?.type, s.type),
    alignment: firstStr(s.details?.alignment, s.alignment),
    skills: skillParts.join(", "),
    feats,
    specialqualities: firstStr(s.traits?.senses?.custom, s.traits?.senses, s.specialqualities),
    text: readBio(actor, richText, link, picture),
  };
  return attachMedia(data, actor, media, placeholder);
}

function d35Character(actor, { media, link, picture, richText }) {
  const s = actor.system ?? {};
  const AB = { str: "strength", dex: "dexterity", con: "constitution", int: "intelligence", wis: "wisdom", cha: "charisma" };
  const abilities = Object.fromEntries(
    Object.entries(AB).map(([short, full]) => [full, { score: num(s.abilities?.[short]?.total ?? s.abilities?.[short]?.value ?? 10, 10) }]),
  );
  const items = list(actor.items);
  const classes = items.filter((i) => i.type === "class");
  const sheet = {
    name: actor.name,
    race: firstStr(items.find((i) => i.type === "race")?.name, s.details?.race),
    alignment: firstStr(s.details?.alignment, s.alignment),
    abilities,
    classes: rows(classes.map((c) => ({ name: c.name, level: num(c.system?.level ?? c.system?.levels, 1) }))),
    hp: { total: Math.max(1, num(s.attributes?.hp?.max ?? s.attributes?.hp?.value, 1)) },
    bab: num(s.attributes?.bab?.total ?? s.attributes?.bab?.value, 0),
    inventorylist: rows(items.filter((i) => /weapon|equipment|consumable|loot|container/i.test(i.type)).map((i) => ({ name: i.name, count: num(i.system?.quantity, 1), weight: num(i.system?.weight?.value ?? i.system?.weight, 0) }))),
    featlist: rows(items.filter((i) => i.type === "feat").map((i) => ({ name: i.name }))),
    spells: rows(items.filter((i) => i.type === "spell").map((i) => ({ name: i.name, level: num(i.system?.level, 0) }))),
    notes: readBio(actor, richText, link, picture),
  };
  return attachMedia(sheet, actor, media);
}

function d35Spell(item, { media, link, picture, richText }) {
  const s = item.system ?? {};
  const data = {
    name: item.name,
    level: num(s.level ?? s.learnedAt?.class?.[0]?.[1], 0),
    school: title(firstStr(s.school, s.subschool)),
    castingtime: firstStr(s.activation?.type, s.castingTime),
    range: firstStr(s.range?.units, s.range?.value ? `${s.range.value} ft.` : "", typeof s.range === "string" ? s.range : ""),
    components: s.components && typeof s.components === "object"
      ? [s.components.verbal && "V", s.components.somatic && "S", s.components.material && "M", s.components.divineFocus && "DF"].filter(Boolean).join(", ")
      : firstStr(s.components),
    duration: firstStr(s.duration?.value, typeof s.duration === "string" ? s.duration : ""),
    save: firstStr(s.save?.description, s.save?.type, typeof s.save === "string" ? s.save : ""),
    sr: s.sr === true ? "Yes" : s.sr === false ? "No" : firstStr(s.sr),
    description: readBio(item, richText, link, picture),
  };
  return attachMedia(data, item, media);
}

// --- AD&D 2E (ars) --------------------------------------------------------------------
function adnd2eNpc(actor, { media, placeholder, link, picture, richText }) {
  const s = actor.system ?? {};
  const ac = num(s.armorClass?.normal ?? s.attributes?.ac?.value ?? s.ac, 10);
  const thaco = num(s.attributes?.thaco?.value ?? s.thaco ?? s.combat?.thaco, 20);
  const hd = firstStr(s.hitdice, s.hitDice, s.attributes?.hd, s.hd, "1");
  const hp = num(s.attributes?.hp?.max ?? s.attributes?.hp?.value ?? s.hp?.max ?? s.hp, 1);
  const weaponlist = {};
  let n = 0;
  for (const item of list(actor.items)) {
    if (!/weapon|attack/i.test(String(item.type ?? ""))) continue;
    const is = item.system ?? {};
    const dmg = firstStr(is.damage?.normal, is.damage?.formula, typeof is.damage === "string" ? is.damage : "", "1d6");
    weaponlist[`id-${String(++n).padStart(5, "0")}`] = {
      name: item.name,
      attackbonus: num(is.attack?.modifier ?? is.bonus, 0),
      speedfactor: num(is.attack?.speed ?? is.speed, 0),
      type: /ranged|bow|sling|crossbow/i.test(`${item.name} ${is.attack?.type ?? ""}`) ? 1 : 0,
      damagelist: { "id-00001": { dice: dmg, type: firstStr(is.damage?.type, "slashing") } },
    };
  }
  const data = {
    name: actor.name,
    ac,
    thaco,
    hitDice: hd,
    hp: Math.max(1, hp),
    damage: firstStr(s.damage, s.attack?.damage),
    numberattacks: firstStr(s.numberAttacks, s.attack?.number, String(Math.max(1, n))),
    movement: firstStr(s.movement, s.attributes?.movement?.value ? `${s.attributes.movement.value}` : "", "12"),
    morale: firstStr(s.morale, s.details?.morale),
    xp: num(s.xp?.value ?? s.xp, 0),
    alignment: firstStr(s.alignment, s.details?.alignment),
    size: firstStr(s.attributes?.size, s.size, "Medium"),
    intelligence: firstStr(s.intelligence, s.details?.intelligence),
    specialAttacks: firstStr(s.specialAttacks),
    specialDefenses: firstStr(s.specialDefenses),
    magicResistance: firstStr(s.magicResistance),
    text: readBio(actor, richText, link, picture),
    ...(n > 0 ? { weaponlist } : {}),
  };
  return attachMedia(data, actor, media, placeholder);
}

function adnd2eCharacter(actor, { media, link, picture, richText }) {
  const s = actor.system ?? {};
  const AB = { str: "strength", dex: "dexterity", con: "constitution", int: "intelligence", wis: "wisdom", cha: "charisma" };
  const abilities = Object.fromEntries(
    Object.entries(AB).map(([short, full]) => [full, { score: num(s.abilities?.[short]?.value ?? s.abilities?.[full]?.value ?? 10, 10), ...(short === "str" && s.abilities?.str?.percent ? { percent: num(s.abilities.str.percent, 0) } : {}) }]),
  );
  const items = list(actor.items);
  const sheet = {
    name: actor.name,
    race: firstStr(items.find((i) => i.type === "race")?.name, s.details?.race),
    class: firstStr(items.find((i) => i.type === "class")?.name, s.details?.class),
    level: num(s.details?.level ?? s.level, 1),
    alignment: firstStr(s.details?.alignment, s.alignment),
    abilities,
    hp: { total: Math.max(1, num(s.attributes?.hp?.max ?? s.attributes?.hp?.value, 1)) },
    thaco: num(s.attributes?.thaco?.value ?? s.thaco, 20),
    inventorylist: rows(items.filter((i) => /weapon|armor|item|equipment|container/i.test(i.type)).map((i) => ({ name: i.name, count: num(i.system?.quantity, 1), weight: num(i.system?.weight, 0) }))),
    spells: rows(items.filter((i) => i.type === "spell").map((i) => ({ name: i.name, level: num(i.system?.level, 1) }))),
    notes: readBio(actor, richText, link, picture),
  };
  return attachMedia(sheet, actor, media);
}

// --- Traveller (mgt2e / twodsix) ------------------------------------------------------
function mgt2Actor(actor, { media, placeholder, link, picture, richText }) {
  const s = actor.system ?? {};
  const c = s.characteristics ?? {};
  const statVal = (short, full) => num(c[short]?.value ?? c[full]?.value ?? c[short]?.current ?? s[short], 7);
  const characteristics = {
    str: { score: statVal("str", "strength") },
    dex: { score: statVal("dex", "dexterity") },
    end: { score: statVal("end", "endurance") },
    int: { score: statVal("int", "intelligence") },
    edu: { score: statVal("edu", "education") },
    soc: { score: statVal("soc", "socialStanding") },
  };
  const items = list(actor.items);
  const weapons = rows(
    items
      .filter((i) => /weapon/i.test(String(i.type ?? "")))
      .map((i) => ({
        name: i.name,
        damage: firstStr(i.system?.damage, i.system?.weapon?.damage, "2d6"),
        range: firstStr(i.system?.range, i.system?.weapon?.range, "Medium"),
        traits: firstStr(i.system?.traits, i.system?.weapon?.traits),
        bonus: num(i.system?.skillModifier ?? i.system?.bonus, 0),
      })),
  );
  const skills = {};
  for (const i of items.filter((it) => /skill/i.test(String(it.type ?? "")))) {
    skills[i.name] = { level: num(i.system?.value ?? i.system?.level, 0) };
  }
  const hits = num(s.hits?.max ?? s.hits?.value, characteristics.str.score + characteristics.dex.score + characteristics.end.score);
  const data = {
    name: actor.name,
    characteristics,
    hits: Math.max(1, hits),
    armour_protection: num(s.armor?.protection ?? s.primaryArmor?.value ?? s.armour ?? s.armor, 0),
    skills,
    weapons,
    credits: num(s.finances?.cash ?? s.credits, 0),
    text: readBio(actor, richText, link, picture),
  };
  return attachMedia(data, actor, media, placeholder);
}

// --- Cairn ----------------------------------------------------------------------------
function cairnActor(actor, { media, placeholder, link, picture, richText }) {
  const s = actor.system ?? {};
  const items = list(actor.items);
  const attacks = rows(
    items
      .filter((i) => /weapon|attack/i.test(String(i.type ?? "")) || i.system?.damageFormula)
      .map((i) => ({
        name: i.name,
        damage: firstStr(i.system?.damageFormula, i.system?.damage, "d6"),
        blast: i.system?.blast ? 1 : 0,
        ignoresarmor: i.system?.ignoresArmor || i.system?.ignoresarmor ? 1 : 0,
      })),
  );
  const data = {
    name: actor.name,
    hp: num(s.hp?.max ?? s.hp?.value ?? s.hp, 3),
    armor: num(s.armor ?? s.armour, 0),
    str: num(s.abilities?.STR?.max ?? s.abilities?.STR?.value ?? s.abilities?.str?.value ?? s.str, 10),
    dex: num(s.abilities?.DEX?.max ?? s.abilities?.DEX?.value ?? s.abilities?.dex?.value ?? s.dex, 10),
    wil: num(s.abilities?.WIL?.max ?? s.abilities?.WIL?.value ?? s.abilities?.wil?.value ?? s.wil, 10),
    detachment: s.detachment ? 1 : 0,
    ...(Object.keys(attacks).length ? { attacks } : {}),
    text: readBio(actor, richText, link, picture),
  };
  return attachMedia(data, actor, media, placeholder);
}

// --- Basic Fantasy (basicfantasyrpg) --------------------------------------------------
function basicFantasyActor(actor, { media, placeholder, link, picture, richText }) {
  const s = actor.system ?? {};
  const data = {
    name: actor.name,
    ac: num(s.armorClass?.value ?? s.ac?.value ?? s.ac, 11),
    hd: firstStr(s.hitDice?.value, s.hitDice, s.hd, "1d8"),
    hp: Math.max(1, num(s.hitPoints?.max ?? s.hp?.max ?? s.hp?.value, 4)),
    ab: num(s.attackBonus?.value ?? s.ab, 1),
    move: firstStr(s.move?.value, s.move, "30'"),
    morale: num(s.morale?.value ?? s.morale, 7),
    xp: num(s.xp?.value ?? s.xp, 0),
    text: readBio(actor, richText, link, picture),
  };
  return attachMedia(data, actor, media, placeholder);
}

// --- Narrative Systems (Ironsworn/Starforged, Fate, Forged in the Dark) ---------------
function narrativeActor(adapter, actor, { media, placeholder, link, picture, richText }) {
  const s = actor.system ?? {};
  const data = { name: actor.name, type: title(actor.type ?? ""), text: readBio(actor, richText, link, picture) };
  if (adapter === "ironsworn") {
    if (s.rank !== undefined) data.rank = String(s.rank);
    if (s.stats) data.stats = s.stats;
    if (s.drives) data.drives = String(s.drives);
    if (s.features) data.features = String(s.features);
    if (s.tactics) data.tactics = String(s.tactics);
    if (s.health !== undefined) data.health = num(s.health?.value ?? s.health, 5);
    if (s.spirit !== undefined) data.spirit = num(s.spirit?.value ?? s.spirit, 5);
    if (s.supply !== undefined) data.supply = num(s.supply?.value ?? s.supply, 5);
    if (s.momentum !== undefined) data.momentum = num(s.momentum?.value ?? s.momentum, 2);
  } else if (adapter === "fate") {
    if (s.aspects) data.aspects = list(s.aspects).map((a) => firstStr(a.value, a.name, typeof a === "string" ? a : "")).filter(Boolean);
    if (s.skills) data.skills = Object.fromEntries(list(s.skills).map((sk) => [sk.name ?? "", num(sk.rank ?? sk.value, 0)]).filter(([k]) => k));
    if (s.stunts) data.stunts = list(s.stunts).map((st) => ({ name: st.name ?? "", desc: st.description ?? "" }));
    if (s.details?.fatePoints?.refresh !== undefined) data.refresh = num(s.details.fatePoints.refresh, 3);
  } else if (adapter === "fitd") {
    if (s.tier !== undefined) data.tier = num(s.tier, 0);
    if (s.hold !== undefined) data.hold = String(s.hold);
    if (s.playbook) data.playbook = String(s.playbook);
    if (s.attributes) data.attributes = s.attributes;
    if (s.stress !== undefined) data.stress = num(s.stress?.value ?? s.stress, 0);
  }
  return attachMedia(data, actor, media, placeholder);
}

// --- Shared System-Aware Item / Spell / Feat Helper -----------------------------------
function systemItem(adapter, item, { media, link, picture, richText }) {
  const s = item.system ?? {};
  const data = {
    name: item.name,
    type: title(item.type ?? "Item"),
    description: readBio(item, richText, link, picture),
  };
  const cost = firstStr(
    s.price?.value != null && s.price.value !== "" ? `${s.price.value} ${s.price.denomination || "gp"}` : "",
    typeof s.price === "number" ? `${s.price} gp` : typeof s.price === "string" ? s.price : "",
    typeof s.cost === "number" ? `${s.cost}` : typeof s.cost === "string" ? s.cost : "",
  );
  if (cost) data.cost = cost;
  const weight = num(s.weight?.value ?? s.weight ?? s.mass, NaN);
  if (Number.isFinite(weight) && weight > 0) data.weight = weight;
  const damage = firstStr(s.damage?.normal, s.damage?.formula, s.damageFormula, typeof s.damage === "string" ? s.damage : "");
  if (damage) data.damage = damage;
  const ac = num(s.armor?.value ?? s.ac?.value ?? s.protection, NaN);
  if (Number.isFinite(ac) && ac !== 0) data.ac = ac;
  if (adapter === "mgt2" && s.tl !== undefined) data.tl = num(s.tl, 0);
  return attachMedia(data, item, media);
}

function systemSpell(adapter, item, helpers) {
  if (adapter === "d35") return d35Spell(item, helpers);
  const s = item.system ?? {};
  const data = {
    name: item.name,
    level: num(s.level ?? s.spellLevel, 0),
    school: title(firstStr(s.school, s.sphere, s.tradition)),
    castingtime: firstStr(s.castingTime, s.castingtime, s.activation?.type),
    range: firstStr(typeof s.range === "string" ? s.range : s.range?.value ? `${s.range.value}` : ""),
    duration: firstStr(typeof s.duration === "string" ? s.duration : s.duration?.value ? `${s.duration.value}` : ""),
    components: typeof s.components === "string" ? s.components : "",
    save: firstStr(s.save?.type, typeof s.save === "string" ? s.save : "", s.savingThrow),
    description: readBio(item, helpers.richText, helpers.link, helpers.picture),
  };
  return attachMedia(data, item, helpers.media);
}

// Entry point called by foundryModule.cjs for any non-dnd5e system.
// Returns null if no adapter exists (caller falls back to genericData).
function convertSystemDoc(system, recordType, doc, helpers) {
  const adapter = adapterFor(system);
  if (!adapter) return null;
  if (recordType === "npc") {
    if (adapter === "siege") return siegeNpc(doc, helpers);
    if (adapter === "d35") return d35Npc(doc, helpers);
    if (adapter === "adnd2e") return adnd2eNpc(doc, helpers);
    if (adapter === "mgt2") return mgt2Actor(doc, helpers);
    if (adapter === "cairn") return cairnActor(doc, helpers);
    if (adapter === "basicfantasy") return basicFantasyActor(doc, helpers);
    return narrativeActor(adapter, doc, helpers);
  }
  if (recordType === "pregencharsheet") {
    if (adapter === "siege") return siegeCharacter(doc, helpers);
    if (adapter === "d35") return d35Character(doc, helpers);
    if (adapter === "adnd2e") return adnd2eCharacter(doc, helpers);
    if (adapter === "mgt2") return mgt2Actor(doc, helpers);
    if (adapter === "cairn") return cairnActor(doc, helpers);
    if (adapter === "basicfantasy") return basicFantasyActor(doc, helpers);
    return narrativeActor(adapter, doc, helpers);
  }
  if (recordType === "spell") return systemSpell(adapter, doc, helpers);
  if (recordType === "feat" || recordType === "specialability") {
    const s = doc.system ?? {};
    const data = {
      name: doc.name,
      prerequisite: firstStr(s.prerequisites, s.requirements, s.prereq),
      text: readBio(doc, helpers.richText, helpers.link, helpers.picture),
    };
    if (!data.prerequisite) delete data.prerequisite;
    return attachMedia(data, doc, helpers.media);
  }
  return systemItem(adapter, doc, helpers);
}

module.exports = { adapterFor, convertSystemDoc, SYSTEM_ADAPTER };
