// Foundry VTT's data folder (electron/foundryData.cjs, electron/studioSettings.cjs): the GM's choice in Settings >
// Table & Tools (kept when Map Studio's folders are saved), else Foundry's own data path setting (its
// Config/options.json dataPath), else Foundry's default place; kraken_studio sets it; the assistant may not.
//   node scripts/check-foundry-data-folder.mjs
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const { foundryDataFolder, dataOf } = require("../electron/foundryData.cjs");
const { nextStudioSettings, readStudioSettings } = require("../electron/studioSettings.cjs");
const { listTools, callTool } = require("../electron/agent/tools.cjs");
const { touchesDisk } = require("../electron/assistant.cjs");

function assert(ok, message) {
  if (!ok) throw new Error(message);
}

// Saving Map Studio's folders keeps Foundry's folder (it was dropped), and clearing it is possible.
const saved = { dungeondraftFolders: ["D:/dd"], packFolders: ["D:/art"], foundryDataFolder: "E:/Foundry/Data" };
const afterArt = nextStudioSettings(saved, { packFolders: ["D:/art", "D:/more"] });
assert(afterArt.foundryDataFolder === "E:/Foundry/Data" && afterArt.packFolders.length === 2 && afterArt.dungeondraftFolders[0] === "D:/dd", `Map Studio's folders saved keep Foundry's: ${JSON.stringify(afterArt)}`);
assert(nextStudioSettings(saved, { foundryDataFolder: "" }).foundryDataFolder === "" && nextStudioSettings({}, { foundryDataFolder: " F:/FVTT " }).foundryDataFolder === "F:/FVTT", "set and cleared");
assert(readStudioSettings(null).foundryDataFolder === "" && readStudioSettings({ foundryDataFolder: 3 }).foundryDataFolder === "", "a missing or odd value is none");

// Where it is found.
const env = { LOCALAPPDATA: "C:/Users/gm/AppData/Local" };
const options = path.join("C:/Users/gm/AppData/Local", "FoundryVTT", "Config", "options.json");
const none = () => {
  throw new Error("no file");
};
const exists = (folders) => (at) => folders.includes(path.normalize(at));
const chosen = foundryDataFolder({ given: "E:/Foundry/Data", platform: "win32", env, readFile: () => JSON.stringify({ dataPath: "X:/ignored" }), exists: exists([path.normalize("E:/Foundry/Data/modules")]) });
assert(chosen.from === "settings" && path.normalize(chosen.folder) === path.normalize("E:/Foundry/Data"), `the GM's choice wins: ${JSON.stringify(chosen)}`);
const own = foundryDataFolder({ platform: "win32", env, readFile: (file) => (path.normalize(file) === path.normalize(options) ? JSON.stringify({ dataPath: "D:/FoundryData" }) : none()), exists: exists([path.normalize("D:/FoundryData/Data/modules")]) });
assert(own.from === "foundry" && path.normalize(own.folder) === path.normalize("D:/FoundryData/Data"), `Foundry's own dataPath (its user data folder, holding Data): ${JSON.stringify(own)}`);
const fallback = foundryDataFolder({ platform: "win32", env, readFile: none });
assert(fallback.from === "default" && path.normalize(fallback.folder) === path.normalize("C:/Users/gm/AppData/Local/FoundryVTT/Data"), `Foundry's default place: ${JSON.stringify(fallback)}`);
const linux = foundryDataFolder({ platform: "linux", env: {}, home: "/home/gm", readFile: none });
assert(linux.folder.replaceAll("\\", "/") === "/home/gm/.local/share/FoundryVTT/Data", `Linux: ${linux.folder}`);
// A folder named either way: the user data folder (holding Data) or the Data folder itself.
assert(path.normalize(dataOf("G:/FVTT", exists([path.normalize("G:/FVTT/Data/modules")]))) === path.normalize("G:/FVTT/Data") && path.normalize(dataOf("G:/FVTT/Data", exists([path.normalize("G:/FVTT/Data/modules")]))) === path.normalize("G:/FVTT/Data"), "either folder");

// The agent tool sets it (the GM's Settings field's twin); the assistant may not name a folder on the disk.
const tool = listTools().find((item) => item.name === "kraken_studio");
assert(tool.inputSchema.properties.foundryDataFolder?.type === "string", "kraken_studio takes foundryDataFolder");
let asked = null;
await callTool("kraken_studio", { action: "settings", foundryDataFolder: "E:/Foundry/Data" }, { studio: { settings: async (change) => ((asked = change), {}) } });
assert(JSON.stringify(asked) === JSON.stringify({ foundryDataFolder: "E:/Foundry/Data" }), `the tool sends only the change: ${JSON.stringify(asked)}`);
assert(touchesDisk("kraken_studio", { action: "settings", foundryDataFolder: "E:/Foundry/Data" }) && !touchesDisk("kraken_studio", { action: "settings" }), "the assistant may not set it");
console.log("ok foundry data folder: the GM's choice (kept when Map Studio's folders are saved), else Foundry's own dataPath, else its default; kraken_studio sets it");
