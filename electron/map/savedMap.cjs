const { text } = require("./values.cjs");
const { MAX_TEMPLATES, MAX_TOKENS, cleanToken, cleanTemplate, cleanLight } = require("./tokens.cjs");
const { cleanLabel, cleanGroup, MAX_DRAWINGS } = require("./annotations.cjs");
const { cleanMask, cleanSettings, cleanDeathMarker, MAX_DEATH_MARKERS, cleanDrawing, cleanFx, cleanVfxProp, MAX_TILES, cleanTile } = require("./layers.cjs");
const { cleanRegion, MAX_REGIONS, cleanMapSound, MAX_MAP_SOUNDS } = require("./regions.cjs");

// Apply the same limits when opening a saved scene and editing a live map (aligned with Map Studio).
const MAX_WALLS = 20000;
const MAX_SCENES = 2000;

function savedMap(value, cleanWall) {
  const tokens = {};
  const doors = {};
  const sight = {};
  const locked = {};
  const settings = {};
  const lights = {};
  const drawings = {};
  const deathMarkers = {};
  const walls = {};
  const masks = {};
  const labels = {};
  const groups = {};
  const fx = {};
  const vfxProps = {};
  const tiles = {};
  const templates = {};
  const frames = value && typeof value === "object" && value.frames && typeof value.frames === "object" ? Object.fromEntries(Object.entries(value.frames).slice(0, MAX_SCENES)) : {};
  // The characters that have had a token on each scene (a player cannot take
  // theirs off and put it back somewhere else: the GM places it again).
  const entered = {};
  // Map Studio's project for an image (its editor's own record, kept so the
  // next open is exact) and the picture it painted (a file kept beside the
  // campaign: its name and version), by scene id.
  const studio = value && typeof value === "object" && value.studio && typeof value.studio === "object" ? Object.fromEntries(Object.entries(value.studio).slice(0, MAX_SCENES).filter(([, item]) => item && typeof item === "object")) : {};
  // What each player has seen of each scene (fog of war, FG's and Foundry's
  // explored areas): kept by the host, saved with the campaign, sent to that player alone.
  const explored = {};
  const regions = {};
  const sounds = {};
  if (!value || typeof value !== "object") return { tokens, doors, sight, locked, settings, lights, drawings, deathMarkers, walls, masks, labels, groups, fx, vfxProps, tiles, frames, entered, studio, explored, regions, sounds, templates };
  for (const [sceneId, list] of Object.entries(value.sounds ?? {}).slice(0, MAX_SCENES)) if (Array.isArray(list)) sounds[sceneId.slice(0, 80)] = list.map(cleanMapSound).filter(Boolean).slice(0, MAX_MAP_SOUNDS);
  for (const [sceneId, list] of Object.entries(value.regions ?? {}).slice(0, MAX_SCENES)) if (Array.isArray(list)) regions[sceneId.slice(0, 80)] = list.map(cleanRegion).filter(Boolean).slice(0, MAX_REGIONS);
  for (const [sceneId, row] of Object.entries(value.explored ?? {}).slice(0, MAX_SCENES)) {
    if (!row || typeof row !== "object") continue;
    explored[sceneId.slice(0, 80)] = Object.fromEntries(
      Object.entries(row)
        .slice(0, 40)
        .filter(([, list]) => Array.isArray(list))
        .map(([name, list]) => [name.slice(0, 24), list.filter((polygon) => Array.isArray(polygon) && polygon.length >= 6 && polygon.length <= 8000).map((polygon) => polygon.map((value) => Math.round(Number(value) || 0))).slice(-EXPLORED_KEPT)]),
    );
  }
  for (const [sceneId, list] of Object.entries(value.templates ?? {}).slice(0, MAX_SCENES)) if (Array.isArray(list)) templates[sceneId.slice(0, 80)] = list.map(cleanTemplate).filter(Boolean).slice(-MAX_TEMPLATES);
  for (const [sceneId, list] of Object.entries(value.deathMarkers ?? {}).slice(0, MAX_SCENES)) {
    if (Array.isArray(list)) deathMarkers[sceneId.slice(0, 80)] = list.map(cleanDeathMarker).filter(Boolean).slice(-MAX_DEATH_MARKERS);
  }
  for (const [sceneId, list] of Object.entries(value.entered ?? {}).slice(0, MAX_SCENES)) if (Array.isArray(list)) entered[sceneId.slice(0, 80)] = list.map((id) => text(id, "").slice(0, 160)).filter(Boolean).slice(0, 1000);
  for (const [sceneId, list] of Object.entries(value.tiles ?? {}).slice(0, MAX_SCENES)) if (Array.isArray(list)) tiles[sceneId.slice(0, 80)] = list.map(cleanTile).filter(Boolean).slice(0, MAX_TILES);
  for (const [sceneId, list] of Object.entries(value.fx ?? {}).slice(0, MAX_SCENES)) if (Array.isArray(list)) fx[sceneId.slice(0, 80)] = list.map(cleanFx).filter(Boolean).slice(0, 20);
  for (const [sceneId, list] of Object.entries(value.vfxProps ?? {}).slice(0, MAX_SCENES)) if (Array.isArray(list)) vfxProps[sceneId.slice(0, 80)] = list.map(cleanVfxProp).filter(Boolean).slice(0, 80);
  for (const [sceneId, list] of Object.entries(value.labels ?? {}).slice(0, MAX_SCENES)) if (Array.isArray(list)) labels[sceneId.slice(0, 80)] = list.map(cleanLabel).filter(Boolean).slice(0, 2000);
  for (const [sceneId, list] of Object.entries(value.groups ?? {}).slice(0, MAX_SCENES)) if (Array.isArray(list)) groups[sceneId.slice(0, 80)] = list.map(cleanGroup).filter(Boolean).slice(0, 100);
  for (const [sceneId, mask] of Object.entries(value.masks ?? {}).slice(0, MAX_SCENES)) masks[sceneId.slice(0, 80)] = cleanMask(mask);
  for (const [sceneId, list] of Object.entries(value.walls ?? {}).slice(0, MAX_SCENES)) {
    if (Array.isArray(list)) walls[sceneId.slice(0, 80)] = list.map(cleanWall).filter(Boolean).slice(0, MAX_WALLS);
  }
  for (const [sceneId, list] of Object.entries(value.tokens ?? {}).slice(0, MAX_SCENES)) {
    if (!Array.isArray(list)) continue;
    tokens[sceneId.slice(0, 80)] = list.map(cleanToken).filter(Boolean).slice(0, MAX_TOKENS);
  }
  for (const [sceneId, row] of Object.entries(value.doors ?? {}).slice(0, MAX_SCENES)) {
    if (!row || typeof row !== "object") continue;
    doors[sceneId.slice(0, 80)] = Object.fromEntries(
      Object.entries(row)
        .filter(([, state]) => [0, 1, 2].includes(state))
        .slice(0, 2000),
    );
  }
  for (const [sceneId, on] of Object.entries(value.sight ?? {}).slice(0, MAX_SCENES)) sight[sceneId.slice(0, 80)] = Boolean(on);
  for (const [sceneId, on] of Object.entries(value.locked ?? {}).slice(0, MAX_SCENES)) locked[sceneId.slice(0, 80)] = Boolean(on);
  for (const [sceneId, row] of Object.entries(value.settings ?? {}).slice(0, MAX_SCENES)) settings[sceneId.slice(0, 80)] = cleanSettings(row);
  for (const [sceneId, list] of Object.entries(value.lights ?? {}).slice(0, MAX_SCENES)) {
    if (Array.isArray(list)) lights[sceneId.slice(0, 80)] = list.map(cleanLight).filter(Boolean).slice(0, 500);
  }
  for (const [sceneId, list] of Object.entries(value.drawings ?? {}).slice(0, MAX_SCENES)) {
    if (Array.isArray(list)) drawings[sceneId.slice(0, 80)] = list.map(cleanDrawing).filter(Boolean).slice(-MAX_DRAWINGS);
  }
  const wallsCleared = {};
  const lightsCleared = {};
  for (const [sceneId, on] of Object.entries(value.wallsCleared ?? {}).slice(0, MAX_SCENES)) if (on) wallsCleared[sceneId.slice(0, 80)] = true;
  for (const [sceneId, on] of Object.entries(value.lightsCleared ?? {}).slice(0, MAX_SCENES)) if (on) lightsCleared[sceneId.slice(0, 80)] = true;
  return { tokens, doors, sight, locked, settings, lights, drawings, deathMarkers, walls, masks, labels, groups, fx, vfxProps, tiles, frames, entered, studio, explored, regions, sounds, templates, wallsCleared, lightsCleared };
}
// Explored areas kept per player and scene (geometry.mjs EXPLORED_CAP).
const EXPLORED_KEPT = 400;

module.exports = { savedMap, MAX_WALLS, MAX_SCENES };
