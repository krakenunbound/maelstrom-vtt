/* Map Maker for agents: Kraken's kraken_map_studio tool drives the editor through here.
 *
 * Every action goes through the editor's own code (the generator, the floor fill the generator
 * uses, the Texture and Scatter brushes, the Wall tool's baked wall art, the Walls & doors tool,
 * Lights, Weather effects, Traps & regions, the play test, Save project), so what an agent makes
 * is what a GM makes with the mouse, in the map open in the editor's active tab.
 *
 * Units are squares: x to the right, y down, (0, 0) the map's top-left corner, so the centre of
 * the square in column 3, row 4 is (3.5, 4.5). Light radii are feet, as in the Lights panel.
 * KrakenStudioAgent.run(action, args) resolves to {ok: true, value} or {ok: false, error}. */
window.KrakenStudioAgent = (() => {
  'use strict';
  const S = () => window.KrakenStudio, K = window.KrakenEditorCore;
  const SHIPPED = new Set(['Kraken Map Art', 'Maelstrom Assets', 'Battle Map Forge']);
  const uid = k => k + '-' + crypto.randomUUID().slice(0, 13);
  const r2 = v => Math.round(v * 100) / 100;
  // Squares along the map's grid (agent-grid.js): positions from where its lines start (its offset), x by a
  // cell's width and y by its height; a length with no direction (a radius, a brush) by the cell's width.
  const G = () => window.KrakenAgentGrid, cell = () => G().cell(S().project);
  const px = v => Number(v) * cell().w, pxY = v => Number(v) * cell().h;
  const sq = v => r2(v / cell().w), sqY = v => r2(v / cell().h);
  const at = (x, y) => G().toSquares(S().project, x, y).map(r2);
  const LIGHT_PROPS = /torch|brazier|lantern|candle|candelabra|campfire|fireplace|hearth|lava|lamp|fire|reactor|console|sparking|floodlight|beacon|sconce/i;
  let queue = Promise.resolve();

  // --- arguments -------------------------------------------------------------------
  const num = (v, what) => { const n = Number(v); if (!Number.isFinite(n)) throw Error(what + ' must be a number.'); return n; };
  function pt(v, what = 'A point') {
    if (Array.isArray(v) && v.length === 2) return G().toPx(S().project, num(v[0], what), num(v[1], what));
    if (v && typeof v === 'object' && 'x' in v) return G().toPx(S().project, num(v.x, what), num(v.y, what));
    throw Error(what + ' is [x, y] in squares.');
  }
  const pts = (list, what = 'points') => { if (!Array.isArray(list)) throw Error(what + ' is a list of [x, y] in squares.'); return list.map(v => pt(v, what)); };
  function rectPts(r) {
    const {x, y, width: w, height: h} = G().box(S().project, {x: num(r.x, 'rect.x'), y: num(r.y, 'rect.y'), width: num(r.width, 'rect.width'), height: num(r.height, 'rect.height')});
    return [{x, y}, {x: x + w, y}, {x: x + w, y: y + h}, {x, y: y + h}];
  }
  const kindOf = a => window.KrakenLibrarySort.kindOf(a), sourceOf = a => window.KrakenLibrarySort.sourceOf(a);
  // Art by id, or by name (any case; the shipped packs' first), optionally "Pack/Name".
  function art(ref) {
    const list = S().assets, want = String(ref ?? '').trim();
    if (!want) throw Error('Name the art (its id or name from library).');
    const byId = list.find(a => a.id === want);
    if (byId) return byId;
    const [pack, name] = want.includes('/') && !list.some(a => a.name.toLowerCase() === want.toLowerCase()) ? [want.slice(0, want.indexOf('/')), want.slice(want.indexOf('/') + 1)] : ['', want];
    const named = list.filter(a => a.name.toLowerCase() === name.toLowerCase() && (!pack || (a.sourcePack || '').toLowerCase() === pack.toLowerCase()));
    if (named.length) return named.find(a => SHIPPED.has(a.sourcePack)) || named[0];
    const near = list.filter(a => a.name.toLowerCase().includes(name.toLowerCase())).slice(0, 8).map(a => a.name);
    throw Error(`There is no art "${want}" in the library.${near.length ? ' Close: ' + near.join(', ') + '.' : ' Use action library to search.'}`);
  }
  // The art's size on this map, in pixels, the way clicking it onto the map sizes it.
  function natural(a) {
    return S().artworkSize(a);
  }
  async function loadArt(a) { const q = S().image(a.id); try { await q.decode(); } catch { throw Error('Could not load the art ' + a.name + '.'); } return q; }
  function ensureLayer(id) {
    if (!id) return undefined;
    const p = S().project;
    window.KrakenLayers.ensure(p);
    const found = p.layers.find(l => l.id === id || l.name.toLowerCase() === String(id).toLowerCase());
    if (found) return found.id;
    const key = String(id).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || uid('layer');
    if (p.layers.some(l => l.id === key)) return key;
    const layer = {id:key, name: String(id).slice(0, 60).replace(/^./, c => c.toUpperCase()), visible: true, locked: false};
    p.layers.push(layer);
    return layer.id;
  }
  const done = () => { S().save(); S().draw(); };
  const brief = o => ({id: o.id, name: o.name, ...(o.layer ? {layer: o.layer} : {})});

  // --- reading back ----------------------------------------------------------------
  function objectView(o) {
    const c = {x: o.x + o.width / 2, y: o.y + o.height / 2};
    return {id: o.id, name: o.name, layer: o.layer, at: at(c.x, c.y), size: [sq(o.width), sqY(o.height)], ...(o.rotation ? {rotation: r2(o.rotation)} : {}),
      ...(o.wallPath ? {wall: true} : {}), ...(o.floor ? {floor: true} : {}), ...(o.visible === false ? {hidden: true} : {})};
  }
  function wallView(w) {
    const out = []; for (let i = 0; i < w.points.length; i += 2) out.push(at(w.points[i], w.points[i + 1]));
    return {id: w.id, type: w.type, points: out, ...(w.flags.length ? {flags: w.flags} : {}), ...(w.groupId ? {art: true} : {})};
  }
  const soundView = s => ({id: s.id, name: s.name, sound: s.sound, at: at(s.x, s.y), radius: s.radius, volume: s.volume, ...(s.on === false ? {on: false} : {})});
  function summary(detail) {
    const p = S().project, c = cell();
    // squares: the map's size in cells; grid a cell's width, gridY its height, gridOffset where its lines start (pixels).
    const view = {name: p.name, squares: [sq(p.width), sqY(p.height)], grid: p.grid, ...(Number(p.gridY) > 0 ? {gridY: p.gridY} : {}), ...(c.x || c.y ? {gridOffset: {x: c.x, y: c.y}} : {}),
      pixels: [p.width, p.height], background: p.background,
      ambient: p.ambient?.preset ?? null, tab: window.KrakenShell?.active,
      counts: {objects: p.objects.length, walls: p.walls.filter(w => !['door', 'secret', 'window'].includes(w.type)).length,
        doors: p.walls.filter(w => w.type === 'door' || w.type === 'secret').length, windows: p.walls.filter(w => w.type === 'window').length,
        lights: p.lights.length, effects: p.effects.length, regions: (p.regions || []).length, sounds: (p.sounds || []).length},
      layers: (p.layers || []).map(l => ({id: l.id, name: l.name, objects: p.objects.filter(o => o.layer === l.id).length, ...(l.visible === false ? {hidden: true} : {}), ...(l.locked ? {locked: true} : {})}))};
    if (detail !== false) {
      view.objects = p.objects.map(objectView);
      view.walls = p.walls.map(wallView);
      view.lights = p.lights.map(l => ({id: l.id, at: at(l.x, l.y), preset: l.preset, color: l.color, bright: l.bright, dim: l.dim, ...(l.animation ? {animation: l.animation} : {}), ...(l.on === false ? {on: false} : {})}));
      view.effects = p.effects.map(e => ({id: e.id, type: e.type, name: e.name, settings: e.settings, masked: !!e.mask}));
      view.regions = (p.regions || []).map(r => ({id: r.id, kind: r.kind, name: r.name, points: r.points.reduce((a, v, i) => (i % 2 ? a.push(at(r.points[i - 1], v)) : 0, a), [])}));
      view.sounds = (p.sounds || []).map(soundView);
    }
    return view;
  }

  // The skill's quality rules, checked on the map as it is.
  function check() {
    const p = S().project, notes = [], G = p.grid, near = (a, b, d) => Math.hypot(a.x - b.x, a.y - b.y) <= d;
    const ends = []; const segs = [];
    for (const w of p.walls) {
      if (['door', 'secret', 'window'].includes(w.type)) continue;
      const list = []; for (let i = 0; i < w.points.length; i += 2) list.push({x: w.points[i], y: w.points[i + 1]});
      if (w.flags.includes('closed')) list.push(list[0]);
      list.forEach(v => ends.push(v));
      for (let i = 1; i < list.length; i++) segs.push([list[i - 1], list[i]]);
    }
    const onWallLine = q => segs.some(([a, b]) => { const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l)); return Math.hypot(q.x - a.x - t * dx, q.y - a.y - t * dy) < 2; });
    for (const d of p.walls.filter(w => ['door', 'secret', 'window'].includes(w.type))) {
      const a = {x: d.points[0], y: d.points[1]}, b = {x: d.points.at(-2), y: d.points.at(-1)};
      if (![a, b].every(q => ends.some(v => near(v, q, 2)) || onWallLine(q))) notes.push(`${d.type} ${d.id} at (${at(a.x, a.y).join(', ')}) does not meet a wall at both ends: it should close a gap in a wall line.`);
    }
    const props = p.objects.filter(o => !o.floor && !o.wallPath && o.layer !== 'map');
    for (const l of p.lights) {
      if (l.inverse) continue;
      const source = p.objects.find(o => LIGHT_PROPS.test(o.name || '') && near({x: o.x + o.width / 2, y: o.y + o.height / 2}, l, Math.max(G * 0.75, Math.max(o.width, o.height) / 2)));
      if (!source) notes.push(`light ${l.id} at (${at(l.x, l.y).join(', ')}) has no light-source art (torch, brazier, candle, campfire...) under it.`);
    }
    for (const f of p.objects.filter(o => o.floor && o.room)) {
      const inside = props.filter(o => { const c = {x: o.x + o.width / 2, y: o.y + o.height / 2}; return c.x > f.x && c.x < f.x + f.width && c.y > f.y && c.y < f.y + f.height; });
      if (!inside.length) notes.push(`room "${f.name}" has nothing in it: give every room props that tell its story.`);
    }
    for (const o of p.objects) if (o.x + o.width < 0 || o.y + o.height < 0 || o.x > p.width || o.y > p.height) notes.push(`${o.name} (${o.id}) is off the map.`);
    for (const o of p.objects.filter(o => o.wallPath)) if (!WALLART_PATH(o) && !p.walls.some(w => w.groupId === o.groupId)) notes.push(`wall art ${o.id} has no line-of-sight wall: players will see through it.`);
    const offGrid = p.walls.filter(w => w.points.some((v, i) => { const c = cell(), off = i % 2 ? c.y : c.x, h = (i % 2 ? c.h : c.w) / 2; return Math.abs(((v - off) / h) - Math.round((v - off) / h)) > 0.02; }));
    if (offGrid.length) notes.push(`${offGrid.length} walls have points off the half-square lines (fine for caves; for built rooms keep walls on the grid so the art lines up).`);
    if (!p.lights.length) notes.push('no lights: a dungeon with no light sources plays pitch dark.');
    for (const s of p.sounds || []) if (s.x < 0 || s.y < 0 || s.x > p.width || s.y > p.height) notes.push(`sound ${s.name} (${s.id}) is off the map.`);
    // Where the art came from: maps that ship with Kraken use the shipped packs alone.
    const sources = new Set(p.objects.map(o => o.wallPath?.assetId || o.sourceArt || o.assetId));
    const outside = [...sources].map(id => S().assets.find(a => a.id === id)).filter(a => a && !a.internal && !SHIPPED.has(a.sourcePack) && !/^(Layout |Terrain brush|Terrain fill|Wall - |Path - )/.test(a.name));
    const art = {shipped: [...sources].filter(id => SHIPPED.has(S().assets.find(a => a.id === id)?.sourcePack)).length, outside: outside.map(a => `${a.name} (${a.sourcePack || 'own'})`)};
    if (outside.length) notes.push(`${outside.length} pieces of art are not from the shipped packs (${art.outside.slice(0, 6).join(', ')}): fine for the GM's own maps, never in a map that ships with Kraken.`);
    if (!p.objects.some(o => !o.floor && !o.wallPath)) notes.push('no props at all: the map is bare floor.');
    return {ok: notes.length === 0, notes, art, sounds: (p.sounds || []).length};
  }
  const WALLART_PATH = o => window.KrakenWallArt.isPath(S().assets.find(a => a.id === o.wallPath?.assetId));

  // --- the actions -----------------------------------------------------------------
  const ACTIONS = {
    // Rooms and openings (agent-rooms.js take library ids): art may be named here as everywhere else.
    ...Object.fromEntries(Object.entries(window.MaelstromRoomActions || {}).map(([name, run]) => [name, (args = {}) => {
      const named = {...args};
      for (const key of ['floor', 'wallArt', 'doorArt', 'art']) if (typeof named[key] === 'string') named[key] = art(named[key]).id;
      return run(named);
    }])),
    ...window.MaelstromLibraryActions,
    ...window.MaelstromPlayActions,
    library({search = '', kind = '', pack = '', shippedOnly = false, limit = 60}) {
      const q = String(search).toLowerCase(), all = S().assets.filter(a => !a.internal && S().isLibraryAsset?.(a) !== false);
      const pool = all.filter(a => (!pack || (a.sourcePack || sourceOf(a)).toLowerCase().includes(String(pack).toLowerCase())) && (!shippedOnly || SHIPPED.has(a.sourcePack)));
      const kinds = {}; for (const a of pool) kinds[kindOf(a)] = (kinds[kindOf(a)] || 0) + 1;
      const packs = {}; for (const a of all) packs[a.sourcePack || sourceOf(a)] = (packs[a.sourcePack || sourceOf(a)] || 0) + 1;
      const found = pool.filter(a => (!kind || kindOf(a).toLowerCase() === String(kind).toLowerCase()) && (a.name + ' ' + (a.category || '') + ' ' + (a.tags || []).join(' ')).toLowerCase().includes(q))
        .sort(window.KrakenLibrarySort.byName);
      // Packs with no <gridsize> sidecars: their scale is assumed (256 px a square), and said so.
      const assumed = [...new Set(pool.filter(a => a.gridAssumed).map(a => a.sourcePack))];
      return {total: found.length, kinds, packs, shipped: [...SHIPPED],
        ...(assumed.length ? {notes: assumed.map(name => `${name} has no <gridsize> sidecars: its pictures are taken at ${pool.find(a => a.sourcePack === name).gridSize} px a square.`)} : {}),
        art: found.slice(0, Math.max(1, Math.min(500, Number(limit) || 60))).map(a => {
          const n = natural(a);
          return {id: a.id, name: a.name, kind: kindOf(a), pack: a.sourcePack || sourceOf(a), shipped: SHIPPED.has(a.sourcePack), squares: [sq(n.w), sqY(n.h)],
            ...(window.KrakenWallArt.isWallArt(a) ? {wallArt: true} : {}), ...(window.KrakenWallArt.isPath(a) ? {path: true} : {}), ...(/Floors|Ground|Backgrounds/i.test(a.category || '') ? {tiles: true} : {}),
            ...(a.gridAssumed ? {gridAssumed: true} : {})};
        })};
    },
    // The GM's Dungeondraft packs (the "Dungeondraft packs..." list): their names, and one opened into the library.
    async ddpacks({search = ''}) {
      let data;
      for (let wait = 0; wait < 240; wait++) {
        const r = await fetch('/api/dd/packs'); data = await r.json();
        if (!r.ok) throw Error(data.error);
        if (!data.scanning) break;
        await new Promise(resolve => setTimeout(resolve, 500));
      }
      const q = String(search).toLowerCase();
      return {folders: data.folders, packs: data.packs.filter(p => p.name.toLowerCase().includes(q)).map(p => ({key: p.key, name: p.name, images: p.images}))};
    },
    async ddpack({key = '', name = ''}) {
      if (!key) {
        const {packs} = await ACTIONS.ddpacks({});
        const want = String(name).toLowerCase(), found = packs.find(p => p.name.toLowerCase() === want) || packs.find(p => p.name.toLowerCase().includes(want));
        if (!want || !found) throw Error(`No Dungeondraft pack named ${name || '(none given)'}: ddpacks lists them.`);
        key = found.key; name = found.name;
      }
      const r = await fetch('/api/dd/pack?key=' + encodeURIComponent(key)), data = await r.json();
      if (!r.ok) throw Error(data.error);
      S().addAssets(data.assets);
      return {key, name, art: data.assets.length, pack: data.assets[0] ? (data.assets[0].sourcePack || sourceOf(data.assets[0])) : null};
    },
    new({name = 'New map', width = 30, height = 20, grid = 100, background = '#1b1a18'}) {
      const G = Math.round(num(grid, 'grid')), w = Math.round(num(width, 'width') * G), h = Math.round(num(height, 'height') * G);
      window.KrakenShell?.newBlank();
      S().openDocument({...S().blank(), name: String(name).slice(0, 120), width: w, height: h, grid: G, background: String(background)});
      S().switchMode('view');
      return summary(false);
    },
    async generate(args) {
      if (!window.KrakenGenerate) throw Error('The generator did not load.');
      const made = await window.KrakenGenerate.build({...args, grid: args.grid});
      const p = S().project;
      // Its floors remember the art they were made from (check reports art outside the shipped packs).
      for (const o of p.objects) if (o.layer === 'map') { o.floor = true; o.sourceArt = /^Room /.test(o.name) ? made.roomFloor : made.corridorFloor; if (/^Room /.test(o.name)) o.room = true; }
      done();
      return {...made, settings: window.KrakenGenerate.SETTINGS.map(s => s.id), map: summary(false)};
    },
    // A floor or ground filling a box or outline, tiled from the map's corner so floors join without seams.
    async floor({art: ref, rect, polygon, polygons, feather = 0, name, layer = 'map', room = false}) {
      const a = art(ref), p = S().project;
      const outlines = polygons ? polygons.map(q => pts(q, 'polygons')) : polygon ? [pts(polygon, 'polygon')] : rect ? [rectPts(rect)] : [[{x: 0, y: 0}, {x: p.width, y: 0}, {x: p.width, y: p.height}, {x: 0, y: p.height}]];
      if (outlines.some(o => o.length < 3)) throw Error('An outline needs at least three corners.');
      const f = px(Math.max(0, Number(feather) || 0)), xs = outlines.flat().map(v => v.x), ys = outlines.flat().map(v => v.y);
      const left = Math.max(0, Math.floor(Math.min(...xs) - f)), top = Math.max(0, Math.floor(Math.min(...ys) - f));
      const right = Math.min(p.width, Math.ceil(Math.max(...xs) + f)), bottom = Math.min(p.height, Math.ceil(Math.max(...ys) + f));
      if (right - left < 1 || bottom - top < 1) throw Error('That floor is outside the map.');
      const id = uid('floor'), made = await window.KrakenGenerate.floorObject({id, name: name || a.name, bounds: {x: left, y: top, width: right - left, height: bottom - top}, polygons: outlines}, a, await loadArt(a), p.grid, f);
      S().addAsset(made.asset);
      S().snapshot();
      Object.assign(made.object, {name: name || a.name + ' floor', layer: ensureLayer(layer), floor: true, sourceArt: a.id, ...(room ? {room: true} : {}), locked: false});
      S().project.objects.push(made.object);
      done();
      return brief(made.object);
    },
    // The Texture brush: soft-edged art along a stroke (blending, worn paths, scorch, moss).
    async paint({art: ref, path, size = 2, softness = 40, name, layer = 'objects'}) {
      const a = art(ref), list = pts(path, 'path');
      await loadArt(a);
      const o = await window.KrakenBeta02.textureStroke({assetId: a.id, sourceArt: a.id, path: list, size: Math.min(500, Math.max(10, px(size))), softness: Number(softness), name: name || 'Paint - ' + a.name, layer: ensureLayer(layer)});
      return brief(o);
    },
    // The Scatter brush: copies along a stroke, turned and sized at random from the seed.
    async scatter({art: ref, path, size = 1, seed = 1, spacing, scale = [0.7, 1.3], rotation = [-180, 180], layer = 'objects'}) {
      const palette = (Array.isArray(ref) ? ref : [ref]).map(id => art(id)), list = pts(path, 'path');
      if (!palette.length) throw Error('Choose at least one scatter asset.');
      const project = S().project;
      await Promise.all(palette.map(a => loadArt(a)));
      if (S().project !== project) throw Error('The active map changed while loading scatter art.');
      const made = window.KrakenBeta02.paintScatter({assetId: palette[0].id, assetIds: palette.map(a => a.id), path: list, size: px(size), seed: String(seed), spacing: spacing ? px(spacing) : undefined, scaleRange: scale, rotationRange: rotation, layer: ensureLayer(layer), strict: true});
      return {placed: made.length, ids: made.map(o => o.id)};
    },
    // Multi-asset randomized stamping (same shared implementation as the Stamp tool).
    async stamp({art: ref, points, minScale = 1, maxScale = 1, randomRotation = false, rotation = 0, randomFlipX = false, flipX = false, shadow = false, tint = null, seed = 1, snap = false, layer = 'objects'}) {
      const palette = (Array.isArray(ref) ? ref : [ref]).map(id => art(id));
      const list = pts(points, 'points');
      if (!palette.length) throw Error('Choose at least one stamp asset.');
      if (!list.length) throw Error('Provide at least one point to stamp.');
      const project = S().project;
      await Promise.all(palette.map(a => loadArt(a)));
      if (S().project !== project) throw Error('The active map changed while loading stamp art.');
      const made = window.KrakenStamp.stampPoints({
        assetIds: palette.map(a => a.id),
        points: list,
        minScale: num(minScale, 'minScale'),
        maxScale: num(maxScale, 'maxScale'),
        randomRotation: !!randomRotation,
        rotation: Number(rotation) || 0,
        randomFlipX: !!randomFlipX,
        flipX: !!flipX,
        shadow: !!shadow,
        tint,
        seed,
        snap: !!snap,
        layer: ensureLayer(layer),
        strict: true,
      });
      return {placed: made.length, items: made.map(brief)};
    },
    // Art stamped on the map, as clicking it from the library does: at its own size on the grid unless told.
    async place(args) {
      const items = Array.isArray(args.items) ? args.items : [args], made = [];
      for (const it of items) await loadArt(art(it.art));
      S().snapshot();
      for (const it of items) {
        const a = art(it.art), n = natural(a), c = pt(it.at ?? [it.x, it.y], 'at'), scale = Number(it.scale) || 1;
        let w = it.width ? px(it.width) : n.w * scale, h = it.height ? pxY(it.height) : (it.width ? n.h * px(it.width) / n.w : n.h * scale);
        const o = {id: uid('obj'), assetId: a.id, name: String(it.name || a.name), x: c.x - w / 2, y: c.y - h / 2, width: w, height: h, rotation: Number(it.rotation) || 0, visible: true,
          ...(it.flipX ? {flipX: true} : {}), ...(it.flipY ? {flipY: true} : {}), ...(it.roof ? {roof: true} : {}),
          ...(it.shadow ? {shadow: true} : {}), ...(it.tint && /^#[0-9a-f]{6}$/i.test(it.tint) ? {tint: it.tint} : {}),
          layer: ensureLayer(it.layer || 'objects'), ...(it.opacity !== undefined ? {opacity: Math.max(0, Math.min(1, Number(it.opacity)))} : {})};
        S().project.objects.push(o);
        made.push(brief(o));
        if (it.light) made.at(-1).light = addLight(typeof it.light === 'object' ? it.light : {preset: it.light}, c).id;
      }
      done();
      return items.length === 1 && !Array.isArray(args.items) ? made[0] : {placed: made.length, items: made};
    },
    // A wall or curved/tapered path: with art, uses KrakenWallArt.bakeWall (Width, Smoothness, Grow/Shrink/Fade,
    // Flip Side, Sorting, Soft Shadow, optional LOS); without art, adds a Walls & doors LOS line.
    // A path or wall strip's points (and options) changed: Edit Points, done by the agent.
    async path({id, points, closed, widthScale, width, smoothness, transitionIn, transitionOut, flipSide, shadow, los}) {
      if (!id) throw Error('path needs the id of a path or wall art (map lists them).');
      const changes = Object.fromEntries(Object.entries({closed, widthScale: widthScale ?? width, smoothness, transitionIn, transitionOut, flipSide, shadow, los}).filter(([, v]) => v !== undefined));
      const made = await window.KrakenWallArt.reshapePath(id, pts(points), changes);
      return {art: brief(made.object), wall: made.wall?.id ?? null};
    },
    async wall({art: ref, points, closed = false, los, type = 'wall', flags, layer = 'walls', widthScale, width, smoothness, transitionIn, transitionOut, flipSide, sorting, shadow}) {
      const list = pts(points);
      if (list.length < 2) throw Error('A wall or path needs at least two points.');
      if (ref) {
        const a = art(ref);
        if (!window.KrakenWallArt.isWallArt(a)) throw Error(`${a.name} is not wall or path art: pick art the library marks wallArt (walls, cliffs, roads, coastlines, hedges, paths).`);
        const made = await window.KrakenWallArt.bakeWall(a.id, list, !!closed && list.length > 2, {
          ...(los !== undefined ? {los: !!los} : {}),
          layer: ensureLayer(layer),
          widthScale: widthScale ?? width,
          smoothness,
          transitionIn,
          transitionOut,
          flipSide,
          sorting,
          shadow,
        });
        return {art: brief(made.object), wall: made.wall?.id ?? null};
      }
      if (!window.KrakenLOS.TYPES[type] || type === 'razor') throw Error('type is one of ' + Object.keys(window.KrakenLOS.TYPES).filter(t => t !== 'razor').join(', ') + '.');
      const w = window.KrakenLOS.addShape(list, !!closed, {type, flags: flags ?? window.KrakenLOS.TYPES[type][1]});
      if (!w) throw Error('That wall is too short.');
      return {wall: w.id};
    },
    // Smart Water brush: paint or carve organic rivers/lakes/ponds/swamps/lava and auto-mask animated Water/Ocean weather.
    async water({points, shape = 'brush', radius = 1.5, action = 'add', preset, shallow, deep, tint, bubbles, bubbleSize, flowSpeed, drift, roughness, showBank, showRipples, weatherType, difficultTerrain, clear = false, replace = false}) {
      if (clear) {
        await window.KrakenWater.clearWater();
        return {cleared: true};
      }
      const list = pts(points);
      if (shape === 'poly' && list.length < 3) throw Error('Water polygon needs at least three points.');
      if (!list.length) throw Error('Water brush needs at least one point.');
      return await window.KrakenWater.paintWater({
        points: list,
        shape,
        radius: px(num(radius, 'radius')),
        action,
        preset,
        shallow,
        deep,
        tint,
        bubbles,
        bubbleSize,
        flowSpeed,
        drift,
        roughness,
        showBank,
        showRipples,
        weatherType,
        difficultTerrain,
        replace,
      });
    },
    // A door (or secret door, or window) across a gap in a wall line, from one end of the gap to the
    // other; walls running through the gap are cut there (the Razor). Door art is stamped on it unless art false.
    async door({from, to, kind = 'door', open = false, locked = false, art: ref, layer = 'doors'}) {
      const a = pt(from, 'from'), b = pt(to, 'to'), len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 1) throw Error('A door runs from one end of its gap to the other.');
      if (!['door', 'secret', 'window'].includes(kind)) throw Error('kind is door, secret or window.');
      const p = S().project, d = {x: (b.x - a.x) / len, y: (b.y - a.y) / len}, n = {x: -d.y, y: d.x}, reach = p.grid / 4;
      // Walls lying along the gap: cut at both ends, the piece inside goes.
      const along = w => {
        const count = w.points.length / 2, closed = w.flags?.includes('closed') && count > 2;
        for (let idx = 0; idx < count - (closed ? 0 : 1); idx++) {
          const i1 = idx * 2, i2 = ((idx + 1) % count) * 2;
          const p1 = {x: w.points[i1], y: w.points[i1 + 1]}, p2 = {x: w.points[i2], y: w.points[i2 + 1]};
          const off1 = Math.abs((p1.x - a.x) * n.x + (p1.y - a.y) * n.y), off2 = Math.abs((p2.x - a.x) * n.x + (p2.y - a.y) * n.y);
          const t1 = (p1.x - a.x) * d.x + (p1.y - a.y) * d.y, t2 = (p2.x - a.x) * d.x + (p2.y - a.y) * d.y;
          if (off1 < 1 && off2 < 1 && Math.max(t1, t2) > 1 && Math.min(t1, t2) < len - 1) return true;
        }
        return false;
      };
      if (p.walls.some(w => !['door', 'secret', 'window'].includes(w.type) && along(w))) {
        for (const e of [a, b]) window.KrakenLOS.razor([{x: e.x - n.x * reach, y: e.y - n.y * reach}, {x: e.x + n.x * reach, y: e.y + n.y * reach}]);
        const mid = (w) => { const q = {x: 0, y: 0}, c = w.points.length / 2; for (let i = 0; i < w.points.length; i += 2) { q.x += w.points[i] / c; q.y += w.points[i + 1] / c; } return q; };
        S().project.walls = S().project.walls.filter(w => { if (['door', 'secret', 'window'].includes(w.type) || !along(w)) return true;
          const m = mid(w), t = (m.x - a.x) * d.x + (m.y - a.y) * d.y; return !(w.points.length === 4 && t > 0 && t < len); });
      }
      const flags = [...window.KrakenLOS.TYPES[kind][1], ...(open ? ['open'] : []), ...(locked ? ['locked'] : [])];
      const w = window.KrakenLOS.addShape([a, b], false, {type: kind, flags, split: false});
      const out = {door: w.id, kind};
      const pick = ref === false || (ref === undefined && kind === 'secret') ? null : art(ref ?? (kind === 'window' ? 'Window' : 'Door, wooden'));
      if (pick) {
        await loadArt(pick);
        const nat = natural(pick), h = nat.h * len / nat.w, c = {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2};
        S().snapshot();
        const o = {id: uid('door'), assetId: pick.id, name: pick.name, x: c.x - len / 2, y: c.y - h / 2, width: len, height: h, rotation: Math.atan2(d.y, d.x) * 180 / Math.PI, visible: true, layer: ensureLayer(layer), doorId: w.id};
        S().project.objects.push(o);
        out.art = brief(o);
      }
      done();
      return out;
    },
    light(args) {
      const items = Array.isArray(args.items) ? args.items : [args];
      const made = items.map(f => addLight(f));
      return items.length === 1 && !Array.isArray(args.items) ? made[0] : {placed: made.length, lights: made.map(l => l.id)};
    },
    // Time of day: the Lights panel's outdoor light (night, dawn, sunlight, dusk, moonlight, custom; none to clear).
    ambient({preset, ...rest}) {
      const L = window.KrakenLighting, p = S().project;
      S().snapshot();
      if (!preset || preset === 'none') delete p.ambient;
      else { if (!L.AMBIENT[preset]) throw Error('preset is one of ' + Object.keys(L.AMBIENT).join(', ') + ' or none.'); p.ambient = L.normalizeAmbient({...L.AMBIENT[preset], ...rest, preset, shadows: rest.shadows ?? true}); }
      p.darkness = L.darkness(p);
      done();
      return {ambient: p.ambient ?? null, darkness: r2(p.darkness)};
    },
    // A weather effect (rain, snow, blizzard, myst (fog), clouds, water, ocean), over the whole map or only in areas.
    weather({type, settings = {}, areas, name, preset, tint, bubbles, bubbleSize, drift, dropSize}) {
      const W = window.KrakenWeather;
      if (!W.TYPES[type]) throw Error('type is one of ' + Object.keys(W.TYPES).join(', ') + '.');
      const wp = (type === 'water' || type === 'ocean') && preset ? W.resolveWaterPreset?.(preset) : null;
      if (preset && (type === 'water' || type === 'ocean') && !wp) {
        throw Error('preset is one of ' + Object.keys(W.WATER_PRESETS || {}).join(', ') + '.');
      }
      const presetSettings = wp ? {[type === 'ocean' ? 'OceanSpeed' : 'WaterSpeed']: wp.flowSpeed} : {};
      const clean = K.effectSettings(type, {...presetSettings, ...settings});
      W.add(type, {wholeMap: true});
      const p = S().project, e = p.effects.find(v => v.id === S().selected) || p.effects.at(-1);
      Object.assign(e, {
        settings: {...(e.settings || {}), ...clean},
        ...(name ? {name: String(name).slice(0, 60)} : wp ? {name: wp.label} : {}),
        ...(drift !== undefined ? {drift} : {}),
        ...(dropSize !== undefined ? {dropSize} : {}),
        ...(tint !== undefined ? {tint} : wp ? {tint: wp.tint} : {}),
        ...(bubbles !== undefined ? {bubbles} : wp ? {bubbles: wp.bubbles} : {}),
        ...(bubbleSize !== undefined ? {bubbleSize} : wp ? {bubbleSize: wp.bubbleSize} : {}),
      });
      let now = W.normalize(e, p.width, p.height);
      p.effects[p.effects.indexOf(e)] = now;
      if (Array.isArray(areas) && areas.length) {
        if (areas.some(area => !area.hide)) W.reset(now, 'none');
        for (const area of areas) {
          now = p.effects.find(v => v.id === now.id);
          const outline = area.rect ? rectPts(area.rect) : pts(area.polygon ?? area, 'areas');
          now = W.stroke(now, {op: area.hide ? 'hide' : 'show', shape: 'poly', points: outline.flatMap(v => [v.x, v.y])});
        }
      }
      done();
      return {effect: now.id, type, name: now.name, ...(now.tint ? {tint: now.tint} : {}), ...(now.bubbles ? {bubbles: now.bubbles} : {}), ...(now.bubbleSize ? {bubbleSize: now.bubbleSize} : {})};
    },
    region({kind = 'trap', points, rect, name, note, cost, to, trap}) {
      const outline = rect ? rectPts(rect) : pts(points);
      const r = window.KrakenRegions.add(outline.flatMap(v => [v.x, v.y]), {kind, name, note, cost, to, trap});
      return {region: r.id, kind: r.kind, name: r.name, ...(r.trap ? {trap: r.trap} : {})};
    },
    // A sound from the table's library looping at a point (the Sounds tool): radius in feet, volume 0..1.
    async sound({at, sound, radius, volume, name, on}) {
      const found = await window.KrakenSounds.find(sound), c = pt(at, 'at');
      const s = window.KrakenSounds.add({sound: found.id, name: name || found.name, x: c.x, y: c.y, ...(radius !== undefined ? {radius: num(radius, 'radius')} : {}),
        ...(volume !== undefined ? {volume: num(volume, 'volume')} : {}), ...(on === false ? {on: false} : {})});
      return soundView(s);
    },
    // Animated dungeon hazard / VFX prop (the Hazards tool): placed in squares, synced into project.vfxProps.
    hazard({kind = 'fire-wheel', at, to, name, radius, angle, speed, spokes, cycle, cycleSeconds, phase, palette, active, players}) {
      const c = pt(at, 'at');
      const end = Array.isArray(to) ? pt(to, 'to') : null;
      const g = Number(S().project.grid) || 70;
      const made = window.KrakenHazards.add({
        kind,
        x: c.x,
        y: c.y,
        ...(end ? {x2: end.x, y2: end.y} : {}),
        ...(name !== undefined ? {name} : {}),
        ...(radius !== undefined ? {radius: num(radius, 'radius') * g} : {}),
        ...(angle !== undefined ? {angle: num(angle, 'angle')} : {}),
        ...(speed !== undefined ? {speed: num(speed, 'speed')} : {}),
        ...(spokes !== undefined ? {spokes: num(spokes, 'spokes')} : {}),
        ...(cycle !== undefined ? {cycle: Boolean(cycle)} : {}),
        ...(cycleSeconds !== undefined ? {cycleSeconds: num(cycleSeconds, 'cycleSeconds')} : {}),
        ...(phase !== undefined ? {phase: num(phase, 'phase')} : {}),
        ...(palette !== undefined ? {palette} : {}),
        ...(active !== undefined ? {active: Boolean(active)} : {}),
        ...(players !== undefined ? {players: Boolean(players)} : {}),
      });
      if (!made) throw Error('Could not add hazard.');
      return {hazard: made.id, kind: made.kind, name: made.name, palette: made.palette, active: made.active, players: made.players};
    },
    // Change anything by id: art (at, size, rotation, opacity, layer, name, hidden), a light's settings,
    // a wall's type or flags (open, locked...), an effect's settings, a region's name or note, or a hazard's fields.
    async update({id, ...f}) {
      const p = S().project;
      const key = ['objects', 'walls', 'lights', 'effects', 'regions', 'sounds', 'vfxProps'].find(k => (p[k] || []).some(o => o.id === id));
      if (!key) throw Error(`Nothing on the map has id ${id}.`);
      const index = p[key].findIndex(v => v.id === id);
      const current = p[key][index];
      if (key === 'objects') {
        const next = structuredClone(p);
        const o = next.objects[index];
        const c = f.at ? pt(f.at) : {x: o.x + o.width / 2, y: o.y + o.height / 2};
        let nw = o.width, nh = o.height;
        if (f.size) { nw = px(num(f.size[0], 'size[0]')); nh = pxY(num(f.size[1], 'size[1]')); }
        if (f.scale !== undefined) { const sc = num(f.scale, 'scale'); if (sc <= 0) throw Error('scale must be positive.'); nw *= sc; nh *= sc; }
        if (nw < 1 || nh < 1) throw Error('size must be positive.');
        const nx = c.x - nw / 2, ny = c.y - nh / 2;
        if (f.at) {
          if (!window.KrakenRoomGeometry?.editRoomProperty(next, o, 'x', nx)) o.x = nx;
          if (!window.KrakenRoomGeometry?.editRoomProperty(next, o, 'y', ny)) o.y = ny;
        }
        if (f.size || f.scale !== undefined) {
          if (!window.KrakenRoomGeometry?.editRoomProperty(next, o, 'width', nw)) { o.width = nw; o.x = nx; }
          if (!window.KrakenRoomGeometry?.editRoomProperty(next, o, 'height', nh)) { o.height = nh; o.y = ny; }
        }
        if (f.rotation !== undefined) {
          const rot = num(f.rotation, 'rotation');
          if (!window.KrakenRoomGeometry?.editRoomProperty(next, o, 'rotation', rot)) o.rotation = rot;
        }
        if (f.opacity !== undefined) o.opacity = Math.max(0, Math.min(1, num(f.opacity, 'opacity')));
        if (f.flipX !== undefined) { if (f.flipX) o.flipX = true; else delete o.flipX; }
        if (f.flipY !== undefined) { if (f.flipY) o.flipY = true; else delete o.flipY; }
        if (f.roof !== undefined) { if (f.roof) o.roof = true; else delete o.roof; }
        if (f.shadow !== undefined) { if (f.shadow) o.shadow = true; else delete o.shadow; }
        if (f.tint !== undefined) { if (f.tint && /^#[0-9a-f]{6}$/i.test(f.tint)) o.tint = f.tint; else delete o.tint; }
        if (f.layer) o.layer = ensureLayer(f.layer);
        if (f.name) o.name = String(f.name);
        if (f.hidden !== undefined) o.visible = !f.hidden;
        S().validate(next);
        S().snapshot();
        Object.assign(p, next);
      } else if (key === 'lights') {
        const L = window.KrakenLighting;
        const at = f.at ? pt(f.at) : null;
        const candidate = {...structuredClone(current), ...lightFields(f), ...(at || {})};
        if (candidate.dim < candidate.bright) candidate.dim = candidate.bright;
        const normalized = L.normalizeLight(candidate);
        S().snapshot();
        p.lights[index] = normalized;
      } else if (key === 'walls') {
        const candidate = structuredClone(current);
        if (f.type) Object.assign(candidate, window.KrakenLOS.withWallType(candidate, f.type));
        for (const flag of ['open', 'locked', 'hidden']) if (f[flag] !== undefined) candidate.flags = f[flag] ? [...new Set([...candidate.flags, flag])] : candidate.flags.filter(v => v !== flag);
        if (f.points) candidate.points = pts(f.points).flatMap(v => [v.x, v.y]);
        const normalized = window.KrakenLOS.normalizeWall(candidate);
        S().snapshot();
        p.walls[index] = normalized;
      } else if (key === 'effects') {
        const candidate = structuredClone(current);
        const wp = (candidate.type === 'water' || candidate.type === 'ocean') && f.preset ? window.KrakenWeather.resolveWaterPreset?.(f.preset) : null;
        if (wp) {
          candidate.tint = wp.tint;
          candidate.bubbles = wp.bubbles;
          candidate.bubbleSize = wp.bubbleSize;
          const speedKey = candidate.type === 'ocean' ? 'OceanSpeed' : 'WaterSpeed';
          candidate.settings = {...candidate.settings, [speedKey]: wp.flowSpeed};
        }
        if (f.settings) candidate.settings = {...candidate.settings, ...K.effectSettings(candidate.type, f.settings)};
        if (f.name) candidate.name = String(f.name).slice(0, 60);
        if (f.hidden !== undefined) candidate.visible = !f.hidden;
        if (f.tint !== undefined) { if (f.tint) candidate.tint = f.tint; else delete candidate.tint; }
        if (f.bubbles !== undefined) candidate.bubbles = f.bubbles;
        if (f.bubbleSize !== undefined) candidate.bubbleSize = f.bubbleSize;
        if (f.drift !== undefined) candidate.drift = f.drift;
        if (f.dropSize !== undefined) candidate.dropSize = f.dropSize;
        const normalized = window.KrakenWeather.normalize(candidate, p.width, p.height);
        S().snapshot();
        p.effects[index] = normalized;
      } else if (key === 'sounds') {
        const patch = {};
        for (const k of ['name', 'radius', 'volume', 'on']) if (f[k] !== undefined) patch[k] = f[k];
        if (f.sound !== undefined) patch.sound = (await window.KrakenSounds.find(f.sound)).id;
        if (f.at) Object.assign(patch, pt(f.at));
        const normalized = window.KrakenSounds.normalize({...current, ...patch});
        S().snapshot();
        p.sounds[index] = normalized;
      } else if (key === 'vfxProps') {
        const g = Number(p.grid) || 70;
        const patch = {};
        for (const k of ['name', 'kind', 'angle', 'speed', 'spokes', 'cycle', 'cycleSeconds', 'phase', 'palette', 'active', 'players']) if (f[k] !== undefined) patch[k] = f[k];
        if (f.radius !== undefined) patch.radius = num(f.radius, 'radius') * g;
        if (f.at) Object.assign(patch, pt(f.at));
        if (Array.isArray(f.to)) { const end = pt(f.to, 'to'); patch.x2 = end.x; patch.y2 = end.y; }
        const normalized = window.KrakenHazards.normalize({...current, ...patch, id});
        S().snapshot();
        p.vfxProps[index] = normalized;
      } else {
        const patch = {...f};
        if (patch.points) patch.points = pts(patch.points, 'points').flatMap(v => [v.x, v.y]);
        const normalized = window.KrakenRegions.normalize({...current, ...patch});
        S().snapshot();
        p.regions[index] = normalized;
      }
      done();
      return {updated: id, kind: key};
    },
    remove({ids, id}) {
      const gone = new Set((ids || [id]).map(String)), p = S().project;
      S().snapshot();
      // Wall art takes its line-of-sight wall with it; a door takes its art.
      const groups = new Set(p.objects.filter(o => gone.has(o.id) && o.wallPath && o.groupId).map(o => o.groupId));
      for (const w of p.walls) if (w.groupId && groups.has(w.groupId)) gone.add(w.id);
      for (const o of p.objects) if (o.doorId && gone.has(o.doorId)) gone.add(o.id);
      let n = 0;
      for (const k of ['objects', 'walls', 'lights', 'effects', 'regions', 'sounds', 'vfxProps']) if (p[k]) { const before = p[k].length; p[k] = p[k].filter(o => !gone.has(o.id)); n += before - p[k].length; }
      done();
      return {removed: n};
    },
    undo() { document.querySelector('#undoBtn').click(); return summary(false); },
    redo() { document.querySelector('#redoBtn').click(); return summary(false); },
    map({detail = true}) { return summary(detail); },
    document() {
      return {revision:S().revision, tab:window.KrakenShell.active, project:structuredClone(S().project)};
    },
    replace_document({project, revision, tab}) {
      if (revision !== S().revision || tab !== window.KrakenShell.active) throw Error('Map changed. Read document before editing again.');
      S().replace(project);
      return summary(false);
    },
    async refresh_library() { await S().refreshAssets(); return {assets:S().assets.length}; },
    atlas({operation = 'list', id, state, name, elevation, a, b}) {
      const p = structuredClone(S().project), m = window.KrakenAtlasModel, atlas = m.ensure(p);
      const current = m.current(p);
      switch (operation) {
        case 'list': break;
        case 'add_floor': {
          const level = {id:uid('floor'), name:String(name || 'Upper floor').slice(0,80),
            elevation:elevation ?? Math.max(...atlas.levels.map(l => l.elevation)) + 10, states:[],
            base:{objects:[],walls:[],lights:[],effects:[],regions:[],background:p.background}};
          atlas.levels.push(level);
          m.switchView(p, level.id, null);
          break;
        }
        case 'add_state': {
          const item = {id:uid('state'), name:String(name || 'Encounter state').slice(0,80), patch:current.state ? m.diff(current.base,p) : null};
          current.states.push(item);
          m.switchView(p, current.id, item.id);
          break;
        }
        case 'switch': m.switchView(p, id || current.id, state || null); break;
        case 'link': {
          // A landing in squares on this map's grid ({level, at: [x, y]}), kept in map pixels.
          const end = (e, which) => {
            if (!e?.level || !Array.isArray(e.at)) throw Error(`${which} is {level, at: [x, y]}.`);
            return {level: String(e.level), ...pt(e.at, which)};
          };
          atlas.stairs.push({id:uid('stair'), name:String(name || 'Stairs').slice(0,80), a: end(a, 'a'), b: end(b, 'b')});
          break;
        }
        default: throw Error('Choose list, add_floor, add_state, switch or link.');
      }
      if (operation !== 'list') { m.validate(atlas); S().replace(p); }
      return {active:atlas.active, levels:atlas.levels.map(({id,name,elevation,state,states}) => ({id,name,elevation,state,states:states.map(({id,name})=>({id,name}))})), stairs:atlas.stairs};
    },
    // Open a map from Fantasy Grounds (import only): fgmaps lists the GM's campaigns and modules, or one's maps.
    async fgmaps({kind, key, all = false}) {
      const get = async url => { const r = await fetch(url), d = await r.json(); if (!r.ok) throw Error(d.error || r.status); return d; };
      if (!kind || !key) {
        const d = await get('/api/fg/sources');
        return {dataFolder: d.dataFolder, campaigns: d.campaigns, modules: d.modules, vaultPacks: d.vaultPacks};
      }
      return get(`/api/fg/maps?kind=${encodeURIComponent(kind)}&key=${encodeURIComponent(key)}&all=${all ? 1 : 0}`);
    },
    async fgopen({kind, key, file, path, n = 0}) {
      const r = await fetch('/api/fg/open', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({kind, key, file, path, n})});
      const data = await r.json();
      if (!r.ok) throw Error(data.error || 'Could not open that map.');
      data.assets.forEach(a => S().addAsset(a));
      S().openDocument(data.project);
      return {name: data.project.name, size: [r2(data.project.width / G().cell(data.project).w), r2(data.project.height / G().cell(data.project).h)], walls: data.project.walls.length, art: data.project.objects.length};
    },
    rehearse({id, route}) {
      const plan = route || S().project.rehearsals?.find(r => r.id === id);
      if (!plan) throw Error('Provide a saved route id or a rehearsal route.');
      return window.KrakenRehearsal.replay(S().project,plan);
    },
    sightline({from, to, doors = {}}) {
      return window.KrakenRehearsal.sightline(S().project,pt(from),pt(to),doors,true);
    },
    async export_data({target, all = false, grid = false, lighting = false, weather = false, ppi = null, quality = 0.9, brightness = 1, filter = 'none', crop = null, hiddenLayers = null, exportLayers = null}) {
      await S().loaded();
      if (target === 'portable') return {project:structuredClone(S().project)};
      if (['png', 'webp', 'jpeg'].includes(target)) {
        return {image: await S().flat({format: target, grid, lighting, weather, ppi, quality, brightness, filter, crop, hiddenLayers})};
      }
      if (target === 'uvtt') {
        const project = window.KrakenLayers.forExport(structuredClone(S().project));
        if (project.atlas) { project.name = window.KrakenAtlasModel.sceneName(project); delete project.atlas; }
        const image = await S().flat({format: 'webp', quality, grid, lighting, weather, ppi, brightness, filter, hiddenLayers});
        return {project, image, bakedLighting: !!lighting};
      }
      return window.MaelstromAtlasExport.prepare(target, all, undefined, {grid, lighting, weather, ppi, brightness, filter, hiddenLayers, exportLayers});
    },
    check,
    // A picture of the map at full size: picture (what Kraken shows: the art alone), editor (with the
    // walls, grid and the lighting preview, as the editor draws it) or play (the play test: a test token
    // at token, carrying light, seeing with vision, the map's darkness or darkness 0..1).
    async render({view = 'picture', grid = true, walls = true, lighting = true, token, party, light = 'torch', vision = 'normal', darkness}) {
      const s = S();
      if (view === 'picture') { await s.loaded(); return {image: await s.flat(), width: s.project.width, height: s.project.height}; }
      if (view === 'editor') return {image: await s.capture({grid, walls, lighting}), width: s.project.width, height: s.project.height};
      if (view !== 'play') throw Error('view is picture, editor or play.');
      const P = window.KrakenPlay, before = s.mode;
      const savedPlay = {light: P._state.light, vision: P._state.vision, darkness: P._state.darkness, showWalls: P._state.showWalls, manualDarkness: P._state.manualDarkness};
      if (before !== 'play') s.switchMode('play');
      try {
        // Characters on the map (as dragged in from the Party Sheet or the tracker): the last one is whose eyes the test uses.
        if (party !== undefined) {
          if (!Array.isArray(party)) throw Error('party is a list of {name, at}.');
          P._state.party = []; P._state.who = null;
          for (const c of party.slice(0, 40)) P.addCharacter(s.project, {name: c?.name, record: c?.record}, pt(c?.at, `${c?.name || 'A character'}'s place`));
        }
        if (token) P._state.token = pt(token, 'token');
        if (!P.LIGHTS[light]) throw Error('light is one of ' + Object.keys(P.LIGHTS).join(', ') + '.');
        if (!P.VISION[vision]) throw Error('vision is one of ' + Object.keys(P.VISION).join(', ') + '.');
        Object.assign(P._state, {light, vision, showWalls: false});
        if (darkness !== undefined) P._state.darkness = Math.max(0, Math.min(1, Number(darkness)));
        return {image: await s.capture({grid: !!grid, walls: false, lighting: false}), width: s.project.width, height: s.project.height,
          token: at(P._state.token.x, P._state.token.y), party: P._state.party.map(c => ({name: c.name, at: at(c.x, c.y), looking: c === P._state.who}))};
      } finally {
        Object.assign(P._state, savedPlay);
        if (before !== 'play') s.switchMode(before);
        else { P.renderPanel(); s.draw(); }
      }
    },
    // Map Maker's Save project (Open > Saved project finds it again).
    async save() { const saved = await window.KrakenBeta02.saveProject(true, true); return {project:saved.id, name:saved.name}; },
    // What export and Save to Kraken need: the project (hidden layers out) and its painted picture.
    async picture() {
      await S().loaded();
      return {project: window.KrakenLayers.forExport(S().validate(S().project)), image: await S().flat()};
    },
    // Save to Maelstrom, as the editor's button saves (kraken-save.js): every floor and encounter state its own
    // map, joined by their stairs, into the map Maelstrom named by token. fresh: a copy saved as new maps
    // (into a new scene), the open project's links to its floors' maps left as they are.
    async kraken_save({token, homeScene = null, fresh = false}) {
      if (!token) throw Error('Save to Maelstrom needs the map to save into.');
      await S().loaded();
      S().validate(S().project);
      const live = S().project, p = fresh ? structuredClone(live) : live;
      if (fresh) { delete p.krakenHome; delete p.krakenFloors; }
      return window.KrakenSave.save({project: p, M: window.KrakenAtlasModel, token, homeScene, homeKey: window.KrakenSave.viewKey(p),
        flat: options => S().flat(options), forExport: q => window.KrakenLayers?.forExport?.(q) || q});
    },
    // A picture as a new map, as the editor's Open > Map picture makes it (open-picture.js): locked on its own
    // layer, the grid grid px a square, else the size guessed from the picture (else 50, and gridKnown false).
    open_picture({asset, file = '', name, grid}) {
      if (!asset?.id || !(asset.width > 0) || !(asset.height > 0)) throw Error('Map Studio could not read that picture.');
      if (asset.width > 16384 || asset.height > 16384) throw Error(`That picture is ${asset.width} × ${asset.height} pixels; Map Studio edits maps up to 16384 pixels per side.`);
      const O = window.KrakenOpenPicture, guessed = grid ? 0 : O.guessGrid(asset.width, asset.height, String(file));
      S().addAsset(asset);
      window.KrakenShell?.newBlank();
      S().openDocument(O.pictureProject(S().blank(), {asset, name: name || O.nameOf(file), grid: grid || guessed || 50, snap: !!(grid || guessed)}));
      S().switchMode('view');
      return {...summary(false), gridKnown: !!(grid || guessed)};
    },
    async open({project, refresh = false}) {
      if (!project || typeof project !== 'object') throw Error('Give the project.');
      // Art the server registered for it (a portable project's, a Universal VTT map's picture): in the library first.
      if (refresh) await S().refreshAssets();
      S().openDocument(project);
      S().switchMode('view');
      return summary(false);
    },
    async projects() { const r = await fetch('/api/projects'); const d = await r.json(); return (d.projects || []).map(x => ({id: x.id, name: x.name, saved: x.savedAt || x.updated || null})); },
    async openDemo() { const r = await fetch('/api/demo'); const d = await r.json(); if (!r.ok) throw Error(d.error || 'No example map.'); await S().refreshAssets(); S().openDocument(d.project || d); S().switchMode('view'); return summary(false); },
    async openSaved({id}) { const r = await fetch('/api/projects/' + encodeURIComponent(id)); const d = await r.json(); if (!r.ok) throw Error(d.error || 'No such project.'); S().openDocument(d.project || d); S().switchMode('view'); return summary(false); },
    // The open maps (the tab bar): list them, switch to one (select: its index), close one (close: its index; discard drops unsaved changes).
    async tabs({select, close, discard = false}) {
      const sh = window.KrakenShell;
      if (select !== undefined) sh.selectTab(Number(select));
      if (close !== undefined) await sh.closeTab(Number(close), !!discard);
      return {active: sh?.active ?? 0, tabs: (sh?.tabs || []).map((t, i) => ({index: i, name: t.doc.project.name, dirty: !!t.doc.dirty}))};
    },
    // Grid & map size (and the Map settings fields): width and height in squares, the grid's size in pixels,
    // its offset, feet per square, the background, the name. Art, walls and lights stay where they are.
    // sizeY: a cell's height (width and height unlinked); linked true: square again. color, alpha (0-1),
    // show, style, units: the grid's look and measure.
    grid({width, height, size, sizeY, linked, offsetX, offsetY, distance, units, color, alpha, show, style, background, name}) {
      const p = S().project, next = JSON.parse(JSON.stringify(p)), G = size ? Math.round(num(size, 'size') * 100) / 100 : p.grid;
      if (size) next.grid = G;
      if (sizeY) next.gridY = Math.round(num(sizeY, 'sizeY') * 100) / 100;
      if (linked === true) next.gridY = null;
      const GY = Number(next.gridY) > 0 ? Number(next.gridY) : G;
      if (width) next.width = Math.round(num(width, 'width') * G);
      if (height) next.height = Math.round(num(height, 'height') * GY);
      if (units) next.gridUnits = String(units).slice(0, 12);
      if (color) next.gridColor = String(color);
      if (alpha !== undefined) next.gridAlpha = Math.min(1, Math.max(0, num(alpha, 'alpha')));
      if (show !== undefined) next.gridShow = show !== false;
      if (style) next.gridStyle = ['solid', 'dashed', 'dotted'].includes(style) ? style : 'solid';
      if (offsetX !== undefined || offsetY !== undefined) next.gridOffset = {x: Number(offsetX ?? p.gridOffset?.x ?? 0), y: Number(offsetY ?? p.gridOffset?.y ?? 0)};
      if (distance) next.gridDistance = num(distance, 'distance');
      if (background) next.background = String(background);
      if (name) next.name = String(name).slice(0, 120);
      S().replace(next);
      return summary(false);
    },
    // The Layers panel: a layer (its id or name) shown or hidden, locked or not, renamed, moved up or down,
    // or made the layer new art goes on; walls, lights, effects and regions groups shown or hidden.
    layer({id, name, hidden, locked, rename, move, active}) {
      const p = S().project, ref = id ?? name;
      if (!ref) throw Error('Provide a layer id or name.');
      window.KrakenLayers.ensure(p);
      S().snapshot();
      if (['walls', 'lights', 'effects', 'regions'].includes(String(ref)) && !p.layers.some(l => l.id === ref)) {
        if (hidden !== undefined) p.groups[ref].visible = !hidden;
      } else {
        const key = ensureLayer(ref), l = p.layers.find(v => v.id === key);
        if (hidden !== undefined) l.visible = !hidden;
        if (locked !== undefined) l.locked = !!locked;
        if (rename) l.name = String(rename).slice(0, 60);
        if (active) p.activeLayer = l.id;
        const i = p.layers.indexOf(l);
        if (move === 'up' && i < p.layers.length - 1) [p.layers[i], p.layers[i + 1]] = [p.layers[i + 1], p.layers[i]];
        if (move === 'down' && i > 0) [p.layers[i], p.layers[i - 1]] = [p.layers[i - 1], p.layers[i]];
      }
      done();
      return summary(false).layers;
    },
  };
  // render with region (a box in squares): that box in the picture's pixels too (crop), on the map's own grid.
  const renderMap = ACTIONS.render;
  ACTIONS.render = async args => {
    const made = await renderMap(args);
    const r = args.region;
    return r ? {...made, crop: G().box(S().project, {x: num(r.x, 'region.x'), y: num(r.y, 'region.y'), width: num(r.width, 'region.width'), height: num(r.height, 'region.height')})} : made;
  };
  const lightFields = f => {
    const out = {};
    for (const k of ['color', 'bright', 'dim', 'strength', 'falloff', 'dimFalloff', 'animation', 'speed', 'inverse', 'on']) if (f[k] !== undefined) out[k] = f[k];
    return out;
  };
  // A light at f.at in squares, or at a point in map pixels (on the art just placed).
  function addLight(f, onArt) {
    const L = window.KrakenLighting, c = onArt ?? pt(f.at ?? [f.x, f.y], 'at');
    if (f.preset && !L.LIGHTS[f.preset]) throw Error('preset is one of ' + Object.keys(L.LIGHTS).join(', ') + '.');
    const l = L.add(c.x, c.y, f.preset || 'torch');
    const p = S().project, i = p.lights.findIndex(v => v.id === l.id);
    const next = {...p.lights[i], ...lightFields(f)};
    if (next.dim < next.bright) next.dim = next.bright;
    p.lights[i] = L.normalizeLight(next);
    done();
    return {id: l.id, preset: p.lights[i].preset, bright: p.lights[i].bright, dim: p.lights[i].dim};
  }

  function run(action, args) {
    const job = queue.then(async () => {
      if (!S()) throw Error('Map Maker has not loaded.');
      if (!Object.hasOwn(ACTIONS, action)) throw Error(`Map Maker has no action ${action}.`);
      return ACTIONS[action](args && typeof args === 'object' ? args : {});
    });
    queue = job.catch(() => {});
    return job.then(value => ({ok: true, value}), error => ({ok: false, error: error?.message || String(error)}));
  }
  return {run, actions: Object.keys(ACTIONS)};
})();
