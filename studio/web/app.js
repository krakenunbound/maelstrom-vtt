(() => {
  "use strict";
  const $ = (s) => document.querySelector(s),
    c = $("#mapCanvas"),
    viewport = $("#viewport"),
    x = c.getContext("2d"),
    blank = () => ({
      version: 1,
      name: "Untitled Map",
      width: 1600,
      height: 1000,
      grid: 50,
      background: "#292d27",
      layers: [
        { id: "map", name: "Terrain", visible: true, locked: false },
        { id: "exterior", name: "Exterior", visible: true, locked: false },
        { id: "room-surfaces", name: "Rooms", visible: true, locked: false },
        { id: "objects", name: "Objects", visible: true, locked: false },
        { id: "roofs", name: "Roofs", visible: true, locked: false },
      ],
      activeLayer: "objects",
      objects: [],
      walls: [],
      lights: [],
      effects: [],
      exportLayers: true,
    });
  let p = blank(),
    assets = [],
    asset = null,
    sel = null,
    tool = "select",
    z = 1,
    pan = { x: 40, y: 40 },
    drag,
    undo = [],
    redo = [],
    imgs = new Map(),
    space = false,
    hand = false,
    // A picture of the map as the editor shows it (Map Maker's agent tools): which overlays to draw.
    look = null;
  const id = (k) =>
      k +
      "-" +
      Date.now().toString(36) +
      "-" +
      Math.random().toString(36).slice(2, 6),
    esc = (s) =>
      String(s).replace(
        /[&<>"']/g,
        (m) =>
          ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;",
          })[m],
      );
  let revision = 0, dirty = false,
    mode = "view";
  function toast(s, b) {
    let t = $("#toast");
    t.textContent = s;
    t.style.borderColor = b ? "#bd6057" : "";
    t.classList.add("show");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => t.classList.remove("show"), Math.max(3500, String(s).length * 55));
  }
  let autosaveTimer = 0;
  function flushAutosave() {
    if (!autosaveTimer) return;
    clearTimeout(autosaveTimer);
    autosaveTimer = 0;
    try { localStorage.setItem("kraken-map-autosave", JSON.stringify(p)); }
    catch { /* Large projects still use on-disk recovery and Save project. */ }
  }
  window.addEventListener("beforeunload", flushAutosave);
  function store() {
    revision++;
    window.KrakenLayers?.normalize(p);
    window.KrakenShell?.changed();
    dirty = true;
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(flushAutosave, 600);
    $("#savedState").textContent = "UNSAVED";
  }
  function snap() {
    undo.push(JSON.stringify(p));
    if (undo.length > 60) undo.shift();
    redo = [];
  }
  function num(v, min = 0) {
    v = Number(v);
    return Number.isFinite(v) && v >= min ? v : min;
  }
  function pt(e) {
    let r = c.getBoundingClientRect();
    return { x: (e.clientX - r.left) / z, y: (e.clientY - r.top) / z };
  }
  function grid(v, axis) {
    // axis "x"/"y": snap to the grid lines (which may be offset); no axis: a whole number of squares
    const off = axis ? Number(p.gridOffset?.[axis]) || 0 : 0;
    // A cell's height when width and height are unlinked (Grid & map size).
    const baseCell = axis === "y" && Number(p.gridY) > 0 ? Number(p.gridY) : p.grid;
    const step = Number(p.snapStep) > 0 && Number(p.snapStep) <= 1 ? Number(p.snapStep) : 1;
    const cell = baseCell * step;
    // One switch for the map's grid snap (Use Grid Snap here, Grid snap under Walls & doors): the project's.
    return p.gridType !== "gridless" && p.wallGridSnap !== false ? Math.round((v - off) / cell) * cell + off : v;
  }
  // Fast cached color tinting + Moulk-style soft directional drop shadows.
  const tintCache = new Map();
  function tintedSource(img, id, tint) {
    if (!tint || !/^#[0-9a-f]{6}$/i.test(tint) || !img.naturalWidth) return img;
    const key = `${id}|${tint.toLowerCase()}`;
    if (tintCache.has(key)) return tintCache.get(key);
    if (tintCache.size > 160) tintCache.clear();
    const w = Math.min(1024, img.naturalWidth), h = Math.min(1024, img.naturalHeight);
    const buf = document.createElement("canvas");
    buf.width = w; buf.height = h;
    const g = buf.getContext("2d");
    g.drawImage(img, 0, 0, w, h);
    g.globalCompositeOperation = "multiply";
    g.fillStyle = tint;
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = "destination-in";
    g.drawImage(img, 0, 0, w, h);
    tintCache.set(key, buf);
    return buf;
  }
  function drawArtObject(ctx, o, img, project) {
    ctx.save();
    ctx.translate(o.x + o.width / 2, o.y + o.height / 2);
    ctx.globalAlpha = o.opacity ?? 1;
    if (o.shadow) {
      const cfg = project.softShadows || {};
      const rad = ((Number(cfg.angle) || 135) * Math.PI) / 180;
      const dist = (Number(cfg.distance) || 0.14) * (project.grid || 50);
      const blur = (Number(cfg.blur) || 0.22) * (project.grid || 50);
      const alpha = Math.min(1, Math.max(0.05, Number(cfg.opacity) || 0.48));
      ctx.shadowColor = `rgba(0,0,0,${alpha})`;
      ctx.shadowBlur = blur;
      ctx.shadowOffsetX = Math.cos(rad) * dist;
      ctx.shadowOffsetY = Math.sin(rad) * dist;
    }
    ctx.rotate(((o.rotation || 0) * Math.PI) / 180);
    if (o.flipX || o.flipY) ctx.scale(o.flipX ? -1 : 1, o.flipY ? -1 : 1);
    if (img.naturalWidth) {
      const src = o.tint ? tintedSource(img, o.assetId, o.tint) : img;
      ctx.drawImage(src, -o.width / 2, -o.height / 2, o.width, o.height);
    } else {
      ctx.fillStyle = "#566b66";
      ctx.fillRect(-o.width / 2, -o.height / 2, o.width, o.height);
    }
    ctx.restore();
  }
  function im(a) {
    if (imgs.has(a)) return imgs.get(a);
    let q = new Image();
    q.src = "/api/asset/" + encodeURIComponent(a);
    q.onload = q.onerror = draw;
    imgs.set(a, q);
    return q;
  }
  function artworkSize(a) {
    const image = im(a.id), size = Number(a.gridSize) || 100;
    return {
      w: (a.width || image.naturalWidth || 100) * p.grid / size,
      h: (a.height || image.naturalHeight || 100) * p.grid / size,
    };
  }
  function placeArtwork(a, point, editImmediately = false) {
    const {w, h} = artworkSize(a);
    snap();
    const object = {
      id: id("obj"), assetId: a.id, name: a.name || "Artwork",
      x: grid(point.x - w / 2, "x"), y: grid(point.y - h / 2, "y"),
      width: w, height: h, rotation: 0, visible: true,
    };
    if (editImmediately && window.KrakenLayers) {
      window.KrakenLayers.ensure(p);
      const editable = p.layers.filter(layer => layer.visible !== false && !layer.locked);
      let layer = editable.find(layer => layer.id === p.activeLayer) || editable.at(-1);
      if (!layer) {
        layer = {id:id("layer"), name:"Artwork", visible:true, locked:false};
        p.layers.push(layer);
      }
      p.activeLayer = object.layer = layer.id;
    }
    p.objects.push(object);
    window.KrakenBeta02?.assetPicked(a.id);
    if (editImmediately) switchMode("view");
    sel = object.id;
    store();
    draw();
    if (editImmediately) $("#canvasHint").textContent = "Drag to move · Corners resize · Top handle rotates";
    return object;
  }
  function active(t) {
    tool = t;
    document
      .querySelectorAll("[data-tool]")
      .forEach((b) => b.classList.toggle("active", b.dataset.tool === t));
    $("#canvasHint").textContent =
      hand ? "Drag anywhere in the map view to pan" : t === "select"
        ? asset
          ? "Click to stamp · Ctrl+click art to randomize multiple · Q/E rotate · [ / ] scale · Esc done"
          : "Drag artwork to move it · Drag empty map space to box-select"
        : t === "light"
          ? "Click to place a light; drag a light to move it"
          : ["wall", "door", "window"].includes(t)
            ? "Drag to draw " + t
            : "Drag an approximate " + t + " preview";
  }
  function updatePanCursor() {
    viewport.classList.toggle("pan-ready", hand || space);
    viewport.classList.toggle("panning", drag?.k === "pan");
    $("#panTool").setAttribute("aria-pressed", String(hand));
  }
  // Where the map sits in the view: moving it (a pan) repaints nothing, the weather over it follows.
  function place() {
    c.style.transform = `translate(${pan.x}px,${pan.y}px) scale(${z})`;
    window.KrakenWeather?.place?.();
  }
  function draw() {
    // A new size only when it changes: setting it clears and reallocates the whole map (hundreds of MB on a big one).
    if (c.width !== p.width || c.height !== p.height) {
      c.width = p.width;
      c.height = p.height;
    } else {
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.globalAlpha = 1;
      x.globalCompositeOperation = "source-over";
      x.filter = "none";
      x.setLineDash([]);
    }
    c.style.transform = `translate(${pan.x}px,${pan.y}px) scale(${z})`;
    $("#zoomReadout").textContent = Math.round(z * 100) + "%";
    const snapBox = $("#snapToggle");
    if (snapBox) {
      snapBox.disabled = p.gridType === "gridless";
      snapBox.checked = !snapBox.disabled && p.wallGridSnap !== false;
    }
    const snapStep = $("#snapStep");
    if (snapStep) {
      snapStep.disabled = p.gridType === "gridless" || p.wallGridSnap === false;
      snapStep.value = String(p.snapStep || 1);
    }
    $("#mapReadout").textContent = `${p.width} x ${p.height} | Grid ${Number(p.gridY) > 0 ? `${p.grid} x ${p.gridY}` : p.grid}`;
    x.fillStyle = p.background;
    x.fillRect(0, 0, c.width, c.height);
    const viewer = (mode === 'play' && window.KrakenPlay?._state.token) || (!look && window.KrakenRehearsal?.eye);
    p.objects
      .filter((o) => o.visible !== false && !window.KrakenLayers?.hidden(o) &&
        !(viewer && o.roof && window.KrakenEditorCore.rotatedHitTest(o, viewer)))
      .forEach((o) => drawArtObject(x, o, im(o.assetId), p));
    // The grid in its own tint, alpha and line (Grid & map size); a capture can leave it out.
    if (look?.grid !== false) window.KrakenGrid?.paint(x, p, z);
    window.KrakenWeather?.draw(x, z, !!look || mode === "play" || !!window.KrakenRehearsal?.eye);
    if (!look && window.KrakenRehearsal?.drawLens(x,z)) return;
    window.KrakenLighting?.drawAmbient(x, look ? look.lighting : undefined);
    [...p.lights].sort((a, b) => !!a.inverse - !!b.inverse) // darkness last: it takes light away
      .filter(() => (look ? look.lighting : $("#previewLighting").checked) && !window.KrakenLayers?.groupHidden("lights") && mode !== "play")
      .forEach((l) => {
        if (l.on !== false) window.KrakenLighting.paint(x, l, p.grid);
      });
    let o = p.objects.find((o) => o.id === sel);
    if (o && !window.KrakenBeta02) {
      x.strokeStyle = "#f1ca5b";
      x.setLineDash([7, 4]);
      x.strokeRect(o.x - 3, o.y - 3, o.width + 6, o.height + 6);
      x.setLineDash([]);
    }
    inspect();
    window.KrakenBeta02?.render(x, p, {zoom:z, selected:sel});
    window.KrakenWallArt?.render(x, z);
    window.KrakenWater?.draw?.(x, z);
    if (!look) window.KrakenStamp?.draw?.(x, z);
    // Walls last of the map's own layers: on top of the lighting preview, so it never washes them out.
    if (!window.KrakenPlay?.hidesEditing() && look?.walls !== false) window.KrakenLOS.render(x, p, z);
    window.KrakenLOS?.refresh();
    window.KrakenGrid?.draw(x, z);
    if (!look) window.KrakenRooms?.draw(x, z);
    if (!look) window.KrakenOpenings?.draw(x, z);
    if (!window.KrakenPlay?.hidesEditing() && look?.regions !== false) window.KrakenRegions?.draw(x, z);
    if (!window.KrakenPlay?.hidesEditing() && look?.regions !== false) window.KrakenSounds?.draw(x, z);
    if (look?.regions !== false) window.KrakenHazards?.draw(x, z);
    window.KrakenPlay?.render(x, z);
    if (!look) {
      window.KrakenLighting?.draw(x, z);
      window.KrakenLighting?.refresh();
      window.KrakenAtlas?.draw(x,z);
      window.KrakenShelf?.draw(x,z);
      window.KrakenTrace?.draw(x,z);
    }
    window.KrakenGrid?.refresh();
  }
  function found() {
    for (let k of ["objects", "lights", "effects", "walls"]) {
      let o = p[k].find((a) => a.id === sel);
      if (o) return [o, k];
    }
    return [];
  }
  function field(l, k, v, t = "number") {
    return `<div class="field"><label>${l}</label><input data-p="${k}" type="${t}" value="${esc(v)}"></div>`;
  }
  let inspectorKey;
  const r1 = (n) => Math.round((Number(n) || 0) * 10) / 10;
  const TINT_SWATCHES = [
    ["Autumn", "#e89238"],
    ["Moss", "#89b86c"],
    ["Frost", "#8ec5e8"],
    ["Dusk", "#a692cf"],
    ["Crimson", "#d46a6a"],
    ["Muted", "#9aa29e"],
  ];
  function applyInspectorEdit(targetKind, targetId, prop, value, {snapshot = true} = {}) {
    const next = JSON.parse(JSON.stringify(p));
    const target = next[targetKind]?.find((item) => item.id === targetId);
    if (!target) return false;
    const styleProps = ["tint", "shadow", "flipX", "flipY", "roof", "opacity", "visible", "layer"];
    const multiIds = targetKind === "objects" && styleProps.includes(prop)
      ? (window.KrakenBeta02?.selectionInfo?.().ids || [targetId])
      : [targetId];
    const targets = multiIds.length > 1
      ? next.objects.filter((item) => multiIds.includes(item.id))
      : [target];
    if (targets.length === 1 && window.KrakenRoomGeometry?.editRoomProperty(next, target, prop, value)) {
      // Handled as a room transform.
    } else {
      for (const item of targets) {
        if (["flipX", "flipY", "roof", "shadow"].includes(prop) && !value) {
          delete item[prop];
        } else if (prop === "tint" && (!value || String(value).toLowerCase() === "#ffffff")) {
          delete item.tint;
        } else {
          item[prop] = value;
        }
      }
    }
    const checked = validProject(next);
    if (snapshot) snap();
    p = checked;
    store();
    draw();
    return true;
  }
  function syncInspectorInPlace(box, kind, o) {
    if (kind === "canvas") {
      const vals = {
        width: p.width,
        height: p.height,
        background: /^#[0-9a-f]{6}$/i.test(p.background || "") ? p.background : "#292d27",
      };
      const lbl = box.querySelector(".effect-label");
      if (lbl) lbl.textContent = `MAP CANVAS · ${r1(p.width / p.grid)} × ${r1(p.height / p.grid)} SQ`;
      box.querySelectorAll("[data-p]").forEach((el) => {
        if (document.activeElement === el) return;
        const v = vals[el.dataset.p];
        if (v !== undefined && String(el.value) !== String(v)) el.value = v;
      });
      return true;
    }
    if (kind !== "objects") return false;
    const vals = {
      name: o.name,
      x: r1(o.x),
      y: r1(o.y),
      width: r1(o.width),
      height: r1(o.height),
      rotation: r1(o.rotation || 0),
      opacity: o.opacity ?? 1,
      tint: /^#[0-9a-f]{6}$/i.test(o.tint || "") ? o.tint.toLowerCase() : "#ffffff",
      layer: o.layer || "",
      visible: o.visible !== false,
      shadow: !!o.shadow,
      flipX: !!o.flipX,
      flipY: !!o.flipY,
      roof: !!o.roof,
    };
    const opLbl = box.querySelector("[data-opacity-label]");
    if (opLbl) opLbl.textContent = `Opacity (${Math.round((o.opacity ?? 1) * 100)}%)`;
    const clearBtn = box.querySelector("#clearTintBtn");
    if (clearBtn) clearBtn.hidden = !o.tint;
    const hexInput = box.querySelector("#tintHex");
    if (hexInput && document.activeElement !== hexInput) hexInput.value = o.tint ? o.tint.toLowerCase() : "";
    box.querySelectorAll("[data-p]").forEach((el) => {
      if (document.activeElement === el) return;
      const v = vals[el.dataset.p];
      if (el.type === "checkbox") el.checked = !!v;
      else if (v !== undefined && String(el.value) !== String(v)) el.value = String(v);
    });
    return true;
  }
  function inspect() {
    const box = $("#properties"),
      f = found(),
      o = f[0];
    const selectingArt = f[1] === "objects" && (mode === "view" || mode === "layers");
    const showCanvasInfo = !o && mode === "view";
    box.hidden = !showCanvasInfo && (!o || (mode !== "view" && !selectingArt));
    $(".selection-actions").hidden = !selectingArt;
    if (box.hidden) { inspectorKey = null; delete box.dataset.inspectSig; layers(); return; }
    const key = showCanvasInfo
      ? JSON.stringify(["canvas", p.width, p.height, p.background, p.grid])
      : JSON.stringify([f[1], o, p.layers?.map(l => [l.id, l.name])]);
    if (key === inspectorKey) { layers(); return; }
    inspectorKey = key;
    const structSig = showCanvasInfo
      ? "canvas"
      : `${f[1]}:${o.id}:${JSON.stringify(p.layers?.map(l => [l.id, l.name]))}`;
    if (box.dataset.inspectSig === structSig && syncInspectorInPlace(box, showCanvasInfo ? "canvas" : f[1], o)) {
      layers();
      return;
    }
    box.dataset.inspectSig = structSig;
    if (showCanvasInfo) {
      const bg = /^#[0-9a-f]{6}$/i.test(p.background || "") ? p.background : "#292d27";
      box.innerHTML =
        `<div class="effect-label">MAP CANVAS · ${r1(p.width / p.grid)} × ${r1(p.height / p.grid)} SQ</div>` +
        `<div class="two">${field("Width (px)", "width", p.width)}${field("Height (px)", "height", p.height)}</div>` +
        field("Background", "background", bg, "color") +
        `<p class="muted" style="margin:6px 0 0">Click artwork on the map to edit its position, scale, rotation, flip, opacity, or layer.</p>`;
      box.querySelectorAll("[data-p]").forEach((input) => (input.onchange = () => {
        try {
          const next = JSON.parse(JSON.stringify(p));
          const val = input.type === "number" ? Math.round(Number(input.value)) : input.value;
          next[input.dataset.p] = val;
          const checked = validProject(next);
          snap();
          p = checked;
          store();
          draw();
        } catch (error) {
          toast(error.message, true);
          inspectorKey = null;
          delete box.dataset.inspectSig;
          inspect();
        }
      }));
      layers();
      return;
    }
    let h = "";
    if (f[1] === "objects") {
      const layerOpts = (p.layers || []).slice().reverse().map((l) =>
        `<option value="${esc(l.id)}" ${l.id === o.layer ? "selected" : ""}>${esc(l.name)}</option>`).join("");
      const tintVal = /^#[0-9a-f]{6}$/i.test(o.tint || "") ? o.tint.toLowerCase() : "#ffffff";
      const swatches = TINT_SWATCHES.map(([label, hex]) =>
        `<button type="button" class="tint-swatch" data-tint-preset="${hex}" title="Tint ${label} (${hex})" style="background:${hex}"></button>`).join("");
      h =
        field("Asset name", "name", o.name, "text") +
        `<div class="two">${field("X", "x", r1(o.x))}${field("Y", "y", r1(o.y))}</div><div class="two">${field("Width", "width", r1(o.width))}${field("Height", "height", r1(o.height))}</div>` +
        `<div class="two">${field("Rotation (°)", "rotation", r1(o.rotation || 0))}<div class="field"><label data-opacity-label>Opacity (${Math.round((o.opacity ?? 1) * 100)}%)</label><input data-p="opacity" type="range" min="0.05" max="1" step="0.05" value="${o.opacity ?? 1}"></div></div>` +
        `<div class="tint-row"><div class="field"><label>Tint color</label><div class="tint-controls"><input data-p="tint" type="color" value="${tintVal}"><input id="tintHex" type="text" placeholder="#none" maxlength="7" value="${o.tint ? esc(o.tint.toLowerCase()) : ""}" aria-label="Tint hex"></div></div><button type="button" id="clearTintBtn" title="Remove tint" ${o.tint ? "" : "hidden"}>Clear</button></div>` +
        `<div class="tint-swatches">${swatches}</div>` +
        (layerOpts ? `<div class="field"><label>Layer</label><select data-p="layer">${layerOpts}</select></div>` : "") +
        `<div class="prop-toggles">` +
        `<label><input data-p="visible" type="checkbox" ${o.visible !== false ? "checked" : ""}> Visible</label>` +
        `<label title="Cast a soft directional drop shadow"><input data-p="shadow" type="checkbox" ${o.shadow ? "checked" : ""}> Soft shadow</label>` +
        `<label><input data-p="flipX" type="checkbox" ${o.flipX ? "checked" : ""}> Flip H</label>` +
        `<label><input data-p="flipY" type="checkbox" ${o.flipY ? "checked" : ""}> Flip V</label>` +
        `<label title="Hide automatically when a player token walks underneath"><input data-p="roof" type="checkbox" ${o.roof ? "checked" : ""}> Roof</label>` +
        `</div>` +
        `<div class="prop-utils"><button type="button" id="pickArtBtn" title="Jump to this asset and stamp more (I)">Pick artwork</button><button type="button" id="selectSimilarBtn" title="Select all copies of this artwork on the map">Select similar</button></div>`;
    }
    if (f[1] === "lights")
      h =
        '<div class="effect-label">LIGHT · RANGES IN FEET</div><button id="editSelectedLight">Edit light</button>' +
        `<div class="two">${field("X", "x", r1(o.x))}${field("Y", "y", r1(o.y))}</div>${field("Color", "color", o.color, "color")}<div class="two">${field("Bright (ft)", "bright", o.bright)}${field("Dim (ft)", "dim", o.dim)}</div>`;
    if (f[1] === "effects")
      h = `<div class="effect-label">${esc(o.name || o.type)} · WEATHER EFFECT</div><p class="muted">Paint where it shows and hides, and change its settings, in Weather effects.</p><button id="fxOpen">Open Weather effects</button>`;
    if (f[1] === "walls") {
      h = `<label class="selected-wall-type">Wall or door type <select id="selectedWallType">${Object.entries(window.KrakenLOS.TYPES)
        .filter(([id]) => id !== "razor").map(([id, type]) => `<option value="${id}" ${o.type === id ? "selected" : ""}>${esc(type[0])}</option>`).join("")}</select></label>`;
    }
    box.innerHTML =
      h +
      '<button class="danger" id="deleteSelected">Delete selected</button>';
    const targetId = o.id, targetKind = f[1];
    $("#deleteSelected").onclick = deleteSelected;
    if ($("#fxOpen")) $("#fxOpen").onclick = () => switchMode("fx", false);
    if ($("#editSelectedLight")) $("#editSelectedLight").onclick = () => window.KrakenLighting.focus(targetId, true);
    if ($("#selectedWallType")) $("#selectedWallType").onchange = e => window.KrakenLOS.setWallType(targetId, e.target.value);
    if ($("#clearTintBtn")) $("#clearTintBtn").onclick = () => {
      applyInspectorEdit(targetKind, targetId, "tint", "");
    };
    if ($("#tintHex")) $("#tintHex").onchange = (e) => {
      const raw = e.target.value.trim();
      if (!raw) { applyInspectorEdit(targetKind, targetId, "tint", ""); return; }
      const hex = raw.startsWith("#") ? raw : "#" + raw;
      if (/^#[0-9a-f]{6}$/i.test(hex)) applyInspectorEdit(targetKind, targetId, "tint", hex.toLowerCase());
      else toast("Enter a 6-digit hex color like #e89238.", true);
    };
    box.querySelectorAll("[data-tint-preset]").forEach((btn) => {
      btn.onclick = () => applyInspectorEdit(targetKind, targetId, "tint", btn.dataset.tintPreset);
    });
    if ($("#pickArtBtn")) $("#pickArtBtn").onclick = () => pickAssetFromObject(targetId);
    if ($("#selectSimilarBtn")) $("#selectSimilarBtn").onclick = () => selectSimilarObjects(targetId);
    box.querySelectorAll("[data-p]").forEach((input) => {
      const readVal = () =>
        input.type === "checkbox"
          ? input.checked
          : input.type === "number" || input.type === "range"
            ? Number(input.value)
            : input.value;
      if (input.dataset.p === "opacity" || input.dataset.p === "tint") {
        let liveSnapped = false;
        input.oninput = () => {
          try {
            applyInspectorEdit(targetKind, targetId, input.dataset.p, readVal(), {snapshot: !liveSnapped});
            liveSnapped = true;
          } catch {}
        };
        input.onchange = () => {
          try {
            applyInspectorEdit(targetKind, targetId, input.dataset.p, readVal(), {snapshot: !liveSnapped});
            liveSnapped = false;
          } catch (error) {
            liveSnapped = false;
            toast(error.message, true);
            inspectorKey = null;
            delete box.dataset.inspectSig;
            inspect();
          }
        };
      } else {
        input.onchange = () => {
          try {
            applyInspectorEdit(targetKind, targetId, input.dataset.p, readVal());
          } catch (error) {
            toast(error.message, true);
            inspectorKey = null;
            delete box.dataset.inspectSig;
            inspect();
          }
        };
      }
    });
    layers();
  }
  function layers() {
    if (window.KrakenLayers) return window.KrakenLayers.render();
    const all = [...p.objects, ...p.effects, ...p.lights, ...p.walls];
    $("#layerList").innerHTML =
      all
        .slice()
        .reverse()
        .map((o) => {
          const label = String(o.name || o.type || o.kind || "Light");
          const isArt = p.objects.some((a) => a.id === o.id);
          return `<div class="layer ${o.id === sel ? "selected" : ""}" data-id="${esc(o.id)}"><button class="pick" title="Select ${esc(label)}"><img src="icons/layers.svg" alt=""></button><span class="layer-name" title="${esc(label)}">${esc(label)}</span><button class="visibility" title="${isArt ? "Show or hide artwork" : "Native overlay"}" ${isArt ? "" : "disabled"} style="opacity:${o.visible === false ? 0.3 : 1}"><img src="icons/eye.svg" alt=""></button><button class="up" title="Bring artwork forward">&#8593;</button><button class="del" title="Delete ${esc(label)}">&#215;</button></div>`;
        })
        .join("") || '<div class="empty">No layers yet.</div>';
    document.querySelectorAll(".layer").forEach((row) => {
      const key = row.dataset.id;
      const choose = () => {
        asset = null;
        sel = key;
        active("select");
        draw();
      };
      row.querySelector(".pick").onclick = choose;
      row.querySelector(".layer-name").onclick = choose;
      row.querySelector(".del").onclick = () => {
        sel = key;
        deleteSelected();
      };
      row.querySelector(".visibility").onclick = () => {
        const o = p.objects.find((o) => o.id === key);
        if (o) {
          snap();
          o.visible = o.visible === false;
          store();
          draw();
        }
      };
      row.querySelector(".up").onclick = () => {
        const i = p.objects.findIndex((o) => o.id === key);
        if (i >= 0 && i < p.objects.length - 1) {
          snap();
          [p.objects[i], p.objects[i + 1]] = [p.objects[i + 1], p.objects[i]];
          store();
          draw();
        }
      };
    });
  }
  // As far out as the GM likes (a 9,600-pixel map shows whole on any screen); Fit map to window brings it back.
  const MIN_ZOOM = 0.01;
  function fit() {
    let r = $("#viewport").getBoundingClientRect();
    z = Math.max(
      MIN_ZOOM,
      Math.min(
        3,
        Math.min((r.width - 30) / p.width, (r.height - 30) / p.height),
      ),
    );
    pan = { x: (r.width - p.width * z) / 2, y: (r.height - p.height * z) / 2 };
    draw();
  }
  function hit(a) {
    if(asset)return undefined;
    return p.objects.slice().reverse().find(o=>o.visible!==false&&!o.locked&&!window.KrakenLayers?.locked(o)&&!window.KrakenLayers?.hidden(o)&&window.KrakenEditorCore.rotatedHitTest(o,a));
  }
  function startPan(e) {
    if (drag) return;
    e.preventDefault();
    viewport.setPointerCapture(e.pointerId);
    drag = { k: "pan", pointer: e.pointerId, x: e.clientX - pan.x, y: e.clientY - pan.y };
    updatePanCursor();
  }
  viewport.addEventListener("pointerdown", e => {
    const shortcut = e.button === 1 || (e.button === 0 && (space || hand));
    const background = e.button === 0 && e.target === viewport;
    if (!shortcut && !background) return;
    startPan(e);
    e.stopPropagation();
  }, {capture: true});
  viewport.addEventListener("pointermove", e => {
    if (drag?.k !== "pan" || drag.pointer !== e.pointerId) return;
    pan = { x: e.clientX - drag.x, y: e.clientY - drag.y };
    place();
  });
  function endPan(e) {
    if (drag?.k !== "pan" || drag.pointer !== e.pointerId) return;
    drag = null;
    updatePanCursor();
  }
  for (const event of ["pointerup", "pointercancel"]) viewport.addEventListener(event, endPan);
  viewport.addEventListener("lostpointercapture", e => { if (e.target === viewport) endPan(e); });
  const artworkDragType = "application/x-maelstrom-artwork";
  function insideMap(point) {
    return point.x >= 0 && point.y >= 0 && point.x <= p.width && point.y <= p.height;
  }
  viewport.addEventListener("dragover", e => {
    if (!e.dataTransfer.types.includes(artworkDragType)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = insideMap(pt(e)) ? "copy" : "none";
  });
  viewport.addEventListener("drop", e => {
    if (!e.dataTransfer.types.includes(artworkDragType)) return;
    e.preventDefault();
    e.stopPropagation();
    const a = assets.find(item => item.id === e.dataTransfer.getData(artworkDragType));
    const point = pt(e);
    if (!a || !insideMap(point)) return;
    placeArtwork(a, point, true);
  });
  c.onpointerdown = (e) => {
    if(window.KrakenAtlas?.pointer(e) || window.KrakenTrace?.pointerDown(e))return;
    if(window.KrakenRooms?.pointerDown(e))return;
    if(window.KrakenGrid?.pointerDown(e))return;
    if(window.KrakenRegions?.pointerDown(e))return;
    if(window.KrakenSounds?.pointerDown(e))return;
    if(window.KrakenHazards?.pointerDown(e))return;
    if(window.KrakenWeather?.pointerDown(e))return;
    if(window.KrakenPlay?.pointerDown(e))return;
    if (mode === "view" && window.KrakenBeta02?.hitSelectedArtwork?.(e) && window.KrakenBeta02.pointerDown(e)) return;
    if(window.KrakenLighting?.pointerDown(e))return;
    if(window.KrakenOpenings?.pointerDown(e))return;
    if(window.KrakenLOS?.pointerDown(e))return;
    if(window.KrakenWallArt?.pointerDown(e))return;
    if(window.KrakenWater?.pointerDown?.(e))return;
    if(window.KrakenStamp?.pointerDown?.(e))return;
    if(window.KrakenBeta02?.pointerDown(e))return;
    let a = pt(e);
    if (e.button) return;
    if (tool === "select") {
      let o = hit(a);
      if (o) {
        c.setPointerCapture(e.pointerId);
        sel = o.id;
        snap();
        drag = { k: "move", o, dx: a.x - o.x, dy: a.y - o.y };
        draw();
        return;
      }
      if (asset) {
        const a0 = assets.find(v => v.id === asset);
        if (a0) placeArtwork(a0, a, !e.shiftKey);
      } else {
        sel = null;
        draw();
        if (mode === "view") startPan(e);
      }
    } else if (tool === "light") {
      snap();
      let l = {
        id: id("light"),
        x: grid(a.x, "x"),
        y: grid(a.y, "y"),
        color: "#ffbb66",
        bright: 10,
        dim: 20,
      };
      p.lights.push(l);
      sel = l.id;
      store();
      draw();
    } else {
      c.setPointerCapture(e.pointerId);
      drag = { k: "draw", a: { x: grid(a.x, "x"), y: grid(a.y, "y") } };
    }
  };
  c.onpointermove = (e) => {
    if (drag?.k === "pan") return;
    if(window.KrakenTrace?.pointerMove(e))return;
    if(window.KrakenRooms?.pointerMove(e))return;
    if(window.KrakenGrid?.pointerMove(e))return;
    if(window.KrakenRegions?.pointerMove(e))return;
    if(window.KrakenSounds?.pointerMove(e))return;
    if(window.KrakenHazards?.pointerMove(e))return;
    if(window.KrakenWeather?.pointerMove(e))return;
    if(window.KrakenPlay?.pointerMove(e))return;
    if(window.KrakenLighting?.pointerMove(e))return;
    if(window.KrakenOpenings?.pointerMove(e))return;
    if(window.KrakenLOS?.pointerMove(e)){let a=pt(e);$("#coordReadout").textContent=`X ${Math.round(a.x)} | Y ${Math.round(a.y)}`;return;}
    if(window.KrakenWallArt?.pointerMove(e))return;
    if(window.KrakenWater?.pointerMove?.(e))return;
    if(window.KrakenStamp?.pointerMove?.(e))return;
    if(window.KrakenBeta02?.pointerMove(e))return;
    let a = pt(e);
    $("#coordReadout").textContent =
      `X ${Math.round(a.x)} | Y ${Math.round(a.y)}`;
    if (!drag) return;
    if (drag.k === "move") {
      drag.o.x = grid(a.x - drag.dx, "x");
      drag.o.y = grid(a.y - drag.dy, "y");
      store();
      draw();
    }
  };
  c.onpointerup = (e) => {
    if (drag?.k === "pan") return;
    if(window.KrakenTrace?.pointerUp(e))return;
    if(window.KrakenRooms?.pointerUp(e))return;
    if(window.KrakenGrid?.pointerUp(e))return;
    if(window.KrakenRegions?.pointerUp(e))return;
    if(window.KrakenSounds?.pointerUp(e))return;
    if(window.KrakenHazards?.pointerUp(e))return;
    if(window.KrakenWeather?.pointerUp(e))return;
    if(window.KrakenPlay?.pointerUp(e))return;
    if(window.KrakenLighting?.pointerUp(e))return;
    if(window.KrakenOpenings?.pointerUp(e))return;
    if(window.KrakenLOS?.pointerUp(e))return;
    if(window.KrakenWallArt?.pointerUp(e))return;
    if(window.KrakenWater?.pointerUp?.(e))return;
    if(window.KrakenBeta02?.pointerUp(e))return;
    if (!drag) return;
    let a = pt(e);
    if (drag.k === "draw") {
      if (Math.abs(grid(a.x, "x") - drag.a.x) + Math.abs(grid(a.y, "y") - drag.a.y) < 2) {
        drag = null;
        return;
      }
      if (
        !["wall", "door", "window"].includes(tool) &&
        (!Math.abs(grid(a.x, "x") - drag.a.x) || !Math.abs(grid(a.y, "y") - drag.a.y))
      ) {
        drag = null;
        return;
      }
      snap();
      let s = drag.a;
      if (["wall", "door", "window"].includes(tool)) {
        let w = {
          id: id("wall"),
          kind: tool,
          x1: s.x,
          y1: s.y,
          x2: grid(a.x, "x"),
          y2: grid(a.y, "y"),
        };
        p.walls.push(w);
        sel = w.id;
      } else {
        let f = {
          id: id("fx"),
          type: tool,
          x: Math.min(s.x, grid(a.x, "x")),
          y: Math.min(s.y, grid(a.y, "y")),
          width: Math.abs(grid(a.x, "x") - s.x),
          height: Math.abs(grid(a.y, "y") - s.y),
        };
        p.effects.push(f);
        sel = f.id;
      }
      store();
      draw();
    }
    drag = null;
  };
  $("#viewport").onwheel = (e) => {
    e.preventDefault();
    let r = $("#viewport").getBoundingClientRect(),
      a = {
        x: (e.clientX - r.left - pan.x) / z,
        y: (e.clientY - r.top - pan.y) / z,
      };
    z = Math.max(MIN_ZOOM, Math.min(3, z * (e.deltaY < 0 ? 1.12 : 0.89)));
    pan = { x: e.clientX - r.left - a.x * z, y: e.clientY - r.top - a.y * z };
    draw();
  };
  function isTextInput(el) {
    if (!el) return false;
    if (el.isContentEditable || el.tagName === "TEXTAREA") return true;
    if (el.tagName === "INPUT") {
      return !["checkbox", "radio", "range", "color", "button", "submit", "reset"].includes((el.type || "text").toLowerCase());
    }
    return false;
  }
  function overlayBlocking() {
    return !!(document.querySelector("dialog[open]") || document.body.classList.contains("no-map") || document.body.classList.contains("start-shown"));
  }
  function syncAfterHistory() {
    $("#projectName").value = p.name;
    window.KrakenShell?.syncTitle?.();
    if (mode === "fx") window.KrakenWeather?.render?.();
    if (mode === "regions") window.KrakenRegions?.render?.();
    if (mode === "sounds") window.KrakenSounds?.render?.();
    if (mode === "hazards") window.KrakenHazards?.render?.();
    store();
    draw();
  }
  function back() {
    if (!undo.length) return;
    redo.push(JSON.stringify(p));
    p = JSON.parse(undo.pop());
    sel = null;
    window.KrakenBeta02?.clearSelection?.();
    syncAfterHistory();
  }
  function forward() {
    if (!redo.length) return;
    undo.push(JSON.stringify(p));
    p = JSON.parse(redo.pop());
    sel = null;
    window.KrakenBeta02?.clearSelection?.();
    syncAfterHistory();
  }
  window.onkeydown = (e) => {
    if (overlayBlocking() || isTextInput(document.activeElement)) return;
    if(window.KrakenTrace?.keyDown(e))return;
    if(window.KrakenRooms?.keyDown(e))return;
    if(window.KrakenGrid?.keyDown(e))return;
    if(window.KrakenRegions?.keyDown(e))return;
    if(window.KrakenSounds?.keyDown(e))return;
    if(window.KrakenHazards?.keyDown(e))return;
    if(window.KrakenWeather?.keyDown(e))return;
    if(window.KrakenPlay?.keyDown(e))return;
    if(window.KrakenLighting?.keyDown(e))return;
    if(window.KrakenOpenings?.keyDown(e))return;
    if(window.KrakenLOS?.keyDown(e))return;
    if(window.KrakenWallArt?.keyDown(e))return;
    if(window.KrakenWater?.keyDown?.(e))return;
    if(window.KrakenStamp?.keyDown?.(e))return;
    if(window.KrakenBeta02?.keyDown(e))return;
    // The arrow keys pan the map when no tool wants them (a wall half drawn stays in hand): a tenth of the view a press, Shift three.
    const way = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (way && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      const r = $("#viewport").getBoundingClientRect();
      const step = e.shiftKey ? 0.3 : 0.1;
      pan = { x: pan.x + way[0] * r.width * step, y: pan.y + way[1] * r.height * step };
      place();
      return;
    }
    if (e.code === "Space") {
      space = true;
      updatePanCursor();
      e.preventDefault();
    }
    if (e.key === "Escape") {
      if (hand) { hand = false; updatePanCursor(); active(tool); return; }
      asset = sel = null;
      window.KrakenStamp?.clear?.();
      active("select");
      if (mode === "paint") switchMode("view");
      else draw();
    }
    const keyLower = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && keyLower === "z" && mode !== "play") {
      e.preventDefault();
      e.shiftKey ? forward() : back();
    }
    if ((e.ctrlKey || e.metaKey) && keyLower === "y" && mode !== "play") {
      e.preventDefault();
      forward();
    }
  };
  window.onkeyup = (e) => {
    if (e.code === "Space") { space = false; updatePanCursor(); }
  };
  window.addEventListener("blur", () => { space = false; updatePanCursor(); });
  function isLibraryAsset(v) {
    if (!v || v.internal) return false;
    if (/_end$/i.test(v.name || "") && /Walls$/i.test(v.category || "")) return false;
    if (v.sourcePack === "Imported artwork" && /^(Terrain brush|Terrain fill|Path - |Wall - |Room · |Layout |.+ cut$)/i.test(v.name || "")) return false;
    return true;
  }
  async function getAssets() {
    try {
      let r = await fetch("/api/assets");
      if (!r.ok) throw Error(r.status);
      assets = (await r.json()).assets || [];
      $("#assetStatus").textContent = `${assets.filter(isLibraryAsset).length} assets available`;
      showAssets();
      if (mode === "rooms") window.KrakenRooms?.refreshAssets();
    } catch (e) {
      $("#assetStatus").textContent = "Asset service unavailable";
      toast("Could not load assets: " + e.message, true);
    }
  }
  let assetPage = 1, lastAssetFilter;
  function showAssets() {
    // Two filters: the source (a kit, Battle Map Forge, a Dungeondraft pack...) and the kind of art,
    // sorted the same way for every source (see library-sort.js).
    const L = window.KrakenLibrarySort, box = $("#categories"), pick = $("#assetSource");
    const browseable = assets.filter(isLibraryAsset);
    const sources = new Map();
    for (const v of browseable) { const k = L.sourceOf(v); sources.set(k, (sources.get(k) || 0) + 1); }
    let source = box.dataset.source || "";
    if (source && !sources.has(source)) source = box.dataset.source = "";
    pick.replaceChildren(new Option(`All sources (${browseable.length})`, ""),
      ...[...sources].sort((x, y) => L.sourceLabel(x[0]).localeCompare(L.sourceLabel(y[0]))).map(([k, n]) => new Option(`${L.sourceLabel(k)} (${n})`, k)));
    pick.value = source;
    let q = $("#assetSearch").value.trim().toLowerCase(),
      cat = box.dataset.active || "All";
    const terms = q ? q.split(/\s+/) : [];
    const pool = browseable
      .filter((v) => !source || L.sourceOf(v) === source)
      .filter((v) => window.KrakenBeta02?.assetVisible(v) !== false)
      .filter((v) => !terms.length || terms.every((term) => (v.name + " " + (v.tags || []).join(" ")).toLowerCase().includes(term)));
    const counts = new Map();
    for (const v of pool) { const k = L.kindOf(v); counts.set(k, (counts.get(k) || 0) + 1); }
    if (cat !== "All" && !counts.has(cat)) cat = box.dataset.active = "All";
    const cats = ["All", ...L.KINDS.filter((k) => counts.has(k))];
    box.innerHTML = cats
      .map(
        (v) =>
          `<button data-c="${esc(v)}" class="${v === cat ? "active" : ""}">${esc(v)} <small>${v === "All" ? pool.length : counts.get(v)}</small></button>`,
      )
      .join("");
    $("#categories")
      .querySelectorAll("button")
      .forEach(
        (b) =>
          (b.onclick = () => {
            $("#categories").dataset.active = b.dataset.c;
            showAssets();
          }),
      );
    const filter = JSON.stringify([q, cat, source, window.KrakenBeta02?.assetFilter]);
    if (lastAssetFilter !== filter) assetPage = 1;
    lastAssetFilter = filter;
    let a = pool.filter((v) => cat === "All" || L.kindOf(v) === cat).sort(L.byName);
    // A big library (a GM's Dungeondraft packs run to tens of thousands) draws its first few hundred: search or a kind narrows it.
    const shown = 120 * assetPage;
    $("#assetMore").hidden = a.length <= shown;
    $("#assetStatus").textContent = !a.length ? "No artwork matches these filters" : `${Math.min(a.length, shown)} of ${a.length} results`;
    a = a.slice(0, shown);
    const scatterPicking = window.KrakenBeta02?.isScatterPicking?.();
    const stampToolActive = mode === "paint" && ($("#paintTool")?.value || "stamp") === "stamp";
    $("#assetGrid").innerHTML = a
      .map(v => {
        const selected = scatterPicking
          ? window.KrakenBeta02.scatterHas(v.id)
          : stampToolActive && window.KrakenStamp?.palette?.length
            ? window.KrakenStamp.has(v.id)
            : v.id === asset;
        const opening = window.KrakenOpenings?.assetKind(v);
        const title = opening
          ? v.name + ' · Drag onto wall to cut opening; click to stamp; Ctrl+click to add to stamp set'
          : v.name + ' · Click to stamp · Ctrl+click to multi-select for random stamping · Drag onto map';
        // A pack with no <gridsize> sidecars: its scale was assumed, and the tooltip says so.
        const scale = v.gridAssumed ? ` · Scale assumed: ${v.gridSize} px a square (its pack has no gridsize sidecars)` : '';
        return `<button class="asset ${selected ? "selected" : ""}" aria-pressed="${selected}" draggable="true" title="${esc(title + scale)}" data-id="${esc(v.id)}"><img draggable="false" alt="" src="/api/asset/${encodeURIComponent(v.id)}?thumb=1"><span>${esc(v.name)}</span></button>`;
      })
      .join("");
    $("#assetGrid")
      .querySelectorAll(".asset")
      .forEach((b, i) => {
          b.ondragstart = e => {
            if (!e.altKey && window.KrakenOpenings?.dragStart(e, a[i])) return;
            e.dataTransfer.setData(artworkDragType, a[i].id);
            e.dataTransfer.effectAllowed = "copy";
          };
          b.onclick = (e) => {
            if (window.KrakenBeta02?.toggleScatterAsset?.(b.dataset.id)) return;
            const id = b.dataset.id;
            im(id);
            window.KrakenBeta02?.assetPicked(id);
            if (mode === "rooms" && window.KrakenRooms?.pickAsset(id)) { asset = id; showAssets(); return; }
            const multi = !!(e.ctrlKey || e.metaKey || e.shiftKey);
            if (multi && !window.KrakenWallArt?.isWallArt?.(a[i])) {
              switchMode("paint", false);
              if ($("#paintTool").value !== "stamp") {
                $("#paintTool").value = "stamp";
                $("#paintTool").dispatchEvent(new Event("change"));
              }
              active("select");
              window.KrakenStamp?.setPalette?.([id], {multi: true});
              return;
            }
            asset = id;
            switchMode("paint", false);
            active("select");
            window.KrakenWallArt?.assetPicked(asset);
            if ($("#paintTool").value === "stamp") {
              window.KrakenStamp?.setPalette?.([asset], {multi: false});
            } else {
              showAssets();
            }
          };
      });
  }
  $("#assetSource").onchange = (e) => {
    $("#categories").dataset.source = e.target.value;
    showAssets();
  };
  async function post(url, body) {
    let r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw Error((await r.text()) || r.status);
    return r;
  }
  function down(b, n) {
    let a = document.createElement("a");
    a.href = URL.createObjectURL(b);
    a.download = n;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  // Every picture the map uses, loaded (or failed).
  async function loaded() {
    await Promise.all(p.objects.map((o) => { const q = im(o.assetId); return q.complete ? null : new Promise((yes) => { q.addEventListener("load", yes, { once: true }); q.addEventListener("error", yes, { once: true }); }); }));
  }
  async function flat({
    grid = false,
    lighting = false,
    weather = false,
    project = p,
    format = "png",
    quality = 0.9,
    ppi = null,
    brightness = 1,
    filter = "none",
    hiddenLayers = null,
    overlay = null,
    crop = null,
    motionOverlay = false,
  } = {}) {
    const hidden = new Set((project.layers || []).filter(l => l.visible === false).map(l => l.id));
    if (Array.isArray(hiddenLayers)) for (const id of hiddenLayers) hidden.add(id);
    // Keep the reference frame in the editable document, never in the video overlay.
    const os = (project.objects || []).filter(o => o.visible !== false && !hidden.has(o.layer)
      && !(motionOverlay && o.id === "kraken-picture"));
    const overlayObjs = overlay?.project
      ? (overlay.project.objects || []).filter(o => o.visible !== false)
      : [];
    await Promise.all([...new Set([...os, ...overlayObjs].map(o => o.assetId))].map(id => im(id).decode().catch(() => {})));

    const srcGrid = Number(project.grid) || 50;
    const scale = ppi && Number(ppi) >= 10 ? Math.min(4, Math.max(0.1, Number(ppi) / srcGrid)) : 1;
    const cx = crop ? Math.max(0, Math.min(project.width - 1, Number(crop.x) * srcGrid)) : 0;
    const cy = crop ? Math.max(0, Math.min(project.height - 1, Number(crop.y) * srcGrid)) : 0;
    const cw = crop ? Math.max(1, Math.min(project.width - cx, Number(crop.width) * srcGrid)) : project.width;
    const ch = crop ? Math.max(1, Math.min(project.height - cy, Number(crop.height) * srcGrid)) : project.height;
    const outW = Math.max(1, Math.round(cw * scale));
    const outH = Math.max(1, Math.round(ch * scale));
    if (outW * outH > 120_000_000) throw Error("Output exceeds 120 million pixels. Lower Grid PPI or crop the map.");

    let q = document.createElement("canvas"),
      g = q.getContext("2d");
    q.width = outW;
    q.height = outH;
    g.save();
    const filters = [];
    const brightVal = Number(brightness);
    if (Number.isFinite(brightVal) && Math.abs(brightVal - 1) > 0.01) filters.push(`brightness(${Math.round(brightVal * 100)}%)`);
    if (filter === "sepia") filters.push("sepia(78%) contrast(105%)");
    else if (filter === "bw") filters.push("grayscale(100%) contrast(115%)");
    else if (filter === "night") filters.push("brightness(72%) contrast(112%) saturate(75%) hue-rotate(185deg)");
    if (filters.length) g.filter = filters.join(" ");

    g.scale(scale, scale);
    g.translate(-cx, -cy);
    if (!motionOverlay) {
      g.fillStyle = project.background || "#000000";
      g.fillRect(cx, cy, cw, ch);
    }
    os.forEach((o) => drawArtObject(g, o, im(o.assetId), project));

    if (overlayObjs.length && Number(overlay.opacity) > 0) {
      g.save();
      g.globalAlpha = Math.min(1, Math.max(0, Number(overlay.opacity)));
      overlayObjs.forEach((o) => drawArtObject(g, o, im(o.assetId), overlay.project));
      g.restore();
    }
    if (weather && window.KrakenWeather) {
      const effects = (project.effects || []).filter(e => e.visible !== false);
      if (effects.length) {
        const drew = window.KrakenWeatherGL?.drawStill?.(g, effects, project, 2, () => 1, scale);
        if (!drew) window.KrakenWeather.drawSoftwareOverlay?.(g, project, effects);
      }
    }
    if (lighting && window.KrakenLighting) {
      if (project.ambient) {
        const t = window.KrakenLighting.tint(project);
        if (t) { g.save(); g.globalCompositeOperation = "multiply"; g.globalAlpha = t.alpha; g.fillStyle = t.color; g.fillRect(0, 0, project.width, project.height); g.restore(); }
        g.save(); g.globalAlpha = window.KrakenLighting.darkness(project) * 0.7; g.fillStyle = "#000"; g.fillRect(0, 0, project.width, project.height); g.restore();
      }
      [...(project.lights || [])].sort((a, b) => !!a.inverse - !!b.inverse).forEach((l) => {
        if (l.on !== false) window.KrakenLighting.paint(g, l, srcGrid, 0);
      });
    }
    if (grid) window.KrakenGrid.paint(g, project, scale);
    g.restore();

    const mime = format === "webp" ? "image/webp" : format === "jpeg" ? "image/jpeg" : "image/png";
    const encoded = mime === "image/png" ? q.toDataURL(mime) : q.toDataURL(mime, Math.min(1, Math.max(0.1, Number(quality) || 0.9)));
    if (encoded === "data:,") throw Error("This map is too large to export as one image.");
    return encoded;
  }
  function pickAssetFromObject(objectId) {
    const obj = p.objects.find(o => o.id === objectId);
    if (!obj) return false;
    const art = assets.find(a => a.id === obj.assetId);
    if (!art) { toast("Source artwork is not in the active library.", true); return false; }
    asset = art.id;
    im(art.id);
    switchMode("paint", false);
    if ($("#paintTool")) { $("#paintTool").value = "stamp"; $("#paintTool").dispatchEvent(new Event("change")); }
    active("select");
    window.KrakenStamp?.setPalette?.([art.id], {multi: false});
    toast(`Picked "${art.name}" (${art.sourcePack || "Library"})`);
    return true;
  }
  function selectSimilarObjects(objectId) {
    const obj = p.objects.find(o => o.id === objectId);
    if (!obj) return [];
    const matches = p.objects.filter(o => o.assetId === obj.assetId && o.visible !== false && !window.KrakenLayers?.hidden(o)).map(o => o.id);
    window.KrakenBeta02?.setSelection?.(matches);
    toast(`Selected ${matches.length} matching "${obj.name}" object${matches.length === 1 ? "" : "s"}.`);
    return matches;
  }

  function validProject(value) {
    if (
      !value ||
      value.version !== 1 ||
      !Array.isArray(value.objects) ||
      !Array.isArray(value.walls)
    )
      throw Error("Unsupported map project.");
    const v = JSON.parse(JSON.stringify(value));
    if (v.atlas != null) window.KrakenAtlasModel.validate(v.atlas);
    function check(obj, key, lo = -1000000, hi = 1000000, def) {
      if (obj[key] === undefined && def !== undefined) obj[key] = def;
      if (
        typeof obj[key] !== "number" ||
        !Number.isFinite(obj[key]) ||
        obj[key] < lo ||
        obj[key] > hi
      )
        throw Error(key + " must be between " + lo + " and " + hi + ".");
    }
    check(v, "width", 100, 16384);
    check(v, "height", 100, 16384);
    check(v, "grid", 5, 1000);
    if (v.gridY != null) check(v, "gridY", 5, 1000);
    if (
      !Number.isInteger(v.width) ||
      !Number.isInteger(v.height) ||
      v.width * v.height > 120000000
    )
      throw Error("Use whole-pixel map dimensions up to 120 million pixels.");
    if (!/^#[0-9a-f]{6}$/i.test(v.background))
      throw Error("Choose a valid background color.");
    v.name = String(v.name || "Untitled Map").slice(0, 120);
    for (const key of ["objects", "walls", "lights", "effects"]) {
      v[key] ??= [];
      if (!Array.isArray(v[key]) || v[key].length > (key === "walls" ? 50000 : 5000))
        throw Error("Invalid or too many " + key + ".");
      v[key].forEach((o) => {
        if (!o || typeof o !== "object") throw Error("Invalid map item.");
        o.id = String(o.id || id("item"));
      });
    }
    for (const o of v.objects) {
      if (typeof o.assetId !== "string")
        throw Error("An artwork reference is missing.");
      o.name = String(o.name || "Artwork");
      check(o, "x");
      check(o, "y");
      check(o, "width", 1, 100000);
      check(o, "height", 1, 100000);
      check(o, "rotation", -1000000, 1000000, 0);
    }
    v.walls = v.walls.map((o) => window.KrakenLOS.normalizeWall(o));
    v.regions ??= [];
    if (!Array.isArray(v.regions) || v.regions.length > 2000) throw Error("Invalid or too many traps and regions.");
    v.regions = v.regions.map((r) => window.KrakenRegions.normalize(r));
    v.sounds ??= [];
    if (!Array.isArray(v.sounds) || v.sounds.length > 60) throw Error("Invalid or too many sounds (60 at most).");
    v.sounds = v.sounds.map((o) => window.KrakenSounds.normalize(o));
    v.vfxProps ??= [];
    if (!Array.isArray(v.vfxProps) || v.vfxProps.length > 80) throw Error("Invalid or too many hazards (80 at most).");
    v.vfxProps = v.vfxProps.map((o) => window.KrakenHazards.normalize(o)).filter(Boolean);
    if (v.gridOffset) v.gridOffset = { x: Number(v.gridOffset.x) || 0, y: Number(v.gridOffset.y) || 0 };
    for (const o of v.lights) {
      check(o, "x");
      check(o, "y");
      check(o, "bright", 0, 10000);
      check(o, "dim", 0.01, 10000);
      if (o.dim < o.bright)
        throw Error("Dim radius must be at least the bright radius.");
      if (!/^#[0-9a-f]{6}$/i.test(o.color)) throw Error("Invalid light color.");
    }
    if (window.KrakenLighting) {
      v.lights = v.lights.map((o) => window.KrakenLighting.normalizeLight(o));
      const ambient = window.KrakenLighting.normalizeAmbient(v.ambient);
      if (ambient) v.ambient = ambient; else delete v.ambient;
    }
    v.effects = v.effects.map((o) => window.KrakenWeather.normalize(o, v.width, v.height));
    return v;
  }
  function deleteSelected() {
    if (p.lights.some(l => l.id === sel)) return window.KrakenLighting.remove(sel);
    if(window.KrakenBeta02?.deleteSelection())return;
    const f = found();
    if (!f[0]) return;
    snap();
    p[f[1]].splice(p[f[1]].indexOf(f[0]), 1);
    sel = null;
    store();
    draw();
  }
  function switchMode(next, resetAsset = true) {
    hand = false;
    updatePanCursor();
    window.KrakenAtlas?.cancel();window.KrakenTrace?.stop();
    window.KrakenOpenings?.cancel();
    mode = next;
    if (resetAsset) asset = null;
    active(mode === "lighting" ? "light" : "select");
    window.KrakenBeta02?.modeChanged(next);
    window.KrakenWallArt?.modeChanged(next);
    window.KrakenWater?.modeChanged?.(next);
    window.KrakenLOS?.modeChanged(next);
    window.KrakenGrid?.modeChanged(next);
    window.KrakenRegions?.modeChanged(next);
    window.KrakenSounds?.modeChanged(next);
    window.KrakenHazards?.modeChanged(next);
    window.KrakenWeather?.modeChanged(next);
    window.KrakenPlay?.modeChanged(next);
    document
      .querySelectorAll("[data-mode]")
      .forEach((b) => {
        b.classList.toggle("active", b.dataset.mode === mode);
        b.setAttribute("aria-pressed", String(b.dataset.mode === mode));
      });
    document
      .querySelectorAll("[data-panel]")
      .forEach((panel) => (panel.hidden = panel.dataset.panel !== mode));
    $("#modeLabel").textContent = {
      view: "VIEW",
      layers: "LAYERS",
      paint: "PAINT · ARTWORK",
      rooms: "BUILD ROOMS",
      atlas: "FLOORS & ENCOUNTER STATES",
      fx: "EFFECTS",
      los: "WALLS & DOORS · LINE OF SIGHT",
      lighting: "LIGHTING",
      grid: "GRID & MAP SIZE",
      regions: "TRAPS & REGIONS",
      sounds: "SOUNDS",
      hazards: "ANIMATED HAZARDS & PROPS",
      play: "PLAY TEST",
      vision: "PLAYER VISION",
    }[mode];
    window.KrakenRooms?.modeChanged(mode);
    if (["grid", "play", "rooms", "atlas", "regions", "sounds", "hazards"].includes(mode)) {
      sel = null;
      window.KrakenBeta02?.clearSelection?.();
    }
    window.KrakenLighting?.modeChanged(next);
    window.KrakenStamp?.modeChanged?.(mode);
    window.KrakenWorkspace?.modeChanged?.(mode);
    if (mode === "paint") {
      document.body.classList.remove("library-hidden");
      $("#libraryBtn")?.setAttribute("aria-pressed", "true");
    }
    showAssets();
    draw();
  }
  $("#refreshAssets").onclick = getAssets;
  $("#assetSearch").oninput = showAssets;
  $("#assetMore").onclick = () => { assetPage += 1; showAssets(); };
  document.querySelectorAll("[data-tool]").forEach(
    (b) =>
      (b.onclick = () => {
        asset = null;
        active(b.dataset.tool);
        showAssets();
      }),
  );
  document
    .querySelectorAll("[data-mode]")
    .forEach((b) => (b.onclick = () => switchMode(b.dataset.mode)));
  if ($("#railFit")) $("#railFit").onclick = fit;
  $("#viewFit").onclick = fit;
  if ($("#railDelete")) $("#railDelete").onclick = deleteSelected;
  if ($("#eraseTool")) $("#eraseTool").onclick = deleteSelected;
  $("#panTool").onclick = () => {
    hand = !hand;
    updatePanCursor();
    active(tool);
  };
  if ($("#drawTool")) $("#drawTool").onclick = () => switchMode(mode === "fx" ? "fx" : "los");
  if ($("#addAsset")) $("#addAsset").onclick = () => switchMode("paint");
  $("#libraryBtn").onclick = () => {
    const hidden = document.body.classList.toggle("library-hidden");
    $("#libraryBtn").setAttribute("aria-pressed", String(!hidden));
    draw();
  };
  $("#previewLighting").onchange = draw;
  // Use Grid Snap: the map's one grid snap (walls, doors and art), kept with the map as the GM leaves it.
  $("#snapToggle").onchange = (e) => {
    p.wallGridSnap = e.target.checked;
    p.gridSnapChosen = true;
    store();
    draw();
    window.KrakenLOS?.refresh?.();
  };
  if ($("#snapStep")) $("#snapStep").onchange = (e) => {
    const v = Number(e.target.value);
    if (v === 1 || v === 0.5 || v === 0.25) { p.snapStep = v; store(); draw(); }
  };
  $("#undoBtn").onclick = back;
  $("#redoBtn").onclick = forward;
  $("#newBtn").onclick = () => {
    if (window.KrakenShell) return window.KrakenShell.newBlank();
    if (
      dirty &&
      !confirm(
        "Start a new map? Save JSON or Portable ZIP first to keep your changes.",
      )
    )
      return;
    p = blank();
    asset = sel = null;
    undo = [];
    redo = [];
    $("#projectName").value = p.name;
    store();
    switchMode("view");
    fit();
  };
  $("#projectName").onchange = () => {
    snap();
    p.name = $("#projectName").value || "Untitled Map";
    store();
    window.KrakenShell?.syncTitle?.();
  };
  function filename(ext,name = p.name) {
    return (name || "Maelstrom Map").replace(/[<>:"/\\|?*]/g, "-") + ext;
  }
  $("#saveBtn").onclick = () => {
    p.name = $("#projectName").value || "Untitled Map";
    down(
      new Blob([JSON.stringify(p, null, 2)], { type: "application/json" }),
      filename(".json"),
    );
    dirty = false;
    $("#savedState").textContent = "SAVED";
    window.KrakenShell?.markSaved();
  };
  $("#openBtn").onclick = () => $("#fileInput").click();
  $("#fileInput").onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      let candidate;
      let additional = [], skipped = [];
      if (/\.(zip|dd2vtt|df2vtt|uvtt|dungeondraft_map)$/i.test(f.name)) {
        if (/\.dungeondraft_map$/i.test(f.name)) toast("Finding and opening the Dungeondraft exports…");
        // Picked in Maelstrom's own dialog: where it is, so a Dungeondraft project finds its exports.
        const source = window.KrakenPickedPath && window.KrakenPickedPath.split(/[\\/]/).pop() === f.name ? "&source=" + encodeURIComponent(window.KrakenPickedPath) : "";
        const r = await fetch("/api/import?name=" + encodeURIComponent(f.name) + source, { method: "POST", body: f });
        if (!r.ok) throw Error((await r.json()).error);
        const data = await r.json();
        candidate = validProject(data.project || data);
        additional = (data.additionalProjects || []).map(validProject);
        skipped = data.skippedExports || [];
        await getAssets();
      } else candidate = validProject(JSON.parse(await f.text()));
      if (window.KrakenShell) {
        const shell = window.KrakenShell;
        shell.openDocument(candidate);
        const tab = shell.active;
        for (const project of additional) shell.openDocument(project);
        if (additional.length) shell.selectTab(tab);
        const result = additional.length ? `Opened ${additional.length + 1} Dungeondraft exports` : "Opened " + candidate.name;
        toast(result + (skipped.length ? `. Could not open ${skipped.join("; ")}` : ""), skipped.length > 0);
        e.target.value = "";
        return;
      }
      p = candidate;
      asset = sel = null;
      undo = [];
      redo = [];
      imgs.clear();
      $("#projectName").value = p.name;
      store();
      switchMode("view");
      fit();
      toast("Project opened");
    } catch (error) {
      toast("Could not open project: " + error.message, true);
    }
    e.target.value = "";
  };
  $("#portableBtn").onclick = async () => {
    try {
      const r = await post("/api/portable", { project: validProject(p) });
      down(await r.blob(), filename(".maelstrom.zip"));
      toast("Portable project saved with its artwork");
    } catch (e) {
      toast("Portable export failed: " + e.message, true);
    }
  };

  if ($("#exportBtn")) $("#exportBtn").onclick = async () => {
    const button = $("#exportBtn");
    button.disabled = true;
    button.textContent = "Exporting…";
    try {
      validProject(p);
      const out = window.KrakenLayers?.forExport(p) || p;
      if (out.atlas) {out.name=window.KrakenAtlasModel.sceneName(out);delete out.atlas;}
      const r = await post("/api/export", { project: out, image: await flat() });
      down(await r.blob(), filename(".mod",out.name));
      toast("Fantasy Grounds export downloaded");
    } catch (e) {
      toast("FG export failed: " + e.message, true);
    } finally {
      button.disabled = false;
      button.textContent = "Export for Fantasy Grounds";
    }
  };
  async function exportScene(button, target, suffix) {
    const label = button.textContent;
    button.disabled = true;
    button.textContent = "Exporting…";
    try {
      validProject(p);
      const out = window.KrakenLayers?.forExport(p) || p;
      if (out.atlas) {out.name=window.KrakenAtlasModel.sceneName(out);delete out.atlas;}
      const r = await post("/api/export/foundry", { project: out, image: await flat() });
      down(await r.blob(), filename(suffix,out.name));
      toast(target === "Foundry" ? "Foundry VTT package downloaded. Unzip into Foundry's Data/modules folder." : "Maelstrom VTT bundle downloaded. Open it using Maelstrom's Open map command.");
    } catch (e) {
      toast(target + " export failed: " + e.message, true);
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  }
  if ($("#exportFoundryBtn")) $("#exportFoundryBtn").onclick = e => exportScene(e.currentTarget, "Foundry", "-foundry.zip");
  if ($("#exportMaelstromBtn")) $("#exportMaelstromBtn").onclick = e => exportScene(e.currentTarget, "Maelstrom", "-maelstrom.zip");
  window.addEventListener("keydown", (e) => {
    const activeEl = document.activeElement;
    const inFormControl = !!activeEl && (activeEl.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(activeEl.tagName));
    if (
      e.key === "Delete" && !e.defaultPrevented && !overlayBlocking() && mode !== "play" &&
      !inFormControl
    )
      deleteSelected();
  });
  window.KrakenStudio={
    get project(){return p},get assets(){return assets},get selected(){return sel},set selected(value){sel=value},
    get asset(){return asset},set asset(value){asset=value},get tool(){return tool},get zoom(){return z},get mode(){return mode},
    snapshot:snap,save:store,draw,fit,point:pt,snap:grid,image:im,toast,active,switchMode,refreshAssets:getAssets,
    addAsset(value){if(!assets.some(a=>a.id===value.id))assets.push(value);showAssets()},
    // Many at once (a Dungeondraft pack's thousands): one look-up set, one redraw of the library.
    addAssets(list){const have=new Set(assets.map(a=>a.id));for(const value of list)if(!have.has(value.id)){have.add(value.id);assets.push(value)}showAssets()},
    showAssets,isLibraryAsset,flat,artworkSize,validate:validProject,pickAssetFromObject,selectSimilarObjects,
    centerOn(q){const box=$("#viewport").getBoundingClientRect();z=Math.max(.6,z);pan={x:box.width/2-q.x*z,y:box.height/2-q.y*z};draw()},
    // The map as the editor draws it, at full size (walls, lights, grid as asked), once every picture has loaded.
    async capture(options={}){await loaded();const selected=sel;sel=null;look={grid:options.grid!==false,walls:options.walls!==false,regions:options.walls!==false,lighting:!!options.lighting};try{draw();return c.toDataURL("image/png")}finally{sel=selected;look=null;draw()}},
    loaded,
    replace(value){const next=validProject(value);snap();p=next;sel=asset=null;$('#projectName').value=p.name;store();draw()},
    blank,
    getDocument(){return {project:p,undo,redo,dirty,view:{z,pan:{...pan}}}},
    setDocument(doc){window.KrakenRooms?.cancel();window.KrakenOpenings?.cancel();window.KrakenStamp?.clear?.();window.KrakenBeta02?.clearSelection?.();if(p!==doc.project)revision++;p=doc.project;undo=doc.undo||[];redo=doc.redo||[];dirty=!!doc.dirty;sel=asset=null;
      $('#projectName').value=p.name;$('#savedState').textContent=dirty?'UNSAVED':'SAVED';
      if(doc.view){z=doc.view.z;pan={...doc.view.pan};draw()}else fit();layers()},
    openDocument(value){if(window.KrakenShell)return window.KrakenShell.openDocument(value);this.replace(value);fit()},
    markSaved(project=p){if(project===p){dirty=false;$('#savedState').textContent='SAVED'}window.KrakenShell?.markSaved(project)},
    get dirty(){return dirty},get revision(){return revision},
    select(value){sel=value;asset=null;active('select');draw()},
  };
  try {
    const saved = JSON.parse(localStorage.getItem("kraken-map-autosave"));
    if (saved) {
      p = validProject(saved);
      dirty = true;
    }
  } catch {
    toast("Previous autosave could not be restored.", true);
  }
  $("#projectName").value = p.name;
  draw();
  window.KrakenStudio.ready = getAssets();
  switchMode("view");
  requestAnimationFrame(fit);
})();
