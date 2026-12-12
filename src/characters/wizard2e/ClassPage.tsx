import { WizardPlate as Plate } from "../../core/wizard/RailFrame";
import { CLASSES, GROUPS } from "../../../shared/adnd2e/rules.mjs";
import * as W from "../../../shared/adnd2e/wizard.mjs";
import { type Wizard2eState } from "./useWizard2e";
import { titled, SHORT, Lore } from "./shared";

export function ClassPage({
  session, abilities, race, cls, mode, setDualLevel, build, entries, target, chooseClass, chooseClassType,
  changeLevel,
}: Wizard2eState["class"]) {
  return (
    !race ? (
      <p className="ccw-panel">Choose and confirm a race on the Race tab before selecting a class. Class choices follow PHB Table 7 for your race.</p>
    ) : cls ? (
      <>
        <Plate
          action={
            <button type="button" className="ccw-change" data-action="change-class" onClick={() => chooseClass("")}>
              Change Class...
            </button>
          }
        >
          {W.classComboLabel(build).toUpperCase()}
        </Plate>
        <div className="ccw-panel">
          <div className="ccw-level">
            <span>
              Starting Level: <b data-start-level>{mode === "dual" ? entries[1]?.level : target}</b>
              <button type="button" aria-label="Higher starting level" disabled={target >= W.raceClassMax(build)} onClick={() => changeLevel(target + 1)}>
                ▲
              </button>
              <button type="button" aria-label="Lower starting level" disabled={target <= 1} onClick={() => changeLevel(target - 1)}>
                ▼
              </button>
            </span>
            <span className="hint">{W.levelCapText(build)}</span>
          </div>
          {(() => {
            const types = W.classTypeOptions(build) as { label: string }[];
            return types.length > 1 || mode !== "single" ? (
              <p>
                <label>
                  Class type:{" "}
                  <select value={W.classTypeLabel(build)} aria-label="Class type" onChange={(event) => chooseClassType(event.target.value)}>
                    {types.map((item) => (
                      <option key={item.label}>{item.label}</option>
                    ))}
                  </select>
                </label>
              </p>
            ) : null;
          })()}
          {mode === "dual" ? (
            <div className="ccw-level">
              <span>
                Levels as {cls}: <b data-dual-level>{W.dualFirstLevel(build)}</b>
                <button type="button" aria-label="More levels in the first class" onClick={() => setDualLevel(Math.min(20, W.dualFirstLevel(build) + 1))}>
                  ▲
                </button>
                <button type="button" aria-label="Fewer levels in the first class" onClick={() => setDualLevel(Math.max(2, W.dualFirstLevel(build) - 1))}>
                  ▼
                </button>
              </span>
              <span className="hint">Starting Level is the new class. Until it passes this level: no new hit points, old abilities cost XP.</span>
            </div>
          ) : null}
          {mode === "multi" ? <p className="hint">Multi-class (PHB): experience is split between the classes; hit points are averaged; the best THAC0 and saves; the most proficiency slots.</p> : null}
          {entries.map((entry) => {
            const row = CLASSES[entry.name.toLowerCase() as keyof typeof CLASSES] as { group: string; prime: string[] } | undefined;
            const kind = GROUPS[(row?.group ?? "warrior") as keyof typeof GROUPS];
            return (
              <p key={entry.name} data-class-info={entry.name}>
                <b>{entry.name}</b> {entry.level}: a {row?.group}, hit die d{kind.die}; prime {(W.primeRequisites(entry.name) as string[]).map(titled).join(", ")}; needs {Object.entries(W.classMinimums(entry.name) as Record<string, number>).map(([stat, n]) => `${SHORT[stat]} ${n}`).join(", ") || "-"}
                {entry.active ? "" : " (inactive)"}
              </p>
            );
          })}
        </div>
        {entries.map((entry) => (
          <Lore key={entry.name} session={session} title={entries.length > 1 ? `About the ${entry.name}` : "About this Class"} top="getClassDescTop" below="getClassDescBelow" image="getClassImage" args={[entry.name]} />
        ))}
      </>
    ) : (
      <>
        <Plate>Classes</Plate>
        <div className="ccw-picklist">
          {W.classNames()
            .filter((item: string) => W.classAllowedForRace(item, race) && !W.classBlockedByAbilities(item, abilities, race))
            .map((item: string) => {
              const row = CLASSES[item.toLowerCase() as keyof typeof CLASSES] as { group: string };
              return (
                <div key={item} className="ccw-pick">
                  <button type="button" className="ccw-add" aria-label={`Choose ${item}`} data-class={item} onClick={() => chooseClass(item)}>
                    +
                  </button>
                  <span className="ccw-pick-name">{item}</span>
                  <span className="ccw-pick-source">
                    {titled(row.group)}, d{GROUPS[row.group as keyof typeof GROUPS].die}
                  </span>
                </div>
              );
            })}
        </div>
      </>
    )
  );
}
