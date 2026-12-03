/* Smart Water brush: paint rivers, lakes, ponds, swamps, lava, or acid with live organic shorelines,
 * shallow-to-deep color depth, cartographic ripple contours, island carving, optional Difficult Terrain,
 * and automatic animated Water / Ocean Weather Effect masking (matching & exceeding Dungeondraft). */
window.KrakenWater = (() => {
  'use strict';
  const S = () => window.KrakenStudio;
  const K = () => window.KrakenEditorCore;
  const $ = s => document.querySelector(s);
  const uid = k => k + '-' + crypto.randomUUID();
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  const FALLBACK_PRESETS = {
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
  const PRESETS = window.KrakenWeather?.WATER_PRESETS || FALLBACK_PRESETS;
  const PRESET_ALIASES = {clear: 'shallow_pond', ocean: 'deep_ocean', swamp: 'scummy_swamp'};
  function resolvePresetKey(key) {
    const k = PRESET_ALIASES[key] || key;
    return PRESETS[k] ? k : null;
  }

  let cfg = {
    preset: 'shallow_pond',
    shallow: PRESETS.shallow_pond.shallow,
    deep: PRESETS.shallow_pond.deep,
    bank: PRESETS.shallow_pond.bank,
    ripple: PRESETS.shallow_pond.ripple,
    tint: PRESETS.shallow_pond.tint,
    mode: 'brush',       // 'brush' | 'poly'
    action: 'add',       // 'add' | 'erase'
    radius: 75,
    roughness: 0.45,
    showBank: true,
    showRipples: true,
    weatherType: PRESETS.shallow_pond.weather, // 'water' | 'ocean' | 'none'
    bubbles: PRESETS.shallow_pond.bubbles,     // 0..1 surface bubbling amount
    bubbleSize: PRESETS.shallow_pond.bubbleSize, // 0.4..2.5 bubble diameter multiplier
    flowSpeed: PRESETS.shallow_pond.flowSpeed, // 0.1..1.0 lively visible water motion
    drift: 90,                                 // flow direction in degrees (90 = south / downstream)
    difficultTerrain: false,
  };

  let gesture = null;  // {kind: 'brush', action, points, radius}
  let poly = null;     // {action, points, cursor}
  let cursor = null;
  let busy = false;
  let queuedRestyle = false;
  let lastPress = null;

  const on = () => S()?.mode === 'paint' && $('#paintTool')?.value === 'water';

  function parseHex(hex) {
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '');
    return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [100, 190, 200];
  }
  function mixHex(a, b, t) {
    const [r1, g1, b1] = parseHex(a), [r2, g2, b2] = parseHex(b);
    const k = Math.max(0, Math.min(1, t));
    const r = Math.round(r1 + (r2 - r1) * k), g = Math.round(g1 + (g2 - g1) * k), bl = Math.round(b1 + (b2 - b1) * k);
    return `rgb(${r},${g},${bl})`;
  }

  function tracePolys(ctx, polys, ox = 0, oy = 0) {
    ctx.beginPath();
    for (const q of polys) {
      for (let i = 0; i < q.length; i += 2) {
        const x = q[i] - ox, y = q[i + 1] - oy;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
    }
  }

  function roughenPolys(polys, roughness, seed) {
    if (!roughness || roughness <= 0.01) return polys;
    return polys.map((flat, idx) => {
      const pts = [];
      for (let i = 0; i < flat.length; i += 2) pts.push({x: flat[i], y: flat[i + 1]});
      const organic = K().organicPolygon(pts, {step: 16, roughness, amplitude: 11, seed: `${seed}-${idx}`});
      return organic.flatMap(v => [Math.round(v.x * 10) / 10, Math.round(v.y * 10) / 10]);
    });
  }

  // Render stylized multi-depth water body onto a tight bounding canvas (Dungeondraft visual style).
  function renderWaterCanvas(polys, style) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const q of polys) {
      for (let i = 0; i < q.length; i += 2) {
        minX = Math.min(minX, q[i]); maxX = Math.max(maxX, q[i]);
        minY = Math.min(minY, q[i + 1]); maxY = Math.max(maxY, q[i + 1]);
      }
    }
    const pad = 16;
    const left = Math.max(0, Math.floor(minX - pad));
    const top = Math.max(0, Math.floor(minY - pad));
    const right = Math.ceil(maxX + pad);
    const bottom = Math.ceil(maxY + pad);
    const w = Math.max(1, right - left), h = Math.max(1, bottom - top);
    const maxDim = 4096;
    const scale = Math.min(1, maxDim / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));

    const canvas = document.createElement('canvas');
    canvas.width = cw; canvas.height = ch;
    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate(-left, -top);

    // 1. Subtle outer shore darkening (wet bank rim)
    if (style.showBank) {
      ctx.save();
      tracePolys(ctx, polys);
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(0,0,0,0.28)';
      ctx.lineWidth = 10;
      ctx.stroke();
      ctx.restore();
    }

    // 2. Clip to water interior: deep core + stepped inward shallow-to-deep depth gradient
    ctx.save();
    tracePolys(ctx, polys);
    ctx.clip('evenodd');
    ctx.fillStyle = style.deep;
    ctx.fillRect(left, top, w, h);

    // Stepped concentric inward strokes from deep -> shallow so edges glow turquoise/shallow cleanly
    const bands = 9;
    const maxShelf = Math.max(48, Math.min(160, (S().project.grid || 50) * 1.9));
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (let i = 0; i < bands; i++) {
      const t = i / (bands - 1); // 0 = deepest wide band, 1 = brightest shoreline band
      ctx.strokeStyle = mixHex(style.deep, style.shallow, Math.pow(t, 0.85));
      ctx.globalAlpha = 0.22 + t * 0.62;
      ctx.lineWidth = Math.max(4, maxShelf * (1 - t * 0.88));
      tracePolys(ctx, polys);
      ctx.stroke();
    }

    // 3. Classic cartographic shoreline ripple contour lines
    if (style.showRipples) {
      ctx.globalAlpha = 0.34;
      ctx.strokeStyle = style.ripple;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([22, 12, 8, 10]);
      tracePolys(ctx, polys);
      ctx.stroke();

      ctx.globalAlpha = 0.22;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([14, 16, 26, 12]);
      ctx.save();
      ctx.strokeStyle = style.bank;
      ctx.lineWidth = 14;
      ctx.globalAlpha = 0.08;
      ctx.setLineDash([]);
      tracePolys(ctx, polys);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // 4. Crisp hand-inked dark bank edge
    if (style.showBank) {
      ctx.save();
      tracePolys(ctx, polys);
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.strokeStyle = style.bank;
      ctx.globalAlpha = 0.88;
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
    return {canvas, left, top, width: w, height: h};
  }

  function findWaterBody(p) {
    return p.objects.find(o => o.waterBody && o.waterMask);
  }

  function syncWeatherEffect(p, weatherType, waterMask, existingEffectId, style = cfg) {
    if (!weatherType || weatherType === 'none' || !window.KrakenWeather) return null;
    const fxList = p.effects || (p.effects = []);
    let fx = (existingEffectId && fxList.find(e => e.id === existingEffectId))
      || fxList.find(e => e.waterLinked && e.type === weatherType)
      || fxList.find(e => e.waterLinked);
    const clonedMask = JSON.parse(JSON.stringify(waterMask));
    const speed = Math.min(1, Math.max(0.05, Number(style.flowSpeed ?? cfg.flowSpeed) || 0.35));
    const drift = ((Math.round(Number(style.drift ?? cfg.drift) || 0) % 360) + 360) % 360;
    const tint = /^#[0-9a-f]{6}$/i.test(style.tint || '') ? style.tint : undefined;
    const bubbles = Math.max(0, Math.min(1, Number(style.bubbles ?? cfg.bubbles) || 0));
    const bubbleSize = Math.max(0.4, Math.min(2.5, Number(style.bubbleSize ?? cfg.bubbleSize) || 1));
    const presetLabel = PRESETS[style.preset]?.label || (weatherType === 'ocean' ? 'Ocean' : 'Water');
    const waterSettings = weatherType === 'ocean'
      ? {OceanSpeed: speed, OceanDistortion: 0.55, OceanSizeX: 0.45, OceanSizeY: 0.45}
      : {WaterSpeed: speed, WaterHorizontal: Math.min(1, speed * 0.85), WaterIntensity: 0.35, WaterDroplet: 0.55};
    if (!fx) {
      fx = window.KrakenWeather.normalize({
        id: uid('fx'),
        type: weatherType,
        name: `${presetLabel} (Water brush)`,
        mask: clonedMask,
        settings: waterSettings,
        drift,
        tint,
        bubbles,
        bubbleSize,
        previewOpacity: 0.5,
        waterLinked: true,
      }, p.width, p.height);
      fxList.push(fx);
    } else {
      const idx = fxList.indexOf(fx);
      window.KrakenWeatherGL?.forget?.(fx.id);
      const next = window.KrakenWeather.normalize({
        ...fx,
        type: weatherType,
        name: `${presetLabel} (Water brush)`,
        mask: clonedMask,
        settings: {...(fx.settings || {}), ...waterSettings},
        drift,
        tint,
        bubbles,
        bubbleSize,
        waterLinked: true,
      }, p.width, p.height);
      fxList[idx] = next;
      fx = next;
    }
    return fx.id;
  }

  // Push live tint / bubble / flow tweaks directly to the linked water weather effect without re-uploading the shoreline image.
  function syncLiveShader(commit = false) {
    const s = S(), p = s?.project;
    if (!p || !window.KrakenWeather) return;
    const body = findWaterBody(p);
    if (!body?.waterEffectId) return;
    const fxList = p.effects || [];
    const idx = fxList.findIndex(e => e.id === body.waterEffectId);
    if (idx < 0) return;
    const fx = fxList[idx];
    const speedKey = fx.type === 'ocean' ? 'OceanSpeed' : 'WaterSpeed';
    const nextSettings = {...(fx.settings || {}), [speedKey]: cfg.flowSpeed};
    if (fx.type === 'water') nextSettings.WaterHorizontal = Math.min(1, cfg.flowSpeed * 0.85);
    if (commit) s.snapshot();
    fxList[idx] = window.KrakenWeather.normalize({
      ...fx,
      tint: cfg.tint || undefined,
      bubbles: cfg.bubbles,
      bubbleSize: cfg.bubbleSize,
      drift: cfg.drift,
      settings: nextSettings,
    }, p.width, p.height);
    if (body.waterStyle) {
      body.waterStyle = {...body.waterStyle, tint: cfg.tint, bubbles: cfg.bubbles, bubbleSize: cfg.bubbleSize, flowSpeed: cfg.flowSpeed, drift: cfg.drift};
    }
    if (commit) s.save();
    s.draw();
  }

  function syncDifficultTerrain(p, polys, enabled, existingIds = []) {
    if (!window.KrakenRegions) return [];
    const list = p.regions || (p.regions = []);
    const oldSet = new Set(existingIds);
    for (let i = list.length - 1; i >= 0; i--) {
      if (oldSet.has(list[i].id) || list[i].waterLinked) list.splice(i, 1);
    }
    if (!enabled || !polys.length) return [];
    const made = [];
    polys.forEach((pts, idx) => {
      if (pts.length < 6) return;
      const r = window.KrakenRegions.normalize({
        id: uid('region'),
        kind: 'difficult',
        name: polys.length > 1 ? `Water ${idx + 1}` : 'Water',
        note: 'Wading / swimming through water (difficult terrain).',
        cost: 2,
        points: pts,
      });
      r.waterLinked = true;
      list.push(r);
      made.push(r.id);
    });
    return made;
  }

  // Shared core used by both interactive Water brush and MCP `water` action.
  async function paintWater(options = {}) {
    if (busy) {
      if (options.restyle) { queuedRestyle = true; return {queued: true}; }
      throw Error('Water brush is still updating.');
    }
    const s = S(), p = s.project;
    const resolvedOpt = options.preset ? resolvePresetKey(options.preset) : null;
    const presetKey = resolvedOpt || resolvePresetKey(cfg.preset) || 'shallow_pond';
    const preset = PRESETS[presetKey] || PRESETS.shallow_pond;
    const tintOpt = options.tint === '' || options.tint === null
      ? ''
      : (/^#[0-9a-f]{6}$/i.test(options.tint || '') ? options.tint : (resolvedOpt ? preset.tint : cfg.tint));
    const bubblesOpt = options.bubbles !== undefined
      ? Math.max(0, Math.min(1, Number(options.bubbles) || 0))
      : (resolvedOpt ? preset.bubbles : cfg.bubbles);
    const bubbleSizeOpt = options.bubbleSize !== undefined
      ? Math.max(0.4, Math.min(2.5, Number(options.bubbleSize) || 1))
      : (resolvedOpt ? preset.bubbleSize : cfg.bubbleSize);
    const style = {
      preset: presetKey,
      shallow: /^#[0-9a-f]{6}$/i.test(options.shallow || '') ? options.shallow : (resolvedOpt ? preset.shallow : cfg.shallow),
      deep: /^#[0-9a-f]{6}$/i.test(options.deep || '') ? options.deep : (resolvedOpt ? preset.deep : cfg.deep),
      bank: /^#[0-9a-f]{6}$/i.test(options.bank || '') ? options.bank : (resolvedOpt ? preset.bank : cfg.bank),
      ripple: /^#[0-9a-f]{6}$/i.test(options.ripple || '') ? options.ripple : (resolvedOpt ? preset.ripple : cfg.ripple),
      tint: tintOpt,
      bubbles: bubblesOpt,
      bubbleSize: bubbleSizeOpt,
      roughness: options.roughness !== undefined ? Math.max(0, Math.min(1, Number(options.roughness) || 0)) : cfg.roughness,
      showBank: options.showBank !== undefined ? !!options.showBank : cfg.showBank,
      showRipples: options.showRipples !== undefined ? !!options.showRipples : cfg.showRipples,
      weatherType: options.weatherType !== undefined ? options.weatherType : (resolvedOpt ? preset.weather : cfg.weatherType),
      flowSpeed: options.flowSpeed !== undefined ? Math.max(0.05, Math.min(1, Number(options.flowSpeed) || 0.35)) : (resolvedOpt ? preset.flowSpeed : cfg.flowSpeed),
      drift: options.drift !== undefined ? Number(options.drift) || 0 : cfg.drift,
      difficultTerrain: options.difficultTerrain !== undefined ? !!options.difficultTerrain : cfg.difficultTerrain,
    };

    const existing = findWaterBody(p);
    const waterMask = existing?.waterMask && !options.replace
      ? JSON.parse(JSON.stringify(existing.waterMask))
      : {base: 'none', ops: []};

    const action = options.action === 'erase' ? 'hide' : 'show';
    if (options.op) {
      waterMask.ops.push(options.op);
    } else if (options.shape === 'poly' && Array.isArray(options.points)) {
      const flat = options.points.flatMap(v => Array.isArray(v) ? [v[0], v[1]] : [v.x, v.y]);
      if (flat.length < 6) throw Error('Water polygon needs at least 3 corners.');
      waterMask.ops.push({op: action, shape: 'poly', points: flat});
    } else if (Array.isArray(options.points) && options.points.length) {
      const flat = options.points.flatMap(v => Array.isArray(v) ? [v[0], v[1]] : [v.x, v.y]);
      const radius = Math.max(8, Math.min(600, Number(options.radius) || cfg.radius));
      waterMask.ops.push({op: action, shape: 'brush', radius, points: flat});
    } else if (!options.restyle) {
      throw Error('Provide points for the water stroke or polygon.');
    }

    busy = true;
    try {
      const rawPolys = K().maskPolygons(waterMask, p.width, p.height) || [];
      const seed = existing?.waterSeed || uid('water');
      const finalPolys = roughenPolys(rawPolys, style.roughness, seed);

      if (!finalPolys.length) {
        s.snapshot();
        if (existing) p.objects = p.objects.filter(o => o.id !== existing.id);
        if (existing?.waterEffectId) {
          p.effects = p.effects.filter(e => e.id !== existing.waterEffectId);
          window.KrakenWeatherGL?.forget?.(existing.waterEffectId);
        }
        syncDifficultTerrain(p, [], false, existing?.waterRegionIds || []);
        s.save(); s.draw();
        return {cleared: true, polygons: 0};
      }

      const rendered = renderWaterCanvas(finalPolys, style);
      const blob = await new Promise(resolve => rendered.canvas.toBlob(resolve, 'image/webp', 0.92));
      const r = await fetch('/api/upload?internal=1&name=' + encodeURIComponent(`Water - ${preset.label}.webp`), {method: 'POST', body: blob});
      if (!r.ok) throw Error((await r.json()).error || 'Upload failed');
      const {asset} = await r.json();
      if (S().project !== p) throw Error('Active map changed while painting water.');

      s.addAsset(asset);
      s.snapshot();
      window.KrakenLayers?.ensure?.(p);
      const terrainLayer = p.layers.find(l => l.id === 'map')?.id || p.layers[0]?.id;

      // Sync linked animated Weather Effect using exact final polygons so water shimmers right up to the organic bank!
      const weatherMask = {base: 'none', ops: [{op: 'show', shape: 'paths', paths: finalPolys}]};
      let effectId = existing?.waterEffectId || null;
      if (style.weatherType && style.weatherType !== 'none') {
        effectId = syncWeatherEffect(p, style.weatherType, weatherMask, effectId, style);
      } else if (effectId) {
        p.effects = p.effects.filter(e => e.id !== effectId);
        window.KrakenWeatherGL?.forget?.(effectId);
        effectId = null;
      }

      const regionIds = syncDifficultTerrain(p, finalPolys, style.difficultTerrain, existing?.waterRegionIds || []);

      const obj = {
        id: existing?.id || uid('water'),
        assetId: asset.id,
        name: `Water · ${preset.label}`,
        x: rendered.left,
        y: rendered.top,
        width: rendered.width,
        height: rendered.height,
        rotation: 0,
        visible: true,
        locked: true,
        waterBody: true,
        waterSeed: seed,
        waterMask,
        waterStyle: style,
        waterEffectId: effectId,
        waterRegionIds: regionIds,
        ...(terrainLayer ? {layer: terrainLayer} : {}),
      };
      if (existing) {
        const idx = p.objects.indexOf(existing);
        if (idx >= 0) p.objects[idx] = obj; else p.objects.push(obj);
      } else {
        // Place right above any full-map terrainFill so water sits cleanly on top of grass/dirt, under props & rooms!
        const fillIdx = p.objects.findIndex(o => o.terrainFill);
        if (fillIdx >= 0) p.objects.splice(fillIdx + 1, 0, obj);
        else p.objects.push(obj);
      }
      s.save(); s.draw();
      return {
        id: obj.id,
        preset: style.preset,
        tint: style.tint || null,
        bubbles: style.bubbles,
        bubbleSize: style.bubbleSize,
        polygons: finalPolys.length,
        weatherEffectId: effectId,
        weatherType: style.weatherType,
        difficultRegions: regionIds.length,
      };
    } finally {
      busy = false;
      if (queuedRestyle) {
        queuedRestyle = false;
        paintWater({restyle: true}).catch(() => {});
      }
    }
  }

  async function clearWater() {
    const s = S(), p = s.project;
    const existing = findWaterBody(p);
    if (!existing) { s.toast('No painted water on this map.'); return; }
    s.snapshot();
    p.objects = p.objects.filter(o => o.id !== existing.id);
    if (existing.waterEffectId) {
      p.effects = p.effects.filter(e => e.id !== existing.waterEffectId);
      window.KrakenWeatherGL?.forget?.(existing.waterEffectId);
    }
    syncDifficultTerrain(p, [], false, existing.waterRegionIds || []);
    s.save(); s.draw();
    s.toast('Cleared painted water and its linked weather mask.');
  }

  // ---- Interactive pointer & keyboard handling --------------------------------
  function pointerDown(e) {
    if (!on() || e.button !== 0 || S().tool === 'pan') return false;
    if (busy) { S().toast('Finishing water update…'); return true; }
    const q = S().point(e);
    const effAction = e.shiftKey ? (cfg.action === 'add' ? 'erase' : 'add') : cfg.action;
    if (cfg.mode === 'brush') {
      gesture = {kind: 'brush', action: effAction, radius: cfg.radius, points: [q]};
      $('#mapCanvas').setPointerCapture(e.pointerId);
      S().draw();
      return true;
    }
    // Polygon mode
    const now = performance.now();
    const twice = lastPress && now - lastPress.t < 420 && Math.hypot(e.clientX - lastPress.x, e.clientY - lastPress.y) < 7;
    lastPress = twice ? null : {t: now, x: e.clientX, y: e.clientY};
    if (twice && poly && poly.points.length >= 3) {
      finishPoly();
      return true;
    }
    const pt = e.altKey ? q : {x: S().snap(q.x, 'x'), y: S().snap(q.y, 'y')};
    if (!poly) poly = {action: effAction, points: [pt], cursor: pt};
    else if (poly.points.length >= 3 && Math.hypot(pt.x - poly.points[0].x, pt.y - poly.points[0].y) < 12 / S().zoom) {
      finishPoly();
      return true;
    } else {
      poly.points.push(pt);
    }
    S().draw();
    return true;
  }

  function pointerMove(e) {
    if (!on()) {
      if (cursor) { cursor = null; S()?.draw?.(); }
      return false;
    }
    const q = S().point(e);
    cursor = q;
    if (gesture) {
      const prev = gesture.points.at(-1);
      if (Math.hypot(q.x - prev.x, q.y - prev.y) > Math.max(4, gesture.radius * 0.14)) {
        gesture.points.push(q);
      }
      S().draw();
      return true;
    }
    if (poly) {
      poly.cursor = e.altKey ? q : {x: S().snap(q.x, 'x'), y: S().snap(q.y, 'y')};
      S().draw();
      return true;
    }
    S().draw();
    return false;
  }

  function pointerUp() {
    if (!gesture) return false;
    const finished = gesture;
    gesture = null;
    S().draw();
    paintWater({action: finished.action, points: finished.points, radius: finished.radius})
      .catch(err => S().toast('Water failed: ' + err.message, true));
    return true;
  }

  function finishPoly() {
    const done = poly;
    poly = null;
    S().draw();
    if (!done || done.points.length < 3) return;
    paintWater({action: done.action, shape: 'poly', points: done.points})
      .catch(err => S().toast('Water failed: ' + err.message, true));
  }

  function keyDown(e) {
    if (!on()) return false;
    if (e.key === '[' || e.key === ']') {
      e.preventDefault();
      cfg.radius = Math.max(15, Math.min(400, cfg.radius + (e.key === ']' ? 15 : -15)));
      if ($('#waterRadius')) { $('#waterRadius').value = String(cfg.radius); $('#waterRadiusVal').textContent = `${cfg.radius * 2} px`; }
      S().draw();
      return true;
    }
    if (poly && e.key === 'Enter') { e.preventDefault(); finishPoly(); return true; }
    if ((poly || gesture) && e.key === 'Escape') { e.preventDefault(); poly = null; gesture = null; S().draw(); return true; }
    return false;
  }

  function draw(ctx, zoom) {
    if (!on()) return;
    const hint = $('#canvasHint');
    if (hint) {
      hint.textContent = cfg.mode === 'brush'
        ? `Water brush (${cfg.action === 'add' ? 'Paint' : 'Erase island'}) · Drag to paint · Shift swaps Paint/Erase · [ / ] brush size`
        : `Water polygon (${cfg.action === 'add' ? 'Paint' : 'Erase island'}) · Click corners · Double-click or Enter closes · Alt freehand · Esc cancels`;
    }
    ctx.save();
    if (gesture && gesture.points.length) {
      // Bright Dungeondraft-style yellow preview for painting water, coral red for carving islands
      ctx.strokeStyle = gesture.action === 'add' ? 'rgba(255, 224, 30, 0.78)' : 'rgba(255, 95, 85, 0.65)';
      ctx.lineWidth = gesture.radius * 2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      gesture.points.forEach((v, i) => i ? ctx.lineTo(v.x, v.y) : ctx.moveTo(v.x, v.y));
      if (gesture.points.length === 1) ctx.lineTo(gesture.points[0].x + 0.1, gesture.points[0].y);
      ctx.stroke();
    }
    if (poly && poly.points.length) {
      const pts = [...poly.points, poly.cursor];
      ctx.fillStyle = poly.action === 'add' ? 'rgba(255, 224, 30, 0.45)' : 'rgba(255, 95, 85, 0.35)';
      ctx.strokeStyle = poly.action === 'add' ? '#ffe01e' : '#ff5f55';
      ctx.lineWidth = 2 / zoom;
      ctx.setLineDash([6 / zoom, 4 / zoom]);
      ctx.beginPath();
      pts.forEach((v, i) => i ? ctx.lineTo(v.x, v.y) : ctx.moveTo(v.x, v.y));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (cfg.mode === 'brush' && cursor && !gesture) {
      ctx.strokeStyle = cfg.action === 'add' ? '#7be0dc' : '#ff6b5e';
      ctx.lineWidth = 1.6 / zoom;
      ctx.beginPath();
      ctx.arc(cursor.x, cursor.y, cfg.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function renderPanel() {
    const box = $('#waterOptions');
    if (!box) return;
    const presetOpts = Object.entries(PRESETS).map(([k, v]) =>
      `<option value="${k}" ${cfg.preset === k ? 'selected' : ''}>${esc(v.label)}</option>`).join('');
    box.innerHTML = `
      <div class="water-head">
        <div class="path-sort" role="group" aria-label="Water action">
          <button type="button" data-w-act="add" class="${cfg.action === 'add' ? 'on' : ''}">+ Paint water</button>
          <button type="button" data-w-act="erase" class="${cfg.action === 'erase' ? 'on' : ''}">− Carve island</button>
        </div>
        <div class="path-sort" role="group" aria-label="Water tool shape">
          <button type="button" data-w-mode="brush" class="${cfg.mode === 'brush' ? 'on' : ''}">Brush</button>
          <button type="button" data-w-mode="poly" class="${cfg.mode === 'poly' ? 'on' : ''}">Polygon</button>
        </div>
      </div>
      <label>Water type <select id="waterPreset">${presetOpts}</select></label>
      <div class="two">
        <label>Shallow <input id="waterShallow" type="color" value="${cfg.shallow}"></label>
        <label>Deep <input id="waterDeep" type="color" value="${cfg.deep}"></label>
      </div>
      <div style="display:flex;align-items:center;gap:6px">
        <label style="display:flex;align-items:center;gap:6px;flex:1;margin:0;font-size:12px">Surface tint
          <input id="waterTint" type="color" value="${cfg.tint || '#4da6be'}" style="flex:1;height:26px;padding:1px 2px">
        </label>
        <button type="button" id="waterTintReset" title="Use default untinted water shader">Default</button>
      </div>
      ${cfg.mode === 'brush'
        ? `<label class="fx-slider">Brush width <input id="waterRadius" type="range" min="15" max="400" step="5" value="${cfg.radius}"><span id="waterRadiusVal">${cfg.radius * 2} px</span></label>`
        : ''}
      <label class="fx-slider">Shore jaggedness <input id="waterRough" type="range" min="0" max="1" step="0.05" value="${cfg.roughness}"><span id="waterRoughVal">${Math.round(cfg.roughness * 100)}%</span></label>
      <label>Auto weather effect
        <select id="waterWeather">
          <option value="water" ${cfg.weatherType === 'water' ? 'selected' : ''}>Water (animated ripples)</option>
          <option value="ocean" ${cfg.weatherType === 'ocean' ? 'selected' : ''}>Ocean (rolling waves)</option>
          <option value="none" ${cfg.weatherType === 'none' ? 'selected' : ''}>None (painted only)</option>
        </select>
      </label>
      ${cfg.weatherType !== 'none' ? `
      <label class="fx-slider" title="Bubbles forming, swelling, and popping on the surface (hot springs, swamps, lava, acid)">Surface bubbles <input id="waterBubbles" type="range" min="0" max="100" step="5" value="${Math.round(cfg.bubbles * 100)}"><span id="waterBubblesVal">${Math.round(cfg.bubbles * 100)}%</span></label>
      ${cfg.bubbles > 0 ? `<label class="fx-slider" title="Diameter of surface bubbles and popping ripples">Bubble size <input id="waterBubbleSize" type="range" min="0.4" max="2.5" step="0.05" value="${cfg.bubbleSize}"><span id="waterBubbleSizeVal">${cfg.bubbleSize.toFixed(2).replace(/\.?0+$/, '')}×</span></label>` : ''}
      <label class="fx-slider">Flow speed <input id="waterSpeed" type="range" min="0.1" max="1" step="0.05" value="${cfg.flowSpeed}"><span id="waterSpeedVal">${Math.round(cfg.flowSpeed * 100)}%</span></label>
      <label class="fx-slider">Flow direction <input id="waterDrift" type="range" min="0" max="359" step="15" value="${cfg.drift}"><span id="waterDriftVal">${cfg.drift}°</span></label>
      ` : ''}
      <div class="path-toggles">
        <label class="play-check"><input id="waterBank" type="checkbox" ${cfg.showBank ? 'checked' : ''}> Shoreline bank</label>
        <label class="play-check"><input id="waterRipples" type="checkbox" ${cfg.showRipples ? 'checked' : ''}> Ripple lines</label>
        <label class="play-check" title="Automatically add a 2× Difficult Terrain region over the water for VTT movement"><input id="waterDiff" type="checkbox" ${cfg.difficultTerrain ? 'checked' : ''}> Difficult terrain (2×)</label>
      </div>
      <div class="water-actions">
        <button type="button" id="waterRestyleBtn" title="Apply updated colors/settings to existing water on this map">Apply style</button>
        <button type="button" id="waterClearBtn" class="danger-inline" title="Remove painted water and its linked weather mask">Clear water</button>
      </div>
      <p class="los-help" style="margin:2px 0 0">Automatically masks your water area as <b>Show</b> in Weather Effects so it shimmers, bubbles, and exports to FG, Foundry &amp; Maelstrom VTT.</p>`;

    box.querySelectorAll('[data-w-act]').forEach(b => b.onclick = () => { cfg.action = b.dataset.wAct; renderPanel(); S().draw(); });
    box.querySelectorAll('[data-w-mode]').forEach(b => b.onclick = () => { cfg.mode = b.dataset.wMode; poly = null; gesture = null; renderPanel(); S().draw(); });
    $('#waterPreset').onchange = e => {
      const key = e.target.value, p0 = PRESETS[key];
      if (!p0) return;
      cfg.preset = key;
      cfg.shallow = p0.shallow; cfg.deep = p0.deep; cfg.bank = p0.bank; cfg.ripple = p0.ripple;
      cfg.tint = p0.tint; cfg.weatherType = p0.weather;
      cfg.bubbles = p0.bubbles; cfg.bubbleSize = p0.bubbleSize; cfg.flowSpeed = p0.flowSpeed;
      renderPanel();
      if (findWaterBody(S().project)) {
        paintWater({restyle: true}).catch(err => S().toast(err.message, true));
      }
    };
    $('#waterShallow').onchange = e => { cfg.shallow = e.target.value; };
    $('#waterDeep').onchange = e => { cfg.deep = e.target.value; };
    $('#waterTint').oninput = e => { cfg.tint = e.target.value; syncLiveShader(false); };
    $('#waterTint').onchange = e => { cfg.tint = e.target.value; syncLiveShader(true); };
    $('#waterTintReset').onclick = () => { cfg.tint = ''; syncLiveShader(true); renderPanel(); };
    if ($('#waterRadius')) $('#waterRadius').oninput = e => { cfg.radius = Number(e.target.value); $('#waterRadiusVal').textContent = `${cfg.radius * 2} px`; S().draw(); };
    $('#waterRough').oninput = e => { cfg.roughness = Number(e.target.value); $('#waterRoughVal').textContent = `${Math.round(cfg.roughness * 100)}%`; };
    $('#waterWeather').onchange = e => { cfg.weatherType = e.target.value; renderPanel(); };
    if ($('#waterBubbles')) {
      $('#waterBubbles').oninput = e => { cfg.bubbles = Number(e.target.value) / 100; $('#waterBubblesVal').textContent = `${e.target.value}%`; syncLiveShader(false); };
      $('#waterBubbles').onchange = e => { cfg.bubbles = Number(e.target.value) / 100; syncLiveShader(true); renderPanel(); };
    }
    if ($('#waterBubbleSize')) {
      $('#waterBubbleSize').oninput = e => { cfg.bubbleSize = Number(e.target.value); $('#waterBubbleSizeVal').textContent = `${cfg.bubbleSize.toFixed(2).replace(/\.?0+$/, '')}×`; syncLiveShader(false); };
      $('#waterBubbleSize').onchange = e => { cfg.bubbleSize = Number(e.target.value); syncLiveShader(true); };
    }
    if ($('#waterSpeed')) {
      $('#waterSpeed').oninput = e => { cfg.flowSpeed = Number(e.target.value); $('#waterSpeedVal').textContent = `${Math.round(cfg.flowSpeed * 100)}%`; syncLiveShader(false); };
      $('#waterSpeed').onchange = e => { cfg.flowSpeed = Number(e.target.value); syncLiveShader(true); };
    }
    if ($('#waterDrift')) {
      $('#waterDrift').oninput = e => { cfg.drift = Number(e.target.value); $('#waterDriftVal').textContent = `${cfg.drift}°`; syncLiveShader(false); };
      $('#waterDrift').onchange = e => { cfg.drift = Number(e.target.value); syncLiveShader(true); };
    }
    $('#waterBank').onchange = e => { cfg.showBank = e.target.checked; };
    $('#waterRipples').onchange = e => { cfg.showRipples = e.target.checked; };
    $('#waterDiff').onchange = e => { cfg.difficultTerrain = e.target.checked; };
    $('#waterRestyleBtn').onclick = () => {
      if (!findWaterBody(S().project)) { S().toast('Paint some water on the map first.'); return; }
      paintWater({restyle: true}).then(() => S().toast('Updated water style and weather mask.')).catch(err => S().toast(err.message, true));
    };
    $('#waterClearBtn').onclick = clearWater;
  }

  function modeChanged() {
    gesture = null; poly = null; cursor = null;
    if (on()) renderPanel();
  }

  const canvas = $('#mapCanvas');
  canvas?.addEventListener('pointerleave', () => { if (cursor) { cursor = null; S()?.draw?.(); } });
  canvas?.addEventListener('pointercancel', () => { if (gesture) { gesture = null; S()?.draw?.(); } });
  $('#paintTool')?.addEventListener('change', () => { gesture = null; poly = null; if (on()) renderPanel(); S()?.draw?.(); });
  renderPanel();

  return {PRESETS, paintWater, clearWater, pointerDown, pointerMove, pointerUp, keyDown, draw, renderPanel, modeChanged};
})();
