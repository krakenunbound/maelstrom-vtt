import { useId, useRef, useSyncExternalStore } from "react";
import { diceStore } from "../../dice/diceStore";
import { cardsStore } from "../../cards/cardsStore";
import { Icon } from "../../ui/icons";
import "./sheetOptions.css";
import "./illustrated.css";

const key = "maelstrom.sheet.local";
const colors = ["", "amber", "ocean", "jade", "orchid"];
type Prefs = { compact: boolean; color: string; style?: string };
const profiles = new Map<string, Prefs>();
function readPrefs(profile: string): Prefs | undefined {
  if (profiles.has(profile)) return profiles.get(profile);
  try {
    const raw = localStorage.getItem(profile ? key + "." + profile : key);
    if (raw) {
      const saved = JSON.parse(raw);
      profiles.set(profile, {compact:saved.compact === true, color:colors.includes(saved.color) ? saved.color : "",
        ...(profile ? {style:sheetStyleId(saved.style)} : {})});
    }
  } catch { /* fall back to shared preferences */ }
  if (!profile && !profiles.has("")) profiles.set("", {compact:false,color:""});
  return profiles.get(profile);
}
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function write(profile:string, prefs?:Prefs) {
  const storageKey = profile ? key + "." + profile : key;
  if (prefs) profiles.set(profile,prefs);
  else profiles.delete(profile);
  try {
    if (prefs) localStorage.setItem(storageKey,JSON.stringify(prefs));
    else localStorage.removeItem(storageKey);
  } catch { /* current session only */ }
  listeners.forEach(fn => fn());
}
export function useLocalSheet(profile:string) {
  const own = useSyncExternalStore(subscribe, () => profile ? readPrefs(profile) : undefined);
  const shared = useSyncExternalStore(subscribe, () => readPrefs("")!);
  const globalStyle = useSyncExternalStore(diceStore.subscribe, diceStore.settings).sheetStyle ?? "";
  return {...(own ?? shared),style:own?.style ?? sheetStyleId(globalStyle), separate:!!own};
}

export const SHEET_STYLES = [
  {id:"",label:"Ledger",blurb:"Classic ruled fields and a simple header"},
  {id:"herald",label:"Herald",blurb:"Crested portraits, shields and vivid health bars"},
  {id:"moonveil",label:"Moonveil",blurb:"Moonlit pines, silver filigree and curved panels"},
  {id:"starfarer",label:"Starfarer",blurb:"Orbital charts, instrument panels and a left rail"},
  {id:"sunspire",label:"Sunspire",blurb:"A citadel at sunrise with gilt tabs across the top"},
] as const;

export function sheetStyleId(value:unknown) {
  return SHEET_STYLES.find(item=>item.id===value)?.id ?? "";
}

export function SheetThemePanel({profile,mini=false}:{profile:string;mini?:boolean}) {
  const prefs = useLocalSheet(profile);
  const {style,compact,color,separate} = prefs;
  const update = (patch:Partial<Prefs>) => write(separate ? profile : "",{compact,color,...(separate?{style}:{}),...patch});
  const group=useId();
  const choose=(value:string)=>separate ? update({style:value}) : diceStore.update({sheetStyle:value});
  return <section className={mini?"sheet-picker mini":"sheet-picker"} data-setting="sheet-style" data-sheet-color={color||undefined}>
    {!mini && <><h3>Character Sheet Themes</h3><p>Choose how sheets look on your screen. Everyone keeps their own view. Rolls, fields and character data stay the same.</p></>}
      {profile && <label><input type="checkbox" checked={separate} onChange={e=>write(profile,e.target.checked?{compact,color,style}:undefined)}/>Use a separate look for {profile}</label>}
      <small>{separate ? "Style, accent and header apply only to this ruleset." : "Editing your shared sheet appearance."}</small>
      {mini ? <label>Style<select aria-label="Style" value={style ?? ""} onChange={e=>choose(e.target.value)}>
        {SHEET_STYLES.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}
      </select></label> : <div className="sheet-choices" role="radiogroup" aria-label="Character sheet style">
        {SHEET_STYLES.map(item=><label key={item.id} className="sheet-choice" data-sheet-style-pick={item.id||"ledger"}>
          <input type="radio" name={group} checked={style===item.id} onChange={()=>choose(item.id)} aria-label={item.label}/>
          <span className="sheet-sample" aria-hidden="true">
            <span><i/>Arden Vale</span>
            <span><b>16</b><b>12</b><b>14</b></span>
            <span/>
          </span>
          <strong>{item.label}</strong><small>{item.blurb}</small>
        </label>)}
      </div>}
      <label>Accent<select aria-label="Accent" value={prefs.color} onChange={e => update({ color: e.target.value })}>
        {colors.map(value => <option key={value} value={value}>{value ? value[0].toUpperCase() + value.slice(1) : "Theme default"}</option>)}
      </select></label>
      <label><input type="checkbox" checked={prefs.compact} onChange={e => update({compact:e.target.checked})}/>Compact header</label>
  </section>;
}

export function SheetOptions({profile}:{profile:string}) {
  const cards = useSyncExternalStore(cardsStore.subscribe, cardsStore.settings);
  const dialog = useRef<HTMLDialogElement>(null);
  return <>
    <button className="cc-local-settings" type="button" title="Sheet appearance and ability cards" aria-label="Sheet appearance and ability cards"
      onClick={() => dialog.current?.showModal()}><Icon name="settings" size={16}/></button>
    <dialog className="cc-sheet-options" ref={dialog} aria-label="Sheet appearance" onKeyDown={event => event.stopPropagation()}>
      <strong>Sheet appearance</strong>
      <SheetThemePanel profile={profile} mini/>
      <label><input type="checkbox" checked={cards.on} onChange={e => cardsStore.set({on:e.target.checked})}/>Show ability cards</label>
      {cards.on && <>
        <label>Card layout<select aria-label="Card layout" value={cards.layout} onChange={e => cardsStore.set({layout:e.target.value === "fan" ? "fan" : "spread"})}>
          <option value="spread">Spread</option><option value="fan">Fan</option>
        </select></label>
        <label><input type="checkbox" checked={cards.effects} onChange={e => cardsStore.set({effects:e.target.checked})}/>Card effects</label>
      </>}
      <button type="button" onClick={() => dialog.current?.close()}>Done</button>
    </dialog>
  </>;
}
