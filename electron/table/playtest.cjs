// A disposable copy of one scene. Deliberately no campaign save, chat,
// tracker, region, door, inventory or effect callbacks on this map.
const {createMapState}=require("../mapState.cjs");
const gm={role:"dm",name:"GM"};

function createPlaytest(source,options) {
  // The source is a fully initialized map. Load these after its shared
  // modules are ready, before initializing the isolated Effects API.
  const {LIGHTS,lightOf,burnRounds,burnMinutesFor,presetsFor}=require("../../shared/actions/effects.mjs");
  const {rulesetFor}=require("../../shared/rulesets/registry.mjs");
  const {createEffects}=require("../effects.cjs");
  const scene=source.scene();
  if(!scene) throw Error("Open a map before starting a play test.");
  const saved={};
  for(const [field,byScene] of Object.entries(source.rawState())) {
    if(byScene?.[scene.id]!==undefined)saved[field]={[scene.id]:structuredClone(byScene[scene.id])};
  }
  const original=saved.settings?.[scene.id]??{};
  const map=createMapState({...options,saved});
  map.setScene(structuredClone(scene));
  map.setSight(true);
  map.setLocked(false); // Testing should work even when the party is locked.
  const controls={placing:true,id:"",lamp:"none",vision:0,ambient:"map"};
  const seat={role:"player",name:"@test",looking:true};
  // The HUD and the play test bar both use actual token effects. No live
  // combat tracker, chat, inventory or torch clocks are attached to this copy.
  const ruleset=()=>options.ruleset??"";
  const declaration=rulesetFor(ruleset()).actions;
  const lightDecl=rulesetFor(ruleset()).bookkeeping?.light;
  const presets=presetsFor(declaration).filter(item=>item.kind==="light"&&lightOf(item.label));
  const sources=[...presets,...LIGHTS.filter(item=>lightOf(item.label))];
  const effects=createEffects({
    map, ruleset, records:{list:query=>options.records.list(query)},
    combat:{entries:()=>[],roundSeconds:()=>declaration?.roundSeconds??6}, say:()=>{}
  });
  const lampKey=id=>id==="light-spell"?"light":id;
  function syncLight(){
    if(!controls.id){controls.lamp="none";return;}
    const list=map.tokenEffects(controls.id);
    const lit=list.findLast(item=>!item.paused&&lightOf(item.label));
    const preset=lit&&sources.find(item=>item.label===lit.label);
    controls.lamp=lit ? lampKey(preset?.id??"custom") : "none";
  }
  function chooseLight(key){
    const lamp=sources.find(item=>lampKey(item.id)===key);
    if(key!=="none"&&!lamp)return;
    controls.lamp=key;
    if(!controls.id)return;
    const keep=map.tokenEffects(controls.id).filter(effect=>!lightOf(effect.label));
    if(lamp){
      const mins=burnMinutesFor(declaration,lamp.id,lightDecl)??lamp.burn;
      const duration=burnRounds(mins,declaration?.roundSeconds??6);
      keep.push({label:lamp.label,duration,total:duration,icon:lamp.icon});
    }
    map.setTokenEffects(controls.id,keep);
    syncLight();
  }
  function configure(input) {
    if(input.place===true) controls.placing=true;
    if(input.at){
      const {x,y}=input.at;
      if(!Number.isFinite(x)||!Number.isFinite(y))throw Error("Choose a position on the map.");
      const previous=controls.id?map.tokenEffects(controls.id):null;
      if(controls.id)map.remove(controls.id,gm);
      const token=map.place({name:"Test player",owner:seat.name,faction:"friend",x,y},gm);
      controls.id=seat.tokenId=token.id;
      controls.placing=false;
      if(previous)map.setTokenEffects(token.id,previous);
      else if(controls.lamp!=="none")chooseLight(controls.lamp);
    }
    if(typeof input.lamp==="string")chooseLight(lampKey(input.lamp));
    if(Number.isFinite(input.vision))controls.vision=Math.max(0,Math.min(1000,Math.round(input.vision)));
    if(controls.id && (input.at||Number.isFinite(input.vision))){
      map.update(controls.id,{vision:controls.vision},gm);
    }
    if(["map","day","dusk","night"].includes(input.ambient)){
      controls.ambient=input.ambient;
      const restore=input.ambient==="map";
      map.updateSettings({darkness:restore?(original.darkness??null):({day:0,dusk:0.6,night:1})[input.ambient],
        clockLight:restore&&!!original.clockLight},gm);
    }
  }
  return {map,controls,seat,configure,effects,syncLight};
}
module.exports={createPlaytest};

