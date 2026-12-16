"use strict";
// Clean-room multi-floor scene archive helper.
// A floor is a standard campaign map bundle whose base picture is immutable.
// Further saves use the same scene master's paint and geometry as the table.
const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { zipSync, strToU8 } = require("fflate");

async function defaultStoreMap(home, file, zip, meta) {
  const dir = path.join(home, "maps");
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, `${file}.zip`), zip);
  await fs.writeFile(path.join(dir, `${file}.json`), JSON.stringify(meta, null, 2));
}

async function campaignFloor(home, homeSceneId, { file, name, bytes }, check = () => {}, storeMap = defaultStoreMap) {
  const grid = { size: 100, type: 1, distance: 5, units: "ft" };
  let meta;
  if (file) {
    if (!/^[a-f0-9]{64}$/.test(file)) throw new Error("Invalid floor reference.");
    const base = path.join(home, "maps", file);
    try {
      meta = JSON.parse(await fs.readFile(`${base}.json`, "utf8"));
      await fs.access(`${base}.zip`);
    } catch {
      throw new Error("Floor unavailable in this campaign. Restore its saved map first.");
    }
    if (meta.homeSceneId !== homeSceneId || !/^floor-[a-f0-9]{32}$/.test(meta.sceneId)) {
      throw new Error("That floor does not belong to this map.");
    }
  } else {
    const { width, height } = await require("sharp")(bytes, { limitInputPixels: 120000000 }).metadata();
    if (width < 100 || height < 100 || width > 16384 || height > 16384) {
      throw new Error("Invalid floor picture dimensions.");
    }
    const cleanName = String(name ?? "").trim().slice(0, 120) || "Floor";
    const sceneId = `floor-${crypto.randomBytes(16).toString("hex")}`;
    const scene = { _id: sceneId, name: cleanName, width, height, padding: 0, grid, background: { src: "floor.webp" } };
    const bundle = { adventureData: { name: cleanName, scenes: [scene] } };
    const zip = zipSync({ "bundle.json": strToU8(JSON.stringify(bundle)), "floor.webp": bytes }, { level: 0, mtime: new Date(2000, 0, 1) });
    file = crypto.createHash("sha256").update(zip).digest("hex");
    meta = { name: cleanName, sceneId, homeSceneId, width, height, summary: "Map Studio floor", warning: "" };
    check();
    await storeMap(home, file, zip, meta);
  }
  check();
  const { sceneId, width, height } = meta;
  return { file, sceneId, scene: { id: sceneId, name: meta.name, width, height, padding: 0, grid } };
}

module.exports = { campaignFloor };
