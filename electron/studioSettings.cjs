"use strict";
// The GM's folders kept in the studio folder's settings.json (electron/backend.cjs reads and writes the file):
// Map Studio's art (Dungeondraft packs, art packs) and Foundry VTT's data folder (foundryData.cjs). Pure, so a
// Node check proves that saving one never drops another.
const folderList = (value) => (Array.isArray(value) ? [...new Set(value.filter((folder) => typeof folder === "string" && folder.trim()).map((folder) => folder.trim().slice(0, 400)))].slice(0, 30) : []);
const folderOf = (value) => (typeof value === "string" ? value.trim().slice(0, 400) : "");

// The file's contents (parsed JSON, or anything) as the settings.
function readStudioSettings(raw) {
  const settings = raw && typeof raw === "object" ? raw : {};
  return { dungeondraftFolders: folderList(settings.dungeondraftFolders), packFolders: folderList(settings.packFolders), foundryDataFolder: folderOf(settings.foundryDataFolder) };
}

// The settings after a change: only the keys given change ("" clears Foundry's folder: Maelstrom finds it again).
function nextStudioSettings(now, input) {
  const was = readStudioSettings(now);
  return {
    dungeondraftFolders: input?.dungeondraftFolders !== undefined ? folderList(input.dungeondraftFolders) : was.dungeondraftFolders,
    packFolders: input?.packFolders !== undefined ? folderList(input.packFolders) : was.packFolders,
    foundryDataFolder: input?.foundryDataFolder !== undefined ? folderOf(input.foundryDataFolder) : was.foundryDataFolder,
  };
}

module.exports = { readStudioSettings, nextStudioSettings, folderList };
