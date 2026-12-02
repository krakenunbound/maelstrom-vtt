// Fantasy Grounds module XML read as FG reads it, for any book (each a loss check-fg-conversion found in real books):
//   - the file's own encoding: iso-8859-1's "1½" kept; a file that says iso-8859-1 but holds UTF-8 read as UTF-8
//   - a CDATA section's markup, never its <![CDATA[ ]]> wrapper
//   - a decimal comma ("0,5") is 0.5
//   - a "string" field with markup in it (a 5E class's starting equipment) kept whole, every <li>
//   - a root that is one record (<license>) one record, not one per field
//   - any reference section that holds records (3.5E's weapon, armor, magicitems; a section no list names) as records
//   - repeated elements (a map's several <shortcut> pins) all kept
import { createRequire } from "node:module";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { zipSync, strToU8 } from "fflate";
import { writeFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const { readModule } = require("../electron/importers/fgModule.cjs");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const folder = mkdtempSync(path.join(tmpdir(), "maelstrom-fg-converter-"));
const module = (name, db, encoding = "utf-8") => {
  const file = path.join(folder, `${name}.mod`);
  const bytes = encoding === "latin1" ? Buffer.from(db, "latin1") : Buffer.from(db, "utf8");
  writeFileSync(file, zipSync({ "definition.xml": strToU8(`<root><name>${name}</name><ruleset>3.5E</ruleset></root>`), "db.xml": new Uint8Array(bytes) }));
  return readModule(file).records;
};
const find = (records, fgPath) => records.find((record) => String(record.data?.fgPath).split("@")[0] === fgPath);

// 1. Encodings.
const latin = module("Latin Book", `<?xml version="1.0" encoding="iso-8859-1"?><root><item><rapier><name type="string">Rapier</name><description type="formattedtext"><p>1½ times your Strength bonus</p></description></rapier></item></root>`, "latin1");
assert(find(latin, "item.rapier").data.description.includes("1½ times"), `iso-8859-1 read as written: ${find(latin, "item.rapier").data.description}`);
const mislabelled = module("Tool Book", `<?xml version="1.0" encoding="iso-8859-1"?><root><story><id-00001><name type="string">The Hog’s Breath Inn</name></id-00001></story></root>`);
assert(find(mislabelled, "story.id-00001").name === "The Hog’s Breath Inn", `a file saying iso-8859-1 that holds UTF-8: ${find(mislabelled, "story.id-00001").name}`);
console.log("ok encodings: iso-8859-1 as written, UTF-8 under a wrong label as UTF-8");

// 2. CDATA, decimal comma, markup in a string field, a whole-root record, repeated pins.
const db = `<?xml version="1.0" encoding="utf-8"?><root>
  <story><id-00001><name type="string">Inn</name><text type="formattedtext"><![CDATA[<p>The inn smells of <b>spilled ale</b>.</p>]]></text></id-00001></story>
  <item><candle><name type="string">Candle</name><weight type="number">0,5</weight></candle></item>
  <license static="true"><name type="string">License</name><text type="formattedtext"><p>Open Game License</p></text></license>
  <image><id-00001><name type="string">Map</name><image type="image"><shortcuts><shortcut><x>1</x><y>2</y><class>encounter</class><recordname>encounter.a</recordname></shortcut><shortcut><x>3</x><y>4</y><class>encounter</class><recordname>encounter.b</recordname></shortcut></shortcuts></image></id-00001></image>
  <reference>
    <classdata><cleric><name type="string">Cleric</name><equipment><standard><item type="string"><p>You start with:</p><list><li>A mace</li><li>A shield and a holy symbol</li></list></item></standard></equipment></cleric></classdata>
    <weapon><longsword><name type="string">Longsword</name><cost type="string">15 gp</cost><damage type="string">1d8</damage></longsword></weapon>
    <armor><category name="Light"><leather><name type="string">Leather</name><cost type="string">10 gp</cost></leather></category></armor>
    <callings><warrior><name type="string">Warrior</name><text type="formattedtext"><p>A calling.</p></text></warrior></callings>
    <equipmentlists><equipment><name type="string">Equipment</name><listlink type="windowreference"><class>x</class><recordname>y</recordname></listlink></equipment></equipmentlists>
  </reference>
</root>`;
const records = module("Mixed Book", db);
assert(find(records, "story.id-00001").data.text === "<p>The inn smells of <b>spilled ale</b>.</p>", `CDATA: ${find(records, "story.id-00001").data.text}`);
assert(find(records, "item.candle").data.weight === 0.5, `decimal comma: ${find(records, "item.candle").data.weight}`);
const license = records.filter((record) => record.type === "license");
assert(license.length === 1 && find(records, "license")?.name === "License" && find(records, "license").data.text.includes("Open Game License"), `the license one record: ${JSON.stringify(license.map((record) => record.data.fgPath))}`);
const pins = find(records, "image.id-00001").data.image.shortcuts.shortcut;
assert(Array.isArray(pins) && pins.length === 2, `both map pins: ${JSON.stringify(pins)}`);
const equipment = find(records, "reference.classdata.cleric").data.equipment.standard.item;
assert(typeof equipment === "string" && equipment.includes("<li>A mace</li>") && equipment.includes("holy symbol"), `markup in a string field kept whole: ${JSON.stringify(equipment)}`);
assert(find(records, "reference.weapon.longsword")?.type === "item" && find(records, "reference.armor.leather")?.type === "item", "3.5E's weapon and armor sections are items");
assert(find(records, "reference.callings.warrior")?.type === "calling", `a section no list names, holding records: ${find(records, "reference.callings.warrior")?.type}`);
assert(!find(records, "reference.equipmentlists.equipment"), "FG's sidebar lists are not records");
console.log("ok CDATA, decimal comma, markup in a string, a whole-root record, map pins, reference sections");
