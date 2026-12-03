/* A diagnostic ray and replayable encounter checks share the Play test's wall rules. */
(function (root, factory) {
  const api = factory(root.KrakenPlay);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.KrakenRehearsal = api.install();
})(typeof window !== 'undefined' ? window : globalThis, function (play) {
  'use strict';
  const copy = p => ({x: p.x, y: p.y});
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const validPoint = p => Number.isFinite(p?.x) && Number.isFinite(p?.y);
  function crossing(a, b, w) {
    const rx = b.x-a.x, ry = b.y-a.y, sx = w.x2-w.x1, sy = w.y2-w.y1;
    const den = rx*sy-ry*sx;
    if (Math.abs(den) < 1e-9) return null;
    const dx = w.x1-a.x, dy = w.y1-a.y, t = (dx*sy-dy*sx)/den, u = (dx*ry-dy*rx)/den;
    if (t <= 1e-7 || t >= 1-1e-7 || u < -1e-7 || u > 1+1e-7) return null;
    return {x:a.x+t*rx, y:a.y+t*ry, t, wallId:w.wallId};
  }
  function firstBlock(a, b, walls) {
    let nearest = null;
    const limited = [];
    for (const w of walls) {
      const hit = crossing(a,b,w);
      if (!hit) continue;
      if (w.limited) limited.push(hit);
      else if (!nearest || hit.t < nearest.t) nearest = hit;
    }
    if (limited.length > 1) {
      limited.sort((a,b)=>a.t-b.t);
      const second = limited.find(h => dist(h, limited[0]) > 1e-6);
      if (second && (!nearest || second.t < nearest.t)) nearest = second;
    }
    return nearest;
  }
  // A gap candidate is the short missing part of a straight wall that the ray crosses.
  // Find unjoined ends, limit the search to ends near the ray, and group them spatially.
  function gapOnRay(a,b,walls,grid) {
    const dx=b.x-a.x, dy=b.y-a.y, length=dist(a,b);
    if (!length) return null;
    const radius=grid*1.5, ends=new Map();
    for (const w of walls) for (const [x,y,ox,oy] of [[w.x1,w.y1,w.x2,w.y2],[w.x2,w.y2,w.x1,w.y1]]) {
      if (Math.abs((x-a.x)*dy-(y-a.y)*dx)>radius*length) continue;
      const key=Math.round(x*1e5)+','+Math.round(y*1e5);
      if (ends.has(key)) ends.set(key,null);
      else ends.set(key,{x,y,vx:x-ox,vy:y-oy});
    }
    const bins=new Map(); let best=null, width=radius;
    for (const p of ends.values()) {
      if (!p) continue;
      const gx=Math.floor(p.x/radius), gy=Math.floor(p.y/radius);
      for (let x=gx-1;x<=gx+1;x++) for (let y=gy-1;y<=gy+1;y++) for (const q of bins.get(x+','+y)||[]) {
        const ex=q.x-p.x, ey=q.y-p.y, d=dist(p,q);
        if (d<1e-4 || d>width || (p.vx*ex+p.vy*ey)<.98*Math.hypot(p.vx,p.vy)*d ||
            -(q.vx*ex+q.vy*ey)<.98*Math.hypot(q.vx,q.vy)*d) continue;
        const hit=crossing(a,b,{x1:p.x,y1:p.y,x2:q.x,y2:q.y});
        if (hit) { width=d; best={at:hit, ends:[copy(p),copy(q)]}; }
      }
      const bin=gx+','+gy;
      if (!bins.has(bin)) bins.set(bin,[]);
      bins.get(bin).push(p);
    }
    return best;
  }
  function sightline(p, a, b, doors={}, explain=false) {
    const walls=play.wallsFor(p,a,'sight',doors), hit=firstBlock(a,b,walls);
    if (hit) {
      const wall=p.walls.find(w=>w.id===hit.wallId);
      return {pass:false, at:hit, text:'Sight stops at '+(wall?.name || wall?.type || 'a wall')+'.'};
    }
    if (explain) {
      let through=null, nearest=null;
      for (const w of p.walls) {
        if (!play.isOpen(w,doors) && !w.flags?.includes('allow_vision')) continue;
        for (const s of play.segs(w)) {
          const h=crossing(a,b,s);
          if (h && (!nearest || h.t<nearest.t)) { nearest=h; through=w; }
        }
      }
      if (through) return {pass:true, at:nearest, text:'Clear sightline through '+(play.isOpen(through,doors)?'the open ':'the ')+(through.name || through.type)+'.'};
      const gap=gapOnRay(a,b,walls,p.grid);
      if (gap) return {pass:true,...gap,text:'The sightline passes between these wall ends.'};
    }
    return {pass:true,at:b,text:'Clear sightline. No blocking wall crosses this ray.'};
  }
  function intensityAt(p, at, light, doors) {
    const d=dist(at,light);
    if (d>=light.dim || !light.strength) return 0;
    if (light.cone<360 && d>0) {
      const angle=Math.atan2(at.y-light.y,at.x-light.x)-(light.facing||0);
      if (Math.abs(Math.atan2(Math.sin(angle),Math.cos(angle)))>light.cone*Math.PI/360) return 0;
    }
    if (firstBlock(light,at,play.wallsFor(p,light,'light',doors))) return 0;
    const stops=window.KrakenLighting.profile(light,light.bright,light.dim), t=d/light.dim;
    const next=stops.findIndex(stop=>stop[0]>t);
    if (next<1) return 0;
    const [left,low]=stops[next-1], [right,high]=stops[next];
    return Math.min(1,light.strength*(low+(high-low)*(t-left)/(right-left)));
  }
  function litAt(p, from, target, preset, doors) {
    const viewer={...preset, vision:play.VISION[preset?.vision] ? preset.vision : 'normal', token:from, party:preset?.party || [], doors};
    const lights=play.lightsFor(p,viewer,0);
    const darkVision=play.VISION[viewer.vision]||play.VISION.normal;
    const special=dist(from,target)<=darkVision[1]*p.grid/(p.gridDistance||5) && darkVision[1]>0;
    const ambient=Number.isFinite(preset?.darkness)?preset.darkness:window.KrakenLighting.darkness(p);
    // The same compositing order as renderView, sampled at one point and a fixed animation time.
    let opacity=.94*ambient;
    for (const light of lights) if (!light.inverse) opacity*=1-intensityAt(p,target,light,doors);
    for (const light of lights) if (light.inverse) opacity+=.97*(1-opacity)*intensityAt(p,target,light,doors);
    if (special && ambient>0) opacity*=darkVision[2]==='devil'?0:.4;
    return (1-opacity)>=.25;
  }
  function replay(p, route) {
    const results=[];
    let from=route.start, doors=structuredClone(route.doors||{});
    if (!validPoint(from) || !Array.isArray(route.steps)) return [];
    for (const [i,step] of route.steps.entries()) {
      if (!step || !validPoint(step.at)) continue;
      const to=step.at;
      let detail, start=from;
      if (step.kind==='move') {
        const hit=firstBlock(from,to,play.wallsFor(p,from,'move',doors));
        const trap=play.trapOnTheWay(p,from,to);
        detail=hit?{pass:false,at:hit,text:'Movement blocked.'}
          :trap && dist(trap.at,to)>2?{pass:false,at:trap.at,text:'Movement stops at '+trap.region.name+'.'}
          :{pass:true,at:to,text:'Path clear.'};
        from=to;
      } else if (step.kind==='door') {
        const wall=p.walls.find(w=>w.id===step.wallId && w.flags?.includes('toggleable'));
        const locked=wall && (doors[wall.id]?.locked ?? wall.flags.includes('locked'));
        const pass=!!wall && (step.changeLock || !locked);
        if (pass) doors[wall.id]={open:!!step.open,locked:!!step.locked};
        detail={pass,at:to,text:pass?'Door action available.':wall?'Door is locked.':'Door is missing.'};
      } else if (step.kind==='walker') {
        from=to;
        detail={pass:true,at:to,text:'Switched to another token.'};
      } else if (step.kind==='resetDoors') {
        doors={};
        detail={pass:true,at:to,text:'Restored map door states.'};
      } else if (step.kind==='check') {
        if (validPoint(step.from)) start=step.from;
        const sight=sightline(p,start,to,doors,true);
        let actual=sight.pass;
        if (actual && step.test==='vision') actual=litAt(p,start,to,step.preset,doors);
        const expected=step.expected;
        const why=sight.pass && !actual?'Target is in darkness outside the observer’s vision.':sight.text;
        detail={...sight,pass:actual===expected,text:(expected?'Expected visible. ':'Expected hidden. ')+why};
      } else continue;
      results.push({...detail,kind:step.kind,step:i+1,from:start,to});
    }
    return results;
  }

  function install() {
    const S=window.KrakenStudio, $=s=>document.querySelector(s), canvas=$('#mapCanvas');
    const toolbar=$('#undoBtn'), toggle=document.createElement('button');
    toggle.id='playerLens'; toggle.textContent='Player lens'; toggle.title='Hold V to look from the pointer. Click to pin the observer, then point at a target.';
    toolbar.before(toggle);
    const notice=document.createElement('div');
    notice.id='lensNotice'; notice.className='canvas-hint'; notice.hidden=true;
    notice.style.cssText='top:auto;bottom:12px;max-width:80%;pointer-events:none;z-index:6';
    $('#viewport').append(notice);
    const lensStyle=document.createElement('style');
    lensStyle.textContent='#viewport:has(#lensNotice:not([hidden])) :is(#weatherCanvas,#canvasHint){visibility:hidden}';
    document.head.append(lensStyle);
    let lens=null, cursor=null, frame=0, route=null, armed=null, lookout=null, selectedId='', results=[], focus=null, owner=null, selectedRehearsal=null;
    const routes=()=>Array.isArray(S.project.rehearsals)?S.project.rehearsals.filter(r=>r && typeof r.id==='string' && Array.isArray(r.steps) && validPoint(r.start)):[];
    const frozenView=()=>{const st=play._state;return {light:st.light,vision:st.vision,facing:st.facing,carried:(st.who||st).carried,
      party:st.project===S.project?st.party.filter(c=>c!==st.who).map(({x,y,facing,carried,light})=>({x,y,facing,carried,light})):[],
      darkness:st.sky || st.manualDarkness ? st.darkness : undefined};};
    function sync() {
      if (owner===S.project) return;
      owner=S.project; lens=null; route=null; armed=null; lookout=null; results=[]; focus=null; selectedRehearsal=null;
      selectedId=routes().some(r=>r.id===selectedId)?selectedId:routes()[0]?.id||'';
      notice.hidden=true; toggle.setAttribute('aria-pressed','false');
      refresh();
    }
    function refresh() {
      const box=$('#rehearsalPanel'); if (!box) return;
      const active=routes().find(r=>r.id===selectedId)||routes()[0];
      if (active && !selectedId) selectedId=active.id;
      const name=$('#rehearsalName'); if (name && name.dataset.bound!==selectedId && !route) {
        name.value=active?.name||''; name.dataset.bound=selectedId;
      }
      name.closest('label').hidden=!route;
      $('#routeRecord').hidden=!!route;
      $('#routeSave').hidden=$('#routeDiscard').hidden=!route;
      $('#routeCheckControls').hidden=!route;
      $('#routeSavedControls').hidden=!!route || !active;
      const list=$('#routeSaved'); list.replaceChildren(...routes().map(r=>new Option(r.name||'Route',r.id)));
      list.value=selectedId;
      const status=$('#routeStatus');
      if (route) status.textContent=armed==='lookout'?'Click the fixed observer’s position.':armed?'Click the target to check.':route.steps.length+' recorded steps. Walk the token or mark a sight check.';
      else if (results.length) {
        const fails=results.filter(r=>!r.pass), checks=results.filter(r=>r.kind==='check').length;
        status.textContent=fails.length ? fails.length+' failed. First failure at step '+fails[0].step+'.' : 'Passed all '+results.length+' steps, including '+checks+' sight checks.';
      } else status.textContent=active?'Run the saved walk against the current map.':'Position the token at the start and record a walk.';
      const issues=$('#routeIssues'); issues.replaceChildren();
      results.filter(r=>!r.pass || r.kind==='check').forEach(r=>{
        const b=document.createElement('button');b.type='button';b.className='los-action';
        b.textContent=(r.pass?'✓ ':'× ')+'Step '+r.step+' · '+r.text;
        b.onclick=()=>{focus=r; locate(r);};issues.append(b);
      });
    }
    function redraw(){refresh(); S.draw();}
    function locate(result){if (S.centerOn) S.centerOn(result.at);else S.fit();}
    function record(step) {
      if (!route || owner!==S.project) return;
      if (route.steps.length>=5000) {
        if (!route.full) {route.full=true; S.toast('The route has reached 5,000 steps. Save this walk to continue.',true);}
        return;
      }
      route.steps.push(step);
      const s=$('#routeStatus'); if (s && !armed) s.textContent=route.steps.length+' recorded steps.';
    }
    function recordMove(q) {
      const prev=route?.steps.findLast(v=>v.kind==='move' || v.kind==='walker')?.at||route?.start;
      if (prev && dist(prev,q)>.01) {
        // Extend a straight run, keeping turns and checks as distinct steps.
        const steps=route.steps, last=steps.at(-1);
        if (last?.kind==='move' && steps.length>=2 && steps.at(-2).kind==='move') {
          const a=steps.at(-2).at, dx=q.x-a.x, dy=q.y-a.y, len=dist(a,q);
          const forward=(q.x-prev.x)*(prev.x-a.x)+(q.y-prev.y)*(prev.y-a.y);
          if (forward>0 && Math.abs((prev.x-a.x)*dy-(prev.y-a.y)*dx)<1e-6*len) {last.at=copy(q);return;}
        }
        record({kind:'move',at:copy(q)});
      }
    }
    function recordDoor(w, state, changeLock) {
      if (route) record({kind:'door',at:play.doorPoint(w),wallId:w.id,open:state.open,locked:state.locked,changeLock:!!changeLock});
    }
    function pickCheck(point) {
      if (!armed || !route) return false;
      if (armed==='lookout') lookout=copy(point);
      else record({kind:'check',at:copy(point),...(lookout?{from:copy(lookout)}:{}),expected:armed==='visible',test:$('#routeSense').value,preset:frozenView()});
      armed=null; redraw(); return true;
    }
    function mount(playPanel) {
      let panel=$('#rehearsalPanel');
      if (!panel) {
        panel=document.createElement('section');panel.dataset.panel='play';panel.id='rehearsalPanel';panel.className='los-panel';playPanel.after(panel);
        panel.innerHTML='<details class="rehearsal-fold"><summary class="los-title">Encounter rehearsal</summary><label class="play-row">Route name <input id="rehearsalName" maxlength="80" placeholder="Approach to the gate"></label>'+
          '<div class="los-tools"><button id="routeRecord">Record walk</button><button id="routeSave">Save walk</button><button id="routeDiscard">Discard recording</button></div>'+
          '<div id="routeCheckControls"><label class="play-row">Observer <select id="routeObserver"><option value="token">Walking token</option><option value="fixed">Place a lookout…</option></select></label><label class="play-row" title="Sight and illumination requires clear sight and at least 25% light in the player preview.">Check <select id="routeSense"><option value="los">Line of sight</option><option value="vision">Sight and illumination</option></select></label>'+
          '<div class="los-tools"><button id="routeVisible">Expect visible</button><button id="routeHidden">Expect hidden</button></div></div>'+
          '<div id="routeSavedControls"><label class="play-row">Saved walk <select id="routeSaved"></select></label><div class="los-tools"><button id="routeRun">Run again</button><button id="routeDelete">Remove walk</button></div></div>'+
          '<p class="los-help" id="routeStatus" role="status"></p><div id="routeIssues"></div></details>';
        $('#routeRecord').onclick=()=>{
          sync(); selectedRehearsal=null; results=[];focus=null;armed=null;lookout=null;$('#routeObserver').value='token';
          route={id:crypto.randomUUID(),start:copy(play._state.token||{x:S.project.width/2,y:S.project.height/2}),doors:structuredClone(play._state.doors),steps:[]};
          $('#rehearsalName').value=''; redraw();
        };
        $('#routeDiscard').onclick=()=>{route=null;armed=null;$('#rehearsalName').dataset.bound=''; redraw();};
        $('#routeSave').onclick=()=>{
          if (!route?.steps.length) {S.toast('Walk the token or add a check first.');return;}
          const saved={id:route.id,start:route.start,doors:route.doors,steps:route.steps,name:$('#rehearsalName').value.trim()||'Walk '+(routes().length+1)};
          S.snapshot(); S.project.rehearsals=[...routes(),saved];selectedId=saved.id;route=null;armed=null;S.save();redraw();
        };
        for (const [id,expected] of [['#routeVisible','visible'],['#routeHidden','hidden']]) $(id).onclick=()=>{armed=expected;refresh();};
        $('#routeObserver').onchange=e=>{lookout=null;armed=e.target.value==='fixed'?'lookout':null;redraw();};
        $('#routeSaved').onchange=e=>{selectedId=e.target.value;results=[];focus=null;selectedRehearsal=null;redraw();};
        $('#routeRun').onclick=()=>{
          const saved=routes().find(r=>r.id===selectedId);if (!saved) return;
          results=replay(S.project,saved);selectedRehearsal=saved;focus=results.find(r=>!r.pass)||results.findLast(r=>r.kind==='check')||results.at(-1);
          refresh();if (focus && !focus.pass) locate(focus);else S.draw();
        };
        $('#routeDelete').onclick=()=>{
          S.snapshot();S.project.rehearsals=routes().filter(r=>r.id!==selectedId);selectedId=routes()[0]?.id||'';focus=null;results=[];selectedRehearsal=null;S.save();redraw();
        };
      }
      sync();refresh();
    }
    function origin(){return cursor||{x:S.project.width/2,y:S.project.height/2};}
    function stopLens() {if (!lens)return;lens=null;toggle.setAttribute('aria-pressed','false');notice.hidden=true;S.draw();}
    function startLens(held) {
      sync(); lens={held,eye:copy(origin()),target:null,pinned:false};
      toggle.setAttribute('aria-pressed','true');notice.hidden=false;S.draw();
    }
    toggle.onclick=()=>lens?stopLens():startLens(false);
    const down=new Set();
    canvas.addEventListener('pointerdown',e=>down.add(e.pointerId),true);
    for (const type of ['pointerup','pointercancel']) window.addEventListener(type,e=>down.delete(e.pointerId),true);
    window.addEventListener('keydown',e=>{
      const el = document.activeElement;
      const typing = el && (el.isContentEditable || el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['checkbox','radio','range','color','button','submit','reset'].includes((el.type || 'text').toLowerCase())));
      if (document.querySelector('dialog[open]') || typing) return;
      if (e.key==='Escape' && (lens||armed)) {e.preventDefault();e.stopImmediatePropagation();armed=null;stopLens();refresh();return;}
      if (e.code!=='KeyV'||e.altKey||e.ctrlKey||e.metaKey||e.repeat||down.size||document.body.classList.contains('no-map')||document.body.classList.contains('start-shown')) return;
      e.preventDefault();e.stopImmediatePropagation();if (!lens)startLens(true);
    },true);
    window.addEventListener('keyup',e=>{if (e.code==='KeyV' && lens?.held) stopLens();},true);
    window.addEventListener('blur',()=>{down.clear();stopLens();});
    canvas.addEventListener('pointermove',e=>{
      cursor=S.point(e);
      if (!lens) return;
      e.stopImmediatePropagation();
      if (lens.pinned) lens.target=copy(cursor);else lens.eye=copy(cursor);
      if (!frame) frame=requestAnimationFrame(()=>{frame=0;if(lens)S.draw();});
    },true);
    canvas.addEventListener('pointerdown',e=>{
      if (!lens)return;
      e.preventDefault();e.stopImmediatePropagation();cursor=S.point(e);
      if (!lens.pinned) {lens.eye=copy(cursor);lens.pinned=true;lens.target=null;}
      else if (e.shiftKey) {lens.eye=copy(cursor);lens.target=null;}
      else lens.target=copy(cursor);
      S.draw();
    },true);
    for (const event of ['pointerup','dblclick','click','contextmenu']) canvas.addEventListener(event,e=>{
      if (lens) {e.preventDefault();e.stopImmediatePropagation();}
    },true);
    function line(ctx,from,to,color,zoom) {
      ctx.strokeStyle=color;ctx.lineWidth=2.5/zoom;ctx.beginPath();ctx.moveTo(from.x,from.y);ctx.lineTo(to.x,to.y);ctx.stroke();
    }
    function marker(ctx,at,color,zoom,r=5) {
      ctx.beginPath();ctx.arc(at.x,at.y,r/zoom,0,2*Math.PI);ctx.fillStyle=color;ctx.fill();ctx.strokeStyle='#102225';ctx.lineWidth=1.5/zoom;ctx.stroke();
    }
    function drawLens(ctx,zoom) {
      if (!lens) return false;
      if (owner!==S.project) {sync();return false;}
      const p=S.project,st=play._state, onPlay=S.mode==='play' && st.project===p;
      const viewer={...frozenView(),token:lens.eye,doors:onPlay?st.doors:{},darkness:onPlay?st.darkness:window.KrakenLighting.darkness(p),tint:onPlay?st.tint:window.KrakenLighting.tint(p)};
      play.renderView(ctx,p,viewer);
      ctx.save();marker(ctx,lens.eye,'#8df2e2',zoom,7);
      let text='Move to look · Click to pin your eye and trace a sightline';
      if (lens.pinned) text='Point at a target to explain its sightline · Shift-click to move the eye';
      if (lens.target && dist(lens.eye,lens.target)>1) {
        const d=sightline(p,lens.eye,lens.target,viewer.doors,true),color=d.pass?'#82e8b2':'#ff9e88';
        line(ctx,lens.eye,lens.target,color,zoom);marker(ctx,d.at,color,zoom);
        if(d.ends) for(const q of d.ends)marker(ctx,q,'#ffdc86',zoom);
        text=d.text;
        if(d.pass && !litAt(p,lens.eye,lens.target,viewer,viewer.doors))text+=' The target is unlit.';
      }
      notice.textContent=text+' · '+(lens.held?'Release V to return':'Esc to return');
      ctx.restore();return true;
    }
    function drawRoute(ctx,zoom) {
      sync();
      const path=route||selectedRehearsal;
      if (!path) return;
      ctx.save(); let last=path.start;ctx.setLineDash([5/zoom,4/zoom]);
      for (const step of path.steps) {
        if (step.kind==='move') line(ctx,last,step.at,'#95d1ff',zoom);
        if (step.kind==='walker' || step.kind==='move') last=step.at;
      }
      ctx.setLineDash([]);marker(ctx,path.start,'#95d1ff',zoom);
      if (lookout && route) marker(ctx,lookout,'#ebca76',zoom,7);
      if (focus) {const color=focus.pass?'#8de2ae':'#ff947e';line(ctx,focus.from,focus.to,color,zoom);marker(ctx,focus.at,color,zoom,7);}
      ctx.restore();
    }
    return {get eye(){return lens?.eye;},drawLens,drawRoute,pickCheck,mount,recordMove,recordDoor,sync,
      changeWalker(at){if (route) record({kind:'walker',at:copy(at)});},
      resetDoors(at){if (route && at) record({kind:'resetDoors',at:copy(at)});},
      modeChanged(){stopLens();armed=null;},sightline,replay};
  }
  return {install,crossing,firstBlock,gapOnRay,sightline,litAt,replay};
});
