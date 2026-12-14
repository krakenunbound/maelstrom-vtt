// Host map layer CRUD: ambient sounds, regions, settings, drawings, death markers,
// lights, FX layers, VFX props, image tiles, labels/groups, and manual mask.
const { text } = require("./values.cjs");
const { cleanLight } = require("./tokens.cjs");
const { cleanLabel, cleanGroup, MAX_DRAWINGS, MAX_PLAYER_DRAWINGS } = require("./annotations.cjs");
const { cleanMask, cleanSettings, cleanDeathMarker, MAX_DEATH_MARKERS, TWO_POINT, POINTER_MS, cleanDrawing, cleanFx, cleanVfxProp, MAX_TILES, cleanTile } = require("./layers.cjs");
const { cleanRegion, MAX_REGIONS, cleanMapSound, MAX_MAP_SOUNDS } = require("./regions.cjs");

function createMapLayerOps(ctx) {
  const {
    state,
    colorOf,
    hasTile,
    getScene,
    getGeometry,
    presetLightBound,
    pixelsPerUnit,
    playerDrawingNow,
    liveScene,
    remember,
    changed,
    wallsHere,
    doorsHere,
    tokensHere,
    soundsHere,
    regionsHere,
    settingsHere,
    drawingsHere,
    deathMarkersHere,
    lightsHere,
    fxHere,
    vfxPropsHere,
    tilesHere,
    findTile,
    labelsHere,
    groupsHere,
    groupOf,
    groupLocked,
    maskHere,
  } = ctx;

  // What a player hears of the placed sounds: by their nearest token in reach,
  // fading to nothing at the edge; through walls that stop sound, quieter and muffled.
  function soundsHeard(listeners) {
    const geometry = getGeometry();
    const per = pixelsPerUnit();
    const out = [];
    for (const placed of soundsHere()) {
      if (!placed.on) continue;
      let best = null;
      for (const token of listeners) {
        const reach = placed.radius * per;
        const distance = Math.hypot(token.x - placed.x, token.y - placed.y);
        if (distance > reach) continue;
        const walls = geometry.soundWalls(wallsHere(), doorsHere(), token, placed);
        const gain = placed.volume * (1 - distance / reach) * (walls ? 0.45 / walls : 1);
        if (!best || gain > best.gain) best = { gain, muffled: walls > 0 };
      }
      if (best && best.gain > 0.01) out.push({ id: placed.id, sound: placed.sound, gain: Math.round(best.gain * 100) / 100, ...(best.muffled ? { muffled: true } : {}) });
    }
    return out;
  }

  return {
    soundsHeard,
    // Sounds placed on the map (Foundry's ambient sounds): the GM's list, place, change, remove.
    mapSounds: () => soundsHere(),
    addMapSound(input, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM places sounds.");
      if (!getScene()) throw new Error("No scene is open.");
      const placed = cleanMapSound({ ...input, id: undefined });
      if (!placed) throw new Error("Give a sound and where (x, y).");
      if (soundsHere().length >= MAX_MAP_SOUNDS) throw new Error("This scene has too many sounds.");
      soundsHere().push(placed);
      changed({ keepVision: true, editor: true });
      return placed;
    },
    updateMapSound(id, patch, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM changes sounds.");
      const list = soundsHere();
      const index = list.findIndex((item) => item.id === id);
      if (index < 0) throw new Error(`No sound ${id} on this map.`);
      const next = cleanMapSound({ ...list[index], ...patch, id });
      if (!next) throw new Error("That is not a sound.");
      list[index] = next;
      changed({ keepVision: true, editor: true });
      return next;
    },
    removeMapSound(id, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM removes sounds.");
      const list = soundsHere();
      const index = list.findIndex((item) => item.id === id);
      if (index < 0) throw new Error(`No sound ${id} on this map.`);
      list.splice(index, 1);
      changed({ keepVision: true, editor: true });
    },
    soundsFor: (player) => soundsHeard(tokensHere().filter((token) => !token.hidden && token.owner === player)),
    // Regions (Map Studio's Traps & regions, Foundry's): the GM's list, add, change, remove.
    regions: () => regionsHere(),
    addRegion(input, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM makes regions.");
      if (!getScene()) throw new Error("No scene is open.");
      const region = cleanRegion({ ...input, id: undefined });
      if (!region) throw new Error("A region needs a kind (trap, pit, difficult, teleport) and three corners or more.");
      if (regionsHere().length >= MAX_REGIONS) throw new Error("This scene has too many regions.");
      regionsHere().push(region);
      changed({ keepVision: true, editor: true });
      return region;
    },
    updateRegion(id, patch, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM changes regions.");
      const list = regionsHere();
      const index = list.findIndex((item) => item.id === id);
      if (index < 0) throw new Error(`No region ${id}.`);
      const next = cleanRegion({ ...list[index], ...patch, id });
      if (!next) throw new Error("That is not a region.");
      list[index] = next;
      changed({ keepVision: true, editor: true });
      return next;
    },
    removeRegion(id, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM removes regions.");
      const list = regionsHere();
      const index = list.findIndex((item) => item.id === id);
      if (index < 0) throw new Error(`No region ${id}.`);
      list.splice(index, 1);
      // Whoever it held goes free.
      for (const token of tokensHere()) if (token.held?.region === id) delete token.held;
      changed({ keepVision: true, editor: true });
    },
    settings: settingsHere,
    lights: lightsHere,
    // Scene settings: darkness, grid, weather (the GM's map settings).
    updateSettings(patch, seat) {
      const scene = getScene();
      if (seat.role !== "dm") throw new Error("Only the GM can change the scene.");
      if (!scene) throw new Error("No scene is open.");
      const current = settingsHere();
      state.settings[scene.id] = cleanSettings({
        darkness: patch.darkness !== undefined ? patch.darkness : current.darkness,
        clockLight: patch.clockLight !== undefined ? Boolean(patch.clockLight) : current.clockLight,
        playerDrawing: patch.playerDrawing !== undefined ? patch.playerDrawing : current.playerDrawing,
        grid: { ...current.grid, ...(patch.grid ?? {}) },
        weather: { ...current.weather, ...(patch.weather ?? {}) },
        diagonal: patch.diagonal !== undefined ? patch.diagonal : current.diagonal,
      });
      liveScene();
      // The grid changes wall thresholds (sight polygons); darkness and weather do not.
      changed({ keepVision: !patch.grid });
      return state.settings[scene.id];
    },
    // Drawing on the map, for everyone: anyone draws; a player rubs out
    // their own lines, the GM anyone's, or clears them all.
    drawings: () => drawingsHere(),
    draw(input, seat) {
      const scene = getScene();
      if (!scene) throw new Error("No scene is open.");
      // Players draw free lines and shapes (line, arrow, square, circle, cone; a
      // faint fill in their colour); the GM's paint also has polygons, fills and groups.
      if (seat.role !== "dm" && !playerDrawingNow()) throw new Error("The GM has turned drawing off on this map.");
      const playerShape = ["line", "arrow", "rect", "circle", "cone"].includes(input?.shape) ? input.shape : undefined;
      const playerColor_ = input?.color ?? seat.color ?? colorOf(seat.name);
      const own = seat.role === "dm" ? input : { points: input?.points, color: input?.color, width: input?.width, shape: playerShape, ...(playerShape && playerShape !== "line" && playerShape !== "arrow" ? { fill: playerColor_, fillAlpha: 0.15 } : {}) };
      const line = cleanDrawing({ ...own, id: undefined, by: seat.role === "dm" ? "" : seat.name, color: input?.color ?? seat.color ?? colorOf(seat.name) });
      if (line?.group && groupsHere().find((group) => group.name === line.group)?.locked) throw new Error(`The group ${line.group} is locked.`);
      if (line?.group) groupOf(line.group);
      if (!line) throw new Error("A line needs two points or more.");
      const list = drawingsHere();
      // A player draws up to their own share and then their oldest line goes;
      // a player's lines never push out the GM's paint (or another player's).
      if (seat.role !== "dm") {
        const theirs = list.filter((item) => item.by === seat.name);
        if (theirs.length >= MAX_PLAYER_DRAWINGS) list.splice(list.indexOf(theirs[0]), 1);
        else if (list.length >= MAX_DRAWINGS) throw new Error("This map has as many drawings as it can hold: rub some out first.");
      }
      list.push(line);
      if (list.length > MAX_DRAWINGS) list.splice(0, list.length - MAX_DRAWINGS);
      changed({ keepVision: true, editor: true });
      // FG's pointer: a shape everyone sees for a moment, then gone (a drawing that fades).
      if (input?.fade) {
        const sceneId = scene.id;
        setTimeout(() => {
          const drawings = state.drawings?.[sceneId];
          const at = Array.isArray(drawings) ? drawings.findIndex((item) => item.id === line.id) : -1;
          if (at >= 0) {
            drawings.splice(at, 1);
            changed({ keepVision: true, editor: true });
          }
        }, POINTER_MS).unref?.();
      }
      return line;
    },
    // A shape's two points moved (its handles dragged): its drawer's, or the GM's any.
    reshape(id, points, seat) {
      const list = drawingsHere();
      const line = list.find((item) => item.id === id);
      if (!line) throw new Error("That drawing is gone.");
      if (seat.role !== "dm" && line.by !== seat.name) throw new Error("You can only change your own drawings.");
      if (!TWO_POINT.has(line.shape)) throw new Error("Only a line, arrow, square, circle or cone can be resized.");
      const next = cleanDrawing({ ...line, points });
      if (!next) throw new Error("A shape needs two points.");
      line.points = next.points;
      changed({ keepVision: true, editor: true });
      return line;
    },
    erase(id, seat) {
      const list = drawingsHere();
      const at = list.findIndex((line) => line.id === id);
      if (at < 0) throw new Error("That line is gone.");
      if (seat.role !== "dm" && list[at].by !== seat.name) throw new Error("You can only rub out your own lines.");
      list.splice(at, 1);
      changed({ keepVision: true, editor: true });
    },
    // Death markers: one left where a creature died (the table's hook), the GM's to place, remove or clear.
    deathMarkers: () => deathMarkersHere(),
    addDeathMarker(input, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM places death markers.");
      if (!getScene()) throw new Error("No scene is open.");
      const marker = cleanDeathMarker({ ...input, id: undefined });
      if (!marker) throw new Error("Where? Give x and y.");
      const list = deathMarkersHere();
      list.push(marker);
      if (list.length > MAX_DEATH_MARKERS) list.splice(0, list.length - MAX_DEATH_MARKERS);
      changed({ keepVision: true });
      return marker;
    },
    removeDeathMarker(id, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM removes death markers.");
      const list = deathMarkersHere();
      const at = list.findIndex((item) => item.id === id);
      if (at < 0) throw new Error("That marker is gone.");
      list.splice(at, 1);
      changed({ keepVision: true });
    },
    clearDeathMarkers(seat) {
      const scene = getScene();
      if (seat.role !== "dm") throw new Error("Only the GM clears death markers.");
      if (!scene) return;
      state.deathMarkers[scene.id] = [];
      changed({ keepVision: true, editor: true });
    },
    clearDrawings(seat, who = null) {
      const scene = getScene();
      if (seat.role !== "dm") throw new Error("Only the GM can clear the drawings.");
      if (!scene) return;
      state.drawings[scene.id] = who === null ? [] : drawingsHere().filter((line) => line.by !== who);
      changed({ keepVision: true, editor: true });
    },
    placeLight(input, seat) {
      const scene = getScene();
      if (seat.role !== "dm") throw new Error("Only the GM can place lights.");
      if (!scene) throw new Error("No scene is open.");
      const preset = typeof input.preset === "string" ? presetLightBound(input.preset) : null;
      const light = cleanLight({ color: "#FFB347", bright: 20, dim: 40, ...(preset ?? {}), ...input, id: undefined });
      if (!light) throw new Error("Where?");
      if (lightsHere().length >= 500) throw new Error("This scene has too many lights.");
      lightsHere().push(light);
      delete state.lightsCleared[scene.id];
      changed({ keepVision: true, editor: true });
      return light;
    },
    updateLight(id, patch, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can change lights.");
      const list = lightsHere();
      const index = list.findIndex((light) => light.id === id);
      if (index < 0) throw new Error(`No light ${id}.`);
      list[index] = cleanLight({ ...list[index], ...patch, id });
      // A light's polygon is cached by its place, reach and cone: a slider keeps the rest.
      changed({ keepVision: true, editor: true });
      return list[index];
    },
    removeLight(id, seat) {
      const scene = getScene();
      if (seat.role !== "dm") throw new Error("Only the GM can remove lights.");
      const list = lightsHere();
      const index = list.findIndex((light) => light.id === id);
      if (index < 0) throw new Error(`No light ${id}.`);
      list.splice(index, 1);
      if (list.length === 0) state.lightsCleared[scene.id] = true;
      changed({ keepVision: true, editor: true });
    },
    // FX layers (FG's FX tab): several at once, each with its own mask.
    fx: () => fxHere(),
    addFx(input, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can add effects.");
      if (!getScene()) throw new Error("No scene is open.");
      if (fxHere().length >= 20) throw new Error("This scene has enough effects.");
      const layer = cleanFx({ ...input, id: undefined });
      if (layer.group) groupOf(layer.group);
      fxHere().push(layer);
      changed({ keepVision: true, editor: true });
      return layer;
    },
    updateFx(id, patch, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can change effects.");
      const list = fxHere();
      const index = list.findIndex((layer) => layer.id === id);
      if (index < 0) throw new Error(`No effect ${id}.`);
      list[index] = cleanFx({ ...list[index], ...patch, mask: { ...list[index].mask, ...(patch.mask ?? {}) }, id });
      if (list[index].group) groupOf(list[index].group);
      changed({ keepVision: true, editor: true });
      return list[index];
    },
    removeFx(id, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can remove effects.");
      const list = fxHere();
      const index = list.findIndex((layer) => layer.id === id);
      if (index < 0) throw new Error(`No effect ${id}.`);
      list.splice(index, 1);
      changed({ keepVision: true, editor: true });
    },
    vfxProps: () => vfxPropsHere(),
    addVfxProp(input, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can place animated map hazards.");
      if (!getScene()) throw new Error("No scene is open.");
      if (vfxPropsHere().length >= 80) throw new Error("Maximum of 80 animated hazards on this scene.");
      const prop = cleanVfxProp({ ...input, id: undefined });
      vfxPropsHere().push(prop);
      changed({ keepVision: true, editor: true });
      return prop;
    },
    updateVfxProp(id, patch, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can change animated map hazards.");
      const list = vfxPropsHere();
      const index = list.findIndex((item) => item.id === id);
      if (index < 0) throw new Error(`No hazard ${id}.`);
      list[index] = cleanVfxProp({ ...list[index], ...patch, id });
      changed({ keepVision: true, editor: true });
      return list[index];
    },
    removeVfxProp(id, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can remove animated map hazards.");
      const list = vfxPropsHere();
      const index = list.findIndex((item) => item.id === id);
      if (index < 0) throw new Error(`No hazard ${id}.`);
      list.splice(index, 1);
      changed({ keepVision: true, editor: true });
    },
    // Image layers (FG's image layers, Foundry's tiles): add, change, order, remove.
    tiles: () => tilesHere(),
    addTile(input, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can add image layers.");
      if (!getScene()) throw new Error("No scene is open.");
      if (tilesHere().length >= MAX_TILES) throw new Error("This scene has enough image layers.");
      const tile = cleanTile({ ...input, id: undefined });
      if (!tile) throw new Error("An image layer needs a picture (src) and a width and height.");
      if (!hasTile(tile.src)) throw new Error(`No picture ${tile.src} in the tile library.`);
      if (groupLocked(tile.group)) throw new Error(`The group ${tile.group} is locked.`);
      if (tile.group) groupOf(tile.group);
      remember("add image layer");
      tilesHere().push(tile);
      changed({ keepVision: true, editor: true });
      return tile;
    },
    updateTile(id, patch, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can change image layers.");
      const list = tilesHere();
      const tile = findTile(id);
      // A locked layer (or group) keeps its place and size; unlocking is always allowed.
      const moves = ["x", "y", "width", "height", "rotation", "flipX", "flipY", "src"].some((key) => patch[key] !== undefined);
      if (moves && (tile.locked || groupLocked(tile.group)) && patch.locked !== false) throw new Error(`The image layer ${tile.name || id} is locked.`);
      if (patch.src !== undefined && !hasTile(String(patch.src))) throw new Error(`No picture ${patch.src} in the tile library.`);
      remember("change image layer");
      const next = cleanTile({ ...tile, ...patch, id }) ?? tile;
      list[list.indexOf(tile)] = next;
      if (next.group) groupOf(next.group);
      changed({ keepVision: true, editor: true });
      return next;
    },
    // FG's layer order: up, down, to the top, to the bottom (or to an index).
    orderTile(id, where, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can order image layers.");
      const list = tilesHere();
      const tile = findTile(id);
      const from = list.indexOf(tile);
      const to =
        where === "top" ? list.length - 1 : where === "bottom" ? 0 : where === "up" ? Math.min(list.length - 1, from + 1) : where === "down" ? Math.max(0, from - 1) : Number.isInteger(where) ? Math.min(list.length - 1, Math.max(0, where)) : NaN;
      if (!Number.isFinite(to)) throw new Error("Order it up, down, top, bottom or to an index.");
      remember("order image layers");
      list.splice(from, 1);
      list.splice(to, 0, tile);
      changed({ keepVision: true, editor: true });
      return list.map((item) => item.id);
    },
    removeTile(id, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can remove image layers.");
      const list = tilesHere();
      const tile = findTile(id);
      if (tile.locked || groupLocked(tile.group)) throw new Error(`The image layer ${tile.name || id} is locked.`);
      remember("remove image layer");
      list.splice(list.indexOf(tile), 1);
      changed({ keepVision: true, editor: true });
    },
    // Text on the map (FG's Text tab): labels, numbers and pins, in groups.
    labels: () => labelsHere(),
    groups: () => groupsHere(),
    addLabel(input, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can put text on the map.");
      if (!getScene()) throw new Error("No scene is open.");
      if (labelsHere().length >= 2000) throw new Error("This scene has too much text.");
      // Validate lock and label shape BEFORE creating a group or consuming a number
      // so a refused placement leaves nextNumber untouched (issued numbers are still never reused).
      const targetGroupName = input.numbering ? (text(input.group, "").slice(0, 40) || "Numbers") : text(input.group, "").slice(0, 40);
      const existingGroup = targetGroupName ? groupsHere().find((group) => group.name === targetGroupName) ?? null : null;
      if (existingGroup?.locked) throw new Error(`The group ${existingGroup.name} is locked.`);
      let words = input.text;
      let number = null;
      if (input.numbering) {
        const preview = existingGroup ?? cleanGroup({ name: targetGroupName });
        input = { ...input, group: preview.name };
        number = preview.nextNumber;
        words = `${preview.prefix}${number}`;
      }
      const label = cleanLabel({ ...input, text: words, number, id: undefined });
      if (!label) throw new Error("Text needs words and a place.");
      if (label.group && groupsHere().find((group) => group.name === label.group)?.locked) throw new Error(`The group ${label.group} is locked.`);
      remember("add text");
      if (label.group) {
        const group = groupOf(label.group);
        if (input.numbering) group.nextNumber = number + 1;
      }
      labelsHere().push(label);
      changed({ keepVision: true, editor: true });
      return label;
    },
    updateLabel(id, patch, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can change text on the map.");
      const list = labelsHere();
      const index = list.findIndex((label) => label.id === id);
      if (index < 0) throw new Error(`No text ${id}.`);
      if (list[index].group && groupsHere().find((group) => group.name === list[index].group)?.locked) throw new Error(`The group ${list[index].group} is locked.`);
      remember("change text");
      list[index] = cleanLabel({ ...list[index], ...patch, id }) ?? list[index];
      if (list[index].group) groupOf(list[index].group);
      changed({ keepVision: true, editor: true });
      return list[index];
    },
    removeLabel(id, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can remove text from the map.");
      const list = labelsHere();
      const index = list.findIndex((label) => label.id === id);
      if (index < 0) throw new Error(`No text ${id}.`);
      remember("remove text");
      list.splice(index, 1);
      changed({ keepVision: true, editor: true });
    },
    // Renumbers a group from 1 (or start), in the order the numbers were placed.
    renumber(groupName, seat, start = 1) {
      if (seat.role !== "dm") throw new Error("Only the GM can renumber.");
      const group = groupOf(groupName || "Numbers");
      remember("renumber");
      let n = Math.max(1, Math.round(start));
      for (const label of labelsHere().filter((item) => item.group === group.name && item.number !== null).sort((a, b) => a.number - b.number)) {
        label.number = n;
        label.text = `${group.prefix}${n}`;
        n += 1;
      }
      group.nextNumber = n;
      changed({ keepVision: true, editor: true });
      return group;
    },
    // A layer group (FG's folder): shown, players, locked, prefix; renamed or removed (its things leave it).
    updateGroup(name, patch, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can change groups.");
      const list = groupsHere();
      const existing = list.find((item) => item.name === name) ?? null;
      const base = existing ?? cleanGroup({ name });
      const next = cleanGroup({ ...base, ...patch, name: patch.name ?? base?.name });
      if (!next) throw new Error("A group needs a name.");
      remember("change group");
      const group = existing ?? groupOf(name);
      if (next.name !== group.name) for (const label of labelsHere()) if (label.group === group.name) label.group = next.name;
      if (next.name !== group.name) for (const tile of tilesHere()) if (tile.group === group.name) tile.group = next.name;
      if (next.name !== group.name) for (const line of drawingsHere()) if (line.group === group.name) line.group = next.name;
      if (next.name !== group.name) for (const layer of fxHere()) if (layer.group === group.name) layer.group = next.name;
      list[list.indexOf(group)] = next;
      changed({ keepVision: true, editor: true });
      return next;
    },
    removeGroup(name, seat) {
      const scene = getScene();
      if (seat.role !== "dm") throw new Error("Only the GM can remove groups.");
      if (!scene) return;
      remember("remove group");
      state.groups[scene.id] = groupsHere().filter((group) => group.name !== name);
      for (const label of labelsHere()) if (label.group === name) label.group = "";
      for (const tile of tilesHere()) if (tile.group === name) tile.group = "";
      for (const line of drawingsHere()) if (line.group === name) delete line.group;
      for (const layer of fxHere()) if (layer.group === name) layer.group = "";
      changed({ keepVision: true, editor: true });
    },
    // The mask (FG's Mask tab): on (Add Global Mask), off (Remove Global Mask),
    // a shape that reveals or hides again, clear, a shape removed.
    mask: () => maskHere(),
    setMask(input, seat) {
      if (seat.role !== "dm") throw new Error("Only the GM can mask the map.");
      if (!getScene()) throw new Error("No scene is open.");
      const mask = maskHere();
      remember("mask");
      if (input.action === "on") mask.on = true;
      else if (input.action === "off") mask.on = false;
      else if (input.action === "clear") mask.shapes = [];
      else if (input.action === "remove") mask.shapes = mask.shapes.filter((shape) => shape.id !== input.id);
      else if (input.action === "reveal" || input.action === "hide") {
        const shape = cleanMask({ shapes: [{ mode: input.action, points: input.points, width: input.width }] }).shapes[0];
        if (!shape) throw new Error(input.width ? "A brush stroke needs a point or more." : "A mask shape needs three points or more.");
        mask.shapes.push(shape);
        if (mask.shapes.length > 1000) mask.shapes.shift();
        mask.on = true;
      } else throw new Error("What should the mask do?");
      changed({ keepVision: true, editor: true });
      return mask;
    },
  };
}

module.exports = { createMapLayerOps };
