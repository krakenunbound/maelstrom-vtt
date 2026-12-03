/* Dungeondraft-style continuous & multi-asset randomized stamping.
 * Both canvas clicks and the MCP `stamp` tool share `stampPoints()`. */
((root, factory) => {
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.KrakenStamp = api;
})(globalThis, (root) => {
  'use strict';
  const S = () => root.KrakenStudio;
  const K = () => root.KrakenEditorCore;
  const $ = s => (typeof document !== 'undefined' ? document.querySelector(s) : null);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const uid = () => 'obj-' + (globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2, 10));

  const palette = []; // ordered list of asset IDs in the stamp set
  let cfg = {
    minScale: 100,
    maxScale: 100,
    randomScale: false,
    randomRotation: false,
    randomFlipX: false,
    shadow: false,
    rotation: 0,
    flipX: false,
    scale: 100,
    userTouchedVariety: false,
  };
  let nextPreview = null; // {assetId, scale, rotation, flipX}
  let cursor = null;      // {x, y} in map px

  function clampScale(v, fallback = 100) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(400, Math.max(10, Math.round(n))) : fallback;
  }
  function normalizedRange(minPct, maxPct, randomScale) {
    if (!randomScale) {
      const s = clampScale(cfg.scale, 100) / 100;
      return [s, s];
    }
    const lo = clampScale(minPct, 80);
    const hi = clampScale(maxPct, 120);
    return [Math.min(lo, hi) / 100, Math.max(lo, hi) / 100];
  }
  function pickStampSpec(assetIds, options, rng) {
    const pick = rng || Math.random;
    const assetId = assetIds[Math.floor(pick() * assetIds.length) % assetIds.length];
    const minS = options.minScale ?? 1;
    const maxS = options.maxScale ?? minS;
    const lo = Math.min(minS, maxS), hi = Math.max(minS, maxS);
    const scale = lo === hi ? lo : lo + pick() * (hi - lo);
    const rotation = options.randomRotation
      ? Math.round((pick() * 360 - 180) * 10) / 10
      : (Number(options.rotation) || 0);
    const flipX = options.randomFlipX ? pick() >= 0.5 : !!options.flipX;
    return {assetId, scale, rotation, flipX};
  }

  function isActive() {
    const s = S();
    if (!s || s.mode !== 'paint') return false;
    const tool = $('#paintTool')?.value || 'stamp';
    return tool === 'stamp' && palette.length > 0;
  }

  function rollNext() {
    if (!palette.length) { nextPreview = null; return null; }
    const [minScale, maxScale] = normalizedRange(cfg.minScale, cfg.maxScale, cfg.randomScale);
    nextPreview = pickStampSpec(palette, {
      minScale,
      maxScale,
      randomRotation: cfg.randomRotation,
      rotation: cfg.rotation,
      randomFlipX: cfg.randomFlipX,
      flipX: cfg.flipX,
    });
    S()?.image?.(nextPreview.assetId);
    return nextPreview;
  }

  function setPalette(ids, {multi = false} = {}) {
    const list = (Array.isArray(ids) ? ids : [ids]).filter(Boolean);
    if (!multi) {
      palette.length = 0;
      for (const id of list) if (!palette.includes(id)) palette.push(id);
    } else {
      for (const id of list) {
        const i = palette.indexOf(id);
        if (i >= 0) {
          if (palette.length > 1) palette.splice(i, 1);
        } else {
          palette.push(id);
        }
      }
      // Natural Dungeondraft-style variety automatically activates when building a multi-asset stamp set.
      if (palette.length >= 2 && !cfg.userTouchedVariety) {
        cfg.randomScale = true;
        cfg.minScale = 80;
        cfg.maxScale = 120;
        cfg.randomRotation = true;
      }
    }
    const s = S();
    if (s) s.asset = palette[0] || null;
    for (const id of palette) s?.image?.(id);
    rollNext();
    renderPanel();
    s?.showAssets?.();
    s?.draw?.();
  }

  function toggleAsset(id) {
    if (!id) return false;
    setPalette([id], {multi: true});
    return true;
  }

  function clear() {
    palette.length = 0;
    nextPreview = null;
    cursor = null;
    const hint = $('#canvasHint');
    if (hint && S()?.mode === 'paint') {
      hint.textContent = 'Pick artwork in the bottom tray · Click to stamp (Ctrl+click art to multi-select)';
    }
    renderPanel();
  }

  function ensureLayer(p) {
    if (!root.KrakenLayers) return undefined;
    root.KrakenLayers.ensure(p);
    const editable = p.layers.filter(l => l.visible !== false && !l.locked);
    let layer = editable.find(l => l.id === p.activeLayer) || editable.at(-1);
    if (!layer) {
      layer = {id: 'layer-' + Math.random().toString(36).slice(2, 8), name: 'Artwork', visible: true, locked: false};
      p.layers.push(layer);
    }
    p.activeLayer = layer.id;
    return layer.id;
  }

  // Shared stamping core used by both canvas clicks and the MCP `stamp` tool.
  function stampPoints({
    assetIds,
    points,
    minScale = 1,
    maxScale = 1,
    randomRotation = false,
    rotation = 0,
    randomFlipX = false,
    flipX = false,
    shadow = false,
    tint = null,
    seed = null,
    layer = null,
    snap = false,
    forcedSpec = null,
    strict = false,
  }) {
    const s = S(), p = s.project;
    const ids = (Array.isArray(assetIds) ? assetIds : [assetIds]).filter(Boolean);
    if (!ids.length) throw Error('Choose at least one artwork piece to stamp.');
    if (!Array.isArray(points) || !points.length) throw Error('Provide at least one point to stamp.');
    if (p.objects.length + points.length > 5000) {
      if (strict) throw Error('Too many artwork objects.');
      s.toast?.('Too many artwork objects.', true);
      return [];
    }
    const lo = Math.min(Number(minScale) || 1, Number(maxScale) || 1);
    const hi = Math.max(Number(minScale) || 1, Number(maxScale) || 1);
    if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo <= 0 || hi > 10) {
      throw Error('Stamp scale must be between 0.1 and 10.');
    }
    const rng = seed !== null && seed !== undefined && K()?.seededRandom
      ? K().seededRandom('stamp-' + String(seed))
      : Math.random;
    const targetLayer = layer || ensureLayer(p);
    const created = [];
    s.snapshot();
    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      const spec = (forcedSpec && i === 0)
        ? forcedSpec
        : pickStampSpec(ids, {minScale: lo, maxScale: hi, randomRotation, rotation, randomFlipX, flipX}, rng);
      const art = s.assets.find(a => a.id === spec.assetId);
      if (!art) throw Error('Unknown artwork ' + spec.assetId);
      const base = s.artworkSize(art);
      const width = Math.max(1, Math.round(base.w * spec.scale * 100) / 100);
      const height = Math.max(1, Math.round(base.h * spec.scale * 100) / 100);
      const cx = snap ? s.snap(pt.x, 'x') : pt.x;
      const cy = snap ? s.snap(pt.y, 'y') : pt.y;
      const obj = {
        id: uid(),
        assetId: art.id,
        name: art.name || 'Artwork',
        x: Math.round((cx - width / 2) * 100) / 100,
        y: Math.round((cy - height / 2) * 100) / 100,
        width,
        height,
        rotation: Math.round((Number(spec.rotation) || 0) * 100) / 100,
        visible: true,
        ...(spec.flipX ? {flipX: true} : {}),
        ...(shadow ? {shadow: true} : {}),
        ...(tint && /^#[0-9a-f]{6}$/i.test(tint) ? {tint} : {}),
        ...(targetLayer ? {layer: targetLayer} : {}),
      };
      p.objects.push(obj);
      created.push(obj);
      root.KrakenBeta02?.assetPicked?.(art.id);
    }
    if (created.length) s.selected = created.at(-1).id;
    s.save();
    s.draw();
    return created;
  }

  function pointerDown(e) {
    if (!isActive() || e.button !== 0) return false;
    const s = S();
    if (s.tool !== 'select') return false;
    const pt = s.point(e);
    cursor = pt;
    const spec = nextPreview || rollNext();
    if (!spec) return false;
    const [minScale, maxScale] = normalizedRange(cfg.minScale, cfg.maxScale, cfg.randomScale);
    stampPoints({
      assetIds: palette,
      points: [pt],
      minScale,
      maxScale,
      randomRotation: cfg.randomRotation,
      rotation: cfg.rotation,
      randomFlipX: cfg.randomFlipX,
      flipX: cfg.flipX,
      shadow: cfg.shadow,
      snap: !e.altKey && s.project.gridType !== 'gridless' && s.project.wallGridSnap !== false,
      forcedSpec: spec,
    });
    rollNext();
    s.draw();
    return true;
  }

  function pointerMove(e) {
    if (!isActive()) {
      if (cursor) { cursor = null; S()?.draw?.(); }
      return false;
    }
    cursor = S().point(e);
    S().draw();
    return false;
  }

  function keyDown(e) {
    if (!isActive() || e.ctrlKey || e.metaKey || e.altKey) return false;
    const k = e.key.toLowerCase();
    if (k === 'q' || k === 'e') {
      e.preventDefault();
      const step = e.shiftKey ? 45 : 15;
      const delta = k === 'q' ? -step : step;
      if (nextPreview) nextPreview.rotation = ((nextPreview.rotation + delta + 180) % 360 + 360) % 360 - 180;
      cfg.rotation = ((cfg.rotation + delta + 180) % 360 + 360) % 360 - 180;
      renderPanel(); S().draw();
      return true;
    }
    if (e.key === '[' || e.key === ']') {
      e.preventDefault();
      const delta = e.key === ']' ? 10 : -10;
      if (cfg.randomScale) {
        cfg.minScale = clampScale(cfg.minScale + delta, 80);
        cfg.maxScale = clampScale(cfg.maxScale + delta, 120);
        rollNext();
      } else {
        cfg.scale = clampScale(cfg.scale + delta, 100);
        if (nextPreview) nextPreview.scale = cfg.scale / 100;
      }
      renderPanel(); S().draw();
      return true;
    }
    if (k === 'f') {
      e.preventDefault();
      if (nextPreview) nextPreview.flipX = !nextPreview.flipX;
      cfg.flipX = !cfg.flipX;
      S().draw();
      return true;
    }
    if (k === 'r') {
      e.preventDefault();
      rollNext();
      S().draw();
      return true;
    }
    return false;
  }

  function draw(ctx, zoom) {
    if (!isActive() || !cursor || !nextPreview) return;
    const s = S(), p = s.project;
    const art = s.assets.find(a => a.id === nextPreview.assetId);
    if (!art) return;
    const img = s.image(art.id);
    const base = s.artworkSize(art);
    const w = base.w * nextPreview.scale, h = base.h * nextPreview.scale;
    const snapped = p.gridType !== 'gridless' && p.wallGridSnap !== false;
    const cx = snapped ? s.snap(cursor.x, 'x') : cursor.x;
    const cy = snapped ? s.snap(cursor.y, 'y') : cursor.y;
    ctx.save();
    ctx.globalAlpha = 0.68;
    ctx.translate(cx, cy);
    ctx.rotate((nextPreview.rotation || 0) * Math.PI / 180);
    if (nextPreview.flipX) ctx.scale(-1, 1);
    if (img.naturalWidth) {
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
    } else {
      ctx.fillStyle = '#91deca66';
      ctx.fillRect(-w / 2, -h / 2, w, h);
    }
    ctx.strokeStyle = '#91deca';
    ctx.lineWidth = 1.5 / zoom;
    ctx.setLineDash([5 / zoom, 4 / zoom]);
    ctx.strokeRect(-w / 2, -h / 2, w, h);
    ctx.restore();
    const hint = $('#canvasHint');
    if (hint) {
      hint.textContent = palette.length > 1
        ? `Stamp set (${palette.length} models) · Click to stamp · Q/E rotate · [ / ] scale · R re-roll · Esc done`
        : `Stamping ${art.name} · Click to place · Ctrl+click art to randomize multiple · Q/E rotate · [ / ] scale · Esc done`;
    }
  }

  function renderPanel() {
    const box = $('#stampOptions');
    if (!box) return;
    const s = S();
    const chips = palette.map(id => {
      const a = s?.assets?.find(v => v.id === id);
      if (!a) return '';
      return `<button type="button" class="stamp-chip" data-stamp-remove="${esc(id)}" title="Remove ${esc(a.name)} from stamp set"><img src="/api/asset/${encodeURIComponent(id)}?thumb=1" alt=""><span>${esc(a.name)}</span><b>×</b></button>`;
    }).join('');
    box.innerHTML = `
      <div class="stamp-head">
        <strong>Stamp set (${palette.length})</strong>
        <span class="stamp-head-actions">
          <button type="button" id="stampNatural" title="Apply natural random variety (80–120% scale, random rotation)">Natural</button>
          <button type="button" id="stampExact" title="Reset to exact 100% scale and 0° rotation">Exact</button>
          ${palette.length ? '<button type="button" id="stampClear" title="Clear stamp selection">Clear</button>' : ''}
        </span>
      </div>
      <div class="stamp-chips">${chips || '<p class="los-help" style="margin:2px 0">Click art in the drawer below to stamp. <b>Ctrl+click</b> multiple items to randomize between them.</p>'}</div>
      <label class="play-check"><input type="checkbox" id="stampRandScale" ${cfg.randomScale ? 'checked' : ''}> Randomize size</label>
      ${cfg.randomScale
        ? `<div class="two stamp-bounds"><label>Min (%)<input type="number" id="stampMinScale" min="10" max="400" step="5" value="${cfg.minScale}"></label><label>Max (%)<input type="number" id="stampMaxScale" min="10" max="400" step="5" value="${cfg.maxScale}"></label></div>`
        : `<label>Scale (%) <input type="number" id="stampScale" min="10" max="400" step="5" value="${cfg.scale}"></label>`}
      <label class="play-check"><input type="checkbox" id="stampRandRot" ${cfg.randomRotation ? 'checked' : ''}> Random rotation</label>
      ${cfg.randomRotation ? '' : `<label>Rotation (°) <input type="number" id="stampRot" min="-180" max="180" step="15" value="${cfg.rotation}"></label>`}
      <label class="play-check"><input type="checkbox" id="stampRandFlip" ${cfg.randomFlipX ? 'checked' : ''}> Random horizontal flip</label>
      <label class="play-check" title="Cast a soft directional drop shadow under stamped pieces"><input type="checkbox" id="stampShadow" ${cfg.shadow ? 'checked' : ''}> Cast soft shadow</label>
      <p class="los-help">Q/E rotate · [ / ] scale · F flip · R re-roll preview · Alt disables grid snap · Esc exits.</p>`;
    box.querySelectorAll('[data-stamp-remove]').forEach(b => b.onclick = () => {
      const i = palette.indexOf(b.dataset.stampRemove);
      if (i >= 0) palette.splice(i, 1);
      if (s) s.asset = palette[0] || null;
      rollNext(); renderPanel(); s?.showAssets?.(); s?.draw?.();
    });
    $('#stampNatural').onclick = () => {
      cfg.userTouchedVariety = true;
      cfg.randomScale = true; cfg.minScale = 80; cfg.maxScale = 120;
      cfg.randomRotation = true; cfg.randomFlipX = false;
      rollNext(); renderPanel(); s?.draw?.();
    };
    $('#stampExact').onclick = () => {
      cfg.userTouchedVariety = true;
      cfg.randomScale = false; cfg.scale = 100; cfg.minScale = 100; cfg.maxScale = 100;
      cfg.randomRotation = false; cfg.rotation = 0; cfg.randomFlipX = false; cfg.flipX = false;
      rollNext(); renderPanel(); s?.draw?.();
    };
    if ($('#stampClear')) $('#stampClear').onclick = () => { clear(); if (s) { s.asset = null; s.showAssets(); s.draw(); } };
    $('#stampRandScale').onchange = e => {
      cfg.userTouchedVariety = true;
      cfg.randomScale = e.target.checked;
      if (cfg.randomScale && cfg.minScale === 100 && cfg.maxScale === 100) { cfg.minScale = 80; cfg.maxScale = 120; }
      rollNext(); renderPanel(); s?.draw?.();
    };
    if ($('#stampMinScale')) $('#stampMinScale').onchange = e => { cfg.userTouchedVariety = true; cfg.minScale = clampScale(e.target.value, 80); rollNext(); s?.draw?.(); };
    if ($('#stampMaxScale')) $('#stampMaxScale').onchange = e => { cfg.userTouchedVariety = true; cfg.maxScale = clampScale(e.target.value, 120); rollNext(); s?.draw?.(); };
    if ($('#stampScale')) $('#stampScale').onchange = e => { cfg.scale = clampScale(e.target.value, 100); if (nextPreview) nextPreview.scale = cfg.scale / 100; s?.draw?.(); };
    $('#stampRandRot').onchange = e => { cfg.userTouchedVariety = true; cfg.randomRotation = e.target.checked; rollNext(); renderPanel(); s?.draw?.(); };
    if ($('#stampRot')) $('#stampRot').onchange = e => { cfg.rotation = Number(e.target.value) || 0; if (nextPreview) nextPreview.rotation = cfg.rotation; s?.draw?.(); };
    $('#stampRandFlip').onchange = e => { cfg.userTouchedVariety = true; cfg.randomFlipX = e.target.checked; rollNext(); s?.draw?.(); };
    $('#stampShadow').onchange = e => { cfg.shadow = e.target.checked; };
  }

  function modeChanged(mode) {
    if (mode !== 'paint') cursor = null;
    else renderPanel();
  }

  if (typeof document !== 'undefined') {
    const canvas = $('#mapCanvas');
    canvas?.addEventListener('pointerleave', () => { if (cursor) { cursor = null; S()?.draw?.(); } });
    $('#paintTool')?.addEventListener('change', () => { renderPanel(); S()?.draw?.(); });
    renderPanel();
  }

  return {
    isActive,
    setPalette,
    toggleAsset,
    clear,
    has: id => palette.includes(id),
    get palette() { return [...palette]; },
    get config() { return {...cfg}; },
    rollNext,
    stampPoints,
    pointerDown,
    pointerMove,
    keyDown,
    draw,
    renderPanel,
    modeChanged,
  };
});
