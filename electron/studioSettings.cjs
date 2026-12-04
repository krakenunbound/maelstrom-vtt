// The GM's folder settings, kept in settings.json in the studio folder (electron/backend.cjs): Map Studio's art
// folders (Dungeondraft packs, art packs) and the Fantasy Grounds and Foundry VTT data folders ("" = found by itself).
// A change keeps every other key the file holds, so one setting never drops another.
const folderList = (value) => (Array.isArray(value) ? [...new Set(value.filter((folder) => typeof folder === "string" && folder.trim()).map((folder) => folder.trim().slice(0, 400)))].slice(0, 30) : []);
const oneFolder = (value) => (typeof value === "string" ? value.trim().slice(0, 400) : "");

// The file's settings, cleaned.
function readSettings(raw) {
  const settings = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  return { dungeondraftFolders: folderList(settings.dungeondraftFolders), packFolders: folderList(settings.packFolders), fgDataFolder: oneFolder(settings.fgDataFolder), foundryDataFolder: oneFolder(settings.foundryDataFolder) };
}
// What to write: the file as it was, with the keys the input names changed.
function mergeSettings(raw, input) {
  const now = readSettings(raw);
  const pick = (key, clean) => (input?.[key] !== undefined ? clean(input[key]) : now[key]);
  return {
    ...(raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}),
    dungeondraftFolders: pick("dungeondraftFolders", folderList),
    packFolders: pick("packFolders", folderList),
    fgDataFolder: pick("fgDataFolder", oneFolder),
    foundryDataFolder: pick("foundryDataFolder", oneFolder),
  };
}

// The names the Foundry checks use: the settings read, and a change applied (every other key the file holds kept).
const readStudioSettings = readSettings;
const nextStudioSettings = (raw, input) => mergeSettings(raw, input);

module.exports = { folderList, oneFolder, readSettings, mergeSettings, readStudioSettings, nextStudioSettings };
