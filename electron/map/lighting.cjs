// Host map lighting, darkness, interior sunlight spill, equipped item lights, and token senses.
const lightingLib = require("../../shared/map/lighting.mjs");
const { cleanCarried } = require("./tokens.cjs");
const { doorGroup } = require("./walls.cjs");

// The rulesets (an item's light by its game): required when first needed, never while combat.cjs's import() of the
// same modules runs (Node: "not yet fully loaded").
let registryCache = null;
const registryOf = () => {
  try {
    return (registryCache ??= require("../../shared/rulesets/registry.mjs"));
  } catch {
    return null;
  }
};

// A light from CoreRPG's presets (squares), in feet at 5 ft a square, or the
// game's own light profiles by name (SiegeCore: radius r is bright r, dim 2r).
function presetLight(name, profiles = [], geometry = null) {
  const key = String(name).toLowerCase();
  if (key === "none" || key === "") return null;
  const profile = profiles.find((item) => String(item.name).toLowerCase() === key);
  if (profile) return cleanCarried({ name: profile.name, bright: profile.radius, dim: profile.radius * 2, color: geometry?.LIGHT_PRESETS?.[key.split(/[ ,]/)[0]]?.color ?? "#FFB45C" });
  const preset = geometry?.LIGHT_PRESETS?.[key];
  if (!preset) return null;
  const base = cleanCarried({ name: preset.name, bright: preset.bright * 5, dim: preset.dim * 5, color: preset.color, ...(preset.angle && preset.angle < 360 ? { angle: preset.angle } : {}) });
  return base
    ? {
        ...base,
        preset: key,
        ...(preset.intensity != null ? { intensity: preset.intensity } : {}),
        ...(preset.falloff != null ? { falloff: preset.falloff } : {}),
        ...(preset.dimFalloff != null ? { dimFalloff: preset.dimFalloff } : {}),
        ...(preset.animation ? { animation: preset.animation } : {}),
        ...(preset.speed != null ? { speed: preset.speed } : {}),
      }
    : null;
}

function createMapLighting(ctx) {
  const {
    state,
    records,
    visionCache,
    clockNow,
    getScene,
    getGeometry,
    getEffectsLib,
    getBookkeepingLib,
    units,
    settingsHere,
    regionsHere,
    wallsHere,
    doorsHere,
    lightsHere,
    tokensHere,
    effectsOn,
  } = ctx;

  // Outdoor lighting now: synced to the Game Calendar clock when clockLight is on, else the GM's darkness setting or scene default.
  function outdoorLighting() {
    const scene = getScene();
    const settings = settingsHere();
    if (settings.clockLight) {
      const clock = clockNow?.();
      if (clock && Number.isFinite(Number(clock.hour))) {
        return lightingLib.clockLighting(Number(clock.hour), Number(clock.minute) || 0);
      }
    }
    const d = settings.darkness == null ? (scene?.darkness ?? 0) : settings.darkness;
    const tint = settings.darkness == null && scene?.ambient?.color ? scene.ambient.color : null;
    return { darkness: d, tint, sunColor: null, phase: null };
  }

  function darkness() {
    return outdoorLighting().darkness;
  }

  function interiorZones() {
    return regionsHere().filter((region) => region.kind === "interior" && region.on);
  }

  function darkAt(x, y, outdoorDark, interiors) {
    const geometry = getGeometry();
    let local = outdoorDark;
    for (const zone of interiors) {
      if (geometry.pointInPolygon(x, y, zone.points)) local = Math.max(local, zone.darkness ?? 0.92);
    }
    return local;
  }

  // The game's light profiles (SiegeCore Game Settings: Torch 40, lanterns...).
  function lightProfiles() {
    const game = records.list({ type: "siegegame" })[0];
    return Object.values(game?.data?.lightprofiles ?? {}).filter((row) => row && typeof row === "object" && Number(row.radius) > 0);
  }

  function pixelsPerUnit() {
    return getGeometry().gridSize(getScene()) / units();
  }

  // A token's senses (its own line, else its character's), in feet; its sight
  // in the dark set on the token wins over darkvision.
  function sensesOf(token) {
    const record = token.recordId ? records.get(token.recordId) : null;
    const parsed = getGeometry().parseSenses(token.senses || record?.data?.senses);
    // Games that keep sight in the dark as a number: AD&D 2E's infravision, Basic Fantasy's darkvision (in feet).
    const kept = Math.max(Number(record?.data?.infravision) || 0, Number(record?.data?.darkvision) || 0);
    return { ...parsed, darkvision: token.vision != null ? token.vision : Math.max(parsed.darkvision, kept) };
  }

  // How far a token sees in the dark, in feet: its own setting, else its
  // character's senses (C&C deepvision, darkvision, twilight vision).
  function visionRange(token) {
    return sensesOf(token).darkvision;
  }

  // The lights a token's character sheds from what it has equipped (shared/bookkeeping carriedLights),
  // each named as its preset (to match an effect); kept per sheet until the sheet changes.
  const itemLightCache = new WeakMap();
  function itemLightsOf(token) {
    const bookkeepingLib = getBookkeepingLib();
    const effectsLib = getEffectsLib();
    const record = token.recordId ? records.get(token.recordId) : null;
    const data = record?.data;
    const registryLib = registryOf();
    if (!data?.inventorylist || !bookkeepingLib || !registryLib || !effectsLib) return [];
    if (itemLightCache.has(data)) return itemLightCache.get(data);
    const game = registryLib.rulesetOfRecord(data.ruleset);
    const presets = effectsLib.presetsFor(game?.actions ?? null);
    const out = [];
    for (const found of bookkeepingLib.carriedLights(game?.bookkeeping ?? null, data)) {
      const label = found.label ?? (presets.find((item) => item.id === found.preset) ?? effectsLib.LIGHTS.find((item) => item.id === found.preset))?.label;
      const light = label ? effectsLib.lightOf(label) : null;
      if (light && light.dim > 0) out.push({ key: found.key, name: effectsLib.nameOf(label).toLowerCase(), ...light });
    }
    itemLightCache.set(data, out);
    return out;
  }

  // Every light shining now: the scene's lights that are on, and the lights
  // tokens carry. Each with its reach (pixels) and its own line of sight.
  function lightSources() {
    const scene = getScene();
    const geometry = getGeometry();
    const effectsLib = getEffectsLib();
    const per = pixelsPerUnit();
    const out = [];
    const add = (id, x, y, bright, dim, color, hidden, shape = {}) => {
      const reachPx = Math.max(bright, dim) * per;
      const isSweep = shape.animation === "sweep";
      const angle = shape.angle ?? 360;
      // A sweeping lighthouse beam uses a 360° wall-clipped polygon so walls shadow it dynamically at every angle as the cone rotates.
      const polyAngle = isSweep ? 360 : angle;
      const key = `L|${scene.id}|${Math.round(x)}|${Math.round(y)}|${Math.round(reachPx)}|${polyAngle}|${isSweep ? 0 : (shape.rotation ?? 0)}`;
      let polygon = visionCache.get(key);
      if (!polygon) {
        // A light's polygon reaches only as far as its dim light (and a little); a beam only its cone.
        const cone = polyAngle < 360 ? { angle: polyAngle, from: (((shape.rotation ?? 0) - polyAngle / 2) * Math.PI) / 180 } : null;
        polygon = geometry.sceneSight(scene, { x, y }, doorsHere(), 0, "light", reachPx * 1.05 + 1, cone);
        visionCache.set(key, polygon);
      }
      out.push({
        id,
        x,
        y,
        brightPx: bright * per,
        dimPx: dim * per,
        brightFt: bright,
        color,
        hidden,
        polygon,
        ...(shape.intensity != null ? { intensity: shape.intensity } : {}),
        ...(shape.falloff != null ? { falloff: shape.falloff } : {}),
        ...(shape.dimFalloff != null ? { dimFalloff: shape.dimFalloff } : {}),
        ...(shape.bounceCut != null ? { bounceCut: shape.bounceCut } : {}),
        ...(isSweep ? { angle: Math.min(359, Math.max(5, angle < 360 ? angle : 35)), rotation: shape.rotation ?? 0 } : {}),
        ...(shape.animation && shape.animation !== "none" ? { animation: shape.animation, speed: shape.speed } : {}),
      });
    };
    for (const light of lightsHere()) if (light.on && !light.hidden && !light.darkness) add(light.id, light.x, light.y, light.bright, light.dim, light.color, light.hidden, light);
    // A hidden token's light is marked hidden: it reaches the GM only.
    const coneOf = (token, angle) => (angle && angle < 360 ? { angle, rotation: (token.facing ?? 0) - 90 } : {});
    const flameAnim = (name) => (/torch|candle|lamp|lantern|campfire|brazier|fire|flare/i.test(String(name ?? "")) ? { animation: "torch", speed: 0.5 } : {});
    for (const token of tokensHere()) if (token.light) add(`token:${token.id}`, token.x, token.y, token.light.bright, token.light.dim, token.light.color, token.hidden, { ...flameAnim(token.light.name), ...(token.light.intensity != null ? { intensity: token.light.intensity } : {}), ...(token.light.falloff != null ? { falloff: token.light.falloff } : {}), ...(token.light.dimFalloff != null ? { dimFalloff: token.light.dimFalloff } : {}), ...(token.light.animation && token.light.animation !== "none" ? { animation: token.light.animation, speed: token.light.speed } : {}), ...coneOf(token, token.light.angle) });
    // Lights its effects shed (a torch, the Light spell, a directional flashlight or bullseye lantern): centred on the token, moving & rotating with it.
    const animated = (light) => ({ animation: light.animation === "flicker" ? "torch" : light.animation === "pulse" ? "pulse" : "none", speed: 0.5 });
    if (effectsLib) {
      for (const token of tokensHere()) {
        const effects = effectsOn(token);
        for (const effect of effects) {
          if (effect.paused) continue;
          const light = effectsLib.lightOf(effect.label);
          if (light && light.dim > 0) add(`fx:${token.id}:${effect.id}`, token.x, token.y, light.bright, light.dim, light.color, token.hidden, { ...animated(light), ...coneOf(token, light.angle) });
        }
        // And the lights its equipped things shed (a torch in hand): one the same as an effect on it
        // (the Torch lit from the Effects window, lit or put out) is that effect's, never twice.
        const items = itemLightsOf(token);
        if (!items.length) continue;
        const named = new Set(effects.map((effect) => effectsLib.nameOf(effect.label).toLowerCase()));
        for (const item of items) if (!named.has(item.name)) add(`item:${token.id}:${item.key}`, token.x, token.y, item.bright, item.dim, item.color, token.hidden, { ...animated(item), ...coneOf(token, item.angle) });
      }
    }
    // Automatic outdoor sunlight / moonlight spill inward through exterior windows & open exterior doors
    // whenever Interior/Roof shadow zones are present on the map.
    const interiors = interiorZones();
    if (interiors.length > 0) {
      const outdoor = outdoorLighting();
      const sun = lightingLib.outdoorSunSpec(outdoor.darkness, outdoor.sunColor);
      if (sun && sun.dimFactor > 0) {
        const doors = doorsHere();
        const allWalls = wallsHere();
        const openings = new Map();
        for (const wall of allWalls) {
          const isWin =
            wall.kind === "window" ||
            (wall.door === 1 && wall.sight === 0 && wall.move > 0) ||
            (wall.door === 0 && wall.sight === 0 && wall.light === 0 && wall.move > 0 && wall.kind !== "invisible");
          const isDoor = wall.door > 0 && !isWin;
          if (!isWin && !isDoor) continue;
          const st = wall.id in doors ? doors[wall.id] : wall.ds;
          const shuttered = isWin && wall.doorKind === "shutters" && st !== 1;
          // Exterior doors pass light only when open; closed shutters leak faint daytime light (none at night).
          if (shuttered && !(sun.shutterCut > 0)) continue;
          if (isDoor && st !== 1) continue;
          const group = doorGroup(wall);
          let entry = openings.get(group);
          if (!entry) {
            entry = { sides: [], shuttered };
            openings.set(group, entry);
          }
          entry.sides.push(wall);
          if (!shuttered) entry.shuttered = false;
        }
        const lightBlockers = allWalls.filter((w) => {
          if (!(w.light > 0)) return false;
          if (w.door > 0) {
            const st = w.id in doors ? doors[w.id] : w.ds;
            if (st === 1) return false;
          }
          return true;
        });
        const segHitT = (ax, ay, bx, by, cx, cy, dx, dy) => {
          const rx = bx - ax;
          const ry = by - ay;
          const sx = dx - cx;
          const sy = dy - cy;
          const denom = rx * sy - ry * sx;
          if (Math.abs(denom) < 1e-9) return null;
          const t = ((cx - ax) * sy - (cy - ay) * sx) / denom;
          const u = ((cx - ax) * ry - (cy - ay) * rx) / denom;
          if (t > 1e-4 && t < 1 - 1e-4 && u >= 0 && u <= 1) return t;
          return null;
        };
        const gridPx = geometry.gridSize(scene);
        const probeSteps = [Math.max(10, gridPx * 0.2), Math.max(18, gridPx * 0.45), Math.max(32, gridPx * 0.75)];
        for (const [group, entry] of openings) {
          const sides = entry.sides;
          let best = sides[0];
          let bestLen = 0;
          const pts = [];
          let minX = Infinity;
          let maxX = -Infinity;
          let minY = Infinity;
          let maxY = -Infinity;
          for (const side of sides) {
            const len = Math.hypot(side.x2 - side.x1, side.y2 - side.y1);
            if (len > bestLen) {
              bestLen = len;
              best = side;
            }
            pts.push([side.x1, side.y1], [side.x2, side.y2]);
            if (side.x1 < minX) minX = side.x1;
            if (side.x1 > maxX) maxX = side.x1;
            if (side.x2 < minX) minX = side.x2;
            if (side.x2 > maxX) maxX = side.x2;
            if (side.y1 < minY) minY = side.y1;
            if (side.y1 > maxY) maxY = side.y1;
            if (side.y2 < minY) minY = side.y2;
            if (side.y2 > maxY) maxY = side.y2;
          }
          if (bestLen < 2) continue;
          let cx = (minX + maxX) / 2;
          let cy = (minY + maxY) / 2;
          const tx0 = (best.x2 - best.x1) / bestLen;
          const ty0 = (best.y2 - best.y1) / bestLen;
          const nx0 = -ty0;
          const ny0 = tx0;
          // Probe both axes across several distances so narrow windows in thick walls or slightly loose
          // Interior zone outlines are always recognized cleanly as exterior openings.
          let ix = 0;
          let iy = 0;
          let zone = null;
          outer: for (const [ax, ay] of [
            [nx0, ny0],
            [tx0, ty0],
          ]) {
            for (const step of probeSteps) {
              const inPlus = interiors.find((z) => geometry.pointInPolygon(cx + ax * step, cy + ay * step, z.points));
              const inMinus = interiors.find((z) => geometry.pointInPolygon(cx - ax * step, cy - ay * step, z.points));
              if (Boolean(inPlus) !== Boolean(inMinus)) {
                zone = inPlus || inMinus;
                ix = inPlus ? ax : -ax;
                iy = inPlus ? ay : -ay;
                break outer;
              }
            }
          }
          if (!zone || zone.windowLight === false) continue;
          const tx = -iy;
          const ty = ix;
          let minT = Infinity;
          let maxT = -Infinity;
          let minN = Infinity;
          let maxN = -Infinity;
          for (const [px, py] of pts) {
            const pt = (px - cx) * tx + (py - cy) * ty;
            const pn = (px - cx) * ix + (py - cy) * iy;
            if (pt < minT) minT = pt;
            if (pt > maxT) maxT = pt;
            if (pn < minN) minN = pn;
            if (pn > maxN) maxN = pn;
          }
          const midT = (minT + maxT) / 2;
          const midN = (minN + maxN) / 2;
          cx += tx * midT + ix * midN;
          cy += ty * midT + iy * midN;
          const width = Math.max(8, maxT - minT);
          const depth = Math.max(8, maxN - minN);
          // Find the exterior solid wall plane near the window jambs so the virtual light origin sits
          // cleanly OUTSIDE the wall, letting the real walls clip the sunbeam to the exact window width.
          const sideSet = new Set(sides);
          const maxWallShift = Math.max(16, depth * 0.65);
          let wallOut = 0;
          for (const w of lightBlockers) {
            if (sideSet.has(w)) continue;
            for (const [wx, wy] of [
              [w.x1, w.y1],
              [w.x2, w.y2],
            ]) {
              const dt = Math.abs((wx - cx) * tx + (wy - cy) * ty);
              if (dt > width * 0.5 + 18) continue;
              const dn = (wx - cx) * ix + (wy - cy) * iy;
              if (dn < wallOut && dn >= -maxWallShift) wallOut = dn;
            }
          }
          const pull = Math.max(6, Math.min(14, width * 0.15));
          let offsetOut = Math.abs(wallOut) + pull;
          let ox = cx - ix * offsetOut;
          let oy = cy - iy * offsetOut;
          // If an outdoor fence/wall lies immediately behind the pulled-back origin, pull closer so it never blocks the window.
          let blockedT = 1;
          for (const w of lightBlockers) {
            if (sideSet.has(w)) continue;
            const hit = segHitT(cx, cy, ox, oy, w.x1, w.y1, w.x2, w.y2);
            if (hit !== null && hit < blockedT) blockedT = hit;
          }
          if (blockedT < 1) {
            offsetOut = Math.max(Math.abs(wallOut) + 2, offsetOut * blockedT * 0.65);
            ox = cx - ix * offsetOut;
            oy = cy - iy * offsetOut;
          }
          const inAngle = (Math.atan2(iy, ix) * 180) / Math.PI;
          const jambHalf = (Math.atan2(Math.max(4, width * 0.5), Math.max(2, pull)) * 180) / Math.PI;
          const coneAngle = Math.min(174, Math.max(115, Math.round(jambHalf * 2 + 8)));
          const reach = zone.windowReach ?? 20;
          const offsetFt = offsetOut / per;
          if (!entry.shuttered) {
            const dimFt = Math.max(5, Math.round(reach * sun.dimFactor)) + offsetFt;
            const brightFt = sun.brightFactor > 0 ? Math.round(reach * sun.brightFactor) + offsetFt : 0;
            add(`sun:${group}`, ox, oy, brightFt, dimFt, sun.color, false, { angle: coneAngle, rotation: inAngle, falloff: 18, dimFalloff: 55 });
          }
          // Indirect bounced daylight inside the room: sunlight entering a window bounces off floors & walls
          // to softly illuminate the whole room (stopped cleanly by interior walls & closed doors), while
          // closed shutters during daytime still leak enough dim light to navigate.
          const bCut = entry.shuttered ? sun.shutterCut : sun.bounceCut;
          if (bCut > 0) {
            let bounceIn = Math.max(maxN + 4, 14);
            let bx = cx + ix * bounceIn;
            let by = cy + iy * bounceIn;
            let hitIn = 1;
            for (const w of lightBlockers) {
              if (sideSet.has(w)) continue;
              const hit = segHitT(cx, cy, bx, by, w.x1, w.y1, w.x2, w.y2);
              if (hit !== null && hit < hitIn) hitIn = hit;
            }
            if (hitIn < 1) {
              bounceIn = Math.max(4, bounceIn * hitIn * 0.5);
              bx = cx + ix * bounceIn;
              by = cy + iy * bounceIn;
            }
            const bDimFt = entry.shuttered ? Math.max(15, Math.round(reach * 0.85)) : Math.max(30, Math.round(reach * (sun.bounceFactor || 1.5)));
            const bBrightFt = entry.shuttered ? 0 : Math.round(reach * 0.75);
            add(`sunb:${group}`, bx, by, bBrightFt, bDimFt, sun.color, false, { falloff: 20, dimFalloff: 68, bounceCut: bCut });
          }
        }
      }
    }
    return out;
  }

  // Magical darkness on the scene now: each with its reach (pixels) and its own outline.
  function darknessSources() {
    const scene = getScene();
    const geometry = getGeometry();
    const effectsLib = getEffectsLib();
    const per = pixelsPerUnit();
    const out = [];
    for (const light of lightsHere()) {
      if (!light.on || !light.darkness) continue;
      const reachPx = Math.max(light.bright, light.dim) * per;
      const key = `D|${scene.id}|${Math.round(light.x)}|${Math.round(light.y)}|${Math.round(reachPx)}`;
      let polygon = visionCache.get(key);
      if (!polygon) {
        polygon = geometry.sceneSight(scene, { x: light.x, y: light.y }, doorsHere(), 0, "light", reachPx * 1.05 + 1, null);
        visionCache.set(key, polygon);
      }
      out.push({ id: light.id, x: light.x, y: light.y, radiusPx: reachPx, polygon, hidden: light.hidden });
    }
    // Darkness its effects carry (the Darkness spell on a creature or what it holds): centred on the
    // token and moving with it; a hidden token's reaches the GM only, as its light does.
    if (effectsLib) {
      for (const token of tokensHere()) {
        for (const effect of effectsOn(token)) {
          const feet = effect.paused ? 0 : effectsLib.darknessOf(effect.label);
          if (!(feet > 0)) continue;
          const reachPx = feet * per;
          const key = `D|${scene.id}|${Math.round(token.x)}|${Math.round(token.y)}|${Math.round(reachPx)}`;
          let polygon = visionCache.get(key);
          if (!polygon) {
            polygon = geometry.sceneSight(scene, { x: token.x, y: token.y }, doorsHere(), 0, "light", reachPx * 1.05 + 1, null);
            visionCache.set(key, polygon);
          }
          out.push({ id: `fx:${token.id}:${effect.id}`, x: token.x, y: token.y, radiusPx: reachPx, polygon, hidden: token.hidden });
        }
      }
    }
    return out;
  }

  function sightOn() {
    const scene = getScene();
    if (!scene) return false;
    if (scene.id in state.sight) return state.sight[scene.id];
    // Every shared map starts with line of sight on (blacked out until the GM
    // places a player's token, or actively switches Reveal whole map on).
    return true;
  }

  return {
    outdoorLighting,
    darkness,
    interiorZones,
    darkAt,
    lightProfiles,
    pixelsPerUnit,
    sensesOf,
    visionRange,
    lightSources,
    darknessSources,
    sightOn,
  };
}

module.exports = { registryOf, presetLight, createMapLighting };
