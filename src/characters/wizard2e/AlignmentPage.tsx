import { WizardPlate as Plate } from "../../core/wizard/RailFrame";
import * as W from "../../../shared/adnd2e/wizard.mjs";
import { type Wizard2eState } from "./useWizard2e";
import { Lore } from "./shared";

export function AlignmentPage({
  session, cls, alignment, setAlignment, words, say,
}: Wizard2eState["alignment"]) {
  return (
    !cls ? (
      <p className="ccw-panel">Choose and confirm a class on the Class tab before selecting an alignment. Some classes restrict alignment (Paladin, Druid, Monk).</p>
    ) : (
      <>
        <Plate
          action={
            alignment ? (
              <button type="button" className="ccw-change" data-action="change-alignment" onClick={() => setAlignment("")}>
                Change Alignment...
              </button>
            ) : undefined
          }
        >
          {alignment ? alignment.toUpperCase() : "Alignment"}
        </Plate>
        {W.alignmentHint(words) ? <p className="hint">{W.alignmentHint(words)}</p> : null}
        {alignment ? <Lore session={session} title={alignment} top="getAlignmentDescription" args={[alignment]} /> : <Lore session={session} title="About Alignment" top="getAlignmentOverview" args={[]} />}
        {alignment ? null : (
          <div className="ccw-picklist">
            {(W.alignmentOptions(words) as string[]).map((item) => (
              <div key={item} className="ccw-pick">
                <button
                  type="button"
                  className="ccw-add"
                  aria-label={`Choose ${item}`}
                  data-alignment={item}
                  onClick={() => {
                    setAlignment(item);
                    say(`Character Wizard: alignment set to '${item}'.`);
                  }}
                >
                  +
                </button>
                <span className="ccw-pick-name">{item}</span>
                <span />
              </div>
            ))}
          </div>
        )}
      </>
    )
  );
}
