/* Floor plans use one shared map coordinate system. Section handles are the
 * same stair landings the editor and play test draw in plan. */
window.KrakenAtlas = (() => {
  'use strict';
  const S = window.KrakenStudio, M = window.KrakenAtlasModel, $ = s=>document.querySelector(s);
  const panel = $('#atlasPanel'), tab = $('#atlasBadge');
  panel.innerHTML = `<h3>Floors &amp; states</h3>
    <div class="atlas-fields"><label>Floor<select id="atlasLevel"></select></label>
    <div class="atlas-buttons"><button id="atlasNewLevel">Add floor</button><button id="atlasRename">Rename</button><button id="atlasDropFloor">Remove floor</button></div>
    <label>Floor elevation <input id="atlasZ" type="number" step="any"></label>
    <label>Encounter state<select id="atlasState"></select></label>
    <div class="atlas-buttons"><button id="atlasNewState">Add encounter state</button><button id="atlasDropState">Remove state</button></div>
    <p class="los-help" id="atlasStateHelp"></p>
    <h3>Building section</h3><label>Section position <input id="atlasCut" type="range" min="0" max="1000" value="500"></label>
    <canvas id="atlasSection" width="560" height="300" aria-label="Side view of floors and stair landings"></canvas>
    <div class="atlas-buttons"><button id="atlasStair">Link stair landings</button><button id="atlasRoof">Mark roof art</button></div>
    <p class="los-help" id="atlasHelp" aria-live="polite"></p><div id="atlasLinks"></div></div>`;
  const section = $('#atlasSection');
  const playStates=document.createElement('label');
  playStates.className='play-row';playStates.dataset.panel='play';playStates.hidden=true;
  playStates.append('Encounter state ');
  const quick=document.createElement('select');quick.id='playAtlasState';playStates.append(quick);
  $('#playPanel').before(playStates);
  let mode = '', start = null, drag = null, rows = [], previous = null, signature = '';
  const virtual = {id:'ground',name:'Ground floor',elevation:0,states:[]};
  const levels = p=>p.atlas?.levels || [virtual];
  const active = p=>M.current(p) || virtual;
  const cut = p=>p.height * Number($('#atlasCut').value)/1000;
  const help = text=>$('#atlasHelp').textContent=text;
  const uid = prefix=>prefix+'-'+crypto.randomUUID();
  function cancel() {
    mode=''; start=drag=null;
    help('Click the plan to move the dashed section line. Drag a stair endpoint in the side view to reposition its landing.');
  }
  function change(fn) {
    const p=structuredClone(S.project);
    M.ensure(p);
    try { fn(p); S.replace(p); }
    catch(e) { S.toast(e.message,true); return false; }
    return true;
  }
  const ask=(title,value)=>window.KrakenWorkspace.ask({title,value});
  $('#atlasNewLevel').onclick=async()=>{
    const orig=S.project, name=await ask('Add floor','Upper floor');
    if (!name || orig!==S.project) return;
    change(p=>{
      const id=uid('floor'), z=Math.max(...levels(p).map(l=>l.elevation))+10;
      p.atlas.levels.push({id,name:name.slice(0,80),elevation:z,states:[],
        base:{objects:[],walls:[],lights:[],effects:[],regions:[],sounds:[],background:p.background}});
      M.switchView(p,id,null);
    });
  };
  $('#atlasRename').onclick=async()=>{
    const orig=S.project, name=await ask('Rename floor',active(orig).name);
    if (name && orig===S.project) change(p=>{M.current(p).name=name.slice(0,80)});
  };
  $('#atlasDropFloor').onclick=async()=>{
    const orig=S.project,level=active(orig);
    if(levels(orig).length<2 || !await window.KrakenWorkspace.ask({title:'Remove '+level.name+'?',message:'Removes this floor, its states and its stair connections. Undo restores them.',accept:'Remove floor'}) || orig!==S.project)return;
    change(p=>{
      const other=p.atlas.levels.find(l=>l.id!==level.id);
      M.switchView(p,other.id,other.state);
      p.atlas.levels=p.atlas.levels.filter(l=>l.id!==level.id);
      p.atlas.stairs=p.atlas.stairs.filter(s=>s.a.level!==level.id && s.b.level!==level.id);
    });
  };
  $('#atlasDropState').onclick=async()=>{
    const orig=S.project,level=active(orig),state=level.states.find(s=>s.id===level.state);
    if(!state || !await window.KrakenWorkspace.ask({title:'Remove '+state.name+'?',accept:'Remove state'}) || orig!==S.project)return;
    change(p=>{M.switchView(p,level.id,null);M.current(p).states=M.current(p).states.filter(s=>s.id!==state.id)});
  };
  $('#atlasNewState').onclick=async()=>{
    const orig=S.project, name=await ask('Add encounter state','Flooded');
    if (!name || orig!==S.project) return;
    change(p=>{
      const level=M.current(p), id=uid('state');
      level.states.push({id,name:name.slice(0,80),patch:level.state?M.diff(level.base,p):null});
      M.switchView(p,level.id,id);
    });
  };
  $('#atlasLevel').onchange=e=>change(p=>{
    const dest=p.atlas.levels.find(l=>l.id===e.target.value); M.switchView(p,dest.id,dest.state);
  });
  $('#atlasState').onchange=e=>change(p=>M.switchView(p,p.atlas.active,e.target.value || null));
  quick.onchange=()=>{
    const st=window.KrakenPlay._state,{party,who,token}=st;
    if(change(p=>M.switchView(p,p.atlas.active,quick.value || null)) && token){
      st.party=party;st.who=who;window.KrakenPlay.goToLanding(S.project,token);
    }
  };
  $('#atlasZ').onchange=e=>{
    const z=e.target.valueAsNumber;
    if (!Number.isFinite(z) || Math.abs(z)>1e6) {e.target.value=active(S.project).elevation;return;}
    change(p=>{M.current(p).elevation=z});
  };
  $('#atlasCut').oninput=()=>S.draw();
  tab.onclick=()=>S.switchMode('atlas');
  $('#atlasRoof').onclick=()=>{cancel();mode='roof';help('Click roof artwork on the plan to toggle it. Play test hides it while the token is underneath.');};
  $('#atlasStair').onclick=()=>{
    cancel();
    if (levels(S.project).length<2) {help('Add a second floor first.');return;}
    mode='stairs';help('In the section, click the first landing, then the landing on another floor.');
  };
  function sectionPos(p,a) {
    const row=rows.find(r=>r.level.id===a.level);
    return row && {x:16+a.x/p.width*(section.width-32),y:row.y};
  }
  function sectionDraw(p) {
    const list=[...levels(p)].sort((a,b)=>a.elevation-b.elevation);
    const h=Math.max(300,70+list.length*46),w=section.width;
    if(section.height!==h)section.height=h;
    const ctx=section.getContext('2d');
    const min=list[0].elevation,max=list.at(-1).elevation;
    const room=h-92-(list.length-1)*42;
    rows=list.map((level,i)=>{
      const relative=max===min ? .45 : (level.elevation-min)/(max-min);
      return {level,y:h-42-i*42-relative*room};
    });
    ctx.clearRect(0,0,w,h);ctx.font='19px sans-serif';
    const atY=cut(p);
    for(const {level,y} of rows) {
      const live=level.id===active(p).id, data=live?p:level.base || {};
      ctx.strokeStyle=live?'#75cfbc':'#66787f';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(12,y);ctx.lineTo(w-12,y);ctx.stroke();
      ctx.fillStyle=live?'#c2e8da':'#c2cdcf';ctx.fillText(level.name+' · '+level.elevation+' '+(p.gridUnits||'ft'),16,y-16,w-32);
      for (const wall of data.walls || []) {
        const pts=wall.points || [];
        const n=pts.length/2, end=wall.flags?.includes('closed')?n:n-1;
        for(let i=0;i<end;i++) {
          const j=(i+1)%n, ay=pts[2*i+1],by=pts[2*j+1];
          if((ay>atY)===(by>atY))continue;
          const x=pts[2*i]+(pts[2*j]-pts[2*i])*(atY-ay)/(by-ay);
          ctx.fillRect(16+x/p.width*(w-32)-2,y-13,4,13);
        }
      }
      for(const obj of data.objects || []) {
        if(!(obj.floorShape?.loops || obj.roof) || obj.visible===false)continue;
        const loops=obj.floorShape?.loops?window.KrakenReshape.worldLoops(obj):[Object.values(window.KrakenEditorCore.rotatedCorners(obj))];
        const hits=[];
        for(const loop of loops) for(let i=0;i<loop.length;i++){
          const a=loop[i],b=loop[(i+1)%loop.length];
          if((a.y>atY)!==(b.y>atY))hits.push(a.x+(atY-a.y)*(b.x-a.x)/(b.y-a.y));
        }
        hits.sort((a,b)=>a-b);
        ctx.fillStyle=obj.roof?'#e2b875':live?'#75cfbc':'#9facaf';
        for(let i=0;i+1<hits.length;i+=2)ctx.fillRect(16+hits[i]/p.width*(w-32),obj.roof?y-12:y,
          (hits[i+1]-hits[i])/p.width*(w-32),4);
      }
    }
    for(const stair of p.atlas?.stairs || []) {
      const a=sectionPos(p,stair.a),b=sectionPos(p,stair.b);if(!a||!b)continue;
      ctx.strokeStyle='#edba80';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
      for(const q of [a,b]) {ctx.fillStyle='#edba80';ctx.beginPath();ctx.arc(q.x,q.y,6,0,2*Math.PI);ctx.fill();}
    }
    if(start) {const q=sectionPos(p,start);if(q){ctx.fillStyle='white';ctx.fillRect(q.x-4,q.y-4,8,8);}}
  }
  function atSection(e) {
    const r=section.getBoundingClientRect(), p=S.project;
    const x=(e.clientX-r.left)*section.width/r.width,y=(e.clientY-r.top)*section.height/r.height;
    const row=rows.reduce((best,v)=>Math.abs(v.y-y)<Math.abs(best.y-y)?v:best,rows[0]);
    return {level:row.level.id,x:Math.round(Math.max(0,Math.min(1,(x-16)/(section.width-32)))*p.width),y:Math.round(cut(p))};
  }
  section.onpointerdown=e=>{
    if(e.button!==0||!rows.length)return;
    const q=atSection(e);
    if(mode==='stairs') {
      if(!start){start=q;help('Now click the landing on another floor.');sectionDraw(S.project);return;}
      if(q.level===start.level){help('Choose a different floor for the second landing.');return;}
      const a=start;
      cancel();change(p=>p.atlas.stairs.push({id:uid('stairs'),a,b:q}));return;
    }
    for(const stair of S.project.atlas?.stairs || []) for(const k of ['a','b']) {
      const v=stair[k];
      if(q.level===v.level && Math.abs(q.x-v.x)<18*S.project.width/(section.width-32)){
        drag={id:stair.id,k};section.setPointerCapture(e.pointerId);return;
      }
    }
  };
  section.onpointerup=e=>{
    if(!drag)return;
    const {id,k}=drag,q=atSection(e);drag=null;
    change(p=>{const stair=p.atlas.stairs.find(s=>s.id===id);
      if(q.level===stair[k==='a'?'b':'a'].level)throw Error('A stair must connect different floors.');
      stair[k]=q;});
  };
  section.onpointercancel=()=>{drag=null};
  function ends(p) {
    const id=active(p).id;
    return (p.atlas?.stairs||[]).filter(s=>s.a.level===id || s.b.level===id)
      .map(s=>s.a.level===id?{id:s.id,from:s.a,to:s.b}:{id:s.id,from:s.b,to:s.a});
  }
  function go(to,play) {
    const saved=play && window.KrakenPlay._state.party;
    const who=play && window.KrakenPlay._state.who;
    if (change(p=>{
      const from=M.current(p),dest=p.atlas.levels.find(l=>l.id===to.level);
      const name=from.states.find(s=>s.id===from.state)?.name.toLowerCase();
      const matches=name?dest.states.filter(s=>s.name.toLowerCase()===name):[];
      M.switchView(p,to.level,matches.length===1?matches[0].id:null);
    }) && play) {
      const st=window.KrakenPlay._state;st.party=saved;st.who=who;window.KrakenPlay.goToLanding(S.project,to);S.draw();
    }
  }
  function pointer(e) {
    if(e.button!==0 || !['atlas','play'].includes(S.mode))return false;
    const p=S.project,q=S.point(e);
    if(S.mode==='play') {
      const hit=ends(p).find(v=>Math.hypot(v.from.x-q.x,v.from.y-q.y)<12/S.zoom);
      if(!hit)return false;
      go(hit.to,true);return true;
    }
    if(mode==='roof') {
      const item=[...p.objects].reverse().find(o=>o.visible!==false && !window.KrakenLayers.hidden(o) && window.KrakenEditorCore.rotatedHitTest(o,q));
      if(item) {S.snapshot();item.roof=!item.roof;S.save();S.draw();help(item.roof?'Marked as roof. Click again to remove.':'Roof mark removed.');}
    } else if(mode==='relocate' && start) {
      const {id,k}=start;cancel();change(next=>Object.assign(next.atlas.stairs.find(s=>s.id===id)[k],q));
    } else {$('#atlasCut').value=Math.round(1000*q.y/p.height);S.draw();}
    return true;
  }
  function draw(ctx,z) {
    const p=S.project,level=active(p);
    tab.hidden=!p.atlas;tab.textContent=M.sceneName({...p,name:''});
    if(previous!==p){previous=p;cancel();signature='';}
    if(S.mode!=='play' && S.mode!=='atlas')return;
    const options=levels(p).map(l=>[l.id,l.name,l.elevation]), landings=ends(p);
    playStates.hidden=S.mode!=='play'||!level.states.length;
    if(!playStates.hidden && (quick.dataset.floor!==level.id || quick.dataset.states!==JSON.stringify(level.states.map(s=>[s.id,s.name])))){
      quick.replaceChildren(new Option('Base map',''),...level.states.map(s=>new Option(s.name,s.id)));
      quick.dataset.floor=level.id;quick.dataset.states=JSON.stringify(level.states.map(s=>[s.id,s.name]));
    }
    quick.value=level.state||'';
    if(S.mode==='atlas'){
      const sig=JSON.stringify([options,level.id,level.state,level.states.map(s=>[s.id,s.name]),landings]);
      if(sig!==signature) {
        signature=sig;
        $('#atlasLevel').replaceChildren(...options.map(([id,name])=>new Option(name,id)));$('#atlasLevel').value=level.id;
        $('#atlasState').replaceChildren(new Option('Base map',''),...level.states.map(s=>new Option(s.name,s.id)));
        $('#atlasState').value=level.state||'';$('#atlasZ').value=level.elevation;
        $('#atlasDropFloor').disabled=options.length<2;$('#atlasDropState').disabled=!level.state;
        $('#atlasStateHelp').textContent=level.state?'Edits apply to this state. Other properties follow the base map.':'Edit the base map to update the features shared by its encounter states.';
        $('#atlasLinks').replaceChildren(...landings.map(v=>{
          const b=document.createElement('button');b.textContent='Reposition landing · stairs to '+levels(p).find(l=>l.id===v.to.level)?.name;
          b.onclick=()=>{mode='relocate';start={id:v.id,k:p.atlas.stairs.find(s=>s.id===v.id).a.level===level.id?'a':'b'};
            help('Click a new location for the landing on this floor plan.');};return b;
        }));
      }
      sectionDraw(p);ctx.save();ctx.strokeStyle='#83d8c8';ctx.lineWidth=1/z;ctx.setLineDash([8/z,5/z]);ctx.beginPath();ctx.moveTo(0,cut(p));ctx.lineTo(p.width,cut(p));ctx.stroke();ctx.restore();
    }
    ctx.save();ctx.font=(13/z)+'px sans-serif';
    for(const v of landings) {
      const {x,y}=v.from;ctx.fillStyle='#223332';ctx.strokeStyle='#e6ba75';ctx.lineWidth=2/z;
      ctx.beginPath();ctx.arc(x,y,10/z,0,2*Math.PI);ctx.fill();ctx.stroke();ctx.fillStyle='white';
      ctx.fillText(levels(p).find(l=>l.id===v.to.level)?.elevation>level.elevation?'↑':'↓',x-4/z,y+5/z);
    }
    ctx.restore();
  }
  cancel();
  return {draw,pointer,cancel};
})();
