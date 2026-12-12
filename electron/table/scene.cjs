const { text, num } = require("./values.cjs");
const doorKinds = require("../../shared/map/doors.mjs");

function sanitizeScene(input) {
  if (!input || typeof input !== "object") return null;
  const width = num(input.width, 0);
  const height = num(input.height, 0);
  if (width <= 0 || height <= 0 || width > 100000 || height > 100000) return null;
  const grid = input.grid && typeof input.grid === "object" ? input.grid : {};
  const lights = [];
  for (const [index, light] of (Array.isArray(input.lights) ? input.lights : []).entries()) {
    // Foundry's hidden lights are switched off; the GM can turn them on.
    if (!light || typeof light !== "object") continue;
    if (lights.length >= 500) break;
    lights.push({
      id: text(light.id, `light-${index}`).slice(0, 80),
      x: num(light.x, 0),
      y: num(light.y, 0),
      brightPx: Math.max(0, num(light.brightPx, 0)),
      dimPx: Math.max(0, num(light.dimPx, 0)),
      bright: num(light.bright, 0),
      dim: num(light.dim, 0),
      units: text(light.units, "ft").slice(0, 12),
      color: text(light.color, "#ffb347").slice(0, 32),
      hidden: Boolean(light.hidden),
      // Its animation (a Foundry module's: torch, pulse, wave, fog, ghost, twinkle, chroma...), how fast (0..1).
      ...(typeof light.animation === "string" && /^[a-z]{1,20}$/.test(light.animation) ? { animation: light.animation, speed: Math.min(1, Math.max(0, num(light.speed, 0.5))) } : {}),
    });
  }
  const tokens = [];
  for (const [index, token] of (Array.isArray(input.tokens) ? input.tokens : []).entries()) {
    if (!token || typeof token !== "object") continue;
    if (tokens.length >= 300) break;
    tokens.push({
      id: text(token.id, `token-${index}`).slice(0, 80),
      name: text(token.name, "Creature").slice(0, 48),
      x: num(token.x, 0),
      y: num(token.y, 0),
      width: Math.max(1, num(token.width, 100)),
      height: Math.max(1, num(token.height, 100)),
      disposition: num(token.disposition, 0),
      hidden: Boolean(token.hidden) || Number(token.disposition) === -2,
    });
  }
  // Walls stay on the host: players are sent what they can see, never the walls.
  const walls = [];
  for (const [index, wall] of (Array.isArray(input.walls) ? input.walls : []).entries()) {
    if (!wall || typeof wall !== "object") continue;
    if (walls.length >= 5000) break;
    const coords = [wall.x1, wall.y1, wall.x2, wall.y2].map((value) => num(value, NaN));
    if (coords.some((value) => !Number.isFinite(value))) continue;
    walls.push({
      id: text(wall.id, `wall-${index}`).slice(0, 80),
      x1: coords[0],
      y1: coords[1],
      x2: coords[2],
      y2: coords[3],
      sight: num(wall.sight, 20),
      move: num(wall.move, 20),
      door: num(wall.door, 0),
      ds: num(wall.ds, 0),
      dir: num(wall.dir, 0),
      light: num(wall.light, 20),
      threshold: num(wall.threshold, 0) > 0 ? num(wall.threshold, 0) : null,
      // What the door is made of, where the map says (a Foundry wall's door sound: sceneObjects.ts readWalls).
      ...(doorKinds.cleanDoorKind(wall.doorKind) ? { doorKind: doorKinds.cleanDoorKind(wall.doorKind) } : {}),
      ...(doorKinds.cleanDoorSounds(wall.doorSounds) ? { doorSounds: doorKinds.cleanDoorSounds(wall.doorSounds) } : {}),
    });
  }
  // A bundle's regions (traps, difficult terrain, teleports): the host keeps them (mapState.cjs), never a player.
  const regions = (Array.isArray(input.regions) ? input.regions : [])
    .filter((region) => region && typeof region === "object")
    .slice(0, 300)
    .map((region, index) => ({
      id: text(region.id, `region-${index}`).slice(0, 60),
      name: text(region.name, "Region").slice(0, 120),
      trap: Boolean(region.trap),
      kind: ["trap", "pit", "difficult", "teleport"].includes(region.kind) ? region.kind : null,
      note: typeof region.note === "string" ? region.note.slice(0, 4000) : "",
      cost: num(region.cost, 2),
      // A teleport's destination (stairs to another floor's map): a scene and a point.
      ...(region.to && typeof region.to === "object" && typeof region.to.sceneId === "string" ? { to: { sceneId: text(region.to.sceneId, "").slice(0, 80), x: num(region.to.x, 0), y: num(region.to.y, 0) } } : {}),
      polygons: (Array.isArray(region.polygons) ? region.polygons : []).filter((points) => Array.isArray(points) && points.length >= 6 && points.length <= 2000).slice(0, 20).map((points) => points.map((value) => num(value, 0))),
    }));
  return {
    id: text(input.id, "scene").slice(0, 80),
    name: text(input.name, "Scene").slice(0, 80),
    regions,
    width,
    height,
    padding: Math.min(2, Math.max(0, num(input.padding, 0))),
    backgroundColor: text(input.backgroundColor, "#000000").slice(0, 32),
    grid: {
      size: Math.max(1, num(grid.size, 100)),
      type: num(grid.type, 1),
      color: text(grid.color, "#000000").slice(0, 20),
      alpha: Math.min(1, Math.max(0, num(grid.alpha, 0.2))),
      distance: Math.max(0, num(grid.distance, 5)),
      units: text(grid.units, "ft").slice(0, 12),
    },
    offsetX: num(input.offsetX, 0),
    offsetY: num(input.offsetY, 0),
    scaleX: num(input.scaleX, 1) || 1,
    scaleY: num(input.scaleY, 1) || 1,
    anchorX: Math.min(1, Math.max(0, num(input.anchorX, 0))),
    anchorY: Math.min(1, Math.max(0, num(input.anchorY, 0))),
    fit: ["fill", "contain", "cover", "width", "height"].includes(input.fit) ? input.fit : "fill",
    lights,
    tokens,
    walls,
    darkness: Math.min(1, Math.max(0, num(input.darkness, 0))),
    // A map's own switches (FG's): movement locked when it opens, players may not draw, the GM's vision preview.
    tokenLock: input.tokenLock === true,
    playerDrawing: input.playerDrawing !== false,
    previewVision: input.previewVision === true,
    // FG's ambient light: its colour (a tint), how dark it leaves the map, the areas it falls in (none: everywhere).
    ambient:
      input.ambient && typeof input.ambient === "object"
        ? {
            color: /^#[0-9a-f]{6}$/i.test(String(input.ambient.color ?? "")) ? String(input.ambient.color) : null,
            darkness: Math.min(1, Math.max(0, num(input.ambient.darkness, 0))),
            areas: (Array.isArray(input.ambient.areas) ? input.ambient.areas : []).filter((points) => Array.isArray(points) && points.length >= 6 && points.length <= 4000).slice(0, 50).map((points) => points.map((value) => num(value, 0))),
          }
        : null,
  };
}

module.exports = { sanitizeScene };
