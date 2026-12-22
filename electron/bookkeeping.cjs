// Bookkeeping at the table (the GM's ask: "an automatic tracker for potions and
// arrows and bullets ... rations consumed during rests ... bag space and
// encumbrance ... with a DM option to disable"): the host side of
// shared/bookkeeping/bookkeeping.mjs, each part behind its own switch (table
// option bookkeeping: ammo, consumables, rations, light, encumbrance, variant).
//
//   fire        an attack with a launcher spends its ammunition (combat.cjs
//               attack): one a shot, refused with none left, a warning when low;
//               the fight's tally kept, recover after it (half in 5E);
//   use         a potion drunk, a scroll read, a charge or a kit's use spent
//               (the sheet's Use, or the item dragged onto a creature: healing
//               lands on it);
//   day ends    each party member eats a ration and drinks (the calendar
//               passing midnight), the game's penalty for going without; a long
//               rest eats for its day (never twice for one day);
//   light       a torch lit from the Effects window or the sheet takes a torch
//               from the pack, a lantern a flask of oil (effects.cjs apply);
//   load        the encumbrance level's penalty kept as an effect on the
//               creature (its token or tracker entry), exhaustion too; a game
//               whose rules work the load out themselves reads the GM's switch
//               (data.encumbranceoff);
//   rest        the game's short and long rest for a character, the party
//               ("Rest the party"), and the tracker's end of the fight; the
//               calendar moves on for the party's.
//
// Who may: the GM anything; a player their own character (their own rests,
// potions, ammunition). Messages "bookkeeping" and "rest", tools
// kraken_bookkeeping and kraken_rest.
const path = require("path");
const { pathToFileURL } = require("url");

const lib = {};
const ready = Promise.all([
  import(pathToFileURL(path.join(__dirname, "..", "shared", "bookkeeping", "bookkeeping.mjs")).href).then((module) => (lib.bk = module)),
  import(pathToFileURL(path.join(__dirname, "..", "shared", "rulesets", "registry.mjs")).href).then((module) => (lib.registry = module)),
  import(pathToFileURL(path.join(__dirname, "..", "shared", "actions", "parse.mjs")).href).then((module) => (lib.parse = module)),
  import(pathToFileURL(path.join(__dirname, "..", "shared", "packgame", "expr.mjs")).href).then((module) => (lib.expr = module)),
]);
const engines = new Map();
async function engineFor(manifest) {
  if (!manifest?.engine || /siege/.test(manifest.engine)) return null;
  if (!engines.has(manifest.engine)) engines.set(manifest.engine, import(pathToFileURL(path.join(__dirname, "..", manifest.engine)).href).catch(() => null));
  return engines.get(manifest.engine);
}
const num = (value, fallback = 0) => (Number.isFinite(Number(value)) && value !== "" && value !== null ? Number(value) : fallback);
const at = (node, key) => String(key).split(".").reduce((value, part) => (value && typeof value === "object" ? value[part] : undefined), node);
function setAt(node, key, value) {
  const parts = String(key).split(".");
  let here = node;
  for (const part of parts.slice(0, -1)) here = here[part] = here[part] && typeof here[part] === "object" ? here[part] : {};
  here[parts.at(-1)] = value;
}
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// table: the table server's agent handle (records, combat, map, say, roll, options, calendar, effects).
function createBookkeeping(table) {
  const switches = () => lib.bk.switchesOf(table.options?.() ?? {});
  const manifestOf = (record) => lib.registry.rulesetOfRecord(record?.data?.ruleset);
  // A blank character in a Worldbuilding campaign follows Worldbuilding's bookkeeping (its sheet is C&C's).
  const declOf = (record) => lib.registry.bookkeepingGameOf(record?.data?.ruleset, table.ruleset?.() ?? "")?.bookkeeping ?? null;
  const mapOf = () => table.tableMap ?? table.map;
  const character = (id) => {
    const record = table.records.get(String(id ?? ""));
    if (!record || record.type !== "character") throw new Error("No such character.");
    return record;
  };
  const mine = (record, seat) => {
    if (seat.role !== "dm" && record.owner !== seat.name) throw new Error("That is not your character.");
  };
  // The record's numbers worked out again by its game's rules (attacks, load, slots), then kept.
  async function save(record, given) {
    // The GM's encumbrance switch, for the games whose rules count the load themselves.
    const data = declOf(record)?.encumbrance?.offFlag && lib.bk ? { ...given, encumbranceoff: switches().encumbrance ? 0 : 1 } : given;
    const engine = await engineFor(manifestOf(record));
    // A game defined by its books derives with them (its classes, items and tables: electron/packGame.cjs).
    const pg = manifestOf(record)?.packGame ? require("./packGame.cjs") : null;
    const derived = engine?.derive ? (pg ? engine.derive(data, pg.libOf(table, manifestOf(record).packGame)) : engine.derive(data)) : data;
    return table.records.update(record.id, { data: derived }, table.seat, { replace: true });
  }
  const say = (line, from = "Bookkeeping", secret = false) => table.say(line, from, secret);
  // The party's characters (the party sheet's members), else every character a player holds.
  function party() {
    const ids = table.records.get("party")?.data?.members;
    const members = Array.isArray(ids) ? ids.map((id) => table.records.get(id)).filter((record) => record?.type === "character") : [];
    return members.length ? members : table.records.list({ type: "character" }).filter((record) => record.owner);
  }
  // Today, as one number that grows a day at a time (the calendar's year and day of the year).
  const today = () => {
    const now = table.calendar?.()?.view?.({ role: "dm", name: "GM" });
    return now ? num(now.year, 0) * 1000 + num(now.day, 0) : 0;
  };
  let lastDay = null;

  // --- Ammunition ---------------------------------------------------------------------------------
  // An attack's shots (combat.cjs attack, before the game's own roll): { ok, ...what was fired } or
  // { ok: false, reason } with nothing to fire. NPCs and untracked weapons always fire.
  async function fire(plan, weaponKey, { full = false } = {}) {
    await ready;
    const record = plan?.record;
    if (!record || record.type !== "character" || !switches().ammo) return { ok: true };
    const decl = declOf(record);
    if (!decl?.ammo || decl.ammo.engine === "siege") return { ok: true };
    const shots = full ? Math.max(1, plan.bonuses?.length || plan.swings?.length || 1) : 1;
    const now = table.records.get(record.id) ?? record;
    const spent = lib.bk.spendAmmo(decl, now.data, weaponKey, plan.name, shots);
    if (!spent.tracked) return { ok: true };
    if (!spent.ok) {
      say(`[AMMUNITION] ${spent.reason}`, "Combat");
      return { ok: false, reason: spent.reason };
    }
    await save(now, spent.data);
    if (spent.short) say(`[AMMUNITION] ${now.name} has only ${plural(spent.fired, lib.bk.shotWord(spent.name, 1) || "shot")} for ${spent.fired + spent.short} shots: the rest of the volley has nothing to fire.`, "Combat");
    if (spent.reloaded) say(`[AMMUNITION] ${now.name} reloads the ${spent.weapon}: ${spent.left} rounds in it, ${plural(spent.spares, "spare magazine")} left.`, "Combat");
    else if (spent.low) say(`[AMMUNITION] ${now.name} is low on ${(!spent.magazine && lib.bk.shotWord(spent.name)) || spent.kind.label}: ${spent.left} left.`, "Combat");
    return { ok: true, ammo: spent.name, fired: spent.fired, left: spent.left, ...(spent.spares !== undefined ? { spares: spent.spares } : {}) };
  }
  // SiegeCore fired one itself (C&C's fireAmmunition): the fight's tally, for picking up after.
  function tally(recordId, key, name, n = 1) {
    const record = table.records.get(recordId);
    if (!record) return;
    const spent = { ...(record.data.bookkeeping?.spent ?? {}) };
    spent[key] = { name, n: num(spent[key]?.n, 0) + n };
    table.records.update(record.id, { data: { bookkeeping: { ...(record.data.bookkeeping ?? {}), spent } } }, table.seat);
  }
  // The fight is over (the tracker's End): each character who shot is told what can be picked up.
  function fightOver() {
    if (!lib.bk || !switches().ammo) return [];
    const told = [];
    for (const record of table.records.list({ type: "character" })) {
      const decl = declOf(record);
      if (!decl?.ammo) continue;
      const back = lib.bk.recoverable(decl, record.data).filter((item) => item.back > 0);
      if (!back.length) continue;
      say(`[AMMUNITION] ${record.name} can pick up ${back.map((item) => `${item.back} ${lib.bk.shotWord(item.name, item.back) || item.name}`).join(", ")} after the fight: Recover on the sheet's Inventory.`);
      told.push({ name: record.name, back });
    }
    return told;
  }
  async function recover(record, seat) {
    mine(record, seat);
    const decl = declOf(record);
    const done = lib.bk.recoverAmmo(decl, record.data);
    if (!done.back.length) throw new Error(`${record.name} has nothing to pick up.`);
    await save(record, done.data);
    const got = done.back.filter((item) => item.back > 0);
    say(`[AMMUNITION] ${record.name} picks up ${got.length ? got.map((item) => `${item.back} ${lib.bk.shotWord(item.name, item.back) || item.name}`).join(", ") : "nothing worth keeping"}${done.back.some((item) => item.spent > item.back) ? "; the rest is lost" : ""}.`, record.name);
    return { recovered: done.back };
  }

  // --- Consumables --------------------------------------------------------------------------------
  // An item used: a potion's healing lands on `to` (an entry, token or record; the user by default).
  async function use(record, key, seat, { to = null } = {}) {
    mine(record, seat);
    if (!switches().consumables) throw new Error("The GM is not counting consumables: use it from the sheet by hand.");
    const decl = declOf(record);
    const used = lib.bk.useConsumable(decl, record.data, String(key ?? ""), lib.parse.parseSpell);
    if (!used.ok) throw new Error(used.reason);
    // Who it lands on is found before it is spent: a stale or wrong drop keeps the potion.
    const target = used.info.heal?.dice ? whoIs(to ?? { recordId: record.id }) : null;
    await save(record, used.data);
    let healed = null;
    let onto = record.name;
    if (used.info.heal?.dice && target) {
      const formula = `${used.info.heal.dice}${used.info.heal.bonus ? (used.info.heal.bonus > 0 ? `+${used.info.heal.bonus}` : used.info.heal.bonus) : ""}`;
      onto = target.name;
      const roll = table.roll(formula, `[HEAL] ${used.name} -> [to ${target.name}]`, seat.role === "dm" ? record.name : seat.name);
      healed = roll.total;
      await heal(target, healed);
    } else say(`${record.name} uses ${used.name}${used.gone ? "" : ` (${used.left} ${used.info.field === "count" ? "left" : `${used.info.field} left`})`}.`, seat.role === "dm" ? record.name : seat.name);
    return { used: used.name, left: used.left, gone: used.gone, kind: used.info.kind, ...(healed !== null ? { healed, to: onto } : {}) };
  }
  // Who an item lands on: a tracker entry, a token, or a character.
  function whoIs(to) {
    const entries = table.combat.entries();
    if (to?.entryId) {
      const entry = entries.find((item) => item.id === String(to.entryId));
      if (!entry) throw new Error("No one like that is on the combat tracker.");
      return { entry, name: entry.name, recordId: entry.recordId };
    }
    if (to?.tokenId) {
      const token = mapOf().tokens().find((item) => item.id === String(to.tokenId));
      if (!token) throw new Error("No such token.");
      const entry = entries.find((item) => item.tokenId === token.id) ?? (token.recordId ? entries.find((item) => item.recordId === token.recordId) : null);
      return { entry, name: token.name, recordId: token.recordId };
    }
    const record = table.records.get(String(to?.recordId ?? ""));
    if (!record) throw new Error("Use it on whom?");
    return { entry: entries.find((item) => item.recordId === record.id) ?? null, name: record.name, recordId: record.id };
  }
  function healRecordData(record, data, amount) {
    const game = manifestOf(record)?.packGame;
    if (game?.profile === "custom") {
      const hc = game.combat?.health ?? {};
      if (hc.damageMode === "pool-cascade" && hc.cascadePaths?.length && hc.maxPaths?.length === hc.cascadePaths.length) {
        let healLeft = amount === Infinity ? 1e9 : Math.max(0, Math.round(num(amount, 0)));
        let healed = 0;
        for (let i = hc.cascadePaths.length - 1; i >= 0 && healLeft > 0; i -= 1) {
          const cur = Math.max(0, num(at(data, hc.cascadePaths[i]), 0));
          const max = Math.max(0, num(at(data, hc.maxPaths[i]), 0));
          const add = Math.min(Math.max(0, max - cur), healLeft);
          setAt(data, hc.cascadePaths[i], cur + add);
          healLeft -= add;
          healed += add;
        }
        return healed;
      }
      if (hc.current && /^[a-z0-9_.]+$/i.test(String(hc.current).trim())) {
        const ctx = { ...data, data, $tables: game.lookupTables ?? {} };
        const max = Math.max(1, Math.round(num(lib.expr?.evalExpr(hc.max ?? "hp.total", ctx), num(at(data, "hp.total"), 1))));
        const curPath = String(hc.current).trim();
        const before = Math.max(0, num(at(data, curPath), 0));
        const next = amount === Infinity ? max : Math.min(max, before + Math.max(0, Math.round(num(amount, 0))));
        setAt(data, curPath, next);
        return Math.max(0, next - before);
      }
      const wp = hc.woundsPath || "hp.wounds";
      const before = Math.max(0, num(at(data, wp), 0));
      const next = amount === Infinity ? 0 : Math.max(0, before - Math.max(0, Math.round(num(amount, 0))));
      setAt(data, wp, next);
      return before - next;
    }
    const before = num(at(data, "hp.wounds"), 0);
    const next = amount === Infinity ? 0 : Math.max(0, before - Math.max(0, Math.round(num(amount, 0))));
    setAt(data, "hp.wounds", next);
    return before - next;
  }

  async function heal(target, amount) {
    if (target.entry) return table.combat.heal(target.entry.id, amount, table.seat);
    const record = target.recordId ? table.records.get(target.recordId) : null;
    if (!record || record.type !== "character") return null;
    const data = structuredClone(record.data);
    healRecordData(record, data, amount);
    return save(record, data);
  }

  // --- Rations and water -------------------------------------------------------------------------
  // One character's day: eaten and drunk for `day` (unless already), or its penalty. Returns the lines.
  async function feed(given, day, { quiet = false } = {}) {
    let record = given;
    const decl = declOf(record);
    const spec = decl?.rations;
    if (!spec) return [];
    // Food or water still packed (an Explorer's Pack never opened): the pack is opened first.
    const wants = (data) => {
      const now = lib.bk.supplies(decl, data);
      return now.food <= 0 || (spec.water && now.water <= 0 && now.skins === 0);
    };
    if (wants(record.data)) {
      const packed = lib.bk.rowsOf(record.data).find(([, row]) => lib.bk.packContents(row).some((item) => new RegExp(spec.food.match, "i").test(item.name) || (spec.water && new RegExp(spec.water.match, "i").test(item.name))));
      if (packed) {
        await unpack(record, packed[0], table.seat);
        record = table.records.get(record.id) ?? record;
      }
    }
    let data = structuredClone(record.data);
    const books = (data.bookkeeping = { ...(data.bookkeeping ?? {}) });
    const lines = [];
    const needFood = books.fedDay === undefined || num(books.fedDay, day - 1) < day || num(books.fedDay, day) - day > 365;
    const needWater = Boolean(spec.water) && (books.wateredDay === undefined || num(books.wateredDay, day - 1) < day || num(books.wateredDay, day) - day > 365);
    if (!needFood && !needWater) return [];
    const ate = lib.bk.eatDay(decl, data, { food: needFood, water: needWater });
    data = { ...ate.data, bookkeeping: books };
    const penalties = [];
    if (needFood) {
      if (ate.ate) {
        books.fedDay = day;
        books.hungry = 0;
      } else {
        books.hungry = num(books.hungry, 0) + 1;
        books.fedDay = day;
        if (books.hungry > lib.bk.graceDays(spec.penalty?.food, data)) penalties.push(["food", spec.penalty?.food, books.hungry - lib.bk.graceDays(spec.penalty?.food, data)]);
        else lines.push(`${record.name} has no food left (day ${books.hungry} without).`);
      }
    }
    if (needWater) {
      if (ate.drank) {
        books.wateredDay = day;
        books.thirsty = 0;
      } else {
        books.thirsty = num(books.thirsty, 0) + 1;
        books.wateredDay = day;
        if (books.thirsty > lib.bk.graceDays(spec.penalty?.water, data)) penalties.push(["water", spec.penalty?.water, books.thirsty - lib.bk.graceDays(spec.penalty?.water, data)]);
        else lines.push(`${record.name} has no water left (day ${books.thirsty} without).`);
      }
    }
    for (const [, penalty, count] of penalties) if (penalty) lines.push(applyPenalty(record, data, penalty, count));
    await save(record, data);
    if (!quiet) for (const line of lines) say(`[RATIONS] ${line}`);
    return lines;
  }
  // The game's penalty for a day gone without: exhaustion, damage, a check against damage, Deprived.
  function applyPenalty(record, data, penalty, count) {
    const who = record.name;
    switch (penalty.kind) {
      case "exhaustion": {
        const spec = declOf(record)?.exhaustion;
        const key = spec?.path ?? "exhaustion";
        const level = Math.min(num(spec?.max, 6), num(at(data, key), 0) + 1);
        setAt(data, key, level);
        return `${who} ${penalty.text}: now Exhaustion ${level}.`;
      }
      case "damage": {
        const rolled = table.dice.roll(String(penalty.damage ?? "1"));
        setAt(data, penalty.path ?? "hp.wounds", num(at(data, penalty.path ?? "hp.wounds"), 0) + rolled.total);
        return `${who} ${penalty.text}: ${rolled.total} lost.`;
      }
      case "check-damage": {
        const dc = num(penalty.check?.dc, 10) + num(penalty.check?.step, 0) * Math.max(0, count - 1);
        const mod = num(at(data, penalty.check?.mod ?? ""), 0);
        const check = table.dice.roll(`1d20${mod >= 0 ? "+" : ""}${mod}`);
        if (check.total >= dc) return `${who} goes without (a Constitution check ${check.total} against DC ${dc}: holds out).`;
        const rolled = table.dice.roll(String(penalty.damage ?? "1d6"));
        setAt(data, penalty.path ?? "hp.wounds", num(at(data, penalty.path ?? "hp.wounds"), 0) + rolled.total);
        return `${who} ${penalty.text}: the check ${check.total} against DC ${dc} fails, ${rolled.total} damage.`;
      }
      case "deprived": {
        if (num(data.deprived, 0)) {
          data.fatigue = num(data.fatigue, 0) + 1;
          return `${who} is still Deprived: a Fatigue (now ${data.fatigue}).`;
        }
        data.deprived = 1;
        return `${who} ${penalty.text}.`;
      }
      default:
        return `${who} ${penalty.text}.`;
    }
  }
  // Game time passed (the calendar's Advance): each day that ended is eaten and drunk for.
  // minutes: the game time that passed (a date set by hand moves no time, so eats for no days).
  async function timePassed(minutes = Infinity) {
    await ready;
    const now = today();
    if (lastDay === null || !switches().rations) {
      lastDay = now;
      return [];
    }
    const lines = [];
    const { addDays, calendarOf } = require("../shared/calendars.mjs");
    const id = table.calendar?.()?.view?.({ role: "dm", name: "GM" })?.id;
    const calendar = calendarOf(id);
    // The days that ended, walked back from today to the last day counted, no more than the time that passed
    // (a date set by hand moves no time): by the calendar's own years, so 28 Sunsebb to 1 Needfest is one day.
    // The midnights the time crossed: ten minutes at noon cross none, whatever the date was set to by hand.
    const clock = table.calendar?.()?.view?.({ role: "dm", name: "GM" });
    const started = num(clock?.hour, 0) * 60 + num(clock?.minute, 0) - Math.max(0, minutes);
    const most = Number.isFinite(minutes) ? (started < 0 ? Math.ceil(-started / 1440) : 0) : 366;
    const ended = [];
    const startYear = Math.floor(now / 1000);
    let at = { year: startYear, day: now - startYear * 1000 };
    while (ended.length < most) {
      at = addDays(calendar, at.year, at.day, -1);
      const key = at.year * 1000 + at.day;
      // (A date set back by hand: the last day counted is ahead of today, so only the time that passed counts.)
      if (key < lastDay && lastDay <= now) break;
      ended.unshift(key);
    }
    for (const key of ended) for (const record of party()) lines.push(...(await feed(table.records.get(record.id) ?? record, key)));
    lastDay = now;
    return lines;
  }
  async function eatNow(record, seat) {
    mine(record, seat);
    if (!switches().rations) throw new Error("The GM is not counting rations.");
    const lines = await feed(record, today());
    return { lines: lines.length ? lines : [`${record.name} has eaten today already.`] };
  }
  async function refillWater(record, seat) {
    mine(record, seat);
    const done = lib.bk.refill(declOf(record), record.data);
    if (!done.filled) throw new Error(`${record.name} carries nothing to fill.`);
    await save(record, done.data);
    say(`${record.name} fills ${plural(done.filled, "waterskin")}.`, seat.role === "dm" ? record.name : seat.name);
    return { filled: done.filled };
  }

  // --- Light --------------------------------------------------------------------------------------
  // A light put on a creature (effects.cjs apply): its torch or a flask of oil out of the pack.
  // A player with none is refused; the GM's light goes on anyway, said so in chat.
  function light(where, preset, seat) {
    if (!lib.bk || !switches().light) return { ok: true };
    const recordId = where.kind === "entry" ? where.entry.recordId : where.token?.recordId;
    const record = recordId ? table.records.get(recordId) : null;
    if (!record || record.type !== "character" || !record.data?.inventorylist) return { ok: true };
    const found = lib.bk.lightFrom(declOf(record), record.data, preset);
    if (!found) return { ok: true };
    if (found.missing) {
      const what = found.missing === "oil" ? "oil for the lantern" : found.missing;
      if (seat.role !== "dm") throw new Error(`${record.name} has no ${what} to light.`);
      return { ok: true, note: `${record.name} carries no ${what}: lit by the GM anyway.` };
    }
    const spent = lib.bk.spendLight(record.data, found);
    // Kept at once (the effect goes on in the same breath), its numbers worked out again after.
    if (!spent.kept) {
      table.records.update(record.id, { data: spent.data }, table.seat, { replace: true });
      void save(table.records.get(record.id), spent.data).catch(() => undefined);
    }
    return { ok: true, key: spent.kept ? null : spent.key, spent: spent.kept ? null : spent.name, left: spent.left };
  }
  // Quick-extinguish grace window (60 seconds real time, 0 combat rounds elapsed):
  // stopping a light right after lighting it does not waste a flask of oil or torch.
  const LIGHT_REFUND_GRACE_MS = 60_000;
  function withinLightGrace(effect) {
    if (!effect || effect.paused) return false;
    const litAt = num(effect.litAt, 0);
    if (litAt <= 0 || Date.now() - litAt > LIGHT_REFUND_GRACE_MS) return false;
    if (num(effect.total, 0) > 0 && num(effect.duration, 0) < num(effect.total, 0)) return false;
    return true;
  }
  async function extinguishLight(to, effect, record, seat) {
    const labelName = String(effect?.label ?? "light").split(";")[0].trim().toLowerCase() || "light";
    if (withinLightGrace(effect)) {
      if (to.entryId) table.combat.takeOff(to.entryId, effect.id);
      else if (to.tokenId) mapOf().setTokenEffects(to.tokenId, mapOf().tokenEffects(to.tokenId).filter((item) => item.id !== effect.id));
      let note = "";
      if (record && effect.spent?.key && switches().light) {
        const fresh = table.records.get(record.id) ?? record;
        const refunded = lib.bk.refundLight(fresh.data, effect.spent);
        if (refunded.refunded) {
          table.records.update(fresh.id, { data: refunded.data }, table.seat, { replace: true });
          await save(table.records.get(fresh.id) ?? fresh, refunded.data).catch(() => undefined);
          note = ` (${refunded.name} not spent, ${refunded.left} left)`;
        }
      }
      const who = record?.name || (to.entryId ? table.combat.entries().find((e) => e.id === to.entryId)?.name : mapOf().tokens().find((t) => t.id === to.tokenId)?.name) || "Character";
      table.say(`${who} puts out the ${labelName} right away${note}.`, "Combat", Boolean(effect.gmOnly));
      return { extinguished: true, refunded: Boolean(note), label: labelName };
    }
    return table.effects.update({ to, effectId: effect.id, patch: { paused: true } }, seat);
  }
  // A lantern (or lamp) that burns out is filled again from its bearer's oil and lit (game time passing:
  // tableServer passGameTime). burningOut(rounds), before the time is counted: the oil-fed lights on
  // characters that many rounds put out, each with where it is. relight(list), after: each one whose
  // bearer still carries oil is lit again as the Effects window lights it (a flask out of the pack);
  // with no oil it stays dark. The light switch off: nothing is counted, nothing relit.
  function burningOut(rounds) {
    if (!lib.bk || !switches().light || !(rounds > 0)) return [];
    const out = [];
    const stock = () => {
      try {
        return table.effects.list({ role: "dm", name: "GM" });
      } catch {
        return [];
      }
    };
    const look = (effects, to, recordId) => {
      const record = recordId ? table.records.get(recordId) : null;
      if (!record || record.type !== "character" || !record.data?.inventorylist) return;
      for (const effect of effects ?? []) {
        if (!(effect.duration > 0) || effect.paused || effect.duration > rounds || !/(^|;)\s*LIGHT\s*:/i.test(effect.label)) continue;
        const preset = lib.bk.oilLightOf(declOf(record), effect.label);
        // The game's own lantern only: a GM's light of their own making is not swapped for it.
        if (preset && effect.label === stock().find((item) => item.id === preset)?.label) out.push({ to, recordId: record.id, preset, id: effect.id, gmOnly: Boolean(effect.gmOnly) });
      }
    };
    for (const entry of table.combat?.entries?.() ?? []) look(entry.effects, { entryId: entry.id }, entry.recordId);
    try {
      if (mapOf().scene()) for (const token of mapOf().tokens()) look(token.effects, { tokenId: token.id }, token.recordId);
    } catch {
      /* no map */
    }
    return out;
  }
  async function relight(list) {
    if (!list?.length || !switches().light) return [];
    await table.effects.ready;
    const done = [];
    for (const item of list) {
      const record = table.records.get(item.recordId);
      const found = record ? lib.bk.lightFrom(declOf(record), record.data, item.preset) : null;
      if (!found || found.missing) continue;
      try {
        const lit = table.effects.apply({ to: item.to, preset: item.preset, gmOnly: item.gmOnly }, { role: "dm", name: "GM" });
        if (!lit?.spent) continue;
        say(`${record.name}'s ${item.preset} burns out: filled from the pack (${lit.spent}, ${lit.left} left) and lit again.`, record.name, item.gmOnly);
        done.push({ name: record.name, preset: item.preset, left: lit.left });
      } catch {
        /* gone from the map or the tracker meanwhile */
      }
    }
    return done;
  }

  // --- Packs and containers -----------------------------------------------------------------------
  async function unpack(record, key, seat) {
    mine(record, seat);
    const row = record.data.inventorylist?.[key];
    if (!row) throw new Error("That item is gone.");
    const contents = lib.bk.packContents(row);
    if (!contents.length) throw new Error(`${row.name} lists nothing inside it.`);
    const data = structuredClone(record.data);
    const list = (data.inventorylist ??= {});
    delete list[key];
    const books = table.records.list({ type: "item" });
    for (const item of contents) {
      const known = books.find((other) => other.name.toLowerCase() === item.name.toLowerCase() || other.name.toLowerCase() === `${item.name.toLowerCase()}s`);
      const same = Object.entries(list).find(([, other]) => String(other?.name ?? "").toLowerCase() === item.name.toLowerCase());
      if (same) {
        same[1].count = num(same[1].count, 1) + item.count;
        continue;
      }
      const base = known ? { ...known.data, name: known.name } : { name: item.name, ...(lib.bk.commonWeight(item.name) !== undefined ? { weight: lib.bk.commonWeight(item.name) } : {}) };
      list[lib.bk.nextKey(list)] = { ...base, count: item.count, carried: 1 };
    }
    await save(record, data);
    say(`${record.name} unpacks the ${row.name}: ${contents.map((item) => (item.count > 1 ? `${item.count} ${item.name}` : item.name)).join(", ")}.`, seat.role === "dm" ? record.name : seat.name);
    return { unpacked: row.name, contents };
  }
  // An item put into a container (FG's location: the container's name), or taken out ("").
  async function pack(record, key, into, seat) {
    mine(record, seat);
    const row = record.data.inventorylist?.[key];
    if (!row) throw new Error("That item is gone.");
    const box = into ? record.data.inventorylist?.[into] : null;
    if (into && !box) throw new Error("No such container.");
    if (into === key) throw new Error("A bag does not go inside itself.");
    // A container may go in another, never in what it holds.
    if (box && lib.bk.packingLoop(record.data, [{ path: `inventorylist.${key}.location`, value: String(box.name) }])) throw new Error(`The ${row.name} holds the ${box.name}: it cannot go inside it.`);
    const data = structuredClone(record.data);
    data.inventorylist[key].location = box ? String(box.name) : "";
    await save(record, data);
    const after = lib.bk.containersOf(declOf(record), data).find((item) => item.key === into);
    return { item: row.name, in: box ? box.name : "", ...(after ? { used: after.used, capacity: after.capacity, over: after.over } : {}) };
  }
  async function exhaustion(record, amount, seat) {
    if (seat.role !== "dm") throw new Error("The GM changes exhaustion.");
    const spec = declOf(record)?.exhaustion;
    if (!spec) throw new Error("This game has no exhaustion.");
    const data = structuredClone(record.data);
    const level = Math.max(0, Math.min(num(spec.max, 6), num(at(data, spec.path), 0) + Math.round(num(amount, 1))));
    setAt(data, spec.path, level);
    await save(record, data);
    say(`${record.name}: Exhaustion ${level}${level >= num(spec.max, 6) ? " (dead)" : ""}.`);
    return { exhaustion: level };
  }

  // --- The load and exhaustion as effects ---------------------------------------------------------
  // Each character's bookkeeping effects (source "Bookkeeping": the load's level, exhaustion) kept
  // on its tracker entry or its token, replaced when they change, taken off when they end.
  const SOURCE = "Bookkeeping";
  function syncOne(record) {
    if (!lib.bk || record?.type !== "character") return;
    const decl = declOf(record);
    if (!decl) return;
    const wanted = lib.bk.autoEffects(decl, record.data, switches(), (key) => table.houseRule?.(key));
    const entry = table.combat.entries().find((item) => item.recordId === record.id);
    let token = null;
    if (!entry) {
      try {
        token = mapOf().scene() ? mapOf().tokens().find((item) => item.recordId === record.id) : null;
      } catch {
        token = null;
      }
    }
    if (!entry && !token) return;
    const have = entry ? entry.effects : mapOf().tokenEffects(token.id);
    const ours = have.filter((effect) => effect.source === SOURCE);
    const same = ours.length === wanted.length && wanted.every((want) => ours.some((effect) => effect.label === want.label));
    if (same) return;
    if (entry) {
      for (const effect of ours) table.combat.takeOff(entry.id, effect.id);
      for (const want of wanted) table.combat.putOn(entry.id, { label: want.label, duration: 0, source: SOURCE, icon: want.tag === "exhaustion" ? "exhaustion" : "slow" });
    } else {
      const kept = have.filter((effect) => effect.source !== SOURCE);
      mapOf().setTokenEffects(token.id, [...kept, ...wanted.map((want) => ({ label: want.label, duration: 0, source: SOURCE, icon: want.tag === "exhaustion" ? "exhaustion" : "slow" }))]);
    }
  }
  let pending = new Set();
  let queued = false;
  function sync(recordId) {
    pending.add(recordId);
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      const ids = pending;
      pending = new Set();
      for (const id of ids) {
        try {
          syncOne(table.records.get(id));
        } catch {
          /* no map, or the creature is gone */
        }
      }
    });
  }
  const syncAll = () => {
    for (const record of table.records.list({ type: "character" })) sync(record.id);
  };
  // The GM switched the load off or on: games whose rules work it out read data.encumbranceoff.
  async function switched(before, after) {
    await ready;
    if (before.encumbrance !== after.encumbrance) {
      for (const record of table.records.list({ type: "character" })) {
        const decl = declOf(record);
        if (!decl?.encumbrance?.offFlag) continue;
        const data = { ...record.data, encumbranceoff: after.encumbrance ? 0 : 1 };
        await save(record, data);
      }
    }
    syncAll();
  }

  // --- Rest ---------------------------------------------------------------------------------------
  // One character's rest (kind short or long) by its game's declaration. hitDice: how many to spend
  // on a short rest (5E; none given: as many as it takes to heal, of those left).
  async function restOne(record, kind, seat, { hitDice } = {}) {
    await ready;
    mine(record, seat);
    const decl = declOf(record);
    // Declarative custom rests (`bookkeeping.rests: [{ id, label, gmOnly?, hours?, clearWounds?, healExpr?, set?, reset?, rations?, message? }]`).
    const customRest = Array.isArray(decl?.rests) ? decl.rests.find((item) => String(item?.id ?? "") === String(kind)) : null;
    if (customRest) {
      if (customRest.gmOnly && seat?.role !== "dm") throw new Error(`Only the GM calls ${customRest.label || kind}.`);
      const from = seat.role === "dm" ? record.name : seat.name;
      const game = manifestOf(record)?.packGame;
      let data = structuredClone(record.data);
      const words = [];
      const lines = [];
      const $tables = game?.lookupTables ?? {};
      const $options = Object.fromEntries((game?.settings ?? []).map((s) => [s.key, table.houseRule?.(s.key) ?? s.default]));
      const scope = () => ({ ...data, data, $tables, $options });
      if (customRest.clearWounds) {
        const healed = healRecordData(record, data, Infinity);
        words.push(healed ? `healed ${healed}` : "no wounds to heal");
      } else if (customRest.healExpr) {
        const raw = String(customRest.healExpr).trim();
        let amount = 0;
        if (/^\d*d\d+/i.test(raw)) {
          amount = Math.max(0, table.roll(raw, `[${String(customRest.label || kind).toUpperCase()}] ${record.name}`, from).total);
        } else {
          amount = Math.max(0, Math.round(num(lib.expr?.evalExpr(raw, scope()), 0)));
        }
        const healed = healRecordData(record, data, amount);
        if (healed) words.push(`healed ${healed}`);
      }
      if (Array.isArray(customRest.set)) {
        for (const step of customRest.set) {
          if (!step?.path || step.expr === undefined) continue;
          setAt(data, String(step.path), lib.expr.evalExpr(step.expr, scope()));
        }
      }
      if (Array.isArray(customRest.reset) && customRest.reset.length) {
        data = lib.bk.zeroPaths(data, customRest.reset);
      }
      await save(record, data);
      if (customRest.rations && switches().rations) lines.push(...(await feed(table.records.get(record.id), today(), { quiet: true })));
      endEffects(record, customRest.ends === "short" ? "short" : "long");
      const label = String(customRest.label || kind);
      const msg = customRest.message ? lib.expr.interpolate(String(customRest.message), { ...table.records.get(record.id)?.data, name: record.name }) : (words.join(", ") || "rested");
      say(`[${label.toUpperCase()}] ${record.name}: ${msg}.`, from);
      for (const line of lines) say(`[RATIONS] ${line}`);
      return { rested: record.name, kind, label, words, lines };
    }
    // A game's rest changed by its house rules (5E: the 2024 rules give back every Hit Point Die; FG's healing
    // variants, fast and slow): each override whose rule holds, in order.
    let spec = decl?.rest?.[kind];
    for (const over of spec ? decl.rest.byRule ?? [] : []) {
      if (String(table.houseRule?.(over.rule) ?? "") !== String(over.value) || !over[kind]) continue;
      const change = over[kind];
      spec = { ...spec, ...change, ...(change.hitDice ? { hitDice: { ...(spec.hitDice ?? {}), ...change.hitDice } } : {}) };
    }
    if (!spec) throw new Error(`${manifestOf(record).names?.[0] ?? "This game"} has no ${kind} rest${decl?.rest?.long && kind === "short" ? ": take a long rest" : ""}.`);
    const from = seat.role === "dm" ? record.name : seat.name;
    const lines = [];
    if (spec.via) {
      const module = require(`./${spec.via.module}.cjs`);
      await module[`action${spec.via.module[0].toUpperCase()}${spec.via.module.slice(1)}`](table, record, spec.via.action, {}, seat, from);
      if (spec.rations && switches().rations) lines.push(...(await feed(table.records.get(record.id), today(), { quiet: true })));
      for (const line of lines) say(`[RATIONS] ${line}`);
      endEffects(record, kind);
      return { rested: record.name, kind, lines };
    }
    if (num(at(record.data, "hp.total"), 1) - num(at(record.data, "hp.wounds"), 0) <= 0 && decl.rest.short?.hitDice) throw new Error(`${record.name} needs at least 1 hit point to rest.`);
    let data = structuredClone(record.data);
    const words = [];
    const healBy = (amount) => healRecordData(record, data, amount);
    // Hit Point Dice spent (a 5E short rest, supporting multiclass hit-die pools).
    if (spec.hitDice && kind === "short") {
      const pools = Array.isArray(data.hitdice?.pools) ? data.hitdice.pools : null;
      const die = num(at(data, spec.hitDice.die), 8);
      const poolLeft = pools ? pools.reduce((sum, p) => sum + Math.max(0, num(p?.left, 0)), 0) : null;
      const left = poolLeft !== null ? poolLeft : Math.max(0, num(at(data, spec.hitDice.total), num(data.level, 1)) - num(at(data, spec.hitDice.used), 0));
      const mod = num(at(data, spec.hitDice.mod ?? ""), 0);
      const wounds = num(at(data, "hp.wounds"), 0);
      const want = hitDice === undefined ? Math.min(left, Math.ceil(wounds / Math.max(1, die / 2 + 0.5 + mod))) : Math.min(left, Math.max(0, Math.round(num(hitDice, 0))));
      if (hitDice !== undefined && num(hitDice, 0) > left) throw new Error(`${record.name} has ${plural(left, "Hit Point Die")} left.`);
      if (want > 0 && wounds > 0) {
        if (pools && pools.length > 0) {
          // Allocate exact dice across available pools (largest die first) so multiclass rests roll each class's real die.
          let remaining = want;
          const plan = [];
          const sortedPools = pools
            .map((p, idx) => ({ idx, die: Math.max(4, num(p?.die, die)), left: Math.max(0, num(p?.left, 0)) }))
            .sort((a, b) => b.die - a.die);
          for (const slot of sortedPools) {
            if (remaining <= 0) break;
            const take = Math.min(remaining, slot.left);
            if (take <= 0) continue;
            plan.push({ idx: slot.idx, die: slot.die, take });
            remaining -= take;
          }
          // Merge identical die sizes in the roll plan (e.g. two d8 classes -> 2d8).
          const byDie = new Map();
          for (const step of plan) byDie.set(step.die, (byDie.get(step.die) ?? 0) + step.take);
          let totalHeal = 0;
          for (const [dieSize, count] of byDie.entries()) {
            const rolled = table.roll(`${count}d${dieSize}${mod ? (mod > 0 ? `+${count * mod}` : `${count * mod}`) : ""}`, `[SHORT REST] ${record.name} spends ${plural(count, `d${dieSize} Hit Point Die`)}`, from);
            totalHeal += Math.max(count, rolled.total);
          }
          const healed = healBy(totalHeal);
          for (const step of plan) {
            const p = pools[step.idx];
            p.left = Math.max(0, num(p.left, 0) - step.take);
            p.used = num(p.used, 0) + step.take;
          }
          setAt(data, spec.hitDice.used, num(at(data, spec.hitDice.used), 0) + want);
          words.push(`${plural(want, "Hit Point Die")} spent, ${healed} HP back`);
        } else {
          const rolled = table.roll(`${want}d${die}${mod ? (mod > 0 ? `+${want * mod}` : `${want * mod}`) : ""}`, `[SHORT REST] ${record.name} spends ${plural(want, "Hit Point Die")}`, from);
          const healed = healBy(Math.max(want, rolled.total));
          setAt(data, spec.hitDice.used, num(at(data, spec.hitDice.used), 0) + want);
          words.push(`${plural(want, "Hit Point Die")} spent, ${healed} HP back`);
        }
      } else words.push(wounds <= 0 ? "already at full HP" : left ? "no Hit Point Dice needed" : "no Hit Point Dice left");
    }
    // Hit Point Dice back on a short rest (FG's fast healing: a quarter of them).
    if (spec.hitDice && kind === "short" && spec.hitDiceBack === "quarter") {
      const total = Math.max(1, num(at(data, spec.hitDice.total), num(data.level, 1)));
      const used = num(at(data, spec.hitDice.used), 0);
      const back = Math.min(used, Math.max(1, Math.floor(total / 4)));
      setAt(data, spec.hitDice.used, used - back);
      if (back) words.push(`${plural(back, "Hit Point Die")} back`);
    }
    // Hit points back on a long rest: all, a number, a number a level, or dice (null: none, FG's slow healing).
    if (spec.hp !== undefined && spec.hp !== null) {
      let amount = 0;
      if (spec.hp === "full") amount = Infinity;
      else if (typeof spec.hp === "number") amount = spec.hp;
      else if (spec.hp.perLevel) amount = spec.hp.perLevel * Math.max(1, num(at(data, spec.hp.level ?? "level"), 1));
      else if (spec.hp.dice) {
        const mod = num(at(data, spec.hp.mod ?? ""), 0);
        amount = Math.max(1, table.roll(`${spec.hp.dice}${mod ? (mod > 0 ? `+${mod}` : `${mod}`) : ""}`, `[REST] ${record.name} heals`, from).total);
      }
      const healed = healBy(amount);
      words.push(!healed ? "no wounds to heal" : spec.hp === "full" ? "every hit point back" : `${healed} HP back`);
    }
    if (spec.temp && at(data, "hp.temp") !== undefined) setAt(data, "hp.temp", 0);
    if (spec.hitDice && kind === "long") {
      const total = Math.max(1, num(at(data, spec.hitDice.total), num(data.level, 1)));
      const used = num(at(data, spec.hitDice.used), 0);
      const back = spec.hitDice.back === "all" ? used : Math.min(used, Math.max(1, Math.floor(total / 2)));
      setAt(data, spec.hitDice.used, used - back);
      if (back) words.push(`${plural(back, "Hit Point Die")} back`);
    }
    if (spec.reset?.length) {
      const before = JSON.stringify(data);
      data = lib.bk.zeroPaths(data, spec.reset);
      // 5E: a Warlock with no other casting class keeps its Pact Magic (l1..l5) in slots; Mystic Arcanum (l6..l9) resets only on Long Rest.
      if (data.spellcasting?.pact === true && spec.reset.includes("pactslots.*.used")) {
        data = lib.bk.zeroPaths(data, ["slots.l1.used", "slots.l2.used", "slots.l3.used", "slots.l4.used", "slots.l5.used"]);
      }
      if (spec.reset.some((glob) => /slots|spellcasting/.test(glob)) && (kind === "long" || JSON.stringify(data) !== before)) words.push("spells back");
    }
    if (spec.exhaustion && decl.exhaustion) {
      const books = data.bookkeeping ?? {};
      const level = num(at(data, decl.exhaustion.path), 0);
      // Exhaustion from hunger or thirst stays until the creature has eaten and drunk its fill.
      if (level > 0 && !(num(books.hungry, 0) > 0 || num(books.thirsty, 0) > 0)) {
        setAt(data, decl.exhaustion.path, Math.max(0, level + spec.exhaustion));
        words.push(`Exhaustion ${level} to ${Math.max(0, level + spec.exhaustion)}`);
      }
    }
    if (spec.concentration && data.concentration) data.concentration = "";
    // Class resources back (Rage, Ki): a short rest those of the short rest, a long rest all.
    const resources = decl.rest.resources;
    if (resources && at(data, resources.path) && typeof at(data, resources.path) === "object") {
      const back = [];
      for (const row of Object.values(at(data, resources.path))) {
        if (!row || num(row[resources.used], 0) <= 0) continue;
        if (kind === "long" || row[resources.period] === "short") {
          row[resources.used] = 0;
          back.push(String(row.name ?? ""));
        }
      }
      if (back.length) words.push(`${back.join(", ")} back`);
    }
    // Optional 5E Lucky Pool (HRLUCK === "lucky"): long rest refreshes Luck points back to 3.
    if (kind === "long" && String(table.houseRule?.("HRLUCK") ?? "") === "lucky" && num(data.luck, 0) < 3) {
      data.luck = 3;
      words.push("3 Luck points back");
    }
    await save(record, data);
    if (spec.rations && switches().rations) lines.push(...(await feed(table.records.get(record.id), today(), { quiet: true })));
    endEffects(record, kind);
    say(`[${kind === "long" ? "LONG" : "SHORT"} REST] ${record.name}: ${words.join(", ") || "rested"}.`, from);
    for (const line of lines) say(`[RATIONS] ${line}`);
    return { rested: record.name, kind, words, lines };
  }
  // Effects that end with the rest come off the character (its entry and its token).
  function endEffects(record, kind) {
    const entry = table.combat.entries().find((item) => item.recordId === record.id);
    // An effect set to end on a rest (any rest for "short", a long one for "long"), or whose words say so.
    const endsHere = (effect) => effect.ends === "short" || (effect.ends === "long" && kind === "long") || lib.bk.endsOnRest(effect.label, kind);
    if (entry) for (const effect of [...entry.effects]) if (effect.source !== SOURCE && endsHere(effect)) table.combat.takeOff(entry.id, effect.id);
    try {
      const token = mapOf().scene() ? mapOf().tokens().find((item) => item.recordId === record.id) : null;
      if (token) mapOf().setTokenEffects(token.id, mapOf().tokenEffects(token.id).filter((effect) => effect.source === SOURCE || !endsHere(effect)));
    } catch {
      /* no map */
    }
  }
  // A rest for a character (id) or the whole party (the GM's: the calendar moves on by the rest).
  async function rest({ id, party: all = false, kind = "long", hitDice } = {}, seat) {
    await ready;
    const campaignDecl = lib.registry.rulesetFor(table.ruleset?.() ?? "")?.bookkeeping ?? null;
    const targetRecord = !all && id ? character(id) : null;
    const targetDecl = targetRecord ? declOf(targetRecord) : campaignDecl;
    const customSpec = Array.isArray(targetDecl?.rests) ? targetDecl.rests.find((item) => String(item?.id ?? "") === String(kind)) : null;
    if (!["short", "long"].includes(kind) && !customSpec) throw new Error("A short or a long rest?");
    // The GM decides when the party gets a long rest (or a gmOnly custom rest); a player spends their own Hit Dice on a short one.
    if ((kind === "long" || customSpec?.gmOnly) && seat?.role !== "dm") throw new Error(`The GM calls ${customSpec?.label || "a long rest"}.`);
    if (!all) return restOne(targetRecord ?? character(id), kind, seat, { hitDice });
    if (seat.role !== "dm") throw new Error("The GM rests the party.");
    if (num(table.combat.round?.(), 0) > 0) throw new Error("Not while the fight goes on: end combat first.");
    const members = party();
    if (!members.length) throw new Error("The party has no members.");
    const results = [];
    for (const record of members) {
      try {
        results.push(await restOne(record, kind, seat, {}));
      } catch (error) {
        results.push({ rested: record.name, kind, skipped: error instanceof Error ? error.message : String(error) });
      }
    }
    // The clock moves on by the game's rest (the longest a member's game declares).
    const hours = Math.max(
      0,
      ...members.map((record) => {
        const d = declOf(record);
        const c = Array.isArray(d?.rests) ? d.rests.find((item) => String(item?.id ?? "") === String(kind)) : null;
        return num(c?.hours ?? d?.rest?.[kind]?.hours, 0);
      }),
    );
    if (hours > 0 && table.calendar?.()) table.calendar().advance({ hours }, seat);
    return { kind, hours, results };
  }

  // What the tool and the sheet read: every part for one character.
  function view(record) {
    const decl = declOf(record);
    const sw = switches();
    const data = record.data;
    const ammo = decl?.ammo
      ? lib.bk.rowsOf(data).flatMap(([key, row]) => {
          const kind = lib.bk.ammoKindOf(decl, row);
          if (!kind || !(String(row.damage ?? "").trim() || /weapon/i.test(String(row.type ?? "")))) return [];
          const stacks = lib.bk.ammoStacks(decl, data, kind, key);
          return [{ weapon: row.name, key, kind: kind.id, left: stacks.reduce((sum, [, item]) => sum + lib.bk.quantity(item), 0), stacks: stacks.map(([stack, item]) => ({ key: stack, name: item.name, count: lib.bk.quantity(item) })), ...(num(row.magazine, 0) > 0 ? { loaded: num(row.loaded, row.magazine), magazine: num(row.magazine) } : {}) }];
        })
      : [];
    const consumables = decl?.consumables
      ? lib.bk.rowsOf(data).flatMap(([key, row]) => {
          const info = lib.bk.consumableOf(decl, row, lib.parse.parseSpell);
          return info ? [{ key, name: row.name, kind: info.kind, left: info.left, field: info.field, ...(info.heal ? { heal: info.heal } : {}) }] : [];
        })
      : [];
    return {
      id: record.id,
      name: record.name,
      switches: sw,
      ammo,
      recoverable: decl?.ammo ? lib.bk.recoverable(decl, data) : [],
      consumables,
      rations: decl?.rations ? lib.bk.supplies(decl, data) : null,
      load: decl?.encumbrance ? lib.bk.encumbranceOf(decl, data, sw) : null,
      exhaustion: decl?.exhaustion ? num(at(data, decl.exhaustion.path), 0) : null,
      effects: lib.bk.autoEffects(decl, data, sw),
      rests: Object.keys(decl?.rest || {}).filter((key) => key !== "byRule"),
      packs: lib.bk.rowsOf(data).filter(([, row]) => lib.bk.packContents(row).length).map(([key, row]) => ({ key, name: row.name })),
    };
  }

  // Records changed: the load's effect follows the inventory.
  table.records.subscribe?.(({ kind, record }) => {
    if (kind !== "upsert" || record?.type !== "character") return;
    sync(record.id);
    // A character made (or changed) while the GM's encumbrance switch disagrees with its rules' flag: set it.
    if (lib.bk && declOf(record)?.encumbrance?.offFlag && Boolean(num(record.data?.encumbranceoff, 0)) === switches().encumbrance) {
      queueMicrotask(() => {
        const now = table.records.get(record.id);
        if (now) void save(now, now.data).catch(() => undefined);
      });
    }
  });

  // One character's bookkeeping action (the sheet's buttons, the message, the tool).
  // FG's hit die roll from the sheet: one Hit Point Die spent apart from a rest (its die + the game's modifier,
  // at least 1), healing that much.
  async function spendHitDie(record, seat, args = {}) {
    await ready;
    mine(record, seat);
    const dice = declOf(record)?.rest?.short?.hitDice;
    if (!dice) throw new Error(`${manifestOf(record).names?.[0] ?? "This game"} has no Hit Point Dice.`);
    const data = structuredClone(record.data);
    let die = num(at(data, dice.die), 8);
    // A die of the class chosen (FG's per class): that class's pool spends one (the game's pools, its packages).
    if (args.die !== undefined && dice.pools) {
      const pools = Object.entries(at(data, dice.pools.path) ?? {}).filter(([, row]) => row && typeof row === "object" && num(row[dice.pools.die], 0) > 0);
      const pick = pools.find(([, row]) => num(row[dice.pools.die], 0) === num(args.die, 0) && num(row[dice.pools.used], 0) < Math.max(1, num(row[dice.pools.level], 1)));
      if (!pick) throw new Error(`${record.name} has no d${num(args.die, 0)} left.`);
      die = num(pick[1][dice.pools.die], 8);
      pick[1][dice.pools.used] = num(pick[1][dice.pools.used], 0) + 1;
    }
    const left = Math.max(0, num(at(data, dice.total), num(data.level, 1)) - num(at(data, dice.used), 0));
    if (!left) throw new Error(`${record.name} has no Hit Point Dice left.`);
    const mod = num(at(data, dice.mod ?? ""), 0);
    const from = seat.role === "dm" ? record.name : seat.name;
    const rolled = table.roll(`1d${die}${mod ? (mod > 0 ? `+${mod}` : `${mod}`) : ""}`, `[HIT DIE] ${record.name} spends a Hit Point Die`, from);
    const before = num(at(data, "hp.wounds"), 0);
    setAt(data, "hp.wounds", Math.max(0, before - Math.max(1, rolled.total)));
    setAt(data, dice.used, num(at(data, dice.used), 0) + 1);
    await save(record, data);
    return { healed: before - num(at(data, "hp.wounds"), 0), left: left - 1, total: rolled.total };
  }
  async function act(record, action, args = {}, seat) {
    await ready;
    switch (action) {
      case "hitdie":
        return spendHitDie(record, seat, args);
      case "view":
        mine(record, seat);
        return view(record);
      case "recover":
        return recover(record, seat);
      case "use":
        return use(record, args.item, seat, { to: args.to ?? null });
      case "eat":
        return eatNow(record, seat);
      case "refill":
        return refillWater(record, seat);
      case "unpack":
        return unpack(record, String(args.item ?? ""), seat);
      case "pack":
        return pack(record, String(args.item ?? ""), String(args.into ?? ""), seat);
      case "exhaustion":
        return exhaustion(record, args.amount ?? 1, seat);
      case "light": {
        mine(record, seat);
        const preset = String(args.preset ?? "torch");
        const mode = String(args.mode ?? "toggle");
        const token = (() => {
          try {
            return mapOf().scene() ? mapOf().tokens().find((item) => item.recordId === record.id) : null;
          } catch {
            return null;
          }
        })();
        const entry = table.combat.entries().find((item) => item.recordId === record.id);
        if (!entry && !token) throw new Error(`${record.name} is neither on the map nor on the combat tracker: put their token on the map first.`);
        await table.effects.ready;
        const to = entry ? { entryId: entry.id } : { tokenId: token.id };
        const currentEffects = entry ? (entry.effects ?? []) : mapOf().tokenEffects(token.id);
        const decl = declOf(record);
        const matches = currentEffects.filter((eff) => lib.bk.lightPresetMatches(decl, eff, preset));
        const active = matches.find((eff) => !eff.paused);
        const paused = matches.find((eff) => eff.paused);
        if (mode === "extinguish" || (mode === "toggle" && active)) {
          if (!active) return { extinguished: false };
          return extinguishLight(to, active, record, seat);
        }
        if (mode === "relight" || (mode === "toggle" && paused)) {
          if (paused) return table.effects.update({ to, effectId: paused.id, patch: { paused: false } }, seat);
        }
        return table.effects.apply({ to, preset }, seat);
      }
      default:
        throw new Error("What should bookkeeping do? view, recover, use, eat, refill, unpack, pack, exhaustion or light.");
    }
  }

  return {
    ready,
    act,
    fire,
    tally,
    fightOver,
    recover,
    use,
    eat: eatNow,
    refill: refillWater,
    light,
    extinguishLight,
    withinLightGrace,
    burningOut,
    relight,
    unpack,
    pack,
    exhaustion,
    timePassed,
    switched,
    sync,
    syncAll,
    rest,
    view,
    party,
    declOf,
    // The table opens: today is where the day counting starts.
    start: () => ready.then(() => (lastDay = today())),
  };
}

module.exports = { createBookkeeping };
