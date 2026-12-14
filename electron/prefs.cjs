// Each person's own settings, kept by the GM's app for every campaign it runs
// (beside accounts.json): a player's by their account name, the GM's as
// "@gm". The user tier: their colour (pings and ink), their dice (my dice,
// damage dice, the GM's NPC dice) and how dice show on their screen. A
// character's own dice are the character tier, kept on the character record.
// Both outlast a restart, a reload, another browser and signing in again.
const fs = require("fs");
const path = require("path");

const MAX_PEOPLE = 600;
const key = (name) =>
  String(name ?? "")
    .replace(/[\u0000-\u001f]/g, "")
    .trim()
    .slice(0, 24)
    .toLowerCase();
const isColor = (value) => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
const clamp = (value, low, high, fallback) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(high, Math.max(low, number)) : fallback;
};

// lookOf: the table's dice-look cleaner (tableServer's diceLook).
function cleanPrefs(input, before, lookOf) {
  const out = { ...(before ?? {}) };
  if (!input || typeof input !== "object") return out;
  if (input.color === null) delete out.color;
  else if (isColor(input.color)) out.color = input.color.toLowerCase();
  for (const set of ["look", "npc", "damage"]) {
    if (input[set] === undefined) continue;
    if (input[set] === null) {
      if (set === "look") delete out.look;
      else out[set] = null;
      continue;
    }
    const look = lookOf(input[set]);
    if (look) out[set] = look;
  }
  if (typeof input.show === "boolean") out.show = input.show;
  if (typeof input.trails === "boolean") out.trails = input.trails;
  if (typeof input.sound === "boolean") out.sound = input.sound;
  // When their turn comes round: a bell, and a banner across their screen.
  if (typeof input.turnSound === "boolean") out.turnSound = input.turnSound;
  if (typeof input.whisperSound === "boolean") out.whisperSound = input.whisperSound;
  if (typeof input.manualDice === "boolean") out.manualDice = input.manualDice;
  if (["on", "select", "off"].includes(input.turnFocus)) out.turnFocus = input.turnFocus;
  if (typeof input.tokenFloats === "boolean") out.tokenFloats = input.tokenFloats;
  if (typeof input.speechBubbles === "boolean") out.speechBubbles = input.speechBubbles;
  if ([0, 3, 5, 10, 20].includes(Number(input.speechSeconds))) out.speechSeconds = Number(input.speechSeconds);
  for (const key of ["useAlt", "effectsShort", "reopenWindows"]) if (typeof input[key] === "boolean") out[key] = input[key];
  for (const key of ["toastCombat", "toastInterface"]) if ([0, 3, 5, 10].includes(Number(input[key]))) out[key] = Number(input[key]);
  if ([0, 6, 8, 10, 12].includes(Number(input.combatList))) out.combatList = Number(input.combatList);
  if (typeof input.turnBanner === "boolean") out.turnBanner = input.turnBanner;
  if (typeof input.turnCard === "boolean") out.turnCard = input.turnCard;
  if (typeof input.readAloud === "boolean") out.readAloud = input.readAloud;
  // The look of character sheets on their screen: "" the standard sheet (Ledger), or "herald".
  if (["", "herald"].includes(input.sheetStyle)) out.sheetStyle = input.sheetStyle;
  // Their own table theme (Settings > Themes): "" follows the table, "default" the Maelstrom theme, else a theme's id.
  if (typeof input.themeOverride === "string" && /^[a-z-]{0,32}$/.test(input.themeOverride)) out.themeOverride = input.themeOverride;
  // Accessibility: their text size (0.85 to 1.5), less motion (follow their device, on, off), the colour-blind-safe palette.
  if (input.textSize !== undefined && Number.isFinite(Number(input.textSize))) out.textSize = Math.round(clamp(input.textSize, 0.85, 1.5, 1) * 100) / 100;
  if (["system", "on", "off"].includes(input.reduceMotion)) out.reduceMotion = input.reduceMotion;
  if (typeof input.colorSafe === "boolean") out.colorSafe = input.colorSafe;
  // This person's own choices over the table's (token effects, dice in chat, the tower's look); null: the table's.
  if (["", "full", "icons", "off"].includes(input.tokenEffectsLocal)) out.tokenEffectsLocal = input.tokenEffectsLocal;
  if (typeof input.diceInChatLocal === "boolean" || input.diceInChatLocal === null) out.diceInChatLocal = input.diceInChatLocal;
  if (typeof input.towerExternalLocal === "boolean" || input.towerExternalLocal === null) out.towerExternalLocal = input.towerExternalLocal;
  // Theater Stage personal overrides: show, dim, or hide on this seat; auto-tuck map window override.
  if (["", "show", "dim", "hide"].includes(input.stageDisplayLocal)) out.stageDisplayLocal = input.stageDisplayLocal;
  if (["", "yes", "no"].includes(input.stageAutoHideMapLocal)) out.stageAutoHideMapLocal = input.stageAutoHideMapLocal;
  if (input.volume !== undefined) out.volume = clamp(input.volume, 0, 1, 0.7);
  if (input.tray !== undefined) out.tray = clamp(input.tray, 0.6, 1.6, 1);
  if (input.roll !== undefined) out.roll = clamp(input.roll, 0.5, 2.5, 1);
  // Their layout and interface settings (each screen's "kraken-" settings: windows, sidebar, chat size, UI scale,
  // map toolbar...), so they follow the person to the app or any browser. null takes one away.
  // The GM's Getting started checklist, per campaign id: the steps done (short ids) and the card closed (true) or
  // shown again (false). null takes a campaign's away; at most 100 campaigns, the newest kept.
  if (input.firstRun && typeof input.firstRun === "object") {
    const runs = { ...(out.firstRun ?? {}) };
    for (const [rawId, value] of Object.entries(input.firstRun)) {
      const id = String(rawId).replace(/[\u0000-\u001f]/g, "").trim().slice(0, 80);
      if (!id) continue;
      if (value === null) delete runs[id];
      else if (value && typeof value === "object") {
        const done = [...new Set((Array.isArray(value.done) ? value.done : []).filter((step) => typeof step === "string" && /^[a-z]{1,20}$/.test(step)))].slice(0, 20);
        runs[id] = { done, ...(typeof value.hidden === "boolean" ? { hidden: value.hidden } : {}) };
      }
    }
    const ids = Object.keys(runs);
    for (const id of ids.slice(0, Math.max(0, ids.length - 100))) delete runs[id];
    out.firstRun = runs;
  }
  // The GM's module sets (FG's module export and import): a name -> the game it is for, the books active in it and
  // those shared with the players. null takes a set away.
  if (input.moduleSets && typeof input.moduleSets === "object") {
    const sets = { ...(out.moduleSets ?? {}) };
    const ids = (list) => (Array.isArray(list) ? list : []).map((item) => String(item).slice(0, 200)).filter(Boolean).slice(0, 500);
    for (const [rawName, value] of Object.entries(input.moduleSets)) {
      const name = String(rawName).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 60);
      if (!name) continue;
      if (value === null) delete sets[name];
      else if (value && typeof value === "object") sets[name] = { ruleset: String(value.ruleset ?? "").slice(0, 60), active: ids(value.active), shared: ids(value.shared) };
    }
    if (Object.keys(sets).length <= 100) out.moduleSets = sets;
  }
  if (input.ui && typeof input.ui === "object") {
    const ui = { ...(out.ui ?? {}) };
    for (const [name, value] of Object.entries(input.ui)) {
      if (!/^kraken-[\w:.\-%]{1,110}$/.test(name) || /^kraken-(signin:|recent-games|chat-draft|dice$)/.test(name)) continue;
      if (value === null) delete ui[name];
      else if (typeof value === "string" && value.length <= 20000) ui[name] = value;
    }
    // At most 300 settings and about 400 KB a person: the newest kept.
    const names = Object.keys(ui);
    let start = Math.max(0, names.length - 300);
    for (let i = 0; i < start; i += 1) delete ui[names[i]];
    // Track exact JSON serialized length incrementally (O(N)): `{}` (2) + entry lengths + (remaining - 1) commas.
    let total = 0;
    const lengths = [];
    for (let i = start; i < names.length; i += 1) {
      const k = names[i];
      const len = JSON.stringify(k).length + 1 + JSON.stringify(ui[k]).length;
      lengths.push(len);
      total += len;
    }
    let drop = 0;
    let remaining = lengths.length;
    while (remaining > 0 && 1 + total + remaining > 400000) {
      delete ui[names[start + drop]];
      total -= lengths[drop];
      drop += 1;
      remaining -= 1;
    }
    out.ui = ui;
  }
  return out;
}

function createPrefsStore(file, lookOf) {
  /** @type {Map<string, object>} */
  const people = new Map();
  // A missing file is a first start; one that cannot be read falls back to .bak if intact,
  // else is kept (a copy beside it) and never written over.
  let damaged = false;
  const loadPrefsFrom = (candidate) => {
    const parsed = JSON.parse(fs.readFileSync(candidate, "utf8"));
    if (!parsed || typeof parsed !== "object" || typeof parsed.people !== "object") throw new Error("invalid prefs");
    for (const [name, prefs] of Object.entries(parsed.people ?? {})) if (key(name)) people.set(key(name), cleanPrefs(prefs, {}, lookOf));
  };
  if (file) {
    try {
      loadPrefsFrom(file);
    } catch (error) {
      if (error?.code !== "ENOENT") {
        let bakOk = false;
        try {
          loadPrefsFrom(`${file}.bak`);
          bakOk = true;
          console.warn(`prefs: ${file} was damaged; recovered from ${path.basename(file)}.bak`);
        } catch {
          bakOk = false;
        }
        if (!bakOk) {
          damaged = true;
          console.error(`prefs: ${file} could not be read; players' preferences are not saved until it is fixed or removed`);
          try {
            fs.copyFileSync(file, `${file}.damaged-${Date.now()}`);
          } catch {
            /* the original stays where it is */
          }
        }
      }
    }
  }
  const save = () => {
    if (!file || damaged) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.tmp`;
    const payload = JSON.stringify({ people: Object.fromEntries(people) });
    try {
      const fd = fs.openSync(temp, "w");
      try {
        fs.writeFileSync(fd, payload);
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
      if (fs.existsSync(file)) {
        try {
          const check = JSON.parse(fs.readFileSync(file, "utf8"));
          if (check && typeof check.people === "object") fs.copyFileSync(file, `${file}.bak`);
        } catch {
          /* keep last valid .bak */
        }
      }
      fs.renameSync(temp, file);
    } catch (error) {
      try { if (fs.existsSync(temp)) fs.rmSync(temp, { force: true }); } catch { /* ignore */ }
      throw error;
    }
  };
  return {
    get: (name) => people.get(key(name)) ?? {},
    set(name, patch) {
      const id = key(name);
      if (!id) throw new Error("Whose settings?");
      if (!people.has(id) && people.size >= MAX_PEOPLE) throw new Error("Too many people's settings are kept.");
      const next = cleanPrefs(patch, people.get(id), lookOf);
      people.set(id, next);
      save();
      return next;
    },
    remove(name) {
      if (people.delete(key(name))) save();
    },
  };
}

module.exports = { createPrefsStore, cleanPrefs };
