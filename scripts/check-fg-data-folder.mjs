// The Fantasy Grounds data folder is a setting (Settings > Table & Tools > Other programs' data folders,
// kraken_folders action data), and Maelstrom reads FG's own Data folder setting before guessing:
//   - the order: KRAKEN_FG_DATA, the GM's choice, FG's own setting (the registry's DataDir value alone), FG's default;
//   - FG's DataDir read from `reg query` output (REG_SZ, REG_EXPAND_SZ with %VARIABLES%, none);
//   - the books' modules folder and the FG decals follow a change at once (no restart);
//   - a change to one folder setting keeps the others (Foundry's folder was dropped when Map Studio's were saved);
//   - the agent tool sets and reads them through the same path as the Settings control.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const fgModule = require("../electron/importers/fgModule.cjs");
const { createBookShelf } = require("../electron/books.cjs");
const { createDecalLibrary } = require("../electron/decals.cjs");
const { mergeSettings, readSettings } = require("../electron/studioSettings.cjs");
const { callTool, listTools } = require("../electron/agent/tools.cjs");
function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const done = [];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kraken-fg-data-"));
try {
  // FG's own setting, as `reg query "HKCU\Software\SmiteWorks\Fantasy Grounds" /v DataDir` prints it.
  const reg = (type, value) => `\r\nHKEY_CURRENT_USER\\Software\\SmiteWorks\\Fantasy Grounds\r\n    DataDir    ${type}    ${value}\r\n\r\n`;
  assert(fgModule.parseFgDataDir(reg("REG_SZ", "D:\\Games\\FG Data\\")) === "D:\\Games\\FG Data", "REG_SZ, its trailing slash dropped");
  assert(fgModule.parseFgDataDir(reg("REG_EXPAND_SZ", "%HOMEDRIVE%\\FG"), { HOMEDRIVE: "E:" }) === "E:\\FG", "REG_EXPAND_SZ expanded");
  assert(fgModule.parseFgDataDir("ERROR: The system was unable to find the specified registry key or value.") === "", "no DataDir: nothing");
  done.push("FG's DataDir read from the registry's answer");

  // The order.
  const chosen = path.join(dir, "Chosen FG");
  const envFolder = path.join(dir, "Env FG");
  for (const folder of [chosen, envFolder]) fs.mkdirSync(path.join(folder, "decals"), { recursive: true });
  fs.writeFileSync(path.join(chosen, "decals", "Chosen Decal.png"), "x");
  const saved = process.env.KRAKEN_FG_DATA;
  delete process.env.KRAKEN_FG_DATA;
  const before = fgModule.fgDataFolderInfo();
  assert(["fg", "default"].includes(before.from) && before.folder, `nothing chosen: FG's own or its default: ${JSON.stringify(before)}`);
  const shelf = createBookShelf({ folder: () => path.join(fgModule.fgDataFolder(), "modules") });
  const decals = createDecalLibrary({ folder: path.join(dir, "assets"), fgData: () => fgModule.fgDataFolder() });
  assert(!decals.list().some((item) => item.id === "fg/Chosen Decal.png"), "not yet the chosen folder's decal");
  fgModule.setFgDataFolder(`  ${chosen}  `);
  assert(fgModule.fgDataFolderInfo().from === "setting" && fgModule.fgDataFolder() === chosen, `the GM's choice: ${JSON.stringify(fgModule.fgDataFolderInfo())}`);
  assert(shelf.folder === path.join(chosen, "modules"), `the books' modules folder follows: ${shelf.folder}`);
  decals.forget();
  assert(decals.list().some((item) => item.id === "fg/Chosen Decal.png"), "the FG decals follow");
  process.env.KRAKEN_FG_DATA = envFolder;
  assert(fgModule.fgDataFolderInfo().from === "env" && fgModule.fgDataFolder() === envFolder, "KRAKEN_FG_DATA first");
  delete process.env.KRAKEN_FG_DATA;
  fgModule.setFgDataFolder("");
  assert(fgModule.fgDataFolderInfo().folder === before.folder, "\"\": found by itself again");
  if (saved !== undefined) process.env.KRAKEN_FG_DATA = saved;
  done.push("KRAKEN_FG_DATA, then the GM's choice, then FG's own or its default; the modules folder and FG decals follow a change");

  // One setting changed keeps the rest.
  const file = { dungeondraftFolders: ["D:/DD"], foundryDataFolder: "F:/Foundry/Data", somethingNewer: 1 };
  const next = mergeSettings(file, { packFolders: ["E:/Packs"] });
  assert(next.foundryDataFolder === "F:/Foundry/Data" && next.somethingNewer === 1 && next.dungeondraftFolders.join() === "D:/DD" && next.packFolders.join() === "E:/Packs" && next.fgDataFolder === "", `Map Studio's folders saved, the others kept: ${JSON.stringify(next)}`);
  const fg = mergeSettings(next, { fgDataFolder: " G:/FG ", foundryDataFolder: "" });
  assert(readSettings(fg).fgDataFolder === "G:/FG" && fg.foundryDataFolder === "" && fg.packFolders.join() === "E:/Packs", `the data folders set and cleared: ${JSON.stringify(fg)}`);
  done.push("a change to one folder setting keeps the others");

  // The agent tool: the same call the Settings control makes.
  const schema = listTools().find((tool) => tool.name === "kraken_folders").inputSchema.properties;
  assert(schema.action.enum.includes("data") && schema.fgDataFolder && schema.foundryDataFolder, "kraken_folders action data");
  const asked = [];
  const ctx = { folders: { list: () => [], refresh: () => [], data: async (input) => (asked.push(input), { fgDataFolder: input?.fgDataFolder ?? "" }) } };
  await callTool("kraken_folders", { action: "data" }, ctx);
  const result = await callTool("kraken_folders", { action: "data", fgDataFolder: "G:/FG" }, ctx);
  assert(!result.isError && asked[0] === null && asked[1]?.fgDataFolder === "G:/FG" && !("foundryDataFolder" in asked[1]), `read, then set only what was given: ${JSON.stringify(asked)}`);
  const settingsUi = fs.readFileSync(new URL("../src/ui/settings/SystemPanels.tsx", import.meta.url), "utf8");
  assert(/data-action=\{`data-folder-pick-\$\{kind\}`\}/.test(settingsUi) && /<DataFoldersSetting \/>/.test(settingsUi), "the Settings control is there");
  done.push("kraken_folders data reads and sets them, as Settings > Table & Tools does");
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log(`ok fg data folder: ${done.join("; ")}`);
