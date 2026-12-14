const path = require("path");
const { pathToFileURL } = require("url");
const { siege, siegeGame, siegeCheck, ATTRIBUTES } = require("./siege.cjs");
const { itemName, unidentified, viewFor } = require("./records.cjs");
const { forCampaign, forRecord, partySummaryFor } = require("./rulesetHooks.cjs");
const memberRules = (member) => forRecord(member)?.party;
const campaignRules = (table) => forCampaign(table.ruleset?.())?.party;
const xpDisabled = (table) => campaignRules(table)?.xpDisabled?.(table.ruleset?.());
const memberCheck = (table, member, spec, from) =>
  (memberRules(member)?.check ?? siegeCheck)(table, member, spec, from);

// The party sheet (FG's partysheet), kept by the host as one record anyone at
// the table may read and only the GM may change:
//   data.members     character ids, in party order (the last gets XP left over)
//   data.parcel      { coins: { GP: 12, ... }, items: { id: { name, count, assign, item? } } }
//   data.quests      { id: { name, xp, awarded } }   data.encounters likewise
//   data.order       { marching: [ids], watches: { id: { name, members: [ids] } },
//                      formation: { facing, slots: [{ x, y, id }] } }
// Players cannot read each other's sheets, so they are sent partyView, a summary.

const PARTY_ID = "party";
let rules = null;
function partyRules() {
  rules = rules ?? import(pathToFileURL(path.join(__dirname, "..", "shared", "party", "party.mjs")).href);
  return rules;
}

function rows(node) {
  return Object.entries(node && typeof node === "object" ? node : {}).filter(([, value]) => value && typeof value === "object");
}

function partyRecord(table) {
  const existing = table.records.get(PARTY_ID);
  if (existing) return existing;
  return table.records.create({ id: PARTY_ID, type: "party", name: "Party", visibility: "all", data: { members: [], parcel: { coins: {}, items: {} }, quests: {}, encounters: {}, awards: {}, order: { marching: [], watches: {} } } }, table.seat);
}

function memberRecords(table) {
  const party = partyRecord(table);
  const ids = Array.isArray(party.data.members) ? party.data.members : [];
  return ids.map((id) => table.records.get(id)).filter((record) => record && record.type === "character");
}

const ABILITIES = ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"];
// The six scores (5E, 3.5E, 2E's abilities; C&C's attributes), each with its bonus as the sheet keeps it.
function abilitiesOf(data) {
  const stats = data.abilities && typeof data.abilities === "object" ? data.abilities : data.attributes && typeof data.attributes === "object" ? data.attributes : {};
  return ABILITIES.map((stat) => {
    const slot = stats[stat] ?? stats[stat.slice(0, 3)];
    if (!slot || !Number.isFinite(Number(slot.score)) || Number(slot.score) <= 0) return null;
    const score = Number(slot.score);
    const bonus = Number(slot.bonus ?? slot.mod);
    return { key: stat.slice(0, 3).toUpperCase(), score, bonus: Number.isFinite(bonus) ? bonus : Math.floor((score - 10) / 2) };
  }).filter(Boolean);
}
// Compact saving throw summary across supported rulesets (5E ability saves, 3.5E Fort/Ref/Will, 2E/BF 5 saves, C&C primes).
function savesOf(data) {
  if (data.saves && typeof data.saves === "object") {
    const out = [];
    for (const [key, val] of Object.entries(data.saves)) {
      if (val && typeof val === "object") {
        const total = Number(val.total ?? val.score ?? val.bonus);
        if (Number.isFinite(total)) out.push({ key: key.slice(0, 4).toUpperCase(), stat: key, bonus: total, prof: Boolean(val.prof) });
      } else if (Number.isFinite(Number(val))) {
        out.push({ key: key.slice(0, 4).toUpperCase(), stat: key, bonus: Number(val), prof: false });
      }
    }
    if (out.length) return out.slice(0, 6);
  }
  const stats = data.abilities && typeof data.abilities === "object" ? data.abilities : data.attributes && typeof data.attributes === "object" ? data.attributes : null;
  if (!stats) return [];
  const out = [];
  for (const stat of ABILITIES) {
    const slot = stats[stat] ?? stats[stat.slice(0, 3)];
    if (!slot) continue;
    const hasSave = slot.save !== undefined || slot.saveprof !== undefined || slot.prime !== undefined;
    if (!hasSave) continue;
    const base = Number.isFinite(Number(slot.bonus ?? slot.mod)) ? Number(slot.bonus ?? slot.mod) : Math.floor(((Number(slot.score) || 10) - 10) / 2);
    const bonus = Number.isFinite(Number(slot.save)) ? Number(slot.save) : base;
    out.push({ key: stat.slice(0, 3).toUpperCase(), stat, bonus, prof: Boolean(slot.saveprof || slot.prime) });
  }
  return out;
}
function passivesOf(data) {
  const perc = Number(data.passive) || 0;
  const skillVal = (name) => {
    for (const row of Object.values(data.skilllist ?? {})) {
      if (row && typeof row === "object" && String(row.name ?? "").trim().toLowerCase() === name) {
        const tot = Number(row.total);
        if (Number.isFinite(tot)) return 10 + tot;
      }
    }
    return 0;
  };
  const ins = Number(data.passiveInsight) || skillVal("insight");
  const inv = Number(data.passiveInvestigation) || skillVal("investigation");
  return perc || ins || inv ? { ...(perc ? { perc } : {}), ...(ins ? { ins } : {}), ...(inv ? { inv } : {}) } : null;
}
function summary(record) {
  const data = record.data ?? {};
  // Its classes where its game's manifest says it keeps them (no game known here).
  const { rulesetOfRecord } = require("../shared/rulesets/registry.mjs");
  const classes = require("../shared/rulesets/summary.mjs").characterClasses(rulesetOfRecord(data.ruleset), data).map((row) => `${row.name} ${row.level}`);
  const saves = savesOf(data);
  const passives = passivesOf(data);
  return {
    id: record.id,
    name: record.name,
    owner: record.owner,
    portrait: typeof data.portrait === "string" ? data.portrait : null,
    race: String(data.race ?? data.species ?? ""),
    classes: classes.join(" / ") || (data.class ? `${data.class} ${Number(data.level) || 1}` : ""),
    // FG's party sheet: each ability with its bonus, saves, Hit Dice left, passive Perception/Insight/Investigation and senses.
    abilities: abilitiesOf(data),
    ...(saves.length ? { saves } : {}),
    ...(passives ? { passives } : {}),
    ...(data.hitdice && Number(data.hitdice.total) > 0 ? { hitdice: { die: String(data.hitdice.die ?? ""), total: Number(data.hitdice.total) || 0, used: Number(data.hitdice.used) || 0 } } : {}),
    ...(Number(data.passive) > 0 ? { passive: Number(data.passive) } : {}),
    // FG's Defenses column: resistances, immunities and the like (the sheet's special defenses).
    ...(String(data.specialdefenses ?? data.defenses?.special ?? "").trim() ? { defenses: String(data.specialdefenses ?? data.defenses?.special).trim().slice(0, 200) } : {}),
    ...(data.senses ? { senses: (Array.isArray(data.senses) ? data.senses.map(String) : String(data.senses).split(/,\s*/)).filter(Boolean).slice(0, 4) } : {}),
    level: Number(data.level) || 0,
    hp: Number(data.hp?.total) || 0,
    wounds: Number(data.hp?.wounds) || 0,
    ac: Number(data.ac?.total) || 0,
    exp: Number(data.exp) || 0,
    ...partySummaryFor(record)?.(data, rows),
    expnext: Number(data.expnext) || 0,
    coins: rows(data.coins)
      .map(([, coin]) => ({ name: String(coin.name ?? ""), amount: Number(coin.amount) || 0 }))
      .filter((coin) => coin.name && coin.amount > 0),
    items: rows(data.inventorylist).map(([, item]) => ({ name: String(item.name ?? ""), count: Number(item.count) || 1 })),
  };
}

// What everyone at the table is shown of the party.
// seat: a player's (unidentified items by their unidentified names), or the GM's.
async function partyView(table, seat = null) {
  const { partyInventory } = await partyRules();
  const party = viewFor(partyRecord(table), seat);
  const members = memberRecords(table).map((record) => summary(viewFor(record, seat)));
  // FG's PSMN / PSIN for a player: the members' details, and what everyone carries, as the GM lets them see.
  const options = table.options?.() ?? {};
  const player = seat && seat.role !== "dm";
  const brief = player && options.partyDetails === false;
  const noCarried = player && options.partyCarried === false;
  return {
    members: members.map(({ items, ...member }) => (brief ? { id: member.id, name: member.name, owner: member.owner, portrait: member.portrait } : noCarried ? { ...member, coins: undefined } : member)),
    ...(brief ? { details: false } : {}),
    ...(noCarried ? { carried: false } : {}),
    inventory: noCarried ? [] : partyInventory(members),
    // The parcel (FG's Loot): a player sees an unidentified item by its unidentified name until the GM identifies it.
    // No seat is the GM's view (the table sends it so), as viewFor reads it.
    parcel: !seat || seat.role === "dm" ? party.data.parcel ?? { coins: {}, items: {} } : playersParcel(party.data.parcel),
    // The party's name and its token (art id) for big maps: a city or a region, where the party is.
    name: String(party.name ?? "Party"),
    token: typeof party.data.token === "string" ? party.data.token : "",
    // The stash the players trade through (an unidentified item by its unidentified name to a player).
    stash: rows(party.data.stash).map(([id, entry]) => ({ id, name: seat?.role !== "dm" && entry.item && unidentified(entry.item) ? String(entry.item.nonid_name || "Unidentified item") : String(entry.name ?? ""), count: Number(entry.count) || 1, from: String(entry.from ?? "") })),
    quests: party.data.quests ?? {},
    encounters: party.data.encounters ?? {},
    awards: party.data.awards ?? {},
    order: orderOf(party),
    // Forged in the Dark: the crew (the crew sheet), shared by the whole table.
    ...(party.data.crew ? { crew: party.data.crew } : {}),
  };
}

// Awards XP split across the party (PartyXPManager.awardXP), with FG's chat lines.
// memberId: that character alone; reason: optional 1-2 sentence GM note shown in chat.
async function awardXP(table, xp, from, memberId = "", reason = "") {
  const rules = campaignRules(table);
  const disabled = xpDisabled(table);
  if (disabled) throw new Error(disabled);
  if (rules?.awardXP) return rules.awardXP(table, xp, from);
  const { xpShares } = await partyRules();
  const amount = Math.round(Number(xp) || 0);
  if (amount <= 0) throw new Error("How much XP?");
  const note = String(reason ?? "").trim().slice(0, 300);
  const why = note ? ` — ${note}` : "";
  // memberId: that one member alone (FG's XP dropped on a character), the whole amount theirs.
  const members = memberId ? memberRecords(table).filter((member) => member.id === memberId) : memberRecords(table);
  if (members.length === 0) throw new Error(memberId ? "That character is not in the party." : "The party has no members.");
  if (rules?.awardEach) {
    await rules.awardEach(table, members, amount);
    for (const member of members) table.say(`[${amount} XP] -> ${member.name}${why}`, from);
    table.say(memberId ? `Awarded XP to ${members[0].name}. (${amount})${why}` : `Awarded experience to each of the Party. (${amount})${why}`, from);
    return amount;
  }
  for (const { member, amount: shareIn } of xpShares(amount, members)) {
    if (shareIn <= 0) continue;
    const adjustment = await memberRules(member)?.xpShare?.(table, member);
    const bonus = adjustment?.bonus ?? 0;
    const share = bonus ? Math.max(0, Math.round(shareIn * (1 + bonus / 100))) : shareIn;
    const current = table.records.get(member.id).data;
    const exp = (Number(current.exp) || 0) + share;
    if (adjustment?.derive) table.records.update(member.id, { data: adjustment.derive({ ...current, exp }) }, table.seat, { replace: true });
    else table.records.update(member.id, { data: { exp } }, table.seat);
    table.say(`[${share} XP${bonus ? ` (${bonus > 0 ? "+" : ""}${bonus}%)` : ""}] -> ${member.name}${why}`, from);
  }
  table.say(memberId ? `Awarded XP to ${members[0].name}. (${amount})${why}` : `Awarded XP to the Party. (${amount})${why}`, from);
  return amount;
}

// Records earned XP from combat kills, completed encounters, or quests according to the GM's xpMode:
// - "immediate": awards XP right away (when the party has members and the ruleset uses XP) and logs it as awarded.
// - "bank" (default): banks it on the Party Sheet to distribute later.
async function earnXP(table, { id, kind = "encounters", name, xp, from = "Combat", record = "" }) {
  const amount = Math.max(0, Math.round(Number(xp) || 0));
  const key = String(id || `xp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`);
  const label = String(name || "Encounter").slice(0, 160);
  partyRecord(table);
  const mode = table.options?.()?.xpMode === "immediate" ? "immediate" : "bank";
  const usesXp = !xpDisabled(table);
  let awarded = 0;
  if (mode === "immediate" && amount > 0 && usesXp && memberRecords(table).length > 0) {
    await awardXP(table, amount, from, "", label);
    awarded = 1;
  }
  table.records.update(PARTY_ID, { data: { [kind]: { [key]: { name: label, xp: amount, awarded, ...(record ? { record } : {}) } } } }, table.seat);
  if (!awarded && amount > 0) {
    table.say(`[XP BANKED] ${label}: ${amount} XP banked on the party sheet to distribute later.`, from, true);
  }
  return { id: key, name: label, xp: amount, awarded: Boolean(awarded) };
}

// Custom GM XP award (good RP, clever ideas, solving a mystery, creative workarounds).
// Never auto-applies unless awardNow is explicitly requested; otherwise banks on the Party Sheet.
async function addCustomAward(table, { reason, xp, memberId = "", awardNow = false }, from) {
  const note = String(reason ?? "").trim().slice(0, 300);
  if (!note) throw new Error("Write a short reason for this XP award.");
  const amount = Math.round(Number(xp) || 0);
  if (amount <= 0) throw new Error("How much XP?");
  const targetId = String(memberId ?? "").trim();
  const targetMember = targetId ? memberRecords(table).find((member) => member.id === targetId) : null;
  if (targetId && !targetMember) throw new Error("That character is not in the party.");
  partyRecord(table);
  if (awardNow) await awardXP(table, amount, from, targetId, note);
  const id = `aw-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const entry = { name: note, reason: note, xp: amount, memberId: targetId, memberName: targetMember ? targetMember.name : "", awarded: awardNow ? 1 : 0 };
  table.records.update(PARTY_ID, { data: { awards: { [id]: entry } } }, table.seat);
  if (!awardNow) {
    table.say(`[XP BANKED] ${amount} XP for ${targetMember ? targetMember.name : "the party"} — ${note}`, from, true);
  }
  return { id, ...entry };
}

// Awards the XP of quests, encounters, custom awards, or all banked entries not yet awarded, and marks them awarded.
async function awardEntries(table, kind, entryId, from) {
  if (kind === "all") {
    let total = 0;
    for (const bucket of ["encounters", "quests", "awards"]) {
      const list = partyRecord(table).data[bucket] ?? {};
      if (rows(list).some(([, entry]) => Number(entry.awarded) !== 1)) {
        total += await awardEntries(table, bucket, "", from);
      }
    }
    if (total === 0) throw new Error("Nothing left to award.");
    return total;
  }
  if (kind !== "quests" && kind !== "encounters" && kind !== "awards") throw new Error("Quests, encounters, or awards?");
  const party = partyRecord(table);
  const list = party.data[kind] ?? {};
  const usesXp = !xpDisabled(table);
  if (kind === "awards") {
    const picked = rows(list).filter(([id, entry]) => (!entryId || id === entryId) && Number(entry.awarded) !== 1);
    if (picked.length === 0) throw new Error("Nothing left to award.");
    let total = 0;
    const marked = {};
    for (const [id, entry] of picked) {
      const amount = Math.round(Number(entry.xp) || 0);
      if (amount > 0 && usesXp) await awardXP(table, amount, from, String(entry.memberId ?? ""), String(entry.reason ?? entry.name ?? ""));
      total += amount;
      marked[id] = { awarded: 1 };
    }
    table.records.update(PARTY_ID, { data: { awards: marked } }, table.seat);
    return total;
  }
  let xp = 0;
  const marked = {};
  const names = [];
  for (const [id, entry] of rows(list)) {
    if (entryId && id !== entryId) continue;
    if (Number(entry.awarded) === 1) continue;
    xp += Number(entry.xp) || 0;
    if (entry.name) names.push(String(entry.name));
    marked[id] = { awarded: 1 };
  }
  if (Object.keys(marked).length === 0) throw new Error("Nothing left to award.");
  // Paid first, then marked: a refused award (no party members yet) leaves it to award later.
  // Cairn: an encounter or a quest is marked done, with no experience to hand out.
  if (xp > 0 && usesXp) await awardXP(table, xp, from, "", names.length === 1 ? names[0] : "");
  table.records.update(PARTY_ID, { data: { [kind]: marked } }, table.seat);
  return xp;
}

// One item into one character's gear, as the game keeps gear (the sheet worked
// out again): the party's distribution, and a parcel dropped on a sheet.
async function giveItem(table, member, item, each, engine, game) {
  const source = item.item && typeof item.item === "object" ? { ...item.item, name: item.name } : { name: item.name };
  // The rules load first, then the sheet is read: nothing changed meanwhile is written over.
  const rules = memberRules(table.records.get(member.id));
  const apply = await rules?.prepareItem?.(table, member);
  const derive = await rules?.inventory?.(table, member);
  const data = structuredClone(table.records.get(member.id).data);
  const put = (sheet, row) => {
    const list = (sheet.inventorylist ??= {});
    list[engine.nextId(list)] = row;
  };
  if (apply || derive) {
    if (!apply) put(data, { ...source, count: each, carried: 1 });
    const updated = apply ? apply(data, { source, name: item.name, each, put, itemName, unidentified }) : derive(data);
    table.records.update(member.id, { data: updated }, table.seat, { replace: true });
    return true;
  }
  const row = engine.addItem(data, source, game);
  row.count = (Number(row.count) || 1) + (each - 1);
  table.records.update(member.id, { data: engine.derive(data, game) }, table.seat, { replace: true });
  return true;
}

// One item into one character's gear as the game keeps gear (an item bought at a shop).
async function giveOne(table, member, item, each) {
  const { engine } = await siege();
  return giveItem(table, member, item, Math.max(1, Math.round(Number(each) || 1)), engine, siegeGame(table.records));
}

// Coins into one character's purse (Ironsworn's Supply onto its meter).
async function giveCoin(table, member, coin, each, engine) {
  if (await memberRules(member)?.giveCoin?.(table, member, coin, each)) return;
  const current = table.records.get(member.id).data.coins ?? {};
  // Megacredits land as credits (Traveller's sheet keeps Cr): 1 MCr = 1,000,000 Cr.
  const [name, factor] = coin.toLowerCase() === "mcr" ? ["Cr", 1e6] : [coin, 1];
  const found = rows(current).find(([, row]) => String(row.name).toLowerCase() === name.toLowerCase());
  const key = found ? found[0] : engine.nextId(current);
  table.records.update(member.id, { data: { coins: { [key]: { name: found ? found[1].name : name, amount: (Number(found?.[1].amount) || 0) + each * factor } } } }, table.seat);
}

// The party's stash, where the players trade: an item put in leaves its character's gear (the sheet worked out
// again) and waits there; whoever takes it out has it in their gear. edit(changes): the character's own edit.
async function stashPut(table, character, key, edit, by) {
  const row = character.data?.inventorylist?.[key];
  if (!row || typeof row !== "object") throw new Error("That item is not in their gear any more.");
  const rawCount = row.count === undefined || row.count === "" || row.count === null ? 1 : Math.round(Number(row.count));
  if (!(rawCount > 0)) throw new Error(`${character.name} has no ${itemName(row)} left.`);
  const item = Object.fromEntries(Object.entries(row).filter(([field]) => !["carried", "location"].includes(field)));
  await edit([{ path: `inventorylist.${key}`, value: null }]);
  const party = partyRecord(table);
  const stash = party.data.stash ?? {};
  let n = Object.keys(stash).length + 1;
  while (stash[`id-${String(n).padStart(5, "0")}`]) n += 1;
  const id = `id-${String(n).padStart(5, "0")}`;
  const count = rawCount;
  table.records.update(PARTY_ID, { data: { stash: { [id]: { name: String(row.name ?? "Item"), count, from: character.name, item } } } }, table.seat);
  table.say(`[PARTY] ${by} puts ${itemName(row)}${count > 1 ? ` (${count})` : ""} in the party stash.`, by);
  return { id };
}
async function stashTake(table, character, id, by) {
  const party = partyRecord(table);
  const entry = party.data.stash?.[id];
  if (!entry) throw new Error("Someone took that already.");
  // Out of the stash first, so two hands cannot take the same item.
  table.records.update(PARTY_ID, { data: { stash: { [id]: null } } }, table.seat);
  const { engine } = await siege();
  const game = siegeGame(table.records);
  const count = Math.max(1, Number(entry.count) || 1);
  await giveItem(table, { id: character.id, name: character.name }, { name: entry.name, item: { ...(entry.item ?? {}), count: 1 } }, count, engine, game);
  table.say(`[PARTY] ${by} takes ${itemName(entry.item ?? entry)}${count > 1 ? ` (${count})` : ""} from the party stash.`, by);
  return { character: character.name };
}

// A treasure parcel dropped on one character's sheet (FG's): its items into
// that character's gear, its coins into the purse; chat says what went.
async function giveTo(table, member, { coins = {}, items = [], from: parcelName = "" } = {}, from = "GM") {
  const { engine } = await siege();
  const game = siegeGame(table.records);
  const given = [];
  for (const item of items.slice(0, 100)) {
    const each = Math.max(1, Number(item.count) || 1);
    await giveItem(table, member, { name: item.name, item: item.item ?? null }, each, engine, game);
    given.push(`${itemName(item.item && typeof item.item === "object" ? { ...item.item, name: item.name } : item)}${each > 1 ? ` (${each})` : ""}`);
  }
  for (const [coin, amount] of Object.entries(coins)) {
    if (!(Number(amount) > 0)) continue;
    await giveCoin(table, member, coin, Number(amount), engine);
    given.push(`${amount} ${coin}`);
  }
  table.say(`[PARCEL] ${parcelName || "Treasure"} -> ${member.name}: ${given.join(", ") || "nothing"}.`, from);
  return { character: member.name, given };
}

// Hands out the parcel (PartyLootManager.distribute): assigned items to the
// people named, then each coin split evenly with the remainder left behind.
// One distribution at a time (two clicks, or the GM's and the assistant's at once, would each pay the same parcel).
let distributing = Promise.resolve();
function distribute(table, from) {
  const run = distributing.then(() => distributeNow(table, from));
  distributing = run.catch(() => undefined);
  return run;
}
async function distributeNow(table, from) {
  const { coinShares, assignedShares } = await partyRules();
  const { engine } = await siege();
  const game = siegeGame(table.records);
  const members = memberRecords(table);
  if (members.length === 0) throw new Error("The party has no members.");
  const party = partyRecord(table);
  const parcel = party.data.parcel ?? {};
  const parcelUpdate = { items: {}, coins: {} };
  const given = [];

  for (const [id, item] of rows(parcel.items)) {
    const { names, each, error } = assignedShares(item.count, item.assign);
    if (names.length === 0) continue;
    if (error) {
      table.say(`[WARNING] Too many people for ${itemName(item.item ?? item)} (${item.assign}).`, from);
      continue;
    }
    const failed = [];
    for (const name of names) {
      const member = members.find((record) => record.name.toLowerCase() === name.toLowerCase());
      if (!member || each <= 0) {
        failed.push(name);
        continue;
      }
      await giveItem(table, member, item, each, engine, game);
      given.push(`${itemName(item.item && typeof item.item === "object" ? { ...item.item, name: item.name } : item)} (${each}) -> ${member.name}`);
    }
    // What was not handed out stays in the parcel: the share of those not found, and an uneven split's odd ones.
    const delivered = each * (names.length - failed.length);
    const left = Math.max(Number(item.count) || 1, 1) - delivered;
    parcelUpdate.items[id] = left > 0 ? { count: left, assign: failed.join(", ") } : null;
    if (failed.length > 0) table.say(`[WARNING] Could not give ${itemName(item.item ?? item)} to ${failed.join(", ")}.`, from);
  }
  if (given.length > 0) table.say(`Items distributed: ${given.join("; ")}.`, from);

  const coins = Object.entries(parcel.coins ?? {}).filter(([, amount]) => Number(amount) > 0);
  if (coins.length > 0) {
    const perMember = new Map(members.map((member) => [member.id, []]));
    const handed = [];
    for (const [coin, amount] of coins) {
      const { each, left } = coinShares(Number(amount), members.length);
      parcelUpdate.coins[coin] = left;
      if (each <= 0) continue;
      handed.push(`${each * members.length} ${coin}`);
      for (const member of members) {
        await giveCoin(table, member, coin, each, engine);
        perMember.get(member.id).push(`${each} ${coin}`);
      }
    }
    for (const member of members) {
      const list = perMember.get(member.id);
      if (list.length > 0) table.say(`[${list.join(", ")}] -> ${member.name}`, from);
    }
    if (handed.length > 0) table.say(`Distributed across the Party. [${handed.join(", ")}]`, from);
  }
  table.records.update(PARTY_ID, { data: { parcel: parcelUpdate } }, table.seat);
  return { items: given.length, coins: coins.length };
}

// SiegeCore's group check or save: every member rolls the same attribute
// against one CL; chat sums it up (SiegeGroupCheck.record).
async function groupCheck(table, kind, attribute, cl, from) {
  // Fate: everyone rolls one skill (or approach) against the opposition (cl, on the ladder).
  const ladder = Boolean(campaignRules(table)?.ladder);
  // Cairn: a group save of STR, DEX or WIL.
  if (!ladder && !ATTRIBUTES.includes(attribute) && !["str", "dex", "wil"].includes(attribute)) throw new Error("Pick an attribute.");
  if (ladder && !String(attribute ?? "").trim()) throw new Error("Pick a skill or an approach.");
  const members = memberRecords(table);
  if (members.length === 0) throw new Error("The party has no members.");
  const label = kind === "save" ? "Group save" : "Group check";
  const stat = `${attribute[0].toUpperCase()}${attribute.slice(1)}`;
  const failed = [];
  let passed = 0;
  for (const member of members) {
    const result = await memberCheck(table, member, { attribute, cl, label: `[${label.toUpperCase()}] ${stat} ${kind === "save" ? "save" : "check"}` }, member.name);
    if (result.success) passed += 1;
    else failed.push(member.name);
  }
  const line = `${label} (${stat}, CL ${Number(cl) || 0}): ${passed} of ${members.length} succeed.${failed.length > 0 ? ` Failed: ${failed.join(", ")}.` : ""}`;
  table.say(line, from);
  return { passed, of: members.length, failed, line };
}

// The party sheet's group roll, for every game (FG's party sheet rolls): a
// check, a save or a skill, through each member's own sheet roll (siegeCheck:
// the game's own rules). mode "roll": the host rolls for them all now; "ask":
// a card in chat each owner rolls from (their own modifier box counts), the GM
// may roll for anyone; the card's summary fills in. members: some of them.
function partyRollLabel(spec) {
  const what = String(spec.skill || spec.attribute || "").trim();
  const name = what ? `${what[0].toUpperCase()}${what.slice(1)}` : "";
  const kind = spec.kind === "save" ? "save" : spec.kind === "skill" ? "skill" : "check";
  const dc = Number(spec.dc) || 0;
  return `Group ${kind}: ${name}${dc ? ` (${spec.ladder ? "vs" : "DC"} ${dc})` : ""}`;
}
// One member's roll of the party's spec, as their sheet rolls it: { total, success }.
async function rollForMember(table, member, spec, from) {
  const kind = ["check", "save", "skill"].includes(spec.kind) ? spec.kind : "check";
  const dc = Math.round(Number(spec.dc) || 0);
  // C&C's SiegeCore roll takes the label as its whole name ("[GROUP SAVE] Strength save"); the others put it before their own.
  const what = String(spec.attribute ?? "");
  const tag = member.data?.ruleset ? `[GROUP ${kind.toUpperCase()}]` : `[GROUP ${kind.toUpperCase()}] ${what ? `${what[0].toUpperCase()}${what.slice(1)} ` : ""}${kind === "save" ? "save" : "check"}`;
  const result = await memberCheck(table, member, { kind, attribute: spec.attribute, skill: kind === "skill" ? spec.skill : undefined, dc, cl: dc, label: tag }, from || member.name);
  const total = Number(result?.total ?? result?.score ?? result?.d20 ?? 0);
  return { total: Number.isFinite(total) ? total : 0, success: typeof result?.success === "boolean" ? result.success : null };
}
async function partyRoll(table, spec = {}, from = "GM") {
  const ladder = Boolean(campaignRules(table)?.ladder);
  if (!String(spec.attribute || spec.skill || "").trim()) throw new Error(ladder ? "Pick a skill or an approach." : "Pick what they roll: an ability, a save or a skill.");
  if (spec.kind === "skill" && !String(spec.skill ?? "").trim()) throw new Error("Pick the skill.");
  const wanted = Array.isArray(spec.members) && spec.members.length ? new Set(spec.members.map(String)) : null;
  const members = memberRecords(table).filter((member) => !wanted || wanted.has(member.id) || wanted.has(member.name));
  if (members.length === 0) throw new Error("The party has no members.");
  const label = partyRollLabel({ ...spec, ladder: ladder });
  if (spec.mode === "ask") {
    const prompt = table.prompt({ kind: spec.kind ?? "check", attribute: spec.attribute ?? "", skill: spec.skill ?? "", dc: Math.round(Number(spec.dc) || 0), label, rows: members.map((member) => ({ id: member.id, name: member.name, owner: member.owner ?? "" })) }, from);
    return { asked: members.map((member) => member.name), prompt: prompt.id, label };
  }
  const failed = [];
  const rolls = [];
  let passed = 0;
  for (const member of members) {
    const result = await rollForMember(table, member, spec, member.name);
    rolls.push({ name: member.name, ...result });
    if (result.success) passed += 1;
    else if (result.success === false) failed.push(member.name);
  }
  const judged = rolls.some((item) => item.success !== null);
  const line = judged ? `${label}: ${passed} of ${members.length} succeed.${failed.length > 0 ? ` Failed: ${failed.join(", ")}.` : ""}` : `${label}: ${rolls.map((item) => `${item.name} ${item.total}`).join(", ")}.`;
  table.say(line, from);
  return { passed, of: members.length, failed, rolls, line };
}

// FG's party formation (PartyFormationManager, CombatFormationManager): a 7 by
// 7 grid of slots, x and y from -3 to 3 (y up is the front when the party
// faces up), and a facing (0 up, 1 right, 2 down, 3 left). The watches are
// FG's watch order: who stands which watch.
const RANGE = 3;
const WATCHES = 3;
const key = (slot) => `${slot.x},${slot.y}`;

function orderOf(record) {
  const order = record.data.order ?? {};
  const slots = Array.isArray(order.formation?.slots) ? order.formation.slots.filter((slot) => slot && typeof slot.id === "string" && Number.isInteger(slot.x) && Number.isInteger(slot.y)) : [];
  return { marching: Array.isArray(order.marching) ? order.marching : [], watches: order.watches && typeof order.watches === "object" ? order.watches : {}, formation: { facing: ((Number(order.formation?.facing) % 4) + 4) % 4 || 0, slots } };
}

// Front to back, as the party faces (for the marching order): the slots
// nearest the front first, then left to right across it.
function frontToBack(formation) {
  const ahead = [(slot) => slot.y, (slot) => slot.x, (slot) => -slot.y, (slot) => -slot.x][formation.facing];
  const across = [(slot) => slot.x, (slot) => -slot.y, (slot) => -slot.x, (slot) => slot.y][formation.facing];
  return [...formation.slots].sort((a, b) => ahead(b) - ahead(a) || across(a) - across(b)).map((slot) => slot.id);
}

// FG's column fills (1, 2 or 3 abreast, from the front back), then a spiral
// from the middle for whoever is left.
function startColumn(columns, count, facing) {
  let rows = Math.floor(count / columns);
  if (count % columns > 0) rows += 1;
  const lead = Math.max(0, Math.min(RANGE, rows - RANGE - 1));
  return [{ x: 0, y: lead }, { x: lead, y: 0 }, { x: 0, y: -lead }, { x: -lead, y: 0 }][facing];
}
// FG's order across a row, and the way back, for each facing (as its
// getNextOpenColumnx1/2/3FillSlot): facing up, a row of three is middle, left,
// right, and the next row is one back.
const ACROSS = {
  1: [[0], [0], [0], [0]],
  2: [[0, 1], [0, -1], [0, -1], [0, 1]],
  3: [[0, -1, 1], [0, -1, 1], [0, 1, -1], [0, 1, -1]],
};
const BACK = [{ along: "y", step: -1 }, { along: "x", step: -1 }, { along: "y", step: 1 }, { along: "x", step: 1 }];
function nextColumn(at, used, facing, columns) {
  const slot = { ...at };
  const { along, step } = BACK[facing];
  const side = along === "y" ? "x" : "y";
  const sides = ACROSS[columns][facing];
  while (used.has(key(slot))) {
    const index = sides.indexOf(slot[side]);
    if (index >= 0 && index < sides.length - 1) slot[side] = sides[index + 1];
    else {
      slot[side] = 0;
      slot[along] += step;
      if (Math.abs(slot[along]) > RANGE) return null;
    }
  }
  return slot;
}
function nextSpiral(used) {
  for (let ring = 0; ring <= RANGE; ring++) {
    for (let y = ring; y >= -ring; y--) {
      for (let x = -ring; x <= ring; x++) {
        if (Math.max(Math.abs(x), Math.abs(y)) !== ring) continue;
        if (!used.has(`${x},${y}`)) return { x, y };
      }
    }
  }
  return null;
}
function fillFormation(formation, members, columns) {
  const slots = [...formation.slots];
  const used = new Set(slots.map(key));
  const placed = new Set(slots.map((slot) => slot.id));
  const waiting = members.filter((id) => !placed.has(id));
  let at = startColumn(columns, members.length, formation.facing);
  for (const id of waiting) {
    const slot = (at && nextColumn(at, used, formation.facing, columns)) || nextSpiral(used);
    if (!slot) break;
    if (at) at = slot;
    slots.push({ ...slot, id });
    used.add(key(slot));
  }
  return { ...formation, slots };
}
function rotate(formation, direction) {
  const left = direction === "left";
  return {
    facing: (formation.facing + (left ? 3 : 1)) % 4,
    slots: formation.slots.map((slot) => (left ? { x: -slot.y, y: slot.x, id: slot.id } : { x: slot.y, y: -slot.x, id: slot.id })),
  };
}

// A change to the order, from the GM or a player. A player moves only their
// own characters (and swaps only with their own); the fills, turning and
// clearing are the GM's.
function changeOrder(table, seat, change) {
  const record = partyRecord(table);
  const members = Array.isArray(record.data.members) ? record.data.members : [];
  const order = orderOf(record);
  const gm = seat.role === "dm";
  const mine = (id) => gm || table.records.get(id)?.owner === seat.name;
  const member = (id) => {
    if (!members.includes(id)) throw new Error("That character is not in the party.");
    if (!mine(id)) throw new Error("You can only place your own characters.");
    return id;
  };
  const action = String(change?.action ?? "");
  let { formation, watches } = order;
  if (action === "place") {
    const id = member(String(change.id ?? ""));
    const x = Number(change.x);
    const y = Number(change.y);
    if (!Number.isInteger(x) || !Number.isInteger(y) || Math.abs(x) > RANGE || Math.abs(y) > RANGE) throw new Error("That is not a slot in the formation.");
    const from = formation.slots.find((slot) => slot.id === id);
    const there = formation.slots.find((slot) => slot.x === x && slot.y === y);
    if (there && there.id !== id && !mine(there.id)) throw new Error("That slot is another player's.");
    let slots = formation.slots.filter((slot) => slot.id !== id && slot !== there);
    if (there && there.id !== id && from) slots.push({ x: from.x, y: from.y, id: there.id });
    slots.push({ x, y, id });
    formation = { ...formation, slots };
  } else if (action === "remove") {
    const id = member(String(change.id ?? ""));
    formation = { ...formation, slots: formation.slots.filter((slot) => slot.id !== id) };
  } else if (action === "watch") {
    const id = member(String(change.id ?? ""));
    const number = Number(change.watch);
    if (!Number.isInteger(number) || number < 0 || number > WATCHES) throw new Error(`A watch is 1 to ${WATCHES}, or 0 for none.`);
    watches = Object.fromEntries(
      Array.from({ length: WATCHES }, (_, index) => {
        const name = `watch-${index + 1}`;
        const watch = watches[name] ?? { name: `Watch ${index + 1}`, members: [] };
        const without = (watch.members ?? []).filter((other) => other !== id);
        return [name, { name: watch.name ?? `Watch ${index + 1}`, members: number === index + 1 ? [...without, id] : without }];
      }),
    );
  } else if (["fill", "rotate", "clear"].includes(action)) {
    if (!gm) throw new Error("Only the GM can do that.");
    if (action === "fill") {
      const columns = Number(change.columns);
      if (![1, 2, 3].includes(columns)) throw new Error("Fill 1, 2 or 3 abreast.");
      formation = fillFormation(formation, members, columns);
    } else if (action === "rotate") formation = rotate(formation, change.direction === "left" ? "left" : "right");
    else formation = { facing: formation.facing, slots: [] };
  } else throw new Error("Place, remove, watch, fill, rotate or clear.");
  // Only the party's members stay in it.
  formation = { ...formation, slots: formation.slots.filter((slot) => members.includes(slot.id)) };
  const next = { marching: frontToBack(formation), watches, formation };
  table.records.update(PARTY_ID, { data: { order: next } }, table.seat);
  return next;
}

// A parcel item's name as players know it (an unidentified one by its unidentified name).
function shownName(item) {
  const hidden = Number(item.identified) === 0 || (item.identified === undefined && item.item && unidentified(item.item));
  return hidden ? String(item.item?.nonid_name || "Unidentified item") : item.name;
}
// The parcel as players see it: its coins, and its items by name (an unidentified one by its unidentified name).
function playersParcel(parcel) {
  const items = Object.fromEntries(rows(parcel?.items).map(([id, item]) => [id, { name: shownName(item), count: item.count }]));
  return { coins: parcel?.coins ?? {}, items };
}
// FG's Party Attack: one d20 + bonus, with no attacker, at each member's AC (a trap's swing, a volley of arrows).
function partyAttack(table, bonus = 0, from = "", secret = false) {
  const members = memberRecords(table);
  if (members.length === 0) throw new Error("The party has no members.");
  const plus = Math.round(Number(bonus) || 0);
  const results = [];
  for (const member of members) {
    const ac = Number(member.data?.ac?.total ?? member.data?.ac) || 10;
    const rolled = table.roll(`1d20${plus ? (plus > 0 ? `+${plus}` : `${plus}`) : ""}`, `[ATTACK] Party attack -> [at ${member.name}]`, from || "GM", secret);
    const natural = rolled.terms?.[0]?.rolls?.[0];
    const hit = natural === 20 || (natural !== 1 && rolled.total >= ac);
    table.say(`[ATTACK] Party attack -> ${member.name}: ${rolled.total} against AC ${ac}: ${natural === 20 ? "CRITICAL HIT" : hit ? "HIT" : "MISS"}`, from || "GM", secret);
    results.push({ name: member.name, total: rolled.total, ac, hit });
  }
  return results;
}
// FG's Sell: every item in the parcel no one is assigned, sold at its cost times its count times the percent (50 by
// default), rounded down, into the parcel's coins (the coin its cost names); an item with no cost stays, with a word.
function sellParcel(table, percent = 50, from = "") {
  const pct = Math.max(0, Math.min(200, Math.round(Number(percent) || 0)));
  const party = partyRecord(table);
  const parcel = party.data.parcel ?? { coins: {}, items: {} };
  const coins = { ...(parcel.coins ?? {}) };
  const items = {};
  const sold = [];
  const unpriced = [];
  for (const [id, item] of rows(parcel.items)) {
    if (String(item.assign ?? "").trim()) continue;
    // A cost is a number and a coin ("15 gp", "1,000 gp"); "Approx. gp varies" or "See DMG, p. 120" is no price.
    const cost = /(\d[\d,]*(?:\.\d+)?)\s*([a-z]+)/i.exec(String(item.item?.cost ?? item.cost ?? ""));
    const each = cost ? Number(cost[1].replace(/,/g, "")) : NaN;
    if (!cost || !Number.isFinite(each)) {
      unpriced.push(item.name);
      continue;
    }
    const raw = (each * Math.max(1, Number(item.count) || 1) * pct) / 100;
    const unit = cost[2].toLowerCase();
    // Convert fractional sales into smaller coins: use the active pack game's coin values when defined, else fantasy defaults.
    let SUB = { pp: ["gp", 10], gp: ["sp", 10], ep: ["sp", 5], sp: ["cp", 10] };
    const packCoins = require("../shared/rulesets/registry.mjs").rulesetFor(table.ruleset?.() ?? "")?.packGame?.coins;
    if (Array.isArray(packCoins) && packCoins.length > 1) {
      const sorted = [...packCoins]
        .filter((c) => c?.key && Number(c.value) > 0)
        .sort((a, b) => Number(b.value) - Number(a.value));
      if (sorted.length > 1) {
        SUB = {};
        for (let i = 0; i < sorted.length - 1; i += 1) {
          const ratio = Number(sorted[i].value) / Number(sorted[i + 1].value);
          if (ratio > 1) SUB[String(sorted[i].key).toLowerCase()] = [String(sorted[i + 1].key), ratio];
        }
      }
    }
    let outUnit = cost[2];
    let value = Math.floor(raw);
    if (value === 0 && raw > 0 && SUB[unit]) {
      const [nextUnit, mult] = SUB[unit];
      const nextRaw = raw * mult;
      if (Math.floor(nextRaw) > 0) {
        outUnit = nextUnit;
        value = Math.floor(nextRaw);
      } else {
        const nextKey = String(nextUnit).toLowerCase();
        if (SUB[nextKey] && Math.floor(nextRaw * SUB[nextKey][1]) > 0) {
          outUnit = SUB[nextKey][0];
          value = Math.floor(nextRaw * SUB[nextKey][1]);
        }
      }
    }
    const key = Object.keys(coins).find((name) => name.toLowerCase() === outUnit.toLowerCase()) ?? outUnit.toUpperCase();
    coins[key] = (Number(coins[key]) || 0) + value;
    items[id] = null;
    // Said to the whole table: an unidentified item by the name the players know.
    sold.push(`${shownName(item)} (${value} ${key})`);
  }
  table.records.update(PARTY_ID, { data: { parcel: { coins, items } } }, table.seat);
  if (sold.length) table.say(`[SOLD] At ${pct}%: ${sold.join(", ")}.`, from || "GM");
  if (unpriced.length) table.say(`[WARNING] No price for ${unpriced.join(", ")}: kept.`, from || "GM", true);
  return { sold: sold.length, unpriced };
}
// FG's Identified on a parcel item, and Identify All: what players are shown of it (its unidentified name until then).
function identifyParcel(table, id = "", on = true) {
  const party = partyRecord(table);
  const parcel = party.data.parcel ?? { items: {} };
  const items = {};
  // The item's own record data too: the records' view hides an unidentified item from players by it.
  // A row with no item of its own is marked itself (isidentified), so the records' view hides it too.
  for (const [key, item] of rows(parcel.items)) if (!id || key === id) items[key] = { identified: on ? 1 : 0, ...(item.item && typeof item.item === "object" ? { item: { isidentified: on ? 1 : 0 } } : { isidentified: on ? 1 : 0 }) };
  if (id && !items[id]) throw new Error("No such item in the parcel.");
  table.records.update(PARTY_ID, { data: { parcel: { items } } }, table.seat);
  return { identified: Object.keys(items).length };
}

// A treasure parcel into the party's parcel (FG's drag of a parcel onto the
// party sheet): its coins added up, its items listed to hand out.
function addToParcel(table, { coins = {}, items = [], from = "" } = {}) {
  const party = partyRecord(table);
  const parcel = party.data.parcel ?? { coins: {}, items: {} };
  const nextCoins = { ...(parcel.coins ?? {}) };
  for (const [name, amount] of Object.entries(coins)) nextCoins[name] = (Number(nextCoins[name]) || 0) + (Number(amount) || 0);
  const nextItems = {};
  let n = Object.keys(parcel.items ?? {}).length;
  for (const item of items.slice(0, 100)) {
    n += 1;
    nextItems[`p-${Date.now().toString(36)}-${n}`] = { name: String(item.name).slice(0, 120), count: Math.max(1, Number(item.count) || 1), assign: "", item: item.item ?? null };
  }
  table.records.update(PARTY_ID, { data: { parcel: { coins: nextCoins, items: nextItems } } }, table.seat);
  table.say(`[PARCEL] ${from || "Treasure"} added to the party's parcel: ${[...Object.entries(coins).filter(([, a]) => Number(a) > 0).map(([c, a]) => `${a} ${c}`), ...items.map((item) => `${item.count > 1 ? `${item.count} ` : ""}${item.name}`)].join(", ") || "nothing"}.`, "Party", true);
  return { coins: nextCoins, items: items.length };
}

module.exports = { giveOne, partyAttack, sellParcel, identifyParcel, addToParcel, giveTo, stashPut, stashTake, PARTY_ID, partyRecord, partyView, awardXP, earnXP, addCustomAward, awardEntries, distribute, groupCheck, partyRoll, rollForMember, partyRollLabel, changeOrder, fillFormation, rotate, RANGE };
