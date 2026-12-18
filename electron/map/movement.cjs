// Host map token lifecycle, movement, wall/region collision, waypoint pathing, move approvals, and trap holds.
const crypto = require("crypto");
const { text, num } = require("./values.cjs");
const { FACTIONS, MAX_TOKENS, heldOf, cleanAuras, cleanBar2, cleanToken, rectOf, sizeOf, randomArtPick, sightAngleOf, cleanFacing, cleanCarried } = require("./tokens.cjs");
const { registryOf } = require("./lighting.cjs");

function createMapMovement(ctx) {
  const {
    state,
    records,
    hasPicture,
    artIds,
    random,
    tableOptions,
    onRegion,
    onFaction,
    onHidden,
    getScene,
    getGeometry,
    getBookkeepingLib,
    presetLightBound,
    lightProfiles,
    sightOn,
    effectsOn,
    polygonFor,
    masked,
    exploredFor,
    resetExplored,
    units,
    diagonalNow,
    squareCenter,
    squareOf,
    freeSpot,
    sceneCenter,
    logKey,
    logOf,
    tokensHere,
    enteredHere,
    markEntered,
    wallsHere,
    doorsHere,
    regionsHere,
    findToken,
    changed,
  } = ctx;

  // The drag (through waypoints) being moved now: its legs are logged under it.
  let dragNow = "";

  // What entering a point costs (Map Studio's difficult terrain, cost 2 by
  // default), or null when the scene has none.
  function terrainCost() {
    const geometry = getGeometry();
    const list = regionsHere().filter((region) => region.kind === "difficult" && region.on);
    if (!list.length) return null;
    return (x, y) => {
      let cost = 1;
      for (const region of list) if (region.cost > cost && geometry.pointInPolygon(x, y, region.points)) cost = region.cost;
      return cost;
    };
  }

  const terrainOut = () => regionsHere().filter((region) => region.kind === "difficult" && region.on).map((region) => ({ points: region.points, cost: region.cost }));

  const regionCentre = (region) => {
    const xs = region.points.filter((_, index) => index % 2 === 0);
    const ys = region.points.filter((_, index) => index % 2 === 1);
    return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  };

  const regionBounds = (region) => {
    const xs = region.points.filter((_, index) => index % 2 === 0);
    const ys = region.points.filter((_, index) => index % 2 === 1);
    return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
  };

  const pointToBoundsDist = (x, y, b) => {
    const dx = x < b.minX ? b.minX - x : x > b.maxX ? x - b.maxX : 0;
    const dy = y < b.minY ? b.minY - y : y > b.maxY ? y - b.maxY : 0;
    return Math.hypot(dx, dy);
  };

  const rotateOffset = (dx, dy, deg) => {
    if (deg === 90) return { dx: -dy, dy: dx };
    if (deg === 180) return { dx: -dx, dy: -dy };
    if (deg === 270) return { dx: dy, dy: -dx };
    return { dx, dy };
  };

  const doorGroupOf = (wall) => {
    if (typeof wall.group === "string" && wall.group) return wall.group;
    const match = /^(fg-.+)-\d+$/.exec(String(wall.id ?? ""));
    return match ? match[1] : wall.id;
  };

  const nearestDoorWall = (pt, maxDist, excludeGroup = null) => {
    let best = null;
    let bestDist = maxDist;
    for (const wall of wallsHere()) {
      if (!(wall.door > 0)) continue;
      const g = doorGroupOf(wall);
      if (excludeGroup && g === excludeGroup) continue;
      const mx = (wall.x1 + wall.x2) / 2;
      const my = (wall.y1 + wall.y2) / 2;
      const d = Math.hypot(mx - pt.x, my - pt.y);
      if (d < bestDist) {
        bestDist = d;
        best = wall;
      }
    }
    return best;
  };

  function resolveTeleportTarget(region) {
    const scene = getScene();
    const dest = region.to;
    if (typeof dest === "string" && dest) {
      const named = regionsHere().find((item) => item.name.toLowerCase() === dest.toLowerCase() && item.id !== region.id);
      if (named) return { sceneId: scene.id, point: regionCentre(named), region: named };
      return null;
    }
    if (dest && typeof dest === "object" && Number.isFinite(Number(dest.x)) && Number.isFinite(Number(dest.y))) {
      const sceneId = typeof dest.sceneId === "string" && dest.sceneId ? dest.sceneId : scene.id;
      return { sceneId, point: { x: Number(dest.x), y: Number(dest.y) }, region: null };
    }
    return null;
  }

  // Execute a teleport region: supports single-token, whole-room, room+nearby party, or DM-selected tokens,
  // relative formation + 90/180/270 clockwise rotation, silent door-state sync, explored fog reset, and cross-scene transfer.
  function executeTeleport(region, { triggeringToken = null, tokenIds = null, fallbackTokenIds = null, seat, notify = true } = {}) {
    const scene = getScene();
    const geometry = getGeometry();
    if (!scene || !region || region.kind !== "teleport") return { moved: [], sceneId: scene?.id ?? null };
    const target = resolveTeleportTarget(region);
    if (!target) return { moved: [], sceneId: scene.id };
    const cfg = region.teleport ?? {};
    const scope = cfg.scope ?? "single";
    const rot = cfg.rotate === 90 || cfg.rotate === 180 || cfg.rotate === 270 ? cfg.rotate : 0;
    const preserve = Boolean(cfg.preserveRelative || rot > 0);
    const list = tokensHere();

    let movers = [];
    if (Array.isArray(tokenIds) && tokenIds.length) {
      const wanted = new Set(tokenIds.map(String));
      movers = list.filter((t) => wanted.has(t.id));
    } else if (scope === "single" && triggeringToken) {
      movers = [triggeringToken];
    } else {
      const inside = list.filter((t) => geometry.pointInPolygon(t.x, t.y, region.points));
      const set = new Set(inside);
      if (triggeringToken) set.add(triggeringToken);
      if (scope === "nearby") {
        const bounds = regionBounds(region);
        const gridPx = geometry.gridSize(scene);
        const gridDist = scene.grid?.distance > 0 ? scene.grid.distance : 5;
        const radiusPx = ((Number(cfg.radius) || 20) / gridDist) * gridPx;
        for (const t of list) {
          if (set.has(t) || t.hidden) continue;
          // Pull nearby party/friendly tokens (e.g. standing right outside the doorway) without sucking in monsters behind stone walls.
          if (t.faction !== "friend" && !t.owner) continue;
          if (pointToBoundsDist(t.x, t.y, bounds) <= radiusPx) set.add(t);
        }
      }
      movers = [...set];
      if (!movers.length && Array.isArray(fallbackTokenIds) && fallbackTokenIds.length) {
        const fb = new Set(fallbackTokenIds.map(String));
        movers = list.filter((t) => fb.has(t.id));
      }
    }
    if (!movers.length) return { moved: [], sceneId: target.sceneId };

    const srcCenter = regionCentre(region);
    const dstCenter = target.point;
    const crossScene = target.sceneId !== scene.id;

    // Silent door sync on same-scene teleports (e.g. B1 Room 15 -> Room 16 matches door open/closed state with zero sound/chat).
    if (!crossScene && cfg.syncDoors) {
      const maxDoorDist = geometry.gridSize(scene) * 4.5;
      const srcDoor = nearestDoorWall(srcCenter, maxDoorDist);
      if (srcDoor) {
        const srcGroup = doorGroupOf(srcDoor);
        const dstDoor = nearestDoorWall(dstCenter, maxDoorDist, srcGroup);
        if (dstDoor) {
          const doors = doorsHere();
          const srcState = srcDoor.id in doors ? doors[srcDoor.id] : srcDoor.ds;
          const dstGroup = doorGroupOf(dstDoor);
          for (const side of wallsHere()) {
            if ((side.door > 0 || (side.toggle && side.toggle !== "none")) && doorGroupOf(side) === dstGroup) {
              doors[side.id] = srcState;
            }
          }
        }
      }
    }

    const moved = [];
    if (crossScene) {
      if (!Array.isArray(state.tokens[target.sceneId])) state.tokens[target.sceneId] = [];
      const there = state.tokens[target.sceneId];
      const gridPx = geometry.gridSize(scene);
      movers.forEach((token, idx) => {
        if (there.length >= MAX_TOKENS) return;
        let nx = dstCenter.x;
        let ny = dstCenter.y;
        if (preserve) {
          const r = rotateOffset(token.x - srcCenter.x, token.y - srcCenter.y, rot);
          nx = Math.round(dstCenter.x + r.dx);
          ny = Math.round(dstCenter.y + r.dy);
        } else if (idx > 0) {
          const angle = ((idx - 1) * Math.PI) / 4;
          const ring = Math.floor((idx - 1) / 8) + 1;
          nx = Math.round(dstCenter.x + Math.cos(angle) * gridPx * ring);
          ny = Math.round(dstCenter.y + Math.sin(angle) * gridPx * ring);
        }
        const atIdx = list.indexOf(token);
        if (atIdx >= 0) list.splice(atIdx, 1);
        there.push({ ...token, x: nx, y: ny });
        state.moveLog.delete(logKey(token));
        moved.push({ id: token.id, name: token.name, x: nx, y: ny });
      });
    } else {
      const origin = geometry.sceneOrigin(scene);
      const clamp = (p) => ({
        x: Math.min(origin.x + scene.width, Math.max(origin.x, p.x)),
        y: Math.min(origin.y + scene.height, Math.max(origin.y, p.y)),
      });
      const occupied = new Set();
      for (const token of movers) {
        const from = { x: token.x, y: token.y };
        let rawTarget;
        if (preserve) {
          const r = rotateOffset(token.x - srcCenter.x, token.y - srcCenter.y, rot);
          rawTarget = clamp({ x: dstCenter.x + r.dx, y: dstCenter.y + r.dy });
        } else {
          rawTarget = clamp(dstCenter);
        }
        let snapped = geometry.snapCenter(scene, rawTarget.x, rawTarget.y, sizeOf(token));
        const keyOf = (p) => `${Math.round(p.x)},${Math.round(p.y)}`;
        if (occupied.has(keyOf(snapped))) {
          snapped = freeSpot(snapped, sizeOf(token), { throughWalls: false });
        }
        occupied.add(keyOf(snapped));
        token.x = snapped.x;
        token.y = snapped.y;
        delete token.held;
        if (cfg.silent) {
          state.moveLog.delete(logKey(token));
        } else if (snapped.x !== from.x || snapped.y !== from.y) {
          const log = [...logOf(token), { from, to: { ...snapped }, by: seat?.name ?? "GM" }].slice(-200);
          state.moveLog.set(logKey(token), log);
        }
        moved.push({ id: token.id, name: token.name, x: snapped.x, y: snapped.y });
      }
      // Clear explored Fog of War for teleported players so previously explored corridors do not betray the new location.
      if (cfg.clearFog && resetExplored) {
        const dmSeat = { role: "dm", name: "GM" };
        if (tableOptions().partyVision) {
          resetExplored("", dmSeat);
        } else {
          const owners = new Set(movers.map((t) => t.owner).filter(Boolean));
          for (const owner of owners) resetExplored(owner, dmSeat);
        }
      }
    }

    if (notify && moved.length) {
      onRegion({ region, token: triggeringToken ?? movers[0], moved, seat: seat ?? { role: "dm", name: "GM" }, sceneId: scene.id, targetSceneId: target.sceneId });
    }
    return { moved, sceneId: target.sceneId };
  }

  // Where a move from a to b first steps into a trap, pit or teleport it did not start in.
  function enteredRegion(a, b) {
    const scene = getScene();
    const geometry = getGeometry();
    const list = regionsHere().filter((region) => region.on && region.kind !== "difficult" && region.kind !== "interior" && !geometry.pointInPolygon(a.x, a.y, region.points));
    if (!list.length) return null;
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (geometry.gridSize(scene) / 4)));
    for (let step = 1; step <= steps; step += 1) {
      const at = { x: a.x + ((b.x - a.x) * step) / steps, y: a.y + ((b.y - a.y) * step) / steps };
      const region = list.find((item) => geometry.pointInPolygon(at.x, at.y, item.points));
      if (region) return { region, at };
    }
    return null;
  }

  // A token moved, as its mover may: stopped by walls (collide), at the edge of
  // a trap a player's token steps into (and held there until the GM lets it go), or sent on by a teleport. The move is
  // kept to undo and for this turn's path.
  function stepToken(token, to, seat, { snap, collide }) {
    const scene = getScene();
    const geometry = getGeometry();
    const from = { x: token.x, y: token.y };
    // A player's token stays on the map's picture (off it, it would see past every wall); the GM may park one beside it.
    if (seat.role !== "dm") {
      const offset = geometry.sceneOrigin(scene);
      to = { ...to, x: Math.min(offset.x + scene.width, Math.max(offset.x, Number(to.x) || 0)), y: Math.min(offset.y + scene.height, Math.max(offset.y, Number(to.y) || 0)) };
    }
    const result = geometry.settleMove(scene, wallsHere(), doorsHere(), from, to, sizeOf(token), { snap, collide });
    let at = { x: result.x, y: result.y };
    let sprang = null;
    // A play test's token (an "@" seat) springs traps too, but never locks the table.
    const tester = String(seat.name ?? "").startsWith("@");
    if (seat.role !== "dm") {
      const hit = enteredRegion(from, at);
      if (hit) {
        if (hit.region.kind === "teleport") {
          const trigger = hit.region.teleport?.trigger ?? "enter";
          if (trigger === "enter") {
            // Position token inside region first so relative offset calculations use the landing spot.
            token.x = at.x;
            token.y = at.y;
            const res = executeTeleport(hit.region, { triggeringToken: token, seat, notify: true });
            if (res.sceneId && res.sceneId !== scene.id) {
              return { blocked: result.blocked, sprang: hit.region, gone: res.sceneId };
            }
            return { blocked: result.blocked, sprang: hit.region };
          }
          // For "manual" or "door-close" teleports, let the player walk in uninterrupted and quietly alert the GM.
          token.x = at.x;
          token.y = at.y;
          if (at.x !== from.x || at.y !== from.y) {
            const log = [...logOf(token), { from, to: { ...at }, by: seat.name, ...(dragNow ? { drag: dragNow } : {}) }].slice(-200);
            state.moveLog.set(logKey(token), log);
          }
          onRegion({ region: hit.region, token, seat, sceneId: scene.id, pendingTeleport: true });
          return { blocked: result.blocked, sprang: null };
        }
        sprang = hit.region;
        // A trap or pit: the token stops on the first square of it.
        const stop = geometry.snapCenter(scene, hit.at.x, hit.at.y, sizeOf(token));
        at = geometry.pointInPolygon(stop.x, stop.y, hit.region.points) ? stop : { x: Math.round(hit.at.x), y: Math.round(hit.at.y) };
        if (!tester) token.held = { region: hit.region.id, name: hit.region.name, at: Date.now() };
      }
    }
    token.x = at.x;
    token.y = at.y;
    if (at.x !== from.x || at.y !== from.y) {
      // A drag through waypoints logs each leg under one drag, undone together.
      const log = [...logOf(token), { from, to: { ...at }, by: seat.name, ...(dragNow ? { drag: dragNow } : {}) }].slice(-200);
      state.moveLog.set(logKey(token), log);
    }
    if (sprang) onRegion({ region: sprang, token, seat, sceneId: scene.id });
    return { blocked: result.blocked, sprang };
  }

  // Effective movement speed of a token (base speed from race/class/NPC + encumbrance + exhaustion + immobilizing conditions).
  function tokenSpeedInfo(token) {
    const bookkeepingLib = getBookkeepingLib();
    const record = token?.recordId ? records.get(token.recordId) : null;
    const data = record?.data && typeof record.data === "object" ? record.data : null;
    const registryLib = registryOf();
    const game = data ? registryLib?.rulesetOfRecord?.(data.ruleset) : null;
    const rawSpeed = data?.speed ?? data?.movement ?? data?.walk ?? data?.spd ?? "";
    const speedMatch = /\d+/.exec(String(rawSpeed ?? ""));
    let base = speedMatch ? Number(speedMatch[0]) : null;
    const notes = [];
    let effective = base;
    // Encumbrance penalty (automatically accounts for carried items, containers, and dropped bags via bookkeeping.mjs).
    if (data && bookkeepingLib) {
      const switches = bookkeepingLib.switchesOf(tableOptions());
      const load = bookkeepingLib.encumbranceOf(game?.bookkeeping ?? null, data, switches);
      if (load && !load.off) {
        if (load.level?.base && !base) {
          base = load.level.base;
          effective = base;
        }
        if (load.level && load.level.speed !== null && load.level.speed !== undefined) {
          effective = load.level.speed;
          if (base !== null && effective < base) {
            notes.push(`${load.level.label} (${effective} ft)`);
          }
        } else if (load.max > 0 && load.used > load.max) {
          // Over absolute carrying capacity (5E standard rule when variant encumbrance is off): speed drops to 5 ft.
          effective = Math.min(effective ?? 5, 5);
          notes.push(`Over capacity (${load.used}/${load.max} ${load.unit})`);
        }
      }
    }
    // Exhaustion (5E: level 2–4 halves speed, level 5+ sets speed to 0).
    const exh = Number(data?.exhaustion ?? 0);
    if (Number.isFinite(exh) && exh >= 5 && effective !== null) {
      effective = 0;
      notes.push(`Exhaustion ${exh} (0 ft)`);
    } else if (Number.isFinite(exh) && exh >= 2 && effective !== null) {
      effective = Math.floor(effective / 2);
      notes.push(`Exhaustion ${exh} (half)`);
    }
    // Combat tracker conditions that zero or halve movement speed.
    const activeEffects = effectsOn(token).filter((e) => !e.paused);
    const labels = activeEffects.map((e) => String(e.label ?? "").toLowerCase());
    const stopCond = labels.find((l) => /\b(grappled|restrained|paralyzed|petrified|stunned|unconscious|incapacitated|prone\s*0)\b/.test(l));
    if (stopCond && effective !== null) {
      effective = 0;
      notes.push("Immobilized (0 ft)");
    } else if (labels.some((l) => /\bslow(ed)?\b/.test(l)) && effective !== null) {
      effective = Math.floor(effective / 2);
      notes.push("Slowed (half)");
    }
    return {
      baseSpeed: base,
      effectiveSpeed: effective,
      speedNote: base !== null ? (notes.length ? `Base ${base} ft · ${notes.join(", ")}` : `Base ${base} ft`) : "Speed unknown",
    };
  }

  function enrichMoveRequest(request) {
    const scene = getScene();
    const geometry = getGeometry();
    const token = tokensHere().find((item) => item.id === request.id);
    const pts = [request.from, ...(request.via ?? []), request.to].flatMap((p) => [p.x, p.y]);
    const dist = scene && pts.length >= 4 ? geometry.pathDistance(scene, pts, geometry.diagonalRule(diagonalNow()), terrainCost()).total : 0;
    const unitLabel = String(scene?.grid?.units ?? "ft") || "ft";
    const speed = token ? tokenSpeedInfo(token) : { baseSpeed: null, effectiveSpeed: null, speedNote: "Speed unknown" };
    let status = "warn";
    if (speed.effectiveSpeed !== null) {
      if (speed.effectiveSpeed <= 0) status = dist > 0 ? "bad" : "ok";
      else if (dist <= speed.effectiveSpeed) status = "ok";
      else if (dist <= speed.effectiveSpeed * 2) status = "warn";
      else status = "bad";
    }
    return {
      ...request,
      distance: dist,
      units: unitLabel,
      baseSpeed: speed.baseSpeed,
      effectiveSpeed: speed.effectiveSpeed,
      speedNote: speed.speedNote,
      status,
    };
  }

  // A player's move while the GM has locked movement: asked for, until the GM says.
  function requestMove(token, to, seat) {
    const scene = getScene();
    const geometry = getGeometry();
    const point = geometry.snapCenter(scene, to.x, to.y, sizeOf(token));
    const from = { x: token.x, y: token.y };
    // The walk round the walls, as the player's drag showed it: the GM sees it and Accept walks it.
    const route = Number(token.squares) <= 1 && !token.w && geometry.gridKind(scene) === "square" && geometry.firstBlock(wallsHere(), doorsHere(), from, point) !== null ? geometry.routeSquares(scene, wallsHere(), doorsHere(), from, point, { diagonal: diagonalNow(), costAt: terrainCost() }) : null;
    const req = { id: token.id, name: token.name, by: seat.name, from, to: point, ...(route && route.length > 2 ? { via: route.slice(1, -1) } : {}), at: Date.now() };
    state.moveRequests.set(logKey(token), req);
    return enrichMoveRequest(req);
  }

  function requestsHere() {
    const scene = getScene();
    if (!scene) return [];
    const prefix = `${scene.id}|`;
    return [...state.moveRequests].filter(([key]) => key.startsWith(prefix)).map(([, request]) => enrichMoveRequest(request));
  }

  // FG's TPTY (Token: Party vision and movement): with the GM's switch on, a player sees through every
  // player's token and may move them all.
  function partyToken(token, seat) {
    return seat.role === "player" && Boolean(tableOptions().partyVision) && Boolean(token.owner) && !token.owner.startsWith("@");
  }

  function canMove(token, seat) {
    return seat.role === "dm" || (token.owner !== "" && token.owner === seat.name) || partyToken(token, seat);
  }

  // Moves a token. Players are stopped by walls and closed doors on a
  // line-of-sight scene; the GM is not (as in FG).
  function move(id, to, seat, { snap = true, collide, routed = false } = {}) {
    const scene = getScene();
    const geometry = getGeometry();
    if (!scene) throw new Error("No scene is open.");
    const token = findToken(id);
    if (!canMove(token, seat)) throw new Error("That is not your token.");
    if (seat.role !== "dm" && token.locked) throw new Error(`${token.name} is locked in place.`);
    if (seat.role !== "dm" && token.held) throw new Error(`${token.name}: The trap holds it: the GM decides what happens.`);
    if (seat.role !== "dm" && state.locked[scene.id] && !String(seat.name ?? "").startsWith("@")) {
      // Locked: the move becomes a request with its path on the GM's map (not a play test's token).
      const request = requestMove(token, to, seat);
      changed({ keepVision: true });
      return { token, blocked: false, requested: true, request };
    }
    const blockByWalls = collide ?? (seat.role !== "dm" && sightOn());
    // A square grid, snapped, a wall or a closed door across the straight line: the token walks round it square by
    // square (the shortest walk, as the drag showed it), its path kept as one move. None reaches it: a player is
    // stopped at the wall as before; the GM goes straight (FG's GM moves through walls). Alt: straight, as dropped.
    if (snap && !routed && Number(token.squares) <= 1 && !token.w && geometry.gridKind(scene) === "square") {
      const from = { x: token.x, y: token.y };
      const target = geometry.snapCenter(scene, Number(to.x), Number(to.y), 1);
      if (geometry.firstBlock(wallsHere(), doorsHere(), from, target) !== null) {
        const route = geometry.routeSquares(scene, wallsHere(), doorsHere(), from, target, { diagonal: diagonalNow(), costAt: terrainCost() });
        if (route && route.length > 2) return moveVia(id, route.slice(1), seat, { snap, collide, routed: true });
      }
    }
    const result = stepToken(token, to, seat, { snap, collide: blockByWalls });
    changed({ keepVision: true });
    return { token, ...result };
  }

  // FG's waypoints: a drag through points in order, leg by leg, each leg stopped by walls, a trap, a teleport; the
  // move ends where a leg stops. Locked for a player: one request, to where it ends.
  function moveVia(id, points, seat, options = {}) {
    const scene = getScene();
    // A drag has at most 31 points; a walk round the walls (routed) as many squares as it takes.
    const legs = (Array.isArray(points) ? points : []).slice(0, options.routed ? Infinity : 31).map((point) => ({ x: num(point?.x, NaN), y: num(point?.y, NaN) }));
    if (!legs.length || legs.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y))) throw new Error("Where to?");
    if (seat.role !== "dm" && scene && state.locked[scene.id] && !String(seat.name ?? "").startsWith("@")) return move(id, legs.at(-1), seat, options);
    let done = null;
    // A leg that walks round a wall is part of the drag it is in: one drag, undone as one.
    const outer = dragNow;
    if (!outer) dragNow = crypto.randomBytes(4).toString("hex");
    try {
      for (const to of legs) {
        done = move(id, to, seat, options);
        if (done.requested || done.blocked || done.sprang || done.gone) break;
      }
    } finally {
      dragNow = outer;
    }
    return done;
  }

  function heldToken(tokenId) {
    const token = tokensHere().find((item) => item.id === tokenId);
    if (!token?.held) throw new Error("No trap holds that token.");
    return { token, region: regionsHere().find((region) => region.id === token.held.region) ?? null };
  }

  return {
    terrainCost,
    terrainOut,
    requestsHere,
    partyToken,
    // A character given to another player, released or kept by the GM: its tokens on every map follow.
    reown(recordId, owner) {
      let changedAny = false;
      for (const list of Object.values(state.tokens)) {
        for (const token of list ?? []) {
          if (token && token.recordId === recordId && token.owner !== owner) {
            token.owner = owner;
            changedAny = true;
          }
        }
      }
      if (changedAny) changed();
      return changedAny;
    },
    // Places a token. A player may place only a character they own, once
    // (FG: a player drags their character onto a shared map), and only:
    // - while the GM has not locked token movement;
    // - on the map;
    // - on a line-of-sight scene where the party has tokens, where the party sees now;
    // - on one where the party has none, only if that character has never been
    //   on this map: once it has, the GM puts it back (no teleporting by
    //   taking a token off and dropping it somewhere new).
    place(input, seat) {
      const scene = getScene();
      const geometry = getGeometry();
      if (!scene) throw new Error("No scene is open.");
      const record = input.recordId ? records.get(input.recordId, seat) : null;
      if (input.recordId && !record) throw new Error("You cannot place that.");
      const player = seat.role !== "dm";
      if (player && (!record || record.owner !== seat.name)) throw new Error("You can place only your own character.");
      const pc = record && record.type === "character";
      if (pc && !input.allowSecond) {
        const existing = tokensHere().find((token) => token.recordId === record.id);
        if (existing) return existing;
      }
      // The party's token (the party sheet's): one a map; dropped again, it moves there.
      if (record?.type === "party") {
        const existing = tokensHere().find((token) => token.recordId === record.id);
        if (existing) {
          if (Number.isFinite(input.x) && Number.isFinite(input.y)) {
            existing.x = input.x;
            existing.y = input.y;
            changed();
          }
          return existing;
        }
      }
      if (player && state.locked[scene.id]) throw new Error("The GM has locked token movement.");
      if (tokensHere().length >= MAX_TOKENS) throw new Error("This scene has too many tokens.");
      // A starship's by its tonnage; anyone else's by its space.
      // The party's token marks where the party is on a big map: a twelfth of the map's shorter side, so it shows.
      const partySize = () => Math.max(1, Math.round(Math.min(scene.width, scene.height) / 12 / Math.max(1, geometry.gridSize(scene))));
      const sized = record?.type === "starship" ? require("../starships.cjs").shipSquares(record.data?.tons) : record?.type === "party" ? partySize() : record ? geometry.tokenSquares(record.data?.space, units()) : 1;
      // Width and height in squares (a cart 2 x 1): not square, its squares is the larger.
      // One of them given: the other is its size in squares.
      const wantW = player ? undefined : (input.width ?? input.w);
      const wantH = player ? undefined : (input.height ?? input.h);
      const base = player ? sized : Math.min(50, Math.max(0.25, num(input.squares, sized)));
      const given = wantW !== undefined || wantH !== undefined;
      const rect = given ? rectOf(wantW ?? base, wantH ?? base) : {};
      const squares = rect.w ? Math.max(rect.w, rect.h) : given ? Math.min(50, Math.max(0.25, num(wantW ?? wantH, base))) : base;
      const size = rect.w ? { ...rect, squares } : squares;
      let point;
      if (Number.isFinite(input.col) && Number.isFinite(input.row)) point = squareCenter(input.col, input.row, size);
      else if (Number.isFinite(input.x) && Number.isFinite(input.y)) point = { x: input.x, y: input.y };
      else point = sceneCenter();
      point = freeSpot(point.x, point.y, size);
      if (player) {
        const offset = geometry.sceneOrigin(scene);
        if (!(point.x >= offset.x && point.y >= offset.y && point.x <= offset.x + scene.width && point.y <= offset.y + scene.height)) throw new Error("Place your token on the map.");
        if (sightOn()) {
          const party = tokensHere().filter((token) => token.owner !== "" && !token.hidden);
          if (party.length > 0) {
            if (!geometry.seen(point.x, point.y, party.map(polygonFor), 0)) throw new Error("Place your token where the party can see.");
          } else {
            throw new Error(record && enteredHere().includes(record.id) ? `${record.name} has been on this map: the GM places it again.` : "The GM places your token on this map first.");
          }
        }
      }
      // Its picture (the GM's): one named, else one at random from a folder or wildcard given, else from its record's.
      const pattern = seat.role === "dm" ? (input.randomArt ?? (record && record.type !== "character" ? record.data?.tokenRandom : null)) : null;
      const artId = seat.role === "dm" && typeof input.art === "string" && hasPicture(input.art) ? input.art : pattern ? randomArtPick(pattern, artIds(), random) : null;
      const token = cleanToken({
        recordId: record?.id ?? null,
        name: player ? (record?.name || "Token") : (input.name || record?.name || "Token"),
        x: point.x,
        y: point.y,
        squares,
        ...rect,
        ...(artId ? { artId } : {}),
        owner: pc ? record.owner : seat.role === "dm" ? text(input.owner, "") : seat.name,
        faction: player ? "friend" : (input.faction ?? (pc ? "friend" : "foe")),
        hidden: seat.role === "dm" && Boolean(input.hidden),
        // What players call it until it is known (an encounter's unidentified creature).
        ...(seat.role === "dm" && input.unidentified ? { unidentified: text(input.unidentified, "") } : {}),
        ...(input.elevation !== undefined ? { elevation: input.elevation } : {}),
        ...(input.facing !== undefined ? { facing: input.facing } : {}),
        ...(!player && input.light !== undefined ? { light: typeof input.light === "string" ? presetLightBound(input.light, lightProfiles()) : input.light } : {}),
        ...(seat.role === "dm" && input.auras ? { auras: input.auras } : {}),
        ...(input.flipX ? { flipX: true } : {}),
        ...(input.flipY ? { flipY: true } : {}),
        ...(seat.role === "dm" && input.locked ? { locked: true } : {}),
        ...(seat.role === "dm" && input.bar2 ? { bar2: input.bar2 } : {}),
        ...(seat.role === "dm" && input.artScale !== undefined ? { artScale: input.artScale } : {}),
      });
      tokensHere().push(token);
      if (pc) markEntered(record.id);
      changed({ keepVision: true });
      return token;
    },
    move,
    // The walk a move would take (the drag's preview, for a player who is never sent the walls): square centres round
    // the walls, or the straight line when nothing is in the way. Only the seat's own tokens.
    routeOf(id, to, seat) {
      const scene = getScene();
      const geometry = getGeometry();
      if (!scene) throw new Error("No scene is open.");
      const token = findToken(id);
      if (!canMove(token, seat)) throw new Error("That is not your token.");
      const from = { x: token.x, y: token.y };
      const target = Number(token.squares) <= 1 && !token.w ? geometry.snapCenter(scene, num(to?.x, from.x), num(to?.y, from.y), 1) : { x: num(to?.x, from.x), y: num(to?.y, from.y) };
      let walls = wallsHere();
      let doors = doorsHere();
      if (seat.role !== "dm") {
        // Never leak hidden map geometry through the mask or unexplored fog.
        if (masked?.(target.x, target.y)) return { points: [from, target], routed: false, blocked: true };
        if (sightOn()) {
          const ownPolys = tokensHere()
            .filter((item) => !item.hidden && canMove(item, seat))
            .map(polygonFor)
            .filter(Boolean);
          const known = [...ownPolys, ...(exploredFor?.(seat.name) ?? [])];
          if (known.length > 0 && !known.some((poly) => geometry.pointInPolygon(target.x, target.y, poly))) {
            return { points: [from, target], routed: false };
          }
        }
        // Treat unrevealed secret doors as solid walls so routing never discloses secret passages.
        const secretIds = new Set();
        walls = walls.map((wall) => {
          if (wall.kind === "secret" && !wall.found) {
            if (wall.id) secretIds.add(wall.id);
            return { ...wall, kind: "wall" };
          }
          return wall;
        });
        if (secretIds.size > 0) {
          doors = { ...doors };
          for (const sid of secretIds) delete doors[sid];
        }
      }
      if (geometry.gridKind(scene) !== "square" || Number(token.squares) > 1 || token.w || geometry.firstBlock(walls, doors, from, target) === null) return { points: [from, target], routed: false };
      const route = geometry.routeSquares(scene, walls, doors, from, target, { diagonal: diagonalNow(), costAt: terrainCost() });
      return route ? { points: route, routed: true } : { points: [from, target], routed: false, blocked: true };
    },
    moveVia,
    // Several tokens at once (a group dragged together, a marching order):
    // every one must be the seat's to move; each is stopped by walls on its own.
    moveMany(moves, seat, { snap = true, collide } = {}) {
      const scene = getScene();
      if (!scene) throw new Error("No scene is open.");
      if (!Array.isArray(moves) || moves.length === 0) throw new Error("Which tokens?");
      if (moves.length > MAX_TOKENS) throw new Error("Too many tokens at once.");
      const list = moves.map((item) => ({ token: findToken(String(item.id)), to: { x: num(item.x, NaN), y: num(item.y, NaN) } }));
      if (list.some(({ to }) => !Number.isFinite(to.x) || !Number.isFinite(to.y))) throw new Error("Where to?");
      for (const { token } of list) if (!canMove(token, seat)) throw new Error(`${token.name} is not your token.`);
      if (seat.role !== "dm") for (const { token } of list) if (token.locked) throw new Error(`${token.name} is locked in place.`);
      if (seat.role !== "dm") for (const { token } of list) if (token.held) throw new Error(`${token.name}: The trap holds it: the GM decides what happens.`);
      if (seat.role !== "dm" && state.locked[scene.id] && !String(seat.name ?? "").startsWith("@")) {
        const requests = list.map(({ token, to }) => ({ token, blocked: false, requested: true, request: requestMove(token, to, seat) }));
        changed({ keepVision: true });
        return requests;
      }
      const blockByWalls = collide ?? (seat.role !== "dm" && sightOn());
      const out = [];
      for (const { token, to } of list) out.push({ token, ...stepToken(token, to, seat, { snap, collide: blockByWalls }) });
      changed({ keepVision: true });
      return out;
    },
    // Undo a move (Ctrl+Z, the token menu): a player their own token's last
    // move, if it was theirs; the GM any token's. Back where it came from.
    undoMove(id, seat) {
      const scene = getScene();
      if (!scene) throw new Error("No scene is open.");
      const token = findToken(id);
      const log = logOf(token);
      if (!log.length) throw new Error(`${token.name} has no move to undo.`);
      const last = log[log.length - 1];
      if (seat.role !== "dm") {
        if (!canMove(token, seat)) throw new Error("That is not your token.");
        if (last.by !== seat.name) throw new Error("Its last move was not yours.");
        if (state.locked[scene.id]) throw new Error("The GM has locked token movement.");
        if (token.locked) throw new Error(`${token.name} is locked in place.`);
        if (token.held) throw new Error(`${token.name}: The trap holds it: the GM decides what happens.`);
      }
      // A drag through waypoints: all its legs.
      let first = log.length - 1;
      while (last.drag && first > 0 && log[first - 1].drag === last.drag) first -= 1;
      token.x = log[first].from.x;
      token.y = log[first].from.y;
      state.moveLog.set(logKey(token), log.slice(0, first));
      changed({ keepVision: true });
      return { token, undone: log.length };
    },
    // A token's turn begins on the combat tracker: its path starts again.
    clearPath(tokenId) {
      const scene = getScene();
      if (!scene) return;
      if (state.moveLog.delete(`${scene.id}|${tokenId}`)) changed({ keepVision: true });
    },
    path: (tokenId) => {
      const scene = getScene();
      return scene ? (state.moveLog.get(`${scene.id}|${tokenId}`) ?? []).map((moveItem) => ({ ...moveItem })) : [];
    },
    // The GM's approval of moves asked for while movement is locked: some (ids) or all, accepted or cancelled.
    approveMoves(ids, accept, seat) {
      const scene = getScene();
      if (seat.role !== "dm") throw new Error("Only the GM approves moves.");
      if (!scene) throw new Error("No scene is open.");
      const wanted = requestsHere().filter((request) => ids === "all" || (Array.isArray(ids) && ids.includes(request.id)));
      const out = [];
      for (const request of wanted) {
        state.moveRequests.delete(`${scene.id}|${request.id}`);
        const token = tokensHere().find((item) => item.id === request.id);
        if (!token) continue;
        if (accept) {
          // The move as its player would make it: walls stop it, traps spring.
          const player = { role: "player", name: request.by };
          let result = { blocked: false };
          dragNow = crypto.randomBytes(4).toString("hex");
          try {
            for (const step of [...(request.via ?? []), request.to]) {
              result = stepToken(token, step, player, { snap: true, collide: sightOn() });
              if (result.blocked || result.sprang || result.gone) break;
            }
          } finally {
            dragNow = "";
          }
          out.push({ id: token.id, name: token.name, accepted: true, ...(result.blocked ? { blocked: true } : {}), ...(result.sprang ? { sprang: result.sprang.name } : {}) });
        } else out.push({ id: token.id, name: token.name, accepted: false });
      }
      changed({ keepVision: true });
      return out;
    },
    moveRequests: () => requestsHere(),
    // A token a trap holds: the rolls made for it (save, damage), and let go (the GM, or the trap's automation).
    heldToken,
    updateHeld(tokenId, patch, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM decides what a trap does.");
      const { token } = heldToken(tokenId);
      token.held = heldOf({ ...token.held, ...patch });
      changed({ keepVision: true });
      return token.held;
    },
    release(tokenId, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM lets a token go.");
      const { token } = heldToken(tokenId);
      delete token.held;
      changed({ keepVision: true });
      return { token: token.id, released: true };
    },
    canControl(id, seat) {
      const token = tokensHere().find((item) => item.id === id);
      return Boolean(token && (seat?.role === "dm" || canMove(token, seat)));
    },
    update(id, patch, seat) {
      const scene = getScene();
      const geometry = getGeometry();
      const token = findToken(id);
      // A player may light or put out a light on their own token, turn, elevate, or flip it; nothing else.
      if (seat.role !== "dm") {
        const keys = Object.keys(patch);
        if (!canMove(token, seat) || keys.some((key) => !["light", "facing", "elevation", "flipX", "flipY"].includes(key))) throw new Error("Only the GM can change tokens.");
      }
      if (patch.facing !== undefined) token.facing = cleanFacing(patch.facing);
      if (patch.flipX !== undefined) {
        if (patch.flipX) token.flipX = true;
        else delete token.flipX;
      }
      if (patch.flipY !== undefined) {
        if (patch.flipY) token.flipY = true;
        else delete token.flipY;
      }
      if (patch.locked !== undefined) {
        if (patch.locked) token.locked = true;
        else delete token.locked;
      }
      if (patch.auras !== undefined) {
        const nextAuras = cleanAuras(patch.auras);
        if (nextAuras.length) token.auras = nextAuras;
        else delete token.auras;
      }
      if (patch.bar2 !== undefined) {
        const nextBar = cleanBar2(patch.bar2);
        if (nextBar) token.bar2 = nextBar;
        else delete token.bar2;
      }
      // Its picture's scale (the GM's): 1 (or null) back to filling its disc. forRecord: every token of its record
      // too (the record's tokenScale: the goblins placed later).
      if (patch.artScale !== undefined) {
        const scale = patch.artScale === null ? 1 : Math.min(4, Math.max(0.2, num(patch.artScale, 1)));
        if (scale === 1) delete token.artScale;
        else token.artScale = Math.round(scale * 100) / 100;
        if (patch.forRecord && token.recordId && records.get(token.recordId)) records.update(token.recordId, { data: { tokenScale: scale === 1 ? null : token.artScale } }, seat);
      }
      if (patch.elevation !== undefined) token.elevation = cleanToken({ x: 0, y: 0, elevation: patch.elevation }).elevation;
      if (patch.unidentified !== undefined) token.unidentified = text(patch.unidentified, "").slice(0, 48);
      if (patch.senses !== undefined) token.senses = text(patch.senses, "").slice(0, 200);
      if (patch.noSight !== undefined) {
        if (patch.noSight) token.noSight = true;
        else delete token.noSight;
      }
      if (patch.sightAngle !== undefined) {
        const angle = sightAngleOf(patch.sightAngle);
        if (angle < 360) token.sightAngle = angle;
        else delete token.sightAngle;
      }
      if (patch.light !== undefined) {
        if (seat.role !== "dm" && patch.light !== null && patch.light !== "" && typeof patch.light !== "string") {
          throw new Error("Players may only choose stock light presets.");
        }
        token.light = typeof patch.light === "string" ? presetLightBound(patch.light, lightProfiles()) : cleanCarried(patch.light);
      }
      if (patch.vision !== undefined) token.vision = patch.vision == null ? null : Math.min(1000, Math.max(0, num(patch.vision, 0)));
      if (patch.name !== undefined) token.name = text(patch.name, token.name).slice(0, 48);
      const wasHidden = Boolean(token.hidden);
      if (patch.hidden !== undefined) token.hidden = Boolean(patch.hidden);
      if (patch.squares !== undefined) {
        // A size in squares makes it square again.
        token.squares = Math.min(50, Math.max(0.25, num(patch.squares, token.squares)));
        delete token.w;
        delete token.h;
      }
      if (patch.width !== undefined || patch.height !== undefined) {
        // Width and height in squares (a cart 2 x 1); the same both ways: square.
        const { w, h } = geometry.footprint(token);
        const width = Math.min(50, Math.max(0.25, num(patch.width, w)));
        const height = Math.min(50, Math.max(0.25, num(patch.height, h)));
        // On a square grid its top-left square stays where it was.
        const corner = geometry.gridKind(scene) === "square" ? squareOf(token) : null;
        token.squares = Math.max(width, height);
        if (width === height) {
          delete token.w;
          delete token.h;
        } else Object.assign(token, { w: width, h: height });
        if (corner) Object.assign(token, squareCenter(corner.col, corner.row, { w: width, h: height }));
      }
      // Its picture (the GM's): one from the art library ("" or null: its record's again).
      if (patch.art !== undefined) {
        if (patch.art && !hasPicture(String(patch.art))) throw new Error("No such picture in the art library.");
        if (patch.art) token.artId = String(patch.art).slice(0, 400);
        else delete token.artId;
      }
      // A folder or wildcard its picture is picked from at random: this token's picked again from it; forRecord: its
      // record's tokens placed from now on pick theirs from it too ("": off, back to the record's own picture).
      if (patch.randomArt !== undefined) {
        const pattern = text(patch.randomArt, "").trim().slice(0, 400);
        if (patch.forRecord && token.recordId && records.get(token.recordId)) records.update(token.recordId, { data: { tokenRandom: pattern || null } }, seat);
        const pick = pattern ? randomArtPick(pattern, artIds(), random) : null;
        if (pattern && !pick) throw new Error(`No pictures in the art library match ${pattern}.`);
        if (pick) token.artId = pick;
        else delete token.artId;
      }
      const wasFaction = token.faction;
      if (patch.faction !== undefined && FACTIONS.includes(patch.faction)) token.faction = patch.faction;
      if (patch.owner !== undefined) token.owner = text(patch.owner, "").slice(0, 24);
      changed({ keepVision: true });
      // Its tracker entry takes the same side (FG's friend/foe on both).
      if (token.faction !== wasFaction && token.faction !== "none") onFaction(token);
      // And is shown or hidden with it (FG's tracker visibility and the token are one).
      if (Boolean(token.hidden) !== wasHidden) onHidden(token);
      return token;
    },
    remove(id, seat) {
      const scene = getScene();
      const list = tokensHere();
      const token = findToken(id);
      if (!canMove(token, seat)) throw new Error("That is not your token.");
      if (seat.role !== "dm" && state.locked[scene.id]) throw new Error("The GM has locked token movement.");
      list.splice(list.indexOf(token), 1);
      state.moveLog.delete(logKey(token));
      state.moveRequests.delete(logKey(token));
      if (token.recordId && records.get(token.recordId)?.type === "character") markEntered(token.recordId);
      changed({ keepVision: true });
      return token;
    },
    // GM manual trigger for any teleport region (supports selected tokens, whole room, or room + nearby party).
    triggerTeleport(regionId, seat, { tokenIds = null, fallbackTokenIds = null } = {}) {
      if (seat.role !== "dm") throw new Error("Only the GM can trigger teleports.");
      const scene = getScene();
      if (!scene) throw new Error("No scene is open.");
      const region = regionsHere().find((item) => item.id === regionId && item.kind === "teleport");
      if (!region) throw new Error(`No teleport region ${regionId}.`);
      const res = executeTeleport(region, { tokenIds, fallbackTokenIds, seat, notify: true });
      if (res.moved.length) changed();
      return res;
    },
    // Automatic "door-close" teleport hook: when a door closes next to an armed door-close teleport region with tokens inside.
    handleDoorClosed(wall, seat) {
      const scene = getScene();
      const geometry = getGeometry();
      if (!scene || !wall) return null;
      const closedGroup = doorGroupOf(wall);
      const maxDoorDist = geometry.gridSize(scene) * 4.5;
      for (const region of regionsHere()) {
        if (!region.on || region.kind !== "teleport" || region.teleport?.trigger !== "door-close") continue;
        const nearDoor = nearestDoorWall(regionCentre(region), maxDoorDist);
        if (!nearDoor || doorGroupOf(nearDoor) !== closedGroup) continue;
        const hasOccupant = tokensHere().some((t) => geometry.pointInPolygon(t.x, t.y, region.points));
        if (!hasOccupant) continue;
        const res = executeTeleport(region, { seat, notify: true });
        if (res.moved.length) changed();
        return res;
      }
      return null;
    },
  };
}

module.exports = { createMapMovement };
