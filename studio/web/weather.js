/* Weather effects, the Fantasy Grounds way: add an effect and it covers the whole
 * map; then paint where it shows and where it is hidden with a brush, a freehand
 * outline, a clicked shape or a box. Every effect is drawn on the map as you
 * work, with its own pattern, so you can see where it is.
 *
 * An effect is {id, type, name, settings, visible, previewOpacity,
 * mask: null (the whole map) | {base: 'all'|'none', ops: [...]},
 * polygons (what the mask comes to, as FG saves it), x, y, width, height (its box)}. */
window.KrakenWeather = (() => {
  'use strict';
  const S = () => window.KrakenStudio, K = () => window.KrakenEditorCore, $ = s => document.querySelector(s);
  // type -> label, colour, what it is
  const TYPES = {
    water: ['Water', '#4da6be', 'Rippling water: rivers, pools, flooded floors.'],
    ocean: ['Ocean', '#3a8fc0', 'Rolling waves on open water.'],
    clouds: ['Clouds', '#c9d6d4', 'Cloud shadows drifting over the land.'],
    myst: ['Fog', '#b8c4c2', 'Low mist or fog.'],
    snow: ['Snow', '#f2f8fb', 'Falling snow.'],
    rain: ['Rain', '#8fb0d8', 'Rain seen from above: splashes and ripples. Its Wind setting leans it.'],
    blizzard: ['Blizzard', '#ffffff', 'Driving snow and wind.'],
  };
  // Common RPG liquid presets shared with the Smart Water Brush (tint + depth colors + bubble behavior).
  const WATER_PRESETS = {
    shallow_pond:   {label: 'Shallow Pond',       tint: '#48b8b8', shallow: '#7be0dc', deep: '#1b7388', bank: '#0f2b30', ripple: '#c9f7f4', weather: 'water', bubbles: 0,    bubbleSize: 1.0,  flowSpeed: 0.35},
    deep_ocean:     {label: 'Deep Ocean',         tint: '#18649e', shallow: '#4eb7d9', deep: '#0c345e', bank: '#071b2e', ripple: '#a6e6fb', weather: 'ocean', bubbles: 0,    bubbleSize: 1.0,  flowSpeed: 0.55},
    clear_river:    {label: 'Clear River',        tint: '#3aa6c8', shallow: '#82e6eb', deep: '#1a688a', bank: '#122f3b', ripple: '#d9fbff', weather: 'water', bubbles: 0.12, bubbleSize: 0.75, flowSpeed: 0.75},
    scummy_swamp:   {label: 'Scummy Swamp',       tint: '#627d32', shallow: '#82994c', deep: '#29381d', bank: '#182112', ripple: '#b2c780', weather: 'water', bubbles: 0.45, bubbleSize: 1.15, flowSpeed: 0.20},
    muddy_river:    {label: 'Muddy River',        tint: '#7c6244', shallow: '#9e825f', deep: '#40301e', bank: '#241a10', ripple: '#cbb492', weather: 'water', bubbles: 0.10, bubbleSize: 0.90, flowSpeed: 0.45},
    glacial:        {label: 'Glacial / Icy',      tint: '#8cd6f0', shallow: '#c8f2ff', deep: '#387ba8', bank: '#193950', ripple: '#f0fbff', weather: 'water', bubbles: 0,    bubbleSize: 1.0,  flowSpeed: 0.25},
    boiling_spring: {label: 'Boiling Hot Spring', tint: '#3ec7c4', shallow: '#9ef2eb', deep: '#1c7c85', bank: '#2d3a3a', ripple: '#e6fffc', weather: 'water', bubbles: 0.85, bubbleSize: 1.10, flowSpeed: 0.60},
    lava:           {label: 'Molten Lava',        tint: '#ff5a14', shallow: '#ffbe42', deep: '#8f1709', bank: '#260b07', ripple: '#fff09c', weather: 'water', bubbles: 0.75, bubbleSize: 1.45, flowSpeed: 0.30},
    acid:           {label: 'Toxic Acid',         tint: '#84cc16', shallow: '#bef264', deep: '#365314', bank: '#1a2e05', ripple: '#ecfccb', weather: 'water', bubbles: 0.70, bubbleSize: 1.00, flowSpeed: 0.40},
    tar_pit:        {label: 'Tar / Oil Pit',      tint: '#2c2933', shallow: '#45414f', deep: '#121016', bank: '#08070a', ripple: '#6d677a', weather: 'water', bubbles: 0.50, bubbleSize: 1.55, flowSpeed: 0.15},
    blood:          {label: 'Blood Pool',         tint: '#991b1b', shallow: '#dc2626', deep: '#450a0a', bank: '#220505', ripple: '#fca5a5', weather: 'water', bubbles: 0.25, bubbleSize: 1.05, flowSpeed: 0.25},
    arcane:         {label: 'Arcane / Mana Pool', tint: '#9333ea', shallow: '#c084fc', deep: '#3b0764', bank: '#1e0536', ripple: '#f3e8ff', weather: 'water', bubbles: 0.55, bubbleSize: 0.90, flowSpeed: 0.45},
  };
  const WATER_PRESET_ALIASES = {clear: 'shallow_pond', ocean: 'deep_ocean', swamp: 'scummy_swamp'};
  function resolveWaterPreset(key) {
    const k = WATER_PRESET_ALIASES[key] || key;
    return WATER_PRESETS[k] ? {key: k, ...WATER_PRESETS[k]} : null;
  }
  const HEX = /^#[0-9a-f]{6}$/i;

  const TOOLS = {
    off: ['Off', 'Mask painting paused. Click an effect to select it, or pick Brush/Shape to paint again.'],
    brush: ['Brush', 'Drag on the map to paint with a round brush. [ and ] change its size.'],
    lasso: ['Freehand', 'Drag round an area to fill it.'],
    poly: ['Shape', 'Click each corner; double-click or Enter finishes, Esc cancels.'],
    rect: ['Box', 'Drag a box.'],
    room: ['Room', 'Click inside connected walls to mask the enclosed room.'],
    edit: ['Edit points', 'Drag a corner to reshape the area. Double-click an edge to add a corner; right-click a corner (or select it and press Delete) to remove it.'],
  };
  let paint = 'hide', tool = 'brush', radius = 60, gesture = null, cursor = null, shape = null;
  const active = () => S().mode === 'fx';
  const list = () => S().project.effects;
  const selected = () => list().find(e => e.id === S().selected) || null;
  const uid = () => 'fx-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const num = v => Number.isFinite(Number(v)) ? Number(v) : 0;
  const round = v => Math.round(v * 10) / 10;

  // ---- data -------------------------------------------------------------------
  const keyOf = m => m ? JSON.stringify(m) : 'all';
  function cleanOp(o) {
    if (!o || typeof o !== 'object') throw Error('Invalid mask stroke.');
    const op = o.op === 'show' ? 'show' : 'hide', shape = o.shape;
    if (!['brush', 'poly', 'rect', 'paths'].includes(shape)) throw Error('Unknown mask stroke.');
    const nums = a => (Array.isArray(a) ? a : []).slice(0, 40000).map(Number).filter(Number.isFinite).map(round);
    const out = {op, shape};
    if (shape === 'paths') {
      out.paths = (Array.isArray(o.paths) ? o.paths : []).slice(0, 2000).map(nums).filter(p => p.length >= 6 && p.length % 2 === 0);
      if (!out.paths.length) throw Error('A mask outline needs three corners.');
      return out;
    }
    out.points = nums(o.points);
    if (out.points.length % 2) out.points.pop();
    if (shape === 'rect' && out.points.length !== 4) throw Error('A mask box needs two corners.');
    if (shape === 'poly' && out.points.length < 6) throw Error('A mask shape needs three corners.');
    if (shape === 'brush') {
      if (out.points.length < 2) throw Error('A brush stroke needs a point.');
      out.radius = Math.min(2000, Math.max(1, num(o.radius) || 30));
    }
    return out;
  }
  // Check an effect and work out its outline (kept until its mask changes).
  function normalize(e, width, height) {
    const type = e.type;
    if (!TYPES[type]) throw Error('Unknown effect type.');
    const out = {...e, id: String(e.id || uid()), type, settings: K().effectSettings(type, e.settings)};
    out.name = String(e.name || TYPES[type][0]).slice(0, 60);
    // drift: the way it moves, in degrees (0 east, 90 south). Map Maker and Maelstrom VTT;
    // FG and Foundry have no direction for these (rain leans with its own Wind setting).
    if (type === 'rain' || e.drift === undefined || e.drift === null) delete out.drift;
    else out.drift = ((Math.round(num(e.drift)) % 360) + 360) % 360;
    // dropSize: rain's drops (and their rings), 0.25 to 3 times; Map Maker, its Foundry rain
    // and Maelstrom VTT. FG's rain has no such setting.
    const size = Number(e.dropSize);
    if (type !== 'rain' || e.dropSize == null || !Number.isFinite(size) || size === 1) delete out.dropSize;
    else out.dropSize = Math.round(Math.min(3, Math.max(0.25, size)) * 20) / 20;
    // Water / Ocean tint color & surface bubbles (forming, swelling, popping): optional top-level fields.
    if (type === 'water' || type === 'ocean') {
      if (typeof e.tint === 'string' && HEX.test(e.tint.trim())) out.tint = e.tint.trim().toLowerCase();
      else delete out.tint;
      const bub = Number(e.bubbles);
      if (e.bubbles == null || !Number.isFinite(bub) || bub <= 0) delete out.bubbles;
      else out.bubbles = Math.round(Math.min(1, Math.max(0, bub)) * 100) / 100;
      const bSize = Number(e.bubbleSize);
      if (!out.bubbles || e.bubbleSize == null || !Number.isFinite(bSize) || Math.abs(bSize - 1) < 0.001) delete out.bubbleSize;
      else out.bubbleSize = Math.round(Math.min(2.5, Math.max(0.4, bSize)) * 20) / 20;
    } else {
      delete out.tint; delete out.bubbles; delete out.bubbleSize;
    }
    if (e.visible === false) out.visible = false; else delete out.visible;
    if (!('mask' in e)) {
      // Older projects: a box, or the whole map when FG had no mask.
      const whole = e.fgWholeMap && ['x', 'y', 'width', 'height'].every((k, i) => Math.abs(num(e[k]) - e.fgWholeMap[i]) < 0.5);
      out.mask = whole ? null : {base: 'none', ops: [{op: 'show', shape: 'rect', points: [num(e.x), num(e.y), num(e.x) + num(e.width), num(e.y) + num(e.height)]}]};
    } else if (e.mask === null) out.mask = null;
    else {
      if (typeof e.mask !== 'object' || !Array.isArray(e.mask.ops || [])) throw Error('Invalid effect mask.');
      if ((e.mask.ops || []).length > 1000) throw Error('Too many strokes in an effect mask.');
      out.mask = {base: e.mask.base === 'all' ? 'all' : 'none', ops: (e.mask.ops || []).map(cleanOp)};
    }
    delete out.fgWholeMap;
    const key = keyOf(out.mask) + `@${width}x${height}`;
    if (e._maskKey !== key || !Array.isArray(e.polygons) && out.mask) {
      out.polygons = K().maskPolygons(out.mask, width, height);
    }
    out._maskKey = key;
    if (out.polygons === undefined) out.polygons = null;
    Object.assign(out, box(out, width, height));
    return out;
  }
  function box(e, width, height) {
    if (!e.polygons) return {x: 0, y: 0, width, height};
    const xs = e.polygons.flatMap(p => p.filter((_, i) => i % 2 === 0)), ys = e.polygons.flatMap(p => p.filter((_, i) => i % 2));
    if (!xs.length) return {x: 0, y: 0, width: 1, height: 1};
    const x = Math.min(...xs), y = Math.min(...ys);
    return {x, y, width: Math.max(1, Math.max(...xs) - x), height: Math.max(1, Math.max(...ys) - y)};
  }
  function refresh(e) {
    const p = S().project, i = list().findIndex(x => x.id === e.id);
    if (i >= 0) list()[i] = normalize(e, p.width, p.height);
    return list()[i];
  }

  // ---- editing ----------------------------------------------------------------
  function add(type, options = {}) {
    S().snapshot();
    const p = S().project, n = list().filter(e => e.type === type).length;
    // Water and Ocean default to an empty paint-where-you-want mask instead of flooding the whole map!
    const paintEmpty = options.wholeMap ? false : (type === 'water' || type === 'ocean');
    const e = normalize({
      id: uid(),
      type,
      name: TYPES[type][0] + (n ? ' ' + (n + 1) : ''),
      mask: paintEmpty ? {base: 'none', ops: []} : null,
      settings: {},
    }, p.width, p.height);
    list().push(e); S().selected = e.id;
    paint = paintEmpty ? 'show' : 'hide';
    tool = 'brush';
    S().save(); S().draw(); render(); hint();
    S().toast(paintEmpty
      ? `${TYPES[type][0]} ready: drag on the map to paint where it appears (or click Show everywhere).`
      : `${TYPES[type][0]} covers the whole map. Paint Erase where it should not be, or Hide everywhere and paint Show.`);
  }
  function stroke(e, op) {
    S().snapshot();
    const mask = e.mask ? {...e.mask, ops: [...e.mask.ops]} : {base: 'all', ops: []};
    mask.ops.push(op);
    const next = refresh({...e, mask});
    S().save(); S().draw(); render();
    return next;
  }
  function reset(e, base) {
    const cur = list().find(x => x.id === e.id) || e;
    S().snapshot();
    if (base === 'all') window.KrakenWeatherGL.forget(cur.id);
    refresh({...cur, mask: base === 'all' ? null : {base: 'none', ops: []}});
    paint = base === 'all' ? 'hide' : 'show';
    S().save(); S().draw(); render();
  }
  function undoStroke(e) {
    const cur = list().find(x => x.id === e.id) || e;
    if (!cur.mask?.ops.length) return;
    S().snapshot();
    const ops = cur.mask.ops.slice(0, -1);
    refresh({...cur, mask: cur.mask.base === 'all' && !ops.length ? null : {...cur.mask, ops}});
    S().save(); S().draw(); render();
  }
  function remove(id) {
    S().snapshot();
    S().project.effects = list().filter(e => e.id !== id);
    window.KrakenWeatherGL.forget(id);
    if (S().selected === id) S().selected = null;
    S().save(); S().draw(); render();
  }
  function setField(e, field, value) {
    setFields(e, {[field]: value});
  }
  function setFields(e, patch) {
    const cur = list().find(x => x.id === e.id);
    if (!cur) return;
    S().snapshot();
    refresh({...cur, ...patch});
    S().save(); S().draw();
  }
  function previewFields(e, patch) {
    const cur = list().find(x => x.id === e.id);
    if (!cur) return;
    refresh({...cur, ...patch});
    drawLive();
    if (software || S().mode === 'play') S().draw();
  }

  // ---- panel ------------------------------------------------------------------
  function coverage(e) {
    if (!e.polygons) return 'the whole map';
    if (!e.polygons.length) return 'nowhere yet';
    const p = S().project, area = Math.abs(e.polygons.reduce((a, q) => a + K().polyArea(q), 0));
    return `${Math.max(1, Math.round(100 * area / (p.width * p.height)))}% of the map`;
  }
  function render() {
    const box = $('#weatherPanel'); if (!box) return;
    // An effect added (or shown again) after the panel opened empty moves too.
    startAnimation();
    const e = selected();
    const kinds = Object.entries(TYPES).map(([id, t]) =>
      `<button class="los-type" data-fx-add="${id}" title="${esc(t[2])}"><i style="border-top:3px solid ${t[1]}"></i>${esc(t[0])}</button>`).join('');
    const rows = list().map(x => `<div class="fx-row ${e && x.id === e.id ? 'on' : ''}">
        <button class="fx-pick" data-fx-id="${esc(x.id)}" title="Select ${esc(x.name)}"><i style="background:${x.tint || TYPES[x.type][1]}"></i>${esc(x.name)}<small>${esc(coverage(x))}</small></button>
        <button class="fx-eye" data-fx-eye="${esc(x.id)}" title="${x.visible === false ? 'Show' : 'Hide'} in the editor and in exports" style="opacity:${x.visible === false ? .35 : 1}">👁</button>
        <button class="fx-del" data-fx-del="${esc(x.id)}" title="Delete ${esc(x.name)}">✕</button></div>`).join('');
    let edit = '';
    if (e) {
      const settings = [...K().FX_SETTINGS[e.type], K().FX_BLUR].map(([key, label, initial, max = 1]) => {
        const scale = 100 / max, v = Math.round((e.settings?.[key] ?? initial) * scale);
        return `<label class="fx-slider">${esc(label)}<input type="range" min="0" max="100" step="1" value="${v}" data-fx-set="${key}" data-fx-scale="${scale}"><span>${v}</span></label>`;
      }).join('');
      const isLiquid = e.type === 'water' || e.type === 'ocean';
      const liquidPresets = isLiquid ? Object.entries(WATER_PRESETS).map(([k, p0]) => {
        const match = e.tint && e.tint.toLowerCase() === p0.tint.toLowerCase() && Math.abs((e.bubbles ?? 0) - p0.bubbles) < 0.06;
        return `<option value="${k}" ${match ? 'selected' : ''}>${esc(p0.label)}</option>`;
      }).join('') : '';
      const bubPct = Math.round((e.bubbles ?? 0) * 100);
      const bubSz = Number(e.bubbleSize ?? 1);
      const liquidControls = isLiquid ? `
        <div class="fx-mask-title">Liquid color &amp; bubbles</div>
        <label class="fx-name">Preset
          <select id="fxWaterPreset">
            <option value="">Custom / Default</option>
            ${liquidPresets}
          </select>
        </label>
        <div style="display:flex;align-items:center;gap:6px;margin:4px 0 6px">
          <label style="display:flex;align-items:center;gap:6px;flex:1;margin:0;font-size:12px">Water tint
            <input id="fxTint" type="color" value="${e.tint || TYPES[e.type][1]}" style="flex:1;height:26px;padding:1px 2px">
          </label>
          <button type="button" class="los-action" id="fxTintClear" ${e.tint ? '' : 'disabled'} title="Reset to default water blue">Default</button>
        </div>
        <label class="fx-slider" title="Bubbles forming, swelling, and popping on the surface (hot springs, swamps, lava, acid).">Bubbles<input id="fxBubbles" type="range" min="0" max="100" step="5" value="${bubPct}"><span>${bubPct}%</span></label>
        ${bubPct > 0 ? `<label class="fx-slider" title="Diameter of surface bubbles and their popping ripples.">Bubble size<input id="fxBubbleSize" type="range" min="0.4" max="2.5" step="0.05" value="${bubSz}"><span>${bubSz.toFixed(2).replace(/\.?0+$/, '')}×</span></label>` : ''}
      ` : '';
      edit = `<div class="fx-edit">
        <div class="los-title">${esc(e.name)} <small>· ${esc(coverage(e))}</small></div>
        <label class="fx-name">Name <input id="fxName" value="${esc(e.name)}"></label>
        <div class="fx-mask-title">Mask painting</div>
        <div class="fx-paint">
          <button class="los-tool fx-show ${tool !== 'off' && paint === 'show' ? 'on' : ''}" data-fx-paint="show" title="Paint where the effect appears on the map.">+ Paint (Show)</button>
          <button class="los-tool fx-hide ${tool !== 'off' && paint === 'hide' ? 'on' : ''}" data-fx-paint="hide" title="Erase the effect from areas: roofs, rooms, dry land.">− Erase (Hide)</button>
        </div>
        <div class="los-tools">${Object.entries(TOOLS).map(([id, t]) =>
          `<button class="los-tool ${tool === id ? 'on' : ''}" data-fx-tool="${id}" title="${esc(t[1])}">${esc(t[0])}</button>`).join('')}</div>
        ${tool === 'brush' ? `<label class="fx-slider">Brush size<input id="fxRadius" type="range" min="5" max="400" step="5" value="${radius}"><span>${Math.round(radius * 2)} px</span></label>` : ''}
        <p class="los-help">${esc(TOOLS[tool][1])}${tool === 'off' ? '' : ` Hold Shift to ${paint === 'show' ? 'erase' : 'paint'} instead · Esc stops painting.`}</p>
        <div class="fx-actions">
          <button class="los-action" data-fx-reset="all" title="Cover the entire map with this effect.">Show everywhere</button>
          <button class="los-action" data-fx-reset="none" title="Clear the effect everywhere so you can paint where it shows.">Hide everywhere</button>
          <button class="los-action" id="fxUndoStroke" ${e.mask?.ops.length ? '' : 'disabled'} title="Take back the last stroke (Ctrl+Z undoes anything).">Undo stroke</button>
        </div>
        ${isLiquid ? `<button type="button" class="los-action" id="fxOpenWaterBrush" style="width:100%;margin-top:6px" title="Switch to the dedicated Water Brush for organic shorelines, shallow/deep depth, and island carving">Open Water Brush (with shorelines) →</button>` : ''}
        ${liquidControls}
        <div class="fx-mask-title">${esc(TYPES[e.type][0])} settings</div>
        ${settings}
        <button class="los-action" id="fxDefaults">Defaults</button>
        ${e.type === 'rain' ? `<label class="fx-slider" title="How big the drops and their rings are.">Drop size<input id="fxDropSize" type="range" min="0.25" max="3" step="0.05" value="${e.dropSize ?? 1}"><span>${e.dropSize ?? 1}x</span></label>` : `<div class="fx-mask-title">Drift direction</div>
        <div class="fx-drift">${[['↑', 270, 'North'], ['↗', 315, 'North-east'], ['→', 0, 'East'], ['↘', 45, 'South-east'], ['↓', 90, 'South'], ['↙', 135, 'South-west'], ['←', 180, 'West'], ['↖', 225, 'North-west']].map(([arrow, deg, name]) =>
          `<button class="los-tool ${(e.drift ?? 0) === deg ? 'on' : ''}" data-fx-drift="${deg}" title="Drifts towards the ${name.toLowerCase()}">${arrow}</button>`).join('')}</div>
        <label class="fx-slider">Degrees<input id="fxDrift" type="range" min="0" max="359" step="1" value="${e.drift ?? 0}"><span>${e.drift ?? 0}°</span></label>
        <p class="los-help">The way the effect drifts.</p>`}
        <label class="fx-check"><input id="fxAnimate" type="checkbox" ${animate ? 'checked' : ''}> Animate effects here</label>
        <label class="fx-slider" title="How strongly the editor tints it; not exported.">Preview strength<input id="fxPreview" type="range" min="10" max="100" step="5" value="${Math.round((e.previewOpacity ?? 0.45) * 100)}"><span>${Math.round((e.previewOpacity ?? 0.45) * 100)}%</span></label>
      </div>`;
    }
    box.innerHTML = `<div class="los-title">Weather effects</div>
      <p class="los-help">Add an effect: it covers the whole map. Then paint <b>Hide</b> where it should not be (or <b>Hide everywhere</b> and paint <b>Show</b>).</p>
      <div class="los-types fx-add">${kinds}</div>
      <div class="fx-list">${rows || '<p class="los-help">No effects on this map yet.</p>'}</div>${edit}`;
    box.querySelectorAll('[data-fx-add]').forEach(b => b.onclick = () => add(b.dataset.fxAdd));
    box.querySelectorAll('[data-fx-id]').forEach(b => b.onclick = () => { S().selected = b.dataset.fxId; S().draw(); render(); });
    box.querySelectorAll('[data-fx-eye]').forEach(b => b.onclick = () => { const x = list().find(v => v.id === b.dataset.fxEye); setField(x, 'visible', x.visible === false); render(); });
    box.querySelectorAll('[data-fx-del]').forEach(b => b.onclick = () => remove(b.dataset.fxDel));
    if (!e) return;
    box.querySelectorAll('[data-fx-paint]').forEach(b => b.onclick = () => { paint = b.dataset.fxPaint; if (tool === 'off') tool = 'brush'; render(); hint(); S().draw(); });
    box.querySelectorAll('[data-fx-tool]').forEach(b => b.onclick = () => { tool = b.dataset.fxTool; shape = null; render(); hint(); S().draw(); });
    if ($('#fxOpenWaterBrush')) {
      $('#fxOpenWaterBrush').onclick = () => {
        const sel = $('#paintTool');
        if (sel) { sel.value = 'water'; sel.dispatchEvent(new Event('change')); }
        S().switchMode('paint', false);
      };
    }
    box.querySelectorAll('[data-fx-reset]').forEach(b => b.onclick = () => { const cur = selected(); if (cur) reset(cur, b.dataset.fxReset); });
    $('#fxUndoStroke').onclick = () => { const cur = selected(); if (cur) undoStroke(cur); };
    $('#fxName').onchange = ev => { const cur = selected(); if (cur) { setField(cur, 'name', ev.target.value || TYPES[cur.type][0]); render(); } };
    if ($('#fxRadius')) $('#fxRadius').oninput = ev => { radius = Number(ev.target.value); ev.target.nextElementSibling.textContent = `${radius * 2} px`; };
    box.querySelectorAll('[data-fx-set]').forEach(input => {
      input.oninput = () => { input.nextElementSibling.textContent = input.value; };
      input.onchange = () => { const cur = selected(); if (cur) setField(cur, 'settings', {...cur.settings, [input.dataset.fxSet]: Number(input.value) / Number(input.dataset.fxScale)}); };
    });
    $('#fxDefaults').onclick = () => { const cur = selected(); if (cur) { setField(cur, 'settings', {}); render(); } };
    $('#fxPreview').oninput = ev => { ev.target.nextElementSibling.textContent = ev.target.value + '%'; };
    $('#fxPreview').onchange = ev => { const cur = selected(); if (cur) setField(cur, 'previewOpacity', Number(ev.target.value) / 100); };
    box.querySelectorAll('[data-fx-drift]').forEach(b => b.onclick = () => { const cur = selected(); if (cur) { setField(cur, 'drift', Number(b.dataset.fxDrift)); render(); } });
    if ($('#fxDropSize')) {
      $('#fxDropSize').oninput = ev => { ev.target.nextElementSibling.textContent = ev.target.value + 'x'; };
      $('#fxDropSize').onchange = ev => { const cur = selected(); if (cur) { setField(cur, 'dropSize', Number(ev.target.value)); render(); } };
    }
    if ($('#fxDrift')) {
      $('#fxDrift').oninput = ev => { ev.target.nextElementSibling.textContent = ev.target.value + '°'; };
      $('#fxDrift').onchange = ev => { const cur = selected(); if (cur) { setField(cur, 'drift', Number(ev.target.value)); render(); } };
    }
    if ($('#fxWaterPreset')) {
      $('#fxWaterPreset').onchange = ev => {
        const cur = selected(), p0 = WATER_PRESETS[ev.target.value];
        if (!cur || !p0) return;
        const speedKey = cur.type === 'ocean' ? 'OceanSpeed' : 'WaterSpeed';
        setFields(cur, {
          tint: p0.tint,
          bubbles: p0.bubbles,
          bubbleSize: p0.bubbleSize,
          settings: {...(cur.settings || {}), [speedKey]: p0.flowSpeed},
        });
        render();
      };
    }
    if ($('#fxTint')) {
      $('#fxTint').oninput = ev => { const cur = selected(); if (cur) previewFields(cur, {tint: ev.target.value}); };
      $('#fxTint').onchange = ev => { const cur = selected(); if (cur) { setField(cur, 'tint', ev.target.value); render(); } };
    }
    if ($('#fxTintClear')) {
      $('#fxTintClear').onclick = () => { const cur = selected(); if (cur) { setField(cur, 'tint', undefined); render(); } };
    }
    if ($('#fxBubbles')) {
      $('#fxBubbles').oninput = ev => {
        ev.target.nextElementSibling.textContent = ev.target.value + '%';
        const cur = selected();
        if (cur) previewFields(cur, {bubbles: Number(ev.target.value) / 100});
      };
      $('#fxBubbles').onchange = ev => { const cur = selected(); if (cur) { setField(cur, 'bubbles', Number(ev.target.value) / 100); render(); } };
    }
    if ($('#fxBubbleSize')) {
      $('#fxBubbleSize').oninput = ev => {
        ev.target.nextElementSibling.textContent = Number(ev.target.value).toFixed(2).replace(/\.?0+$/, '') + '×';
        const cur = selected();
        if (cur) previewFields(cur, {bubbleSize: Number(ev.target.value)});
      };
      $('#fxBubbleSize').onchange = ev => { const cur = selected(); if (cur) { setField(cur, 'bubbleSize', Number(ev.target.value)); render(); } };
    }
    $('#fxAnimate').onchange = ev => { animate = ev.target.checked; if (animate) startAnimation(); else S().draw(); };
  }
  function hint() {
    if (!active()) return;
    const e = selected();
    if (!e) { $('#canvasHint').textContent = 'Add a weather effect, or pick one from the list'; return; }
    if (tool === 'off') { $('#canvasHint').textContent = `${e.name}: Mask painting Off · Pick Brush/Shape on the right to paint`; return; }
    $('#canvasHint').textContent = `${paint === 'show' ? '+ Paint' : '− Erase'} ${e.name}: ${TOOLS[tool][1]}`;
  }

  // ---- pointer ----------------------------------------------------------------
  // Edit points: the area's own outlines, corner by corner. Editing turns the strokes
  // into those outlines (as FG keeps a mask), so later strokes add to or cut them.
  let edit = null, picked = null; // edit: {polys, drag: {pi, vi}} while dragging; picked: last corner touched
  const editable = e => e.polygons || [];
  function nearCorner(e, q) {
    const r = 9 / S().zoom; let best = null;
    editable(e).forEach((poly, pi) => { for (let vi = 0; vi < poly.length; vi += 2) { const d = Math.hypot(poly[vi] - q.x, poly[vi + 1] - q.y); if (d < r && (!best || d < best.d)) best = {pi, vi, d}; } });
    return best;
  }
  function nearEdge(e, q) {
    const r = 8 / S().zoom; let best = null;
    editable(e).forEach((poly, pi) => {
      for (let i = 0; i < poly.length; i += 2) {
        const j = (i + 2) % poly.length, ax = poly[i], ay = poly[i + 1], bx = poly[j], by = poly[j + 1], dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((q.x - ax) * dx + (q.y - ay) * dy) / l)), x = ax + t * dx, y = ay + t * dy, d = Math.hypot(q.x - x, q.y - y);
        if (d < r && (!best || d < best.d)) best = {pi, at: i + 2, x, y, d};
      }
    });
    return best;
  }
  function setOutlines(e, polys) {
    S().snapshot();
    const kept = polys.filter(p => p.length >= 6);
    refresh({...e, mask: {base: 'none', ops: kept.length ? [{op: 'show', shape: 'paths', paths: kept.map(p => p.map(v => Math.round(v * 10) / 10))}] : []}});
    S().save(); S().draw(); render();
  }
  function removeCorner(e, c) {
    const polys = editable(e).map(p => p.slice());
    polys[c.pi].splice(c.vi, 2);
    if (polys[c.pi].length < 6) polys.splice(c.pi, 1);
    picked = null; setOutlines(e, polys);
  }
  function editDown(ev, e, q) {
    if (!e.polygons) { S().toast('This effect covers the whole map: paint Hide or Hide everywhere first, then edit its corners.'); return true; }
    const twice = doublePress(ev), c = nearCorner(e, q);
    if (ev.button === 2 || ev.altKey) { if (c) removeCorner(e, c); return true; }
    if (c) { picked = c; edit = {polys: editable(e).map(p => p.slice()), drag: c}; $('#mapCanvas').setPointerCapture(ev.pointerId); S().draw(); return true; }
    const edge = nearEdge(e, q);
    if (edge && twice) {
      const polys = editable(e).map(p => p.slice());
      polys[edge.pi].splice(edge.at, 0, edge.x, edge.y);
      picked = {pi: edge.pi, vi: edge.at};
      setOutlines(e, polys);
    }
    return true;
  }
  // Pointer-down events carry no click count in Chrome: a second press soon after, close by, is a double-click.
  let lastPress = null;
  function doublePress(ev) {
    const now = performance.now(), hit = lastPress && now - lastPress.t < 450 && Math.hypot(ev.clientX - lastPress.x, ev.clientY - lastPress.y) < 6;
    lastPress = hit ? null : {t: now, x: ev.clientX, y: ev.clientY};
    return hit;
  }
  function opFor(e) { return (e.shiftKey ? (paint === 'show' ? 'hide' : 'show') : paint); }
  function pointerDown(ev) {
    if (!active() || S().tool === 'pan') return false;
    if (ev.button === 2 && tool === 'edit' && selected()) return editDown(ev, selected(), S().point(ev));
    if (ev.button !== 0) return false;
    const e = selected(), q = S().point(ev);
    if (!e || tool === 'off') {
      // click an effect on the map to pick it without painting any mask
      const hit = [...list()].reverse().find(x => x.visible !== false && (!x.polygons || K().inPolygons(x.polygons, q.x, q.y)));
      if (hit && hit.id !== S().selected) { S().selected = hit.id; S().draw(); render(); hint(); }
      return true;
    }
    if (tool === 'edit') return editDown(ev, e, q);
    if (tool === 'room') {
      const rooms = window.KrakenRooms, outlines = rooms.enclosureLoops(rooms.boundaries(S().project), q);
      if (outlines.length) {
        // The exact-path shortcut in maskPolygons preserves winding for the VTT export.
        const paths = outlines.map((loop, i) => {
          const flat = loop.flatMap(v => [v.x, v.y]);
          return (K().polyArea(flat) < 0) === (i === 0) ? flat : [...loop].reverse().flatMap(v => [v.x, v.y]);
        });
        stroke(e, {op: opFor(ev), shape: 'paths', paths});
      } else S().toast('No closed wall outline here. Use Shape or Freehand for open areas.');
      return true;
    }
    if (tool === 'poly') {
      if (doublePress(ev) && shape) { finishShape(); return true; }
      shape ||= {op: opFor(ev), points: []};
      shape.points.push(q); shape.cursor = q; S().draw();
      return true;
    }
    gesture = {op: opFor(ev), points: [q], start: q};
    $('#mapCanvas').setPointerCapture(ev.pointerId);
    S().draw();
    return true;
  }
  function pointerMove(ev) {
    if (!active()) return false;
    const q = S().point(ev);
    cursor = q;
    if (edit) {
      const {pi, vi} = edit.drag, p = S().project;
      edit.polys[pi][vi] = Math.max(0, Math.min(p.width, q.x)); edit.polys[pi][vi + 1] = Math.max(0, Math.min(p.height, q.y));
      S().draw(); return true;
    }
    if (tool === 'edit' && selected()) { S().draw(); return false; }
    if (gesture) {
      const last = gesture.points.at(-1), step = tool === 'brush' ? Math.max(2, radius / 4) : 3 / S().zoom;
      if (tool === 'rect') gesture.points = [gesture.start, q];
      else if (Math.hypot(q.x - last.x, q.y - last.y) >= step) gesture.points.push(q);
      S().draw(); return true;
    }
    if (shape) { shape.cursor = q; S().draw(); return true; }
    if (selected() && tool === 'brush') S().draw();
    return false;
  }
  function pointerUp() {
    if (edit) { const done = edit; edit = null; const e = selected(); if (e) setOutlines(e, done.polys); return true; }
    if (!gesture) return false;
    const g = gesture; gesture = null;
    const e = selected(); if (!e) return true;
    const flat = g.points.flatMap(q => [q.x, q.y]);
    if (tool === 'brush') stroke(e, {op: g.op, shape: 'brush', radius, points: flat});
    else if (tool === 'rect') {
      const [a, b] = [g.points[0], g.points.at(-1)];
      if (Math.abs(b.x - a.x) > 3 && Math.abs(b.y - a.y) > 3) stroke(e, {op: g.op, shape: 'rect', points: [a.x, a.y, b.x, b.y]});
      else S().draw();
    } else if (tool === 'lasso') {
      if (g.points.length >= 3 && Math.abs(K().polyArea(flat)) > 25) stroke(e, {op: g.op, shape: 'poly', points: flat}); else S().draw();
    }
    return true;
  }
  function finishShape() {
    const s = shape; shape = null;
    const e = selected();
    if (e && s && s.points.length >= 3 && Math.abs(K().polyArea(s.points.flatMap(q => [q.x, q.y]))) > 25) stroke(e, {op: s.op, shape: 'poly', points: s.points.flatMap(q => [q.x, q.y])});
    else S().draw();
  }
  function keyDown(ev) {
    if (!active() || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return false;
    if (shape && ev.key === 'Enter') { ev.preventDefault(); finishShape(); return true; }
    if (shape && ev.key === 'Escape') { shape = null; S().draw(); return true; }
    if (ev.key === 'Escape' && tool !== 'off') { tool = 'off'; render(); hint(); S().draw(); return true; }
    if (ev.key === '[' || ev.key === ']') { radius = Math.min(400, Math.max(5, radius + (ev.key === ']' ? 10 : -10))); render(); S().draw(); return true; }
    if (ev.key === 'Delete' && selected() && tool === 'edit' && picked && editable(selected())[picked.pi]) { ev.preventDefault(); removeCorner(selected(), picked); return true; }
    if (ev.key === 'Delete' && selected()) { ev.preventDefault(); remove(selected().id); return true; }
    return false;
  }

  // ---- drawing on the map -----------------------------------------------------
  // The effects move on the GPU (weatherGL.js), on their own canvas over the map: the
  // map itself is never redrawn for them. While Weather effects or Play is open they
  // move every frame; otherwise they are drawn once each time the map is.
  let animate = true, timer = 0, lastCost = 0;
  const clock = () => performance.now() / 1000;
  // GPU weather runs on its own overlay canvas at near-zero cost, so keep it alive in every edit mode (software fallback animates in Weather/Play).
  const moving = () => (!software || active() || S().mode === "play") && animate && !document.hidden && !window.KrakenLayers?.groupHidden?.("effects") && list().some(e => e.visible !== false);
  // How strong each effect is drawn: as players see it in Play and in stills; the preview opacity while editing.
  function alphaOf(e, full) {
    const sel = selected(), dim = active() && sel && e.id !== sel.id;
    return (dim ? 0.35 : 1) * (full || S().mode === "play" ? 1 : Math.min(1, (e.previewOpacity ?? 0.45) * 2.2));
  }
  // Software preview for browsers without a WebGL context.
  let software = false;
  const patterns = {}, TILE = {clouds: 512, myst: 512, water: 128, ocean: 128};
  const RAIN_FRAMES = 8;
  function tile(type, frame = 0) {
    const n = TILE[type] || 96, c = document.createElement('canvas'); c.width = c.height = n;
    const g = c.getContext('2d'), col = TYPES[type][1];
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    g.strokeStyle = g.fillStyle = col;
    // draw a shape at x, y and wrapped round the tile's edges, so the tile repeats without seams
    const wrap = (x, y, r, fn) => { for (const dx of [-n, 0, n]) for (const dy of [-n, 0, n]) if (x + dx > -r && x + dx < n + r && y + dy > -r && y + dy < n + r) fn(x + dx, y + dy); };
    if (type === 'water' || type === 'ocean') {
      g.lineWidth = type === 'ocean' ? 3 : 2;
      for (let y = 8; y < n; y += type === 'ocean' ? 26 : 16) { g.globalAlpha = 0.5 + rnd() * 0.5; g.beginPath(); for (let x = 0; x <= n; x += 4) g.lineTo(x, y + Math.sin(x / n * Math.PI * 4 + y) * 4); g.stroke(); }
    } else if (type === 'rain') {
      g.lineWidth = 1.5;
      for (let i = 0; i < 14; i++) {
        const x = rnd() * n, y = rnd() * n, phase = (rnd() + frame / RAIN_FRAMES) % 1, r = 1 + phase * 11;
        g.globalAlpha = Math.max(0, 0.95 * (1 - phase));
        wrap(x, y, r + 2, (px, py) => { g.beginPath(); g.ellipse(px, py, r, r * 0.8, 0, 0, 7); g.stroke(); if (phase < 0.15) { g.beginPath(); g.arc(px, py, 1.6, 0, 7); g.fill(); } });
      }
    } else if (type === 'snow' || type === 'blizzard') {
      for (let i = 0; i < (type === 'blizzard' ? 40 : 22); i++) { g.globalAlpha = 0.5 + rnd() * 0.5; const x = rnd() * n, y = rnd() * n, r = 1 + rnd() * 2.2; wrap(x, y, r, (px, py) => { g.beginPath(); g.arc(px, py, r, 0, 7); g.fill(); }); }
      if (type === 'blizzard') { g.lineWidth = 1; g.globalAlpha = 0.6; for (let i = 0; i < 8; i++) { const x = rnd() * n, y = rnd() * n; wrap(x, y, 20, (px, py) => { g.beginPath(); g.moveTo(px, py); g.lineTo(px + 18, py + 6); g.stroke(); }); } }
    } else {
      // clouds and fog: soft noise that repeats seamlessly (see noiseTile)
      const img = g.createImageData(n, n), d = img.data, cloud = type === 'clouds';
      const field = smooth(noiseTile(n, cloud ? 3 : 2, cloud ? 6 : 3, cloud ? 7 : 19), n, cloud ? 1 : 14);
      const dens = Math.max(0, Math.min(1, frame)); // clouds: CloudDensity; fog: its Amount
      for (let i = 0; i < n * n; i++) {
        const v = field[i];
        let alpha, rgb;
        if (cloud) {
          // scattered wisps: only the high parts of the noise, edges feathered
          const t = 0.73 - dens * 0.2;
          alpha = Math.max(0, Math.min(1, (v - t) / 0.25)) ** 1.4 * 0.75;
          rgb = [255, 255, 255];
        } else {
          // fog: a haze everywhere, thicker in slow banks, no shapes
          alpha = (0.2 + 0.6 * v) * (0.3 + 0.7 * dens);
          rgb = [214, 221, 224];
        }
        d.set([rgb[0], rgb[1], rgb[2], Math.round(alpha * 255)], i * 4);
      }
      g.putImageData(img, 0, 0);
    }
    return c;
  }
  // Blur a wrapping field (three box passes each way, near enough a Gaussian), then stretch it to 0..1.
  function smooth(f, n, r) {
    let a = f, b = new Float32Array(n * n);
    for (let pass = 0; pass < 3; pass++) for (const horizontal of [true, false]) {
      for (let line = 0; line < n; line++) {
        let sum = 0;
        const at = k => horizontal ? line * n + ((k % n) + n) % n : (((k % n) + n) % n) * n + line;
        for (let k = -r; k <= r; k++) sum += a[at(k)];
        for (let k = 0; k < n; k++) { b[at(k)] = sum / (2 * r + 1); sum += a[at(k + r + 1)] - a[at(k - r)]; }
      }
      [a, b] = [b, a];
    }
    let lo = Infinity, hi = -Infinity;
    for (const v of a) { if (v < lo) lo = v; if (v > hi) hi = v; }
    for (let i = 0; i < a.length; i++) a[i] = (a[i] - lo) / (hi - lo || 1);
    return a;
  }
  // Fractal value noise on an n x n tile that wraps at its edges (0..1).
  function noiseTile(n, base, octaves, seed) {
    const out = new Float32Array(n * n);
    let s0 = seed; const rnd = () => (s0 = (s0 * 16807) % 2147483647) / 2147483647;
    let amp = 1, total = 0;
    for (let o = 0, cells = base; o < octaves; o++, cells *= 2, amp *= 0.5) {
      // gradient (Perlin) noise: a random direction at each lattice point, so no grid crosses show
      const gx_ = new Float32Array(cells * cells), gy_ = new Float32Array(cells * cells);
      for (let i = 0; i < cells * cells; i++) { const a = rnd() * Math.PI * 2; gx_[i] = Math.cos(a); gy_[i] = Math.sin(a); }
      const step = n / cells, f = t => t * t * t * (t * (t * 6 - 15) + 10), shift = Math.floor(rnd() * n);
      const dot = (cx, cy, dx, dy) => { const i = (cy % cells) * cells + (cx % cells); return gx_[i] * dx + gy_[i] * dy; };
      for (let y = 0; y < n; y++) {
        const py = ((y + shift) % n) / step, y0 = Math.floor(py), fy = py - y0, ty = f(fy);
        for (let x = 0; x < n; x++) {
          const px = ((x + shift * 3) % n) / step, x0 = Math.floor(px), fx = px - x0, tx = f(fx);
          const a = dot(x0, y0, fx, fy), b = dot(x0 + 1, y0, fx - 1, fy), c = dot(x0, y0 + 1, fx, fy - 1), d = dot(x0 + 1, y0 + 1, fx - 1, fy - 1);
          out[y * n + x] += amp * (0.5 + 0.7 * ((a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty));
        }
      }
      total += amp;
    }
    for (let i = 0; i < out.length; i++) out[i] /= total;
    return out;
  }
  // Cloud shadows: the same wisps, dark grey-blue.
  function shadowPattern(ctx, dens, transparent) {
    const key = 'shadow' + dens + (transparent ? '-overlay' : '');
    if (patterns[key]) return patterns[key];
    const src = tile('clouds', dens), g = src.getContext('2d'), img = g.getImageData(0, 0, src.width, src.height), d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3];
      if (transparent) { d[i] = 8; d[i + 1] = 20; d[i + 2] = 34; d[i + 3] = a * 0.55; }
      else { d[i] = 255 - a * 0.55; d[i + 1] = 255 - a * 0.5; d[i + 2] = 255 - a * 0.4; d[i + 3] = 255; }
    }
    g.putImageData(img, 0, 0);
    return (patterns[key] = ctx.createPattern(src, 'repeat'));
  }
  function pattern(ctx, type, frame = 0) {
    const key = type + frame;
    return patterns[key] ||= ctx.createPattern(tile(type, frame), 'repeat');
  }
  // Movement: FG's own Speed setting, along the effect's drift (degrees: 0 east, 90 south; rain has no drift).
  const SPEED = {water: 'WaterSpeed', ocean: 'OceanSpeed', clouds: 'CloudSpeed', myst: 'MystSpeed', snow: 'SnowSpeed', rain: 'RainSpeed', blizzard: 'BlizzardSpeed'};
  function speedOf(e) {
    const key = SPEED[e.type], def = (K().FX_SETTINGS[e.type].find(s => s[0] === key) || [])[2] ?? 0.5;
    return Number(e.settings?.[key] ?? def);
  }
  function paintFor(ctx, e, grid, part) {
    const v = speedOf(e);
    if (e.type === 'rain') {
      const pat = pattern(ctx, 'rain', Math.floor(clock() * (1 + v * 4) * RAIN_FRAMES) % RAIN_FRAMES), k = Number(e.dropSize) || 1;
      pat.setTransform(new DOMMatrix().scaleSelf(k, k));
      return pat;
    }
    const soft = e.type === 'clouds' || e.type === 'myst';
    const dens = e.type === 'clouds' ? Number(e.settings?.CloudDensity ?? 0.75) : Number(e.settings?.MystFade ?? 0.75);
    const pat = part ? shadowPattern(ctx, Math.round(dens * 10) / 10, part === 'overlay') : pattern(ctx, e.type, soft ? Math.round(dens * 10) / 10 : 0), a = (Number(e.drift) || 0) * Math.PI / 180;
    const zoom = soft ? Math.max(1, grid / 50) * 1.6 : 1, n = (TILE[e.type] || 96) * zoom;
    const pace = {clouds: 60, myst: 25, water: 20, ocean: 30, snow: 50, blizzard: 140}[e.type] || 40, d = clock() * pace * (0.15 + v * 1.7);
    pat.setTransform(new DOMMatrix().translateSelf(((Math.cos(a) * d) % n + n) % n, ((Math.sin(a) * d) % n + n) % n).scaleSelf(zoom, zoom));
    return pat;
  }
  function drawSoftware(ctx, p, full, effects = list(), overlay = false) {
    ctx.save();
    for (const e of effects) {
      if (e.visible === false || e.polygons?.length === 0) continue;
      ctx.save();
      if (e.polygons) { trace(ctx, e.polygons); ctx.clip('evenodd'); }
      if (e.type === 'clouds') {
        const off = Number(e.settings?.CloudOffset ?? 0.25) * p.grid * 3;
        ctx.save();
        ctx.translate(off, off);
        ctx.globalCompositeOperation = overlay ? 'source-over' : 'multiply';
        ctx.globalAlpha = (overlay ? 1 : alphaOf(e, full)) * Number(e.settings?.CloudShadowDensity ?? 0.5);
        ctx.fillStyle = paintFor(ctx, e, p.grid, overlay ? 'overlay' : 'shadow');
        ctx.fillRect(-off, -off, p.width, p.height);
        ctx.restore();
      }
      ctx.globalAlpha = overlay ? 1 : alphaOf(e, full);
      if ((e.type === 'water' || e.type === 'ocean') && e.tint) {
        ctx.fillStyle = e.tint;
        ctx.globalAlpha = (overlay ? 1 : alphaOf(e, full)) * 0.42;
        ctx.fillRect(0, 0, p.width, p.height);
        ctx.globalAlpha = overlay ? 1 : alphaOf(e, full);
      }
      ctx.fillStyle = paintFor(ctx, e, p.grid);
      ctx.fillRect(0, 0, p.width, p.height);
      if ((e.type === 'water' || e.type === 'ocean') && e.bubbles > 0) {
        const g = Math.max(20, p.grid || 50), step = g * (e.bubbleSize || 1) * 1.1;
        const t = clock(), col = e.tint || TYPES[e.type][1];
        ctx.strokeStyle = '#ffffff'; ctx.fillStyle = col; ctx.lineWidth = 1.4;
        const x0 = Math.max(0, Math.floor((e.x || 0) / step) * step), y0 = Math.max(0, Math.floor((e.y || 0) / step) * step);
        const x1 = Math.min(p.width, (e.x || 0) + (e.width || p.width)), y1 = Math.min(p.height, (e.y || 0) + (e.height || p.height));
        for (let y = y0; y < y1; y += step) for (let x = x0; x < x1; x += step) {
          const h = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
          if (h > e.bubbles) continue;
          const phase = (t * (0.45 + e.bubbles * 0.5) + h * 9.7) % 1;
          const bx = x + ((h * 71) % 0.6 + 0.2) * step, by = y + ((h * 37) % 0.6 + 0.2) * step;
          const maxR = Math.max(3, g * 0.08 * (e.bubbleSize || 1));
          ctx.globalAlpha = (overlay ? 1 : alphaOf(e, full)) * (phase < 0.75 ? 0.75 : (1 - phase) * 3);
          ctx.beginPath(); ctx.arc(bx, by, maxR * (phase < 0.75 ? (0.2 + phase) : (0.95 + (phase - 0.75) * 2.2)), 0, Math.PI * 2);
          if (phase < 0.75) ctx.fill();
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    ctx.restore();
  }
  function shown() { return window.KrakenLayers?.groupHidden?.("effects") ? [] : list(); }
  function drawLive() {
    const t0 = performance.now(), d = S().getDocument();
    const fx = shown();
    if (!fx.some(e => e.visible !== false)) window.KrakenWeatherGL.clearLive();
    else software = !window.KrakenWeatherGL.drawLive(fx, S().project, d.view, clock(), e => alphaOf(e, false));
    lastCost = performance.now() - t0;
  }
  let lastPlayTick = 0;
  function tick() {
    if (!moving()) { timer = 0; return; }
    if (software || S().mode === 'play' || !!window.KrakenRehearsal?.eye) {
      const now = performance.now();
      if (now - lastPlayTick >= 48) { lastPlayTick = now; S().draw(); }
    } else drawLive();
    timer = requestAnimationFrame(tick);
  }
  function startAnimation() { if (!timer && moving()) timer = requestAnimationFrame(tick); }
  // Back from another window or tab: moving again.
  document.addEventListener?.("visibilitychange", () => { if (!document.hidden) startAnimation(); });
  function trace(ctx, polys) { ctx.beginPath(); for (const q of polys) { for (let i = 0; i < q.length; i += 2) ctx[i ? 'lineTo' : 'moveTo'](q[i], q[i + 1]); ctx.closePath(); } }
  // still: a capture or play-test frame (drawn directly into the map canvas so dynamic fog-of-war masks it);
  // else drawn on its own live WebGL canvas over the map, with only outlines and labels here.
  function draw(ctx, zoom, still = false) {
    const p = S().project;
    if (window.KrakenLayers?.groupHidden?.('effects')) { window.KrakenWeatherGL.clearLive(); return; }
    const playing = S().mode === 'play';
    if (still) {
      window.KrakenWeatherGL.clearLive();
      if (!window.KrakenWeatherGL.drawStill(ctx, list(), p, clock(), e => alphaOf(e, !playing))) drawSoftware(ctx, p, !playing);
      if (playing) startAnimation();
    } else {
      drawLive();
      if (software) drawSoftware(ctx, p, false);
      startAnimation();
    }
    // Play test shows the weather as players see it: no outlines, labels or shading.
    const whole = [[0, 0, p.width, 0, p.width, p.height, 0, p.height]], sel = selected();
    ctx.save();
    for (const e of list()) {
      if (e.visible === false) continue;
      const on = active() && sel && e.id === sel.id, dim = active() && sel && !on;
      const polys = e.polygons || whole, col = e.tint || TYPES[e.type]?.[1] || '#ccc';
      if (!polys.length || still) continue;
      trace(ctx, polys);
      ctx.globalAlpha = dim ? 0.4 : 1; ctx.strokeStyle = col; ctx.lineWidth = (on ? 2.5 : 1.5) / zoom; ctx.setLineDash(on ? [] : [8 / zoom, 5 / zoom]);
      if (e.polygons && !playing) ctx.stroke();
      ctx.setLineDash([]);
      if (!playing && (!active() || on || !sel)) {
        const b = e.polygons ? e : {x: 0, y: 0};
        ctx.globalAlpha = 1; ctx.font = `${Math.max(11, 13 / zoom)}px sans-serif`; ctx.lineWidth = 3 / zoom; ctx.strokeStyle = '#000'; ctx.fillStyle = '#fff';
        const label = `${e.name}${e.polygons ? '' : ' · whole map'}`, x = b.x + 8 / zoom, y = b.y + 18 / zoom;
        ctx.strokeText(label, x, y); ctx.fillText(label, x, y);
      }
    }
    if (still) { ctx.restore(); return; }
    // the selected effect: shade where it is hidden, so both sides of the mask are clear
    if (active() && sel && sel.visible !== false && tool !== 'off') {
      trace(ctx, [...whole, ...(sel.polygons || whole)]);
      ctx.globalAlpha = 0.28; ctx.fillStyle = '#000'; ctx.fill('evenodd');
    }
    // the stroke being drawn
    const show = op => op === 'show' ? '#5fd38a' : '#ff6b5e';
    ctx.globalAlpha = 0.5;
    if (gesture && sel) {
      const pts = gesture.points;
      ctx.strokeStyle = ctx.fillStyle = show(gesture.op);
      if (tool === 'brush') { ctx.lineWidth = radius * 2; ctx.lineCap = ctx.lineJoin = 'round'; ctx.beginPath(); pts.forEach((q, i) => ctx[i ? 'lineTo' : 'moveTo'](q.x, q.y)); if (pts.length === 1) ctx.lineTo(pts[0].x + 0.01, pts[0].y); ctx.stroke(); }
      else if (tool === 'rect') { const a = pts[0], b = pts.at(-1); ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y); }
      else { ctx.beginPath(); pts.forEach((q, i) => ctx[i ? 'lineTo' : 'moveTo'](q.x, q.y)); ctx.closePath(); ctx.fill(); }
    }
    if (shape) {
      ctx.globalAlpha = 0.9; ctx.strokeStyle = show(shape.op); ctx.lineWidth = 2 / zoom; ctx.setLineDash([6 / zoom, 4 / zoom]);
      ctx.beginPath(); [...shape.points, shape.cursor].forEach((q, i) => ctx[i ? 'lineTo' : 'moveTo'](q.x, q.y)); ctx.stroke(); ctx.setLineDash([]);
    }
    if (active() && sel && tool === 'edit') {
      const polys = edit ? edit.polys : editable(sel), hs = 5 / zoom, near = cursor && !edit ? nearCorner(sel, cursor) : null;
      ctx.globalAlpha = 1; ctx.lineWidth = 1.5 / zoom;
      if (edit) { trace(ctx, polys); ctx.strokeStyle = '#ffd25e'; ctx.setLineDash([6 / zoom, 4 / zoom]); ctx.stroke(); ctx.setLineDash([]); }
      polys.forEach((poly, pi) => { for (let vi = 0; vi < poly.length; vi += 2) {
        const hot = (near && near.pi === pi && near.vi === vi) || (edit && edit.drag.pi === pi && edit.drag.vi === vi) || (picked && picked.pi === pi && picked.vi === vi);
        ctx.fillStyle = hot ? '#ffd25e' : '#ffffff'; ctx.strokeStyle = '#1b1b1b';
        ctx.fillRect(poly[vi] - hs, poly[vi + 1] - hs, 2 * hs, 2 * hs); ctx.strokeRect(poly[vi] - hs, poly[vi + 1] - hs, 2 * hs, 2 * hs);
      } });
    }
    if (active() && sel && tool === 'brush' && cursor && !gesture) {
      ctx.globalAlpha = 0.9; ctx.strokeStyle = show(paint); ctx.lineWidth = 1.5 / zoom;
      ctx.beginPath(); ctx.arc(cursor.x, cursor.y, radius, 0, 7); ctx.stroke();
    }
    ctx.restore();
  }
  document.addEventListener?.('contextmenu', ev => { if (active() && tool === 'edit' && ev.target?.id === 'mapCanvas') ev.preventDefault(); });
  function modeChanged(mode) {
    gesture = shape = null; edit = null; picked = null;
    if (mode === 'fx') {
      if (!selected() && list().length) S().selected = list().at(-1).id;
      render(); hint(); startAnimation();
    }
    if (mode === 'play') startAnimation();
  }
  // The map moved in the view (a pan): the weather over it follows, unless it is moving anyway or composited under fog-of-war.
  const place = () => { if (!timer && S().mode !== 'play' && !window.KrakenRehearsal?.eye) drawLive(); };
  return {TYPES, WATER_PRESETS, resolveWaterPreset, normalize, get animating() { return !!timer; }, get drawCost() { return lastCost; }, pointerDown, pointerMove, pointerUp, keyDown, draw, place, modeChanged, render, add,
    drawSoftwareOverlay(ctx, p, effects) { drawSoftware(ctx, p, true, effects, true); },
    get paint() { return paint; }, set paint(v) { paint = v; }, get tool() { return tool; }, set tool(v) { tool = v; },
    get radius() { return radius; }, set radius(v) { radius = v; }, stroke, reset};
})();
