window.KrakenTrace = (() => {
  'use strict';
  const S=window.KrakenStudio,$=s=>document.querySelector(s), panel=$('#tracePanel');
  panel.innerHTML=`<details><summary>Trace walls from a picture</summary>
    <p class="los-help">Drag along the centre of one straight wall. Review matching runs in that direction and at right angles. Amber gaps are possible doors.</p>
    <label>Colour tolerance <input id="traceTolerance" type="range" min="5" max="100" value="38"></label>
    <div class="atlas-buttons"><button id="traceSample">Sample a wall</button><button id="traceAccept" disabled>Add selected</button><button id="traceCancel" disabled>Cancel</button></div>
    <p id="traceStatus" role="status" class="los-help"></p></details>`;
  let phase='',doc=null,drag=null,lines=[],worker=null,ref=null;
  function status(text){$('#traceStatus').textContent=text;}
  function update(){
    const n=lines.filter(s=>s.selected).length;
    $('#traceAccept').disabled=!n;$('#traceAccept').textContent=n?'Add selected ('+n+')':'Add selected';
    $('#traceCancel').disabled=!phase;
  }
  function stop(){worker?.terminate();worker=null;phase='';doc=null;ref=null;drag=null;lines=[];update();status('');}
  function cancel(){stop();S.draw();}
  function picture(p){
    const visible = o => o.visible !== false && !window.KrakenLayers?.hidden(o);
    return p.objects.find(o=>o.id==='map-picture' && visible(o)) || p.objects.find(o=>o.layer==='map' && visible(o));
  }
  function wallSegments(walls, scale){
    const out=[];
    for(const wall of walls){
      const points=wall.points || [wall.x1,wall.y1,wall.x2,wall.y2];
      for(let i=2;i<points.length;i+=2)out.push(points[i-2]*scale,points[i-1]*scale,points[i]*scale,points[i+1]*scale);
      if(points.length>=6 && wall.flags?.includes('closed'))out.push(points.at(-2)*scale,points.at(-1)*scale,points[0]*scale,points[1]*scale);
    }
    return new Float32Array(out);
  }
  function startSample(){
    stop();
    if(!picture(S.project)){status('Open a map picture first, or place it on the Map picture layer.');return false;}
    window.KrakenOpenings.cancel();window.KrakenLOS.modeChanged('los');
    phase='sample';doc=S.project;update();status('Drag from one end of a straight wall to the other.');S.draw();
    return true;
  }
  $('#traceSample').onclick=startSample;
  $('#traceCancel').onclick=cancel;
  panel.querySelector('details').ontoggle=e=>{if(!e.target.open && phase)cancel();};
  document.addEventListener('click',e=>{
    if(phase && e.target.closest('#losPanel button, #wallOpeningsPanel button'))cancel();
  },true);
  document.addEventListener('change',e=>{
    if(phase && e.target.closest('#wallOpeningsPanel'))cancel();
  },true);
  async function scan(sample) {
    const p=doc,o=picture(p);
    sample.id=crypto.randomUUID();
    worker?.terminate();worker=null;phase='scan';lines=[];update();status('Finding wall runs…');
    try{
      const img=S.image(o.assetId);await img.decode();
      if(doc!==p||S.project!==p||ref!==sample||phase!=='scan')return;
      const scale=Math.min(1,1500/Math.max(p.width,p.height)), c=document.createElement('canvas');
      c.width=Math.max(1,Math.ceil(p.width*scale));c.height=Math.max(1,Math.ceil(p.height*scale));
      const ctx=c.getContext('2d',{willReadFrequently:true});ctx.scale(scale,scale);
      ctx.translate(o.x+o.width/2,o.y+o.height/2);ctx.rotate((o.rotation||0)*Math.PI/180);
      ctx.drawImage(img,-o.width/2,-o.height/2,o.width,o.height);
      const pixels=ctx.getImageData(0,0,c.width,c.height).data;
      const point=q=>({x:Math.max(0,Math.min(c.width-1,q.x*scale)),y:Math.max(0,Math.min(c.height-1,q.y*scale))});
      const w=worker=new Worker('trace-lines.js');
      w.onmessage=e=>{
        if(w!==worker)return;
        w.terminate();worker=null;
        if(doc!==S.project){stop();return;}
        if(e.data.error){stop();status(e.data.error);S.draw();return;}
        lines=e.data.lines.map((s,index)=>({id:index+1,type:s.type,selected:false,a:{x:s.a.x/scale,y:s.a.y/scale},b:{x:s.b.x/scale,y:s.b.y/scale}}));
        phase='review';update();status(lines.length?lines.length+' suggestions. Click a line or drag a box around a room to select. Click a selected line to remove it.':'No new matching runs. Resample or adjust colour tolerance.');S.draw();
      };
      w.onerror=()=>{if(w===worker){stop();status('Could not analyse the picture. Try another wall sample.');S.draw();}};
      const existing=wallSegments(p.walls,scale);
      w.postMessage({pixels,existing,width:c.width,height:c.height,a:point(sample.a),b:point(sample.b),grid:p.grid*scale,tolerance:Number($('#traceTolerance').value)},[pixels.buffer,existing.buffer]);
    }catch(e){if(doc===p && ref===sample){stop();status(e.message);S.draw();}}
  }
  $('#traceTolerance').onchange=()=>{if(ref){ref={...ref};scan(ref);}};
  function addLines(chosen){
    if(doc!==S.project)return cancel();
    if(!chosen.length)return;
    if(doc.walls.length+chosen.length>50000)throw Error('The selection exceeds the project wall limit.');
    S.snapshot();
    const walls=chosen.map(s=>({id:'trace-'+crypto.randomUUID(),type:s.type,flags:s.type==='door'?['toggleable']:[],points:[s.a.x,s.a.y,s.b.x,s.b.y]}));
    window.KrakenLOS.appendWalls(walls);
    const accepted=new Set(chosen);
    lines=lines.filter(s=>!accepted.has(s));
    if(lines.length)update();else stop();
    S.save();S.draw();status('Added '+chosen.length+(lines.length?'. Select another room or cancel to finish.':'.'));
    return walls.map(w=>w.id);
  }
  $('#traceAccept').onclick=()=>{
    try{addLines(lines.filter(s=>s.selected));}catch(e){status(e.message);}
  };
  function review(offset=0,limit=100){
    if(doc && doc!==S.project)stop();
    const square=q=>[q.x/S.project.grid,q.y/S.project.grid];
    return {phase:phase||'idle',trace:ref?.id||null,message:$('#traceStatus').textContent,total:lines.length,
      suggestions:lines.slice(offset,offset+limit).map(s=>({id:s.id,type:s.type,from:square(s.a),to:square(s.b),selected:s.selected}))};
  }
  function sampleWall(a,b,tolerance){
    if(Math.hypot(a.x-b.x,a.y-b.y)<=4)throw Error('Trace a longer example wall.');
    if(!picture(S.project))throw Error('Open a visible map picture first.');
    if(S.mode!=='los')S.switchMode('los');
    panel.querySelector('details').open=true;
    if(!startSample())throw Error($('#traceStatus').textContent);
    if(tolerance!==undefined)$('#traceTolerance').value=String(tolerance);
    ref={a,b}; scan(ref);
    return review();
  }
  function acceptTrace(trace,ids){
    if(doc!==S.project || phase!=='review' || ref?.id!==trace)throw Error('This trace is no longer under review.');
    if(!Array.isArray(ids) || !ids.length)throw Error('Choose one or more suggestion IDs.');
    const wanted=new Set(ids), chosen=lines.filter(s=>wanted.has(s.id));
    if(chosen.length!==wanted.size)throw Error('One or more suggestions are no longer available.');
    const walls=addLines(chosen);
    return {walls,remaining:lines.length};
  }
  function pointerDown(e){
    if(S.mode!=='los'||!phase||e.button!==0||S.tool==='pan')return false;
    if(doc!==S.project){stop();return false;}
    if(phase==='scan')return true;
    drag={a:S.point(e),b:S.point(e)};$('#mapCanvas').setPointerCapture(e.pointerId);return true;
  }
  function pointerMove(e){if(!drag)return false;drag.b=S.point(e);S.draw();return true;}
  function pointerUp(e){
    if(!drag)return false;
    const d=drag;drag=null;d.b=S.point(e);
    if(phase==='sample'){
      if(Math.hypot(d.a.x-d.b.x,d.a.y-d.b.y)>4){ref=d;scan(ref);}
    }else if(phase==='review'){
      const box=Math.hypot(d.a.x-d.b.x,d.a.y-d.b.y)>7/S.zoom;
      if(box){
        for(const s of lines){
          const x=(s.a.x+s.b.x)/2,y=(s.a.y+s.b.y)/2;
          if(x>=Math.min(d.a.x,d.b.x)&&x<=Math.max(d.a.x,d.b.x)&&y>=Math.min(d.a.y,d.b.y)&&y<=Math.max(d.a.y,d.b.y))s.selected=!e.altKey;
        }
      }else{
        let best,near=8/S.zoom;
        for(const s of lines){const dx=s.b.x-s.a.x,dy=s.b.y-s.a.y,t=Math.max(0,Math.min(1,((d.b.x-s.a.x)*dx+(d.b.y-s.a.y)*dy)/(dx*dx+dy*dy||1)));
          const n=Math.hypot(d.b.x-s.a.x-t*dx,d.b.y-s.a.y-t*dy);if(n<near){near=n;best=s;}}
        if(best)best.selected=!best.selected;
      }
      update();
    }
    S.draw();return true;
  }
  function draw(ctx,z){
    if(!phase)return;
    if(S.mode!=='los'||doc!==S.project){stop();return;}
    ctx.save();
    for(const s of lines){
      ctx.strokeStyle=s.selected?'#7eff9b':s.type==='door'?'#ffb758':'#6ccde7';ctx.lineWidth=(s.selected?4:2)/z;
      ctx.setLineDash(s.type==='door'?[5/z,3/z]:[]);ctx.beginPath();ctx.moveTo(s.a.x,s.a.y);ctx.lineTo(s.b.x,s.b.y);ctx.stroke();
    }
    if(drag){const {a,b}=drag;ctx.strokeStyle='white';ctx.setLineDash([5/z,3/z]);ctx.lineWidth=2/z;
      if(phase==='sample'){ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}
      else ctx.strokeRect(a.x,a.y,b.x-a.x,b.y-a.y);
    }
    ctx.restore();
  }
  $('#mapCanvas').addEventListener('pointercancel',()=>{drag=null;});
  return {draw,pointerDown,pointerMove,pointerUp,stop,cancel,review,sampleWall,acceptTrace,keyDown(e){if(phase&&e.key==='Escape'){cancel();return true;}return false;}};
})();
