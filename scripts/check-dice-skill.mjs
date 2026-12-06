// The dice-set skill (skills/dice-set) against the code: the script embedded in SKILL.md is dice_pack.py; its lists and
// the skill's tables name exactly the table's dice themes, materials, effects and fonts (electron/tableServer.cjs); the
// shipped example .kpack is the example work folder packed; a pack the script makes is read by Maelstrom
// (electron/dicePacks.cjs) with every set and no problems, a .kpack winning over a folder of the same name; a broken
// work folder fails the check. Needs Python with Pillow.
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { unzipSync, strFromU8, zipSync, strToU8 } from "fflate";

const require = createRequire(import.meta.url);
const table = require("../electron/tableServer.cjs");
const { createDicePacks } = require("../electron/dicePacks.cjs");
const SKILL = "skills/dice-set";
const EXAMPLE_WORK = `${SKILL}/example/Kraken Sea Glass`;
const EXAMPLE_PACK = "skills/kraken-content/folders/Dice/examples/Kraken Sea Glass.kpack";
const failures = [];
const report = [];
const check = (ok, message) => (ok ? report.push(`ok   ${message}`) : failures.push(message));

// 1. The script in SKILL.md is dice_pack.py.
const skill = readFileSync(`${SKILL}/SKILL.md`, "utf8").replace(/\r\n/g, "\n");
const embedded = /<!-- dice_pack\.py begins -->\n```python\n([\s\S]*?)\n```\n<!-- dice_pack\.py ends -->/.exec(skill)?.[1];
const script = readFileSync(`${SKILL}/dice_pack.py`, "utf8").replace(/\r\n/g, "\n").trimEnd();
check(embedded === script, "SKILL.md's embedded script is dice_pack.py (copy dice_pack.py into section 12 when it changes)");

// 2. The lists, in the script and in the skill's tables, are the table's.
const list = (name) => JSON.parse(new RegExp(`^${name} = (\\[[^\\]]*\\])`, "m").exec(script)[1].replace(/'/g, '"'));
const same = (a, b) => [...a].sort().join(",") === [...b].sort().join(",");
const codeThemes = [...table.DICE_THEMES].filter((theme) => theme !== "picture");
check(same([...list("THEMES"), ...list("DESIGNS")], codeThemes), `themes and designs match the code (${codeThemes.length})`);
check(same(list("MATERIALS"), table.DICE_MATERIALS), "materials match the code");
check(same(list("EFFECTS"), table.DICE_EFFECTS), "effects match the code");
check(same(list("FONTS"), table.DICE_FONTS), "fonts match the code");
check(same(list("INCLUSIONS"), table.DICE_INCLUSIONS), "inclusions match the code");
check(same(list("EMBLEMS"), table.DICE_EMBLEMS), "emblems match the code");
const windowGroups = [...readFileSync("src/dice/diceStore.ts", "utf8").matchAll(/\{ name: "([^"]+)", sets: \[/g)].map((match) => match[1]);
check(windowGroups.length > 0 && same(list("GROUPS"), windowGroups), `the groups match the Dice window's (${windowGroups.join(", ")})`);
const prose = skill.split("<!-- dice_pack.py begins -->")[0];
const missingGroups = windowGroups.filter((name) => !prose.includes(`\`${name}\``));
check(missingGroups.length === 0, `the skill names every group${missingGroups.length ? ` (missing: ${missingGroups.join(", ")})` : ""}`);
const missing = [...codeThemes, ...table.DICE_MATERIALS, ...table.DICE_EFFECTS, ...table.DICE_FONTS, ...table.DICE_INCLUSIONS, ...table.DICE_EMBLEMS].filter((value) => !prose.includes(`\`${value}\``));
check(missing.length === 0, `the skill's tables name every value${missing.length ? ` (missing: ${missing.join(", ")})` : ""}`);

const work = mkdtempSync(path.join(tmpdir(), "dice-skill-"));
try {
  const python = (...args) => spawnSync("python", [`${SKILL}/dice_pack.py`, ...args], { encoding: "utf8" });

  // 3. The shipped example is the example work folder, packed.
  const shipped = unzipSync(new Uint8Array(readFileSync(EXAMPLE_PACK)));
  const manifest = JSON.parse(strFromU8(shipped["kraken-pack.json"]));
  check(manifest.kind === "dice-pack" && manifest.name === "Kraken Sea Glass", "the shipped example says kind dice-pack");
  check(strFromU8(shipped["dice.json"]).replace(/\r\n/g, "\n") === readFileSync(`${EXAMPLE_WORK}/dice.json`, "utf8").replace(/\r\n/g, "\n"), "the shipped example's dice.json is the work folder's (make it again from skills/dice-set/example)");

  // 4. The check passes the example; make packs it; Maelstrom reads the pack, and a .kpack wins over a folder.
  const checked = python("check", EXAMPLE_WORK);
  check(checked.status === 0 && /READY: 4 sets/.test(checked.stdout), `check passes the example (${checked.stdout.trim().split("\n").pop()})`);
  const dice = path.join(work, "Dice");
  mkdirSync(dice);
  const made = python("make", EXAMPLE_WORK, "--out", dice);
  check(made.status === 0 && /Packed:/.test(made.stdout), "make packs the example");
  cpSync(EXAMPLE_WORK, path.join(dice, "Kraken Sea Glass"), { recursive: true });
  const packs = createDicePacks({ folder: dice, lookOf: table.diceLook }).list();
  const pack = packs.find((item) => item.id === "Kraken Sea Glass");
  check(packs.length === 1 && pack?.kind === "kpack" && pack.sets.length === 4 && pack.problems.length === 0, `Maelstrom reads the made .kpack, 4 sets, no problems, over the folder of the same name (${JSON.stringify(packs.map((item) => [item.id, item.kind, item.sets.length, item.problems]))})`);
  check(pack?.sets.find((set) => set.name === "Kraken Hide")?.texture === "Kraken Sea Glass/kraken-hide.webp", "a picture set's texture keeps its id (<pack>/<file>)");

  // 4b. A family (the pack's, or a set's own) reaches Maelstrom: one tile per class, its sets the choices.
  const family = path.join(work, "Family");
  mkdirSync(family);
  writeFileSync(path.join(family, "dice.json"), JSON.stringify({ kraken: "dice-pack", version: 1, name: "Family", group: "Classes", family: "Paladin", sets: [{ name: "Dawn", theme: "classic", body: "#f0e0a0", ink: "#20180a" }, { name: "Dusk", theme: "classic", body: "#202040", ink: "#f0e0a0" }, { name: "Lute", family: "Bard", theme: "classic", body: "#702020", ink: "#f0e0a0" }] }));
  const familyChecked = python("check", family);
  check(familyChecked.status === 0, `check passes a pack with a family (${familyChecked.stdout.trim().split("\n").pop()})`);
  const familyDice = path.join(work, "FamilyDice");
  mkdirSync(familyDice);
  python("make", family, "--out", familyDice);
  const familySets = createDicePacks({ folder: familyDice, lookOf: table.diceLook }).list()[0]?.sets ?? [];
  check(familySets.map((set) => set.family).join(",") === "Paladin,Paladin,Bard", `Maelstrom reads each set's family, the pack's or its own (${familySets.map((set) => set.family).join(",")})`);

  const mixed = { name: "Mixed", theme: "classic", body: "#eeeeee", ink: "#111111", dieColors: { d4: "#ffd037", d100: "#dca6ce" } };
  const paletteJson = (set) => JSON.stringify({ kraken: "dice-pack", version: 1, name: "Mixed", sets: [set] });
  writeFileSync(path.join(family, "dice.json"), paletteJson(mixed));
  check(python("check", family).status === 0 && python("make", family, "--out", familyDice).status === 0, "the authoring tool accepts a partial die palette");
  const mixedPack = createDicePacks({ folder: familyDice, lookOf: table.diceLook }).list().find((pack) => pack.name === "Mixed");
  check(JSON.stringify(mixedPack?.sets[0]?.dieColors) === JSON.stringify(mixed.dieColors), "the table preserves the pack's shape colours");
  const badPalette = { ...mixed, dieColors: { ...mixed.dieColors, d30: "#aaaaaa", d6: "invalid" } };
  writeFileSync(path.join(family, "dice.json"), paletteJson(badPalette));
  check(python("check", family).status === 1 && JSON.stringify(table.diceLook(badPalette).dieColors) === JSON.stringify(mixed.dieColors), "invalid shapes and colours fail authoring and are filtered from live rolls");
  const incSet = { name: "Nebula", theme: "classic", body: "#3a1024", accent: "#28b8ff", ink: "#f2a65a", material: "glass", inclusion: "nebula", emblem: "spellbook", effect: "runes" };
  writeFileSync(path.join(family, "dice.json"), paletteJson(incSet));
  check(python("check", family).status === 0 && table.diceLook(incSet)?.inclusion === "nebula" && table.diceLook(incSet)?.emblem === "spellbook", "3D glass inclusions and max-face emblems pass authoring and survive table validation");

  // 4c. Audit 1128-104: a zip made on Windows (\ in its names), a dice.json in a folder inside listed first, an
  // empty author in kraken-pack.json, and a picture whose stated size is a lie (it unpacks to far more).
  {
    const zipped = path.join(work, "Zipped");
    mkdirSync(zipped);
    const set = { name: "Face", texture: "textures/face.png", body: "#202020", ink: "#f0f0f0" };
    const json = (name, author) => strToU8(JSON.stringify({ kraken: "dice-pack", version: 1, name, author, sets: [set] }));
    writeFileSync(path.join(zipped, "Win.kpack"), zipSync({ "extra\\dice.json": json("Wrong", ""), "kraken-pack.json": strToU8(JSON.stringify({ format: "kraken-pack", kind: "dice-pack", name: "Win", author: "" })), "dice.json": json("Win", "Ann"), "textures\\face.png": new Uint8Array([1, 2, 3]) }, { level: 0 }));
    const bomb = Buffer.from(zipSync({ "dice.json": json("Bomb", "Ann"), "textures/face.png": new Uint8Array(40 * 1024 * 1024) }, { level: 9 }));
    // The central directory's unpacked size of the picture made small (a forged header).
    for (let at = bomb.length - 22; at >= 0; at--) {
      if (bomb.readUInt32LE(at) === 0x02014b50 && bomb.toString("utf8", at + 46, at + 46 + bomb.readUInt16LE(at + 28)) === "textures/face.png") bomb.writeUInt32LE(100, at + 24);
    }
    writeFileSync(path.join(zipped, "Bomb.zip"), bomb);
    const read = createDicePacks({ folder: zipped, lookOf: table.diceLook });
    const win = read.list().find((item) => item.id === "Win");
    check(win?.name === "Win" && win.sets.length === 1 && win.problems.length === 0 && win.author === "Ann", `a Windows zip's pictures, its own dice.json and dice.json's author are read (${JSON.stringify(win)})`);
    check(read.file("Win/textures/face.png")?.bytes.length === 3, "a picture named with \\ in the zip is served");
    check(read.file("Bomb/textures/face.png") === null, "a picture that unpacks to more than its zip says is refused, not unpacked whole");
  }

  // 5. A broken work folder fails, and is not packed.
  const broken = path.join(work, "Broken");
  mkdirSync(broken);
  writeFileSync(path.join(broken, "dice.json"), JSON.stringify({ kraken: "dice-pack", version: 1, name: "Broken", sets: [{ name: "Grey on grey", theme: "marble", body: "#555555", ink: "#666666" }, { name: "Lost", texture: "gone.webp", body: "#000000", ink: "#ffffff" }, { name: "Odd", theme: "plaid", body: "#000000", ink: "#ffffff", shine: 2 }] }));
  const bad = python("check", broken);
  check(bad.status === 1 && /too alike/.test(bad.stdout) && /gone\.webp/.test(bad.stdout) && /plaid/.test(bad.stdout) && /"shine"/.test(bad.stdout), "check fails a broken folder: unreadable ink, a missing picture, an unknown theme, an unknown field");
  check(python("make", broken, "--out", dice).status !== 0, "make refuses a broken folder");

  // 6. A texture that does not tile fails; the same texture made seamless passes.
  const tile = path.join(work, "Tile");
  mkdirSync(tile);
  execFileSync("python", ["-c", "from PIL import Image, ImageDraw\nim = Image.new('RGB', (512, 512), (40, 40, 40))\nd = ImageDraw.Draw(im)\nd.rectangle((0, 0, 255, 511), fill=(200, 200, 200))\nim.save(r'" + path.join(tile, "half.png") + "')\nsm = Image.new('RGB', (512, 512), (90, 70, 50))\nsm.save(r'" + path.join(tile, "flat.png") + "')"]);
  writeFileSync(path.join(tile, "dice.json"), JSON.stringify({ kraken: "dice-pack", version: 1, name: "Tile", sets: [{ name: "Half", texture: "half.png", body: "#202020", ink: "#ff2020" }] }));
  check(/does not tile/.test(python("check", tile).stdout), "a texture whose edges do not meet fails");
  writeFileSync(path.join(tile, "dice.json"), JSON.stringify({ kraken: "dice-pack", version: 1, name: "Tile", sets: [{ name: "Flat", texture: "flat.png", body: "#5a4632", ink: "#f4ecd8" }] }));
  check(python("check", tile).status === 0, "an even, seamless texture passes");
} finally {
  rmSync(work, { recursive: true, force: true });
}

console.log(report.join("\n"));
if (failures.length) {
  console.log(failures.map((line) => `FAIL ${line}`).join("\n"));
  process.exit(1);
}
console.log(`check-dice-skill: all ${report.length} checks pass`);
