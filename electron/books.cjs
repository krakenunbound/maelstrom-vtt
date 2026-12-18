const fs = require("fs");
const path = require("path");
const { strFromU8 } = require("fflate");
const { DOMParser } = require("@xmldom/xmldom");
const { readModule, modulePicture } = require("./importers/fgModule.cjs");
const packs = require("./packs.cjs");

// The GM's books, as FG's Library: the Fantasy Grounds modules on this
// computer (the GM's own, read in place, never copied or shipped). A module
// with a reference manual is a book to read: its chapters, sections and pages
// (FG's refmanualindex and refmanualdata), with pictures and links; its
// pictures and maps are FG's Images & Maps. Players read only what the GM
// shares (the table server decides).
//
// The list is cached by file, size and time, so the folder is read in full
// once (about 5 s for 13 GB) and then only what changed.

const PICTURES = /\.(png|webp|jpe?g|gif)$/i;

// Which FG rulesets' modules fit a Kraken campaign's ruleset: the ruleset
// decides the books. A module for "Any" (or CoreRPG, or none named) fits every
// campaign; Worldbuilding (no rules) takes those, and the books of games
// Kraken has no rules for yet (Pathfinder, Savage Worlds...: their pages, story and
// maps), never the books of another of Kraken's games.
const FG_RULESETS = {
  "Castles & Crusades": ["SiegeCore", "CnCRPG"],
  // FG's 5E ruleset's modules (the SRD 5.2.1's player book, bestiary, magic
  // items), Kraken's own SRD 5.2.1 books among them (games/srd-5e: ruleset 5E).
  "D&D 5E": ["5E"],
  // The 3.5E ruleset's modules (FG's own and the GM's, Kraken35E's too).
  "D&D 3.5E": ["3.5E", "Kraken35E", "d20"],
  // FG's AD&D 2E ruleset's modules (the GM's B-series, Greyhawk, pregens).
  "AD&D 2E": ["2E"],
  // FG's Mongoose Traveller 2E ruleset's modules.
  Traveller: ["MGT2"],
  // Kraken's own games, with their books shipped in the app (games/modules).
  "Descending Darkness": ["Descending Darkness", "DD"],
  "Apeira Astra": ["Apeira Astra"],
  // Cairn Second Edition (CC BY-SA 4.0), its books shipped in the app (games/modules).
  Cairn: ["Cairn"],
  // Ironsworn (with Delve) and Ironsworn: Starforged (their CC BY 4.0 parts), shipped in the app (games/modules).
  Ironsworn: ["Ironsworn"],
  Starforged: ["Starforged"],
  // Basic Fantasy RPG 4th Edition (CC BY-SA 4.0), its books shipped in the app.
  "Basic Fantasy": ["Basic Fantasy"],
  // Fate Core and Fate Accelerated (CC BY 3.0), their books shipped in the app
  // (games/modules): each its own book, the toolkit and the scenario ("Fate") both.
  "Fate Core": ["Fate Core", "Fate"],
  "Fate Accelerated": ["Fate Accelerated", "Fate"],
  // Forged in the Dark (the Blades in the Dark SRD, CC BY 3.0), its books shipped in the app.
  "Forged in the Dark": ["Forged in the Dark"],
  Worldbuilding: [],
};
const ANY = new Set(["", "any", "corerpg"]);
const PLAYED = new Set(Object.entries(FG_RULESETS).flatMap(([name, fg]) => (name === "Worldbuilding" ? [] : [name, ...fg])).map((name) => name.toLowerCase()));
// A game defined by a pack (shared/packgame) is played: its books are its own, not Worldbuilding's.
function playedName(name) {
  const lower = String(name ?? "").toLowerCase();
  if (PLAYED.has(lower)) return true;
  try {
    return require("../shared/rulesets/registry.mjs").packGames().some((game) => game.name.toLowerCase() === lower);
  } catch {
    return false;
  }
}
function acceptedByPackGame(ruleset, candidate) {
  if (!candidate) return false;
  try {
    const game = require("../shared/rulesets/registry.mjs").rulesetNamed(String(ruleset ?? ""))?.packGame;
    const list = game?.acceptFrom;
    if (!Array.isArray(list) || !list.length) return false;
    const lower = String(candidate).toLowerCase();
    return list.some((name) => String(name).toLowerCase() === lower);
  } catch {
    return false;
  }
}
function fitsRuleset(info, ruleset) {
  // A Kraken pack says which Kraken ruleset it is for.
  // (A pack made before Kraken played its game names the game as FG did: "2E".)
  if (info?.kraken) {
    return (
      info.kraken === "Any" ||
      info.kraken === ruleset ||
      acceptedByPackGame(ruleset, info.kraken) ||
      (FG_RULESETS[ruleset] ?? []).some((name) => name.toLowerCase() === info.kraken.toLowerCase()) ||
      (ruleset === "Worldbuilding" && !playedName(info.kraken) && !playedName(info.ruleset))
    );
  }
  if (ruleset === "Worldbuilding") {
    const theirs = String(info.ruleset ?? "").toLowerCase();
    return ANY.has(theirs) || !PLAYED.has(theirs);
  }
  const wanted = FG_RULESETS[ruleset] ?? [String(ruleset ?? "")];
  const theirs = String(info.ruleset ?? "").toLowerCase();
  return ANY.has(theirs) || acceptedByPackGame(ruleset, info.ruleset) || wanted.some((name) => name.toLowerCase() === theirs);
}

// An adventure (a module, a one-shot, a scenario) is the GM's alone: it is
// never opened to the players as a book; the GM shows them its pictures and
// maps, one at a time. Of the other books, a players' book (a Player's
// Handbook, a player's guide, gear and characters) starts open to the players
// when made active; the GM's (monsters, the GM's guide) starts closed, and
// the GM may open it.
function isAdventure(info) {
  if (info.players === true) return false;
  const words = `${info.title} ${info.category}`;
  if (/player'?s'? (guide|handbook)|\bpreg(?:en|enerated)\b/i.test(words)) return false;
  // Where the shelf files it (a pack says, else shared/packs/organize.mjs works it out from its category and
  // title, and only then from story entries): a rules book with story entries (2E's Complete handbooks, a
  // DM's guide) is still a book.
  const { organize } = require("../shared/packs/organize.mjs");
  return organize(info).kind === "adventure";
}
const GM_ONLY = /monster|bestiary|creature|codex|keeper|dungeon ?master|\bdm\b|\bgm\b|game ?master|\badventures?\b|module|encounter|scenario|campaign|one-shot|treasure|developer/i;
const PLAYERS = /player|handbook|adventurer|backpack|common room|character|pregen/i;
function forPlayers(info) {
  // A pack that says (one exported from a campaign): as it says.
  if (typeof info.players === "boolean") return info.players;
  const words = `${info.title} ${info.category}`;
  if (/\bpreg(?:en|enerated)\b/i.test(words)) return true;
  const guide = /player'?s'? (guide|handbook|reference|core)/i.test(words);
  return guide || (PLAYERS.test(words) && !GM_ONLY.test(words));
}

function elements(node) {
  const out = [];
  for (let child = node.firstChild; child; child = child.nextSibling) if (child.nodeType === 1) out.push(child);
  return out;
}

function parse(text) {
  const doc = new DOMParser({ errorHandler: { warning: () => undefined, error: () => undefined, fatalError: () => undefined } }).parseFromString(text.replace(/^﻿/, ""), "text/xml");
  return doc?.documentElement ?? null;
}

// Whether a pack has a page to read: a page record, or a page kept inside its contents (read once: the shelf
// keeps the answer with the rest of its description).
// A book's chapters from its contents record: data.chapters, or (B3, A4...) inside the one <category> FG wraps
// the whole contents in (refmanualindex > category > chapters).
function chaptersOf(data) {
  if (data?.chapters && typeof data.chapters === "object") return data.chapters;
  const wrapped = data?.category?.chapters;
  return wrapped && typeof wrapped === "object" ? wrapped : {};
}

function packHasPages(file) {
  try {
    const records = JSON.parse(Buffer.from(packs.readEntries(file, (name) => name === "records.json")["records.json"]).toString("utf8"));
    if (records.some((record) => record.type === "refpage")) return true;
    const index = records.find((record) => record.type === "refindex");
    return Object.values(chaptersOf(index?.data)).some((chapter) => {
      const hasEntry = (pages) => Object.values(pages ?? {}).some((page) => page?.blocks || typeof page?.text === "string" || page?.listlink);
      return hasEntry(chapter?.refpages) || Object.values(chapter?.subchapters ?? {}).some((section) => hasEntry(section?.refpages));
    });
  } catch {
    return true;
  }
}

// Every media file a book holds, each with its kind by how the book uses it: a map record's picture is a Map, a
// creature's or an encounter's token a Token, a portrait a Portrait, a handout a Handout, another picture record an
// Image; sounds, music and video by their type; anything else by its folder's words, else Images or Other.
const MEDIA = /\.(webm|mp4|ogg|mp3|wav|m4a)$/i;
const AUDIO = /\.(ogg|mp3|wav|m4a)$/i;
function mediaOf(book) {
  const files = (book.module.images ?? []).filter((name) => PICTURES.test(name) || MEDIA.test(name));
  const own = new Map(files.map((name) => [name.toLowerCase(), name]));
  const kind = new Map();
  const mark = (reference, as, strong = true) => {
    const name = own.get(String(reference ?? "").split("@")[0].replace(/^\/+/, "").replaceAll("\\", "/").toLowerCase());
    if (name && (strong || !kind.has(name))) kind.set(name, as);
  };
  for (const record of book.records.values()) {
    const data = record.data ?? {};
    if (record.type === "image") {
      // A grid or walls make a map; else the words, a handout's first ("Handouts - Scenes (Map Adventurer)").
      const words = `${data.fgCategory ?? ""} ${record.name}`;
      const played = data.image?.grid === "on" || /occluder/.test(JSON.stringify(data.image ?? {}).slice(0, 20000));
      const as = played ? "Maps" : /handouts?/i.test(words) ? "Handouts" : /\bmaps?\b/i.test(words) ? "Maps" : "Images";
      const bitmap = bitmapIn(data.image);
      if (bitmap) mark(bitmap, as, as === "Maps");
      continue;
    }
    // Tokens and portraits wherever a record names them (a creature, an encounter's creatures, a character).
    const text = JSON.stringify(data);
    for (const hit of text.matchAll(/"(token|token3d)"\s*:\s*"([^"]+)"/g)) mark(hit[2], "Tokens");
    // A creature's or character's picture is its portrait; an item's (or anything else's) picture is an image.
    const portrait = /^(npc|charsheet|character|pregencharsheet|encounter|battle)$/.test(record.type) ? "Portraits" : "Images";
    for (const hit of text.matchAll(/"(picture|portrait)"\s*:\s*"([^"]+)"/g)) mark(hit[2], portrait, false);
  }
  const byFolder = (name) => {
    const words = name.toLowerCase();
    if (AUDIO.test(name)) return /\bmusic\b|\/music\//.test(words) ? "Music" : "Sounds";
    if (/\.(webm|mp4)$/i.test(name)) return /maps?\//.test(words) ? "Maps" : "Video";
    if (/(^|\/)maps?\//.test(words) || /battle ?maps?/.test(words)) return "Maps";
    if (/(^|\/)tokens?\//.test(words) || /pogs?\//.test(words)) return "Tokens";
    if (/(^|\/)portraits?\//.test(words)) return "Portraits";
    if (/handouts?/.test(words)) return "Handouts";
    if (/^thumbnail\.|(^|\/)cover\./.test(words)) return "Covers";
    return "Images";
  };
  return files.map((file) => ({ file, kind: kind.get(file) ?? byFolder(file) }));
}

// A book's contents record (its chapters, sections and pages).
const indexOf = (book) => [...book.records.values()].find((record) => record.type === "refindex" && String(record.data?.fgPath ?? record.id ?? "").includes("reference.refmanualindex"));

// A pack with no cover of its own: the picture whose name says cover, title or front, else its first picture.
function coverAmong(pictures) {
  const list = (Array.isArray(pictures) ? pictures : []).map(String).filter((name) => /\.(png|webp|jpe?g)$/i.test(name));
  return list.find((name) => /(^|[\/_ -])(thumbnail|cover|title|front)[^\/]*$/i.test(name)) ?? list[0] ?? "";
}

// A pack's game.json (or ruleset.json), read whole; none, or one that does not parse: nothing.
function gameIn(file) {
  try {
    const entries = packs.readEntries(file, ["game.json", "ruleset.json"]);
    const raw = entries["game.json"] ?? entries["ruleset.json"];
    if (!raw) return {};
    const game = JSON.parse(strFromU8(raw));
    return game && typeof game === "object" && typeof game.name === "string" ? { game } : {};
  } catch {
    return {};
  }
}

// What a module is, from its definition.xml (and whether it has a book); a
// Kraken pack, from its own description.
const DESCRIBED = 10;
function describe(file) {
  if (packs.isPack(file)) {
    const manifest = packs.readManifest(file);
    return {
      id: path.basename(file).slice(0, -packs.EXTENSION.length),
      name: String(manifest.name ?? ""),
      title: String(manifest.title || manifest.name || ""),
      category: String(manifest.category || "Other"),
      ruleset: String(manifest.from?.ruleset ?? ""),
      kraken: String(manifest.ruleset || "Any"),
      author: String(manifest.author ?? ""),
      // A book only when it has pages to read (a module that says it has a book, with empty contents, has none).
      hasBook: Boolean(manifest.hasBook) && (manifest.contents ? Number(manifest.contents.pages) > 0 || packHasPages(file) : packHasPages(file)),
      hasStory: manifest.hasStory !== undefined ? Boolean(manifest.hasStory) : packHasStory(file),
      // Its picture in the lists: the pack's thumbnail, else its cover, else the picture most like a cover.
      cover: String(manifest.thumbnail || manifest.cover || coverAmong(manifest.pictures) || ""),
      // Where it is filed (format 3; shared/packs/organize.mjs works it out for older packs): its kind, group in it,
      // order in the group, and the pack it is a part of.
      ...(typeof manifest.kind === "string" ? { kind: manifest.kind } : {}),
      ...(typeof manifest.group === "string" ? { group: manifest.group } : {}),
      ...(typeof manifest.order === "string" || typeof manifest.order === "number" ? { order: String(manifest.order) } : {}),
      ...(typeof manifest.parent === "string" ? { parent: manifest.parent } : {}),
      // The world's calendar it brings (shared/calendars.mjs settingCalendar).
      calendar: typeof manifest.calendar === "string" ? manifest.calendar : "",
      // The game it defines (docs/pack-games.md): a rules book that teaches Maelstrom a game carries a game.json.
      ...gameIn(file),
      // Made from a PDF (its battles' spots are about where a room is, not exact): placed onto the map's floor.
      ...(manifest.from?.kind === "pdf" ? { fromPdf: true } : {}),
      // Made from a Foundry module: what its importer could not bring over (foundryModule.cjs report).
      ...(manifest.from?.kind === "foundry-module" && manifest.from.report ? { foundryReport: manifest.from.report } : {}),
      // Made from an FG module: self-healing & conversion diagnostics (fgSanitizer.cjs report).
      ...(manifest.from?.kind === "fg-module" && manifest.from.report ? { fgReport: manifest.from.report } : {}),
      // Whether the players may read it, when the pack says (exported from a campaign).
      ...(typeof manifest.forPlayers === "boolean" ? { players: manifest.forPlayers } : {}),
      // Built-in documentation books that auto-load in every ruleset unless deactivated by the GM.
      ...(manifest.autoLoad ? { autoLoad: true } : {}),
      pack: true,
    };
  }
  const stat = fs.statSync(file);
  let get;
  if (stat.isDirectory()) {
    const entries = fs.readdirSync(file);
    const byLower = new Map(entries.map((entry) => [entry.toLowerCase(), entry]));
    get = (name) => {
      const exact = path.join(file, name);
      if (fs.existsSync(exact) && fs.statSync(exact).isFile()) return fs.readFileSync(exact);
      const hit = byLower.get(String(name).toLowerCase());
      if (hit) {
        const resolved = path.join(file, hit);
        if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) return fs.readFileSync(resolved);
      }
      return null;
    };
  } else {
    const zip = packs.readEntries(file, (name) => /^(definition|db|client)\.xml$|^thumbnail\.(png|jpg|webp)$/i.test(name));
    const byLower = new Map(Object.entries(zip).map(([k, v]) => [k.toLowerCase(), v]));
    get = (name) => zip[name] ?? byLower.get(String(name).toLowerCase()) ?? null;
  }
  const definition = get("definition.xml");
  if (!definition) return null;
  const defText = strFromU8(definition);
  const root = parse(defText) ?? parse(require("./importers/fgSanitizer.cjs").sanitizeXml(defText).xml);
  if (!root) return null;
  const field = (tag) => (elements(root).find((node) => node.tagName === tag)?.textContent ?? "").trim();
  const name = field("name") || path.basename(file, ".mod");
  const hasBook = ["db.xml", "client.xml"].some((part) => {
    const bytes = get(part);
    return bytes ? strFromU8(bytes).includes("<refmanualindex") : false;
  });
  // Story entries (FG's encounter records): the module is an adventure, whatever its name.
  const hasStory = ["db.xml", "client.xml"].some((part) => {
    const bytes = get(part);
    return bytes ? /<encounter[\s>]/.test(strFromU8(bytes)) : false;
  });
  const cover = ["thumbnail.png", "thumbnail.jpg", "thumbnail.webp"].find((item) => get(item)) ?? "";
  return {
    id: path.basename(file).replace(/\.mod$/i, ""),
    name,
    title: field("displayname") || name,
    category: field("category") || "Other",
    ruleset: field("ruleset"),
    author: field("author"),
    hasBook,
    hasStory,
    cover,
  };
}
// A pack made before packs said so: whether its records hold story entries.
function packHasStory(file) {
  try {
    return packs.readPack(file).records.some((record) => record.type === "encounter");
  } catch {
    return false;
  }
}

// FG's formatted text, as HTML Kraken shows: only these tags, text escaped,
// and links turned into Kraken's own (a page, a picture, or plain text).
const TAGS = { p: "p", b: "b", strong: "b", i: "i", em: "i", u: "u", h: "h3", list: "ul", li: "li", table: "table", tr: "tr", td: "td", th: "th", frame: "blockquote", linklist: "ul", listlink: "ul", sup: "sup", sub: "sub", code: "code", pre: "pre" };
const escape = (text) => String(text).replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]);

// A book's text that carries a superscript, subscript or line break as
// typed text ("Quarterstaff<sup>2</sup>", escaped in the module) or FG's
// standalone carriage return (&#13;): shown as one, as the book meant.
const typeset = (escaped) =>
  escaped
    .replace(/&lt;(\/?)(sup|sub)&gt;/gi, (_, close, tag) => `<${close}${tag.toLowerCase()}>`)
    .replace(/&lt;br\s*\/?&gt;/gi, "<br>")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "<br>");
// Where on a map a link opens: the middle of the spots (FG's, from the picture's centre, y down) and
// how far they spread, as "x,y,r" (data-at), so the map opens on that lair, not the whole picture.
function aroundOf(spots) {
  if (!spots?.length) return "";
  const x = spots.reduce((sum, [px]) => sum + px, 0) / spots.length;
  const y = spots.reduce((sum, [, py]) => sum + py, 0) / spots.length;
  const r = Math.max(...spots.map(([px, py]) => Math.hypot(px - x, py - y)));
  return `${Math.round(x)},${Math.round(y)},${Math.round(r)}`;
}
// found: an array that takes the maps the text's encounters stand on (the page's map, see page()).
// FG 5E's equipment table windows, by link class: the Items list's type each shows.
const EQUIPMENT_TABLES = {
  reference_armortable: "Armor & Shields",
  reference_weapontable: "Weapons",
  reference_adventuringgeartable: "Adventuring Gear",
  reference_mountsandotheranimalstable: "Mounts & Vehicles",
  reference_waterbornevehiclestable: "Mounts & Vehicles",
};
function toHtml(formatted, resolve, found = null) {
  const root = parse(`<root>${formatted ?? ""}</root>`);
  const maps = new Set(); // an encounter's map, linked once
  if (!root) return `<p>${escape(formatted ?? "")}</p>`;
  const walk = (node) => {
    let out = "";
    for (let child = node.firstChild; child; child = child.nextSibling) {
      if (child.nodeType === 3 || child.nodeType === 4) out += typeset(escape(child.nodeValue));
      if (child.nodeType !== 1) continue;
      const tag = child.tagName;
      if (tag === "br") {
        out += "<br>";
        continue;
      }
      if (tag === "link") {
        const linkClass = child.getAttribute("class") || "";
        const recordname = child.getAttribute("recordname") || "";
        const text = walk(child) || "Link";
        // FG's sound links (Syrinscape's: ss|id|mood or element|type|name): a
        // sound of Kraken's own plays from them (matched by kind and name, or
        // the one the GM drops on it); FG's "Sound: Context" has no use here.
        if (linkClass === "soundplay") {
          const [, , type = "", subtype = "", ...name] = recordname.split("|");
          const kind = type === "mood" ? "ambience" : subtype === "music" ? "music" : type === "oneshot" ? "oneshots" : "sfx";
          out += `<a class="book-link sound" data-sound-key="${escape(recordname || text)}" data-sound-kind="${kind}" data-sound-name="${escape(name.join("|") || text)}">${text}</a>`;
          continue;
        }
        // A web link (FG's url class): the browser opens it (http and https only).
        if (linkClass === "url") {
          if (/^https?:\/\//i.test(recordname)) out += `<a class="book-link url" href="${escape(recordname)}" target="_blank" rel="noopener noreferrer">${text}</a>`;
          else out += `<span class="book-link dead" data-kind="url">${text}</span>`;
          continue;
        }
        // FG's "Sound: Context" (a Syrinscape context) has no use here: left out, not shown as a dead link.
        if (linkClass === "sound_context") continue;
        // A Maelstrom link dropped on a page (a note, a picture, a sound...): the page opens it as it was dropped.
        if (linkClass === "kraken" && recordname.startsWith("kraken:")) {
          // A sound is drawn as one: its speaker, its name, the sound links' colour (Books.tsx marks it playing).
          let soundId = "";
          try {
            const link = JSON.parse(decodeURIComponent(recordname.slice(7)));
            if (link?.kind === "sound" && link.sound) soundId = String(link.sound);
          } catch {
            /* not a link we can read: a plain link */
          }
          out += soundId ? `<a class="book-link kraken kraken-sound" data-kraken="${escape(recordname)}" data-sound-id="${escape(soundId)}">${text}</a>` : `<a class="book-link kraken" data-kraken="${escape(recordname)}">${text}</a>`;
          continue;
        }
        // FG 5E's equipment tables (the Armor Table, Weapons Table...): every item of that kind in the active books,
        // as the Items list shows them, by type.
        // FG 5E's spell list by class (reference.spelllists.cleric): the Spells list, that class's.
        const spellClass = linkClass === "reference_colindex" ? /\.spelllists\.([^.@]+)/.exec(recordname)?.[1] : "";
        if (spellClass) {
          const cap = spellClass.charAt(0).toUpperCase() + spellClass.slice(1);
          out += `<a class="book-link itemlist" draggable="true" data-kind="spell" data-spells="${escape(cap)}" title="Open ${escape(cap)} spells · Drag to a Note or Quick Slot">${text}</a>`;
          continue;
        }
        const itemTable = EQUIPMENT_TABLES[linkClass];
        if (itemTable) {
          out += `<a class="book-link itemlist" draggable="true" data-kind="item" data-items="${escape(itemTable)}" title="Open ${escape(itemTable)} · Drag to a Note or Quick Slot">${text}</a>`;
          continue;
        }
        // Not found where it says: the book's own page of that name (a conversion that kept the pages, not the story).
        const target = resolve(linkClass, recordname) ?? resolve.byTitle?.(text.replace(/<[^>]+>/g, "").replace(/^\s*[A-Za-z ]+:\s+(?=\S)/, "").trim());
        if (target?.page) out += `<a class="book-link page" draggable="true" data-kind="page" data-book="${escape(target.book)}" data-page="${escape(target.page)}" title="Open page · Drag to a Note or Quick Slot">${text}</a>`;
        else if (target?.file) out += `<a class="book-link picture" draggable="true" data-kind="picture" data-book="${escape(target.book)}" data-file="${escape(target.file)}" data-name="${escape(target.name)}" title="Open image · Drag to a Note or Quick Slot">${text}</a>`;
        else if (target?.record) {
          const kindRaw = String(target.type || linkClass || "record").toLowerCase();
          const normKind = kindRaw === "tables" ? "table" : kindRaw === "treasureparcels" ? "treasureparcel" : kindRaw.startsWith("reference_") ? (kindRaw.includes("spell") ? "spell" : kindRaw.includes("item") || kindRaw.includes("weapon") || kindRaw.includes("armor") || kindRaw.includes("equipment") ? "item" : kindRaw.includes("npc") ? "npc" : kindRaw.includes("class") ? "class" : kindRaw.includes("race") ? "race" : kindRaw.includes("skill") || kindRaw.includes("prof") ? "skill" : "record") : kindRaw;
          out += `<a class="book-link record" draggable="true" data-book="${escape(target.book)}" data-record="${escape(target.record)}" data-kind="${escape(normKind)}" data-name="${escape(target.name)}" title="Open ${escape(target.name)} · Drag to a Note or Quick Slot">${text}</a>`;
          // An encounter on a map: the map, beside it (the book keeps one map for many rooms; the page names it).
          const map = target.map;
          if (map) found?.push(map);
          if (map && !maps.has(map.file) && !String(formatted).includes(`"${map.path.split("@")[0]}@`)) {
            maps.add(map.file);
            const at = aroundOf(map.spots);
            out += `<a class="book-link picture encounter-map" draggable="true" data-kind="picture" data-book="${escape(map.book)}" data-file="${escape(map.file)}" data-name="${escape(map.name)}"${at ? ` data-at="${at}"` : ""} title="Open map · Drag to a Note or Quick Slot"><b>Map: </b>${escape(map.name)}</a>`;
          }
        }
        else {
          // A link into another book ("...@Mystara - The Known World") opens once that book is active: say so.
          const other = /@(.+)$/.exec(recordname)?.[1]?.trim();
          const why = other && other !== resolve.own ? ` title="In ${escape(other)}: make that book active to open it" data-needs-book="${escape(other)}"` : "";
          out += `<span class="book-link dead" data-kind="${escape(linkClass)}"${why}>${text}</span>`;
        }
        continue;
      }
      if (tag === "frameid") {
        const speaker = walk(child).trim();
        if (speaker) out += `<strong class="frame-speaker">${speaker}</strong>`;
        continue;
      }
      const html = TAGS[tag];
      if (!html) {
        out += walk(child);
        continue;
      }
      const span = tag === "td" && /^\d+$/.test(child.getAttribute("colspan") || "") ? ` colspan="${child.getAttribute("colspan")}"` : "";
      const isLinkList = tag === "linklist" || tag === "listlink";
      const className = tag === "frame" ? ' class="frame"' : isLinkList ? ' class="links"' : "";
      const inner = walk(child);
      out += isLinkList ? `<ul${className}>${inner.replace(/(<a [^]*?<\/a>|<span class="book-link dead"[^>]*>[^]*?<\/span>)/g, "<li>$1</li>")}</ul>` : `<${html}${className}${span}>${inner}</${html}>`;
    }
    return out;
  };
  return walk(root);
}

// The first picture file anywhere under an FG image value (its layers).
function bitmapIn(value) {
  if (!value || typeof value !== "object") return "";
  if (typeof value.bitmap === "string" && PICTURES.test(value.bitmap)) return value.bitmap;
  for (const inner of Object.values(value)) {
    const found = bitmapIn(inner);
    if (found) return found;
  }
  return "";
}

// A book file's size and time (a folder module's: its XML files'), so what is kept of it is read again once it changes.
function fileStamp(file) {
  try {
    const stat = fs.statSync(file);
    if (!stat.isDirectory()) return `${stat.size}|${Math.round(stat.mtimeMs)}`;
    return ["definition.xml", "db.xml", "client.xml"].map((name) => {
      try {
        const inner = fs.statSync(path.join(file, name));
        return `${inner.size}.${Math.round(inner.mtimeMs)}`;
      } catch {
        return "0";
      }
    }).join("|");
  } catch {
    return "";
  }
}
// FG's formatted text as plain words: tags out (inside a word nothing, between words a space), entities read.
const INLINE_TAG = /<\/?(?:b|i|u|strong|em|sup|sub|span)\b[^>]*>/gi;
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
function plainText(formatted) {
  return String(formatted ?? "")
    .replace(INLINE_TAG, "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name) => {
      if (name[0] === "#") {
        const code = name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : Number(name.slice(1));
        return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : " ";
      }
      return ENTITIES[name.toLowerCase()] ?? whole;
    })
    .replace(/\s+/g, " ")
    .trim();
}
// A record's words: every string field read as prose, not its links, pictures, tokens or paths.
const NOT_PROSE = new Set(["fgPath", "fgCategory", "recordname", "class", "token", "picture", "image", "bitmap", "layers", "maplink", "imageref", "listlink", "link", "shortcut", "locked", "isidentified", "dice", "icon", "sound"]);
function proseOf(data) {
  const words = [];
  const walk = (value, depth) => {
    if (depth > 6 || !value || typeof value !== "object") return;
    for (const [key, inner] of Object.entries(value)) {
      // The record's own name is matched as its name.
      if (NOT_PROSE.has(key) || (depth === 0 && key === "name")) continue;
      if (typeof inner === "string") {
        if (!inner.trim() || /\.(png|jpe?g|webp|gif|ogg|mp3|wav|m4a|webm|mp4)$/i.test(inner) || /^[\w.-]+@[^\s]*$/.test(inner)) continue;
        words.push(plainText(inner));
      } else if (typeof inner === "object") walk(inner, depth + 1);
    }
  };
  walk(data, 0);
  return words.filter(Boolean).join(" ");
}
const byOrder = (object) => Object.values(object && typeof object === "object" ? object : {}).sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));

// also: more folders of modules (the books Kraken ships, content/modules).
// packsFolder: the GM's Kraken packs (Documents/Maelstrom VTT/Packs).
// modulesShown false: the modules in \`folder\` (Fantasy Grounds' modules folder) are not books on the shelf, only
// files to make packs from (files()); the shelf is the packs and the books Maelstrom ships.
function createBookShelf({ folder, cache = "", also = [], packsFolder = "", modulesShown = true }) {
  let known = null;
  let every = [];
  const opened = new Map(); // id -> the read book, the last few

  // The folders' own times: a book copied in or taken out changes them, so
  // the shelf reads again (a pack dropped into the packs folder shows at once). The packs folders' game folders
  // too (Packs/D&D 5E): a pack written into one (a module exported from a campaign) changes only its time.
  // The modules folder may be asked for each time (the GM's Fantasy Grounds data folder, changed in Settings).
  const modulesFolder = () => (typeof folder === "function" ? folder() : folder);
  const folders = () => [modulesFolder(), ...also, ...(packsFolder ? [packsFolder] : [])];
  const timeOf = (dir) => {
    try {
      return Math.round(fs.statSync(dir).mtimeMs);
    } catch {
      return 0;
    }
  };
  const MAX_PACK_DEPTH = 8;
  const gameFolders = (dir, depth = 1) => {
    try {
      const out = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isDirectory() || entry.name.startsWith(".") || entry.name === "Wizards") continue;
        const sub = path.join(dir, entry.name);
        out.push(timeOf(sub));
        if (depth < MAX_PACK_DEPTH) out.push(...gameFolders(sub, depth + 1));
      }
      return out;
    } catch {
      return [];
    }
  };
  const stamp = () => [...folders().map(timeOf), ...[...also, ...(packsFolder ? [packsFolder] : [])].flatMap(gameFolders)].join("|");
  let stamped = "";
  let stampedAt = 0;
  function load(forceStamp = false) {
    if (known) {
      const nowMs = Date.now();
      if (!forceStamp && nowMs - stampedAt < 2000) return known;
      const now = stamp();
      stampedAt = nowMs;
      if (now === stamped) return known;
      known = null;
      opened.clear();
    }
    stamped = stamp();
    stampedAt = Date.now();
    let saved = {};
    try {
      saved = cache ? JSON.parse(fs.readFileSync(cache, "utf8")) : {};
    } catch {
      /* first time */
    }
    const next = {};
    const entries = [];
    for (const dir of folders()) {
      try {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) entries.push({ entry, dir });
      } catch {
        /* a folder not there */
      }
    }
    // Packs are kept in a folder per game (Packs/AD&D 2E, Packs/Any..., and the packs Maelstrom ships the same way)
    // and may be organized into nested subfolders (e.g. Rulesets, Adventure Modules/A Series, Supplemental Materials, Tools).
    for (const packsRoot of [...also, ...(packsFolder ? [packsFolder] : [])]) {
      const walk = (dir, depth) => {
        let found = [];
        try {
          found = fs.readdirSync(dir, { withFileTypes: true });
        } catch {
          return;
        }
        for (const entry of found) {
          if (!entry.isDirectory() || entry.name.startsWith(".") || entry.name === "Wizards") continue;
          const sub = path.join(dir, entry.name);
          try {
            for (const inner of fs.readdirSync(sub, { withFileTypes: true })) if (inner.isFile() && /\.kpack$/i.test(inner.name)) entries.push({ entry: inner, dir: sub });
          } catch {
            /* an unreadable subfolder is left out */
          }
          if (depth < MAX_PACK_DEPTH) walk(sub, depth + 1);
        }
      };
      walk(packsRoot, 1);
    }
    for (const { entry, dir } of entries) {
      const file = path.join(dir, entry.name);
      if (!(entry.isFile() && /\.(mod|kpack)$/i.test(entry.name)) && !(entry.isDirectory() && fs.existsSync(path.join(file, "definition.xml")))) continue;
      let stat;
      try {
        stat = fs.statSync(file);
      } catch {
        continue;
      }
      // A folder module (Kraken's own books) changes inside: its XML files' times say so.
      const inner = entry.isDirectory() ? ["definition.xml", "db.xml", "client.xml"].map((name) => (fs.existsSync(path.join(file, name)) ? Math.round(fs.statSync(path.join(file, name)).mtimeMs) : 0)).join(".") : "";
      // DESCRIBED: what a description holds (a new field reads every book again). By its whole path: a pack moved to
      // another folder, or two of one file name in two games' folders, are never taken for each other.
      const key = `${DESCRIBED}|${file}|${stat.size}|${Math.round(stat.mtimeMs)}${inner ? `|${inner}` : ""}`;
      if (saved[key]) {
        next[key] = saved[key];
        continue;
      }
      try {
        const info = describe(file);
        if (info) next[key] = { ...info, file, mtime: stat.mtimeMs };
      } catch {
        /* an unreadable module is left out */
      }
    }
    if (cache) {
      try {
        fs.mkdirSync(path.dirname(cache), { recursive: true });
        fs.writeFileSync(cache, JSON.stringify(next));
      } catch {
        /* the list still works */
      }
    }
    // A book that is both a Kraken pack and an FG module is shown once: the
    // pack, unless the module is newer (the GM changed it since).
    every = Object.values(next);
    const books = new Map();
    const fgFolder = path.resolve(modulesFolder()) + path.sep;
    for (const info of every) {
      if (!modulesShown && !info.pack && path.resolve(info.file).startsWith(fgFolder)) continue;
      const other = books.get(info.name);
      if (!other) books.set(info.name, info);
      else {
        const [pack, module] = info.pack ? [info, other] : [other, info];
        if (pack.pack && !module.pack) books.set(info.name, packs.preferPack(pack.file, module.file) === pack.file ? pack : module);
      }
    }
    known = new Map();
    for (const info of books.values()) {
      let id = info.id;
      if (known.has(id)) {
        const folderTag = path.basename(path.dirname(info.file));
        let candidate = `${folderTag}/${id}`;
        let suffix = 2;
        while (known.has(candidate)) candidate = `${folderTag}/${id}#${suffix++}`;
        id = candidate;
      }
      known.set(id, id === info.id ? info : { ...info, id });
    }
    return known;
  }

  // A book by its id (its file), or by its title or FG name, as the GM says it.
  const info = (id) => {
    const wanted = String(id ?? "");
    const all = load();
    return all.get(wanted) ?? [...all.values()].find((item) => item.title === wanted || item.name === wanted) ?? null;
  };
  // FG names a module by its own name (after "@"); Kraken by its file.
  const byName = (name) => [...load().values()].find((item) => item.name === name || item.id === name) ?? null;

  function read(id) {
    const found = info(id);
    if (!found) throw new Error(`No book "${id}".`);
    if (opened.has(found.id)) {
      // Refresh LRU position on cache hit so active books are never evicted by @* cross-book lookups.
      const hit = opened.get(found.id);
      opened.delete(found.id);
      opened.set(found.id, hit);
      return hit;
    }
    const module = readModule(found.file);
    const records = new Map(module.records.map((record) => [record.data.fgPath, record]));
    const nav = new Map((module.navigation ?? []).map((record) => [record.data?.fgPath, record]).filter(([k]) => Boolean(k)));
    const book = { info: found, module, records, nav, stamp: fileStamp(found.file) };
    opened.set(found.id, book);
    if (opened.size > 24) opened.delete(opened.keys().next().value);
    return book;
  }

  // A record by its FG path: one of its own, or one kept inside another (a
  // 5E book's races in reference.racedata: reference.racedata.dwarf), found
  // under the container's categories too.
  function findRecord(book, fgPath) {
    const getOwn = (key) => book.records.get(key) ?? book.nav?.get(key) ?? null;
    const own = getOwn(fgPath) ?? (/^reference\./.test(fgPath) ? getOwn(fgPath.replace(/^reference\./, "")) : getOwn(`reference.${fgPath}`));
    if (own) return own;
    const [inner, moduleName = book.info.name] = String(fgPath).split("@");
    const parts = inner.split(".");
    for (let cut = parts.length - 1; cut >= 1; cut--) {
      const parentKey = `${parts.slice(0, cut).join(".")}@${moduleName}`;
      const container = getOwn(parentKey) ?? (/^reference\./.test(parentKey) ? getOwn(parentKey.replace(/^reference\./, "")) : getOwn(`reference.${parentKey}`));
      if (!container?.data || typeof container.data !== "object") continue;
      let cur = container.data;
      let ok = true;
      for (const seg of parts.slice(cut)) {
        if (!cur || typeof cur !== "object") {
          ok = false;
          break;
        }
        if (Object.prototype.hasOwnProperty.call(cur, seg)) {
          cur = cur[seg];
          continue;
        }
        const catGroups = [].concat(cur.category ?? []).filter((g) => g && typeof g === "object");
        const inCat = catGroups.find((g) => Object.prototype.hasOwnProperty.call(g, seg));
        if (inCat) {
          cur = inCat[seg];
          continue;
        }
        ok = false;
        break;
      }
      if (!ok || cur === undefined) continue;
      const key = parts[parts.length - 1];
      const title = cur && typeof cur === "object" ? cur.name ?? cur.description ?? cur.title : null;
      if (typeof title === "string" && title.trim()) {
        const kind = parts.slice(0, cut).pop().replace(/data$|lists?$/, "") || container.type;
        return { id: `${container.id}:${parts.slice(cut).join(".")}`, type: kind, name: title.trim(), data: { ...cur, fgPath: `${inner}@${moduleName}` } };
      }
    }
    return null;
  }
  // A link's target: a page of this book or another, or a picture.
  function resolver(book, allowBook = null) {
    return Object.assign((linkClass, recordname) => {
      const [inner, moduleName] = String(recordname).split("@");
      // "@*" (FG: any module): the first book of the same game that holds it, this one first.
      if (moduleName === "*") {
        const candidates = [book.info, ...[...load().values()].filter((info) => info.id !== book.info.id && (info.kraken ?? info.ruleset) === (book.info.kraken ?? book.info.ruleset))]
          .filter((info) => !allowBook || allowBook(info.id));
        for (const info of candidates) {
          const holder = info.id === book.info.id ? book : (() => { try { return read(info.id); } catch { return null; } })();
          const found = resolver(holder ?? book, allowBook)(linkClass, `${inner}@${info.name}`);
          // A page only where the book has it (an adventure's "Madness" link is the DMG's page, not a page of its own).
          if (found?.page && !holder?.records?.get(`${inner}@${info.name}`)) continue;
          if (found && (found.page || found.file || found.record)) return found;
        }
        return null;
      }
      const other = moduleName ? byName(moduleName) : book.info;
      if (!other) return null;
      if (allowBook && !allowBook(other.id)) return null;
      const page = /^reference\.refmanualdata\.([^.]+)$/.exec(inner);
      if (page) return { book: other.id, page: page[1] };
      if (/^image\./.test(inner) || linkClass === "imagewindow") {
        const target = other.id === book.info.id ? book : (() => {
          try {
            return read(other.id);
          } catch {
            return null;
          }
        })();
        const record = target?.records.get(`${inner}@${other.name}`);
        const file = bitmapIn(record?.data?.image);
        return file ? { book: other.id, file, name: record.name } : null;
      }
      // Any other record the book holds (a creature, spell, item, class, encounter, table): opened as FG opens it.
      const target = other.id === book.info.id ? book : (() => {
        try {
          return read(other.id);
        } catch {
          return null;
        }
      })();
      const record = target ? findRecord(target, `${inner}@${other.name}`) : null;
      if (!record) return null;
      return { book: other.id, record: record.data.fgPath, name: record.name, type: record.type, ...(linkClass === "battle" ? { map: encounterMap(target, other, record) } : {}) };
    }, {
      own: book.info.name,
      // A page of this book by its name.
      byTitle(title) {
        const wanted = String(title ?? "").trim().toLowerCase();
        if (!wanted || !book.records) return null;
        for (const record of book.records.values()) {
          if (record.type !== "refpage" || String(record.name ?? "").trim().toLowerCase() !== wanted) continue;
          const id = /refmanualdata.([^.@]+)/.exec(String(record.data?.fgPath ?? ""))?.[1];
          if (id) return { book: book.info.id, page: id };
        }
        return null;
      },
    });
  }
  // The map an encounter's creatures stand on (FG's maplink: the image it places them on), so the
  // page that links the encounter links its map too: { book, file, name, path, spots } or null.
  // spots: where they stand, FG's way ([x, y] from the picture's centre, y down), on that map only.
  // The picture layer's place in FG: 0 in an older module (origin the picture's centre), half the picture in a
  // newer one (origin its top left). Spots and pins are read from it.
  function baseOf(image) {
    const layers = [].concat(image?.layers?.layer ?? []).filter((layer) => layer && typeof layer === "object");
    const matrix = String(layers.find((layer) => layer.type === "image" && layer.bitmap)?.matrix ?? "").split(",").map(Number);
    return matrix.length === 16 && Number.isFinite(matrix[12]) && Number.isFinite(matrix[13]) ? { x: matrix[12], y: matrix[13] } : { x: 0, y: 0 };
  }
  function encounterMap(book, info, record) {
    const values = (object) => Object.values(object && typeof object === "object" ? object : {});
    let found = null;
    for (const row of values(record.data?.npclist))
      for (const spot of values(row?.maplink)) {
        const [inner, moduleName] = String(spot?.imageref?.recordname ?? "").split("@");
        // "@*" (FG: this module) is the book's own map.
        if (!inner || (moduleName && moduleName !== "*" && moduleName !== info.name)) continue;
        const path = `${inner.replace(/\.image$/, "")}@${info.name}`;
        if (!found) {
          const image = book.records.get(path);
          const file = bitmapIn(image?.data?.image);
          if (!file) continue;
          found = { book: info.id, file, name: image.name, path: image.data.fgPath ?? path, spots: [], base: baseOf(image.data.image) };
        }
        const x = Number(spot.imagex) - found.base.x;
        const y = Number(spot.imagey) + found.base.y;
        if (path === found.path && Number.isFinite(x) && Number.isFinite(y)) found.spots.push([x, y]);
      }
    return found;
  }
  // A section's map: the one its pages' encounters stand on most (a room with no encounter of its own,
  // "3. Food Storage Room", still names the map of its lair). Kept per book and section.
  const sectionMaps = new WeakMap();
  function sectionMap(book, c, s) {
    if (!sectionMaps.has(book)) sectionMaps.set(book, new Map());
    const kept = sectionMaps.get(book);
    const key = `${c}.${s}`;
    if (kept.has(key)) return kept.get(key);
    const section = byOrder(byOrder(chaptersOf(indexOf(book)?.data))[c]?.subchapters)[s];
    const resolve = resolver(book);
    const counts = new Map();
    for (const entry of byOrder(section?.refpages)) {
      const own = /refmanualdata\.([^.@]+)/.exec(entry.listlink?.recordname ?? "")?.[1];
      const data = (own && book.records.get(`reference.refmanualdata.${own}@${book.info.name}`)?.data) || entry;
      const words = [data.text, ...byOrder(data.blocks).flatMap((block) => [block.text, block.text2])].filter((text) => typeof text === "string").join(" ");
      for (const match of words.matchAll(/class="battle"\s+recordname="([^"]+)"/g)) {
        const map = resolve("battle", match[1].replaceAll("&amp;", "&"))?.map;
        if (map) counts.set(map.path, { map, spots: [...(counts.get(map.path)?.spots ?? []), ...map.spots] });
      }
    }
    // Only a section of one map (a lair): one whose encounters stand on several maps names none.
    // Its spots: every encounter of the section (the map opens on the whole lair).
    const one = counts.size === 1 ? [...counts.values()][0] : null;
    const best = one ? { ...one.map, spots: one.spots } : null;
    kept.set(key, best);
    return best;
  }
  // Every page's pin on the book's maps (FG's shortcuts to its pages, the map's keys): page id ->
  // { book, file, name, path, spots: [[x, y]] }, x and y from the picture's centre, y down (the shortcut's
  // matrix is y up). A page pinned on several maps: the one with the most walls (the battle map, not the
  // overview of the same place). Kept per book.
  const bookPins = new WeakMap();
  function pinsOf(book) {
    if (bookPins.has(book)) return bookPins.get(book);
    const found = new Map();
    for (const record of book.records.values()) {
      if (record.type !== "image") continue;
      const file = bitmapIn(record.data?.image);
      if (!file) continue;
      const walls = (JSON.stringify(record.data.image).match(/"points"/g) ?? []).length;
      const base = baseOf(record.data.image);
      const walk = (value) => {
        if (!value || typeof value !== "object") return;
        if (value.type === "shortcut" && value.shortcut && typeof value.shortcut === "object") {
          const page = /refmanualdata\.([^.@]+)/.exec(String(value.shortcut.record ?? value.shortcut.recordname ?? ""))?.[1];
          const matrix = String(value.matrix ?? "").split(",").map(Number);
          if (page && (found.get(page)?.walls ?? -1) < walls && matrix.length === 16 && Number.isFinite(matrix[12]) && Number.isFinite(matrix[13]))
            found.set(page, { book: book.info.id, file, name: record.name, path: record.data.fgPath, spots: [[matrix[12] - base.x, -(matrix[13] - base.y)]], walls });
        }
        for (const inner of Object.values(value)) walk(inner);
      };
      walk(record.data.image);
    }
    bookPins.set(book, found);
    return found;
  }
  // Where a page sits in the contents: [chapter, section] or null.
  function placeOf(book, pageId) {
    const at = /^~(\d+)\.(_|\d+)\.\d+$/.exec(String(pageId));
    if (at) return [Number(at[1]), at[2] === "_" ? -1 : Number(at[2])];
    const chapters = byOrder(chaptersOf(indexOf(book)?.data));
    for (let c = 0; c < chapters.length; c++) {
      if (byOrder(chapters[c].refpages).some((entry) => /refmanualdata\.([^.@]+)/.exec(entry.listlink?.recordname ?? "")?.[1] === String(pageId))) return [c, -1];
      const sections = byOrder(chapters[c].subchapters);
      for (let s = 0; s < sections.length; s++)
        if (byOrder(sections[s].refpages).some((entry) => /refmanualdata\.([^.@]+)/.exec(entry.listlink?.recordname ?? "")?.[1] === String(pageId))) return [c, s];
    }
    return null;
  }
  // One record of a book, by its FG path (a link's target): its name, type and fields.
  function bookRecord(id, fgPath) {
    const book = read(id);
    const record = findRecord(book, String(fgPath ?? ""));
    if (!record) return null;
    return { id: record.data.fgPath, type: record.type, name: record.name, source: book.info.title, data: record.data };
  }

  // Every page and record of a book as plain words, for the search inside every active book (electron/bookSearch.cjs):
  // { kind: page | record | picture, page | path | file, type, name, text }. A book changed on disk is read again.
  function textEntries(id) {
    const found = info(id);
    if (!found) throw new Error(`No book "${id}".`);
    if (opened.get(found.id)?.stamp !== fileStamp(found.file)) opened.delete(found.id);
    const book = read(found.id);
    const entries = [];
    const covered = new Set();
    const pageText = (data) => [data.text, ...byOrder(data.blocks).flatMap((block) => [block.text, block.text2, block.caption])].filter((value) => typeof value === "string").map(plainText).join(" ");
    const pushPageEntry = (entry, c, sKey, p) => {
      const own = /refmanualdata\.([^.@]+)/.exec(entry.listlink?.recordname ?? "")?.[1] ?? "";
      const record = own ? book.records.get(`reference.refmanualdata.${own}@${book.info.name}`) : null;
      const inline = entry.blocks || typeof entry.text === "string";
      const pageId = own && (record || !inline) ? own : inline ? `~${c}.${sKey}.${p}` : "";
      if (!pageId) return;
      if (record) covered.add(record.data.fgPath);
      entries.push({ kind: "page", page: pageId, type: "page", name: String(entry.name ?? record?.name ?? "").trim(), text: record ? pageText(record.data) : inline ? pageText(entry) : "" });
    };
    byOrder(chaptersOf(indexOf(book)?.data)).forEach((chapter, c) => {
      byOrder(chapter.refpages).forEach((entry, p) => pushPageEntry(entry, c, "_", p));
      byOrder(chapter.subchapters).forEach((section, s) =>
        byOrder(section.refpages).forEach((entry, p) => pushPageEntry(entry, c, s, p)),
      );
    });
    for (const record of book.records.values()) {
      const fgPath = String(record.data?.fgPath ?? "");
      if (covered.has(fgPath) || record.type === "refindex" || /reference\.refmanualindex/.test(fgPath)) continue;
      const page = /^reference\.refmanualdata\.([^.@]+)@/.exec(fgPath)?.[1];
      if (page) entries.push({ kind: "page", page, type: "page", name: String(record.name ?? "").trim(), text: pageText(record.data) });
      else if (record.type === "image") {
        const file = bitmapIn(record.data?.image);
        if (file) entries.push({ kind: "picture", file, type: "image", name: String(record.name ?? "").trim(), text: "" });
      } else entries.push({ kind: "record", path: fgPath, type: String(record.type ?? ""), name: String(record.name ?? "").trim(), text: proseOf(record.data) });
    }
    return { stamp: book.stamp, title: book.info.title || book.info.name, entries };
  }

  function publicInfo(id) {
    const found = info(id);
    if (!found) return null;
    const { file, playerBook, mtime, ...rest } = found;
    return { ...rest, adventure: isAdventure(rest), forPlayers: !isAdventure(rest) && forPlayers(rest) };
  }

  return {
    get folder() {
      return modulesFolder();
    },
    // Every module, as FG's Modules window: by category, with its cover.
    list: () => [...load(true).values()].map(({ file, playerBook, mtime, ...rest }) => ({ ...rest, adventure: isAdventure(rest), forPlayers: !isAdventure(rest) && forPlayers(rest) })).sort((a, b) => a.category.localeCompare(b.category) || a.title.localeCompare(b.title)),
    info: publicInfo,
    // Where a module is on this computer (to load its records).
    file: (id) => info(id)?.file ?? null,
    // Every book file found, packs and FG modules alike, before the two are
    // put together (for the Packs list: which modules have a pack).
    files: () => {
      load(true);
      return every.map((item) => ({ ...item }));
    },
    refresh() {
      known = null;
      stampedAt = 0;
      opened.clear();
    },
    // Keep the lightweight catalogue available to the campaign picker.
    releaseBooks: () => {
      opened.clear();
      stampedAt = 0;
    },
    // A book's cover: kept on disk once read (beside the shelf's list), so the
    // Books window never opens every module again to show them.
    cover(id) {
      const found = info(id);
      if (!found?.cover) return null;
      const mime = { ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif" }[path.extname(found.cover).toLowerCase()];
      let kept = "";
      if (cache && mime) {
        try {
          const stat = fs.statSync(found.file);
          const name = require("crypto").createHash("sha1").update(`${found.file}|${stat.size}|${Math.round(stat.mtimeMs)}|${found.cover}`).digest("hex");
          kept = path.join(path.dirname(cache), "book-covers", `${name}${path.extname(found.cover).toLowerCase()}`);
          if (fs.existsSync(kept)) return { bytes: fs.readFileSync(kept), mime };
        } catch {
          kept = "";
        }
      }
      const picture = modulePicture(found.cover, found.file);
      if (picture && kept) {
        try {
          fs.mkdirSync(path.dirname(kept), { recursive: true });
          fs.writeFileSync(kept, picture.bytes);
        } catch {
          /* read from the module next time */
        }
      }
      return picture;
    },
    // The cover as a list's icon: a big picture (a map standing in for a cover) made small once, and kept.
    async coverSmall(id) {
      const found = info(id);
      if (!found?.cover) return null;
      let kept = "";
      if (cache) {
        try {
          const stat = fs.statSync(found.file);
          const name = require("crypto").createHash("sha1").update(`small|${found.file}|${stat.size}|${Math.round(stat.mtimeMs)}|${found.cover}`).digest("hex");
          kept = path.join(path.dirname(cache), "book-covers", `${name}.webp`);
          if (fs.existsSync(kept)) return { bytes: fs.readFileSync(kept), mime: "image/webp" };
        } catch {
          kept = "";
        }
      }
      const picture = this.cover(id);
      if (!picture || picture.bytes.length <= 300 * 1024) return picture;
      try {
        const bytes = await require("sharp")(picture.bytes, { limitInputPixels: 200_000_000 }).resize(300, 400, { fit: "inside", withoutEnlargement: true }).webp({ quality: 84 }).toBuffer();
        if (kept) {
          fs.mkdirSync(path.dirname(kept), { recursive: true });
          fs.writeFileSync(kept, bytes);
        }
        return { bytes, mime: "image/webp" };
      } catch {
        return picture;
      }
    },
    // The book's contents: chapters, their sections, and the pages in each.
    contents(id) {
      const book = read(id);
      const index = indexOf(book);
      // A page is its own record (reference.refmanualdata.<id>), or (FG's newer layout) kept inside the contents
      // itself, with its blocks: then it is named by where it sits, "~chapter.section.page".
      const mapPages = (obj, prefix) =>
        byOrder(obj)
          .map((page, p) => {
            const own = /refmanualdata\.([^.@]+)/.exec(page.listlink?.recordname ?? "")?.[1] ?? "";
            const inline = page.blocks || typeof page.text === "string";
            const id = own && (book.records.has(`reference.refmanualdata.${own}@${book.info.name}`) || !inline) ? own : inline ? `${prefix}.${p}` : "";
            return { id, name: String(page.name ?? ""), keywords: String(page.keywords ?? "") };
          })
          .filter((page) => page.id);
      const chapters = byOrder(chaptersOf(index?.data)).map((chapter, c) => {
        const direct = mapPages(chapter.refpages, `~${c}._`);
        const subs = byOrder(chapter.subchapters).map((section, s) => ({
          name: String(section.name ?? ""),
          pages: mapPages(section.refpages, `~${c}.${s}`),
        }));
        return {
          name: String(chapter.name ?? ""),
          sections: direct.length ? [{ name: "", pages: direct }, ...subs] : subs,
        };
      });
      const pictures = [...book.records.values()]
        .filter((record) => record.type === "image")
        .map((record) => ({ name: record.name, category: record.data.fgCategory ?? "", file: bitmapIn(record.data.image) }))
        .filter((item) => item.file);
      // Every picture file the book holds (an art pack's pictures too, record or not).
      const assets = (book.module.images ?? []).filter((name) => PICTURES.test(name));
      return { ...publicInfo(id), chapters, pictures, assets, media: mediaOf(book) };
    },
    // A book's sound or video file (the GM's Assets play them).
    media(id, file) {
      const found = info(id);
      return found && MEDIA.test(String(file)) ? modulePicture(String(file), found.file) : null;
    },
    // One page: its blocks, text as safe HTML, pictures by file.
    page(id, pageId) {
      const book = read(id);
      // Its own record, or a page kept inside the contents (contents() names those "~chapter.section.page").
      let record = book.records.get(`reference.refmanualdata.${pageId}@${book.info.name}`);
      const at = /^~(\d+)\.(_|\d+)\.(\d+)$/.exec(String(pageId));
      if (!record && at) {
        const chapter = byOrder(chaptersOf(indexOf(book)?.data))[Number(at[1])];
        const entry = at[2] === "_"
          ? byOrder(chapter?.refpages)[Number(at[3])]
          : byOrder(byOrder(chapter?.subchapters)[Number(at[2])]?.refpages)[Number(at[3])];
        if (entry) record = { name: String(entry.name ?? ""), data: entry };
      }
      // A link to a page by its own name whose words are kept inside the contents: check direct chapter refpages and subchapters.
      if (!record && !at) {
        for (const chapter of byOrder(chaptersOf(indexOf(book)?.data))) {
          for (const entry of byOrder(chapter.refpages)) {
            if (!record && /refmanualdata\.([^.@]+)/.exec(entry.listlink?.recordname ?? "")?.[1] === String(pageId) && (entry.blocks || typeof entry.text === "string")) record = { name: String(entry.name ?? ""), data: entry };
          }
          for (const section of byOrder(chapter.subchapters)) {
            for (const entry of byOrder(section.refpages)) {
              if (!record && /refmanualdata\.([^.@]+)/.exec(entry.listlink?.recordname ?? "")?.[1] === String(pageId) && (entry.blocks || typeof entry.text === "string")) record = { name: String(entry.name ?? ""), data: entry };
            }
          }
        }
      }
      if (!record) throw new Error(`No page "${pageId}" in ${book.info.title}.`);
      const resolve = resolver(book);
      const blocks = [];
      const data = record.data;
      // Each block as FG's reference page has it (CoreRPG's six: text, two columns, header, image, image with
      // text beside it on the left or right), its words both as formatted text (to edit) and as HTML (to read).
      let n = 0;
      const blockId = () => `b${++n}`;
      const words = (value) => (typeof value === "string" ? value : "");
      const onMaps = []; // the maps this page's encounters stand on
      const textBlock = (formatted, frame = "") => ({ id: blockId(), kind: "text", text: formatted, html: toHtml(formatted, resolve, onMaps), frame });
      if (typeof data.text === "string") blocks.push(textBlock(data.text));
      for (const block of byOrder(data.blocks)) {
        const type = String(block.blocktype ?? "");
        const align = String(block.align ?? "").split(",").map((part) => part.trim());
        const file = bitmapIn(block.image) || (typeof block.picture === "string" ? block.picture : "");
        const link = block.imagelink?.recordname ? resolve("imagewindow", block.imagelink.recordname) : null;
        const picture = { file, caption: String(block.caption ?? ""), scale: Math.min(200, Math.max(10, Number(block.scale) || 100)), name: link?.name ?? String(block.caption ?? "") };
        const side = /left$/.test(type) || align[1] === "left" ? "left" : /right$/.test(type) || align[1] === "right" ? "right" : "";
        if (type === "header") blocks.push({ id: blockId(), kind: "header", text: words(block.text).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() });
        else if (["dualtext", "dualsidebar", "sidebarleft", "sidebarright"].includes(type) && words(block.text).trim() && words(block.text2).trim()) blocks.push({ id: blockId(), kind: "twocol", text: words(block.text), html: toHtml(words(block.text), resolve, onMaps), text2: words(block.text2), html2: toHtml(words(block.text2), resolve, onMaps) });
        else if (file && side && words(block.text).trim()) blocks.push({ id: blockId(), kind: "textpic", side, ...picture, text: words(block.text), html: toHtml(words(block.text), resolve, onMaps) });
        else {
          if (file) blocks.push({ id: blockId(), kind: "picture", ...picture, align: align[0] || "center" });
          for (const key of ["text", "text2"]) if (words(block[key]).trim()) blocks.push(textBlock(block[key], String(block.frame ?? "")));
        }
      }
      // The page's own pin on a map (FG's shortcut to it, a map key "3. Food Storage Room"): its map, opened on it.
      const pin = pinsOf(book).get(String(pageId)) ?? null;
      const linksTo = (map) => blocks.some((block) => `${block.text ?? ""}${block.text2 ?? ""}`.includes(`"${map.path.split("@")[0]}@`) || `${block.html ?? ""}${block.html2 ?? ""}`.includes(`data-file="${escape(map.file)}"`));
      const addMap = (map) => {
        const text = `<linklist><link class="imagewindow" recordname="${escape(map.path)}"><b>Map: </b>${escape(map.name)}</link></linklist>`;
        blocks.unshift({ id: "map", kind: "text", text, html: toHtml(text, resolve), frame: "" });
      };
      if (pin) {
        if (!linksTo(pin)) addMap(pin);
      } else if (!blocks.some((block) => /encounter-map|data-kind="battle"/.test(`${block.html ?? ""}${block.html2 ?? ""}`))) {
        // A room with no pin and no encounter of its own: its section's map, first, so every room of a lair names its map.
        const place = placeOf(book, pageId);
        // A section with no encounters (The Ravine, The Inner Bailey): its chapter's map, when the chapter has only one.
        const chapterMaps = () => {
          const found = new Map();
          for (let s = 0; s < byOrder(byOrder(chaptersOf(indexOf(book)?.data))[place[0]]?.subchapters).length; s++) {
            const each = sectionMap(book, place[0], s);
            if (each) found.set(each.path, each);
          }
          return found.size === 1 ? [...found.values()][0] : null;
        };
        const map = place ? sectionMap(book, ...place) ?? chapterMaps() : null;
        if (map && !linksTo(map)) addMap(map);
        // The section's map (a lair's): opened on the whole lair. A chapter's: on the whole map.
        const own = place ? sectionMap(book, ...place) : null;
        if (own?.spots?.length) onMaps.push(own);
      }
      // Every link on the page to that map (the book's own "Map" links too) opens it there: data-at,
      // the page's pin, else its first encounter, else its lair. An encounter's own map link keeps its encounter's.
      const focus = pin ?? onMaps.find((map) => map.spots?.length);
      if (focus) {
        const at = aroundOf(focus.spots);
        const mark = (html) => html.replace(/<a class="book-link picture([^"]*)"([^>]*?) data-file="([^"]*)"([^>]*)>/g, (whole, more, before, file, after) => (file === escape(focus.file) && !/data-at=/.test(whole) ? `<a class="book-link picture${more}"${before} data-file="${file}"${after} data-at="${at}">` : whole));
        for (const block of blocks) {
          if (typeof block.html === "string") block.html = mark(block.html);
          if (typeof block.html2 === "string") block.html2 = mark(block.html2);
        }
      }
      return { book: book.info.id, id: pageId, name: record.name, blocks };
    },
    // A page the GM changed (kept with the campaign): its formatted words as HTML, resolved in this book.
    render(id, blocks) {
      const resolve = resolver(read(id));
      return blocks.map((block) => ({
        ...block,
        ...(typeof block.text === "string" && block.kind !== "header" ? { html: toHtml(block.text, resolve) } : {}),
        ...(typeof block.text2 === "string" ? { html2: toHtml(block.text2, resolve) } : {}),
      }));
    },
    record: bookRecord,
    textEntries,
    // What a book's file is now (its size and time; a folder module's XML files too): its search index is kept until this changes.
    stampOf: (id) => {
      const found = info(id);
      return found ? fileStamp(found.file) : "";
    },
    // A story entry's formatted words as HTML, its links resolved in its book as a page's are (the Story window).
    html(id, formatted) {
      const book = read(id);
      return toHtml(String(formatted ?? ""), resolver(book), []);
    },
    // Where a link in one of the book's records goes, as a page's link: { book, page } or { book, file, name } (a
    // picture) or { book, record, name }, or null (the record window follows it).
    link(id, linkClass, recordname, allowBook = null) {
      return resolver(read(id), allowBook)(String(linkClass ?? ""), String(recordname ?? ""));
    },
    // A picture from a book (a page's, or one of its maps).
    picture(id, file) {
      const found = info(id);
      return found && PICTURES.test(String(file)) ? modulePicture(String(file), found.file) : null;
    },
  };
}

// The games whose books are on the shelf (the campaign screen offers only these): a game is there when a pack made
// for it (not one for any game) that is not an adventure is installed: its rules, its monsters, its setting. A
// game's adventures alone do not make it playable. Worldbuilding needs no books.
function installedGames(infos, names) {
  const books = infos.filter((info) => info.kraken && info.kraken !== "Any" && !ANY.has(String(info.kraken).toLowerCase()) && !isAdventure(info));
  return names.filter((name) => name === "Worldbuilding" || books.some((info) => fitsRuleset(info, name)));
}

module.exports = { chaptersOf, createBookShelf, plainText, toHtml, fitsRuleset, forPlayers, isAdventure, describe, installedGames };
