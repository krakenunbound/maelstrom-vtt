import type { TableMap } from "../session/useSession";
import type { MapActions } from "./map/mapTypes";
import {Icon} from "../ui/icons";
import "./playtest.css";

const lights=[["none","None"],["candle","Candle"],["torch","Torch"],["lantern","Lantern"],["lamp","Lamp"],["bullseye","Bullseye lantern"],["light","Light spell"],["daylight","Daylight spell"]];

export function TestLightOptions({lamp}:{lamp:string}){
  return <>
   {lights.map(([value,label])=><option key={value} value={value}>{label}</option>)}
   {!lights.some(([value])=>value===lamp)&&<option value={lamp}>Token effect</option>}
  </>;
}

export function PlaytestBar({test,actions}:{test:NonNullable<TableMap["test"]>;actions:MapActions}){
 const change=(patch:{place?:boolean;lamp?:string;vision?:number;ambient?:string})=>actions.playtest?.(true,undefined,patch);
 return <div className="playtest-bar" data-placing={test.placing} aria-label="Play test controls" role="group">
  <strong><Icon name="d20" size={17}/> GM only</strong>
  {test.placing?<span role="status">Click the map to place your test player.</span>:<button type="button" onClick={()=>change({place:true})}>Relocate</button>}
  <label>Vision<select aria-label="Test player vision" value={test.vision} onChange={e=>change({vision:Number(e.target.value)})}>
   <option value={0}>Normal</option>
   {[30,60,90,120,180].map(n=><option key={n} value={n}>Darkvision {n} ft</option>)}
  </select></label>
  <label>Light<select aria-label="Test player light" value={test.lamp} onChange={e=>change({lamp:e.target.value})}>
    <TestLightOptions lamp={test.lamp}/>
  </select></label>
  <label>Scene<select aria-label="Test scene lighting" value={test.ambient} onChange={e=>change({ambient:e.target.value})}>
    <option value="map">As saved</option><option value="day">Day</option><option value="dusk">Dusk</option><option value="night">Night</option>
  </select></label>
  <button type="button" className="me-playtest" data-action="end-playtest" onClick={()=>actions.playtest?.(false)}>
   <Icon name="d20" size={16}/> End play test
  </button>
 </div>
}
