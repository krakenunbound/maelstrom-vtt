// Host map visibility projection (viewFor), token public view, LOS polygons, and fog-of-war exploration.
const { text, num } = require("./values.cjs");
const { FACTION_COLOR } = require("./tokens.cjs");
const { cleanSettings } = require("./layers.cjs");
const { doorGroup, isWindowWall } = require("./walls.cjs");

function createMapVision(ctx) {
  const {
    state,
    records,
    visionCache,
    lastMerged,
    bumpExplored,
    combatFor,
    activeRecord,
    colorOf,
    tableOptions,
    onTracker,
    hasArt,
    isVideoArt,
    hasPicture,
    artFor,
    creatureArtFor,
    getScene,
    getGeometry,
    getEffectsLib,
    getLighting,
    getTemplates,
    getLayerOps,
    getMovement,
    diagonalNow,
    playerDrawingNow,
    masked,
    drawnUnderMask,
    tileOut,
    groupLets,
    logOf,
    wallsHere,
    doorsHere,
    tokensHere,
    settingsHere,
    maskHere,
    groupsHere,
    vfxPropsHere,
    drawingsHere,
    deathMarkersHere,
    fxHere,
    soundsHere,
    regionsHere,
    lightsHere,
    labelsHere,
    tilesHere,
    changed,
  } = ctx;

  // The effects on a token's creature: its tracker entry's while it is in the
  // fight, else the token's own.
  function effectsOn(token) {
    const tracked = combatFor(token.id, token.recordId);
    return tracked?.effects ?? token.effects ?? [];
  }

  // Can this seat see the token at all? An invisible creature is shown to its
  // owner and the GM only (as a shimmer); other players are not sent it.
  function invisibleTo(token, seat) {
    const effectsLib = getEffectsLib();
    if (seat.role === "dm" || token.owner === seat.name || !effectsLib) return false;
    return effectsOn(token).some((effect) => !effect.paused && effectsLib.conditionsOf(effect.label).includes("invisible"));
  }

  // What its effects show (shared/actions/effects.mjs visualOf): the GM sees
  // every effect; a player sees all but the GM's secret ones on their own
  // creatures, and only the visible conditions on others (no numbers).
  function visualFor(token, seat) {
    const effectsLib = getEffectsLib();
    if (!effectsLib) return null;
    const own = seat.role === "dm" || token.owner === seat.name;
    const list = effectsOn(token)
      .filter((effect) => seat.role === "dm" || !effect.gmOnly)
      .filter((effect) => own || effectsLib.conditionsOf(effect.label).length > 0 || effectsLib.lightOf(effect.label) || effectsLib.darknessOf(effect.label) > 0);
    const tracked = combatFor(token.id, token.recordId);
    const out = effectsLib.visualOf(
      list.map((effect) => (own ? effect : { label: effect.label, paused: effect.paused, icon: effect.icon })),
      { concentrating: own ? tracked?.concentrating : undefined },
    );
    // Its owner and the GM get the effects themselves (the buff bar: remove, put out, relight).
    if (own && list.length) out.list = list.map(({ id, label, duration, total, paused, icon, source, gmOnly }) => ({ id, label, duration, ...(total ? { total } : {}), ...(paused ? { paused } : {}), ...(icon ? { icon } : {}), ...(source ? { source } : {}), ...(gmOnly ? { gmOnly } : {}) }));
    return out.fx.length || out.badges.length ? out : null;
  }

  // Health for the token's dot, from its record (FG's token health dot).
  function health(token) {
    const tracked = combatFor(token.id, token.recordId);
    if (tracked) return tracked.health;
    if (!token.recordId) return null;
    const record = records.get(token.recordId);
    const hp = record?.data?.hp;
    if (!hp || !(Number(hp.total) > 0)) return null;
    return getGeometry().healthStatus(hp.total, hp.wounds);
  }

  // Whether a token is a character's (a player's) for FG's token options, else the GM's creature.
  function isPc(token) {
    if (token.owner) return true;
    return Boolean(token.recordId && records.get(token.recordId)?.type === "character");
  }

  // FG's token options: what this seat is shown of a token's health (bar,
  // barhover, dot, dothover; off sends none to players) and its name (off:
  // only a player's own; an unidentified name replaces the real one).
  function tokenShows(token, seat) {
    const options = tableOptions();
    // numbers: a bar on the token (the tracker shows the numbers).
    const chosen = (isPc(token) ? options.healthPc : options.healthNpc) ?? "dot";
    const set = chosen === "numbers" ? "bar" : chosen;
    const names = options.names ?? "hover";
    const effects = String((seat.role === "dm" ? options.effectsGm : isPc(token) ? options.effectsPc : options.effectsNpc) ?? "on");
    if (seat.role === "dm") return { health: options.healthGm ?? "dot", names: names === "off" ? "hover" : names, name: token.name, effects };
    const own = token.owner !== "" && token.owner === seat.name;
    return { health: set, names, name: own ? token.name : names === "off" ? "" : token.unidentified || token.name, effects };
  }

  function movesOut(token) {
    const log = logOf(token);
    if (!log.length) return {};
    return { undo: log.length, ...(onTracker(token) ? { path: [log[0].from.x, log[0].from.y, ...log.flatMap((move) => [move.to.x, move.to.y])] } : {}) };
  }

  function publicToken(token, seat, assetToken) {
    const { visionRange } = getLighting();
    const { partyToken } = getMovement();
    const shows = tokenShows(token, seat);
    const out = {
      id: token.id,
      recordId: token.recordId,
      name: shows.name,
      // How health and the name are drawn on this seat (FG's token options).
      healthShow: shows.health,
      namesShow: shows.names,
      elevation: token.elevation ?? 0,
      // Held by a trap: it waits for the GM (its player sees so).
      ...(token.held ? { held: true } : {}),
      ...(seat.role === "dm" ? { unidentified: token.unidentified ?? "", senses: token.senses ?? "", noSight: Boolean(token.noSight), sightAngle: token.sightAngle ?? 360 } : {}),
      x: token.x,
      y: token.y,
      squares: token.squares,
      ...(token.w && token.h ? { w: token.w, h: token.h } : {}),
      // The GM's: its own picture's id, and the folder (or wildcard) its record's tokens pick theirs from at random.
      ...(seat.role === "dm" && token.artId ? { artId: token.artId } : {}),
      ...(seat.role === "dm" && token.recordId && records.get(token.recordId) && records.get(token.recordId).type !== "character" ? { randomArt: text(records.get(token.recordId).data?.tokenRandom, "") } : {}),
      // Its picture's scale: its own, else its record's (a creature's tokens all drawn alike).
      ...(() => {
        const scale = num(token.artScale ?? (token.recordId ? records.get(token.recordId)?.data?.tokenScale : null), 1);
        return scale !== 1 && scale > 0 ? { artScale: Math.min(4, Math.max(0.2, scale)) } : {};
      })(),
      owner: token.owner,
      faction: token.faction,
      // A player's token rings in the colour they chose (Settings > You at the table), as their pings and drawings.
      color: token.owner ? colorOf(token.owner) : FACTION_COLOR[token.faction],
      hidden: token.hidden,
      mine: seat.role === "player" && token.owner === seat.name,
      // Another player's token this seat may move too (party movement).
      ...(seat.role === "player" && token.owner !== seat.name && partyToken(token, seat) ? { party: true } : {}),
      health: shows.health === "off" ? null : health(token),
      // A creature dead on the field (not a friend or a character, as the death markers): drawn faded, so the marker
      // left under it shows. Sent whatever the health option (a body is plain to see).
      ...(token.faction !== "friend" && health(token)?.status === "Dead" ? { dead: true } : {}),
      // The GM's and its owner's: how many moves can be undone, and (on the
      // combat tracker) this turn's path, where it went since its turn began.
      ...(seat.role === "dm" || (token.owner !== "" && token.owner === seat.name) ? movesOut(token) : {}),
      // Whose turn it is on the combat tracker.
      active: Boolean(combatFor(token.id, token.recordId)?.active) || (token.recordId != null && token.recordId === activeRecord()),
      light: token.light,
      vision: token.vision,
      facing: token.facing ?? null,
      seesFt: visionRange(token),
      ...(token.flipX ? { flipX: true } : {}),
      ...(token.flipY ? { flipY: true } : {}),
      ...(token.locked ? { locked: true } : {}),
      ...(() => {
        const auras = Array.isArray(token.auras) ? token.auras.filter((a) => seat.role === "dm" || !a.gmOnly) : [];
        return auras.length ? { auras } : {};
      })(),
      ...(() => {
        if (token.bar2 && (seat.role === "dm" || shows.health !== "off")) return { bar2: token.bar2 };
        const tracked = combatFor(token.id, token.recordId);
        if (tracked?.temp > 0 && shows.health !== "off") {
          const max = Math.max(tracked.temp, tracked.maxHp || tracked.temp);
          return { bar2: { value: tracked.temp, max, color: "#5ec8f2", label: "Temp HP" } };
        }
        return {};
      })(),
    };
    const visual = visualFor(token, seat);
    // Effects off for this seat: no signs on the token (what can be seen, flames or a glow, stays).
    if (visual && shows.effects === "off") visual.badges = [];
    if (visual && (visual.fx.length || visual.badges.length || visual.list)) out.effects = visual;
    out.effectsShow = shows.effects;
    // A character's token picture, else its portrait (FG's token from the sheet).
    const data = token.recordId ? records.get(token.recordId)?.data : null;
    // A character with none of its own: its race and class's (Kraken's pair).
    // Its own picture first (one picked at random from its record's folder).
    const own = [token.artId, data?.token, data?.portrait].find((id) => typeof id === "string" && id && hasPicture(id));
    const picture = own ?? (data && records.get(token.recordId)?.type === "character" ? artFor(data) : null);
    if (picture) {
      out.art = `/art/file?token=${assetToken}&id=${encodeURIComponent(picture)}`;
      out.video = picture.toLowerCase().endsWith(".webm");
    } else if (token.sourceId && hasArt(token.sourceId)) {
      out.art = `/table/token?token=${assetToken}&id=${encodeURIComponent(token.sourceId)}`;
      // An animated token (a .webm with its transparency) plays on the map; a .gif or animated .webp plays as a picture.
      out.video = isVideoArt(token.sourceId);
    } else if (token.recordId && (data?.token || data?.picture) && records.get(token.recordId)?.type !== "character") {
      // An NPC's own token picture, from its module (an animated one plays).
      out.art = `/table/record-art?token=${assetToken}&record=${encodeURIComponent(token.recordId)}`;
      out.video = /\.webm(@|$)/i.test(String(data?.token || data?.picture || ""));
    } else if (token.recordId && records.get(token.recordId) && records.get(token.recordId).type !== "character") {
      // A creature with no picture of its own: one of its kind from the character art (a goblin's face for a goblin).
      const face = creatureArtFor(records.get(token.recordId));
      if (face) out.art = `/art/file?token=${assetToken}&id=${encodeURIComponent(face)}`;
    }
    return out;
  }

  function polygonFor(token) {
    const scene = getScene();
    const geometry = getGeometry();
    const doors = doorsHere();
    // A sight cone on its facing (degrees clockwise from up; the cone's start measured clockwise from east).
    const angle = token.sightAngle && token.sightAngle < 360 ? token.sightAngle : 360;
    const cone = angle < 360 ? { angle, from: (((token.facing ?? 0) - 90 - angle / 2) * Math.PI) / 180 } : null;
    const key = `${scene.id}|${token.x}|${token.y}|${token.squares}|${token.w ?? ""}x${token.h ?? ""}|${angle}|${cone ? (token.facing ?? 0) : ""}`;
    let polygon = visionCache.get(key);
    if (!polygon) {
      const { w, h } = geometry.footprint(token);
      polygon = geometry.sceneSight(scene, { x: token.x, y: token.y }, doors, (Math.min(w, h) * geometry.gridSize(scene)) / 2, "sight", 0, cone);
      visionCache.set(key, polygon);
    }
    return polygon;
  }

  // What a seat is shown of the map now. The GM sees everything. A player
  // with tokens on a line-of-sight scene sees what those tokens see; a player
  // with none sees the whole map, as in FG.
  function viewFor(seat, assetToken, batchCache = null) {
    const scene = getScene();
    if (!scene) return { sceneId: null, tokens: [], doors: [], vision: null, sight: false, locked: false, darkness: 0, lights: [], seeing: [], settings: cleanSettings({}), sceneLights: [] };
    const geometry = getGeometry();
    const { outdoorLighting, interiorZones, darkAt, lightSources, pixelsPerUnit, sightOn, darknessSources, visionRange, sensesOf } = getLighting();
    const { templatesFor } = getTemplates();
    const { soundsHeard } = getLayerOps();
    const { requestsHere, terrainOut, partyToken } = getMovement();
    // Compute scene-global state once per sendMaps() tick across all 12+ connected seats.
    const cached = batchCache?.get(scene.id);
    const locked = cached ? cached.locked : Boolean(state.locked[scene.id]);
    const settings = cached ? cached.settings : settingsHere();
    const outdoor = cached ? cached.outdoor : outdoorLighting();
    const dark = outdoor.darkness;
    const interiors = cached ? cached.interiors : interiorZones();
    const sources = cached ? cached.sources : lightSources();
    const per = cached ? cached.per : pixelsPerUnit();
    const doors = cached ? cached.doors : doorsHere();
    const all = cached ? cached.all : tokensHere();
    const walls = cached ? cached.walls : wallsHere();
    // Doors, and windows and toggle walls players may open (FG's toggleable).
    const doorList = cached ? cached.doorList : walls
      .filter((wall) => wall.door > 0 || wall.toggle === "players" || wall.toggle === "gm")
      .map((wall) => ({ id: wall.id, group: doorGroup(wall), x1: wall.x1, y1: wall.y1, x2: wall.x2, y2: wall.y2, secret: wall.door === 2 || wall.toggle === "gm", found: Boolean(wall.found), kind: isWindowWall(wall) ? "window" : wall.door > 0 ? "door" : wall.kind, state: wall.id in doors ? doors[wall.id] : wall.ds, defaultState: wall.ds, ...(wall.doorKind ? { doorKind: wall.doorKind } : {}), ...(wall.doorSounds ? { doorSounds: wall.doorSounds } : {}) }));
    const mask = cached ? cached.mask : maskHere();
    const groups = cached ? cached.groups : groupsHere();
    const ambientNow = cached ? cached.ambientNow : (settings.clockLight
      ? { color: outdoor.tint, darkness: dark, areas: [] }
      : scene.ambient
        ? { color: scene.ambient.color, darkness: scene.ambient.darkness, areas: settings.darkness == null ? scene.ambient.areas ?? [] : [] }
        : null);
    const interiorsOut = cached ? cached.interiorsOut : interiors.map((z) => ({ id: z.id, points: z.points, darkness: z.darkness ?? 0.92 }));
    const vfxPropsOut = cached ? cached.vfxPropsOut : (() => {
      const list = vfxPropsHere();
      if (!list.length || !walls.length) return list;
      return list.map((prop) => {
        if (prop.kind === "tesla-arc") {
          const hit = geometry.firstBlock(walls, doors, { x: prop.x, y: prop.y }, { x: prop.x2, y: prop.y2 });
          const arcBlocked = hit !== null && hit > 1e-4 && hit < 1 - 1e-4;
          return arcBlocked ? { ...prop, arcBlocked: true } : prop;
        }
        const rad = Math.max(24, Number(prop.radius) || 140);
        const reach =
          prop.kind === "flame-jet" || prop.kind === "steam-vent"
            ? Math.ceil(rad * 2.15)
            : prop.kind === "fire-wheel" || prop.kind === "portal" || prop.kind === "rune-circle"
              ? Math.ceil(rad * 1.12)
              : Math.ceil(rad * 0.95);
        const key = `V|${scene.id}|${prop.x}|${prop.y}|${reach}`;
        let clip = visionCache.get(key);
        if (!clip) {
          clip = geometry.sceneSight(scene, { x: prop.x, y: prop.y }, doors, 0, "move", reach, null);
          visionCache.set(key, clip);
        }
        return clip.length >= 6 ? { ...prop, clip } : prop;
      });
    })();
    const spoils = cached ? cached.spoils : (records.list({ type: "siegegame" }).length > 0);
    const drawings = cached ? cached.drawings : drawingsHere();
    const deathMarkers = cached ? cached.deathMarkers : deathMarkersHere();
    const fxList = cached ? cached.fxList : fxHere();
    const sharedSettings = cached ? cached.sharedSettings : { grid: settings.grid, weather: settings.weather, darkness: settings.darkness, clockLight: settings.clockLight, diagonal: settings.diagonal, diagonalRule: diagonalNow(), playerDrawing: playerDrawingNow() };
    const sightFlag = cached ? cached.sightFlag : sightOn();
    if (batchCache && !cached) {
      batchCache.set(scene.id, { locked, settings, outdoor, interiors, sources, per, doors, all, walls, doorList, mask, groups, ambientNow, interiorsOut, vfxPropsOut, spoils, drawings, deathMarkers, fxList, sharedSettings, sightFlag });
    }
    const shared = { sceneId: scene.id, sight: sightFlag, locked, darkness: dark, ambient: ambientNow, interiors: interiorsOut, settings: sharedSettings, drawings, deathMarkers, mask: mask.on || mask.shapes.length ? mask : null, groups, fx: fxList, vfxProps: vfxPropsOut, templates: templatesFor(seat) };
    const lightOut = (list) => list.map(({ id, x, y, brightPx, dimPx, brightFt, color, polygon, animation, speed, angle, rotation, intensity, falloff, dimFalloff, bounceCut }) => ({ id, x, y, brightPx, dimPx, ...(brightFt !== undefined ? { brightFt } : {}), color, polygon, ...(animation ? { animation, speed } : {}), ...(angle != null ? { angle, rotation: rotation ?? 0 } : {}), ...(intensity != null ? { intensity } : {}), ...(falloff != null ? { falloff } : {}), ...(dimFalloff != null ? { dimFalloff } : {}), ...(bounceCut != null ? { bounceCut } : {}) }));
    if (seat.role === "dm") {
      return {
        ...shared,
        frame: state.frames[scene.id] ?? null,
        tokens: all.map((token) => publicToken(token, seat, assetToken)),
        doors: doorList,
        vision: null,
        lights: lightOut(sources),
        // The sounds placed on the map (the GM hears them through the player vision preview).
        mapSounds: soundsHere(),
        sounds: [],
        // Moves players asked for while movement is locked, for the GM's approval strip.
        moveRequests: requestsHere(),
        // Tokens a trap holds, for the GM's Traps sprung strip: the trap, and the save and damage rolled so far.
        held: all.filter((token) => token.held).map((token) => ({ tokenId: token.id, name: token.name, held: token.held, region: regionsHere().find((region) => region.id === token.held.region) ?? null })),
        // Every region (traps and their notes too), and the difficult terrain the ruler counts.
        regions: regionsHere(),
        terrain: terrainOut(),
        darkAreas: darknessSources(),
        trueSeeing: [],
        seeing: [],
        sceneLights: lightsHere(),
        walls: wallsHere(),
        labels: labelsHere(),
        tiles: tilesHere().map((tile) => tileOut(tile, assetToken)),
      };
    }
    const shown = all.filter((token) => (!token.hidden && !invisibleTo(token, seat)) || (seat.looking && seat.tokenId && token.id === seat.tokenId));
    // Per-token vision preview (GM clicked a single token while previewing): see solely through that token's eyes.
    // Otherwise: Player vision preview shows every player's tokens at once, or a single player's own tokens.
    const unheldCharacter = (token) => seat.everyone && !token.owner && Boolean(token.recordId) && records.get?.(token.recordId)?.type === "character";
    const mine = seat.tokenId
      ? all.filter((token) => token.id === seat.tokenId)
      : shown.filter((token) => token.owner === seat.name || ((seat.everyone || partyToken(token, seat)) && token.owner && !token.owner.startsWith("@")) || unheldCharacter(token));
    // The tokens that see for their player: a token with no sight shows them nothing (all of them blind: nothing but themselves).
    const seers = mine.filter((token) => !token.noSight);
    // Line of sight on (the default for every shared map) or the GM's vision preview (seat.looking):
    // players only see what their placed tokens see. Without a token on the map, vision is [] (solid black)
    // until the GM places their token or actively reveals the whole map (setSight(false)).
    const vision = sightOn() || seat.looking ? seers.map(polygonFor) : null;
    const ownVision =
      vision && !seat.tokenId && !seat.everyone && tableOptions().partyVision
        ? seers.reduce((acc, token, idx) => {
            if (token.owner === seat.name) acc.push(vision[idx]);
            return acc;
          }, [])
        : vision;
    const sharedExplored = Boolean(seat.everyone || tableOptions().partyVision);
    const exploredOwner = seat.tokenId ? (mine[0]?.owner || "") : seat.name;
    const exploredCount = sharedExplored
      ? Object.values(state.explored[scene.id] ?? {}).reduce((sum, list) => sum + list.length, 0)
      : (state.explored[scene.id]?.[exploredOwner] ?? []).length;
    const blackedOut = Boolean(vision && vision.length === 0 && exploredCount === 0);
    const slack = geometry.gridSize(scene) * 0.05;
    // A hidden token's light neither reaches a player nor lights anything for them.
    const shining = sources.filter((light) => !light.hidden);
    // In the dark, a player sees only lit places and what their own tokens'
    // darkvision reaches (inside that token's line of sight).
    // C&C (PHB): bright light, such as a lantern's or a torch's, spoils deepvision
    // and darkvision: a token standing in a light's bright light sees only by light.
    const spoiled = spoils && dark > 0 ? mine.filter((token) => visionRange(token) > 0 && geometry.brightlyLit(token.x, token.y, shining)).map((token) => token.id) : [];
    // Each token's senses: blindsight perceives what is near as darkvision does (and in
    // magical darkness); truesight and Devil's Sight see in magical darkness.
    const senses = new Map(mine.map((token) => [token.id, sensesOf(token)]));
    const seeing = seers
      .map((token, index) => {
        // Darkvision (a bright light spoils it in C&C); blindsight, truesight and Devil's Sight see in the dark too.
        const sense = senses.get(token.id);
        const darkVal = spoiled.includes(token.id) ? 0 : sense.darkvision;
        // Truesight and Devil's Sight see normally (in colour) in the dark; darkvision only in shades of grey.
        const colour = Math.max(sense.truesight, sense.devilsight) >= Math.max(darkVal, sense.blindsight);
        return { x: token.x, y: token.y, radiusPx: Math.max(darkVal, sense.blindsight, sense.truesight, sense.devilsight) * per, polygon: vision ? vision[index] : null, ...(colour ? { colour: true } : {}) };
      })
      .filter((item) => item.radiusPx > 0);
    const trueSeeing = seers
      .map((token, index) => {
        const sense = senses.get(token.id);
        return { x: token.x, y: token.y, radiusPx: Math.max(sense.truesight, sense.devilsight, sense.blindsight) * per, polygon: vision ? vision[index] : null };
      })
      .filter((item) => item.radiusPx > 0);
    const within = (list, x, y) => list.some((item) => Math.hypot(x - item.x, y - item.y) <= item.radiusPx && (!item.polygon || geometry.pointInPolygon(x, y, item.polygon)));
    // A darkness the GM keeps hidden darkens nothing for the players yet.
    const darkAreas = darknessSources().filter((area) => !area.hidden);
    // Tremorsense: what touches the ground within its reach, through walls, by a token on the ground.
    const tremor = mine.filter((token) => senses.get(token.id).tremorsense > 0 && !(token.elevation > 0));
    const felt = (token) => !(token.elevation > 0) && tremor.some((by) => by !== token && Math.hypot(by.x - token.x, by.y - token.y) <= senses.get(by.id).tremorsense * per);
    // Twilight vision: a moonlit night is like dusk, and dim light is enough.
    const twilight = mine.some((token) => token.recordId && geometry.hasTwilightVision(records.get(token.recordId)?.data?.senses));
    const needsLightAt = (x, y) => {
      if (mine.length === 0) return false;
      const localDark = interiors.length ? darkAt(x, y, dark, interiors) : dark;
      return twilight ? localDark >= 1 : localDark >= geometry.NEEDS_LIGHT;
    };
    // Inside FG's ambient areas the ambient light is enough to see by, when it is light enough.
    const ambientAreas = scene.ambient && !settings.clockLight && settingsHere().darkness == null && scene.ambient.darkness < geometry.NEEDS_LIGHT ? scene.ambient.areas ?? [] : [];
    const inAmbient = (x, y) => ambientAreas.some((points) => geometry.pointInPolygon(x, y, points));
    const visibleInDark = (x, y) =>
      mine.length > 0 && within(darkAreas, x, y) ? within(trueSeeing, x, y) : !needsLightAt(x, y) || geometry.lit(x, y, shining) || within(seeing, x, y) || inAmbient(x, y);
    // Nothing under the GM's mask reaches a player (FG: tokens under the mask are hidden), but their own tokens.
    const sighted = (token) => (!vision || geometry.seen(token.x, token.y, vision, slack)) && visibleInDark(token.x, token.y);
    const sensedOnly = new Set();
    const tokens = shown.filter((token) => {
      if (token.owner === seat.name || mine.includes(token)) return true;
      if (masked(token.x, token.y)) return false;
      if (sighted(token)) return true;
      if (!felt(token)) return false;
      sensedOnly.add(token.id);
      return true;
    });
    // A point a player can actually see right now: unmasked, strictly inside their LOS polygon (zero slack so
    // nothing leaks through a solid stone wall), and lit by light / darkvision / ambient.
    const pointInView = (x, y) => !masked(x, y) && (!vision || geometry.seen(x, y, vision, 0)) && visibleInDark(x, y);
    const exploredPolys = sharedExplored
      ? Object.values(state.explored[scene.id] ?? {}).flat()
      : (state.explored[scene.id]?.[exploredOwner] ?? []);
    const doorReachPx = geometry.gridSize(scene) * 1.35;
    // A door is clickable when it is lit in LOS, OR within arm's reach (~1 square) in LOS even in darkness
    // (you can feel a door right in front of you), OR already explored earlier. Distant unlit unexplored doors stay hidden.
    const doorVisibleAt = (x, y) => {
      if (masked(x, y)) return false;
      if (pointInView(x, y)) return true;
      if ((!vision || geometry.seen(x, y, vision, 0)) && mine.some((token) => Math.hypot(x - token.x, y - token.y) <= doorReachPx)) return true;
      return exploredPolys.some((poly) => geometry.pointInPolygon(x, y, poly));
    };
    // Doors: group multi-side FG door boxes and test only their actual faces (never tiny wall-thickness endcaps
    // peeking at a wall corner). Sample points along each face nudged 2px into each adjacent room.
    const doorGroups = new Map();
    for (const door of doorList) {
      if (door.secret && !door.found) continue;
      let list = doorGroups.get(door.group);
      if (!list) {
        list = [];
        doorGroups.set(door.group, list);
      }
      list.push(door);
    }
    const seenGroups = new Set();
    for (const [group, sides] of doorGroups) {
      const lengths = sides.map((side) => Math.hypot(side.x2 - side.x1, side.y2 - side.y1));
      const maxLen = Math.max(0, ...lengths);
      const visible = sides.some((side, index) => {
        const len = lengths[index];
        if (len < 1e-3) return false;
        // For 4-sided door boxes, skip thin endcaps that sit flush with an adjoining wall.
        if (sides.length > 2 && len < maxLen * 0.6) return false;
        const nx = -(side.y2 - side.y1) / len;
        const ny = (side.x2 - side.x1) / len;
        const eps = 2;
        for (const t of [0.3, 0.5, 0.7]) {
          const px = side.x1 + (side.x2 - side.x1) * t;
          const py = side.y1 + (side.y2 - side.y1) * t;
          if (doorVisibleAt(px + nx * eps, py + ny * eps) || doorVisibleAt(px - nx * eps, py - ny * eps)) return true;
        }
        return false;
      });
      if (visible) seenGroups.add(group);
    }
    const playerDoors = doorList.filter((door) => (!door.secret || door.found) && seenGroups.has(door.group));
    const pointExplored = (x, y) => pointInView(x, y) || (!masked(x, y) && exploredPolys.some((poly) => geometry.pointInPolygon(x, y, poly)));
    const tilePoints = (tile) =>
      [
        [0.5, 0.5],
        [0.15, 0.15],
        [0.85, 0.15],
        [0.15, 0.85],
        [0.85, 0.85],
      ].map(([u, v]) => [tile.x + tile.width * u, tile.y + tile.height * v]);
    const visibleTokenIds = new Set(tokens.map((t) => t.id));
    const result = {
      // A token felt by tremorsense alone is marked so (a shape, not a sight of it).
      tokens: tokens.map((token) => (sensedOnly.has(token.id) ? { ...publicToken(token, seat, assetToken), name: "", health: null, art: undefined, video: undefined, light: null, sensed: true } : publicToken(token, seat, assetToken))),
      ...shared,
      // The placed sounds they hear now, and how loud (never where they are).
      sounds: soundsHeard(mine),
      // Their own moves waiting for the GM (or ALL waiting moves when the GM is in Player Vision Preview!).
      moveRequests: seat.looking ? requestsHere() : requestsHere().filter((request) => request.by === seat.name),
      terrain: blackedOut ? [] : terrainOut(),
      templates: blackedOut ? [] : (shared.templates ?? []).filter((tpl) => !tpl.attach || visibleTokenIds.has(tpl.attach)),
      // The traps the GM has shown them: where they are, nothing of what they do.
      traps: blackedOut ? [] : regionsHere().filter((region) => region.revealed && (region.kind === "trap" || region.kind === "pit")).map(({ id, kind, points }) => ({ id, kind, points })),
      // Magical darkness reaching what the player sees, and where their truesight sees through it.
      darkAreas: darkAreas.filter((area) => !area.hidden && (!vision || mine.some((token) => Math.hypot(token.x - area.x, token.y - area.y) <= area.radiusPx) || vision.some((polygon) => geometry.polygonsOverlap(area.polygon, polygon)))).map(({ hidden: _hidden, ...area }) => area),
      trueSeeing,
      doors: playerDoors.map(({ secret, found, ...door }) => door),
      vision,
      // Only the lights that reach what the player sees now: a light's polygon
      // is the outline of its room, and an unseen room's outline is the GM's.
      lights: lightOut(vision ? shining.filter((light) => geometry.seen(light.x, light.y, vision) || mine.some((token) => geometry.pointInPolygon(token.x, token.y, light.polygon)) || vision.some((polygon) => geometry.polygonsOverlap(light.polygon, polygon))) : shining),
      seeing,
      twilight,
      // Tokens of this player whose darkvision a bright light spoils now.
      ...(spoiled.length ? { spoiled } : {}),
      sceneLights: [],
      // Labels: not hidden, in a group players see, strictly in LOS and lit (never behind walls or in darkness).
      // Paint in a group players may not see, and the GM's own FX, stay with the GM.
      // Paint wholly under the mask stays with the GM too (a player's own lines are theirs).
      drawings: blackedOut ? [] : drawingsHere().filter((line) => groupLets(line.group, seat) && (line.by === seat.name || !drawnUnderMask(line))),
      deathMarkers: blackedOut ? [] : deathMarkersHere().filter((marker) => pointInView(marker.x, marker.y)),
      fx: blackedOut ? [] : fxHere().filter((layer) => layer.players && layer.shown && groupLets(layer.group, seat)),
      vfxProps: blackedOut
        ? []
        : vfxPropsOut.filter((prop) => {
            if (!prop.players) return false;
            const originMasked = masked(prop.x, prop.y);
            if (originMasked && !(prop.kind === "tesla-arc" && !masked(prop.x2, prop.y2))) return false;
            if (!vision) return true;
            if (geometry.seen(prop.x, prop.y, vision)) return true;
            if (prop.kind === "tesla-arc" && geometry.seen(prop.x2, prop.y2, vision)) return true;
            if (prop.clip && prop.clip.length >= 6) {
              return mine.some((token) => geometry.pointInPolygon(token.x, token.y, prop.clip)) || vision.some((polygon) => geometry.polygonsOverlap(prop.clip, polygon));
            }
            return geometry.seen(prop.x, prop.y, vision, Math.max(24, Number(prop.radius) || 140));
          }),
      labels: blackedOut
        ? []
        : labelsHere()
            .filter((label) => !label.hidden && (label.public || (!label.link && label.icon !== "pin")) && groupLets(label.group, seat) && pointInView(label.x, label.y))
            .map((label) => (label.link && label.link.kind === "record" && !records.get(label.link.id, seat) ? { ...label, link: null } : label)),
      groups: groups.filter((group) => group.shown && group.players).map(({ name }) => ({ name })),
      // Image layers / placed assets: never hidden, never outside LOS/light (below-floor tiles stay visible once explored).
      tiles: blackedOut
        ? []
        : tilesHere()
            .filter((tile) => {
              if (tile.hidden || !groupLets(tile.group, seat)) return false;
              const pts = tilePoints(tile);
              if (pts.every(([px, py]) => masked(px, py))) return false;
              if (!vision) return true;
              const check = tile.level === "below" ? pointExplored : pointInView;
              return pts.some(([px, py]) => check(px, py));
            })
            .map(({ locked: _locked, ...tile }) => tileOut(tile, assetToken)),
    };
    Object.defineProperty(result, "ownVision", { value: ownVision, enumerable: false });
    return result;
  }

  // Fog of war on the host: a player's view now added to what they have seen
  // of this scene (true when that grew). Test and preview seats keep nothing.
  function explore(player, vision) {
    const scene = getScene();
    const geometry = getGeometry();
    if (!scene || !Array.isArray(vision) || !player || String(player).startsWith("@")) return false;
    const key = `${scene.id}|${player}`;
    const last = lastMerged.get(key);
    if (last && last.length === vision.length && last.every((polygon, index) => polygon === vision[index])) return false;
    lastMerged.set(key, vision);
    const row = (state.explored[scene.id] = state.explored[scene.id] ?? {});
    const known = row[player] ?? [];
    const merged = geometry.mergeExplored(known, vision);
    if (merged === known) return false;
    row[player] = merged;
    bumpExplored(key);
    return true;
  }

  // Deduplicated, version-cached union of every player's explored areas for Party Vision and GM preview.
  // Preserves prior polygon order when the same scene grows so sendExplored can stream append-only deltas.
  let partyExploredCache = { sceneId: "", key: "", sigs: new Set(), polygons: [] };
  function exploredFor(player) {
    const scene = getScene();
    const sceneId = scene?.id ?? "";
    const row = scene ? state.explored[sceneId] ?? {} : {};
    if (player === "*") {
      const cacheKey = `${sceneId}|${exploredVersion("*")}`;
      if (partyExploredCache.key === cacheKey) return partyExploredCache.polygons;
      // Collect current exact set of signatures present in row.
      const present = new Map();
      for (const list of Object.values(row)) {
        if (!Array.isArray(list)) continue;
        for (const poly of list) {
          if (!Array.isArray(poly) || poly.length < 6) continue;
          const sig = poly.join(",");
          if (!present.has(sig)) present.set(sig, poly);
        }
      }
      // If every previously cached polygon on this scene is still present, append only the new ones in stable order.
      if (
        partyExploredCache.sceneId === sceneId &&
        partyExploredCache.polygons.length > 0 &&
        partyExploredCache.polygons.length <= present.size &&
        [...partyExploredCache.sigs].every((sig) => present.has(sig))
      ) {
        const nextPolys = partyExploredCache.polygons.slice();
        const nextSigs = new Set(partyExploredCache.sigs);
        for (const [sig, poly] of present) {
          if (nextSigs.has(sig)) continue;
          nextSigs.add(sig);
          nextPolys.push(poly);
        }
        partyExploredCache = { sceneId, key: cacheKey, sigs: nextSigs, polygons: nextPolys };
        return nextPolys;
      }
      const unique = [...present.values()];
      partyExploredCache = { sceneId, key: cacheKey, sigs: new Set(present.keys()), polygons: unique };
      return unique;
    }
    return row[player] ?? [];
  }

  function exploredVersion(player) {
    const scene = getScene();
    return state.exploredVersions.get(player === "*" ? "*" : `${scene?.id}|${player}`) ?? 0;
  }

  function exploredPlayers() {
    const scene = getScene();
    return Object.keys((scene && state.explored[scene.id]) ?? {});
  }

  // The GM's Reset explored: one player's memory of this scene, or everyone's.
  function resetExplored(player, seat) {
    const scene = getScene();
    if (seat.role !== "dm") throw new Error("Only the GM can reset what players have explored.");
    if (!scene) throw new Error("No scene is open.");
    const row = state.explored[scene.id] ?? {};
    if (player) delete row[player];
    else state.explored[scene.id] = {};
    for (const key of [...lastMerged.keys()]) if (key.startsWith(`${scene.id}|`) && (!player || key === `${scene.id}|${player}`)) lastMerged.delete(key);
    for (const name of player ? [player] : Object.keys(row)) bumpExplored(`${scene.id}|${name}`);
    bumpExplored(`${scene.id}|*reset`);
    changed({ keepVision: true });
    return { reset: player || "everyone" };
  }

  return {
    effectsOn,
    invisibleTo,
    polygonFor,
    viewFor,
    explore,
    exploredFor,
    exploredVersion,
    exploredPlayers,
    resetExplored,
  };
}

module.exports = { createMapVision };
