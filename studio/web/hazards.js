/* Animated Hazards & VFX Props: placeable dungeon traps and environmental
 * effects (rotating fire wheels, wall flame jets, floor/wall spike traps,
 * electric arc posts, spinning saw blades, arcane portals, braziers, steam /
 * poison vents, bubbling lava/acid pools, and glowing rune circles).
 *
 * Stored in project.vfxProps in Maelstrom's exact cleanVfxProp shape:
 * { id, name, kind, x, y, x2?, y2?, radius, angle, speed, spokes, cycle,
 *   cycleSeconds, phase, palette, active, players }.
 * Synced losslessly both ways through krakenBridge.cjs <-> mapState.cjs so
 * anything placed here animates in full Three.js WebGL GLSL shaders on the VTT. */
window.KrakenHazards = (() => {
  'use strict';
  const S = () => window.KrakenStudio, $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
  const uid = () => 'vfxp-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  const PRESETS = [
    { kind: 'fire-wheel', label: 'Fire Wheel', glyph: '✴', palette: 'fire', cycle: false, spokes: 4, radiusMul: 2.2, tip: 'Rotating central hub with blazing spokes of fire' },
    { kind: 'flame-jet', label: 'Wall Flame Jet', glyph: '🔥', palette: 'fire', cycle: true, radiusMul: 2.1, tip: 'Directional flame jet erupting from a wall or floor grate' },
    { kind: 'spike-trap', label: 'Spike Trap', glyph: '▲', palette: 'steel', cycle: true, radiusMul: 1.05, tip: 'Spring-loaded floor or wall spikes with recessed holes' },
    { kind: 'tesla-arc', label: 'Electric Posts', glyph: '⚡', palette: 'lightning', cycle: false, radiusMul: 1.4, tip: 'Crackling lightning arcs jumping between two metal posts' },
    { kind: 'saw-blade', label: 'Saw Blade', glyph: '⚙', palette: 'steel', cycle: false, radiusMul: 1.15, tip: 'Spinning toothed buzzsaw blade slicing along a floor track' },
    { kind: 'portal', label: 'Arcane Portal', glyph: '◎', palette: 'arcane', cycle: false, radiusMul: 1.45, tip: 'Swirling dimensional rift with rotating rune circle' },
    { kind: 'brazier', label: 'Brazier Fire', glyph: '🕯', palette: 'fire', cycle: false, radiusMul: 0.72, tip: 'Crackling campfire or dungeon brazier with rising embers' },
    { kind: 'steam-vent', label: 'Steam / Poison', glyph: '💨', palette: 'steam', cycle: true, radiusMul: 1.6, tip: 'Pressurized steam or toxic poison gas jet' },
    { kind: 'geyser', label: 'Lava / Acid Pool', glyph: '🌋', palette: 'fire', cycle: false, radiusMul: 1.2, tip: 'Bubbling magma or caustic acid vent' },
    { kind: 'rune-circle', label: 'Rune Circle', glyph: '✦', palette: 'radiant', cycle: false, radiusMul: 1.4, tip: 'Slowly rotating magical summoning or ward sigil' },
  ];
  const KINDS = new Set(PRESETS.map(p => p.kind));
  const PALETTES = [
    ['fire', 'Fire / Magma', '#ff6e1a', '#fff1b8', '#7a1600'],
    ['lightning', 'Electric Cyan', '#4cd8ff', '#eefbff', '#0a3d66'],
    ['cold', 'Frost Blue', '#6ec6ff', '#f0faff', '#164b78'],
    ['acid', 'Acid Green', '#79e82e', '#efffc2', '#1f5a08'],
    ['poison', 'Toxic Poison', '#4cd15f', '#dcffdf', '#124a1c'],
    ['arcane', 'Arcane Violet', '#b45cff', '#f6e4ff', '#3a0e6e'],
    ['necrotic', 'Necrotic Shadow', '#7e48b8', '#d7b8ff', '#1a0c26'],
    ['radiant', 'Radiant Gold', '#ffd24c', '#fffbe0', '#7a5200'],
    ['steel', 'Forged Steel', '#aebbc8', '#f0f5fa', '#2b333d'],
    ['steam', 'Pressurized Steam', '#cddbe6', '#ffffff', '#516170'],
  ];
  const PALETTE_MAP = new Map(PALETTES.map(p => [p[0], { label: p[1], mid: p[2], core: p[3], dark: p[4] }]));

  let tool = 'select', pickKind = 'fire-wheel', drag = null, rafId = 0, lastFrame = 0;
  const active = () => S().mode === 'hazards';
  const list = () => (S().project.vfxProps ||= []);
  const selected = () => list().find(p => p.id === S().selected);
  const presetOf = k => PRESETS.find(p => p.kind === k) || PRESETS[0];
  const colorsOf = p => PALETTE_MAP.get(p.palette) || PALETTE_MAP.get('fire');

  function normalize(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const kind = KINDS.has(raw.kind) ? raw.kind : 'fire-wheel';
    const preset = presetOf(kind);
    const x = Math.round(num(raw.x, -100000, 100000, 400));
    const y = Math.round(num(raw.y, -100000, 100000, 400));
    const radius = Math.round(num(raw.radius, 24, 1800, Math.round((Number(S()?.project?.grid) || 70) * preset.radiusMul)));
    const hasEnd = Number.isFinite(Number(raw.x2)) && Number.isFinite(Number(raw.y2));
    const x2 = hasEnd ? Math.round(Number(raw.x2)) : x + Math.round(radius * 1.5);
    const y2 = hasEnd ? Math.round(Number(raw.y2)) : y;
    return {
      id: String(raw.id || uid()).slice(0, 40),
      name: String(raw.name || preset.label).slice(0, 50),
      kind,
      x,
      y,
      ...(kind === 'tesla-arc' ? { x2, y2 } : {}),
      radius,
      angle: ((Math.round(num(raw.angle, -3600, 3600, 0)) % 360) + 360) % 360,
      speed: Math.round(num(raw.speed, 0.1, 3, 1) * 100) / 100,
      spokes: Math.round(num(raw.spokes, 2, 8, preset.spokes || 4)),
      cycle: Boolean(raw.cycle),
      cycleSeconds: Math.round(num(raw.cycleSeconds, 1.2, 20, 4) * 10) / 10,
      phase: Math.round(num(raw.phase, 0, 1, 0) * 100) / 100,
      palette: PALETTE_MAP.has(raw.palette) ? raw.palette : preset.palette,
      active: raw.active !== false,
      players: raw.players !== false,
    };
  }

  function ensureAnimLoop() {
    const items = S()?.project?.vfxProps || [];
    const want = items.some(p => p.active !== false) && (active() || S()?.mode === 'play');
    if (want && !rafId) {
      const tick = (now) => {
        rafId = 0;
        const cur = S()?.project?.vfxProps || [];
        if (!(cur.some(p => p.active !== false) && (active() || S()?.mode === 'play'))) return;
        if (now - lastFrame >= 33) {
          lastFrame = now;
          S()?.draw?.();
        }
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    } else if (!want && rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function change(fn) {
    S().snapshot();
    S().project.vfxPropsSeen = true;
    fn(S().project);
    S().save();
    if (active()) render();
    S().draw();
    ensureAnimLoop();
  }

  function makeProp(kind, x, y) {
    const preset = presetOf(kind);
    const gs = Math.max(40, Number(S().project.grid) || 70);
    const radius = Math.round(gs * preset.radiusMul);
    return normalize({
      id: uid(),
      name: `${preset.label} ${list().length + 1}`,
      kind: preset.kind,
      x: Math.round(x),
      y: Math.round(y),
      ...(preset.kind === 'tesla-arc' ? { x2: Math.round(x + gs * 2.4), y2: Math.round(y) } : {}),
      radius,
      angle: 0,
      speed: 1,
      spokes: preset.spokes || 4,
      cycle: preset.cycle,
      cycleSeconds: 4,
      phase: 0,
      palette: preset.palette,
      active: true,
      players: true,
    });
  }

  function add(fields) {
    const p = normalize({ id: uid(), ...fields });
    if (!p) return null;
    change(() => { list().push(p); S().selected = p.id; });
    return p;
  }

  function remove(id) {
    if (!list().some(p => p.id === id)) return false;
    change(proj => { proj.vfxProps = list().filter(p => p.id !== id); if (S().selected === id) S().selected = null; });
    S().toast('Hazard deleted. Undo restores it.');
    return true;
  }

  function set(id, fields) {
    change(() => {
      const i = list().findIndex(p => p.id === id);
      if (i >= 0) list()[i] = normalize({ ...list()[i], ...fields, id });
    });
  }

  function cycleEnvelope(p, timeSec) {
    if (!p.active) return 0;
    if (!p.cycle) return 1;
    const period = Math.max(1.2, Number(p.cycleSeconds) || 4);
    const u = (((timeSec / period) + (Number(p.phase) || 0)) % 1 + 1) % 1;
    if (u < 0.08) return (u / 0.08) * 0.22;
    if (u < 0.14) return 0.22 + ((u - 0.08) / 0.06) * 0.78;
    if (u < 0.56) return 1;
    if (u < 0.68) return 1 - (u - 0.56) / 0.12;
    return 0;
  }

  function handle2Of(p) {
    if (p.kind === 'tesla-arc') return { x: Number(p.x2 ?? p.x + p.radius), y: Number(p.y2 ?? p.y), isEnd: true };
    const rad = ((Number(p.angle) || 0) * Math.PI) / 180;
    const dist = Math.max(24, Number(p.radius) || 100);
    return { x: p.x + Math.cos(rad) * dist, y: p.y + Math.sin(rad) * dist, isEnd: false };
  }

  function render() {
    const box = $('#hazardsPanel');
    if (!box) return;
    const cur = selected();
    box.innerHTML = `
      <div class="lighting-heading"><b>Animated Hazards &amp; Props</b><span>${list().length}</span></div>
      <p class="los-help">Pick a dungeon hazard and click the map to place it. Renders in full Three.js WebGL shaders on the Maelstrom tabletop.</p>
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px;margin-bottom:8px;">
        ${PRESETS.map(p => `
          <button type="button" data-hazard-pick="${p.kind}" class="${tool === 'place' && pickKind === p.kind ? 'gold' : ''}" style="font-size:11.5px;padding:5px 6px;text-align:left;" title="${esc(p.tip)}">
            ${p.glyph} ${esc(p.label)}
          </button>
        `).join('')}
      </div>
      ${tool === 'place' ? `<p class="los-help" style="color:#ffd25e;">Click anywhere on the map to place <b>${esc(presetOf(pickKind).label)}</b>. Press Esc to finish.</p>` : ''}
      ${cur ? `
        <div class="region-edit light-properties" style="margin-top:6px;">
          <label>Name <input id="hzName" value="${esc(cur.name)}"></label>
          <label>Element / Look
            <select id="hzPalette">
              ${PALETTES.map(([id, label]) => `<option value="${id}" ${cur.palette === id ? 'selected' : ''}>${esc(label)}</option>`).join('')}
            </select>
          </label>
          <label class="fx-slider">Size
            <input id="hzRadius" type="range" min="30" max="700" step="5" value="${cur.radius}">
            <span>${cur.radius}px</span>
          </label>
          ${cur.kind !== 'tesla-arc' && cur.kind !== 'brazier' && cur.kind !== 'geyser' ? `
            <label class="fx-slider">Angle
              <input id="hzAngle" type="range" min="0" max="359" value="${cur.angle}">
              <span>${cur.angle}°</span>
            </label>
          ` : ''}
          <label class="fx-slider">Speed
            <input id="hzSpeed" type="range" min="10" max="300" step="10" value="${Math.round(cur.speed * 100)}">
            <span>${cur.speed.toFixed(1)}×</span>
          </label>
          ${cur.kind === 'fire-wheel' ? `
            <label>Spokes
              <select id="hzSpokes">
                ${[2, 3, 4, 6, 8].map(n => `<option value="${n}" ${cur.spokes === n ? 'selected' : ''}>${n} spokes</option>`).join('')}
              </select>
            </label>
          ` : ''}
          <div style="display:flex;flex-wrap:wrap;gap:10px;margin:4px 0;">
            <label class="fx-check"><input id="hzCycle" type="checkbox" ${cur.cycle ? 'checked' : ''}> Cycle on/off</label>
            <label class="fx-check"><input id="hzActive" type="checkbox" ${cur.active ? 'checked' : ''}> Active</label>
            <label class="fx-check"><input id="hzPlayers" type="checkbox" ${cur.players ? 'checked' : ''}> Players see</label>
          </div>
          ${cur.cycle ? `
            <label class="fx-slider">Cycle
              <input id="hzCycleSec" type="range" min="15" max="150" step="5" value="${Math.round(cur.cycleSeconds * 10)}">
              <span>${cur.cycleSeconds.toFixed(1)}s</span>
            </label>
            <label class="fx-slider">Phase
              <input id="hzPhase" type="range" min="0" max="100" step="5" value="${Math.round(cur.phase * 100)}">
              <span>${Math.round(cur.phase * 100)}%</span>
            </label>
          ` : ''}
          <div style="display:flex;gap:6px;margin-top:6px;">
            <button type="button" id="hzDup" style="flex:1;">Duplicate</button>
            <button type="button" id="hzDel" style="flex:1;">Delete</button>
          </div>
        </div>
      ` : ''}
      <div class="light-list" style="margin-top:8px;">
        ${list().map(item => {
          const id = esc(item.id), on = item.id === S().selected, preset = presetOf(item.kind), col = colorsOf(item).mid;
          return `<div class="light-row ${on ? 'selected' : ''}">
            <button class="light-locate" data-hz-id="${id}" aria-pressed="${on}" title="Center on ${esc(item.name)}">
              <i style="--light-color:${col}"></i>
              <span>${preset.glyph} ${esc(item.name || preset.label)}<small>${item.active ? (item.cycle ? `${item.cycleSeconds}s cycle` : 'continuous') : 'paused'}${item.players ? '' : ' · GM only'}</small></span>
            </button>
            <button class="light-icon light-remove" data-hz-remove="${id}" aria-label="Delete ${esc(item.name)}" title="Delete"><img src="icons/delete.svg" alt=""></button>
          </div>`;
        }).join('') || '<p class="los-help">Click any hazard above, then click the map to place it.</p>'}
      </div>
    `;

    box.querySelectorAll('[data-hazard-pick]').forEach(b => {
      b.onclick = () => {
        const k = b.dataset.hazardPick;
        if (tool === 'place' && pickKind === k) {
          tool = 'select';
        } else {
          pickKind = k;
          tool = 'place';
        }
        render();
        hint();
      };
    });
    box.querySelectorAll('[data-hz-id]').forEach(b => b.onclick = () => focus(b.dataset.hzId));
    box.querySelectorAll('[data-hz-remove]').forEach(b => b.onclick = () => remove(b.dataset.hzRemove));

    if (cur) {
      $('#hzName').onchange = e => set(cur.id, { name: e.target.value || cur.name });
      $('#hzPalette').onchange = e => set(cur.id, { palette: e.target.value });
      $('#hzRadius').oninput = e => { e.target.nextElementSibling.textContent = e.target.value + 'px'; };
      $('#hzRadius').onchange = e => set(cur.id, { radius: Number(e.target.value) });
      if ($('#hzAngle')) {
        $('#hzAngle').oninput = e => { e.target.nextElementSibling.textContent = e.target.value + '°'; };
        $('#hzAngle').onchange = e => set(cur.id, { angle: Number(e.target.value) });
      }
      $('#hzSpeed').oninput = e => { e.target.nextElementSibling.textContent = (Number(e.target.value) / 100).toFixed(1) + '×'; };
      $('#hzSpeed').onchange = e => set(cur.id, { speed: Number(e.target.value) / 100 });
      if ($('#hzSpokes')) $('#hzSpokes').onchange = e => set(cur.id, { spokes: Number(e.target.value) });
      $('#hzCycle').onchange = e => set(cur.id, { cycle: e.target.checked });
      $('#hzActive').onchange = e => set(cur.id, { active: e.target.checked });
      $('#hzPlayers').onchange = e => set(cur.id, { players: e.target.checked });
      if ($('#hzCycleSec')) {
        $('#hzCycleSec').oninput = e => { e.target.nextElementSibling.textContent = (Number(e.target.value) / 10).toFixed(1) + 's'; };
        $('#hzCycleSec').onchange = e => set(cur.id, { cycleSeconds: Number(e.target.value) / 10 });
      }
      if ($('#hzPhase')) {
        $('#hzPhase').oninput = e => { e.target.nextElementSibling.textContent = e.target.value + '%'; };
        $('#hzPhase').onchange = e => set(cur.id, { phase: Number(e.target.value) / 100 });
      }
      $('#hzDup').onclick = () => add({
        ...cur,
        id: undefined,
        name: `${cur.name} (Copy)`,
        x: cur.x + 60,
        y: cur.y + 60,
        ...(cur.x2 !== undefined ? { x2: cur.x2 + 60, y2: (cur.y2 ?? cur.y) + 60 } : {}),
      });
      $('#hzDel').onclick = () => remove(cur.id);
    }
    ensureAnimLoop();
  }

  function focus(id) {
    const p = list().find(v => v.id === id);
    if (!p) return;
    if (!active()) S().switchMode('hazards');
    tool = 'select';
    S().selected = id;
    render();
    hint();
    S().centerOn?.(p);
  }

  function hint() {
    if (!active()) return;
    $('#canvasHint').textContent = tool === 'place'
      ? `Click the map to place ${presetOf(pickKind).label} (Esc cancels).`
      : 'Click a hazard to select it; drag its gold center to move, or drag the cyan handle to aim/resize (or move Post 2).';
  }

  function hit(q) {
    const r = 14 / S().zoom, cur = selected();
    if (cur) {
      const h2 = handle2Of(cur);
      if (Math.hypot(h2.x - q.x, h2.y - q.y) < r) return { p: cur, end: 2 };
    }
    let best = null, d = r;
    for (const v of list()) {
      const e = Math.hypot(v.x - q.x, v.y - q.y);
      if (e < d) { best = v; d = e; }
      if (v.kind === 'tesla-arc' && Number.isFinite(v.x2) && Number.isFinite(v.y2)) {
        const e2 = Math.hypot(v.x2 - q.x, v.y2 - q.y);
        if (e2 < d) return { p: v, end: 2 };
      }
    }
    return best ? { p: best, end: 1 } : null;
  }

  function pointerDown(e) {
    if (!active() || e.button !== 0 || S().tool === 'pan') return false;
    const q = S().point(e), found = hit(q);
    if (found) {
      S().selected = found.p.id;
      drag = { id: found.p.id, end: found.end, dx: q.x - (found.end === 2 && found.p.kind === 'tesla-arc' ? found.p.x2 : found.p.x), dy: q.y - (found.end === 2 && found.p.kind === 'tesla-arc' ? found.p.y2 : found.p.y), moved: false };
      $('#mapCanvas').setPointerCapture?.(e.pointerId);
      render();
      S().draw();
      return true;
    }
    if (tool === 'place') {
      const prop = makeProp(pickKind, S().snap(q.x, 'x'), S().snap(q.y, 'y'));
      change(() => { list().push(prop); S().selected = prop.id; });
      tool = 'select';
      render();
      hint();
      return true;
    }
    S().selected = null;
    render();
    S().draw();
    return true;
  }

  function pointerMove(e) {
    if (!drag) return false;
    const q = S().point(e), p = list().find(v => v.id === drag.id);
    if (!p) return true;
    if (!drag.moved) { S().snapshot(); drag.moved = true; }
    if (drag.end === 2) {
      if (p.kind === 'tesla-arc') {
        p.x2 = Math.round(q.x - drag.dx);
        p.y2 = Math.round(q.y - drag.dy);
      } else {
        p.radius = Math.round(num(Math.hypot(q.x - p.x, q.y - p.y), 24, 1800, p.radius));
        p.angle = ((Math.round((Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI) % 360) + 360) % 360;
      }
    } else {
      const nx = Math.round(q.x - drag.dx);
      const ny = Math.round(q.y - drag.dy);
      p.x = nx;
      p.y = ny;
    }
    S().draw();
    return true;
  }

  function pointerUp() {
    if (!drag) return false;
    const p = list().find(v => v.id === drag.id);
    if (p && drag.moved) {
      if (drag.end === 1) { p.x = Math.round(S().snap(p.x, 'x')); p.y = Math.round(S().snap(p.y, 'y')); }
      else if (p.kind === 'tesla-arc') { p.x2 = Math.round(S().snap(p.x2, 'x')); p.y2 = Math.round(S().snap(p.y2, 'y')); }
      S().project.vfxPropsSeen = true;
      S().save();
      S().draw();
    }
    drag = null;
    render();
    return true;
  }

  function keyDown(e) {
    if (!active()) return false;
    if (e.key === 'Escape' && tool === 'place') { tool = 'select'; render(); hint(); return true; }
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return false;
    if ((e.key === 'Delete' || e.key === 'Backspace') && selected()) { e.preventDefault(); return remove(S().selected); }
    return false;
  }

  function drawHazardPreview(ctx, p, t, env, zoom) {
    const col = colorsOf(p);
    const rad = ((Number(p.angle) || 0) * Math.PI) / 180;
    const r = Math.max(24, Number(p.radius) || 120);
    const spd = Number(p.speed) || 1;
    ctx.save();
    if (p.kind === 'tesla-arc') {
      const x2 = Number(p.x2 ?? p.x + r), y2 = Number(p.y2 ?? p.y);
      const drawPost = (px, py) => {
        ctx.beginPath(); ctx.arc(px, py, 10, 0, Math.PI * 2);
        ctx.fillStyle = '#253140'; ctx.fill();
        ctx.lineWidth = 2.5; ctx.strokeStyle = col.mid; ctx.stroke();
        ctx.beginPath(); ctx.arc(px, py, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = col.core; ctx.fill();
      };
      if (env > 0.05) {
        for (let b = 0; b < 2; b++) {
          ctx.beginPath();
          const segs = 12;
          for (let i = 0; i <= segs; i++) {
            const f = i / segs;
            const bx = p.x + (x2 - p.x) * f, by = p.y + (y2 - p.y) * f;
            const len = Math.hypot(x2 - p.x, y2 - p.y) || 1;
            const nx = -(y2 - p.y) / len, ny = (x2 - p.x) / len;
            const jitter = (i === 0 || i === segs) ? 0 : Math.sin(t * 28 * spd + i * 3.7 + b * 5.1) * (b === 0 ? 14 : 9) * Math.sin(f * Math.PI);
            if (i === 0) ctx.moveTo(bx + nx * jitter, by + ny * jitter);
            else ctx.lineTo(bx + nx * jitter, by + ny * jitter);
          }
          ctx.strokeStyle = b === 0 ? col.mid : col.core;
          ctx.lineWidth = (b === 0 ? 5.5 : 2) * env;
          ctx.globalAlpha = 0.85 * env;
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      drawPost(p.x, p.y);
      drawPost(x2, y2);
      ctx.restore();
      return;
    }

    ctx.translate(p.x, p.y);
    if (p.kind === 'fire-wheel') {
      const spin = rad + t * 0.85 * spd;
      const spokes = Math.max(2, Math.min(8, Number(p.spokes) || 4));
      for (let i = 0; i < spokes; i++) {
        const a = spin + (i / spokes) * Math.PI * 2;
        ctx.save();
        ctx.rotate(a);
        const grad = ctx.createLinearGradient(0, 0, r * env, 0);
        grad.addColorStop(0, col.core);
        grad.addColorStop(0.55, col.mid);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(8, -11);
        ctx.lineTo(r * env, -3);
        ctx.lineTo(r * env, 3);
        ctx.lineTo(8, 11);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.beginPath(); ctx.arc(0, 0, Math.max(12, r * 0.13), 0, Math.PI * 2);
      ctx.fillStyle = col.dark; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = col.mid; ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, Math.max(5, r * 0.06), 0, Math.PI * 2);
      ctx.fillStyle = col.core; ctx.fill();
    } else if (p.kind === 'flame-jet' || p.kind === 'steam-vent') {
      ctx.rotate(rad);
      const len = r * Math.max(0.15, env);
      const spread = r * (p.kind === 'steam-vent' ? 0.36 : 0.24);
      const grad = ctx.createLinearGradient(0, 0, len, 0);
      grad.addColorStop(0, col.core);
      grad.addColorStop(0.5, col.mid);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.globalAlpha = 0.88 * Math.max(0.25, env);
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(len, -spread);
      ctx.quadraticCurveTo(len * 1.08, 0, len, spread);
      ctx.lineTo(0, 8);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#2d3540'; ctx.strokeStyle = col.mid; ctx.lineWidth = 2;
      ctx.fillRect(-7, -10, 14, 20); ctx.strokeRect(-7, -10, 14, 20);
    } else if (p.kind === 'spike-trap') {
      ctx.rotate(rad);
      const s = r * 0.72;
      ctx.fillStyle = 'rgba(20,24,30,0.68)';
      ctx.strokeStyle = '#738294'; ctx.lineWidth = 2;
      ctx.fillRect(-s, -s, s * 2, s * 2); ctx.strokeRect(-s, -s, s * 2, s * 2);
      for (let gx = -1; gx <= 1; gx++) {
        for (let gy = -1; gy <= 1; gy++) {
          const sx = gx * s * 0.56, sy = gy * s * 0.56;
          ctx.beginPath(); ctx.arc(sx, sy, s * 0.14, 0, Math.PI * 2);
          ctx.fillStyle = '#0c0f14'; ctx.fill();
          if (env > 0.08) {
            ctx.beginPath(); ctx.arc(sx, sy, s * 0.13 * env, 0, Math.PI * 2);
            ctx.fillStyle = col.mid; ctx.fill();
            ctx.beginPath(); ctx.arc(sx - 2, sy - 2, s * 0.05 * env, 0, Math.PI * 2);
            ctx.fillStyle = col.core; ctx.fill();
          }
        }
      }
    } else if (p.kind === 'saw-blade') {
      ctx.rotate(rad + t * 5.2 * spd);
      const teeth = 12, outer = r * 0.65, inner = outer * 0.76;
      ctx.beginPath();
      for (let i = 0; i < teeth * 2; i++) {
        const a = (i / (teeth * 2)) * Math.PI * 2;
        const rr = i % 2 === 0 ? outer : inner;
        if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fillStyle = col.mid; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = col.core; ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, outer * 0.24, 0, Math.PI * 2);
      ctx.fillStyle = col.dark; ctx.fill();
    } else if (p.kind === 'portal' || p.kind === 'rune-circle') {
      const rr = r * 0.68;
      const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, rr);
      grad.addColorStop(0, p.kind === 'portal' ? '#120822' : 'rgba(0,0,0,0)');
      grad.addColorStop(0.55, col.mid);
      grad.addColorStop(0.85, col.core);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.85 * Math.max(0.3, env);
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(0, 0, rr, 0, Math.PI * 2); ctx.fill();
      ctx.rotate(t * (p.kind === 'portal' ? 1.1 : 0.4) * spd);
      ctx.strokeStyle = col.core; ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.arc(0, 0, rr * 0.84, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    } else {
      // brazier / geyser
      const pulse = 0.86 + 0.14 * Math.sin(t * 7 * spd);
      const rr = r * 0.65 * pulse;
      const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, rr);
      grad.addColorStop(0, col.core);
      grad.addColorStop(0.55, col.mid);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(0, 0, rr, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function draw(ctx, zoom) {
    const items = S().project.vfxProps || [];
    if (!items.length) return;
    const on = active();
    const playing = S().mode === 'play';
    const t = performance.now() / 1000;
    ctx.save();
    for (const p of items) {
      const chosen = on && p.id === S().selected;
      const env = cycleEnvelope(p, t);
      ctx.globalAlpha = on || playing ? (p.active ? 1 : 0.4) : 0.55;
      drawHazardPreview(ctx, p, t, env, zoom);
      if (on) {
        const h2 = handle2Of(p);
        ctx.globalAlpha = 1;
        if (chosen || p.kind === 'tesla-arc') {
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(h2.x, h2.y);
          ctx.setLineDash([6 / zoom, 5 / zoom]);
          ctx.lineWidth = 1.6 / zoom;
          ctx.strokeStyle = chosen ? '#ffd25e' : '#6be0ff';
          ctx.stroke();
          ctx.setLineDash([]);
        }
        const hr = (chosen ? 9 : 7) / zoom;
        ctx.beginPath(); ctx.arc(p.x, p.y, hr, 0, Math.PI * 2);
        ctx.fillStyle = chosen ? '#ffd25e' : 'rgba(20,24,34,0.88)'; ctx.fill();
        ctx.lineWidth = 2 / zoom; ctx.strokeStyle = '#ffd25e'; ctx.stroke();
        if (chosen || p.kind === 'tesla-arc') {
          const r2 = (chosen ? 8 : 6.5) / zoom;
          ctx.beginPath(); ctx.arc(h2.x, h2.y, r2, 0, Math.PI * 2);
          ctx.fillStyle = chosen ? '#6be0ff' : 'rgba(20,24,34,0.88)'; ctx.fill();
          ctx.lineWidth = 2 / zoom; ctx.strokeStyle = '#6be0ff'; ctx.stroke();
        }
        ctx.font = `${Math.max(11, 13 / zoom)}px sans-serif`;
        ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3 / zoom;
        ctx.strokeText(p.name || p.kind, p.x + hr + 5 / zoom, p.y - hr);
        ctx.fillText(p.name || p.kind, p.x + hr + 5 / zoom, p.y - hr);
      }
    }
    ctx.restore();
    ensureAnimLoop();
  }

  function modeChanged(mode) {
    tool = 'select';
    drag = null;
    if (mode === 'hazards') { render(); hint(); }
    ensureAnimLoop();
  }

  return { PRESETS, normalize, add, set, remove, focus, render, pointerDown, pointerMove, pointerUp, keyDown, draw, modeChanged };
})();
