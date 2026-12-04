/* Beta 02 editing tools share the original document and undo stack. */
(() => {
  'use strict';
  const S=window.KrakenStudio,K=window.KrakenEditorCore,$=s=>document.querySelector(s);
  const clone=v=>JSON.parse(JSON.stringify(v)),uid=k=>k+'-'+crypto.randomUUID();
  const all=()=>['objects','walls','lights','effects'].flatMap(key=>S.project[key]);
  let selection=new Set(),gesture=null,vision={x:800,y:500},visionEnabled=false,filter='all';
  let favorites=new Set(JSON.parse(localStorage.getItem('kraken-favorites')||'[]'));
  let recent=JSON.parse(localStorage.getItem('kraken-recent')||'[]');
  let assemblies=JSON.parse(localStorage.getItem('kraken-assemblies')||'[]');
  let saveTimer,lastDocument='',saveChain=Promise.resolve(),busy=false;
  let recoveryOwner=null,recoveryRevision=-1;
  const scatterPalette = new Set();
  const isScatterPicking = () => S.mode === 'paint' && $('#paintTool').value === 'scatter';
  function toggleScatterAsset(id) {
    if (!isScatterPicking()) return false;
    if (scatterPalette.has(id)) {
      scatterPalette.delete(id);
    } else {
      scatterPalette.add(id);
      S.image(id);
      assetPicked(id);
    }
    S.asset = Array.from(scatterPalette).at(-1) || null;
    renderPalette();
    S.showAssets();
    S.draw();
    return true;
  }
  function renderPalette() {
    const strip = $('#scatterPalette');
    strip.replaceChildren();
    for (const id of scatterPalette) {
      const asset = S.assets.find(a => a.id === id);
      if (!asset) continue;
      const button = document.createElement('button'), image = document.createElement('img');
      button.type = 'button';
      button.title = 'Remove ' + asset.name;
      button.setAttribute('aria-label', button.title);
      image.alt = '';
      image.src = '/api/asset/' + encodeURIComponent(id) + '?thumb=1';
      button.append(image);
      button.onclick = () => toggleScatterAsset(id);
      strip.append(button);
    }
    $('#scatterCount').textContent = `Brush palette (${scatterPalette.size})`;
  }
  function updateBrushOptions() {
    const modeVal = $('#paintTool').value;
    const scatter = modeVal === 'scatter';
    const texture = modeVal === 'texture';
    $('#scatterOptions').hidden = !scatter;
    if ($('#textureActions')) $('#textureActions').hidden = !texture;
    if (scatter && !scatterPalette.size && S.asset) scatterPalette.add(S.asset);
    if (scatter) renderPalette();
    S.showAssets();
  }
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const selected=()=>all().filter(o=>selection.has(o.id));
  function setSelection(ids) {
    if (!Array.isArray(ids) || ids.some(id => typeof id !== 'string')) throw Error('Supply an array of map element IDs.');
    const items = all(), byId = new Map(items.map(o => [o.id, o]));
    const missing = ids.find(id => !byId.has(id));
    if (missing !== undefined) throw Error('Unknown selectable element: ' + missing);
    const members = new Set(ids), groups = new Set(ids.map(id => byId.get(id).groupId).filter(Boolean));
    for (const o of items) if (groups.has(o.groupId)) members.add(o.id);
    selection = members;
    S.selected = ids[0] || null; S.asset = null; S.active('select'); S.draw();
  }
  function selectionInfo() {
    const sel = selected();
    return {leader: S.selected, ids: sel.map(o => o.id), items: sel.map(o => ({
      id: o.id, name: o.name || o.type || o.kind || o.id, group: o.groupId || null, locked: !!o.locked,
    }))};
  }
  function selectItem(o,add=false){
    if(!add)selection.clear();
    const members=o.groupId?all().filter(v=>v.groupId===o.groupId):[o];
    const remove=add&&selection.has(o.id);
    members.forEach(v=>remove?selection.delete(v.id):selection.add(v.id));
    S.selected=remove?[...selection][0]||null:o.id;S.asset=null;S.active('select');S.draw();
  }
  function changed(){S.save();S.draw()}
  function deleteSelection(){
    if(!selection.size)return false;
    const editable=selected().filter(o=>!o.locked && !window.KrakenLayers?.locked(o));if(!editable.length)return true;
    S.snapshot();const ids=new Set(editable.map(o=>o.id));
    for(const key of ['objects','walls','lights','effects'])S.project[key]=S.project[key].filter(o=>!ids.has(o.id));
    selection.clear();S.selected=null;changed();return true;
  }
  function translate(o,dx,dy){window.KrakenRoomGeometry.transformPart(o,{x:0,y:0},{x:dx,y:dy})}
  function bounds(items){
    const points=items.flatMap(o=>Array.isArray(o.points)?o.points.filter((_,k)=>k%2===0).map((x,k)=>({x,y:o.points[2*k+1]})):'x1'in o?[{x:o.x1,y:o.y1},{x:o.x2,y:o.y2}]:[{x:o.x,y:o.y},{x:o.x+(o.width||0),y:o.y+(o.height||0)}]);
    return {x:Math.min(...points.map(p=>p.x)),y:Math.min(...points.map(p=>p.y)),right:Math.max(...points.map(p=>p.x)),bottom:Math.max(...points.map(p=>p.y))};
  }
  function duplicate(){
    const items=selected();if(!items.length)return;
    S.snapshot();const ids=new Map(items.map(o=>[o.id,uid('copy')])),groups=new Map();selection.clear();
    for(const key of ['objects','walls','lights','effects']){
      const copies=S.project[key].filter(o=>ids.has(o.id)).map(o=>{
        const copy=clone(o);copy.id=ids.get(o.id);copy.locked=false;
        if(o.groupId){if(!groups.has(o.groupId))groups.set(o.groupId,uid('group'));copy.groupId=groups.get(o.groupId)}
        if(copy.wallId)copy.wallId=ids.get(copy.wallId)||copy.wallId;
        translate(copy,S.project.grid,S.project.grid);selection.add(copy.id);return copy;
      });S.project[key].push(...copies);
    }S.selected=[...selection][0];changed();
  }
  function group(){if(selection.size<2)return;S.snapshot();const id=uid('group');selected().forEach(o=>o.groupId=id);changed()}
  function ungroup(){if(!selection.size)return;S.snapshot();selected().forEach(o=>delete o.groupId);changed()}
  function setLocked(locked) {
    const items = selected();
    if (!items.some(o => !!o.locked !== locked)) return;
    S.snapshot(); items.forEach(o => o.locked = locked); changed();
  }
  function toggleLock(){setLocked(!selected().every(o=>o.locked))}
  function align(){
    const units=new Map();selected().forEach(o=>{const key=o.groupId||o.id;if(!units.has(key))units.set(key,[]);units.get(key).push(o)});
    const groups=[...units.values()].filter(g=>!g.some(o=>o.locked || window.KrakenLayers?.locked(o)));if(groups.length<2){S.toast('Shift-select two items or groups to align.');return false}
    S.snapshot();const top=Math.min(...groups.map(g=>bounds(g).y));groups.forEach(g=>{const dy=top-bounds(g).y;g.forEach(o=>translate(o,0,dy))});changed();
    return true;
  }
  function handles(o){return K.getObjectHandles(o,{rotationOffset:26/S.zoom})}
  function activeHandle(e) {
    if (S.mode !== 'view' || S.tool !== 'select' || S.asset || e.button !== 0) return null;
    const leader = S.project.objects.find(o => o.id === S.selected);
    if (!leader || leader.locked || window.KrakenLayers?.locked(leader)) return null;
    const point = S.point(e);
    return Object.entries(handles(leader)).find(([,pos]) => distance(point,pos) <= 9/S.zoom);
  }
  const editableArtwork = o => o.visible !== false && !o.locked &&
    !window.KrakenLayers?.locked(o) && !window.KrakenLayers?.hidden(o);
  function hit(point){return S.project.objects.slice().reverse().find(o=>editableArtwork(o)&&K.rotatedHitTest(o,point))}
  function marqueeBounds({start, end}) {
    return {left: Math.min(start.x, end.x), right: Math.max(start.x, end.x),
      top: Math.min(start.y, end.y), bottom: Math.max(start.y, end.y)};
  }
  function hitSelectedArtwork(e) {
    return e.button === 0 && S.tool === 'select' && !S.asset && !!S.selected
      && (activeHandle(e) || hit(S.point(e))?.id === S.selected);
  }
  function pointerDown(e){
    if(e.button!==0||S.tool==='pan'||e.code==='Space')return false;
    const point=S.point(e),p=S.project;
    if(S.mode==='vision'||visionEnabled&&e.altKey){vision=point;gesture={kind:'vision'};$('#mapCanvas').setPointerCapture(e.pointerId);S.draw();return true}
    if(S.tool==='room'){
      gesture={kind:'room',start:{x:S.snap(point.x,'x'),y:S.snap(point.y,'y')},end:point};$('#mapCanvas').setPointerCapture(e.pointerId);return true;
    }
    if(['door','window'].includes(S.tool)){
      const result=K.insertPortalInWalls(p.walls,point,{kind:S.tool,width:Math.max(.25,Number($('#portalWidth').value)||1)*p.grid,tolerance:14/S.zoom,id:uid('portal')});
      if(result){S.snapshot();p.walls=result;syncWallArt();S.selected=result.find(o=>o.parentWallId)?.id||null;changed();return true}
    }
    const paint=$('#paintTool').value;
    if (isScatterPicking()) {
      if (!scatterPalette.size) {
        S.toast('Pick artwork from the library to build your scatter brush.');
        return true;
      }
      const size = Math.min(500, Math.max(10, Number($('#brushSize').value) || 100));
      const variation = Number($('#scatterVariation').value) / 100;
      gesture = {
        kind: 'scatter', project: p, assetIds: [...scatterPalette], path: [point], size,
        spacing: size * Number($('#scatterSpacing').value) / 100,
        jitter: Math.max(0, Math.min(2000, Number($('#scatterSpread').value) || 0)) / 2,
        scaleRange: [1 - variation, 1 + variation],
        rotationRange: $('#scatterRotate').checked ? [-180, 180] : [0, 0],
        seed: uid('stroke'), startOffset: 0, layer: p.activeLayer,
      };
      gesture.artwork = S.assets.filter(a => scatterPalette.has(a.id));
      gesture.preview = scatterObjects(gesture);
      $('#mapCanvas').setPointerCapture(e.pointerId);
      S.draw();
      return true;
    }
    if(S.mode==='paint'&&S.asset&&paint==='texture'){
      if(busy){S.toast('Finishing previous brush stroke…');return true}
      gesture={kind:paint,assetId:S.asset,path:[point],size:Math.min(500,Math.max(10,Number($('#brushSize').value)||100))};$('#mapCanvas').setPointerCapture(e.pointerId);S.draw();return true;
    }
    if(S.tool!=='select'||S.asset)return false;
    const leader=p.objects.find(o=>o.id===S.selected);
    if(leader&&!leader.locked){
      const handle=activeHandle(e);
      if(handle){
        const items=selection.has(leader.id)?selected():leader.groupId?all().filter(o=>o.groupId===leader.groupId):[leader];
        S.snapshot();gesture={kind:handle[0]==='rotate'?'rotate':'resize',handle:handle[0],leader:clone(leader),items:clone(items),point};
        $('#mapCanvas').setPointerCapture(e.pointerId);return true;
      }
    }
    const o=hit(point);
    if(e.shiftKey&&o){selectItem(o,true);return true}
    if(o){
      if(!selection.has(o.id))selectItem(o);else S.selected=o.id;
      if(o.locked || window.KrakenLayers?.locked(o))return true;
      gesture={kind:'move',moved:false,start:point,items:clone(selected().filter(o=>!o.locked && !window.KrakenLayers?.locked(o)))};$('#mapCanvas').setPointerCapture(e.pointerId);return true;
    }
    if (S.mode === 'view') {
      gesture = {kind:'marquee', project:p, start:point, end:point, add:e.shiftKey};
      $('#mapCanvas').setPointerCapture(e.pointerId);
      return true;
    }
    selection.clear();return false;
  }
  function transformItems(fn){
    const map=new Map(all().map(o=>[o.id,o]));for(const original of gesture.items){const target=map.get(original.id);if(target)Object.assign(target,fn(clone(original)))}
  }
  function pointerMove(e){
    if(!gesture)return false;const point=S.point(e);
    if(gesture.kind==='marquee'){gesture.end=point;S.draw();return true}
    if(gesture.kind==='vision'){vision=point;S.draw();return true}
    if(gesture.kind==='room'){gesture.end={x:S.snap(point.x,'x'),y:S.snap(point.y,'y')};S.draw();return true}
    if (gesture.kind === 'texture' || gesture.kind === 'scatter') {
      if (distance(point, gesture.path.at(-1)) > 3) {
        gesture.path.push(point);
        if (gesture.kind === 'scatter') gesture.preview = scatterObjects(gesture);
        S.draw();
      }
      return true;
    }
    if(gesture.kind==='move'){
      const dx=S.snap(point.x-gesture.start.x),dy=S.snap(point.y-gesture.start.y);
      if(!gesture.moved && !dx && !dy) return true;
      if(!gesture.moved){gesture.moved=true;S.snapshot();}
      transformItems(o=>{translate(o,dx,dy);return o});
    }
    if(gesture.kind==='resize'){
      const resized=K.resizeRotatedObject(gesture.leader,gesture.handle,point,{preserveAspect:gesture.items.length>1||!!gesture.leader.wallPath||!e.altKey,minSize:8});
      if(gesture.items.length===1&&!gesture.leader.wallPath)Object.assign(all().find(o=>o.id===gesture.leader.id),resized);
      else{
        const scale=resized.width/gesture.leader.width,a={x:gesture.leader.x+gesture.leader.width/2,y:gesture.leader.y+gesture.leader.height/2},b={x:resized.x+resized.width/2,y:resized.y+resized.height/2};
        transformItems(o=>window.KrakenRoomGeometry.transformPart(o,a,b,scale));
      }
    }
    if(gesture.kind==='rotate'){
      const o=gesture.leader,center={x:o.x+o.width/2,y:o.y+o.height/2};let angle=Math.atan2(point.y-center.y,point.x-center.x)*180/Math.PI+90;
      if(e.shiftKey)angle=Math.round(angle/15)*15;const delta=(angle-(o.rotation||0))*Math.PI/180;
      transformItems(v=>window.KrakenRoomGeometry.transformPart(v,center,center,1,delta*180/Math.PI));
    }
    changed();return true;
  }
  function pointerUp(e){
    if(!gesture)return false;const finished=gesture;
    if (finished.kind === 'marquee') {
      gesture = null;
      if (finished.project !== S.project) return true;
      finished.end = S.point(e);
      const {left, right, top, bottom} = marqueeBounds(finished);
      const picked = distance(finished.start, finished.end) * S.zoom >= 4
        ? S.project.objects.filter(o => editableArtwork(o) && Object.values(K.rotatedCorners(o)).every(c =>
            c.x >= left && c.x <= right && c.y >= top && c.y <= bottom)).map(o => o.id)
        : [];
      setSelection(finished.add ? [...new Set([...selected().map(o=>o.id), ...picked])] : picked);
      return true;
    }
    if(finished.kind==='room')makeRoom(finished.start,finished.end);
    else if(finished.kind==='texture')paintTexture(finished);
    else if(finished.kind==='scatter' && finished.project === S.project) paintScatter(finished, finished.preview);
    gesture=null;S.draw();return true;
  }
  function floorAsset(){return S.asset||S.assets.find(a=>a.name==='stone_tiles_b_01')?.id||S.assets.find(a=>a.category.includes('Floor'))?.id}
  function makeRoom(a,b){
    const rect={x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.abs(b.x-a.x),height:Math.abs(b.y-a.y)};
    if(rect.width<S.project.grid||rect.height<S.project.grid)return;
    const room=K.createRectRoom(rect,{floorAssetId:floorAsset(),idPrefix:uid('room')});
    if(!room.objects.length){S.toast('Choose a floor asset first.',true);return}
    room.objects.forEach(o=>Object.assign(o,{name:'Room floor',visible:true}));S.snapshot();S.project.objects.push(...room.objects);S.project.walls.push(...room.walls);syncWallArt();
    selection=new Set(all().filter(o=>o.groupId===room.groupId).map(o=>o.id));S.selected=room.objects[0].id;changed();
  }
  function syncWallArt(){
    const p=S.project,wallAsset=S.assets.find(a=>a.name==='stone_inner_wall_east_c_01')||S.assets.find(a=>a.name.includes('stone_wall'));
    if(!wallAsset)return;
    p.objects=p.objects.filter(o=>!o.wallArt);
    p.walls.filter(w=>w.groupId).forEach(w=>{
      const dx=w.x2-w.x1,dy=w.y2-w.y1,length=Math.hypot(dx,dy),thickness=12;
      const portal=w.kind!=='wall';if(portal)return;
      p.objects.push({id:'art-'+w.id,wallArt:true,wallId:w.id,groupId:w.groupId,assetId:wallAsset.id,name:'Room wall',x:(w.x1+w.x2)/2-length/2,y:(w.y1+w.y2)/2-thickness/2,width:length,height:thickness,rotation:Math.atan2(dy,dx)*180/Math.PI,visible:true});
    });
  }
  // The Texture brush: art tiled along a stroke with a soft edge, baked into one picture.
  // The brush's own path (and Map Maker's agent tools): {assetId, path, size (px), softness 0..80}. Throws on failure.
  async function textureStroke(stroke){
      if(!Array.isArray(stroke.path) || !stroke.path.length) throw Error('Texture brush needs at least one point.');
      const targetProject = S.project;
      const softness=stroke.softness??Number($('#brushSoftness').value);
      const radius=stroke.size/2,pad=radius+radius*Math.min(80,Math.max(0,Number(softness)||0))/100,b=bounds(stroke.path.map(p=>({x:p.x-pad,y:p.y-pad,width:pad*2,height:pad*2}))),left=Math.floor(b.x),top=Math.floor(b.y),width=Math.ceil(b.right-left),height=Math.ceil(b.bottom-top);
      if(width*height>12000000)throw Error('Use shorter brush strokes for this map.');
      const art=S.image(stroke.assetId);await art.decode();const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const ctx=canvas.getContext('2d');
      const source=S.assets.find(v=>v.id===stroke.assetId),tile=document.createElement('canvas');tile.width=tile.height=Math.max(8,Math.round(source?.gridSize?(art.naturalWidth||source.width)*targetProject.grid/source.gridSize:targetProject.grid*2));tile.getContext('2d').drawImage(art,0,0,tile.width,tile.height);
      ctx.fillStyle=ctx.createPattern(tile,'repeat');ctx.fillRect(0,0,width,height);ctx.globalCompositeOperation='destination-in';
      const mask=document.createElement('canvas');mask.width=width;mask.height=height;const m=mask.getContext('2d'),soft=Math.min(80,Math.max(0,Number(softness)||0))/100;
      // The mask: one stroke along the path, blurred by the softness (a soft edge that really fades). Round stamps laid
      // along it summed their soft edges into a near-solid band, a pale pill on a dark map (todo: dry grass strokes).
      const feather=radius*soft;m.filter=feather>0.5?`blur(${(feather/2).toFixed(1)}px)`:'none';m.strokeStyle='white';m.fillStyle='white';m.lineCap='round';m.lineJoin='round';m.lineWidth=Math.max(1,stroke.size-feather);
      if(stroke.path.length===1){m.beginPath();m.arc(stroke.path[0].x-left,stroke.path[0].y-top,Math.max(.5,radius-feather/2),0,Math.PI*2);m.fill()}
      else{m.beginPath();stroke.path.forEach((p,i)=>i?m.lineTo(p.x-left,p.y-top):m.moveTo(p.x-left,p.y-top));m.stroke()}
      ctx.drawImage(mask,0,0);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',0.92)),r=await fetch('/api/upload?internal=1&name=Terrain%20brush.webp',{method:'POST',body:blob});if(!r.ok)throw Error((await r.json()).error);
      const {asset}=await r.json();
      if(S.project !== targetProject) throw Error('The active map changed while painting.');
      S.addAsset(asset);S.snapshot();const o={id:uid('terrain'),assetId:asset.id,name:stroke.name||'Terrain brush',x:left,y:top,width,height,rotation:0,visible:true,...(stroke.sourceArt?{sourceArt:stroke.sourceArt}:{}),...(stroke.layer?{layer:stroke.layer}:{})};S.project.objects.push(o);selection=new Set([o.id]);S.selected=o.id;changed();
      return o;
  }
  async function paintTexture(stroke){
    if(busy)return;busy=true;
    try{await textureStroke(stroke)}catch(e){S.toast('Brush failed: '+e.message,true)}finally{busy=false}
  }
  async function fillMapTexture(assetId = S.asset) {
    if (busy) return;
    if (!assetId) { S.toast('Pick a grass, stone, dirt, or floor texture in the Art tray first.', true); return; }
    const source = S.assets.find(v => v.id === assetId);
    if (!source) { S.toast('Selected artwork is unavailable.', true); return; }
    const targetProject = S.project;
    busy = true;
    const btn = $('#fillTerrainBtn');
    const prevLabel = btn?.textContent;
    if (btn) { btn.disabled = true; btn.textContent = 'Filling map…'; }
    try {
      const art = S.image(assetId);
      await art.decode();
      const maxDim = 4096;
      const scale = Math.min(1, maxDim / Math.max(targetProject.width, targetProject.height, 1));
      const cw = Math.max(1, Math.round(targetProject.width * scale));
      const ch = Math.max(1, Math.round(targetProject.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = cw; canvas.height = ch;
      const ctx = canvas.getContext('2d');
      const tilePx = Math.max(8, Math.round((source.gridSize ? (art.naturalWidth || source.width) * targetProject.grid / source.gridSize : targetProject.grid * 2) * scale));
      const tile = document.createElement('canvas');
      tile.width = tilePx;
      tile.height = Math.max(8, Math.round(tilePx * ((art.naturalHeight || source.height || tilePx) / (art.naturalWidth || source.width || tilePx))));
      tile.getContext('2d').drawImage(art, 0, 0, tile.width, tile.height);
      ctx.fillStyle = ctx.createPattern(tile, 'repeat');
      ctx.fillRect(0, 0, cw, ch);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.92));
      const r = await fetch('/api/upload?internal=1&name=' + encodeURIComponent('Terrain fill - ' + source.name + '.webp'), {method: 'POST', body: blob});
      if (!r.ok) throw Error((await r.json()).error || 'Upload failed');
      const {asset} = await r.json();
      if (S.project !== targetProject) throw Error('The active map changed while filling.');
      S.addAsset(asset);
      S.snapshot();
      window.KrakenLayers?.ensure?.(targetProject);
      const terrainLayer = targetProject.layers?.find(l => l.id === 'map')?.id || targetProject.layers?.[0]?.id;
      const fillObj = {
        id: uid('terrain-fill'),
        assetId: asset.id,
        name: 'Ground · ' + source.name,
        x: 0, y: 0,
        width: targetProject.width,
        height: targetProject.height,
        rotation: 0,
        visible: true,
        locked: true,
        terrainFill: true,
        sourceArt: assetId,
        ...(terrainLayer ? {layer: terrainLayer} : {}),
      };
      targetProject.objects = targetProject.objects.filter(o => !o.terrainFill);
      targetProject.objects.unshift(fillObj);
      changed();
      S.toast(`Filled entire map with "${source.name}" on the Terrain layer.`);
      return fillObj;
    } catch (e) {
      S.toast('Fill failed: ' + e.message, true);
    } finally {
      busy = false;
      if (btn) { btn.disabled = false; btn.textContent = prevLabel || 'Fill entire map with texture'; }
    }
  }
  function scatterObjects(stroke) {
    const assetIds = new Set(stroke.assetIds || [stroke.assetId]);
    const palette = stroke.artwork || S.assets.filter(a => assetIds.has(a.id));
    if (!palette.length) return [];
    const seed = stroke.seed ?? uid('seed');
    const pick = K.seededRandom('art-' + seed);
    const points = K.scatterBrush(stroke.path, {
      spacing: stroke.spacing || stroke.size * .7, jitter: stroke.jitter ?? stroke.size * .3,
      rotationRange: stroke.rotationRange || [-180, 180], scaleRange: stroke.scaleRange || [.7, 1.3],
      seed, startOffset: stroke.startOffset,
    });
    return points.map(point => {
      const art = palette[Math.floor(pick() * palette.length)];
      const img = S.image(art.id);
      const width = stroke.size * point.scale;
      const height = width * (art.height || img.naturalHeight || 100) / (art.width || img.naturalWidth || 100);
      return {assetId: art.id, name: art.name, x: point.x - width / 2, y: point.y - height / 2,
        width, height, rotation: point.rotation, visible: true, layer: stroke.layer || S.project.activeLayer};
    });
  }
  // A preview and its committed stroke share the same stamps and a single undo entry.
  function paintScatter(stroke, stamps = scatterObjects(stroke)) {
    if (S.project.objects.length + stamps.length > 5000) {
      if (stroke.strict) throw Error('Too many artwork objects.');
      S.toast('Too many artwork objects.', true);
      return [];
    }
    if (!stamps.length) return [];
    const made = stamps.map(stamp => ({...stamp, id: uid('scatter')}));
    S.snapshot();
    S.project.objects.push(...made);
    selection = new Set(made.map(o => o.id));
    S.selected = made[0].id;
    changed();
    return made;
  }
  function path(ctx,points){ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath()}
  function render(ctx,p,{zoom,selected:leaderId}){
    const ids=new Set(all().map(o=>o.id));selection=new Set([...selection].filter(id=>ids.has(id)));
    if(!leaderId&&!gesture)selection.clear();
    else if(leaderId&&!selection.has(leaderId)){
      const leader=all().find(o=>o.id===leaderId);
      selection=new Set(leader?.groupId?all().filter(o=>o.groupId===leader.groupId).map(o=>o.id):[leaderId]);
    }
    if(visionEnabled && S.mode !== 'play'){
      const polygon=K.visibilityPolygon(vision,Math.max(5,Number($('#visionRange')?.value)||60)*p.grid/5,window.KrakenLOS.visionSegments(p));
      ctx.save();ctx.fillStyle='rgba(0,0,0,.87)';ctx.beginPath();ctx.rect(0,0,p.width,p.height);polygon.forEach((v,i)=>i?ctx.lineTo(v.x,v.y):ctx.moveTo(v.x,v.y));ctx.closePath();ctx.fill('evenodd');ctx.fillStyle='#76d8d0';ctx.beginPath();ctx.arc(vision.x,vision.y,8/zoom,0,Math.PI*2);ctx.fill();ctx.restore();
    }
    ctx.save();ctx.lineWidth=1.5/zoom;ctx.strokeStyle='#e7c76a';
    selected().filter(o=>o.width&&!S.project.effects.includes(o)).forEach(o=>{path(ctx,Object.values(K.rotatedCorners(o)));ctx.stroke()});// effects show their own outline
    const leader=p.objects.find(o=>o.id===leaderId);
    if(S.mode==='view'&&leader&&!leader.locked&&!window.KrakenLayers?.locked(leader)&&S.tool==='select'&&!S.asset){
      const h=handles(leader);ctx.beginPath();ctx.moveTo((h.nw.x+h.ne.x)/2,(h.nw.y+h.ne.y)/2);ctx.lineTo(h.rotate.x,h.rotate.y);ctx.stroke();
      for(const [name,v]of Object.entries(h)){ctx.fillStyle=name==='rotate'?'#56bfb5':'#f0dfab';ctx.beginPath();ctx.arc(v.x,v.y,name==='rotate'?6/zoom:5/zoom,0,Math.PI*2);ctx.fill();ctx.stroke()}
    }
    if(gesture?.kind==='room'){const a=gesture.start,b=gesture.end;ctx.setLineDash([6/zoom,4/zoom]);ctx.strokeRect(a.x,a.y,b.x-a.x,b.y-a.y)}
    if (gesture?.kind === 'marquee') {
      const {left, right, top, bottom} = marqueeBounds(gesture);
      ctx.save();ctx.fillStyle='#91deca26';ctx.strokeStyle='#91deca';ctx.setLineDash([5/zoom,3/zoom]);
      ctx.fillRect(left,top,right-left,bottom-top);ctx.strokeRect(left,top,right-left,bottom-top);ctx.restore();
    }
    if(gesture?.kind==='texture'){ctx.strokeStyle='rgba(100,210,200,.5)';ctx.lineWidth=gesture.size;ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();gesture.path.forEach((v,i)=>i?ctx.lineTo(v.x,v.y):ctx.moveTo(v.x,v.y));ctx.stroke()}
    if (isScatterPicking()) {
      $('#canvasHint').textContent = scatterPalette.size ? 'Drag to scatter the selected artwork' : 'Click artwork in the library to add it to the brush';
      for (const stamp of gesture?.preview || []) {
        const img = S.image(stamp.assetId);
        if (!img.naturalWidth) continue;
        ctx.save();
        ctx.globalAlpha = .84;
        ctx.translate(stamp.x + stamp.width / 2, stamp.y + stamp.height / 2);
        ctx.rotate(stamp.rotation * Math.PI / 180);
        ctx.drawImage(img, -stamp.width / 2, -stamp.height / 2, stamp.width, stamp.height);
        ctx.restore();
      }
    }
    ctx.restore();$('#layeredExport').checked=!!p.exportLayers;
    $('#lockBtn').textContent=selected().length&&selected().every(o=>o.locked)?'Unlock':'Lock';
    $('#favoriteCurrent').textContent=favorites.has(S.asset)?'★':'☆';
    document.querySelectorAll('.layer').forEach(row=>{row.classList.toggle('selected',selection.has(row.dataset.id));const label=row.querySelector('.layer-name'),o=all().find(o=>o.id===row.dataset.id);if(o?.locked)label.textContent='🔒 '+label.textContent});
    extendInspector();scheduleRecovery(p);
  }
  function extendInspector(){
    const o=all().find(o=>o.id===S.selected);if(!o)return;
    const panel=$('#properties'),extra=document.createElement('div');extra.className='beta-inspector';
    if(['door','window'].includes(o.kind)){const label=document.createElement('label'),toggle=document.createElement('input');toggle.type='checkbox';toggle.checked=!!o.open;label.append(toggle,' Open portal');toggle.onchange=()=>{S.snapshot();o.open=toggle.checked;changed()};extra.append(label)}
    if(extra.childNodes.length)panel.append(extra);
  }
  function assetVisible(a){return filter==='favorites'?favorites.has(a.id):filter==='recent'?recent.includes(a.id):true}
  function assetPicked(id){recent=[id,...recent.filter(v=>v!==id)].slice(0,40);localStorage.setItem('kraken-recent',JSON.stringify(recent))}
  function setFavorite(id, enabled) {
    if (enabled === favorites.has(id)) return;
    const next = new Set(favorites);
    if (enabled) next.add(id); else next.delete(id);
    localStorage.setItem('kraken-favorites', JSON.stringify([...next]));
    favorites = next; S.showAssets(); S.draw();
  }
  function toggleFavorite(id){if(!id){S.toast('Choose an asset first.');return}setFavorite(id,!favorites.has(id))}
  function prefabList(){const select=$('#prefabSelect');select.replaceChildren(new Option('Assemblies...',''));assemblies.forEach((a,i)=>select.add(new Option(a.name,String(i))))}
  function assemblyParts() {
    return Object.fromEntries(['objects','walls','lights','effects'].map(key =>
      [key, clone(S.project[key].filter(o => selection.has(o.id))) ]));
  }
  function storeAssembly(name, parts = assemblyParts()) {
    if (!Object.values(parts).some(items => items.length)) throw Error('Select artwork or a room first.');
    const next = [...assemblies, {name, parts}];
    localStorage.setItem('kraken-assemblies', JSON.stringify(next));
    assemblies = next; prefabList(); return next.length - 1;
  }
  async function saveAssembly(){
    if(!selection.size){S.toast('Select artwork or a room first.');return}
    const parts=assemblyParts();
    const name=await window.KrakenWorkspace.ask({title:'Save assembly',value:'My room'});if(!name)return;
    storeAssembly(name, parts);
  }
  function placeAssembly(index){
    const entry=assemblies[index];if(!entry)throw Error('Unknown assembly index.');
    const data=clone(entry.parts),items=Object.values(data).flat(),box=bounds(items),dx=S.project.width/2-(box.x+box.right)/2,dy=S.project.height/2-(box.y+box.bottom)/2;
    const ids=new Map(items.map(o=>[o.id,uid('assembly')])),group=uid('group');S.snapshot();selection.clear();
    for(const key of ['objects','walls','lights','effects'])for(const o of data[key]){o.id=ids.get(o.id);if(o.wallId)o.wallId=ids.get(o.wallId)||o.wallId;o.groupId=group;o.locked=false;translate(o,dx,dy);S.project[key].push(o);selection.add(o.id)}S.selected=data.objects[0]?.id||[...selection][0];changed();
  }
  function thumb(){const canvas=document.createElement('canvas');canvas.width=240;canvas.height=150;const g=canvas.getContext('2d'),p=S.project;g.drawImage($('#mapCanvas'),0,0,240,150);g.scale(240/p.width,150/p.height);window.KrakenWeatherGL?.drawStill(g,window.KrakenLayers?.groupHidden('effects')?[]:p.effects||[],p,performance.now()/1000,()=>1,240/p.width);return canvas.toDataURL('image/png')}
  function saveProject(manual=false, reportFailure=false){
    const target=S.project,payload=clone(target),thumbnail=thumb();
    saveChain=saveChain.catch(()=>{}).then(async()=>{
      payload.projectId=target.projectId;
      const r=await fetch('/api/projects',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({project:payload,thumbnail})});if(!r.ok)throw Error((await r.json()).error);
      const data=await r.json();
      target.projectId=payload.projectId=data.id;
      const latest=JSON.stringify(target), current=latest===JSON.stringify(payload);
      if(S.project===target){
        cacheRecovery(latest);
        if(current){lastDocument=latest;$('#savedState').textContent='RECOVERY SAVED'}
      }
      if(manual){
        S.toast(current?'Project saved. Find it again under Open > Saved project.':'Project saved. More recent edits are pending.');
        if(current)S.markSaved(target);
      }
      return data;
    });
    const pending=saveChain;
    saveChain=pending.catch(e=>{if(manual)S.toast('Save failed: '+e.message,true)});
    return reportFailure ? pending : saveChain;
  }
  function cacheRecovery(document){
    try { localStorage.setItem('kraken-map-autosave',document); }
    catch { /* Large projects still have on-disk recovery. */ }
  }
  function scheduleRecovery(p){
    // Weather animation and pointer previews redraw without editing the map.
    if(recoveryOwner===p && recoveryRevision===S.revision)return;
    recoveryOwner=p;recoveryRevision=S.revision;
    const document=JSON.stringify(p);if(document===lastDocument)return;lastDocument=document;clearTimeout(saveTimer);
    if(p.projectId||p.atlas||p.objects.length||p.walls.length||p.lights.length||p.effects.length||p.regions?.length||p.sounds?.length||p.rehearsals?.length)saveTimer=setTimeout(()=>saveProject(false),1800);
  }
  async function projects(){
    const dialog=$('#projectDialog'),list=$('#projectList');list.textContent='Loading...';dialog.showModal();
    try{
      const r=await fetch('/api/projects'),data=await r.json();if(!r.ok)throw Error(data.error);list.replaceChildren();
      const entries=data.projects||data;
      if(!entries.length)list.textContent='No saved projects yet. Use Save project.';
      for(const project of entries){
        const card=document.createElement('article'),label=document.createElement('b'),button=document.createElement('button');label.textContent=project.name||project.id;button.textContent='Open latest';card.append(label,button);
        if(project.thumbnail){const img=document.createElement('img');img.src=project.thumbnail;img.alt='Project preview';card.prepend(img)}
        button.onclick=async()=>{try{const r=await fetch('/api/projects/'+encodeURIComponent(project.id)),data=await r.json();if(!r.ok)throw Error(data.error);S.openDocument(data.project||data);dialog.close()}catch(e){S.toast(e.message,true)}};
        const versions=project.revisions||[];if(versions.length){const picker=document.createElement('select');picker.add(new Option('Recovery versions...',''));for(const version of versions)picker.add(new Option(version.savedAt||version.created||version.id,version.id||version.file));picker.onchange=async()=>{if(!picker.value)return;try{const r=await fetch('/api/projects/'+encodeURIComponent(project.id)+'?revision='+encodeURIComponent(picker.value)),d=await r.json();if(!r.ok)throw Error(d.error);S.openDocument(d.project||d);dialog.close()}catch(e){S.toast(e.message,true)}};card.append(picker)}
        list.append(card);
      }
    }catch(e){list.textContent='Could not load projects: '+e.message}
  }
  async function subscription(){
    const dialog=$('#subscriptionDialog'),content=$('#subscriptionContent');dialog.showModal();content.textContent='Checking installed packs...';
    try{const r=await fetch('/api/subscription'),d=await r.json();content.replaceChildren();const info=document.createElement('p');info.textContent=d.message||'Vault packs are detected, but their artwork cannot yet be read by this external editor. Export permitted images through FG and use Import artwork.';content.append(info);for(const pack of d.packs||[]){const row=document.createElement('div');row.textContent=pack.name||pack.filename||String(pack);content.append(row)}}catch(e){content.textContent='Pack check unavailable: '+e.message}
  }
  function keyDown(e){
    if(S.mode==='play') return false;
    if(e.key==='Escape'){selection.clear();gesture=null;return false}
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='d'){e.preventDefault();duplicate();return true}
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='g'){e.preventDefault();e.shiftKey?ungroup():group();return true}
    return false;
  }
  // The player vision preview (View > Player vision preview): where its test token stands, on or off.
  function setVision(point,on=true){if(point)vision={x:point.x,y:point.y};visionEnabled=!!on;$('#visionToggle').checked=!!on;S.draw()}
  window.KrakenBeta02={saveProject,textureStroke,fillMapTexture,paintScatter,setVision,duplicate,group,render,pointerDown,pointerMove,pointerUp,keyDown,deleteSelection,assetVisible,assetPicked,hitSelectedArtwork,
    setSelection, selectionInfo, clearSelection: () => selection.clear(), ungroup, setLocked, align, storeAssembly, placeAssembly, setFavorite,
    favorites: () => [...favorites],
    assemblies: () => assemblies.map((a,index) => ({index, name: a.name, counts: Object.fromEntries(Object.entries(a.parts).map(([key,items]) => [key,items.length]))})),
    isScatterPicking, toggleScatterAsset, scatterHas: id => scatterPalette.has(id),
    get assetFilter(){return filter},set assetFilter(value){filter=value},modeChanged(mode){if(gesture?.kind==='scatter')gesture=null;if(mode==='vision'){visionEnabled=true;$('#visionToggle').checked=true;S.asset=null}}};
  $('#wallOptions').insertAdjacentHTML('beforebegin', `<div id="scatterOptions" hidden>
    <strong id="scatterCount">Brush palette (0)</strong>
    <p class="los-help">Click library art to add or remove it. Drag on the map to paint.</p>
    <div id="scatterPalette"></div>
    <label>Spread (px) <input id="scatterSpread" type="number" min="0" max="2000" step="5" value="60"></label>
    <label>Spacing <select id="scatterSpacing"><option value="35">Dense</option><option value="70" selected>Balanced</option><option value="140">Sparse</option></select></label>
    <label>Size variation <select id="scatterVariation"><option value="0">Fixed size</option><option value="15">±15%</option><option value="30" selected>±30%</option><option value="60">±60%</option></select></label>
    <label>Random rotation <input type="checkbox" id="scatterRotate" checked></label>
  </div>`);
  $('#paintTool').addEventListener('change', updateBrushOptions);
  if ($('#fillTerrainBtn')) $('#fillTerrainBtn').onclick = () => fillMapTexture();
  updateBrushOptions();
  const clearTransientGesture = () => {
    if (gesture && ['marquee', 'texture', 'scatter'].includes(gesture.kind)) { gesture = null; S.draw(); }
  };
  $('#mapCanvas').addEventListener('pointercancel', clearTransientGesture);
  $('#mapCanvas').addEventListener('lostpointercapture', clearTransientGesture);
  $('#duplicateBtn').onclick=duplicate;$('#groupBtn').onclick=group;$('#ungroupBtn').onclick=ungroup;$('#lockBtn').onclick=toggleLock;$('#alignBtn').onclick=align;
  $('#prefabSaveBtn').onclick=saveAssembly;$('#prefabPlaceBtn').onclick=()=>{const index=$('#prefabSelect').value;if(index!=='')placeAssembly(Number(index))};prefabList();
  $('#layeredExport').onchange=e=>{S.snapshot();S.project.exportLayers=e.target.checked;changed()};
  $('#visionToggle').onchange=e=>{visionEnabled=e.target.checked;S.draw()};$('#visionRange').onchange=()=>S.draw();
  function updateFilterButtons() {
    for (const [id, val] of [['#allAssets','all'],['#favoriteAssets','favorites'],['#recentAssets','recent']]) {
      const btn = $(id);
      btn?.classList?.toggle?.('active', filter === val);
      btn?.setAttribute?.('aria-pressed', String(filter === val));
    }
  }
  $('#allAssets').onclick=()=>{filter='all';updateFilterButtons();S.showAssets()};$('#favoriteAssets').onclick=()=>{filter='favorites';updateFilterButtons();S.showAssets()};$('#recentAssets').onclick=()=>{filter='recent';updateFilterButtons();S.showAssets()};$('#favoriteCurrent').onclick=()=>toggleFavorite(S.asset);
  updateFilterButtons();
  $('#assetGrid').addEventListener('contextmenu',e=>{const asset=e.target.closest('.asset');if(asset){e.preventDefault();toggleFavorite(asset.dataset.id)}});
  $('#saveProjectBtn').onclick=()=>saveProject(true);$('#projectsBtn').onclick=projects;$('#closeProjects').onclick=()=>$('#projectDialog').close();$('#subscriptionBtn').onclick=subscription;$('#closeSubscription').onclick=()=>$('#subscriptionDialog').close();
  window.addEventListener('beforeunload',()=>{clearTimeout(saveTimer);cacheRecovery(JSON.stringify(S.project))});
  S.draw();
})();
