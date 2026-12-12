import { WizardPlate as Plate } from "../../core/wizard/RailFrame";
import * as W from "../../../shared/adnd2e/wizard.mjs";
import { type Wizard2eState } from "./useWizard2e";
import { plain } from "./shared";

export function KitPage({
  cls, kit, setKit, kitChosen, setKitChosen, kitSource, setKitSource, kitFilter, setKitFilter, reading,
  setReading, setWeapons, setSpecialize, say, kitList, needClass,
}: Wizard2eState["kit"]) {
  return (
    !cls ? (
      needClass("kits available")
    ) : kitChosen ? (
      <>
        <Plate
          action={
            <button
              type="button"
              className="ccw-change"
              data-action="change-kit"
              onClick={() => {
                setKit(null);
                setKitChosen(false);
              }}
            >
              Change Kit...
            </button>
          }
        >
          {kit ? kit.name.toUpperCase() : "NO KIT"}
        </Plate>
        <div className="ccw-panel">
          {kit ? (
            <>
              <p>Source: {kit.book || "Campaign"}</p>
              {W.kitWeaponNote(kit) ? <p>{W.kitWeaponNote(kit)}</p> : null}
              <p className="ccw-reading">{plain(kit.data.text) || ""}</p>
            </>
          ) : (
            <p>No kit selected for this character.</p>
          )}
        </div>
      </>
    ) : (
      <>
        <Plate>Class Kits</Plate>
        <div className="ccw-row">
          <button
            type="button"
            className="ccw-button"
            data-action="no-kit"
            onClick={() => {
              setKit(null);
              setKitChosen(true);
              setWeapons([]);
              setSpecialize("");
            }}
          >
            No Kit
          </button>
        </div>
        <div className="ccw-picklist">
          <div className="ccw-filter">
            <label>
              Source
              <select value={kitSource} onChange={(event) => setKitSource(event.target.value)} aria-label="Kit source">
                {["(all)", ...new Set(kitList.map((item) => item.book || "Campaign"))].map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <label>
              Name <input value={kitFilter} onChange={(event) => setKitFilter(event.target.value)} aria-label="Kit name filter" />
            </label>
          </div>
          {kitList
            .filter((item) => (kitSource === "(all)" || (item.book || "Campaign") === kitSource) && item.name.toLowerCase().includes(kitFilter.toLowerCase()))
            .map((item) => (
              <div key={`${item.name}@${item.book}`} className="ccw-pick">
                <button
                  type="button"
                  className="ccw-add"
                  aria-label={`Choose ${item.name}`}
                  data-kit={item.name}
                  onClick={() => {
                    setKit(item);
                    setKitChosen(true);
                    setWeapons([]);
                    setSpecialize("");
                    say(`Character Wizard: kit set to '${item.name}'.`);
                  }}
                >
                  +
                </button>
                <button type="button" className="ccw-pick-name" onClick={() => setReading(reading === item.name ? "" : item.name)}>
                  {item.name}
                </button>
                <span className="ccw-pick-source">{item.book || "Campaign"}</span>
                {reading === item.name ? <p className="ccw-reading">{plain(item.data.text) || "No text."}</p> : null}
              </div>
            ))}
          {kitList.length === 0 ? <p className="hint">No kits match your race and class in the active books. Use No Kit, or make a class handbook active.</p> : null}
        </div>
      </>
    )
  );
}
