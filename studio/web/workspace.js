/* Workspace controls, studio shell chrome, dock tabs, contextual sub-tools, and export details. */
(() => {
  'use strict';
  const S = window.KrakenStudio, $ = s => document.querySelector(s);
  const dialog = $('#exportDialog'), focus = $('#focusBtn');
  const promptDialog = $('#workspacePrompt'), promptInput = $('#workspacePromptInput');
  let lastEditMode = 'view';

  const ask = ({title, message = '', value = null, accept = 'Save'}) => new Promise(resolve => {
    const text = value !== null;
    $('#workspacePromptTitle').textContent = title;
    $('#workspacePromptText').textContent = message;
    $('#workspacePromptText').hidden = !message;
    $('#workspacePromptAccept').textContent = accept;
    promptInput.hidden = !text;
    promptInput.required = text;
    promptInput.value = value ?? '';
    promptDialog.returnValue = 'cancel';
    const cancelBtn = $('#workspacePromptCancel');
    if (cancelBtn) cancelBtn.onclick = () => promptDialog.close('cancel');
    promptDialog.addEventListener('close', () => resolve(promptDialog.returnValue === 'accept' && (text ? promptInput.value.trim() : true)), {once: true});
    promptDialog.showModal();
    if (text) { promptInput.focus(); promptInput.select(); }
  });

  function isTextInput(el) {
    if (!el) return false;
    if (el.isContentEditable || el.tagName === 'TEXTAREA') return true;
    if (el.tagName === 'INPUT') {
      return !['checkbox', 'radio', 'range', 'color', 'button', 'submit', 'reset'].includes((el.type || 'text').toLowerCase());
    }
    return false;
  }

  // ---- Right Dock Tabs (Inspector / Layers / Floors) ---------------------------
  function setDock(name) {
    document.querySelectorAll('.dock-tab').forEach(btn => {
      const on = btn.dataset.dock === name;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', String(on));
    });
    document.querySelectorAll('[data-dock-pane]').forEach(pane => {
      pane.hidden = pane.dataset.dockPane !== name;
    });
    if (name === 'layers') window.KrakenLayers?.render?.();
    if (name === 'atlas') {
      const panel = $('#atlasPanel');
      if (panel) panel.hidden = false;
      S.draw();
    }
  }
  document.querySelectorAll('.dock-tab').forEach(btn => {
    btn.onclick = () => {
      const target = btn.dataset.dock;
      if (target === 'atlas') { S.switchMode('atlas'); return; }
      if (target === 'tool' && (S.mode === 'layers' || S.mode === 'atlas')) {
        S.switchMode(lastEditMode === 'layers' || lastEditMode === 'atlas' ? 'view' : lastEditMode);
        return;
      }
      setDock(target);
    };
  });

  // ---- Top-level Edit | Play Test Switch ---------------------------------------
  const wsEdit = $('#wsEditBtn'), wsPlay = $('#wsPlayBtn');
  function syncWorkspaceSwitch(mode) {
    const playing = mode === 'play';
    document.body.classList.toggle('play-workspace', playing);
    wsEdit?.classList.toggle('active', !playing);
    wsEdit?.setAttribute('aria-pressed', String(!playing));
    wsPlay?.classList.toggle('active', playing);
    wsPlay?.setAttribute('aria-pressed', String(playing));
    if (!playing && mode !== 'layers' && mode !== 'atlas') lastEditMode = mode;
  }
  if (wsEdit) wsEdit.onclick = () => { if (S.mode === 'play') S.switchMode(lastEditMode || 'view'); };
  if (wsPlay) wsPlay.onclick = () => { if (S.mode !== 'play') S.switchMode('play'); };

  // ---- Contextual Sub-Tool Strip above Canvas ----------------------------------
  function renderCtxTools(mode) {
    const host = $('#ctxTools');
    if (!host) return;
    host.replaceChildren();
    const addPill = (label, active, onClick, title = '') => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ctx-pill' + (active ? ' active' : '');
      b.setAttribute('aria-pressed', String(!!active));
      b.textContent = label;
      if (title) b.title = title;
      b.onclick = onClick;
      host.append(b);
    };
    const addSep = () => { const s = document.createElement('span'); s.className = 'ctx-sep'; host.append(s); };

    if (mode === 'paint') {
      const sel = $('#paintTool');
      if (!sel) return;
      const items = [
        ['stamp', 'Stamp', 'Click to stamp; Ctrl+click multiple art pieces for randomized stamping'],
        ['texture', 'Texture', 'Soft-edged terrain paint brush & 1-click full-map fill'],
        ['scatter', 'Scatter', 'Drag to scatter multiple items along a stroke'],
        ['wall', 'Path / Wall', 'Draw smooth curved paths, tapered cliffs, roads, coastlines, and walls'],
        ['water', 'Water', 'Paint rivers, lakes, and ponds with automatic animated Water weather masking'],
      ];
      for (const [val, label, tip] of items) {
        addPill(label, sel.value === val, () => {
          sel.value = val;
          sel.dispatchEvent(new Event('change'));
          renderCtxTools('paint');
        }, tip);
      }
    } else if (mode === 'rooms') {
      const sel = $('#roomShape');
      if (!sel) return;
      const build = [['box', 'Rect'], ['ellipse', 'Oval'], ['hex', 'Hex'], ['polygon', 'Poly'], ['fill', 'Fill walls']];
      const edit = [['reshape', 'Reshape'], ['slide', 'Slide door'], ['mount', 'Mount']];
      for (const [val, label] of build) {
        addPill(label, sel.value === val, () => { sel.value = val; sel.dispatchEvent(new Event('change')); renderCtxTools('rooms'); });
      }
      addSep();
      for (const [val, label] of edit) {
        addPill(label, sel.value === val, () => { sel.value = val; sel.dispatchEvent(new Event('change')); renderCtxTools('rooms'); });
      }
    } else if (mode === 'los') {
      const openSel = $('#openingKind');
      if (!openSel) return;
      const cur = openSel.value;
      const items = [['', 'Draw walls'], ['door', 'Cut door'], ['window', 'Cut window'], ['bars', 'Cut bars'], ['breach', 'Breach']];
      for (const [val, label] of items) {
        addPill(label, cur === val, () => {
          openSel.value = val;
          openSel.dispatchEvent(new Event('change'));
          renderCtxTools('los');
        });
      }
    }
  }
  function syncWaterRail(mode = S.mode) {
    const waterBtn = $('#waterRailBtn');
    const artBtn = document.querySelector('[data-mode="paint"]');
    const isWater = mode === 'paint' && $('#paintTool')?.value === 'water';
    if (waterBtn) {
      waterBtn.classList.toggle('active', isWater);
      waterBtn.setAttribute('aria-pressed', String(isWater));
    }
    if (artBtn && mode === 'paint') {
      artBtn.classList.toggle('active', !isWater);
      artBtn.setAttribute('aria-pressed', String(!isWater));
    }
    const lbl = $('#modeLabel');
    if (lbl && mode === 'paint') lbl.textContent = isWater ? 'WATER & LIQUIDS' : 'PAINT · ARTWORK';
  }
  $('#waterRailBtn')?.addEventListener('click', () => {
    const sel = $('#paintTool');
    if (sel) {
      sel.value = 'water';
      sel.dispatchEvent(new Event('change'));
    }
    S.switchMode('paint', false);
    syncWaterRail('paint');
  });
  $('#paintTool')?.addEventListener('change', () => {
    if (S.mode === 'paint') {
      renderCtxTools('paint');
      syncWaterRail('paint');
    }
  });
  $('#roomShape')?.addEventListener('change', () => { if (S.mode === 'rooms') renderCtxTools('rooms'); });
  $('#openingKind')?.addEventListener('change', () => { if (S.mode === 'los') renderCtxTools('los'); });

  function modeChanged(mode) {
    syncWorkspaceSwitch(mode);
    if (mode === 'layers') setDock('layers');
    else if (mode === 'atlas') setDock('atlas');
    else setDock('tool');
    renderCtxTools(mode);
    syncWaterRail(mode);
    // Keep canvas hint accurate in every mode.
    const hint = $('#canvasHint');
    if (hint) {
      const defaults = {
        view: 'Drag artwork to move · Drag empty space to box-select · Right-click item for actions',
        layers: 'Organize art layers on the right · Click any item to select it',
        atlas: 'Click the plan to move the building section line · Switch floors in the right dock',
        paint: $('#paintTool')?.value === 'water'
          ? 'Water brush · Drag on the map to paint water · Shift erases · [ / ] brush size'
          : 'Pick artwork in the bottom tray · Click to stamp (Ctrl+click art to multi-select)',
        grid: 'Adjust map size & grid on the right · Click Draw the grid to trace a square',
      };
      if (defaults[mode]) hint.textContent = defaults[mode];
    }
  }

  // ---- Bottom Art Drawer Resize & Collapse -------------------------------------
  const DRAWER_KEY = 'maelstrom-drawer-height';
  const savedHeight = Number(localStorage.getItem(DRAWER_KEY));
  if (savedHeight >= 150 && savedHeight <= 460) {
    document.documentElement.style.setProperty('--drawer-height', savedHeight + 'px');
  }
  const resizeBar = $('#drawerResize');
  if (resizeBar) {
    resizeBar.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      e.preventDefault();
      resizeBar.setPointerCapture(e.pointerId);
      const startY = e.clientY;
      const drawer = $('.art-drawer');
      const startH = drawer.getBoundingClientRect().height;
      const move = ev => {
        const next = Math.round(Math.min(460, Math.max(150, startH + (startY - ev.clientY))));
        document.documentElement.style.setProperty('--drawer-height', next + 'px');
        localStorage.setItem(DRAWER_KEY, String(next));
      };
      const up = () => {
        resizeBar.removeEventListener('pointermove', move);
        resizeBar.removeEventListener('pointerup', up);
        resizeBar.removeEventListener('pointercancel', up);
        S.draw();
      };
      resizeBar.addEventListener('pointermove', move);
      resizeBar.addEventListener('pointerup', up);
      resizeBar.addEventListener('pointercancel', up);
    });
  }
  $('#drawerCollapse')?.addEventListener('click', () => {
    document.body.classList.add('library-hidden');
    $('#libraryBtn')?.setAttribute('aria-pressed', 'false');
    S.draw();
  });

  // ---- Canvas Focus & Smooth Resize Handling -----------------------------------
  function toggleFocus() {
    const on = document.body.classList.toggle('canvas-focus');
    focus.setAttribute('aria-pressed', String(on));
    focus.textContent = on ? 'Show panels' : 'Focus';
    requestAnimationFrame(() => S.fit());
  }
  focus.onclick = toggleFocus;

  const vp = $('#viewport');
  if (vp && typeof ResizeObserver !== 'undefined') {
    let lastW = 0, lastH = 0, resizeTimer = 0;
    new ResizeObserver(entries => {
      const {width, height} = entries[0].contentRect;
      if (!width || !height) return;
      if (lastW && lastH && (Math.abs(width - lastW) > 24 || Math.abs(height - lastH) > 24)) {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => { if (!document.body.classList.contains('no-map')) S.fit(); }, 120);
      }
      lastW = width; lastH = height;
    }).observe(vp);
  }

  // ---- Shortcuts Dialog & Global Studio Hotkeys --------------------------------
  const shortcutsDialog = $('#shortcutsDialog');
  $('#shortcutsBtn')?.addEventListener('click', () => shortcutsDialog?.showModal());

  window.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey ||
        document.querySelector('dialog[open]') || isTextInput(document.activeElement)) return;
    if (e.key === '?') {
      e.preventDefault();
      shortcutsDialog?.showModal();
      return;
    }
    if (document.body.classList.contains('no-map') || document.body.classList.contains('start-shown')) return;
    if (e.shiftKey && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      toggleFocus();
      return;
    }
    if (e.key === '/') {
      e.preventDefault();
      if (document.body.classList.contains('canvas-focus')) toggleFocus();
      if (document.body.classList.contains('library-hidden')) $('#libraryBtn').click();
      const shelfOpen = $('.assets')?.classList.contains('shelf-open');
      (shelfOpen ? $('#shelfQuery') : $('#assetSearch'))?.focus();
      return;
    }
    if (S.mode === 'play' || e.shiftKey) return;
    if (e.key.toLowerCase() === 'i' && S.selected) {
      e.preventDefault();
      S.pickAssetFromObject?.(S.selected);
      return;
    }
    const toolMap = {s: 'view', b: 'paint', r: 'rooms', w: 'los', l: 'lighting', e: 'fx', x: 'hazards', t: 'regions', g: 'grid'};
    const nextMode = toolMap[e.key.toLowerCase()];
    if (nextMode) {
      e.preventDefault();
      S.switchMode(nextMode);
    }
  });

  // ---- Right-Click Canvas Context Menu (View mode) -----------------------------
  const menu = $('#canvasMenu');
  function closeMenu() { if (menu) menu.hidden = true; }
  $('#mapCanvas')?.addEventListener('contextmenu', e => {
    if (S.mode !== 'view' || !menu) return;
    const pt = S.point(e);
    const hit = S.project.objects.slice().reverse().find(o =>
      o.visible !== false && !o.locked && !window.KrakenLayers?.locked(o) && !window.KrakenLayers?.hidden(o) &&
      window.KrakenEditorCore.rotatedHitTest(o, pt));
    if (!hit) { closeMenu(); return; }
    e.preventDefault();
    if (!window.KrakenBeta02?.selectionInfo?.().ids?.includes(hit.id)) {
      window.KrakenBeta02?.setSelection?.([hit.id]);
    }
    const box = vp.getBoundingClientRect();
    menu.hidden = false;
    const mw = menu.offsetWidth || 180, mh = menu.offsetHeight || 220;
    const left = Math.max(8, Math.min(box.width - mw - 8, e.clientX - box.left));
    const top = Math.max(8, Math.min(box.height - mh - 8, e.clientY - box.top));
    menu.style.left = left + 'px';
    menu.style.top = top + 'px';
  });
  document.addEventListener('pointerdown', e => { if (menu && !menu.hidden && !e.target.closest('#canvasMenu')) closeMenu(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });
  menu?.querySelectorAll('[data-cm]').forEach(btn => {
    btn.onclick = () => {
      const action = btn.dataset.cm;
      closeMenu();
      const selIds = new Set(window.KrakenBeta02?.selectionInfo?.().ids || (S.selected ? [S.selected] : []));
      const targets = S.project.objects.filter(o => selIds.has(o.id));
      if (action === 'pick' && targets[0]) S.pickAssetFromObject?.(targets[0].id);
      else if (action === 'similar' && targets[0]) S.selectSimilarObjects?.(targets[0].id);
      else if (action === 'duplicate') window.KrakenBeta02?.duplicate?.();
      else if (action === 'lock') $('#lockBtn')?.click();
      else if (action === 'assembly') $('#prefabSaveBtn')?.click();
      else if (action === 'behind-rooms' && targets.length) {
        S.snapshot();
        window.KrakenLayers?.ensure?.(S.project);
        let ext = S.project.layers.find(l => l.id === 'exterior');
        if (!ext) {
          ext = {id: 'exterior', name: 'Exterior', visible: true, locked: false};
          const roomsAt = S.project.layers.findIndex(l => l.id === 'room-surfaces');
          const insertAt = roomsAt >= 0 ? roomsAt : Math.min(1, S.project.layers.length);
          S.project.layers.splice(insertAt, 0, ext);
        }
        for (const o of targets) o.layer = ext.id;
        S.save(); S.draw();
        S.toast(`Moved ${targets.length} item${targets.length === 1 ? '' : 's'} to ${ext.name} (behind rooms).`);
      }
      else if (action === 'delete') window.KrakenBeta02?.deleteSelection?.();
      else if (targets.length && ['flipX', 'flipY', 'roof', 'shadow'].includes(action)) {
        S.snapshot();
        for (const o of targets) {
          if (o[action]) delete o[action]; else o[action] = true;
        }
        S.save(); S.draw();
      }
    };
  });

  // ---- Pro Export Options Dialog (VTTs, Universal VTT, & Images) ---------------
  const EXPORT_META = {
    maelstrom: {label: 'Export for Maelstrom VTT', desc: 'Native scene bundle (.zip) with walls, dynamic lights, animated weather, regions, and multi-floor stairs.'},
    foundry: {label: 'Export for Foundry VTT', desc: 'Foundry scene package (.zip) with native walls, doors, lights, regions, and stair teleports.'},
    fg: {label: 'Export for Fantasy Grounds', desc: 'Fantasy Grounds Unity (.mod) with line of sight occluders, lights, weather masks, and GM pins.'},
    uvtt: {label: 'Export Universal VTT (.dd2vtt)', desc: 'Universal VTT file (.dd2vtt) with walls, doors, windows, lights, and ambient — works in Roll20, Owlbear Rodeo, Alchemy, AboveVTT, Foundry UVTT, and Dungeondraft importers.'},
    webp: {label: 'Export WebP Image', desc: 'Compact high-quality WebP image — ideal for web VTTs and sharing.'},
    png: {label: 'Export PNG Image', desc: 'Lossless full-resolution PNG image — ideal for printing or further editing.'},
    jpeg: {label: 'Export JPEG Image', desc: 'Standard JPEG image with adjustable quality and small file size.'},
  };
  let exportBusy = false;

  function syncExportForm() {
    const p = S.project, target = $('#exportTarget').value;
    const isImage = ['png', 'webp', 'jpeg'].includes(target);
    const isUvtt = target === 'uvtt';
    const isVtt = ['maelstrom', 'foundry', 'fg'].includes(target);
    const meta = EXPORT_META[target] || EXPORT_META.maelstrom;
    $('#exportTargetDesc').textContent = meta.desc;
    $('#exportGoBtn').textContent = meta.label;
    $('#exportQualityRow').hidden = !['webp', 'jpeg', 'uvtt'].includes(target);
    $('#exportKeepLayersRow').hidden = !isVtt;
    $('#exportPpiGroup').hidden = isVtt;
    $('#exportCropGroup').hidden = !isImage;
    const sceneCount = window.MaelstromAtlasExport?.count?.() || 1;
    $('#exportAllScenesRow').hidden = !isVtt || sceneCount < 2;
    if (sceneCount >= 2) $('#exportAllScenesLabel').textContent = `Export all ${sceneCount} floors & encounter states`;
    updateExportResolution();
  }

  function updateExportResolution() {
    const p = S.project, g = Number(p.grid) || 50;
    const target = $('#exportTarget').value;
    const ppi = ['maelstrom', 'foundry', 'fg'].includes(target) ? g : Math.max(20, Math.min(512, Number($('#exportPpi').value) || g));
    const isImage = ['png', 'webp', 'jpeg'].includes(target);
    const cw = isImage ? Math.max(1, Number($('#exportCropW').value) || (p.width / g)) : (p.width / g);
    const ch = isImage ? Math.max(1, Number($('#exportCropH').value) || (p.height / g)) : (p.height / g);
    const outW = Math.round(cw * ppi), outH = Math.round(ch * ppi);
    $('#exportResolution').textContent = `Output: ${outW.toLocaleString()} × ${outH.toLocaleString()} pixels (${Math.round(cw * 10) / 10} × ${Math.round(ch * 10) / 10} sq @ ${ppi} px/sq)`;
  }

  function resetCrop() {
    const p = S.project, g = Number(p.grid) || 50;
    $('#exportCropX').value = 0;
    $('#exportCropY').value = 0;
    $('#exportCropW').value = Math.round((p.width / g) * 10) / 10;
    $('#exportCropH').value = Math.round((p.height / g) * 10) / 10;
    updateExportResolution();
  }

  function explain() {
    const p = S.project, notes = [];
    if (p.atlas) notes.push('Multi-floor project: active view is ' + window.KrakenAtlasModel.sceneName(p) + '. Check "Export all floors & encounter states" to bundle every floor and stair link.');
    const live = (p.effects || []).filter(effect => effect.visible !== false && effect.polygons?.length !== 0);
    const counts = [[p.objects.length, 'artwork'], [p.walls.length, 'walls'], [p.lights.length, 'lights'], [live.length, 'effects'], [(p.vfxProps || []).length, 'hazards'], [(p.regions || []).length, 'regions'], [(p.sounds || []).length, 'sounds']];
    $('#exportSummary').textContent = `${p.name} · ${p.width} × ${p.height} px` + counts.filter(([n]) => n).map(([n, label]) => ` · ${n} ${label}`).join('');
    if (p.gridY && p.gridY !== p.grid) notes.push('Fantasy Grounds keeps non-square cell dimensions; Foundry and Universal VTT use square cells.');
    if (p.objects.some(o => o.roof)) notes.push('Enable "Separate art layers" to keep roof cutaways editable in Foundry and Maelstrom.');
    const available = new Set(S.assets.map(asset => asset.id));
    const missing = p.objects.filter(o => !available.has(o.assetId)).length;
    if (missing) notes.push(`${missing} artwork references are missing from the library. Reopen the source packs or portable ZIP before exporting.`);
    $('#exportNotes').replaceChildren(...notes.map(note => {
      const li = document.createElement('li'); li.textContent = note; return li;
    }));
    $('#exportNotes').hidden = !notes.length;

    // Populate per-layer checkboxes & overlay floor picker
    $('#exportKeepLayers').checked = !!p.exportLayers;
    const layers = p.layers || [];
    const layerBox = $('#exportLayerChecks');
    layerBox.replaceChildren(...layers.slice().reverse().map(l => {
      const lab = document.createElement('label');
      const cb = document.createElement('input');
      cb.type = 'checkbox'; cb.value = l.id; cb.checked = l.visible !== false;
      lab.append(cb, ' ', l.name);
      return lab;
    }));

    const levels = p.atlas?.levels || [];
    const overlayRow = $('#exportOverlayRow');
    overlayRow.hidden = levels.length < 2;
    if (levels.length >= 2) {
      const sel = $('#exportOverlayFloor');
      const activeId = p.atlas.active;
      sel.replaceChildren(new Option('None', ''), ...levels.filter(l => l.id !== activeId).map(l => new Option(l.name, l.id)));
    }

    const g = Math.round(Number(p.grid) || 100);
    $('#exportPpiPreset').value = 'native';
    $('#exportPpi').value = g;
    resetCrop();
    syncExportForm();
  }

  $('#exportTarget')?.addEventListener('change', syncExportForm);
  $('#exportQuality')?.addEventListener('input', e => { $('#exportQualityVal').textContent = e.target.value + '%'; });
  $('#exportBrightness')?.addEventListener('input', e => { $('#exportBrightnessVal').textContent = e.target.value + '%'; });
  $('#exportOverlayOpacity')?.addEventListener('input', e => { $('#exportOverlayOpacityVal').textContent = e.target.value + '%'; });
  $('#exportPpiPreset')?.addEventListener('change', e => {
    const v = e.target.value;
    if (v === 'native') $('#exportPpi').value = Math.round(Number(S.project.grid) || 100);
    else if (v !== 'custom') $('#exportPpi').value = Number(v);
    updateExportResolution();
  });
  $('#exportPpi')?.addEventListener('input', () => { $('#exportPpiPreset').value = 'custom'; updateExportResolution(); });
  for (const id of ['#exportCropX', '#exportCropY', '#exportCropW', '#exportCropH']) $(id)?.addEventListener('input', updateExportResolution);
  $('#exportCropReset')?.addEventListener('click', resetCrop);
  $('#exportCancelBtn')?.addEventListener('click', () => dialog.close());
  $('#exportOpen').onclick = () => { explain(); dialog.showModal(); };

  $('#exportGoBtn').onclick = async () => {
    if (exportBusy) return;
    const button = $('#exportGoBtn'), target = $('#exportTarget').value;
    const label = button.textContent;
    const p = S.project, g = Number(p.grid) || 50;
    const hiddenLayers = [...document.querySelectorAll('#exportLayerChecks input[type="checkbox"]')].filter(c => !c.checked).map(c => c.value);
    const quality = (Number($('#exportQuality').value) || 90) / 100;
    const brightness = (Number($('#exportBrightness').value) || 100) / 100;
    const filter = $('#exportFilter').value || 'none';
    const grid = $('#exportImageGrid').checked;
    const lighting = $('#exportLighting').checked;
    const weather = $('#exportWeather').checked;
    const exportLayers = $('#exportKeepLayers').checked;
    const ppi = Math.max(20, Math.min(512, Number($('#exportPpi').value) || g));
    let overlay = null;
    const overlayId = $('#exportOverlayFloor')?.value;
    if (overlayId && p.atlas?.levels) {
      const lv = p.atlas.levels.find(l => l.id === overlayId);
      if (lv?.base) overlay = {project: {...p, ...lv.base}, opacity: (Number($('#exportOverlayOpacity').value) || 40) / 100};
    }
    const baseName = (window.KrakenAtlasModel.sceneName(p) || p.name || 'map').replace(/[<>:"/\\|?*]/g, '-');

    exportBusy = true;
    button.disabled = true;
    try {
      if (['maelstrom', 'foundry', 'fg'].includes(target)) {
        const all = !$('#exportAllScenesRow').hidden && $('#exportAllScenes').checked;
        await window.MaelstromAtlasExport.write(button, target, all, {grid, lighting, weather, brightness, filter, hiddenLayers, exportLayers, overlay});
      } else if (target === 'uvtt') {
        button.textContent = 'Rendering map…';
        const out = window.KrakenLayers.forExport(structuredClone(p));
        if (out.atlas) { out.name = window.KrakenAtlasModel.sceneName(out); delete out.atlas; }
        const image = await S.flat({project: out, format: 'webp', quality, ppi, grid, lighting, weather, brightness, filter, hiddenLayers, overlay});
        button.textContent = 'Writing Universal VTT…';
        const res = await fetch('/api/export/uvtt', {
          method: 'POST', headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({project: out, image, bakedLighting: lighting}),
        });
        if (!res.ok) { const b = await res.json().catch(() => ({})); throw Error(b.error || 'HTTP ' + res.status); }
        const href = URL.createObjectURL(await res.blob());
        try { const a = document.createElement('a'); a.href = href; a.download = baseName + '.dd2vtt'; a.click(); }
        finally { setTimeout(() => URL.revokeObjectURL(href), 30000); }
        S.toast('Universal VTT (.dd2vtt) exported.');
      } else {
        button.textContent = 'Rendering image…';
        const cx = Number($('#exportCropX').value) || 0, cy = Number($('#exportCropY').value) || 0;
        const cw = Number($('#exportCropW').value) || (p.width / g), ch = Number($('#exportCropH').value) || (p.height / g);
        const fullW = Math.round((p.width / g) * 10) / 10, fullH = Math.round((p.height / g) * 10) / 10;
        const crop = (cx > 0 || cy > 0 || Math.abs(cw - fullW) > 0.05 || Math.abs(ch - fullH) > 0.05) ? {x: cx, y: cy, width: cw, height: ch} : null;
        const dataUrl = await S.flat({format: target, quality, ppi, grid, lighting, weather, brightness, filter, hiddenLayers, overlay, crop});
        const ext = target === 'jpeg' ? '.jpg' : '.' + target;
        const a = document.createElement('a'); a.href = dataUrl; a.download = baseName + ext; a.click();
        S.toast(`${target.toUpperCase()} image exported.`);
      }
    } catch (error) {
      S.toast('Export failed: ' + error.message, true);
    } finally {
      exportBusy = false;
      button.disabled = false;
      button.textContent = label;
      syncExportForm();
    }
  };

  window.KrakenWorkspace = {ask, setDock, modeChanged, renderCtxTools};
  modeChanged(S.mode || 'view');
})();
