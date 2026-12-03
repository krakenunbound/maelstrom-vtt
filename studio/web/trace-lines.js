/* Trace the two architectural axes of a sampled wall. The image is already
 * downscaled by the client and every candidate requires the creator's review. */
((root, factory) => {
  const detect = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = detect;
  else root.onmessage = event => {
    try { root.postMessage({lines: detect(event.data)}); }
    catch (error) { root.postMessage({error: error.message}); }
  };
})(globalThis, () => {
  'use strict';
  const median = values => values.sort((a, b) => a - b)[values.length >> 1];
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

  // Correct a slightly crooked mouse sample by fitting the midpoints of wall
  // cross-sections. Ignore sections running into another wall at a junction.
  function direction(matches, width, height, a, b, length, thickness) {
    const dx = (b.x-a.x)/length, dy = (b.y-a.y)/length, centres = [];
    const hit = (x,y) => {
      x = Math.round(x); y = Math.round(y);
      return x>=0 && y>=0 && x<width && y<height && matches[y*width+x];
    };
    for (let i = 2; i <= 18; i++) {
      const t = length*i/20, x = a.x+t*dx, y = a.y+t*dy;
      if (!hit(x,y)) continue;
      let left = 1, right = 1;
      while (left<=thickness && hit(x-left*dy,y+left*dx)) left++;
      while (right<=thickness && hit(x+right*dy,y-right*dx)) right++;
      if (left+right <= thickness+3) centres.push([t, (left-right)/2]);
    }
    const slopes = [];
    for (const [t, y] of centres) for (const [u, z] of centres) {
      if (u-t > length*.35) slopes.push((z-y)/(u-t));
    }
    const slope = slopes.length ? clamp(median(slopes), -.2, .2) : 0;
    const scale = Math.hypot(1, slope);
    return [(dx-dy*slope)/scale, (dy+dx*slope)/scale];
  }

  // Project nearby existing walls into the same coordinate system as the scan.
  // A wall split by junctions is still covered by the union of its subsegments.
  function coverage(existing, dx, dy, slop) {
    const buckets = new Map();
    for (let i = 0; i < existing.length; i += 4) {
      const [ax, ay, bx, by] = [existing[i],existing[i+1],existing[i+2],existing[i+3]];
      const u = ax*dx+ay*dy, v = ay*dx-ax*dy;
      const end = bx*dx+by*dy, w = by*dx-bx*dy, du = end-u;
      if (Math.abs(du)<.5 || Math.abs(w-v)>Math.max(slop, Math.abs(du)*.08)) continue;
      const row = {u, v, lo:Math.min(u,end), hi:Math.max(u,end), slope:(w-v)/du};
      const low = Math.floor((Math.min(v,w)-slop)/4), high = Math.floor((Math.max(v,w)+slop)/4);
      for (let k=low; k<=high; k++) {
        if (!buckets.has(k)) buckets.set(k,[]);
        buckets.get(k).push(row);
      }
    }
    return function uncovered(start,end,v) {
      const occupied = [];
      for (const row of buckets.get(Math.floor(v/4)) || []) {
        const lo = Math.max(start,row.lo), hi = Math.min(end,row.hi);
        if (hi<=lo || Math.abs(row.v+(lo-row.u)*row.slope-v)>slop || Math.abs(row.v+(hi-row.u)*row.slope-v)>slop) continue;
        occupied.push([lo,hi]);
      }
      if (!occupied.length) return [[start,end]];
      const free = [];
      let at = start;
      for (const [lo,hi] of occupied.sort((a,b)=>a[0]-b[0])) {
        if (lo-at>slop*2) free.push([at,lo]);
        at = Math.max(at,hi);
      }
      if (end-at>slop*2) free.push([at,end]);
      return free;
    };
  }

  return function detect({pixels,width,height,a,b,grid,tolerance=45,existing=[]}) {
    const len=Math.hypot(b.x-a.x,b.y-a.y);
    if (len<3) throw Error('Trace a longer example wall.');
    const colours=[[],[],[]];
    for(let i=3;i<=29;i++){
      const t=i/32, x=clamp(Math.round(a.x+(b.x-a.x)*t),0,width-1), y=clamp(Math.round(a.y+(b.y-a.y)*t),0,height-1);
      const k=4*(y*width+x);
      if (pixels[k+3]<128) continue;
      for(let c=0;c<3;c++)colours[c].push(pixels[k+c]);
    }
    if (colours[0].length<5) throw Error('Sample the visible wall artwork inside the picture.');
    const [red,green,blue]=colours.map(median), matches=new Uint8Array(width*height);
    for(let i=0;i<matches.length;i++){
      const k=4*i;
      if(pixels[k+3]>=128 && Math.abs(pixels[k]-red)<=tolerance &&
         Math.abs(pixels[k+1]-green)<=tolerance && Math.abs(pixels[k+2]-blue)<=tolerance) matches[i]=1;
    }
    const minLen=Math.max(7,Math.min(len*.55,grid*.85)),thick=Math.max(3,Math.min(40,grid*.55)),found=[],axes=[];
    const [ux,uy]=direction(matches,width,height,a,b,len,thick);
    const clampPoint=(x,y)=>({x:clamp(x,0,width-1),y:clamp(y,0,height-1)});
    for(const [dx,dy] of [[ux,uy],[-uy,ux]]){
      const corners=[[0,0],[width-1,0],[0,height-1],[width-1,height-1]];
      const extent=fn=>{const v=corners.map(([x,y])=>fn(x,y));return [Math.floor(Math.min(...v)),Math.ceil(Math.max(...v))];};
      const [u0,u1]=extent((x,y)=>x*dx+y*dy),[v0,v1]=extent((x,y)=>-x*dy+y*dx);
      let bands=[];
      const lines=[];
      function finish(band){
        if(band.end-band.start+1>thick)return;
        lines.push({u:median(band.us),v:(band.start+band.end)/2,end:median(band.ends), width:band.end-band.start+1});
      }
      for(let v=v0;v<=v1;v++){
        let run=null, last=null; const next=[];
        for(let u=u0;u<=u1+2;u++){
          const x=Math.round(u*dx-v*dy),y=Math.round(u*dy+v*dx);
          const match=u<=u1 && x>=0 && y>=0 && x<width && y<height && matches[y*width+x];
          if(match){if(run===null)run=u;last=u;continue;}
          if(run===null || u-last<2)continue; // one anti-aliased pinhole within a solid wall
          if(last-run+1>=minLen){
            const end=last,slop=Math.max(3,Math.min((end-run)*.22,thick*1.5));
            const band=bands.find(o=>!o.used && Math.abs(o.us.at(-1)-run)<=slop && Math.abs(o.ends.at(-1)-end)<=slop);
            if(band){band.used=true;band.end=v;band.us.push(run);band.ends.push(end);next.push(band);}
            else next.push({start:v,end:v,us:[run],ends:[end]});
          }
          run=null;
        }
        bands.filter(o=>!o.used).forEach(finish);
        next.forEach(o=>o.used=false);bands=next;
      }
      bands.forEach(finish);
      lines.sort((a,b)=>b.end-b.u-(a.end-a.u));
      const kept=[], byRow=new Map();
      for(const l of lines){
        // A row skimming an antialiased edge often produces shorter fragments.
        // Compare against the wider retained centreline, even for a 1px fragment.
        const near=Math.max(2,thick*.55+1);
        let similar=false;
        for(let k=Math.floor(l.v-near); k<=Math.ceil(l.v+near) && !similar; k++) {
          similar=(byRow.get(k)||[]).some(other=>Math.abs(other.v-l.v)<=Math.max(2,(other.width+l.width)/2+1) &&
            Math.min(other.end,l.end)-Math.max(other.u,l.u)>(l.end-l.u)*.8);
        }
        if(similar)continue;
        kept.push(l);
        const key=Math.round(l.v);
        if(!byRow.has(key))byRow.set(key,[]);
        byRow.get(key).push(l);
        if(kept.length>=1000)break;
      }
      axes.push({dx,dy,kept,byRow});
    }
    // Each stroke ends at the outside of the perpendicular stroke. Bring the
    // endpoints to the two centrelines' intersection so a room seals exactly.
    for (let axis=0;axis<2;axis++) {
      const sign=axis===0?-1:1, cross=axes[1-axis].byRow;
      for (const line of axes[axis].kept) for (const key of ['u','end']) {
        const u=line[key], offset=sign*u, across=-sign*line.v;
        const range=Math.min(12,thick*.6)+1;
        let best=Infinity,joined=u;
        for(let row=Math.floor(offset-range);row<=Math.ceil(offset+range);row++) for(const other of cross.get(row)||[]) {
          const gap=Math.max(0,other.u-across,across-other.end),along=Math.abs(other.v-offset);
          if(gap>line.width*.55+1 || along>other.width*.55+1)continue;
          if(gap+along<best){best=gap+along;joined=sign*other.v;}
        }
        line[key]=joined;
      }
    }
    for (const {dx,dy,kept,byRow} of axes) {
      const pt=(u,v)=>clampPoint(u*dx-v*dy,u*dy+v*dx);
      const uncovered=coverage(existing,dx,dy,clamp(grid*.035,1.5,3));
      for(const l of kept){
        for(const [start,end] of uncovered(l.u,l.end,l.v)) {
          if (end-start>=Math.min(4,minLen)) found.push({type:'wall',a:pt(start,l.v),b:pt(end,l.v)});
        }
        let next=null;
        for(let k=Math.round(l.v)-2;k<=Math.round(l.v)+2;k++) for(const other of byRow.get(k)||[]) {
          if(other.u>l.end && Math.abs(other.v-l.v)<=2 && (!next||other.u<next.u))next=other;
        }
        if(next && next.u-l.end>=Math.max(4,grid*.45) && next.u-l.end<=grid*1.8){
          const gap=uncovered(l.end,next.u,(l.v+next.v)/2);
          if (gap.length===1 && gap[0][0]===l.end && gap[0][1]===next.u) found.push({type:'door',a:pt(l.end,l.v),b:pt(next.u,next.v)});
        }
      }
    }
    return found;
  };
});
