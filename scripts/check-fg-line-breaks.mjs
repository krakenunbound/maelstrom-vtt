// FG writes a line break in a plain text field as the two characters \n and shows it as a line break (an NPC's
// Spellcasting trait: "prepared: \nCantrips (at will): ..."). Maelstrom reads it the same way: from a module's XML,
// and from a pack made before it did (its records keep the two characters, read as a line break).
import { createRequire } from "node:module";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { zipWriter } from "../shared/zipWriter.mjs";

const require = createRequire(import.meta.url);
const { convertXml, readModule } = require("../electron/importers/fgModule.cjs");
const packs = require("../electron/packs.cjs");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const BS = String.fromCharCode(92);

// 1. A module's XML: a string field's \n is a line break; formatted text is left as it is.
const xml = `<root><npc><acolyte><name type="string">Acolyte</name><traits><id-00001><desc type="string">prepared: ${BS}nCantrips (at will): light${BS}n1st level (3 slots): bless</desc></id-00001></traits><text type="formattedtext"><p>A page</p></text></acolyte></npc></root>`;
const read = convertXml(xml).npc.acolyte;
assert(read.traits["id-00001"].desc === "prepared: \nCantrips (at will): light\n1st level (3 slots): bless", `a string field's \\n is a line break: ${JSON.stringify(read.traits["id-00001"].desc)}`);
assert(read.text === "<p>A page</p>", "formatted text kept as it is");
console.log("ok module XML: FG's written line break read as a line break");

// 2. A pack made before (its record keeps the two characters): read as a line break.
const folder = mkdtempSync(path.join(tmpdir(), "maelstrom-line-breaks-"));
const file = path.join(folder, `Old Book${packs.EXTENSION}`);
const zip = zipWriter(file);
zip.add("kraken-pack.json", Buffer.from(JSON.stringify({ format: packs.FORMAT, version: packs.VERSION, name: "Old Book", title: "Old Book", ruleset: "D&D 5E" })));
zip.add("records.json", Buffer.from(JSON.stringify([{ id: "old-book:npc.acolyte", type: "npc", name: "Acolyte", data: { fgPath: "npc.acolyte@Old Book", traits: { "id-00001": { desc: `prepared: ${BS}nCantrips` } } } }])));
zip.end();
const record = readModule(file).records.find((item) => item.name === "Acolyte");
assert(record.data.traits["id-00001"].desc === "prepared: \nCantrips", `an older pack's \\n read as a line break: ${JSON.stringify(record.data.traits["id-00001"].desc)}`);
console.log("ok packs: an older pack's written line breaks read as line breaks");
