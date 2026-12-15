"use strict";
// Foundry VTT's data folder (Data: its modules, systems and worlds), worked out in this order:
//   1. the folder the GM chose in Maelstrom (Settings > Table & Tools, or kraken_studio foundryDataFolder);
//   2. Foundry's own setting: its Config/options.json "dataPath" (the user data folder, holding Data), where
//      Foundry keeps it on this computer;
//   3. Foundry's default place.
// Pure (everything it reads is passed in or read here), so Node checks prove it without the app.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

// Foundry's own user data folder (Config, Data, Logs) by default, per system.
function foundryHome({ platform = process.platform, env = process.env, home = os.homedir() } = {}) {
  if (platform === "win32") return path.join(env.LOCALAPPDATA || path.join(home, "AppData", "Local"), "FoundryVTT");
  if (platform === "darwin") return path.join(home, "Library", "Application Support", "FoundryVTT");
  return path.join(home, ".local", "share", "FoundryVTT");
}

// A folder named as Foundry's user data folder or as its Data folder: the Data folder (the one holding modules).
function dataOf(folder, exists = fs.existsSync) {
  const given = String(folder ?? "").trim();
  if (!given) return "";
  if (exists(path.join(given, "Data", "modules")) || (!exists(path.join(given, "modules")) && exists(path.join(given, "Data")))) return path.join(given, "Data");
  return given;
}

// Foundry's own data path setting (Config/options.json dataPath), or "".
function foundryOwnDataPath({ platform, env, home, readFile = (file) => fs.readFileSync(file, "utf8") } = {}) {
  try {
    const options = JSON.parse(readFile(path.join(foundryHome({ platform, env, home }), "Config", "options.json")));
    return typeof options?.dataPath === "string" ? options.dataPath.trim() : "";
  } catch {
    return "";
  }
}

// { folder, from: "env" | "settings" | "foundry" | "default" }.
function foundryDataFolder({ given = "", platform, env = process.env, home, readFile, exists = fs.existsSync } = {}) {
  const fromEnv = String(env?.FOUNDRY_DATA ?? "").trim();
  if (fromEnv) return { folder: dataOf(fromEnv, exists), from: "env" };
  const chosen = String(given ?? "").trim();
  if (chosen) return { folder: dataOf(chosen, exists), from: "settings" };
  const own = foundryOwnDataPath({ platform, env, home, readFile });
  if (own) return { folder: dataOf(own, exists), from: "foundry" };
  return { folder: path.join(foundryHome({ platform, env, home }), "Data"), from: "default" };
}

// For the command-line tools (the conversion gate, the repair): a module named by its folder, its zip, or its id in
// the Data folder Maelstrom reads (FOUNDRY_DATA, else the GM's setting in Maelstrom's studio settings.json, else
// Foundry's own). Throws when it is not there.
function foundryModulePath(name, { env = process.env, home = os.homedir() } = {}) {
  if (fs.existsSync(name)) return name;
  let given = env.FOUNDRY_DATA ?? "";
  if (!given) {
    try {
      const settings = path.join(env.APPDATA || path.join(home, ".config"), "kraken-vtt", "studio", "settings.json");
      given = String(JSON.parse(fs.readFileSync(settings, "utf8")).foundryDataFolder ?? "");
    } catch {
      given = "";
    }
  }
  const at = path.join(foundryDataFolder({ given, env, home }).folder, "modules", String(name));
  if (!fs.existsSync(at)) throw new Error(`No Foundry module "${name}" at ${at}.`);
  return at;
}

module.exports = { foundryDataFolder, foundryHome, foundryOwnDataPath, dataOf, foundryModulePath };
