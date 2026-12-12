import type { Session } from "../session/useSession";
import { ArtChoice } from "./ArtPicker";
import { RailFrame, WizardPlate as Plate } from "../core/wizard/RailFrame";
import { TAB_LABEL, TABS } from "../../shared/dnd5e/wizard.mjs";
import { GM } from "../ui/gmTitle";
import { useWizard5e } from "./wizard5e/useWizard5e";
import { type Tab, TAB_ART, STEPS } from "./wizard5e/shared";
import { RacePage } from "./wizard5e/RacePage";
import { ClassPage } from "./wizard5e/ClassPage";
import { AbilitiesPage } from "./wizard5e/AbilitiesPage";
import { BackgroundPage } from "./wizard5e/BackgroundPage";
import { EquipmentPage } from "./wizard5e/EquipmentPage";
import { FinishPage } from "./wizard5e/FinishPage";

export function Wizard5e(props: { session: Session; onDone: (id: string | null) => void }) {
  const state = useWizard5e(props);
  const {
    session, onDone, profile, words, classes, tab, setTab, skillConflict, setSkillConflict, name, setName,
    art, setArt, pregens, pregen, setPregen, chosenPregen, busy, setBusy, problem, setProblem, instructions,
    setInstructions, alerts, badge, next, pageArt,
  } = state.shell;
  if (classes.length === 0) return <p className="hint">{GM("No classes yet: the GM makes the ")}{profile.id === "dnd5e" ? "5E Player's Handbook" : `${profile.name} Player's Handbook`} active (Modules).</p>;
  return (
    <RailFrame
      className="ccw w5-wizard"
      attrs={{ "data-wizard": profile.id, "data-page": tab }}
      aria={`${words.game} character wizard`}
      heading={
        <h2>
          Character Wizard <small className="hint">New {words.game} character</small>
        </h2>
      }
      next={{ label: "Next ›", title: `Next: ${(TAB_LABEL as Record<string, string>)[next]}`, disabled: tab === "commit" || Boolean(pregen), onClick: () => setTab(next) }}
      onCancel={() => onDone(null)}
      top={
        pregens.length ? (
          <label className="wizard-2e-pregen ccw-row">
            A ready-made character from your books
            <select value={pregen} onChange={(event) => setPregen(event.target.value)} aria-label="Pregenerated character" data-pregens={pregens.length}>
              <option value="">None: make my own</option>
              {pregens.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} ({String((item.data as { race?: string }).race ?? "")}, {item.source})
                </option>
              ))}
            </select>
          </label>
        ) : null
      }
      tabs={pregen ? null : TABS.map((page: Tab) => ({
        id: page,
        label: page === "species" ? words.species : (TAB_LABEL as Record<string, string>)[page],
        ...(page !== "commit" ? { badge: { done: !badge(page), todo: <img src="rulesets/cnc/wizard/alert.webp" alt="!" />, title: alerts[page].join("; ") || (badge(page) ? "Choose" : "Done"), attrs: { "data-alert": badge(page) ? "todo" : "done" } } } : {}),
      }))}
      page={tab}
      onPage={(id) => setTab(id as Tab)}
      note={
        skillConflict ? (
          <span className="w5-conflict-note">
            <b>{skillConflict.source}</b> already grants <b>{skillConflict.skills.join(", ")}</b>, which you picked under {skillConflict.targetTab === "species" ? words.species : (TAB_LABEL as Record<string, string>)[skillConflict.targetTab]}. Your duplicate pick was cleared — please pick a different proficiency.
            {tab !== skillConflict.targetTab ? (
              <button type="button" className="ccw-button w5-conflict-go" onClick={() => setTab(skillConflict.targetTab)}>
                Go to {skillConflict.targetTab === "species" ? words.species : (TAB_LABEL as Record<string, string>)[skillConflict.targetTab]}
              </button>
            ) : null}
          </span>
        ) : undefined
      }
      onNote={() => setSkillConflict(null)}
    >
      {chosenPregen ? (
        <div className="ccw-page" data-art="" style={pageArt("commit")}>
          <Plate>Pregenerated Character</Plate>
          <div className="ccw-panel ccw-details">
            <p className="hint">The character comes as the book made it: scores, hit points, gear, proficiencies, spells. Change anything on the sheet.</p>
            <ArtChoice session={session} race={String((chosenPregen.data as { race?: string }).race ?? "")} cls="" gender="" value={art} onChange={setArt} />
            <label>
              Name <input value={name} onChange={(event) => setName(event.target.value)} aria-label="Character name" placeholder={chosenPregen.name} />
            </label>
            <button
              type="button"
              className="play-button ccw-create"
              data-action="wizard-finish"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                setProblem("");
                session
                  .buildCharacter({ pregen, ...(name.trim() ? { name: name.trim() } : {}), ...art })
                  .then((id) => onDone(id))
                  .catch((error: unknown) => setProblem(error instanceof Error ? error.message : String(error)))
                  .finally(() => setBusy(false));
              }}
            >
              {busy ? "Creating…" : "Create Character"}
            </button>
            {problem ? <p className="error">{problem}</p> : null}
          </div>
        </div>
      ) : (
      <div className="ccw-page" data-art="" style={pageArt(TAB_ART[tab])}>
        <section className="ccw-instructions">
          <button type="button" className="ccw-plate" aria-expanded={instructions} onClick={() => setInstructions(!instructions)}>
            Instructions <span aria-hidden>{instructions ? "−" : "+"}</span>
          </button>
          {instructions ? (
            <div className="ccw-lore">
              <ol>
                {STEPS[tab].map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ol>
            </div>
          ) : null}
        </section>

        {tab === "species" ? <RacePage {...state.species} /> : null}

        {tab === "class" ? <ClassPage {...state.class} /> : null}

        {tab === "abilities" ? <AbilitiesPage {...state.abilities} /> : null}

        {tab === "background" ? <BackgroundPage {...state.background} /> : null}

        {tab === "equipment" ? <EquipmentPage {...state.equipment} /> : null}

        {tab === "commit" ? <FinishPage {...state.commit} /> : null}
      </div>
      )}
    </RailFrame>
  );
}
