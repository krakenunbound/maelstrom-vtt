// Read-aloud in PDF packs (todo "Open after 1.0.1"):
//  - build_book_records.py takes the read-aloud block frames `boxed` and `sea` (the Read aloud button), as it takes
//    the page frames
//  - scripts/repair-read-aloud.mjs turns a PDF pack's read-aloud boxes written in the earlier guide's page frame
//    (`blue`; `grey` in an adventure with no blue) into `<frame>` text; --dry changes nothing; a sidebar, a rules
//    book's grey notes, a block already holding a <frame>, and packs not made from a PDF are left as they are
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { zipSync, unzipSync, strToU8, strFromU8 } from "fflate";

const repo = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kraken-read-aloud-"));
const done = [];
function assert(condition, message) {
  if (!condition) throw new Error(message);
}
try {
  // 1. The builder takes boxed and sea.
  const work = path.join(dir, "work");
  fs.mkdirSync(path.join(work, "pages"), { recursive: true });
  fs.writeFileSync(path.join(work, "kraken-pack.json"), JSON.stringify({ name: "Mill Test" }));
  fs.writeFileSync(path.join(work, "pages", "yard.html"), "<p>The yard.</p>\n<!-- frame: boxed -->\n<p>Fog hangs over the yard.</p>\n<!-- end frame -->\n<!-- frame: sea -->\n<p>Waves break.</p>\n<!-- end frame -->\n");
  fs.writeFileSync(path.join(work, "book-index.json"), JSON.stringify({ chapters: [{ name: "One", sections: [{ name: "Yard", pages: [{ key: "yard", name: "Yard", file: "pages/yard.html" }] }] }] }));
  const built = spawnSync("python", [path.join(repo, "skills", "pdf-to-kpack", "scripts", "build_book_records.py"), work], { encoding: "utf8" });
  assert(built.status === 0, `build_book_records takes boxed and sea: ${built.stderr || built.stdout}`);
  const page = JSON.parse(fs.readFileSync(path.join(work, "records.json"), "utf8")).find((record) => record.type === "refpage");
  const frames = Object.values(page.data.blocks).map((block) => block.frame ?? "").join();
  assert(frames === ",boxed,sea", `the blocks' frames: ${frames}`);
  done.push("build_book_records takes the boxed and sea read-aloud frames");

  // 2. The repair.
  const block = (text, frame) => ({ blocktype: "singletext", text, ...(frame ? { frame } : {}) });
  const makePack = (file, manifest, blocks) => {
    const records = [{ id: "x:p", type: "refpage", name: "P", data: { fgPath: `reference.refmanualdata.p@${manifest.name}`, blocks: Object.fromEntries(blocks.map((item, index) => [`id-0000${index + 1}`, { ...item, order: index + 1 }])) } }];
    fs.writeFileSync(file, zipSync({ "kraken-pack.json": strToU8(JSON.stringify({ format: "kraken-pack", version: 3, ...manifest })), "records.json": strToU8(JSON.stringify(records)), "images/a.png": new Uint8Array([1, 2, 3]) }));
  };
  const blocksIn = (file) => Object.values(JSON.parse(strFromU8(unzipSync(fs.readFileSync(file))["records.json"]))[0].data.blocks);
  const packs = path.join(dir, "Packs");
  fs.mkdirSync(packs);
  const adventure = path.join(packs, "Adventure.kpack");
  makePack(adventure, { name: "Adventure", kind: "adventure", from: { kind: "pdf", name: "a.pdf" } }, [block("<p>Read me.</p>", "blue"), block("<p>Rules note.</p>", "sidebar"), block("<frame><p>Done already.</p></frame>", "blue"), block("<p>Plain.</p>")]);
  const greyAdventure = path.join(packs, "Grey Adventure.kpack");
  makePack(greyAdventure, { name: "Grey Adventure", kind: "adventure", from: { kind: "pdf", name: "g.pdf" } }, [block("<p>You see a door.</p>", "grey")]);
  const rules = path.join(packs, "Rules.kpack");
  makePack(rules, { name: "Rules", kind: "rules", from: { kind: "pdf", name: "r.pdf" } }, [block("<p>A note to the player.</p>", "grey"), block("<p>Spoken words.</p>", "blue")]);
  const fg = path.join(packs, "Module.kpack");
  makePack(fg, { name: "Module", kind: "adventure", from: { kind: "fg-module", name: "Module" } }, [block("<p>A blue box of the module's own.</p>", "blue")]);
  const before = Object.fromEntries([adventure, greyAdventure, rules, fg].map((file) => [file, fs.readFileSync(file)]));

  const dry = spawnSync(process.execPath, [path.join(repo, "scripts", "repair-read-aloud.mjs"), packs, "--dry"], { encoding: "utf8" });
  assert(dry.status === 0, `--dry runs: ${dry.stderr}`);
  const dryReport = JSON.parse(dry.stdout);
  assert(dryReport.packs.length === 3 && Object.entries(before).every(([file, bytes]) => fs.readFileSync(file).equals(bytes)) && !fs.existsSync(path.join(packs, ".repair-backup")), `--dry says what it would do and changes nothing: ${dry.stdout}`);
  done.push("--dry reports and changes nothing");

  const run = spawnSync(process.execPath, [path.join(repo, "scripts", "repair-read-aloud.mjs"), packs], { encoding: "utf8" });
  assert(run.status === 0, `the repair runs: ${run.stderr}`);
  const [readMe, sidebar, already, plain] = blocksIn(adventure);
  assert(readMe.text === "<frame><p>Read me.</p></frame>" && !readMe.frame, `a blue box becomes <frame>: ${JSON.stringify(readMe)}`);
  assert(sidebar.frame === "sidebar" && sidebar.text === "<p>Rules note.</p>", "a sidebar is left as it is");
  assert(already.frame === "blue" && already.text === "<frame><p>Done already.</p></frame>", "a block already holding a <frame> is left");
  assert(!plain.frame && plain.text === "<p>Plain.</p>", "plain text is left");
  const [door] = blocksIn(greyAdventure);
  assert(door.text === "<frame><p>You see a door.</p></frame>" && !door.frame, "an adventure's grey box (no blue in it) becomes <frame>");
  const [note, spoken] = blocksIn(rules);
  assert(note.frame === "grey" && note.text === "<p>A note to the player.</p>" && spoken.text === "<frame><p>Spoken words.</p></frame>", "a rules book's grey note is kept, its blue box read aloud");
  assert(fs.readFileSync(fg).equals(before[fg]), "a pack made from a Fantasy Grounds module is never touched");
  const files = unzipSync(fs.readFileSync(adventure));
  assert(files["images/a.png"]?.length === 3 && JSON.parse(strFromU8(files["kraken-pack.json"])).repaired, "its pictures kept, the manifest says it was repaired");
  assert(fs.readFileSync(path.join(packs, ".repair-backup", "Adventure.kpack")).equals(before[adventure]), "the old pack kept in .repair-backup");
  const again = JSON.parse(spawnSync(process.execPath, [path.join(repo, "scripts", "repair-read-aloud.mjs"), packs], { encoding: "utf8" }).stdout);
  assert(again.packs.length === 0, `run again, nothing left to do: ${JSON.stringify(again)}`);
  done.push("blue (grey in an adventure without blue) becomes <frame>; sidebars, rules notes, framed text and FG packs kept; backup; idempotent");
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log(`ok read-aloud repair: ${done.join("; ")}`);
