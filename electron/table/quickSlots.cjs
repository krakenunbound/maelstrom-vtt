const { text } = require("./values.cjs");

function createQuickSlots({ saved, clearKey }) {
  // Each seat's quick slots (by name; the GM's as "@gm"): what they keep at
  // hand to open again with a click: a book (at a page), a picture or map,
  // a character sheet.
  // Twelve, one for each function key (F1-F12).
  // Four pages of twelve (the bar shows one page; F1-F12 use it).
  const SLOTS = 48;
  const cleanSlot = (raw) => {
    if (!raw || typeof raw !== "object") return null;
    const label = text(raw.label, "").slice(0, 80);
    if (raw.kind === "book" && typeof raw.book === "string") return { kind: "book", book: raw.book.slice(0, 200), page: text(raw.page, "").slice(0, 120), label: label || raw.book.slice(0, 80) };
    if (raw.kind === "picture" && typeof raw.book === "string" && typeof raw.file === "string") return { kind: "picture", book: raw.book.slice(0, 200), file: raw.file.slice(0, 300), label: label || "Picture" };
    if (raw.kind === "sheet" && typeof raw.record === "string") return { kind: "sheet", record: raw.record.slice(0, 80), label: label || "Character" };
    if (raw.kind === "note" && typeof raw.record === "string") return { kind: "note", record: raw.record.slice(0, 80), label: label || "Note" };
    if (raw.kind === "record" && typeof raw.record === "string") return { kind: "record", record: raw.record.slice(0, 160), label: label || "Record" };
    if (raw.kind === "sound" && typeof raw.sound === "string" && ["oneshots", "sfx", "ambience", "music"].includes(raw.soundKind)) return { kind: "sound", sound: raw.sound.slice(0, 300), soundKind: raw.soundKind, label: label || "Sound" };
    // Dice held in the hand (FG's: right-click a die, pick how many, drop them on a slot): a formula.
    if (raw.kind === "dice" && typeof raw.formula === "string" && /^[\dd%f+\-khl!xrocs<>= ]{1,60}$/i.test(raw.formula.trim())) return { kind: "dice", formula: raw.formula.trim(), label: label || raw.formula.trim() };
    // A chat command or multi-line macro kept to run again (supports newline-separated commands & @selected/@target).
    if (raw.kind === "macro" && typeof raw.text === "string" && raw.text.trim()) return { kind: "macro", text: raw.text.trim().slice(0, 1000), label: label || raw.text.trim().split(/\r?\n/)[0].slice(0, 80) };
    // A window of the desktop (Cards, Notes, the party sheet...), opened again with a click.
    if (raw.kind === "window" && typeof raw.window === "string" && /^[a-z0-9:_-]{1,40}$/i.test(raw.window)) return { kind: "window", window: raw.window, title: text(raw.title, "").slice(0, 80) || label || raw.window, ...(typeof raw.payload === "string" && raw.payload ? { payload: raw.payload.slice(0, 160) } : {}), label: label || text(raw.title, "").slice(0, 80) || raw.window };
    // A map (the map window's pin): its adventure and scene, back on the table with a click (the GM's).
    if (raw.kind === "scene" && typeof raw.adventure === "string" && raw.adventure.trim() && typeof raw.scene === "string" && raw.scene.trim()) return { kind: "scene", adventure: raw.adventure.slice(0, 200), scene: raw.scene.slice(0, 120), label: label || "Map" };
    return null;
  };
  const cleanSlots = (list) => Array.from({ length: SLOTS }, (_, index) => (Array.isArray(list) ? cleanSlot(list[index]) : null));
  const quickSlots = new Map(Object.entries(saved.quickSlots && typeof saved.quickSlots === "object" ? saved.quickSlots : {}).map(([key, list]) => [key, cleanSlots(list)]));
  const slotsFor = (client) => quickSlots.get(clearKey(client)) ?? cleanSlots([]);

  return { cleanSlot, cleanSlots, quickSlots, slotsFor };
}

module.exports = { createQuickSlots };
