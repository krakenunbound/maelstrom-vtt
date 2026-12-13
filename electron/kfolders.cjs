const fs = require("fs");
const os = require("os");
const path = require("path");

// Maelstrom's folders, where the GM can see them: Documents/Maelstrom VTT, one
// folder for each kind of thing a GM (or an AI agent working for them) adds
// to Kraken: books (Packs), dice packs, dice towers, GM icons, background
// decals and desktop wallpapers. Each has a README.md saying what goes in it
// and how to make one, for a person and for an AI agent alike (from
// skills/kraken-content/folders, copied in, and brought up to date when
// Kraken is). The root README and AGENTS.md describe them all.
//
// KRAKEN_HOME moves the whole tree (a test's own); without it, a test's
// KRAKEN_PACKS (…/packs) puts the tree beside its packs, so no test ever
// writes into the GM's Documents.

const GUIDES = path.join(__dirname, "..", "skills", "kraken-content", "folders");
const MARK = "<!-- kraken-vtt guide";

// The folders, by what Kraken calls each kind.
const FOLDERS = {
  packs: "Packs",
  dice: "Dice",
  towers: "Dice Towers",
  gmicons: "GM Icons",
  decals: "Background Decals",
  wallpapers: "Wallpapers",
  // Maelstrom's optional character and creature art (electron/artPacks.cjs): the installer's Art packs page or the
  // start screen's downloads them here.
  artpacks: "Art Packs",
  // Sound packs (sound effects, ambience, music; electron/sounds.cjs reads them in place): the app ships only the
  // table's own sounds.
  soundpacks: "Sound Packs",
  // The GM's own tokens and portraits for every campaign (the art pickers' My tokens and My portraits); Tokens/Party
  // for the party's token.
  tokens: "Tokens",
  portraits: "Portraits",
};

function defaultUserData() {
  if (process.env.KRAKEN_USER_DATA) return process.env.KRAKEN_USER_DATA;
  if (process.platform === "win32") {
    const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
    return path.join(appData, "kraken-vtt");
  }
  if (process.platform === "darwin") return path.join(os.homedir(), "Library", "Application Support", "kraken-vtt");
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "kraken-vtt");
}

function configFile() {
  return path.join(defaultUserData(), "data-folder.txt");
}

function configuredRoot() {
  try {
    const raw = fs.readFileSync(configFile(), "utf8").replace(/^\uFEFF/, "").trim();
    if (raw) return path.resolve(raw);
  } catch {
    /* not configured yet */
  }
  return "";
}

function root() {
  if (process.env.KRAKEN_HOME) return process.env.KRAKEN_HOME;
  if (process.env.KRAKEN_PACKS) return path.dirname(process.env.KRAKEN_PACKS);
  const chosen = configuredRoot();
  if (chosen) return chosen;
  const maelstrom = path.join(os.homedir(), "Documents", "Maelstrom VTT");
  if (fs.existsSync(maelstrom)) return maelstrom;
  const legacy = path.join(os.homedir(), "Documents", "Kraken VTT");
  if (fs.existsSync(legacy)) return legacy;
  return maelstrom;
}

function setRoot(dir) {
  const clean = String(dir ?? "").trim();
  // NSIS replaces the entire application directory on upgrade. Check before
  // writing the preference so a rejected choice leaves the previous one intact.
  const archive = path.dirname(__dirname);
  if (clean && path.basename(archive) === "app.asar" && path.basename(path.dirname(archive)) === "resources") {
    const install = path.resolve(archive, "..", "..");
    const inside = (base, target) => {
      const rel = path.relative(base, target);
      return !path.isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + path.sep);
    };
    const target = path.resolve(clean);
    if (inside(install, target) || (fs.existsSync(target) && inside(fs.realpathSync.native(install), fs.realpathSync.native(target)))) {
      throw new Error("Choose a content folder outside the installation folder. Upgrades replace the application files.");
    }
  }
  const file = configFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!clean) {
    try {
      fs.rmSync(file, { force: true });
    } catch {
      /* ignore */
    }
  } else {
    fs.writeFileSync(file, `${path.resolve(clean)}\n`, "utf8");
  }
  readied = false;
  return root();
}

function reset() {
  readied = false;
}

function folderOf(kind) {
  if (kind === "packs" && process.env.KRAKEN_PACKS) return process.env.KRAKEN_PACKS;
  return path.join(root(), FOLDERS[kind] ?? kind);
}

// A guide is Kraken's when it carries the mark; one the GM wrote over is left alone.
function placeGuide(from, to) {
  try {
    const text = fs.readFileSync(from, "utf8");
    let old = null;
    try {
      old = fs.readFileSync(to, "utf8");
    } catch {
      /* not there yet */
    }
    if (old === text || (old !== null && !old.includes(MARK))) return;
    fs.writeFileSync(to, text);
  } catch {
    /* the folder still works without its guide */
  }
}

// Things that come with a folder the first time it is made (the example dice pack).
function copyTree(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const source = path.join(from, entry.name);
    const target = path.join(to, entry.name);
    if (entry.isDirectory()) copyTree(source, target);
    else if (!fs.existsSync(target)) fs.copyFileSync(source, target);
  }
}

let readied = false;
// Makes the tree and its guides; old assets (the app's data folder, before
// these folders) are copied in once, so nothing the GM added is lost.
function ready({ legacy = {} } = {}) {
  if (readied) return root();
  readied = true;
  try {
    const top = root();
    fs.mkdirSync(top, { recursive: true });
    placeGuide(path.join(GUIDES, "README.md"), path.join(top, "README.md"));
    placeGuide(path.join(GUIDES, "..", "SKILL.md"), path.join(top, "AGENTS.md"));
    for (const [kind, name] of Object.entries(FOLDERS)) {
      const folder = folderOf(kind);
      const fresh = !fs.existsSync(folder);
      fs.mkdirSync(folder, { recursive: true });
      placeGuide(path.join(GUIDES, name, "README.md"), path.join(folder, "README.md"));
      // The dice-set skill and its tool, where a GM shows them to an AI agent (skills/dice-set).
      if (kind === "dice") {
        const skill = path.join(__dirname, "..", "skills", "dice-set");
        placeGuide(path.join(skill, "SKILL.md"), path.join(folder, "DICE-SET-SKILL.md"));
        placeGuide(path.join(skill, "dice_pack.py"), path.join(folder, "dice_pack.py"));
      }
      const examples = path.join(GUIDES, name, "examples");
      if (fresh && fs.existsSync(examples)) copyTree(examples, folder);
      const old = legacy[kind];
      const moved = path.join(folder, ".kraken-moved");
      if (old && fs.existsSync(old) && !fs.existsSync(moved)) {
        for (const entry of fs.readdirSync(old, { withFileTypes: true })) {
          const target = path.join(folder, entry.name);
          if (entry.isFile() && !fs.existsSync(target)) fs.copyFileSync(path.join(old, entry.name), target);
        }
        fs.writeFileSync(moved, `Kraken copied what was in ${old} here on ${new Date().toISOString()}.\n`);
      }
    }
    return top;
  } catch (error) {
    console.error("could not make Kraken's folders", error);
    return root();
  }
}

module.exports = { root, setRoot, reset, configFile, folderOf, ready, FOLDERS };
