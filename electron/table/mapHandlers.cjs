// WebSocket map, scene, playtest, token-light, ping, and ruler message handlers.
// Note: uses if/else dispatch (never kebab-case switch labels) to stay compatible with check-coverage.mjs.
const { text, num } = require("./values.cjs");
const { sanitizeScene } = require("./scene.cjs");

function createMapHandlers(ctx) {
  const {
    TEST_SEAT,
    clients,
    records,
    audio,
    map,
    prep,
    sharedTo,
    previewedMaps,
    stagedImages,
    getScene,
    setSceneValue,
    getImage,
    setImageValue,
    getPreloaded,
    setPreloadedValue,
    bumpImageVersion,
    getTesting,
    setTesting,
    getPreviewing,
    setPreviewing,
    setPreviewAs,
    setPreviewTokenId,
    getCombat,
    gmMap,
    mapOf,
    hiddenFor,
    holdBack,
    setPlaytest,
    seatOf,
    speaksAs,
    playerColorOf,
    relayRuler,
    storeTiles,
    broadcastScene,
    sendMaps,
    sendCombat,
    syncTorches,
    lightPresetOf,
    effects,
    bookkeeping,
    resolveTrap,
    addChat,
    onChange,
    send,
  } = ctx;

  // Handles WS map/scene messages. Returns true if handled.
  function handleMapMessage(ws, client, msg) {
    const combat = getCombat();
    const scene = getScene();

    // FG's Share: the table map shown to the players, or not (they are sent no map).
    if (msg.type === "scene-share") {
      if (client.role !== "dm" || !scene) return true;
      holdBack(scene.id, !msg.on);
      onChange("table");
      broadcastScene();
      sendMaps();
      return true;
    }

    // The GM's image window: an image opened privately, closed, or a test.
    if (msg.type === "prep-close" || msg.type === "playtest") {
      if (client.role !== "dm") return true;
      try {
        if (msg.type === "prep-close") {
          setTesting(false);
          setPreviewing(false);
          setPreviewTokenId("");
          prep.clearScene();
        } else if (msg.preview !== undefined) {
          // Player vision preview on or off (a play test ends first).
          if (getTesting()) setPlaytest(false);
          const on = Boolean(msg.preview);
          setPreviewing(on);
          setPreviewAs(on ? text(msg.as, "").slice(0, 24) : "");
          setPreviewTokenId(on ? text(msg.tokenId, "").slice(0, 64) : "");
        } else {
          setPreviewing(false);
          setPreviewTokenId("");
          setPlaytest(Boolean(msg.on), msg.at, msg);
        }
        sendMaps();
      } catch (error) {
        send(ws, { type: "error", reason: error instanceof Error ? error.message : "Not allowed." });
      }
      return true;
    }

    // A drag's walk shown as it goes (a player is never sent the walls): the squares round them, or the straight line.
    if (msg.type === "token-route") {
      const reply = (ok, result, error) => send(ws, { type: "op-result", req: msg.req ?? null, ok, id: "", ...(ok ? { result } : { error }) });
      if (client.role !== "dm" && hiddenFor(client)) {
        reply(false, null, "No map is open.");
        return true;
      }
      try {
        reply(true, mapOf(client).routeOf(String(msg.id ?? ""), { x: num(msg.x, NaN), y: num(msg.y, NaN) }, seatOf(client)));
      } catch (error) {
        reply(false, null, error instanceof Error ? error.message : "No way there.");
      }
      return true;
    }

    // The map: tokens, doors, line of sight and pings (mapState.cjs decides who may do what).
    if (
      [
        "token-place", "token-move", "token-remove", "token-update", "door", "sight", "lock",
        "scene-settings", "light-place", "light-update", "light-remove", "draw", "draw-update",
        "draw-erase", "draw-clear", "death-marker", "wall", "map-undo", "mask", "label",
        "map-group", "fx", "tile", "explored-reset", "token-undo", "move-approve", "map-sound",
        "trap", "map-region", "door-found", "door-kind", "door-sounds", "door-default",
      ].includes(msg.type)
    ) {
      if (client.role !== "dm" && hiddenFor(client)) {
        send(ws, { type: "error", reason: "No map is open." });
        return true;
      }
      const working = mapOf(client);
      const testing = getTesting();
      const previewing = getPreviewing();
      // Testing: the GM's moves of the test token are a player's (walls, locks).
      const testToken = (id) => testing && client.role === "dm" && working.tokens().some((token) => token.id === id && token.owner === TEST_SEAT.name);
      const seat = seatOf(client);
      try {
        if (msg.type === "token-place") {
          const x = num(msg.x, NaN);
          const y = num(msg.y, NaN);
          const record = msg.recordId ? records.get(msg.recordId, seat) : null;
          let token = null;
          if (record?.type === "character") {
            const existing = working.tokens().find((item) => item.recordId === record.id);
            if (existing && Number.isFinite(x) && Number.isFinite(y)) {
              working.move(existing.id, { x, y }, seat, { snap: true });
              token = existing;
            }
          }
          if (!token) token = working.place({
            recordId: msg.recordId,
            name: msg.name,
            x,
            y,
            hidden: msg.hidden,
            ...(msg.squares !== undefined ? { squares: msg.squares } : {}),
            ...(msg.w !== undefined ? { w: msg.w } : {}),
            ...(msg.h !== undefined ? { h: msg.h } : {}),
            ...(msg.faction !== undefined ? { faction: msg.faction } : {}),
            ...(msg.elevation !== undefined ? { elevation: msg.elevation } : {}),
            ...(msg.facing !== undefined ? { facing: msg.facing } : {}),
            ...(msg.light !== undefined ? { light: msg.light } : {}),
            ...(msg.auras !== undefined ? { auras: msg.auras } : {}),
            ...(msg.flipX !== undefined ? { flipX: msg.flipX } : {}),
            ...(msg.flipY !== undefined ? { flipY: msg.flipY } : {}),
            ...(msg.locked !== undefined ? { locked: msg.locked } : {}),
            ...(msg.bar2 !== undefined ? { bar2: msg.bar2 } : {}),
            ...(msg.art !== undefined ? { art: msg.art } : {}),
            ...(msg.artScale !== undefined ? { artScale: msg.artScale } : {}),
            ...(msg.unidentified !== undefined ? { unidentified: msg.unidentified } : {}),
          }, seat);
          // Placing a character onto any open map auto-adds them to both Party Sheet & Combat Tracker (linked to their token).
          if (record?.type === "character" && token) {
            const gmSeat = { role: "dm", name: "GM" };
            const partyRec = records.get("party");
            const existingMembers = Array.isArray(partyRec?.data?.members) ? partyRec.data.members : [];
            if (!existingMembers.includes(record.id)) {
              if (partyRec) {
                records.update("party", { data: { ...partyRec.data, members: [...existingMembers, record.id] } }, gmSeat);
              } else {
                records.create({ id: "party", type: "party", name: "Party", visibility: "all", data: { members: [record.id], parcel: { coins: {}, items: {} }, quests: {}, encounters: {}, order: { marching: [], watches: {} } } }, gmSeat);
              }
            }
            const ctEntry = combat.entries().find((item) => item.recordId === record.id);
            if (!ctEntry) {
              void combat.add({ recordId: record.id, tokenId: token.id, faction: "friend" }, gmSeat).then(() => syncTorches(false)).catch(() => undefined);
            } else if (ctEntry.tokenId !== token.id) {
              combat.update(ctEntry.id, { tokenId: token.id }, gmSeat);
            }
            syncTorches(false);
          }
        } else if (msg.type === "token-move" && Array.isArray(msg.moves)) {
          // A group dragged together (in Player vision preview, walls block the GM just like players).
          const moved = working.moveMany(msg.moves.slice(0, 400), seat, { snap: msg.snap !== false, ...(previewing ? { collide: working.sightOn() } : {}) });
          if (moved.some((item) => item.requested)) {
            send(ws, { type: "notice", text: "The GM has locked token movement: your move waits for the GM." });
            const names = moved.filter((item) => item.requested).map((item) => item.token?.name || "Token").join(", ");
            for (const [peer, info] of clients) if (info.role === "dm") send(peer, { type: "notice", text: `Move requested: ${names} (${seat.name})` });
          } else if (moved.some((item) => item.blocked)) send(ws, { type: "notice", text: "A wall is in the way." });
        } else if (msg.type === "token-move") {
          const to = { x: num(msg.x, NaN), y: num(msg.y, NaN) };
          if (!Number.isFinite(to.x) || !Number.isFinite(to.y) || Math.abs(to.x) > 1e7 || Math.abs(to.y) > 1e7) throw new Error("Where to?");
          // Waypoints set while dragging (Space): the token goes through each in turn.
          const via = Array.isArray(msg.via) ? msg.via.slice(0, 30) : [];
          const mover = testToken(String(msg.id ?? "")) ? TEST_SEAT : seat;
          const moveOpts = { snap: msg.snap !== false, ...(previewing ? { collide: working.sightOn() } : {}) };
          const { token: movedToken, blocked, requested, request } = via.length ? working.moveVia(String(msg.id ?? ""), [...via, to], mover, moveOpts) : working.move(String(msg.id ?? ""), to, mover, moveOpts);
          // Locked: FG's TokenMoveManager, the move waits for the GM's yes.
          if (requested) {
            send(ws, { type: "notice", text: "The GM has locked token movement: your move waits for the GM." });
            const distText = request ? ` (${request.distance} ${request.units})` : "";
            for (const [peer, info] of clients) if (info.role === "dm") send(peer, { type: "notice", text: `Move requested: ${movedToken?.name || "Token"}${distText} by ${seat.name}` });
          } else if (blocked) send(ws, { type: "notice", text: "A wall is in the way." });
        } else if (msg.type === "token-undo") {
          // Undo a move: a player their own last move, the GM any.
          working.undoMove(String(msg.id ?? ""), testToken(String(msg.id ?? "")) ? TEST_SEAT : seat);
        } else if (msg.type === "map-sound") {
          // The GM's sounds placed on the map (Scene settings): placed, changed, removed.
          if (msg.action === "add") working.addMapSound(msg.sound ?? {}, seat);
          else if (msg.action === "update") working.updateMapSound(String(msg.id ?? ""), msg.patch ?? {}, seat);
          else if (msg.action === "remove") working.removeMapSound(String(msg.id ?? ""), seat);
          else throw new Error("What should the sound do?");
        } else if (msg.type === "move-approve") {
          // The GM's approval strip: a player's locked move (or all of them) accepted or cancelled.
          if (client.role !== "dm") throw new Error("Only the GM approves moves.");
          working.approveMoves(msg.all ? "all" : Array.isArray(msg.ids) ? msg.ids.map(String).slice(0, 400) : [String(msg.id ?? "")], msg.accept !== false, seat);
        } else if (msg.type === "token-remove") {
          working.remove(String(msg.id ?? ""), seat);
        } else if (msg.type === "token-update") {
          const tokenId = String(msg.id ?? "");
          const patch = msg.patch ?? {};
          const stockLightPreset = (val) => {
            const raw = typeof val === "string" ? val : val?.name;
            const p = lightPresetOf(raw);
            if (p) return p;
            if (/^light([-\s]+spell)?$/i.test(String(raw ?? "").trim())) return "light-spell";
            if (/^daylight$/i.test(String(raw ?? "").trim())) return "daylight";
            return "";
          };
          const isClearingLight = patch.light !== undefined && (patch.light === null || patch.light === "" || patch.light === "none");
          const presetLightId = patch.light !== undefined && !isClearingLight ? stockLightPreset(patch.light) : "";
          if (isClearingLight || presetLightId) {
            const restPatch = { ...patch };
            delete restPatch.light;
            const api = effects();
            const runLight = async () => {
              await api.ready;
              const token = working.tokens().find((item) => item.id === tokenId);
              if (!token) throw new Error("No such token on this map.");
              // Non-DM seats may only change lights on tokens they control.
              if (seat.role !== "dm" && !working.canControl(tokenId, seat)) throw new Error("Only the GM can change tokens.");
              const entry = combat.entries().find((item) => item.tokenId === token.id || (token.recordId && item.recordId === token.recordId));
              // Check player effect permission BEFORE removing existing light state or mutating facing.
              if (seat.role !== "dm") {
                const owner = entry ? combat.owner(entry) : token.owner || (token.recordId ? records.get(token.recordId)?.owner ?? "" : "");
                api.mayTouch({ owner }, seat, "light");
              }
              const isPureLightEffect = (eff) => api.kindOf(eff?.label) === "light";
              // Clear any existing token.light and any existing LIGHT: effects so there's one unified light on the character.
              const removeOldLights = () => {
                if (token.light) working.update(tokenId, { light: null }, seat);
                const canStrip = (eff) => /\bLIGHT\s*:/i.test(String(eff.label ?? "")) && (seat.role === "dm" || (!eff.gmOnly && isPureLightEffect(eff)));
                const oldTokEffects = (working.tokenEffects(tokenId) ?? []).filter(canStrip);
                if (oldTokEffects.length) {
                  working.setTokenEffects(tokenId, working.tokenEffects(tokenId).filter((eff) => !canStrip(eff)));
                }
                if (entry) {
                  for (const eff of [...(entry.effects ?? [])]) {
                    if (!canStrip(eff)) continue;
                    if (seat.role === "dm") combat.removeEffect(entry.id, eff.id, { role: "dm", name: "GM" });
                    else api.remove({ to: { entryId: entry.id }, effectId: eff.id }, seat);
                  }
                }
              };
              if (Object.keys(restPatch).length) working.update(tokenId, restPatch, seat);
              if (isClearingLight) {
                removeOldLights();
              } else {
                removeOldLights();
                // Directional beam lights (bullseye lantern, flashlight, headlamp) ensure token.facing is visible so rotating sweeps the cone.
                if (["bullseye", "flashlight", "headlamp"].includes(presetLightId) && token.facing == null) {
                  working.update(tokenId, { facing: 0 }, seat);
                }
                const onTableMap = map.scene() && map.tokens().some((item) => item.id === tokenId);
                if (entry) api.apply({ to: { entryId: entry.id }, preset: presetLightId }, seat);
                else if (onTableMap) api.apply({ to: { tokenId }, preset: presetLightId }, seat);
                else {
                  // Unshared GM prep map token not on Combat Tracker: apply preset effect directly onto the prep token + consume from pack.
                  const presetObj = api.list(seat).find((item) => item.id === presetLightId);
                  if (presetObj) {
                    const lit = bookkeeping().light({ kind: "token", token }, presetLightId, seat);
                    if (lit?.note) addChat({ id: "table", from: "Light", text: lit.note, at: Date.now(), kind: "story" });
                    working.setTokenEffects(tokenId, [...working.tokenEffects(tokenId), { label: presetObj.label, duration: (presetObj.burn || 60) * 10, total: (presetObj.burn || 60) * 10, icon: presetObj.icon || "light" }]);
                    addChat({ id: "table", from: "Light", text: `${token.name} lights a ${presetObj.label.split(";")[0].trim()}${lit?.spent ? ` (from the pack: ${lit.spent}, ${lit.left} left)` : ""}.`, at: Date.now(), kind: "story", ...(token.hidden ? { secret: true } : {}) });
                  } else {
                    working.update(tokenId, { light: patch.light }, seat);
                  }
                }
              }
              sendCombat();
              sendMaps();
              syncTorches(false);
            };
            void runLight().catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not change light." }));
          } else {
            if (seat.role !== "dm" && patch.light !== undefined) {
              throw new Error("Players may only choose stock light presets.");
            }
            working.update(tokenId, patch, seat);
            syncTorches(false);
          }
        } else if (msg.type === "door-kind") {
          // What a door is made of (the map editor's Door kind): its sound and its words in chat.
          working.setDoorKind(String(msg.id ?? ""), String(msg.kind ?? ""), seat);
        } else if (msg.type === "door-sounds") {
          // The GM's own open and close sounds for a door (the door's right-click menu).
          working.setDoorSounds(String(msg.id ?? ""), { open: msg.open === undefined ? undefined : String(msg.open ?? ""), close: msg.close === undefined ? undefined : String(msg.close ?? "") }, seat);
        } else if (msg.type === "door-found") {
          // A secret door found: the players see it and use it (off: hidden again).
          working.setFound(String(msg.id ?? ""), msg.on !== false, seat);
        } else if (msg.type === "door-default") {
          // Module Playtest Mode: set a door's starting/default state (wall.ds) separate from live play clicks.
          working.setDoorDefault(String(msg.id ?? ""), num(msg.state, 0), seat);
        } else if (msg.type === "trap") {
          // The GM's Traps sprung strip (and the trap's eye on the map): roll, apply, let go; shown to the players or hidden.
          if (client.role !== "dm") throw new Error("Only the GM decides what a trap does.");
          if (msg.action === "reveal") working.updateRegion(String(msg.region ?? ""), { revealed: msg.on !== false }, seat);
          else if (["save", "damage", "roll", "apply", "release"].includes(msg.action)) resolveTrap(working, String(msg.tokenId ?? ""), msg.action).catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "The trap could not do that." }));
          else throw new Error("What should the trap do?");
        } else if (msg.type === "map-region") {
          // Tabletop Map Editor's Regions tab (traps, pits, difficult terrain, teleports).
          if (msg.action === "add") working.addRegion(msg.region ?? {}, seat);
          else if (msg.action === "update") working.updateRegion(String(msg.id ?? ""), msg.patch ?? {}, seat);
          else if (msg.action === "remove") working.removeRegion(String(msg.id ?? ""), seat);
          else if (msg.action === "trigger") working.triggerTeleport(String(msg.id ?? ""), seat, { tokenIds: Array.isArray(msg.tokenIds) ? msg.tokenIds : null, fallbackTokenIds: Array.isArray(msg.fallbackTokenIds) ? msg.fallbackTokenIds : null });
          else throw new Error("Unknown region action.");
        } else if (msg.type === "door") {
          // Who opens it, for the chat line (doorMoved): the character a player speaks as, the GM's voice.
          const as = client.role === "dm" ? text(msg.as, "").slice(0, 24) : speaksAs(client, msg.as);
          working.setDoor(String(msg.id ?? ""), msg.state === undefined ? undefined : num(msg.state, -1), seat, as);
        } else if (msg.type === "sight") {
          if (client.role !== "dm") throw new Error("Only the GM can change line of sight.");
          working.setSight(Boolean(msg.on));
        } else if (msg.type === "scene-settings") {
          working.updateSettings(msg.patch ?? {}, seat);
        } else if (msg.type === "draw") {
          working.draw({ points: msg.points, color: msg.color, width: msg.width, shape: msg.shape, fill: msg.fill, fillAlpha: msg.fillAlpha, alpha: msg.alpha, group: msg.group, fade: Boolean(msg.fade) }, seat);
        } else if (msg.type === "draw-update") {
          working.reshape(String(msg.id ?? ""), Array.isArray(msg.points) ? msg.points : [], seat);
        } else if (msg.type === "draw-erase") {
          working.erase(String(msg.id ?? ""), seat);
        } else if (msg.type === "death-marker") {
          if (msg.action === "clear") working.clearDeathMarkers(seat);
          else working.removeDeathMarker(String(msg.id ?? ""), seat);
        } else if (msg.type === "draw-clear") {
          working.clearDrawings(seat);
        } else if (msg.type === "light-place") {
          working.placeLight(msg.light ?? {}, seat);
        } else if (msg.type === "light-update") {
          working.updateLight(String(msg.id ?? ""), msg.patch ?? {}, seat);
        } else if (msg.type === "light-remove") {
          working.removeLight(String(msg.id ?? ""), seat);
        } else if (msg.type === "wall") {
          // The GM's map editor: walls drawn, changed, split, removed, cleared; every door closed.
          const ids = Array.isArray(msg.ids) ? msg.ids.map(String) : msg.id ? [String(msg.id)] : [];
          if (msg.action === "add") working.addWalls(msg.wall ?? {}, seat);
          else if (msg.action === "update") working.updateWalls(ids, msg.patch ?? {}, seat);
          else if (msg.action === "remove") working.removeWalls(ids, seat);
          else if (msg.action === "move") working.moveWalls(ids, num(msg.dx, NaN), num(msg.dy, NaN), seat);
          else if (msg.action === "shift-overlay") working.shiftOverlay(num(msg.dx, NaN), num(msg.dy, NaN), { walls: msg.walls !== false, lights: Boolean(msg.lights), regions: Boolean(msg.regions), labels: Boolean(msg.labels) }, seat);
          else if (msg.action === "move-items") working.moveItems({ walls: msg.walls, lights: msg.lights, regions: msg.regions, labels: msg.labels, fx: msg.fx }, num(msg.dx, NaN), num(msg.dy, NaN), seat);
          else if (msg.action === "move-point") working.movePoint(msg.from, msg.to, ids, seat);
          else if (msg.action === "split") working.splitWall(ids[0], num(msg.x, NaN), num(msg.y, NaN), seat);
          else if (msg.action === "clear") working.clearWalls(seat);
          else if (msg.action === "close-doors") working.closeDoors(seat);
          else throw new Error("What should the walls do?");
        } else if (msg.type === "map-undo") {
          working.undo(seat);
        } else if (msg.type === "label") {
          if (msg.action === "add") working.addLabel(msg.label ?? {}, seat);
          else if (msg.action === "update") working.updateLabel(String(msg.id ?? ""), msg.patch ?? {}, seat);
          else if (msg.action === "remove") working.removeLabel(String(msg.id ?? ""), seat);
          else if (msg.action === "renumber") working.renumber(String(msg.group ?? ""), seat, num(msg.start, 1));
          else throw new Error("What should the text do?");
        } else if (msg.type === "fx") {
          if (msg.action === "add") working.addFx(msg.fx ?? {}, seat);
          else if (msg.action === "update") working.updateFx(String(msg.id ?? ""), msg.patch ?? {}, seat);
          else if (msg.action === "remove") working.removeFx(String(msg.id ?? ""), seat);
          else if (msg.action === "prop-add") working.addVfxProp(msg.prop ?? {}, seat);
          else if (msg.action === "prop-update") working.updateVfxProp(String(msg.id ?? ""), msg.patch ?? {}, seat);
          else if (msg.action === "prop-remove") working.removeVfxProp(String(msg.id ?? ""), seat);
          else throw new Error("What should the effect do?");
        } else if (msg.type === "tile") {
          if (msg.action === "add") working.addTile(msg.tile ?? {}, seat);
          else if (msg.action === "update") working.updateTile(String(msg.id ?? ""), msg.patch ?? {}, seat);
          else if (msg.action === "order") working.orderTile(String(msg.id ?? ""), typeof msg.where === "number" ? Math.round(msg.where) : String(msg.where ?? ""), seat);
          else if (msg.action === "remove") working.removeTile(String(msg.id ?? ""), seat);
          else throw new Error("What should the image layer do?");
        } else if (msg.type === "map-group") {
          if (msg.action === "remove") working.removeGroup(String(msg.name ?? ""), seat);
          else working.updateGroup(String(msg.name ?? ""), msg.patch ?? {}, seat);
        } else if (msg.type === "mask") {
          working.setMask({ action: String(msg.action ?? ""), points: msg.points, id: msg.id, width: msg.width }, seat);
        } else if (msg.type === "lock") {
          if (client.role !== "dm") throw new Error("Only the GM can lock token movement.");
          working.setLocked(Boolean(msg.on));
        } else if (msg.type === "explored-reset") {
          // The GM's Reset explored: one player's memory of this scene, or everyone's.
          working.resetExplored(typeof msg.player === "string" ? msg.player.slice(0, 24) : "", seat);
        }
      } catch (error) {
        send(ws, { type: "error", reason: error instanceof Error ? error.message : "Not allowed." });
        sendMaps();
      }
      return true;
    }

    // The GM shares the map (FG's Share on an image): it opens on every player's screen, closed or not.
    if (msg.type === "map-share") {
      if (client.role !== "dm" || !scene) return true;
      // Shared: no longer held back, and open on every player's screen (to: only these players, FG's share with chosen players).
      holdBack(scene.id, false);
      const to = Array.isArray(msg.to) ? msg.to.map((name) => text(name, "").slice(0, 40)).filter(Boolean).slice(0, 40) : [];
      if (to.length) sharedTo.set(scene.id, to);
      else sharedTo.delete(scene.id);
      onChange("table");
      broadcastScene();
      sendMaps();
      for (const [peer, other] of clients) if (!hiddenFor(other)) send(peer, { type: "map-share", name: scene.name, ...(to.length ? { to } : {}) });
      return true;
    }

    if (msg.type === "ping") {
      const x = num(msg.x, NaN);
      const y = num(msg.y, NaN);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return true;
      // As the ruler: not to the players while the GM is on a private image or the map is held back.
      const privateToGm = client.role === "dm" && gmMap() === prep;
      const out = { type: "ping", x, y, from: client.name, color: playerColorOf(client), sceneId: scene?.id ?? null, ...(msg.alert ? { alert: true } : {}) };
      for (const [peer, other] of clients) if (other.role === "dm" || !(privateToGm || hiddenFor(other))) send(peer, out);
      return true;
    }

    // A ruler being measured (right-drag, with waypoints): shown to every
    // seat that sees this map as it moves, gone when it is let go. Not kept.
    if (msg.type === "ruler") {
      if (!scene) return true;
      relayRuler(client, msg.points);
      return true;
    }

    if (msg.type === "scene") {
      if (client.role !== "dm") return true;
      const next = sanitizeScene(msg.scene);
      if (!next) return true;
      // An image opened in the GM's image window: theirs alone, same master.
      if (msg.prep) {
        // A new image is seen as the GM sees it: a play test or vision preview of the table's map ends.
        setTesting(false);
        setPreviewing(false);
        setPreviewAs("");
        if (Array.isArray(msg.scene?.tiles) && msg.scene.tiles.length) prep.seed(next.id, { tiles: storeTiles(msg.scene.tiles.slice(0, 300)) });
        prep.setScene(next);
        sendMaps();
        return true;
      }
      // Put in play: the image window's image is the table's now.
      if (prep.scene()?.id === next.id) {
        setTesting(false);
        prep.clearScene();
      }
      const opened = scene?.id !== next.id;
      // A map saved with its vision preview on (FG's): the GM sees it as the players do, the first time it opens.
      if (opened && next.previewVision && !previewedMaps.has(next.id)) {
        previewedMaps.add(next.id);
        setPreviewing(true);
        setPreviewAs("");
      }
      // Atomically promote staged scene artwork together with the scene metadata/walls/tokens commit.
      if (typeof msg.imageHash === "string") {
        if (msg.imageHash.length === 0) {
          setImageValue(null);
          bumpImageVersion();
        } else {
          const curImg = getImage();
          const curPre = getPreloaded();
          const promoted =
            stagedImages.get(msg.imageHash) ||
            (curPre && curPre.hash === msg.imageHash ? curPre : null) ||
            (curImg && curImg.hash === msg.imageHash ? curImg : null);
          if (promoted) {
            stagedImages.delete(msg.imageHash);
            setImageValue(promoted);
            if (curPre && curPre.hash === promoted.hash) setPreloadedValue(null);
            bumpImageVersion();
          }
        }
      }
      setSceneValue(next);
      if (opened) audio.openScene(next.id);
      // A bundle's tiles (Foundry's), placed the first time the scene opens.
      if (Array.isArray(msg.scene?.tiles) && msg.scene.tiles.length) map.seed(next.id, { tiles: storeTiles(msg.scene.tiles.slice(0, 300)) });
      map.setScene(next);
      broadcastScene();
      sendMaps();
      return true;
    }

    return false;
  }

  return { handleMapMessage };
}

module.exports = { createMapHandlers };
