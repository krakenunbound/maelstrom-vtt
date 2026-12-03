/* Cut openings in the wall's centreline, then rebuild matching wall strips and LOS together. */
(() => {
  'use strict';
  const EPS = 1e-5;
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const same = (a, b) => distance(a, b) <= EPS;
  const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
  const lerp = (a, b, t) => ({x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t});
  const pairs = flat => flat.filter((_, i) => !(i % 2)).map((x, i) => ({x, y: flat[2 * i + 1]}));
  function axis(a, b) {
    const length = distance(a, b);
    if (length <= EPS) return null;
    const x = (b.x - a.x) / length, y = (b.y - a.y) / length;
    return {
      length, at: t => ({x: a.x + x * t, y: a.y + y * t}),
      along: q => (q.x - a.x) * x + (q.y - a.y) * y,
      offset: q => (q.y - a.y) * x - (q.x - a.x) * y,
    };
  }
  // Keep every part outside the cut, in its original order. For a closed
  // perimeter the two sides of the array seam form one continuous open run.
  function cutPath(points, closed, a, b) {
    const cut = axis(a, b);
    if (!cut) return null;
    let changed = false;
    const runs = [];
    function keep(start, end) {
      if (same(start, end)) return;
      const last = runs.at(-1);
      if (last && same(last.at(-1), start)) last.push(end);
      else runs.push([start, end]);
    }
    for (let i = 0; i < points.length - (closed ? 0 : 1); i++) {
      const start = points[i], end = points[(i + 1) % points.length];
      const s = cut.along(start), e = cut.along(end);
      if (Math.abs(cut.offset(start)) > EPS || Math.abs(cut.offset(end)) > EPS || Math.abs(e - s) <= EPS) {
        keep(start, end); continue;
      }
      const low = Math.max(0, Math.min(s, e)), high = Math.min(cut.length, Math.max(s, e));
      if (high - low <= EPS) { keep(start, end); continue; }
      changed = true;
      const t0 = (low - s) / (e - s), t1 = (high - s) / (e - s);
      keep(start, lerp(start, end, Math.min(t0, t1)));
      keep(lerp(start, end, Math.max(t0, t1)), end);
    }
    if (closed && runs.length > 1 && same(runs.at(-1).at(-1), runs[0][0])) {
      const tail = runs.pop();
      runs[0] = tail.concat(runs[0].slice(1));
    }
    return changed ? runs : null;
  }
  function nearestEdge(paths, point, tolerance, toward) {
    let best = null;
    for (const path of paths) {
      const pts = path.points, n = pts.length;
      for (let i = 0; i < n - (path.closed ? 0 : 1); i++) {
        const line = axis(pts[i], pts[(i + 1) % n]);
        if (!line) continue;
        const t = clamp(line.along(point), 0, line.length), d = distance(point, line.at(t));
        if (d > tolerance) continue;
        const align = toward ? Math.abs(line.offset(toward)) : 0;
        if (!best || d < best.d - EPS || (Math.abs(d - best.d) <= EPS && align < best.align - EPS)) {
          best = {path, i, line, t, d, align};
        }
      }
    }
    if (!best) return null;
    // A junction in the middle of a straight wall need not limit the opening width.
    const {path, i, line} = best, pts = path.points, n = pts.length;
    let low = 0, high = line.length;
    for (const step of [-1, 1]) {
      let current = i + (step > 0 ? 1 : 0);
      for (let count = 0; count < n - 2; count++) {
        current += step;
        if (!path.closed && (current < 0 || current >= n)) break;
        const q = pts[(current % n + n) % n], t = line.along(q);
        if (Math.abs(line.offset(q)) > EPS || (step < 0 ? t >= low : t <= high)) break;
        if (step < 0) low = t; else high = t;
      }
    }
    return {...best, low, high};
  }
  function span(hit, width, end) {
    let low, high;
    if (end !== undefined) {
      const t = clamp(hit.line.along(end), hit.low, hit.high);
      low = Math.min(hit.t, t); high = Math.max(hit.t, t);
    } else {
      const size = Math.min(width, hit.high - hit.low);
      low = clamp(hit.t - size / 2, hit.low, hit.high - size); high = low + size;
    }
    return {a: hit.line.at(low), b: hit.line.at(high)};
  }
  // A portable project may carry the finished wall picture without its paint strip.
  // Assign opaque pixels to the nearest surviving or removed piece of centreline.
  function partitionPixels(data, width, height, edges, count) {
    const labels = new Int32Array(width * height).fill(-1);
    const bounds = Array.from({length: count}, () => ({x: width, y: height, right: 0, bottom: 0}));
    const segments = edges.map(({a,b,owner}) => {
      const dx = b.x - a.x, dy = b.y - a.y, den = dx * dx + dy * dy;
      return {owner, dist(x, y) {
        const px = x - a.x, py = y - a.y, t = den ? clamp((px * dx + py * dy) / den, 0, 1) : 0;
        return (px - t * dx) ** 2 + (py - t * dy) ** 2;
      }};
    });
    // Within a tile only nearby edges can be nearest, even on a long castle perimeter.
    const tile = 32;
    for (let y0 = 0; y0 < height; y0 += tile) for (let x0 = 0; x0 < width; x0 += tile) {
      let nearby;
      for (let y = y0; y < Math.min(height, y0 + tile); y++) for (let x = x0; x < Math.min(width, x0 + tile); x++) {
        const i = y * width + x;
        if (!data[i * 4 + 3]) continue;
        if (!nearby) {
          const distances = segments.map(e => e.dist(x0 + tile / 2, y0 + tile / 2));
          const limit = (Math.sqrt(distances.reduce((a,b) => Math.min(a,b), Infinity)) + tile * Math.SQRT2) ** 2;
          nearby = segments.filter((_, j) => distances[j] <= limit);
        }
        let best = Infinity, owner = -1;
        for (const e of nearby) {
          const d = e.dist(x + .5, y + .5);
          if (d < best) { owner = e.owner; best = d; }
        }
        if (owner < 0) continue;
        labels[i] = owner;
        const box = bounds[owner]; box.x = Math.min(box.x,x); box.y = Math.min(box.y,y);
        box.right = Math.max(box.right,x+1); box.bottom = Math.max(box.bottom,y+1);
      }
    }
    return {labels, bounds};
  }
  function assetKind(a) {
    if (!a) return '';
    const name = String(a.name).replace(/[_-]/g, ' ');
    if (/\b(mat|mats|rug|knob|knocker|handle|sign|curtain|box|planter)\b|doormat/i.test(name)) return '';
    if (/\b(bars|portcullis|grate|grille|barred|arrowslits?)\b|\barrow slits?\b/i.test(name)) return 'bars';
    if (/\b(windows?|casements?)\b/i.test(name)) return 'window';
    if (/\b(doors?|doorways?|trapdoors?|gates?|gateways?|hatch|hatches|airlocks?)\b/i.test(name)) return 'door';
    if ((a.tags || []).some(t => String(t).toLowerCase() === 'portals')) return 'door';
    return '';
  }
  function portalStyle(kind, asset) {
    const name = String(asset?.name || '').replace(/[_-]/g,' ');
    const type = kind === 'bars' ? 'invisible' : kind === 'door' && /\b(secret|hidden|concealed)\b/i.test(name) ? 'secret' : kind;
    const open = (type === 'door' || type === 'secret' || type === 'window') && /\bopen(ed)?\b/i.test(name);
    return {type, open};
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {cutPath, nearestEdge, span, partitionPixels, assetKind, portalStyle}; return;
  }

  const S = window.KrakenStudio, $ = s => document.querySelector(s);
  const panel = $('#wallOpeningsPanel'), canvas = $('#mapCanvas');
  const mime = 'application/x-kraken-opening';
  const uid = type => type + '-' + crypto.randomUUID();
  const names = {door: 'Door', window: 'Window', bars: 'Bars', breach: 'Breach'};
  let kind = '', dragging = null, libraryArt = null, preview = null, busy = false, revision = 0;
  function pathsOf(p) {
    const paths = [];
    for (const w of p.walls) {
      if (w.type !== 'wall' || !Array.isArray(w.points)) continue;
      paths.push({wall: w, points: pairs(w.points), closed: w.flags.includes('closed')});
    }
    const byWall = new Map(paths.map(path => [path.wall.id, path]));
    for (const o of p.objects) {
      if (o.wallPath && !window.KrakenWallArt.isPath(S.assets.find(a => a.id === o.wallPath.assetId)) && !/^Path - /.test(o.name || '')) {
        paths.push({object: o, points: pairs(o.wallPath.points), closed: o.wallPath.closed});
      } else if (o.wallArt && byWall.has(o.wallId)) {
        const path = byWall.get(o.wallId);
        paths.push({object: o, points: path.points, closed: path.closed});
      }
    }
    return paths;
  }
  const editable = path => {
    const o = path.object || path.wall;
    return !o.locked && o.visible !== false && (!path.object || !window.KrakenLayers.locked(o) && !window.KrakenLayers.hidden(o));
  };
  const find = q => nearestEdge(pathsOf(S.project).filter(editable), q, Math.max(10 / S.zoom, S.project.grid * .16));
  const defaultArt = k => {
    const name = {door: 'Door, wooden', window: 'Window', bars: 'Portcullis', breach: 'Rubble, small'}[k];
    return S.assets.find(a => a.name === name && a.sourcePack === 'Kraken Map Art') ||
      S.assets.find(a => a.name === name) || S.assets.find(a => k === 'breach' ? /\brubble\b/i.test(a.name) : assetKind(a) === k);
  };
  const cellWidth = () => clamp(Number($('#openingWidth').value) || 1, .25, 20) * S.project.grid;
  function artwork(a, image, centre, size, angle, layer, groupId) {
    const factor = size / Math.max(image.naturalWidth, image.naturalHeight);
    const width = image.naturalWidth * factor, height = image.naturalHeight * factor;
    return {id: uid('opening-art'), assetId: a.id, name: a.name, groupId, layer, visible: true,
      width, height, x: centre.x - width / 2, y: centre.y - height / 2,
      rotation: angle - (height > width ? 90 : 0)};
  }
  async function cutPortableArt(path, runs, a, b) {
    const o = path.object, image = await window.KrakenGenerate.loaded(S.assets.find(v => v.id === o.assetId));
    const canvas = document.createElement('canvas'); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d', {willReadFrequently:true}); ctx.drawImage(image,0,0);
    const data = ctx.getImageData(0,0,canvas.width,canvas.height).data;
    const angle = (o.rotation || 0) * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
    const centre = {x:o.x + o.width/2, y:o.y + o.height/2};
    const local = q => {
      const dx = q.x - centre.x, dy = q.y - centre.y;
      return {x: ((dx*c + dy*s) / o.width + .5) * canvas.width, y: ((dy*c - dx*s) / o.height + .5) * canvas.height};
    };
    const edges = runs.flatMap((pts, owner) => pts.slice(1).map((q,i) => ({a:local(pts[i]), b:local(q), owner})));
    const cut = axis(a,b);
    for (let i=0; i<path.points.length - (path.closed ? 0 : 1); i++) {
      const x = path.points[i], y = path.points[(i+1) % path.points.length];
      if (Math.abs(cut.offset(x)) > EPS || Math.abs(cut.offset(y)) > EPS) continue;
      const lo = Math.max(0, Math.min(cut.along(x),cut.along(y))), hi = Math.min(cut.length,Math.max(cut.along(x),cut.along(y)));
      if (hi > lo + EPS) edges.push({a:local(cut.at(lo)), b:local(cut.at(hi)), owner:-1});
    }
    const {labels,bounds} = partitionPixels(data,canvas.width,canvas.height,edges,runs.length), parts = [];
    for (const [i,box] of bounds.entries()) {
      if (box.right <= box.x) continue;
      const piece = document.createElement('canvas'); piece.width = box.right-box.x; piece.height = box.bottom-box.y;
      const g = piece.getContext('2d'), pixels = g.createImageData(piece.width,piece.height);
      for (let y=box.y; y<box.bottom; y++) for (let x=box.x; x<box.right; x++) {
        const at = y*canvas.width+x;
        if (labels[at] === i) pixels.data.set(data.subarray(4*at,4*at+4), 4*((y-box.y)*piece.width+x-box.x));
      }
      g.putImageData(pixels,0,0);
      const blob = await new Promise(resolve => piece.toBlob(resolve,'image/png'));
      const res = await fetch('/api/upload?internal=1&name=' + encodeURIComponent(o.name + ' cut.png'), {method:'POST',body:blob});
      if (!res.ok) throw Error((await res.json()).error);
      const {asset} = await res.json();
      const width = piece.width * o.width / canvas.width, height = piece.height * o.height / canvas.height;
      const dx = box.x*o.width/canvas.width + width/2 - o.width/2, dy = box.y*o.height/canvas.height + height/2 - o.height/2;
      parts.push({asset, object:{...o, id:i ? uid('wall-art') : o.id, assetId:asset.id, width,height,
        x:centre.x+dx*c-dy*s-width/2, y:centre.y+dx*s+dy*c-height/2,
        wallPath:{...o.wallPath, points:runs[i].flatMap(q => [q.x,q.y]), closed:false, caps:[false,false]}}});
    }
    return parts;
  }
  async function apply(section, k, chosen) {
    if (busy) throw Error('Another opening is being cut.');
    if (!section) throw Error('Choose a straight section of a drawn wall.');
    const {a, b} = section, size = distance(a, b);
    if (size < 1) throw Error('Mark a wider section along the wall.');
    const p = S.project, version = revision;
    const edits = pathsOf(p).map(path => ({path, runs: cutPath(path.points, path.closed, a, b)})).filter(v => v.runs);
    if (!edits.length) throw Error('Choose a straight section of a drawn wall.');
    if (edits.some(v => !editable(v.path))) throw Error('Unlock and show the overlapping wall artwork before cutting it.');
    const attached = edits.find(v => v.path.object)?.path.object;
    const groupId = attached?.groupId || edits.find(v => v.path.wall)?.path.wall.groupId || uid('opening');
    const layer = attached?.layer || p.activeLayer;
    const angle = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
    const additions = [], assets = [], wallEdits = new Map(), artEdits = new Map();
    const state = () => JSON.stringify(pathsOf(p).filter(v => cutPath(v.points, v.closed, a, b)).map(v => v.wall || v.object));
    const initial = state();
    busy = true;
    try {
      for (const {path, runs} of edits) {
        if (!path.wall) continue;
        const w = path.wall;
        wallEdits.set(w.id, runs.map((points, i) => ({...w, id: i ? uid('wall') : w.id,
          points: points.flatMap(q => [q.x, q.y]), flags: w.flags.filter(f => f !== 'closed')})));
      }
      for (const {path, runs} of edits) {
        const o = path.object;
        if (!o) continue;
        const parts = [];
        if (o.wallPath && runs.length && !S.assets.some(asset => asset.id === o.wallPath.assetId)) {
          const pieces = await cutPortableArt(path, runs, a, b);
          assets.push(...pieces.map(v => v.asset));
          artEdits.set(o.id, pieces.map(v => v.object));
          continue;
        }
        for (const [i, points] of runs.entries()) {
          const first = points[0], last = points.at(-1);
          if (o.wallPath) {
            const caps = [!path.closed && same(first, path.points[0]) && o.wallPath.caps?.[0] !== false,
              !path.closed && same(last, path.points.at(-1)) && o.wallPath.caps?.[1] !== false];
            const part = await window.KrakenWallArt.bakeWall(o.wallPath.assetId, points, false, {
              prepare: true, los: false, groupId: o.groupId, layer: o.layer, scale: o.wallPath.scale, caps, capAssetId:o.wallPath.capAssetId});
            assets.push(part.asset);
            parts.push({...o, ...part.object, id: i ? part.object.id : o.id, name: o.name});
          } else {
            // Early room projects stored each straight wall as a stretched tile.
            const mid = lerp(first, last, .5), width = distance(first, last);
            parts.push({...o, id: i ? uid('wall-art') : o.id, wallId: wallEdits.get(o.wallId)[i].id,
              width, x: mid.x - width / 2, y: mid.y - o.height / 2, rotation: Math.atan2(last.y-first.y, last.x-first.x) * 180 / Math.PI});
          }
        }
        artEdits.set(o.id, parts);
      }
      const art = chosen || defaultArt(k);
      if (!art) throw Error('The ' + names[k].toLowerCase() + ' artwork is missing from the library.');
      const img = await window.KrakenGenerate.loaded(art);
      if (k === 'breach') {
        const cap = Math.min(p.grid * .68, size * .42);
        additions.push(artwork(art, img, a, cap, angle + 160, layer, groupId),
          artwork(art, img, b, cap, angle - 12, layer, groupId));
      } else additions.push(artwork(art, img, lerp(a,b,.5), size, angle, layer, groupId));
      if (S.project !== p || revision !== version) throw Error('The map changed during the edit.');
      if (state() !== initial) throw Error('The wall changed during the edit. Mark the opening again.');
      const walls = p.walls.flatMap(w => wallEdits.get(w.id) || [w]);
      const objects = p.objects.flatMap(o => artEdits.get(o.id) || [o]).concat(additions);
      const {type, open} = portalStyle(k, chosen);
      const portal = k === 'breach' ? null : window.KrakenLOS.normalizeWall({
        id: uid('opening'), type, flags: [...window.KrakenLOS.TYPES[type][1], ...(open ? ['open'] : [])], groupId, points: [a.x, a.y, b.x, b.y],
      });
      if (walls.length + Number(!!portal) > 50000 || objects.length > 5000) throw Error('This map has reached its wall or artwork limit.');
      S.snapshot();
      p.walls = walls; p.objects = objects;
      if (portal) window.KrakenLOS.appendWall(portal);
      S.addAssets(assets); S.save(); S.draw(); S.toast(names[k] + ' added.');
      return {groupId, openingId:portal?.id || null, artIds:additions.map(o => o.id)};
    } finally { busy = false; }
  }
  function applyFromPointer(section, kind, art) {
    apply(section, kind, art).catch(error => S.toast(error.message, true));
  }
  function cut(from, to, kind, asset) {
    const tolerance = S.project.grid * .16;
    const hit = nearestEdge(pathsOf(S.project).filter(editable), from, tolerance, to);
    if (!hit) throw Error('Start on a visible, unlocked wall.');
    const section = span(hit, 0, to);
    if (distance(to, section.a) > tolerance && distance(to, section.b) > tolerance)
      throw Error('Both ends of the opening must lie on the same straight wall section.');
    return apply(section, kind, asset);
  }
  function cancel() {
    kind = ''; preview = dragging = libraryArt = null; revision++;
    if (panel) $('#openingKind').value = '';
  }
  function pick(k) {
    kind = k; preview = dragging = null;
    if (k) S.toast('Drag along a wall to mark the opening, or click for the preset width.');
    S.draw();
  }
  panel.innerHTML = `<div class="los-title">Wall openings</div>
    <label class="los-opt">Cut wall <select id="openingKind"><option value="">Off</option><option value="door">Door</option><option value="window">Window</option><option value="bars">Bars</option><option value="breach">Breach with rubble</option></select></label>
    <label class="los-opt">Click width (squares) <input id="openingWidth" type="number" min=".25" max="20" step=".25" value="1"></label>
    <p class="los-help">Drag along a wall to mark a span, or drop door, window or bar artwork onto a wall.</p>`;
  $('#openingKind').onchange = e => pick(e.target.value);
  $('#losPanel')?.addEventListener('click', e => {
    if (e.target.closest('[data-los-tool], [data-los-type]') && kind) { cancel(); S.draw(); }
  });
  function pointerDown(e) {
    if (!kind || S.mode !== 'los' || S.tool === 'pan' || e.button !== 0) return false;
    if (busy) return true;
    const point = S.point(e), hit = find(point);
    if (!hit) { S.toast('Start on a drawn wall.'); return true; }
    dragging = {hit, point, id: e.pointerId};
    preview = span(hit, cellWidth()); canvas.setPointerCapture(e.pointerId); S.draw(); return true;
  }
  function sectionAt(q) {
    return span(dragging.hit, cellWidth(), distance(q, dragging.point) > 4 / S.zoom ? q : undefined);
  }
  function pointerMove(e) {
    if (!kind || S.mode !== 'los' || S.tool === 'pan') return false;
    const q = S.point(e), hit = dragging ? null : find(q);
    preview = dragging ? sectionAt(q) : hit ? span(hit, cellWidth()) : null;
    S.draw(); return true;
  }
  function pointerUp(e) {
    if (!dragging || dragging.id !== e.pointerId) return false;
    const section = sectionAt(S.point(e)); dragging = preview = null;
    if (e.type !== 'pointercancel') applyFromPointer(section, kind);
    S.draw(); return true;
  }
  function dragStart(e, asset) {
    if (!assetKind(asset)) return false;
    libraryArt = asset; e.dataTransfer.setData(mime,asset.id); e.dataTransfer.effectAllowed = 'copy';
    return true;
  }
  function dropSpan(e) {
    const hit = find(S.point(e));
    return hit ? span(hit, cellWidth()) : null;
  }
  canvas.addEventListener('dragover', e => {
    if (!e.dataTransfer.types.includes(mime)) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; preview = dropSpan(e); S.draw();
  });
  canvas.addEventListener('dragleave', () => { if (libraryArt && preview) { preview = null; S.draw(); } });
  document.addEventListener('dragend', () => { if (libraryArt) { libraryArt = preview = null; S.draw(); } });
  canvas.addEventListener('drop', e => {
    if (!e.dataTransfer.types.includes(mime)) return;
    e.preventDefault(); e.stopPropagation();
    const art = S.assets.find(a => a.id === e.dataTransfer.getData(mime)), section = dropSpan(e);
    libraryArt = preview = null;
    if (art && section) applyFromPointer(section, assetKind(art), art);
    else S.toast('Drop the artwork directly onto a drawn wall.');
    S.draw();
  });
  canvas.addEventListener('pointercancel', () => { dragging = preview = null; S.draw(); });
  function draw(ctx, zoom) {
    if (kind && S.mode === 'los') {
      $('#canvasHint').textContent = 'Drag along a wall to mark the ' + names[kind].toLowerCase() + ' · click for preset width · Esc exits';
    }
    if (!preview) return;
    const {a,b} = preview;
    ctx.save(); ctx.strokeStyle = '#ffcc82'; ctx.lineWidth = 6 / zoom; ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.stroke();
    for (const q of [a,b]) {
      ctx.fillStyle = '#fff6e5'; ctx.beginPath(); ctx.arc(q.x,q.y,4 / zoom,0,Math.PI*2); ctx.fill();
    }
    ctx.restore();
  }
  function keyDown(e) {
    if (!kind || e.key !== 'Escape') return false;
    cancel(); S.draw(); return true;
  }
  window.KrakenOpenings = {pointerDown, pointerMove, pointerUp, keyDown, draw, assetKind, dragStart, cancel, cut};
})();
