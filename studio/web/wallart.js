/* Path & Wall tool: draw smooth curved or sharp paths (cliffs, slopes, roads, coastlines, hedges, walls)
 * with Dungeondraft-exceeding controls: Width, Smoothness (Catmull-Rom splines), Transition In/Out
 * (Grow/Shrink to a sharp point, Fade, or both), Over/Under sorting, Flip side, Soft shadow, optional
 * Block Light / LOS, and live Edit Points mode to reshape any placed path after creation. */
window.KrakenWallArt = (() => {
  'use strict';
  const S = window.KrakenStudio, K = window.KrakenEditorCore, $ = s => document.querySelector(s);
  const uid = k => k + '-' + crypto.randomUUID();
  const textures = new Map();  // asset id -> {tile, upright, capId} once the picture has loaded
  let drawing = null, busy = false, autoPicked = false, told = false;
  let sorting = 'over';
  let editMode = false, editTargetId = null, editDrag = null; // editDrag: {idx, points, closed, obj}
  let userTouchedSmooth = false, userTouchedLos = false;

  const on = () => S.mode === 'paint' && $('#paintTool')?.value === 'wall';
  const assetOf = id => S.assets.find(a => a.id === id);
  // Wall strips, paths and their end caps, the same in every pack (library-sort.js).
  const {isPath, isWallArt, capOf} = window.KrakenLibrarySort;
  const gridSize = a => Number(a?.gridSize) || (a?.sourcePack === 'Dungeondraft' ? 256 : 100);
  const pairs = flat => {
    const out = [];
    for (let i = 0; i + 1 < (flat || []).length; i += 2) out.push({x: flat[i], y: flat[i + 1]});
    return out;
  };

  function currentOptions(assetId = S.asset) {
    const a = assetOf(assetId);
    const widthScale = Math.min(3, Math.max(0.25, Number($('#pathWidth')?.value) || 1));
    const smoothness = Math.min(1, Math.max(0, Number($('#pathSmoothness')?.value) || 0));
    const transitionIn = $('#pathTransIn')?.value || 'none';
    const transitionOut = $('#pathTransOut')?.value || 'none';
    const flipSide = !!$('#pathFlipSide')?.checked;
    const shadow = !!$('#pathShadow')?.checked;
    const los = $('#wallLos') ? $('#wallLos').checked : !isPath(a);
    return {widthScale, smoothness, transitionIn, transitionOut, flipSide, shadow, sorting, los};
  }

  function syncUiFromOptions(wp, obj) {
    if (!wp) return;
    const w = wp.widthScale ?? 1;
    const sm = wp.smoothness ?? 0;
    if ($('#pathWidth')) { $('#pathWidth').value = String(w); $('#pathWidthVal').textContent = `${Number(w).toFixed(2).replace(/0$/, '')}×`; }
    if ($('#pathSmoothness')) { $('#pathSmoothness').value = String(sm); $('#pathSmoothVal').textContent = Number(sm).toFixed(2); }
    if ($('#pathTransIn')) $('#pathTransIn').value = wp.transitionIn || 'none';
    if ($('#pathTransOut')) $('#pathTransOut').value = wp.transitionOut || 'none';
    if ($('#pathFlipSide')) $('#pathFlipSide').checked = !!wp.flipSide;
    if ($('#pathShadow')) $('#pathShadow').checked = !!obj?.shadow;
    if ($('#wallLos')) $('#wallLos').checked = !!S.project.walls.some(w => w.groupId && w.groupId === obj?.groupId);
  }

  function texture(id, widthScale = 1) {
    const base = textures.get(id) || strip(id);
    if (!base) return null;
    const ws = Math.min(3, Math.max(0.25, Number(widthScale) || 1));
    const scale = (S.project.grid / gridSize(assetOf(id))) * ws;
    const capId = base.upright ? null : assetOf(id)?.capAssetId || base.capId;
    return {...base, capId, scale, widthScale: ws, half: base.tile.height * scale / 2};
  }
  function strip(id) {
    const img = S.image(id);
    if (!img.complete || !img.naturalWidth) return null;
    const w = img.naturalWidth, h = img.naturalHeight, probe = document.createElement('canvas');
    probe.width = w; probe.height = h;
    const g = probe.getContext('2d', {willReadFrequently: true});
    g.drawImage(img, 0, 0);
    const data = g.getImageData(0, 0, w, h).data;
    let x0 = w, x1 = -1, y0 = h, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 8) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const spanX = x1 - x0 + 1, spanY = y1 - y0 + 1;
    const upright = h > w * 1.2 || (Math.abs(w - h) <= 0.2 * Math.max(w, h) && spanY >= 0.95 * h && spanX < 0.9 * w);
    let tile = probe;
    if (upright) {
      tile = document.createElement('canvas'); tile.width = h; tile.height = w;
      const t = tile.getContext('2d'); t.translate(0, w); t.rotate(-Math.PI / 2); t.drawImage(img, 0, 0);
    }
    const a = assetOf(id), capAsset = !upright ? capOf(a, S.assets) : null;
    const info = {tile, upright, capId: capAsset?.id || null};
    if (info.capId) S.image(info.capId);
    textures.set(id, info);
    return info;
  }
  function capImage(info) {
    if (!info.capId) return null;
    const img = S.image(info.capId);
    return img.complete && img.naturalWidth ? img : null;
  }

  // Draw the path/wall along `points` onto ctx (map coordinates), supporting smooth Catmull-Rom curves,
  // Grow/Shrink point tapers, Fade In/Out transitions, and left/right Flip Side.
  function paint(ctx, info, points, closed, caps = [true, true], opts = {}) {
    const segments = K.ribbonPathSegments(points, closed, info.half, {
      smoothness: opts.smoothness || 0,
      transitionIn: opts.transitionIn || 'none',
      transitionOut: opts.transitionOut || 'none',
      overlap: 0.75,
    });
    if (!segments.length) return segments;
    const pattern = ctx.createPattern(info.tile, 'repeat-x');
    const cap = capImage(info);
    const flip = !!opts.flipSide;
    const baseAlpha = ctx.globalAlpha ?? 1;
    for (const s of segments) {
      const wScale = s.widthScale ?? 1;
      const hw = Math.max(0.5, info.half * wScale);
      const reach = info.half * 4 + 2;
      ctx.save();
      ctx.globalAlpha = baseAlpha * (s.alpha ?? 1);
      ctx.beginPath();
      s.clip.forEach((v, i) => i ? ctx.lineTo(v.x, v.y) : ctx.moveTo(v.x, v.y));
      ctx.closePath();
      ctx.clip();
      ctx.translate(s.a.x, s.a.y);
      ctx.rotate(s.angle);
      const sy = info.scale * wScale * (flip ? -1 : 1);
      const ty = flip ? hw : -hw;
      pattern.setTransform(new DOMMatrix().translate(-s.start, ty).scale(info.scale, sy));
      ctx.fillStyle = pattern;
      ctx.fillRect(-reach, -hw - 1, s.length + 2 * reach, hw * 2 + 2);
      ctx.restore();
    }
    if (cap) {
      for (const s of segments) {
        for (const [at, v, turn] of [[s.capStart && caps[0], s.a, Math.PI], [s.capEnd && caps[1], s.b, 0]]) {
          if (!at) continue;
          const w = cap.naturalWidth * info.scale, h = cap.naturalHeight * info.scale;
          ctx.save();
          ctx.translate(v.x, v.y);
          ctx.rotate(s.angle + turn);
          if (flip) ctx.scale(1, -1);
          ctx.drawImage(cap, -w / 2, -h / 2, w, h);
          ctx.restore();
        }
      }
    }
    return segments;
  }

  function finish(closed) {
    const d = drawing; drawing = null; S.draw();
    if (!d) return;
    const points = d.points.filter((v, i) => !i || Math.hypot(v.x - d.points[i - 1].x, v.y - d.points[i - 1].y) > 0.5);
    if (points.length < 2) return;
    bake(d.assetId, points, closed && points.length > 2);
  }
  async function bake(assetId, points, closed) {
    if (busy) return;
    busy = true;
    try { await bakeWall(assetId, points, closed, currentOptions(assetId)); }
    catch (e) { S.toast('Path failed: ' + e.message, true); } finally { busy = false; }
  }

  // Shared implementation for both the Path & Wall tool and MCP `wall` / `path` actions.
  async function bakeWall(assetId, points, closed, options = {}) {
    const p = S.project;
    if (!assetOf(assetId)) throw Error('There is no art ' + assetId + ' in the library.');
    await S.image(assetId).decode().catch(() => {});
    const widthScale = Math.min(3, Math.max(0.25, Number(options.widthScale ?? options.width) || 1));
    const smoothness = Math.min(1, Math.max(0, Number(options.smoothness) || 0));
    const transitionIn = ['none', 'grow', 'fade', 'grow-fade'].includes(options.transitionIn) ? options.transitionIn : 'none';
    const transitionOut = ['none', 'shrink', 'fade', 'shrink-fade'].includes(options.transitionOut) ? options.transitionOut : 'none';
    const flipSide = !!options.flipSide;
    const info = texture(assetId, widthScale), a = assetOf(assetId);
    if (!info) throw Error('The path art could not be loaded.');
    if (options.capAssetId && !info.upright) {
      if (!assetOf(options.capAssetId)) throw Error('Open the source wall end artwork before editing this wall.');
      info.capId = options.capAssetId;
    }
    if (Number.isFinite(options.scale) && options.scale > 0) {
      info.half *= options.scale / info.scale;
      info.scale = options.scale;
    }
    if (info.capId) await S.image(info.capId).decode().catch(() => {});
    const cap = capImage(info), pad = cap ? Math.max(cap.naturalWidth, cap.naturalHeight) * info.scale / 2 : 0;
    const segs = K.ribbonPathSegments(points, closed, info.half, {smoothness, transitionIn, transitionOut, overlap: 0.75});
    if (!segs.length) throw Error('Add at least two distinct points.');
    const corners = segs.flatMap(s => s.clip.concat(pad && (s.capStart || s.capEnd) ? [s.a, s.b].flatMap(v => [{x: v.x - pad, y: v.y - pad}, {x: v.x + pad, y: v.y + pad}]) : []));
    const left = Math.max(0, Math.floor(Math.min(...corners.map(v => v.x)) - 2));
    const top = Math.max(0, Math.floor(Math.min(...corners.map(v => v.y)) - 2));
    const right = Math.min(p.width, Math.ceil(Math.max(...corners.map(v => v.x)) + 2));
    const bottom = Math.min(p.height, Math.ceil(Math.max(...corners.map(v => v.y)) + 2));
    if (right - left < 1 || bottom - top < 1) throw Error('The path is outside the map.');
    const canvas = document.createElement('canvas'); canvas.width = right - left; canvas.height = bottom - top;
    const ctx = canvas.getContext('2d'); ctx.translate(-left, -top);
    paint(ctx, info, points, closed, options.caps, {smoothness, transitionIn, transitionOut, flipSide});
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.92));
    const name = (isPath(a) ? 'Path - ' : 'Wall - ') + (a?.name || 'art');
    const r = await fetch('/api/upload?internal=1&name=' + encodeURIComponent(name + '.webp'), {method: 'POST', body: blob});
    if (!r.ok) throw Error((await r.json()).error);
    const {asset} = await r.json();
    const groupId = options.groupId || uid('group');
    const wallPath = {
      assetId,
      ...(info.capId ? {capAssetId: info.capId} : {}),
      scale: info.scale,
      ...(widthScale !== 1 ? {widthScale} : {}),
      ...(smoothness > 0 ? {smoothness} : {}),
      ...(transitionIn !== 'none' ? {transitionIn} : {}),
      ...(transitionOut !== 'none' ? {transitionOut} : {}),
      ...(flipSide ? {flipSide: true} : {}),
      points: points.flatMap(v => [v.x, v.y]),
      closed: !!closed,
      ...(options.caps ? {caps: options.caps} : {}),
    };
    const o = {
      id: options.replaceId || uid('wallart'),
      assetId: asset.id,
      name: options.name || name,
      x: left, y: top, width: canvas.width, height: canvas.height,
      rotation: 0, visible: true, groupId, wallPath,
      ...(options.shadow ? {shadow: true} : {}),
      ...(options.layer ? {layer: options.layer} : {}),
    };
    const wantsLos = options.los !== undefined ? !!options.los : !isPath(a);
    const losPts = smoothness > 0 ? K.smoothPath(points, closed, smoothness).flatMap(v => [v.x, v.y]) : wallPath.points;
    const wall = wantsLos
      ? window.KrakenLOS.normalizeWall({id: uid('wall'), type: 'wall', groupId, points: losPts, flags: closed ? ['closed'] : []})
      : null;
    if (options.prepare) return {asset, object: o, wall};
    if (S.project !== p) throw Error('The active map changed while drawing the path.');
    S.addAsset(asset); S.snapshot();
    if (options.replaceId) {
      const idx = p.objects.findIndex(item => item.id === options.replaceId);
      const prevObj = idx >= 0 ? p.objects[idx] : null;
      const merged = {...(prevObj || {}), ...o, layer: options.layer || prevObj?.layer || p.activeLayer};
      if (!options.shadow) delete merged.shadow;
      if (idx >= 0) p.objects[idx] = merged; else p.objects.push(merged);
      p.walls = p.walls.filter(w => !(w.groupId && w.groupId === groupId && w.type === 'wall'));
      if (wall) window.KrakenLOS.appendWall(wall);
      S.save(); S.draw();
      return {object: merged, wall};
    }
    window.KrakenLayers?.ensure?.(p);
    if (!o.layer) o.layer = p.activeLayer;
    if (options.sorting === 'under') {
      const firstInLayer = p.objects.findIndex(item => item.layer === o.layer);
      if (firstInLayer >= 0) p.objects.splice(firstInLayer, 0, o);
      else p.objects.unshift(o);
    } else {
      p.objects.push(o);
    }
    if (wall) window.KrakenLOS.appendWall(wall);
    S.save(); S.draw();
    return {object: o, wall};
  }

  // ---- Edit Points mode (reshape any existing placed path or wall) -------------
  function editablePaths() {
    return S.project.objects.filter(o => o.wallPath && o.visible !== false && !o.locked &&
      !window.KrakenLayers?.hidden(o) && !window.KrakenLayers?.locked(o));
  }
  function findEditTarget() {
    return editablePaths().find(o => o.id === editTargetId) || null;
  }
  function nearestVertex(pts, q, tol) {
    let best = null;
    for (let i = 0; i < pts.length; i++) {
      const d = Math.hypot(pts[i].x - q.x, pts[i].y - q.y);
      if (d <= tol && (!best || d < best.d)) best = {idx: i, d};
    }
    return best;
  }
  function nearestSegment(pts, closed, q, tol) {
    let best = null;
    const count = closed && pts.length > 2 ? pts.length : pts.length - 1;
    for (let i = 0; i < count; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
      if (l2 < 1e-6) continue;
      const t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2));
      const px = a.x + t * dx, py = a.y + t * dy;
      const d = Math.hypot(q.x - px, q.y - py);
      if (d <= tol && (!best || d < best.d)) best = {idx: i, d, pt: {x: px, y: py}};
    }
    return best;
  }
  async function rebakeEdited(obj, pts) {
    if (busy || !obj?.wallPath) return;
    busy = true;
    try {
      const wp = obj.wallPath, cur = currentOptions(wp.assetId);
      await bakeWall(wp.assetId, pts, !!wp.closed, {
        replaceId: obj.id,
        groupId: obj.groupId,
        name: obj.name,
        layer: obj.layer,
        caps: wp.caps,
        capAssetId: wp.capAssetId,
        widthScale: cur.widthScale,
        smoothness: cur.smoothness,
        transitionIn: cur.transitionIn,
        transitionOut: cur.transitionOut,
        flipSide: cur.flipSide,
        shadow: cur.shadow,
        los: cur.los,
      });
    } catch (e) {
      S.toast('Could not update path: ' + e.message, true);
    } finally {
      busy = false;
    }
  }
  function setEditMode(next) {
    editMode = !!next;
    drawing = null; editDrag = null;
    if (editMode) {
      const selObj = S.project.objects.find(o => o.id === S.selected && o.wallPath);
      editTargetId = selObj?.id || editTargetId || editablePaths().at(-1)?.id || null;
      const cur = findEditTarget();
      if (cur) syncUiFromOptions(cur.wallPath, cur);
    } else {
      editTargetId = null;
    }
    const btn = $('#pathEditPoints');
    if (btn) { btn.classList.toggle('on', editMode); btn.setAttribute('aria-pressed', String(editMode)); }
    S.draw();
  }

  function snapped(e) {
    const raw = S.point(e);
    if (e.altKey) return raw;
    const joint = window.KrakenLOS.snapToWall(raw, S.zoom, S.project, true);
    if (joint && !e.shiftKey) return joint;
    let q = {x: S.snap(raw.x, 'x'), y: S.snap(raw.y, 'y')};
    if (e.shiftKey && drawing?.points.length) {
      const from = drawing.points.at(-1), dx = q.x - from.x, dy = q.y - from.y, r = Math.hypot(dx, dy), t = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * Math.PI / 4;
      q = {x: from.x + Math.cos(t) * r, y: from.y + Math.sin(t) * r};
    }
    return q;
  }

  function simplifyPts(list, eps) {
    if (list.length < 3) return list;
    const segDist = (p, a, b) => {
      const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
      if (l < 1e-6) return Math.hypot(p.x - a.x, p.y - a.y);
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l));
      return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
    };
    const keep = new Uint8Array(list.length);
    keep[0] = 1; keep[list.length - 1] = 1;
    const stack = [[0, list.length - 1]];
    while (stack.length) {
      const [i, j] = stack.pop();
      if (j <= i + 1) continue;
      let best = -1, at = -1;
      for (let k = i + 1; k < j; k++) {
        const d = segDist(list[k], list[i], list[j]);
        if (d > best) { best = d; at = k; }
      }
      if (best > eps && at > i && at < j) { keep[at] = 1; stack.push([i, at], [at, j]); }
    }
    return list.filter((_, i) => keep[i]);
  }

  function pointerDown(e) {
    if (!on() || S.tool === 'pan') return false;
    if (editMode) {
      const q = S.point(e), tol = 12 / S.zoom;
      const cur = findEditTarget();
      if (e.button === 2 && cur) {
        const pts = pairs(cur.wallPath.points);
        const hit = nearestVertex(pts, q, tol);
        if (hit && pts.length > (cur.wallPath.closed ? 3 : 2)) {
          e.preventDefault();
          pts.splice(hit.idx, 1);
          rebakeEdited(cur, pts);
          return true;
        }
        return false;
      }
      if (e.button !== 0) return false;
      if (cur) {
        const pts = pairs(cur.wallPath.points);
        const hit = nearestVertex(pts, q, tol);
        if (hit) {
          editDrag = {idx: hit.idx, points: pts.map(v => ({...v})), closed: !!cur.wallPath.closed, obj: cur, wasVisible: cur.visible !== false};
          cur.visible = false;
          $('#mapCanvas').setPointerCapture(e.pointerId);
          S.draw();
          return true;
        }
      }
      // Click another path to switch Edit Points target
      let picked = null;
      for (const o of editablePaths().slice().reverse()) {
        const seg = nearestSegment(pairs(o.wallPath.points), !!o.wallPath.closed, q, Math.max(tol, 16 / S.zoom));
        if (seg && (!picked || seg.d < picked.d)) picked = {o, d: seg.d};
      }
      if (picked) {
        editTargetId = picked.o.id;
        S.selected = picked.o.id;
        syncUiFromOptions(picked.o.wallPath, picked.o);
        S.draw();
        return true;
      }
      return true;
    }
    if (e.button !== 0) return false;
    if (!S.asset) { S.toast('Pick a path, cliff, road, coastline, or wall in the Art tray first.'); return true; }
    // Holding Alt + drag enters smooth freehand trace mode for walls, cliffs, caves, and paths.
    if (e.altKey) {
      const raw = S.point(e);
      drawing = {assetId: S.asset, points: [raw], cursor: raw, pressed: true, altTrace: true};
      $('#mapCanvas').setPointerCapture(e.pointerId);
      S.draw();
      return true;
    }
    const q = snapped(e);
    if (!drawing) drawing = {assetId: S.asset, points: [q], cursor: q};
    else if (drawing.points.length >= 3 && Math.hypot(q.x - drawing.points[0].x, q.y - drawing.points[0].y) < 10 / S.zoom) { finish(true); return true; }
    else drawing.points.push(q);
    S.draw(); return true;
  }

  function pointerMove(e) {
    if (editDrag) {
      const raw = S.point(e);
      editDrag.points[editDrag.idx] = e.altKey ? raw : {x: S.snap(raw.x, 'x'), y: S.snap(raw.y, 'y')};
      S.draw();
      return true;
    }
    if (!drawing) return false;
    if (drawing.altTrace) {
      const raw = S.point(e);
      const last = drawing.points.at(-1);
      if (drawing.pressed && Math.hypot(raw.x - last.x, raw.y - last.y) >= Math.max(5, 8 / S.zoom)) {
        drawing.points.push(raw);
      }
      drawing.cursor = raw;
      S.draw();
      return true;
    }
    drawing.cursor = snapped(e); S.draw(); return true;
  }

  function pointerUp(e) {
    if (editDrag) {
      const {obj, points, wasVisible} = editDrag;
      editDrag = null;
      obj.visible = wasVisible;
      rebakeEdited(obj, points);
      return true;
    }
    if (drawing?.altTrace) {
      const d = drawing;
      drawing = null;
      const rawPts = d.points.slice();
      if (e) {
        const end = S.point(e);
        if (Math.hypot(end.x - rawPts.at(-1).x, end.y - rawPts.at(-1).y) >= 2) rawPts.push(end);
      }
      S.draw();
      if (rawPts.length >= 2) {
        const eps = Math.max(4, Math.min(10, (S.project.grid || 50) * 0.1));
        const simplified = simplifyPts(rawPts, eps);
        const closeLoop = simplified.length >= 3 && Math.hypot(simplified[0].x - simplified.at(-1).x, simplified[0].y - simplified.at(-1).y) <= Math.max(14, 18 / S.zoom);
        if (closeLoop) simplified.pop();
        if (simplified.length >= 2) bake(d.assetId, simplified, closeLoop);
      }
      return true;
    }
    return !!drawing;
  }

  function dblclick(e) {
    if (on() && editMode) {
      const cur = findEditTarget();
      if (!cur) return;
      const q = S.point(e), pts = pairs(cur.wallPath.points);
      const hit = nearestSegment(pts, !!cur.wallPath.closed, q, 16 / S.zoom);
      if (hit) {
        pts.splice(hit.idx + 1, 0, hit.pt);
        rebakeEdited(cur, pts);
      }
      return;
    }
    if (!drawing) return;
    drawing.points.pop();
    finish(false);
  }

  function keyDown(e) {
    if (on() && e.key === 'Alt') { e.preventDefault(); return false; }
    if (editMode && e.key === 'Escape') {
      if (editDrag) { editDrag.obj.visible = editDrag.wasVisible; editDrag = null; S.draw(); return true; }
      setEditMode(false); return true;
    }
    if (!drawing) return false;
    if (e.key === 'Enter') { drawing.points.push(drawing.cursor); finish(e.altKey); return true; }
    if (e.key === 'Escape') { drawing = null; S.draw(); return true; }
    if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); drawing.points.pop(); if (!drawing.points.length) drawing = null; S.draw(); return true; }
    return false;
  }

  function render(ctx, zoom) {
    const hint = $('#canvasHint');
    if (on() && hint) {
      hint.textContent = editMode
        ? 'Edit points: drag handles to reshape · Double-click an edge to add a point · Right-click a point to delete · Alt disables snap · Esc exits'
        : !S.asset ? 'Pick a path, cliff, road, coastline, or wall in the Art tray'
        : drawing?.altTrace ? 'Alt freehand trace: drag around rough shapes · Release to place · Release near start to close'
        : drawing ? 'Click to add points · Double-click or Enter finishes · Click first point to close · Hold Alt + drag for freehand · Esc cancels'
        : 'Click to start a path or wall · Hold Alt + drag to freehand-trace rough shapes · Shift keeps 45°';
    }
    if (on() && editMode) {
      const cur = findEditTarget();
      if (cur) {
        const pts = editDrag ? editDrag.points : pairs(cur.wallPath.points);
        const closed = !!cur.wallPath.closed;
        const opts = currentOptions(cur.wallPath.assetId);
        if (editDrag) {
          const info = texture(cur.wallPath.assetId, opts.widthScale);
          if (info && pts.length > 1) {
            ctx.save(); ctx.globalAlpha = 0.85;
            paint(ctx, info, pts, closed, cur.wallPath.caps, opts);
            ctx.restore();
          }
        }
        const curve = opts.smoothness > 0 ? K.smoothPath(pts, closed, opts.smoothness) : pts;
        ctx.save();
        ctx.strokeStyle = '#79e6cf'; ctx.lineWidth = 1.75 / zoom; ctx.setLineDash([6 / zoom, 4 / zoom]);
        ctx.beginPath();
        curve.forEach((v, i) => i ? ctx.lineTo(v.x, v.y) : ctx.moveTo(v.x, v.y));
        if (closed) ctx.closePath();
        ctx.stroke();
        ctx.setLineDash([]);
        const r = 6 / zoom;
        pts.forEach((v, i) => {
          ctx.fillStyle = editDrag?.idx === i ? '#f1ca5b' : '#79e6cf';
          ctx.strokeStyle = '#0d1418';
          ctx.lineWidth = 1.5 / zoom;
          ctx.beginPath(); ctx.arc(v.x, v.y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        });
        ctx.restore();
      }
      return;
    }
    if (!drawing) return;
    const opts = currentOptions(drawing.assetId);
    const list = [...drawing.points, drawing.cursor], info = texture(drawing.assetId, opts.widthScale);
    if (info && list.length > 1) {
      ctx.save(); ctx.globalAlpha = 0.88;
      paint(ctx, info, list, false, [true, true], opts);
      ctx.restore();
    }
    const spine = opts.smoothness > 0 ? K.smoothPath(list, false, opts.smoothness) : list;
    ctx.save(); ctx.strokeStyle = '#f1ca5b'; ctx.lineWidth = 1.5 / zoom; ctx.setLineDash([6 / zoom, 4 / zoom]);
    ctx.beginPath(); spine.forEach((v, i) => i ? ctx.lineTo(v.x, v.y) : ctx.moveTo(v.x, v.y)); ctx.stroke();
    ctx.setLineDash([]);
    const r = 4 / zoom;
    drawing.points.forEach(v => { ctx.fillStyle = '#f1ca5b'; ctx.beginPath(); ctx.arc(v.x, v.y, r, 0, Math.PI * 2); ctx.fill(); });
    ctx.restore();
  }

  function showOptions() {
    const mode = $('#paintTool')?.value || 'stamp';
    const wall = mode === 'wall', brush = mode === 'texture' || mode === 'scatter';
    document.querySelectorAll('.brush-only').forEach(el => el.style.display = brush ? '' : 'none');
    if ($('#wallOptions')) $('#wallOptions').hidden = !wall;
    if ($('#stampOptions')) $('#stampOptions').hidden = mode !== 'stamp';
    if ($('#textureActions')) $('#textureActions').hidden = mode !== 'texture';
    if ($('#waterOptions')) $('#waterOptions').hidden = mode !== 'water';
    const pathSelected = wall && isPath(assetOf(S.asset));
    const losBox = $('#wallLos'), losNote = $('#wallLosNote');
    if (losBox && !editMode && !userTouchedLos) {
      losBox.checked = !pathSelected;
    }
    if (losNote) losNote.hidden = !pathSelected;
    if (!editMode && !userTouchedSmooth && $('#pathSmoothness')) {
      const def = pathSelected ? 0.65 : 0;
      $('#pathSmoothness').value = String(def);
      if ($('#pathSmoothVal')) $('#pathSmoothVal').textContent = def.toFixed(2);
    }
  }

  let syncingTool = false;
  function assetPicked(id) {
    const tool = $('#paintTool');
    let switched = false;
    if (isWallArt(assetOf(id))) {
      if (tool.value !== 'wall') { tool.value = 'wall'; autoPicked = true; switched = true; }
      userTouchedSmooth = false;
      userTouchedLos = false;
      if (editMode) setEditMode(false);
      if (!told) { told = true; S.toast('Path & Wall tool: click along the route, double-click or Enter to finish.'); }
    } else if (autoPicked && tool.value === 'wall') { tool.value = 'stamp'; autoPicked = false; switched = true; }
    drawing = null; showOptions();
    if (switched) { syncingTool = true; tool.dispatchEvent(new Event('change')); syncingTool = false; }
  }

  function onControlChange(liveOnly = false) {
    if ($('#pathWidth') && $('#pathWidthVal')) {
      const w = Number($('#pathWidth').value) || 1;
      $('#pathWidthVal').textContent = `${w.toFixed(2).replace(/0$/, '')}×`;
    }
    if ($('#pathSmoothness') && $('#pathSmoothVal')) {
      $('#pathSmoothVal').textContent = Number($('#pathSmoothness').value || 0).toFixed(2);
    }
    S.draw();
    if (!liveOnly && editMode) {
      const cur = findEditTarget();
      if (cur) rebakeEdited(cur, pairs(cur.wallPath.points));
    }
  }

  $('#pathEditPoints')?.addEventListener('click', () => setEditMode(!editMode));
  document.querySelectorAll('[data-path-sort]').forEach(btn => {
    btn.addEventListener('click', () => {
      sorting = btn.dataset.pathSort === 'under' ? 'under' : 'over';
      document.querySelectorAll('[data-path-sort]').forEach(b => b.classList.toggle('on', b.dataset.pathSort === sorting));
    });
  });
  $('#pathWidth')?.addEventListener('input', () => onControlChange(true));
  $('#pathWidth')?.addEventListener('change', () => onControlChange(false));
  $('#pathSmoothness')?.addEventListener('input', () => { userTouchedSmooth = true; onControlChange(true); });
  $('#pathSmoothness')?.addEventListener('change', () => { userTouchedSmooth = true; onControlChange(false); });
  for (const id of ['#pathTransIn', '#pathTransOut', '#pathFlipSide', '#pathShadow', '#wallLos']) {
    $(id)?.addEventListener('change', () => {
      if (id === '#wallLos') userTouchedLos = true;
      onControlChange(false);
    });
  }
  $('#mapCanvas').addEventListener('contextmenu', e => {
    if (on() && editMode) e.preventDefault();
  });
  $('#paintTool').addEventListener('change', () => { if (!syncingTool) autoPicked = false; drawing = null; if ($('#paintTool').value !== 'wall') setEditMode(false); showOptions(); S.draw(); });
  $('#mapCanvas').addEventListener('dblclick', dblclick);
  // Maelstrom's agent tool: a path or wall strip given new points (and any of its options), re-baked with
  // what it keeps (width, smoothness, tapers, flip, shadow, its line of sight), as Edit Points does.
  async function reshapePath(id, points, changes = {}) {
    const obj = S.project.objects.find(o => o.id === id && o.wallPath);
    if (!obj) throw Error('There is no path or wall art ' + id + '.');
    if (busy) throw Error('A path is still being drawn.');
    const wp = obj.wallPath, closed = changes.closed ?? !!wp.closed;
    if (points.length < (closed ? 3 : 2)) throw Error('A path needs at least two points (three when closed).');
    const pick = (key, fallback) => changes[key] !== undefined ? changes[key] : (wp[key] ?? fallback);
    busy = true;
    try {
      return await bakeWall(wp.assetId, points, closed, {
        replaceId: obj.id, groupId: obj.groupId, name: obj.name, layer: obj.layer, caps: wp.caps, capAssetId: wp.capAssetId,
        widthScale: pick('widthScale', 1), smoothness: pick('smoothness', 0), transitionIn: pick('transitionIn', 'none'),
        transitionOut: pick('transitionOut', 'none'), flipSide: pick('flipSide', false),
        shadow: changes.shadow !== undefined ? changes.shadow : !!obj.shadow,
        los: changes.los !== undefined ? changes.los : S.project.walls.some(w => w.groupId === obj.groupId),
      });
    } finally {
      busy = false;
    }
  }
  showOptions();
  return {
    pointerDown, pointerMove, pointerUp, keyDown, render, assetPicked, isWallArt, isPath, bakeWall, setEditMode, reshapePath,
    modeChanged() { drawing = null; editDrag = null; if (S.mode !== 'paint') setEditMode(false); },
  };
})();
