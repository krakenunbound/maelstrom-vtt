// The search inside every active book (Books' Search inside books, kraken_books find): every page and record of
// every book active in the campaign, case and accents aside; a name match before a match in the text; a few words
// around each match, tags out; at most 50; a player finds only the books shared with them; a page the GM changed is
// searched as it reads now; a book changed on disk is read again. Uses small modules made here.
import "./loopback.mjs";
import path from "node:path";
import { mkdtempSync, writeFileSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { zipSync, strToU8 } from "fflate";
import { WebSocket } from "ws";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");
const { createBookShelf } = require("../electron/books.cjs");
const { callTool } = require("../electron/agent/tools.cjs");
const { fold } = require("../electron/bookSearch.cjs");

let passed = 0;
function assert(condition, message) {
  if (!condition) throw new Error(message);
  passed++;
}

const folder = mkdtempSync(path.join(tmpdir(), "kraken-book-search-"));
const page = (id, name, text) => `<${id}><name type="string">${name}</name><blocks><id-00001><blocktype type="string">singletext</blocktype><order type="number">1</order><text type="formattedtext">${text}</text></id-00001></blocks></${id}>`;
const listed = (book, id, name, n) => `<id-0000${n}><name type="string">${name}</name><order type="number">${n}</order><listlink type="windowreference"><class>reference_manualtextwide</class><recordname>reference.refmanualdata.${id}@${book}</recordname></listlink></id-0000${n}>`;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
function writeBook(name, title, category, pages, extra = "") {
  const index = `<refmanualindex><chapters><id-00001><name type="string">${title}</name><subchapters><id-00001><name type="string">${title}</name><refpages>${pages.map(([id, pageName], n) => listed(name, id, pageName, n + 1)).join("")}</refpages></id-00001></subchapters></id-00001></chapters></refmanualindex>`;
  const db = `<?xml version="1.0" encoding="UTF-8"?><root><reference>${index}<refmanualdata>${pages.map(([id, pageName, text]) => page(id, pageName, text)).join("")}</refmanualdata></reference>${extra}</root>`;
  const file = path.join(folder, `${name}.mod`);
  writeFileSync(file, zipSync({ "definition.xml": strToU8(`<root><name>${name}</name><displayname>${title}</displayname><category>${category}</category><ruleset>5E</ruleset></root>`), "db.xml": strToU8(db), "images/den.png": PNG }));
  return file;
}
// A players' book: an accented word, a phrase across tags, a creature named in a page's title, a record's words,
// and sixty items that all say "zephyr".
const items = Array.from({ length: 60 }, (_, n) => `<z${n}><name type="string">Charm ${n}</name><description type="formattedtext"><p>A zephyr charm, number ${n}.</p></description></z${n}>`).join("");
const atlasPages = [
  ["cafe", "Taverns", "<p>The Café du Monde serves <b>stew</b> and ale. Two <b>gu</b>ards stand at the door.</p><p>Nothing &amp; nobody else.</p>"],
  ["owlbear", "Owlbear", "<p>A beast of the deep woods.</p>"],
  ["links", "See Also", '<linklist><link class="reference_manualtextwide" recordname="reference.refmanualdata.cafe@Atlas">Page: Taverns</link><link class="imagewindow" recordname="image.map@Atlas">Map: Owlbear Den</link></linklist>'],
];
const atlas = writeBook("Atlas", "Atlas Player's Handbook", "Core Rules", atlasPages, `<item><longsword><name type="string">Longsword</name><description type="formattedtext"><p>A blade forged in Mîrkwood by elves.</p></description><token type="token">tokens/sword.png@Atlas</token></longsword>${items}</item><image><map><name type="string">Owlbear Den</name><image type="image"><layers><layer><bitmap>images/den.png</bitmap></layer></layers></image></map></image>`);
// The GM's adventure: an owlbear in its words, a story entry.
writeBook("Secret Keep", "The Secret Keep", "Adventures", [["lair", "The Lair", "<p>An owlbear guards the crown of the keep.</p>"]], `<encounter><arrival><name type="string">Arrival</name><text type="formattedtext"><p>Owls hoot in the dark; the gate is shut.</p></text></arrival></encounter>`);

// A players' book whose pages are kept inside its contents (FG's newer layout): a page named "~chapter.section.page".
{
  const db = '<root><reference static="true"><refmanualindex><category name=""><chapters><id-00001><name type="string">The Palace</name><subchapters><id-00001><name type="string">Arrival</name><refpages><id-00001><name type="string">The Gate</name><blocks><id-00001><blocktype type="string">singletext</blocktype><text type="formattedtext"><p>A silver portcullis.</p></text></id-00001></blocks></id-00001></refpages></id-00001></subchapters></id-00001></chapters></category></refmanualindex></reference></root>';
  writeFileSync(path.join(folder, "Wrapped.mod"), zipSync({ "definition.xml": strToU8("<root><name>Wrapped</name><displayname>Wrapped Player's Guide</displayname><category>Core Rules</category><ruleset>5E</ruleset></root>"), "db.xml": strToU8(db) }));
}
const books = createBookShelf({ folder, cache: path.join(folder, "cache.json") });
const server = createTableServer({ books, ruleset: "D&D 5E" });
const tool = async (args) => JSON.parse((await callTool("kraken_books", { action: "find", ...args }, { table: () => server })).content[0].text);

function connect(port, join) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    ws.on("message", (data) => {
      const msg = JSON.parse(data.toString());
      if (msg.type === "ok") resolve({ ws, you: msg.you });
    });
    ws.on("error", reject);
    ws.on("open", () => ws.send(JSON.stringify({ type: "join", ...join })));
  });
}

const { port, hostToken } = await server.listen({ port: 0, password: "" });
const base = `http://127.0.0.1:${port}`;
const find = async (seat, q) => {
  const response = await fetch(`${base}/book/find?q=${encodeURIComponent(q)}&token=${seat.you.assetToken}`);
  assert(response.ok, `the search answers (${response.status})`);
  return response.json();
};
const gm = await connect(port, { name: "GM", hostToken });
const player = await connect(port, { name: "Pat" });
try {
  // Nothing active: nothing found.
  assert((await find(gm, "owlbear")).results.length === 0, "no active book, nothing found");
  await server.agent.activateBook("Atlas");
  await server.agent.activateBook("Secret Keep");
  await server.agent.activateBook("Wrapped");
  assert([...server.agent.shelf().shared].sort().join() === "Atlas,Wrapped", `the handbook is the players', the adventure the GM's (${server.agent.shelf().shared})`);

  // Accents and case aside, both ways; the snippet is the book's own words, its match where it says.
  for (const q of ["cafe", "CAFÉ", "Café du"]) {
    const hit = (await find(gm, q)).results.find((item) => item.book === "Atlas" && item.page === "cafe");
    assert(hit?.kind === "page" && hit.match === "text", `"${q}" finds the Taverns page: ${JSON.stringify(hit)}`);
    assert(hit.snippet.includes("Café du Monde") && fold(hit.snippet.slice(hit.at, hit.at + hit.length)) === fold(q), `the snippet marks the match: ${JSON.stringify(hit)}`);
  }
  const sword = (await find(gm, "mirkwood")).results;
  assert(sword.length === 1 && sword[0].kind === "record" && sword[0].path === "item.longsword@Atlas" && sword[0].type === "item" && sword[0].snippet.includes("Mîrkwood"), `a record's words, accent folded: ${JSON.stringify(sword)}`);
  // Tags out: a phrase across tags is found, an entity read, no tag in a snippet; links, pictures and paths are not words.
  const guards = (await find(gm, "two guards stand")).results;
  assert(guards.length === 1 && guards[0].page === "cafe" && !/[<>]/.test(guards[0].snippet), `a phrase across tags: ${JSON.stringify(guards)}`);
  assert((await find(gm, "nothing & nobody")).results.length === 1, "an entity is read as its character");
  for (const q of ["refmanualdata", "formattedtext", "sword.png", "reference_manualtextwide"]) assert((await find(gm, q)).results.length === 0, `"${q}" is not a word of any book`);
  assert((await find(gm, "o")).results.length === 0, "a one-letter search finds nothing");

  // Links in a list keep their words apart.
  const seeAlso = (await find(gm, "taverns map")).results;
  assert(seeAlso.length === 1 && seeAlso[0].snippet.includes("Page: Taverns Map: Owlbear Den"), `links' words apart: ${JSON.stringify(seeAlso)}`);
  // Every hit opens the way its click opens it (a page, an inline page, a record, a story entry, a picture), for the GM and a player.
  const opens = async (seat, hit) => {
    const at = (route, params) => `${base}/book/${route}?${new URLSearchParams({ book: hit.book, ...params, token: seat.you.assetToken })}`;
    const url = hit.kind === "page" ? at("page", { page: hit.page }) : hit.kind === "picture" ? at("picture", { file: hit.file }) : at("record", { path: hit.path });
    return (await fetch(url)).ok;
  };
  const inline = (await find(player, "portcullis")).results;
  assert(inline.length === 1 && inline[0].page === "~0.0.0" && (await opens(player, inline[0])), `an inline page's hit opens: ${JSON.stringify(inline)}`);
  for (const q of ["owlbear", "mirkwood", "owls hoot", "cafe"]) for (const hit of (await find(gm, q)).results) assert(await opens(gm, hit), `the GM's hit opens: ${JSON.stringify(hit)}`);
  for (const q of ["owlbear", "mirkwood", "zephyr"]) for (const hit of (await find(player, q)).results) assert(await opens(player, hit), `the player's hit opens: ${JSON.stringify(hit)}`);
  // Ranked: the page named Owlbear, the picture named for it, then the pages that mention it.
  const owl = await find(gm, "owlbear");
  assert(owl.results[0]?.name === "Owlbear" && owl.results[0].match === "name" && owl.results[0].kind === "page", `the name first: ${JSON.stringify(owl.results[0])}`);
  assert(owl.results.some((item) => item.kind === "picture" && item.file === "images/den.png" && item.match === "name"), "a picture by its name");
  const lair = owl.results.findIndex((item) => item.book === "Secret Keep" && item.page === "lair");
  const firstText = owl.results.findIndex((item) => item.match === "text");
  assert(lair >= firstText && firstText === 2 && owl.results.slice(firstText).every((item) => item.match === "text") && owl.results[lair].bookTitle === "The Secret Keep", `a text match after every name match: ${JSON.stringify(owl.results)}`);
  const story = (await find(gm, "owls hoot")).results;
  assert(story.length === 1 && story[0].kind === "record" && story[0].type === "encounter" && story[0].path === "encounter.arrival@Secret Keep", `a story entry's words: ${JSON.stringify(story)}`);

  // At most 50, the whole count said.
  const many = await find(gm, "zephyr");
  assert(many.results.length === 50 && many.total === 60, `capped at 50 of 60: ${many.results.length} of ${many.total}`);
  assert((await tool({ text: "zephyr", limit: 5 })).results.length === 5, "the agent's limit");

  // A player: only the shared handbook, never the adventure (HTTP and the agent's player alike).
  const theirs = await find(player, "owlbear");
  assert(theirs.results.length > 0 && theirs.results.every((item) => item.book === "Atlas"), `a player finds only the shared book: ${JSON.stringify(theirs.results.map((item) => item.book))}`);
  assert((await find(player, "owls hoot")).results.length === 0 && (await find(player, "crown")).results.length === 0, "a player never finds the adventure's words");
  const asPlayer = await tool({ text: "owlbear", player: "Pat" });
  assert(asPlayer.results.every((item) => item.book === "Atlas") && (await tool({ text: "owlbear" })).results.some((item) => item.book === "Secret Keep"), "the agent searches as the GM, or as a player");
  // Unshared, the player finds nothing; made inactive, the GM finds nothing of it either.
  await server.agent.shareBook("Atlas", false);
  assert((await find(player, "owlbear")).results.length === 0, "a book no longer shared is no longer searched for the player");
  await server.agent.shareBook("Atlas", true);
  assert((await find(player, "owlbear")).results.length > 0, "shared again, found again");

  // A page the GM changed is searched as it reads now: its new words found, its old ones gone.
  server.agent.editBookPage({ book: "Atlas", page: "owlbear", action: "set", name: "Owlbear", blocks: [{ kind: "text", text: "<p>A feathered terror of the Quillwood.</p>" }] });
  assert((await find(player, "quillwood")).results.some((item) => item.page === "owlbear"), "a changed page's new words are found");
  assert((await find(gm, "deep woods")).results.length === 0, "and its old words are not");
  server.agent.editBookPage({ book: "Atlas", page: "owlbear", action: "revert" });
  assert((await find(gm, "deep woods")).results.length === 1, "reverted, the book's own words again");

  // The book's file changed on disk: its index is read again.
  writeBook("Atlas", "Atlas Player's Handbook", "Core Rules", [...atlasPages, ["new", "Errata", "<p>The basilisk's gaze is fixed in this printing.</p>"]]);
  const later = new Date(Date.now() + 5000);
  utimesSync(atlas, later, later);
  assert((await find(gm, "basilisk")).results.some((item) => item.page === "new" && item.name === "Errata"), "a book changed on disk is searched as it is now");

  await server.agent.activateBook("Atlas", false);
  assert((await find(gm, "basilisk")).results.length === 0 && (await find(player, "owlbear")).results.length === 0, "a book made inactive is searched by no one");
  console.log(`book search: ${passed} checks passed`);
} finally {
  gm.ws.close();
  player.ws.close();
  await server.close?.();
}
process.exit(0);
