/* Build a floor and its perimeter as a single project edit. */
window.KrakenRooms = (() => {
  'use strict';
  const S = window.KrakenStudio, L = window.KrakenLibrarySort, $ = s => document.querySelector(s);
  const panel = $('#roomsPanel'), canvas = $('#mapCanvas');
  let draft = null, busy = false, floor = '', wall = '', doorArt = '';
  const active = () => S.mode === 'rooms';
  const floors = a => ['Floors', 'Ground & water'].includes(L.kindOf(a)) || a.sourcePack === 'Imported artwork';
  const walls = a => window.KrakenWallArt.isWallArt(a) && !window.KrakenWallArt.isPath(a);
  const doors = a => L.kindOf(a) === 'Doors & windows';
  const point = e => {
    const p = S.project, q = S.point(e);
    const onWall = window.KrakenLOS.snapToWall(q, S.zoom, p, true);
    if (onWall) return onWall;
    return {x: Math.max(0, Math.min(p.width, S.snap(q.x, 'x'))), y: Math.max(0, Math.min(p.height, S.snap(q.y, 'y')))};
  };
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const lerp = (a, b, t) => ({x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t});
  const entrance = (points, width) => {
    const [a, b] = points, length = distance(a, b);
    if (length < width * 1.25 - 1e-6) return null;
    const half = width / length / 2;
    return [lerp(a, b, 0.5 - half), lerp(a, b, 0.5 + half)];
  };
  panel.innerHTML = `
    <h3>Build rooms</h3>
    <div class="room-fields">
      <label>Tool <select id="roomShape"><option value="box">Rectangle</option><option value="ellipse">Ellipse</option><option value="hex">Hexagon</option><option value="polygon">Custom polygon</option><option value="fill">Fill existing walls</option><option value="reshape">Reshape wall</option><option value="slide">Slide opening</option><option value="mount">Mount fixture</option></select></label>
      <label>Angle (°) <input id="roomAngle" type="number" value="0" step="5"></label>
      <label>Floor texture <select id="roomFloor"></select></label>
      <label>Perimeter <select id="roomWall"></select></label>
      <label class="play-check"><input id="roomDoor" type="checkbox" checked> Add a closed door</label>
      <label>Door artwork <select id="roomDoorArt"></select></label>
    </div>
    <p id="roomHelp" class="los-help"></p>
    <p id="roomStatus" class="los-help" role="status"></p>`;

  function choices() {
    const list = S.assets.filter(a => !a.internal && S.isLibraryAsset?.(a) !== false).sort(L.byName);
    const roomFloor = $('#roomFloor'), roomWall = $('#roomWall'), roomDoorArt = $('#roomDoorArt');
    const option = a => new Option(a.name + ' · ' + L.sourceLabel(L.sourceOf(a)), a.id);
    const floorList = list.filter(floors);
    const wallList = list.filter(walls);
    const doorList = list.filter(doors);
    roomFloor.replaceChildren(new Option('Choose a texture…', ''), ...floorList.map(option));
    roomWall.replaceChildren(new Option('Line of sight only', ''), new Option('Open floor', 'none'), ...wallList.map(option));
    roomDoorArt.replaceChildren(new Option('No artwork', ''), ...doorList.map(option));
    floor = floorList.some(a => a.id === floor) ? floor : floorList.find(a => a.sourcePack === L.OWN_PACK && /flagstone/i.test(a.name))?.id || floorList[0]?.id || '';
    if (!wallList.some(a => a.id === wall) && wall !== 'none') {
      wall = wallList.find(a => a.sourcePack === L.OWN_PACK && /stone/i.test(a.name))?.id || wallList[0]?.id || '';
    }
    if (!doorList.some(a => a.id === doorArt)) {
      doorArt = doorList.find(a => a.sourcePack === L.OWN_PACK && /door.*wood|wood.*door/i.test(a.name))?.id
        || doorList.find(a => /door/i.test(a.name))?.id || '';
    }
    roomFloor.value = floor;
    roomWall.value = wall;
    roomDoorArt.value = doorArt;
    updateControls();
  }
  function updateControls() {
    const shape = $('#roomShape').value, filling = shape === 'fill';
    const edit = ['reshape','slide','mount'].includes(shape);
    for (const label of panel.querySelectorAll('.room-fields label:not(:first-child)')) label.style.display = edit ? 'none' : '';
    $('#roomAngle').disabled = shape === 'polygon';
    $('#roomWall').disabled = filling;
    $('#roomDoor').disabled = filling || wall === 'none';
    $('#roomDoorArt').disabled = $('#roomDoor').disabled || !$('#roomDoor').checked;
  }
  function hint() {
    const shape = $('#roomShape').value;
    const text = shape === 'reshape' ? 'Drag a wall sideways to reshape its adjoining rooms. Hold Ctrl for free movement.'
      : shape === 'slide' ? 'Drag a door, window or bars along a straight wall. Hold Ctrl for free movement.'
      : shape === 'mount' ? 'Click a point on a fixture, then click the wall to mount it there. Shift-click a mounted fixture to detach it.'
      : shape === 'fill' ? 'Click inside joined walls to fill the enclosed floor. Angle turns the tiles.'
      : shape === 'polygon' ? 'Click corners in order. Press Enter or click the first point to finish. An optional door goes on the first edge.'
      : 'Drag opposite corners to size the room. Angle turns the whole outline.';
    $('#roomHelp').textContent = text;
    $('#canvasHint').textContent = text;
  }
  $('#roomShape').onchange = () => { draft = null; window.KrakenReshape?.cancel(); updateControls(); hint(); S.draw(); };
  $('#roomAngle').oninput = () => S.draw();
  $('#roomFloor').onchange = e => { floor = e.target.value; };
  $('#roomWall').onchange = e => {
    wall = e.target.value;
    updateControls();
    S.draw();
  };
  $('#roomDoor').onchange = () => { updateControls(); S.draw(); };
  $('#roomDoorArt').onchange = e => { doorArt = e.target.value; };

  function roomOptions() {
    return {floor, wall, doorArt, door: $('#roomDoor').checked,
      angle: $('#roomAngle').disabled ? 0 : Number($('#roomAngle').value) || 0};
  }
  function outline(shape = draft, options = roomOptions()) {
    if (!shape) return [];
    if (shape.shape === 'polygon') return shape.points;
    const {start, end} = shape;
    const x = Math.min(start.x, end.x), y = Math.min(start.y, end.y);
    const right = Math.max(start.x, end.x), bottom = Math.max(start.y, end.y);
    const rx = (right - x) / 2, ry = (bottom - y) / 2, cx = x + rx, cy = y + ry;
    let points;
    if (shape.shape === 'ellipse') {
      const steps = Math.max(24, Math.min(192, Math.ceil(Math.PI * Math.sqrt(Math.max(rx, ry)))));
      // A straight lintel spans the optional door along the top of an oval room.
      const wantsDoor = options.wall !== 'none' && options.door;
      const angle = wantsDoor && rx > 0 ? Math.asin(Math.min(1, S.project.grid * 1.25 / (2 * rx))) : Math.PI / steps;
      const position = a => ({x: cx + rx * Math.sin(a), y: cy - ry * Math.cos(a)});
      points = [position(-angle), ...Array.from({length: steps - 1}, (_, i) => position(angle + i * (2 * Math.PI - 2 * angle) / (steps - 1)))];
    } else if (shape.shape === 'hex') {
      points = [{x: cx - rx / 2, y}, {x: cx + rx / 2, y}, {x: right, y: cy},
        {x: cx + rx / 2, y: bottom}, {x: cx - rx / 2, y: bottom}, {x, y: cy}];
    } else points = [{x, y}, {x: right, y}, {x: right, y: bottom}, {x, y: bottom}];
    const angle = options.angle * Math.PI / 180;
    if (!angle) return points;
    const c = Math.cos(angle), s = Math.sin(angle);
    return points.map(q => ({x: cx + (q.x - cx) * c - (q.y - cy) * s, y: cy + (q.x - cx) * s + (q.y - cy) * c}));
  }

  async function build(points, enclosure, options) {
    const fillLoops = enclosure?.loops;
    if (busy) throw Error('Another room is being built.');
    const p = S.project, revision = S.revision, texture = S.assets.find(a => a.id === options.floor), perimeter = fillLoops ? 'none' : options.wall;
    const status = $('#roomStatus');
    if (!texture) throw Error('Choose a floor texture first.');
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const q of points) { left = Math.min(left, q.x); right = Math.max(right, q.x); top = Math.min(top, q.y); bottom = Math.max(bottom, q.y); }
    if (left < -1e-6 || top < -1e-6 || right > p.width + 1e-6 || bottom > p.height + 1e-6) {
      throw Error('The outline extends past the map edge.');
    }
    const x = Math.floor(left), y = Math.floor(top), width = Math.ceil(right) - x, height = Math.ceil(bottom) - y;
    if (width < 2 || height < 2 || points.length < 3) throw Error('Draw an outline that encloses a floor.');
    const area = points.reduce((sum, q, i) => {
      const next = points[(i + 1) % points.length];
      return sum + q.x * next.y - q.y * next.x;
    }, 0) / 2;
    if (Math.abs(area) < 4) throw Error('Draw an outline that encloses a floor.');
    if (width * height > 12000000) throw Error('Draw a smaller room or split this floor into sections.');
    const wantsDoor = perimeter !== 'none' && options.door;
    const door = wantsDoor ? entrance(points, p.grid) : null;
    if (wantsDoor && !door) throw Error('The door needs a first edge at least 1¼ grid cells long.');
    const path = door ? [door[1], ...points.slice(1), points[0], door[0]] : points;
    const doorAsset = door && S.assets.find(asset => asset.id === options.doorArt);
    const floorId = 'room-' + crypto.randomUUID(), groupId = enclosure?.groupId || floorId, name = 'Room · ' + texture.name;
    const closed = !door;
    const makeWall = (pts, type, flags) => window.KrakenLOS.normalizeWall({
      id: type + '-' + crypto.randomUUID(), groupId, type, flags, points: pts.flatMap(q => [q.x, q.y]),
    });
    const tileRotation = options.angle;
    busy = true;
    status.textContent = 'Building room…';
    try {
      const art = await window.KrakenGenerate.loaded(texture);
      const floorPart = await window.KrakenGenerate.floorObject({id: floorId, name, bounds: {x, y, width, height}, polygons: fillLoops || [points], tileRotation}, texture, art, p.grid);
      if (S.project !== p || S.revision !== revision) throw Error('The active map changed during the edit.');
      const wallPart = perimeter && perimeter !== 'none'
        ? await window.KrakenWallArt.bakeWall(perimeter, path, closed, {prepare: true, groupId}) : null;
      let doorPart = null;
      if (doorAsset) {
        const img = await window.KrakenGenerate.loaded(doorAsset);
        const scale = p.grid / Math.max(img.naturalWidth, img.naturalHeight), centre = lerp(door[0], door[1], 0.5);
        const width = img.naturalWidth * scale, height = img.naturalHeight * scale;
        const rotation = Math.atan2(door[1].y - door[0].y, door[1].x - door[0].x) * 180 / Math.PI;
        doorPart = {id: 'art-' + crypto.randomUUID(), groupId, assetId: doorAsset.id, name: doorAsset.name,
          x: centre.x - width / 2, y: centre.y - height / 2, width, height, rotation: rotation - (height > width ? 90 : 0)};
      }
      if (S.project !== p || S.revision !== revision) throw Error('The active map changed during the edit.');
      const extraObjects = 1 + Number(!!wallPart) + Number(!!doorPart), extraWalls = perimeter === 'none' ? 0 : door ? 2 : 1;
      if (p.objects.length + extraObjects > 5000 || p.walls.length + extraWalls > 50000) throw Error('The project has reached its artwork or wall limit.');
      S.snapshot();
      window.KrakenLayers.ensure(p);
      let layer = p.layers.find(l => l.id === 'room-surfaces');
      if (!layer) {
        layer = {id: 'room-surfaces', name: 'Rooms', visible: true, locked: false};
        const objects = p.layers.findIndex(l => l.id === 'objects');
        p.layers.splice(objects < 0 ? p.layers.length : objects, 0, layer);
      }
      Object.assign(floorPart.object, {layer: layer.id, groupId, sourceArt: texture.id, sourceGridSize:texture.gridSize||null, locked: false, floor: true});
      floorPart.object.floorShape = window.KrakenReshape.floorShape(fillLoops || [points], floorPart.object, tileRotation);
      // In the Rooms layer new floor fills cover older flooring; wall art stays above them.
      const wallsAbove = p.objects.filter(o => o.layer === layer.id && !o.floor);
      p.objects = p.objects.filter(o => o.layer !== layer.id || o.floor);
      p.objects.push(floorPart.object, ...wallsAbove);
      if (wallPart) p.objects.push({...wallPart.object, layer: layer.id});
      if (doorPart) p.objects.push({...doorPart, layer: layer.id});
      const wall = perimeter !== 'none' ? wallPart?.wall || makeWall(path, 'wall', closed ? ['closed'] : []) : null;
      const opening = door ? makeWall(door, 'door', ['toggleable']) : null;
      if (wall) window.KrakenLOS.appendWall(wall);
      if (opening) window.KrakenLOS.appendWall(opening);
      S.addAssets(wallPart ? [floorPart.asset, wallPart.asset] : [floorPart.asset]);
      S.save(); S.draw();
      status.textContent = fillLoops ? 'Floor filled inside the existing walls.' : 'Room added. Select its floor to move or rotate the room.';
      return {groupId, floorId, wallId: wall?.id || null, openingId: opening?.id || null};
    } finally {
      busy = false;
      if (S.project !== p) status.textContent = '';
    }
  }

  function buildFromControls(points, enclosure) {
    build(points, enclosure, roomOptions()).catch(error => { $('#roomStatus').textContent = error.message; });
  }

  function finish() {
    const points = outline();
    draft = null;
    S.draw();
    if (points.length >= 3) buildFromControls(points);
  }

  function pointerDown(e) {
    if (!active() || e.button !== 0) return false;
    if (busy) return true;
    const shape = $('#roomShape').value;
    if (['reshape','slide','mount'].includes(shape)) return window.KrakenReshape.down(e, shape);
    if (shape === 'fill') {
      const enclosure = window.KrakenRoomGeometry.enclosure(boundaries(S.project), S.point(e));
      if (!enclosure) $('#roomStatus').textContent = 'No enclosed floor here. Connect the wall ends or use Join existing crossings.';
      else buildFromControls(enclosure.loops[0], enclosure);
      return true;
    }
    const q = point(e);
    if (shape !== 'polygon') {
      draft = {shape, start: q, end: q};
      canvas.setPointerCapture(e.pointerId);
    } else if (!draft) draft = {shape: 'polygon', points: [q], cursor: q};
    else if (draft.points.length >= 3 && distance(draft.points[0], q) <= 10 / S.zoom) finish();
    else if (distance(draft.points.at(-1), q) > 0 && draft.points.length < 96) draft.points.push(q);
    S.draw();
    return true;
  }
  function pointerMove(e) {
    if (window.KrakenReshape?.move(e)) return true;
    if (!draft) return false;
    if (draft.shape !== 'polygon') draft.end = point(e);
    else draft.cursor = point(e);
    S.draw();
    return true;
  }
  function pointerUp(e) {
    if (window.KrakenReshape?.up(e)) return true;
    if (!draft || draft.shape === 'polygon') return false;
    finish();
    return true;
  }
  function keyDown(e) {
    if (e.key === 'Escape' && window.KrakenReshape?.cancel()) { S.draw(); return true; }
    if (!draft || !['Enter', 'Escape'].includes(e.key)) return false;
    e.preventDefault();
    if (e.key === 'Enter') finish();
    else { draft = null; S.draw(); }
    return true;
  }
  function draw(ctx, zoom) {
    window.KrakenReshape?.draw(ctx, zoom);
    if (!draft) return;
    const pts = outline(), door = wall !== 'none' && $('#roomDoor').checked && pts.length > 1 ? entrance(pts, S.project.grid) : null;
    ctx.save();
    ctx.lineWidth = 2 / zoom;
    ctx.strokeStyle = '#79e6cf';
    ctx.fillStyle = '#79e6cf38';
    ctx.beginPath();
    pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    if (draft.shape === 'polygon' && draft.cursor) ctx.lineTo(draft.cursor.x, draft.cursor.y);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    if (door) {
      ctx.strokeStyle = '#ffc080';
      ctx.lineWidth = 5 / zoom;
      ctx.beginPath(); ctx.moveTo(door[0].x, door[0].y); ctx.lineTo(door[1].x, door[1].y); ctx.stroke();
    }
    ctx.restore();
  }
  function boundaries(p) {
    const ids = new Set(p.walls.map(w => w.id));
    // A room group can contain a door even when its remaining walls are artwork only.
    const withLOS = new Set(p.walls.filter(w => (w.type || w.kind) === 'wall').map(w => w.groupId).filter(Boolean));
    const art = p.objects.filter(o => {
      if (!o.wallPath?.points || (o.wallId ? ids.has(o.wallId) : withLOS.has(o.groupId))) return false;
      const source = S.assets.find(a => a.id === o.wallPath.assetId);
      return source ? walls(source) : !/^Path - /i.test(o.name || '');
    });
    return p.walls.concat(art.map(o => ({groupId: o.groupId, points: o.wallPath.points, flags: o.wallPath.closed ? ['closed'] : []})));
  }
  return {
    pointerDown, pointerMove, pointerUp, keyDown, draw,
    boundaries, outline, build, enclosureLoops: window.KrakenRoomGeometry.enclosureLoops,
    enclosureAt: (walls, q) => window.KrakenRoomGeometry.enclosureLoops(walls, q)[0] || null,
    refreshAssets: choices,
    cancel() { draft = null; window.KrakenReshape?.cancel(); },
    modeChanged(mode) { draft = null; window.KrakenReshape?.cancel(); if (mode === 'rooms') { choices(); hint(); } },
    pickAsset(id) {
      const asset = S.assets.find(a => a.id === id);
      if (!asset) return false;
      if (walls(asset)) wall = id;
      else if (floors(asset)) floor = id;
      else if (doors(asset) && wall !== 'none') doorArt = id;
      else return false;
      choices(); S.draw(); return true;
    },
  };
})();
