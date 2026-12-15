/* Generate layout: a seeded Battle Map Forge dungeon as ordinary editable
 * Map Maker floors, walls (with selectable wall & floor artwork), doors and stairs. */
(() => {
  'use strict';
  const S=window.KrakenStudio,L=window.KrakenLayout,$=s=>document.querySelector(s);
  const STAIRS='stairs_e_01';
  let busy=false;
  const sortApi=()=>window.KrakenLibrarySort;
  const floorAssets=()=>S.assets.filter(a=>{
    if(/Floors|Backgrounds/i.test(a.category||''))return true;
    const k=sortApi()?.kindOf?.(a);
    return k==='Floors'||k==='Ground & water';
  }).sort((a,b)=>a.name.localeCompare(b.name));
  const wallAssets=()=>S.assets.filter(a=>sortApi()?.isWallArt?.(a)&&!sortApi()?.isPath?.(a)).sort((a,b)=>a.name.localeCompare(b.name));
  const named=name=>{
    if(!name)return null;
    const low=String(name).toLowerCase();
    return S.assets.find(a=>a.name===name)||S.assets.find(a=>String(a.name||'').toLowerCase()===low)||null;
  };
  function setting(){return L.SETTINGS.find(s=>s.id===$('#layoutSetting').value)||L.SETTINGS[0]}
  function randomSeed(){const n=new Uint32Array(1);crypto.getRandomValues(n);return 'forge-'+n[0].toString(36)}
  function status(text,bad=false){const s=$('#layoutStatus');s.textContent=text;s.classList.toggle('bad',bad)}
  function wallFor(chosen=$('#layoutWallArt')?.value??'',s=setting()){
    if(chosen==='none')return null;
    const choices=wallAssets();
    if(!choices.length)return null;
    return choices.find(v=>v.id===chosen)||named(chosen)||named(s.wall)||choices[0];
  }
  function updatePreviews(){
    const s=setting();
    const pairs=[
      ['#layoutRoomFloorPreview',()=>floorFor('room',$('#layoutRoomFloor').value,s)],
      ['#layoutCorridorFloorPreview',()=>floorFor('corridor',$('#layoutCorridorFloor').value,s)],
      ['#layoutWallArtPreview',()=>wallFor($('#layoutWallArt')?.value??'',s)],
    ];
    for(const [sel,resolve] of pairs){
      const img=$(sel);if(!img)continue;
      let a=null;try{a=resolve()}catch{a=null}
      if(a&&a.id){img.src='/api/asset/'+encodeURIComponent(a.id)+'?thumb=1';img.alt=a.name;img.hidden=false}
      else{img.removeAttribute('src');img.hidden=true}
    }
  }
  function fillMaterials(){
    const floors=floorAssets(),walls=wallAssets(),s=setting();
    for(const [id,role] of [['#layoutRoomFloor','room'],['#layoutCorridorFloor','corridor']]){
      const select=$(id),kept=select.value;select.replaceChildren(new Option('Setting default ('+s[role].replace(/_/g,' ')+')',''));
      for(const a of floors)select.add(new Option(a.name.replace(/_/g,' '),a.id));
      if(floors.some(a=>a.id===kept))select.value=kept;
    }
    const wallSelect=$('#layoutWallArt');
    if(wallSelect){
      const kept=wallSelect.value,defWall=wallFor('',s);
      wallSelect.replaceChildren(
        new Option(defWall?'Setting default ('+defWall.name.replace(/_/g,' ')+')':'Setting default (LOS lines only)',''),
        new Option('LOS lines only (no wall art)','none'),
      );
      for(const a of walls)wallSelect.add(new Option(a.name.replace(/_/g,' '),a.id));
      if(kept==='none'||walls.some(a=>a.id===kept))wallSelect.value=kept;
    }
    updatePreviews();
  }
  function open(){
    const select=$('#layoutSetting');
    if(!select.options.length)for(const s of L.SETTINGS)select.add(new Option(s.label,s.id));
    const last=S.project.layout;
    if(last&&L.SETTINGS.some(s=>s.id===last.setting)){select.value=last.setting;$('#layoutSeed').value=last.seed}
    if(!$('#layoutSeed').value)$('#layoutSeed').value=randomSeed();
    fillMaterials();
    if(last){
      if(last.roomFloor&&$('#layoutRoomFloor').querySelector(`option[value="${CSS.escape(last.roomFloor)}"]`))$('#layoutRoomFloor').value=last.roomFloor;
      if(last.corridorFloor&&$('#layoutCorridorFloor').querySelector(`option[value="${CSS.escape(last.corridorFloor)}"]`))$('#layoutCorridorFloor').value=last.corridorFloor;
      if(last.wallArt&&$('#layoutWallArt')?.querySelector(`option[value="${CSS.escape(last.wallArt)}"]`))$('#layoutWallArt').value=last.wallArt;
      updatePreviews();
    }
    status('');$('#layoutDialog').showModal();
  }
  function floorFor(role,chosen=$(role==='room'?'#layoutRoomFloor':'#layoutCorridorFloor').value,s=setting()){
    const a=S.assets.find(v=>v.id===chosen)||named(chosen)||named(s[role])||floorAssets()[0];
    if(!a)throw Error('No floor artwork is available. Refresh the asset library.');
    return a;
  }
  // Join contiguous straight wall segments sharing endpoints into continuous polylines / closed loops
  // so baked wall artwork miters cleanly at every corner without gaps or overlaps.
  function chainWallRuns(segs){
    const ptKey=(x,y)=>Math.round(x)+','+Math.round(y);
    const adj=new Map();
    const addAdj=(k,idx)=>{let list=adj.get(k);if(!list){list=[];adj.set(k,list)}list.push(idx)};
    segs.forEach((w,i)=>{addAdj(ptKey(w.x1,w.y1),i);addAdj(ptKey(w.x2,w.y2),i)});
    const used=new Uint8Array(segs.length),runs=[];
    const stepFrom=(k)=>{const list=adj.get(k)||[];for(const idx of list)if(!used[idx])return idx;return -1};
    for(let i=0;i<segs.length;i++){
      if(used[i])continue;
      used[i]=1;
      const pts=[{x:segs[i].x1,y:segs[i].y1},{x:segs[i].x2,y:segs[i].y2}];
      // Extend forward
      while(true){
        const tail=pts[pts.length-1],tk=ptKey(tail.x,tail.y),next=stepFrom(tk);
        if(next<0)break;
        used[next]=1;const s=segs[next];
        pts.push(ptKey(s.x1,s.y1)===tk?{x:s.x2,y:s.y2}:{x:s.x1,y:s.y1});
      }
      // Extend backward
      while(true){
        const head=pts[0],hk=ptKey(head.x,head.y),prev=stepFrom(hk);
        if(prev<0)break;
        used[prev]=1;const s=segs[prev];
        pts.unshift(ptKey(s.x2,s.y2)===hk?{x:s.x1,y:s.y1}:{x:s.x2,y:s.y2});
      }
      const closed=pts.length>=4&&ptKey(pts[0].x,pts[0].y)===ptKey(pts[pts.length-1].x,pts[pts.length-1].y);
      if(closed)pts.pop();
      runs.push({points:pts,closed});
    }
    return runs;
  }
  async function loaded(asset){
    const art=S.image(asset.id);
    try{await art.decode()}catch{throw Error('Could not load artwork '+asset.name+'.')}
    return art;
  }
  // The floor texture repeats from the map's origin, so neighbouring regions
  // with the same floor join without a seam. Cells outside the region stay clear.
  // A region's floor (the generator's rooms and corridors, and Map Maker's agent tools' floors):
  // region {id, name, bounds {x, y, width, height}, and cells (grid squares) or polygons (outlines in
  // map pixels, filled even-odd)}, feather (px: a soft edge that blends into what is under it).
  async function floorObject(region,asset,art,grid,feather=0){
    const scale=asset.gridSize?grid/asset.gridSize:2*grid/Math.max(art.naturalWidth,art.naturalHeight);
    const tile=document.createElement('canvas');tile.width=Math.max(1,Math.round(art.naturalWidth*scale));tile.height=Math.max(1,Math.round(art.naturalHeight*scale));
    tile.getContext('2d').drawImage(art,0,0,tile.width,tile.height);
    const b=region.bounds,canvas=document.createElement('canvas');canvas.width=b.width;canvas.height=b.height;
    const ctx=canvas.getContext('2d'),pattern=ctx.createPattern(tile,'repeat');
    let matrix=new DOMMatrix().translate(-b.x,-b.y);
    if(region.tileRotation){
      const cx=b.x+b.width/2,cy=b.y+b.height/2;
      matrix=matrix.translate(cx,cy).rotate(region.tileRotation).translate(-cx,-cy);
    }
    pattern.setTransform(matrix);
    const outline=c=>{c.beginPath();if(region.cells)for(const q of region.cells)c.rect(q.x*grid-b.x,q.y*grid-b.y,grid,grid);else for(const poly of region.polygons){poly.forEach((v,i)=>i?c.lineTo(v.x-b.x,v.y-b.y):c.moveTo(v.x-b.x,v.y-b.y));c.closePath()}};
    if(feather>0){
      ctx.fillStyle=pattern;ctx.fillRect(0,0,b.width,b.height);
      const mask=document.createElement('canvas');mask.width=b.width;mask.height=b.height;const m=mask.getContext('2d');
      m.filter=`blur(${feather/2}px)`;m.fillStyle='#fff';outline(m);m.fill('evenodd');
      ctx.globalCompositeOperation='destination-in';ctx.drawImage(mask,0,0);ctx.globalCompositeOperation='source-over';
    }else{outline(ctx);ctx.clip('evenodd');ctx.fillStyle=pattern;ctx.fillRect(0,0,b.width,b.height)}
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',0.92));
    const r=await fetch('/api/upload?internal=1&name='+encodeURIComponent('Layout '+region.name),{method:'POST',body:blob});
    if(!r.ok)throw Error((await r.json()).error||'Upload failed');
    const {asset:made}=await r.json();
    return {asset:made,object:{id:region.id,assetId:made.id,name:region.name,x:b.x,y:b.y,width:b.width,height:b.height,rotation:0,visible:true,locked:true}};
  }
  // A generated layout opened as a new map. The dialog's way, and Map Maker's agent tools':
  // {setting, seed, composition, rooms, loops, deadEnds, roomFloor, corridorFloor, wallArt ('none' for LOS only,
  // or art id/name; empty for setting default), doorsOpen, stairs, stairArt, grid}. Throws on failure; returns what it made.
  async function build(o){
    const p=S.project,grid=Math.round(Number(o.grid)||Number(p.grid))||50;
    const s=L.SETTINGS.find(v=>v.id===o.setting)||L.SETTINGS[0],map=L.generate({seed:o.seed||randomSeed(),setting:s.id,composition:o.composition,
      roomCount:o.rooms,loopCount:o.loops,deadEndCount:o.deadEnds});
    if(!map.validation.valid)throw Error('The generator could not make a valid layout from these settings. Try another seed.');
    const out=L.toStudio(map,{grid,doorsOpen:!!o.doorsOpen});
    const rooms=floorFor('room',o.roomFloor||'',s),corridors=floorFor('corridor',o.corridorFloor||'',s),wallAsset=wallFor(o.wallArt??'',s),art=new Map();
    for(const a of new Set([rooms,corridors]))art.set(a.id,await loaded(a));
    status('Laying '+out.regions.length+' floors…');
    const floors=await Promise.all(out.regions.map(region=>{const a=region.kind==='room'?rooms:corridors;return floorObject(region,a,art.get(a.id),grid)}));
    floors.forEach(f=>S.addAsset(f.asset));const objects=floors.map(f=>f.object);
    const stairArt=o.stairArt?S.assets.find(v=>v.id===o.stairArt)||named(o.stairArt):named(STAIRS),stairs=o.stairs!==false&&stairArt?out.stairs.filter(t=>t.kind==='stairs'):[];
    for(const t of stairs)objects.push({id:t.id,assetId:stairArt.id,name:'Stairs',x:t.x,y:t.y,width:t.width,height:t.height,rotation:t.rotation,visible:true});
    objects.forEach(obj=>{obj.layer=obj.name==='Stairs'?'objects':'map'});
    const layoutMeta={...out.layout,roomFloor:o.roomFloor||'',corridorFloor:o.corridorFloor||'',wallArt:o.wallArt??''};
    S.openDocument({version:1,name:s.label+' ('+map.seed+')',width:out.width,height:out.height,grid,background:'#1d1b17',
      objects,walls:out.walls,lights:[],effects:[],exportLayers:p.exportLayers!==false,layout:layoutMeta});
    let wallPieces=0;
    if(wallAsset&&window.KrakenWallArt?.bakeWall){
      const solidWalls=out.walls.filter(w=>w.kind==='wall');
      const runs=chainWallRuns(solidWalls);
      if(runs.length){
        status('Painting '+runs.length+' walls…');
        await loaded(wallAsset);
        const baked=await Promise.all(runs.map((run,idx)=>window.KrakenWallArt.bakeWall(wallAsset.id,run.points,run.closed,{
          prepare:true,los:false,layer:'objects',groupId:'layout-walls-'+(idx+1),name:'Wall - '+wallAsset.name,
        }).catch(()=>null)));
        for(const part of baked){
          if(!part)continue;
          S.addAsset(part.asset);
          S.project.objects.push(part.object);
          wallPieces++;
        }
        if(wallPieces){S.save();S.draw()}
      }
    }
    S.switchMode('view');
    const doors=out.walls.filter(w=>w.kind==='door').length;
    return {roomFloor:rooms.id,corridorFloor:corridors.id,roomFloorName:rooms.name,corridorFloorName:corridors.name,
      wallArt:wallAsset?wallAsset.id:'none',wallArtName:wallAsset?wallAsset.name:'None',wallPieces,
      seed:map.seed,setting:s.id,rooms:map.rooms.length,walls:out.walls.length-doors,doors,stairs:stairs.length,
      roomList:out.regions.filter(r=>r.kind==='room').map(r=>({id:r.id,name:r.name,squares:{x:r.bounds.x/grid,y:r.bounds.y/grid,width:r.bounds.width/grid,height:r.bounds.height/grid}}))};
  }
  async function generate(e){
    e.preventDefault();if(busy)return;
    busy=true;$('#layoutGo').disabled=true;status('Generating…');
    try{
      const made=await build({seed:$('#layoutSeed').value,setting:setting().id,composition:$('#layoutComposition').value,rooms:$('#layoutRooms').value,
        loops:$('#layoutLoops').value,deadEnds:$('#layoutDeadEnds').value,roomFloor:$('#layoutRoomFloor').value,corridorFloor:$('#layoutCorridorFloor').value,
        wallArt:$('#layoutWallArt')?.value??'',doorsOpen:$('#layoutDoorsOpen').checked,stairs:$('#layoutStairs').checked});
      $('#layoutDialog').close();
      S.toast(`${made.rooms} rooms, ${made.walls} walls${made.wallPieces?' ('+made.wallArtName+')':''}, ${made.doors?made.doors+' doors':'open passages'}${made.stairs?', '+made.stairs+' stairs':''}. Seed ${made.seed}.`);
    }catch(error){status(error.message,true)}finally{busy=false;$('#layoutGo').disabled=false}
  }
  window.KrakenGenerate={build,floorObject,loaded,SETTINGS:L.SETTINGS};
  $('#layoutBtn').onclick=open;$('#closeLayout').onclick=()=>$('#layoutDialog').close();
  $('#layoutDice').onclick=()=>{$('#layoutSeed').value=randomSeed()};
  $('#layoutSetting').onchange=fillMaterials;
  $('#layoutRoomFloor').onchange=updatePreviews;
  $('#layoutCorridorFloor').onchange=updatePreviews;
  if($('#layoutWallArt'))$('#layoutWallArt').onchange=updatePreviews;
  $('#layoutForm').onsubmit=generate;
})();
