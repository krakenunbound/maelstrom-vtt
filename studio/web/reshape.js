/* Drag a shared wall or slide an opening. All affected art is prepared before
 * replacing geometry, so the entire edit is one operation in project history. */
(() => {
  'use strict';
  const EPS = 1e-5;
  const pairs = flat => Array.from({length: flat.length / 2}, (_, i) => ({x: flat[2*i], y: flat[2*i+1]}));
  const flatten = pts => pts.flatMap(p => [p.x, p.y]);
  const dist = (a,b) => Math.hypot(b.x-a.x,b.y-a.y);
  const shift = (p,dx,dy) => ({x:p.x+dx,y:p.y+dy});
  const centre = o => ({x:o.x+o.width/2,y:o.y+o.height/2});
  const isPortal = w => ['door','secret','window','invisible','toggle'].includes(w.type);
  const signedArea = pts => pts.reduce((area, p, i) => {
    const q = pts[(i+1)%pts.length]; return area + p.x*q.y-p.y*q.x;
  },0)/2;
  const side = (a,b,p) => (b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x);

  // Store normalized points in bitmap-local coordinates. Existing object move,
  // rotate, duplicate and scale operations then carry the boundary with them.
  function floorShape(loops, object, tileRotation) {
    return {loops:loops.map(loop=>loop.flatMap(p=>[(p.x-object.x)/object.width,(p.y-object.y)/object.height])), tileRotation};
  }
  function worldLoops(o) {
    const c = centre(o), angle = (o.rotation || 0)*Math.PI/180;
    return o.floorShape.loops.map(loop => pairs(loop).map(p=>{
      const x=(p.x-.5)*o.width,y=(p.y-.5)*o.height;
      return shift(c,x*Math.cos(angle)-y*Math.sin(angle),x*Math.sin(angle)+y*Math.cos(angle));
    }));
  }
  function edges(pts, closed, callback) {
    for(let i=0;i<pts.length-(closed?0:1);i++){
      const a=pts[i],b=pts[(i+1)%pts.length];
      if(dist(a,b)>EPS) callback(a,b);
    }
  }
  function frame(a,b) {
    const len=dist(a,b), ux=(b.x-a.x)/len, uy=(b.y-a.y)/len;
    return {a,b,len,ux,uy,
      along:q=>(q.x-a.x)*ux+(q.y-a.y)*uy,
      across:q=>(q.y-a.y)*ux-(q.x-a.x)*uy,
      at:t=>shift(a,t*ux,t*uy)};
  }
  function extendingRun(line, segments) {
    const spans=[];
    for(const {a,b} of segments) {
      if(Math.abs(line.across(a))>EPS||Math.abs(line.across(b))>EPS) continue;
      const s=line.along(a), t=line.along(b);
      spans.push([Math.min(s,t), Math.max(s,t)]);
    }
    spans.push([0,line.len]); spans.sort((a,b)=>a[0]-b[0]);
    let lo=spans[0][0],hi=spans[0][1];
    for(const [s,t] of spans.slice(1)){
      if(s<=hi+EPS) hi=Math.max(hi,t);
      else if(lo<=EPS&&hi>=line.len-EPS) break;
      else {lo=s;hi=t}
    }
    return {lo,hi};
  }
  function hits(line, p, lo, hi, radius=EPS) {
    const t=line.along(p);
    return Math.abs(line.across(p))<=radius && t>=lo-EPS && t<=hi+EPS;
  }
  function validLoop(before,after) {
    if(signedArea(before)*signedArea(after)<=0 || Math.abs(signedArea(after))<2) return false;
    for(let i=0;i<after.length;i++){
      const a=after[i], b=after[(i+1)%after.length];
      if(dist(a,b)<.5) return false;
      for(let j=i+2;j<after.length;j++){
        if(i===0&&j===after.length-1) continue;
        const c=after[j],d=after[(j+1)%after.length];
        if(side(a,b,c)*side(a,b,d)<-EPS && side(c,d,a)*side(c,d,b)<-EPS) return false;
      }
    }
    return true;
  }
  function legacyOutline(floor, walls, geometry) {
    const group = walls.filter(w => w.groupId && w.groupId===floor.groupId);
    // Probe both sides of an edge; unlike the bitmap centre this works on an L-shaped room.
    for (const w of group) {
      if (!w.points || w.points.length<4) continue;
      const [a,b]=pairs(w.points), len=dist(a,b);
      if(len<EPS)continue;
      for(const s of [-.1,.1]){
        const q={x:(a.x+b.x)/2+s*(a.y-b.y)/len,y:(a.y+b.y)/2+s*(b.x-a.x)/len};
        const rings=geometry.enclosureLoops(group,q);
        if(rings.length) return rings;
      }
    }
    return [];
  }
  function describe(p, geometry) {
    const segments=[], floors=new Map(), floorGroups=new Set(), walls=p.walls;
    function add(pts,closed,owner,role) {
      edges(pts,closed,(a,b)=>segments.push({a,b,owner,role}));
    }
    for(const o of p.objects) if(o.floor) {
      const loops=o.floorShape?.loops ? worldLoops(o) : legacyOutline(o,walls,geometry);
      floors.set(o,loops); if(o.groupId) floorGroups.add(o.groupId);
      for(const l of loops) add(l,true,o,'floor');
    }
    for(const w of walls) if(w.points) add(pairs(w.points),w.flags?.includes('closed'),w,isPortal(w)?'portal':'wall');
    for(const o of p.objects) if(o.wallPath && !/^Path - /i.test(o.name||''))
      add(pairs(o.wallPath.points),o.wallPath.closed,o,'art');
    return {segments,floors,floorGroups};
  }
  function pick(data, point, tool, radius) {
    let best, tolerance=radius;
    for(const s of data.segments) {
      if(tool==='slide' && s.role!=='portal') continue;
      if(tool==='reshape' && s.role!=='floor' && !data.floorGroups.has(s.owner.groupId)) continue;
      const line=frame(s.a,s.b), t=Math.max(0,Math.min(line.len,line.along(point))), d=dist(point,line.at(t));
      if(d<tolerance){best=s;tolerance=d}
    }
    if(!best)return null;
    let line=frame(best.a,best.b);
    if(tool==='slide'){
      const pts=pairs(best.owner.points);
      line=frame(pts[0],pts.at(-1));
      if (!Number.isFinite(line.ux) || pts.some(p=>Math.abs(line.across(p))>EPS)) return null;
    }
    const candidates=tool==='reshape'?data.segments:data.segments.filter(s=>s.role==='wall'||s.role==='art');
    let {lo,hi}=extendingRun(line,candidates);
    if(tool==='slide'){
      for(const s of data.segments){
        if(s.role==='floor'||s.role==='art'||s.owner===best.owner)continue;
        for(const p of [s.a,s.b]){
          if(Math.abs(line.across(p))>EPS)continue;
          const t=line.along(p);
          if(s.role==='wall' && Math.abs(line.across(s.a))<EPS && Math.abs(line.across(s.b))<EPS)continue;
          if(t<=EPS)lo=Math.max(lo,t);else if(t>=line.len-EPS)hi=Math.min(hi,t);
          else return null; // another wall already terminates in the opening
        }
      }
    }
    return {line,lo,hi,tool,owner:best.owner};
  }
  function plan(p,data,hit,amount) {
    const {line,lo,hi,tool}=hit, slide=tool==='slide';
    if(slide) amount=Math.max(Math.min(amount,hi-line.len-1),lo+1);
    if(slide && (amount < lo-EPS || amount>hi-line.len+EPS)) throw Error('There is no space along this wall to slide the opening.');
    const dx=amount*(slide?line.ux:-line.uy),dy=amount*(slide?line.uy:line.ux);
    const on=q=>hits(line,q,slide?0:lo,slide?line.len:hi);
    const moved=q=>on(q)?shift(q,dx,dy):q;
    const walls=new Map(),art=new Map(),floors=new Map(),fixtures=new Map(),lights=new Map(),groups=new Set();
    function change(pts) {
      const out=pts.map(moved);
      return out.some((q,i)=>q!==pts[i])?out:null;
    }
    for(const w of p.walls) if(w.points){
      const changed=change(pairs(w.points));if(!changed) continue;
      walls.set(w,changed);groups.add(w.groupId);
    }
    for(const o of p.objects) if(o.wallPath && !/^Path - /i.test(o.name||'')){
      const changed=change(pairs(o.wallPath.points)); if(!changed)continue;
      art.set(o,changed);groups.add(o.groupId);
    }
    if(!slide) for(const [o,loops] of data.floors){
      if(!loops.length && groups.has(o.groupId))throw Error('This older floor has no recoverable outline. Close the perimeter before reshaping it.');
      let changed=false;
      const next=loops.map(ring=>{
        const out=change(ring);if(!out)return ring;
        if(!validLoop(ring,out)) throw Error('This move would fold or collapse the floor.');
        changed=true;return out;
      });
      if(changed){floors.set(o,next);groups.add(o.groupId)}
    }
    const portalArt = o=>o.openingId===hit.owner.id || /^opening-art-/.test(o.id)||/\b(door|window|bars|portcullis|gate|shutter|slit)\b/i.test(o.name||'');
    const attached=(q,r)=>hits(line,q,slide?0:lo,slide?line.len:hi,r);
    for(const o of p.objects){
      if(o.floor||o.wallPath)continue;
      if(o.wallArt && o.wallId){
        const source=[...walls.keys()].find(w=>w.id===o.wallId);
        if(source){
          const pts=walls.get(source), a=pts[0],b=pts.at(-1), length=dist(a,b);
          fixtures.set(o,{x:(a.x+b.x-length)/2,y:(a.y+b.y-o.height)/2,width:length,rotation:Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI});
        }
        continue;
      }
      if(o.wallAnchor && !slide){
        const center=centre(o),theta=(o.rotation||0)*Math.PI/180;
        const x=o.wallAnchor.x*o.width,y=o.wallAnchor.y*o.height;
        const anchor=shift(center,x*Math.cos(theta)-y*Math.sin(theta),x*Math.sin(theta)+y*Math.cos(theta));
        if(attached(anchor,EPS))fixtures.set(o,{x:o.x+dx,y:o.y+dy});
        continue;
      }
      const onWall=(!slide && /\b(sconce|torch|lantern|wall lamp)\b/i.test(o.name||'')) ||
        (groups.has(o.groupId)&&portalArt(o)) || (o.openingId && [...walls.keys()].some(w=>w.id===o.openingId));
      if(onWall && attached(centre(o),p.grid*.3)) fixtures.set(o,{x:o.x+dx,y:o.y+dy});
    }
    if(!slide) for(const light of p.lights||[]) if(attached(light,p.grid*.25))lights.set(light,{x:light.x+dx,y:light.y+dy});
    const allPoints=[...walls.values(),...art.values(),...[...floors.values()].flat()].flat();
    if(allPoints.some(q=>q.x < -EPS || q.y < -EPS || q.x>p.width+EPS || q.y>p.height+EPS)) throw Error('The wall must stay on the map.');
    if(Math.abs(amount)<.5 || (!walls.size && !art.size && !floors.size))return null;
    return {walls,art,floors,fixtures,lights,dx,dy};
  }
  const api={floorShape,worldLoops,describe,pick,plan};
  if(typeof module!=='undefined' && module.exports){module.exports=api;return}
  const S=window.KrakenStudio, canvas=document.querySelector('#mapCanvas'), geometry=window.KrakenRoomGeometry;
  const status=text=>{document.querySelector('#roomStatus').textContent=text};
  const source=id=>S.assets.find(a=>a.id===id);
  let gesture=null, mount=null, revision=0, busy=false;
  const signature=p=>JSON.stringify([p.objects,p.walls,p.lights,p.layers,p.width,p.height,p.grid]);
  async function commit(p,edit,serial,before) {
    const objects=new Map(edit.fixtures), assets=[];
    for(const item of [...edit.art.keys(),...edit.floors.keys(),...edit.fixtures.keys()]) {
      if(item.locked || window.KrakenLayers.locked(item) || window.KrakenLayers.hidden(item)) throw Error('Unlock and show the attached artwork or layer to edit this wall.');
    }
    for(const w of edit.walls.keys()) if(w.locked) throw Error('Unlock the attached wall first.');
    for(const [o,loops] of edit.floors) {
      const texture=source(o.sourceArt)||S.assets.find(a=>a.name===o.name?.replace(/^Room · /,''));
      if(!texture)throw Error('Open the source floor texture pack before reshaping this room.');
      const points=loops.flat(), minX=Math.floor(Math.min(...points.map(q=>q.x))), minY=Math.floor(Math.min(...points.map(q=>q.y)));
      const bounds={x:minX,y:minY,width:Math.ceil(Math.max(...points.map(q=>q.x)))-minX,height:Math.ceil(Math.max(...points.map(q=>q.y)))-minY};
      if(bounds.width*bounds.height>12000000)throw Error('The reshaped floor exceeds the room size limit.');
      const angle=(o.rotation||0)+(o.floorShape?.tileRotation||0);
      const part=await window.KrakenGenerate.floorObject({id:o.id,name:o.name,bounds,polygons:loops,tileRotation:angle},{...texture,gridSize:o.sourceGridSize||texture.gridSize},await window.KrakenGenerate.loaded(texture),p.grid);
      objects.set(o,{...bounds,rotation:0,assetId:part.asset.id,sourceArt:texture.id,floorShape:floorShape(loops,bounds,angle)});
      assets.push(part.asset);
    }
    for(const [o,pts] of edit.art) {
      const path=o.wallPath;
      if(!source(path.assetId))throw Error('Open the source wall strip pack before reshaping this wall.');
      const part=await window.KrakenWallArt.bakeWall(path.assetId,pts,path.closed,{prepare:true,los:false,groupId:o.groupId,layer:o.layer,scale:path.scale,caps:path.caps,capAssetId:path.capAssetId});
      const {assetId,x,y,width,height,rotation,wallPath}=part.object;
      objects.set(o,{assetId,x,y,width,height,rotation,wallPath});assets.push(part.asset);
    }
    if(S.project!==p || revision!==serial)throw Error('The active edit changed while preparing this geometry.');
    if(signature(p)!==before)throw Error('The map changed while preparing this edit. Drag the wall again.');
    S.snapshot();
    for(const [o,patch] of objects) Object.assign(o,patch);
    for(const [w,pts] of edit.walls) w.points=flatten(pts);
    for(const [l,patch] of edit.lights)Object.assign(l,patch);
    if(assets.length)S.addAssets(assets);
    S.save();S.draw();status(edit.floors.size?'Room boundaries and floors updated.':'Wall and opening updated.');
    return {walls:[...edit.walls.keys()].map(w=>w.id), floors:[...edit.floors.keys()].map(o=>o.id),
      objects:[...objects.keys()].map(o=>o.id), lights:[...edit.lights.keys()].map(l=>l.id)};
  }
  async function editEdge(tool, from, to) {
    if(busy || gesture || mount)throw Error('Finish the current room edit first.');
    const p=S.project, data=describe(p,geometry), hit=pick(data,from,tool,p.grid*.16);
    if(!hit)throw Error(tool==='slide'?'Start on a straight opening.':'Start on the edge of a built room.');
    const measure=tool==='slide'?hit.line.along:hit.line.across;
    const edit=plan(p,data,hit,measure(to)-measure(from));
    if(!edit)throw Error('The requested movement is too small or has no editable geometry.');
    busy=true;
    try{return await commit(p,edit,revision,signature(p))}
    finally{busy=false}
  }
  function cancel(){const had=!!(gesture||mount);gesture=mount=null;revision++;return had}
  const mountable=o=>!o.floor && !o.wallPath && o.layer!=='map' && o.visible!==false &&
    !o.locked && !window.KrakenLayers.locked(o) && !window.KrakenLayers.hidden(o);
  function attach(o, anchor, wallPoint, hit) {
    const line=hit.line, spot=line.at(Math.max(0,Math.min(line.len,line.along(wallPoint))));
    const c=centre(o),x=anchor.x-c.x,y=anchor.y-c.y,theta=(o.rotation||0)*Math.PI/180;
    S.snapshot();
    o.wallAnchor={x:(x*Math.cos(theta)+y*Math.sin(theta))/o.width,y:(y*Math.cos(theta)-x*Math.sin(theta))/o.height};
    o.x+=spot.x-anchor.x;o.y+=spot.y-anchor.y;
    S.save();S.draw();status('Fixture attached to the wall.');
    return {id:o.id, wallAnchor:{...o.wallAnchor}};
  }
  function attachById(id, anchor, wallPoint) {
    if(busy || gesture || mount)throw Error('Finish the current room edit first.');
    const p=S.project,o=p.objects.find(o=>o.id===id);
    if(!o||!mountable(o))throw Error('Choose visible, unlocked fixture artwork.');
    const q=anchor || centre(o);
    if(!window.KrakenEditorCore.rotatedHitTest(o,q))throw Error('Anchor must be a point on the fixture.');
    const hit=pick(describe(p,geometry),wallPoint,'reshape',p.grid*.16);
    if(!hit)throw Error('Choose a point on a room wall.');
    return attach(o,q,wallPoint,hit);
  }
  function mountFixture(e,q){
    const p=S.project;
    if(!mount){
      const o=[...p.objects].reverse().find(o=>mountable(o) && window.KrakenEditorCore.rotatedHitTest(o,q));
      if(!o){status('Click the part of the artwork that should touch the wall.');return true}
      if(e.shiftKey && o.wallAnchor){S.snapshot();delete o.wallAnchor;S.save();S.draw();status('Fixture detached.');return true}
      mount={p,id:o.id,point:q};status('Click a wall to place this fixture. Esc cancels.');return true;
    }
    const hit=pick(describe(p,geometry),q,'reshape',10/S.zoom);
    if(!hit){status('Click on a room wall.');return true}
    const o=p.objects.find(o=>o.id===mount.id);
    if(!o || mount.p!==p){cancel();return true}
    attach(o,mount.point,q,hit);mount=null;return true;
  }
  function down(e,tool){
    if(busy)return true;
    const p=S.project,q=S.point(e);
    if(tool==='mount')return mountFixture(e,q);
    const data=describe(p,geometry);
    const hit=pick(data,q,tool,Math.max(8/S.zoom,p.grid*.13));
    if(!hit){status(tool==='slide'?'Start on a straight door, window or barred opening.':'Start on the edge of a room made with Build rooms.');return true}
    gesture={p,data,hit,start:q,before:signature(p),edit:null,error:'',pointer:e.pointerId};
    canvas.setPointerCapture(e.pointerId);status('Drag to preview. Release to apply, or press Esc to cancel.');S.draw();return true;
  }
  function move(e){
    if(!gesture || e.pointerId!==gesture.pointer)return false;
    if(S.project!==gesture.p){cancel();return false}
    const g=gesture,q=S.point(e),{line,tool}=g.hit,project=g.p;
    const measure=tool==='slide'?line.along:line.across;
    let amount=measure(q)-measure(g.start);
    if(!e.ctrlKey && !e.metaKey && project.gridType!=='gridless' && project.wallGridSnap!==false)amount=Math.round(amount/(project.grid/2))*project.grid/2;
    try{g.edit=plan(project,g.data,g.hit,amount);g.error=''}
    catch(error){g.edit=null;g.error=error.message}
    status(g.error||'Release to apply, or press Esc to cancel.');S.draw();return true;
  }
  function up(e){
    if(!gesture||e.pointerId!==gesture.pointer)return false;
    move(e);
    const g=gesture;gesture=null;
    if(!g || !g.edit){S.draw();return true}
    busy=true;const serial=revision;status('Updating room artwork…');
    commit(g.p,g.edit,serial,g.before).catch(err=>{if(S.project===g.p && serial===revision)status(err.message)}).finally(()=>{busy=false;S.draw()});
    return true;
  }
  function draw(ctx,z){
    if(!gesture)return;
    const {hit,edit}=gesture, l=hit.line, from=hit.tool==='slide'?0:hit.lo,to=hit.tool==='slide'?l.len:hit.hi;
    ctx.save();ctx.strokeStyle='#7af0ce';ctx.fillStyle='#5debc22b';ctx.lineWidth=2/z;
    if(edit)for(const loops of edit.floors.values()){
      ctx.beginPath();
      for(const loop of loops){loop.forEach((q,i)=>i?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y));ctx.closePath()}
      ctx.fill('evenodd');ctx.stroke();
    }
    const a=l.at(from),b=l.at(to),dx=edit?.dx||0,dy=edit?.dy||0;
    ctx.beginPath();ctx.moveTo(a.x+dx,a.y+dy);ctx.lineTo(b.x+dx,b.y+dy);ctx.lineWidth=5/z;ctx.stroke();ctx.restore();
  }
  canvas.addEventListener('pointercancel',()=>{if(cancel())S.draw()});
  window.KrakenReshape={...api,down,move,up,cancel,draw,editEdge,attachById};
})();
