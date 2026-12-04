// Live agent actions use the same play session, trace worker, undo stack, and draw path as the panels.
window.MaelstromPlayActions = (() => {
  'use strict';
  const studio = () => window.KrakenStudio, player = () => window.KrakenPlay;
  const project = () => studio().project, trace = () => window.KrakenTrace;
  function point(pair, label) {
    if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(Number.isFinite)) {
      throw Error(label + ' must be [x, y] in grid squares.');
    }
    // Squares along the map's grid, its offset and cell height too (agent-grid.js).
    const p = project(), {x, y} = window.KrakenAgentGrid.toPx(p, pair[0], pair[1]);
    if (x < 0 || x > p.width || y < 0 || y > p.height) throw Error(label + ' is outside the map.');
    return {x,y};
  }
  const square = pt => window.KrakenAgentGrid.toSquares(project(), pt.x, pt.y);
  function session() {
    if (studio().mode !== 'play') studio().switchMode('play');
    player().syncSession();
    return player()._state;
  }
  function view(s) {
    return {at:square(s.token), token:s.who?.id||null, light:s.light, vision:s.vision, darkness:s.darkness,
      sky:s.sky, facing:s.facing*180/Math.PI, snap:s.snap, collide:s.collide, showWalls:s.showWalls,
      secretsFound:s.secretsFound, party:s.party.map(c=>({id:c.id,name:c.name,at:square(c),light:c===s.who?s.light:c.light||'none'}))};
  }
  function choice(value, allowed, label) {
    if (!allowed.includes(value)) throw Error(label + ' must be one of ' + allowed.join(', ') + '.');
  }
  return {
    trace_sample({from,to,tolerance}) {
      if (tolerance!==undefined && (!Number.isFinite(tolerance) || tolerance<5 || tolerance>100)) throw Error('Tolerance must be 5 to 100.');
      return trace().sampleWall(point(from,'from'),point(to,'to'),tolerance);
    },
    trace_review({offset=0,limit=100}) {
      if (!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>500) throw Error('Use a nonnegative offset and a limit from 1 to 500.');
      return trace().review(offset,limit);
    },
    trace_accept({trace:batch,ids}) { return trace().acceptTrace(batch,ids); },
    trace_cancel() { trace().cancel(); return trace().review(); },
    play_status() {
      const s=session(), P=player();
      return {...view(s), doors:P.doors(project()).map(w=>({id:w.id,type:w.type,at:square(P.doorPoint(w)),open:P.isOpen(w),locked:P.isLocked(w)}))};
    },
    play_move({to}) {
      const target=point(to,'to'), s=session();
      player().moveTo(target); studio().draw();
      return {requested:to,...view(s)};
    },
    play_door({id,action}) {
      choice(action,['open','close','lock','unlock','reset'],'action');
      session();
      const P=player();
      if (action==='reset') {P.resetDoors(); return {reset:true};}
      const w=P.doors(project()).find(w=>w.id===id);
      if (!w) throw Error('Unknown or undiscovered test door. Use play_status to list its doors.');
      return {id,...P.setDoor(w,action)};
    },
    play_token({action='add',id,at,name,picture}) {
      choice(action,['add','select','remove'],'action');
      const target=at===undefined?null:point(at,'at'), s=session(), P=player();
      if (action==='add') {
        if (picture!==undefined && (typeof picture!=='string' || !/^data:image\/(?:png|jpeg|webp);base64,/i.test(picture))) throw Error('Provide a PNG, JPEG or WebP image data URL.');
        const p=project(), next=target||{x:Math.min(p.width-1,s.token.x+p.grid), y:s.token.y};
        P.addCharacter(p,{name:name||'Token '+(s.party.length+1),picture},next);
      } else {
        const i=s.party.findIndex(c=>c.id===id);
        if (i<0) throw Error('Unknown temporary token. Use play_status to list tokens.');
        const token=s.party[i];
        if (action==='select') P.lookWith(token);
        else {
          s.party.splice(i,1);
          if (s.who===token) {
            if (s.party.length) P.lookWith(s.party[0]);
            else {s.who=null; s.light=s.ownLight||'none'; window.KrakenRehearsal?.changeWalker(s.token); P.renderPanel();}
          }
        }
      }
      studio().draw();
      return view(s);
    },
    play_observe({to,from}) {
      const target=point(to,'to'), origin=from===undefined?null:point(from,'from'), s=session();
      const start=origin||s.token;
      const preset={vision:s.vision,light:s.light,facing:s.facing,darkness:s.darkness,carried:(s.who||s).carried,
        party:s.party.filter(c=>c!==s.who).map(({x,y,light,carried,facing})=>({x,y,light,carried,facing}))};
      const [ray]=window.KrakenRehearsal.replay(project(),{start,doors:s.doors,steps:[{kind:'check',test:'vision',expected:true,at:target,preset}]});
      return {visible:ray.pass,from:square(start),to:square(target),at:square(ray.at),wall:ray.at?.wallId||null,explanation:ray.text};
    },
    play_settings(args) {
      const s=session(), P=player();
      if (args.light!==undefined) choice(args.light,Object.keys(P.LIGHTS).concat((s.who||s).carried?['carried']:[]),'light');
      if (args.vision!==undefined) choice(args.vision,Object.keys(P.VISION),'vision');
      if (args.sky!==undefined) choice(args.sky,['','night','dawn','sunlight','dusk','moonlight'],'sky');
      if (args.darkness!==undefined && (!Number.isFinite(args.darkness)||args.darkness<0||args.darkness>1)) throw Error('Darkness must be 0 to 1.');
      if (args.facing!==undefined && !Number.isFinite(args.facing)) throw Error('Facing must be degrees.');
      for (const key of ['snap','collide','showWalls','secretsFound']) if (args[key]!==undefined && typeof args[key]!=='boolean') throw Error(key+' must be boolean.');
      for (const key of ['snap','collide','showWalls','secretsFound','light','vision']) if (args[key]!==undefined) s[key]=args[key];
      if (args.sky!==undefined) {s.sky=args.sky; P.sky(project());}
      if (args.facing!==undefined) s.facing=args.facing*Math.PI/180;
      if (args.darkness!==undefined) {s.darkness=args.darkness; s.manualDarkness=true;}
      P.renderPanel(); studio().draw();
      return view(s);
    },
  };
})();
