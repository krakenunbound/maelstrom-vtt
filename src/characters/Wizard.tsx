import type { Session } from "../session/useSession";
import { InkFilter } from "../core/wizard/RailFrame";
import { useWizard } from "./siegeWizard/useWizard";
import { PAGE_LABEL, ART_BASE, ART, Instructions } from "./siegeWizard/shared";
import { AbilitiesPage } from "./siegeWizard/AbilitiesPage";
import { RacePage } from "./siegeWizard/RacePage";
import { ClassPage } from "./siegeWizard/ClassPage";
import { PrimesPage, HitPointsPage } from "./siegeWizard/AdvancementPages";
import { EquipmentPage } from "./siegeWizard/EquipmentPage";
import { SpellsPage } from "./siegeWizard/SpellsPage";
import { FinishPage } from "./siegeWizard/FinishPage";

export { useHostRolls } from "./siegeWizard/rolls";

export function Wizard(props: { session: Session; onDone: (id: string | null) => void }) {
  const state = useWizard(props);
  const {
    onDone, library, page, setPage, note, setNote, alerts, pages, next,
  } = state.shell;
  if (library.packages.length === 0) {
    return (
      <section className="ccw">
        <h2>C&amp;C Character Creation Wizard</h2>
        <p className="hint">This campaign has no game books yet. The GM makes them active first: Books, Activation, then the Player's Handbook (and the Adventurer's Backpack for more classes).</p>
        <button type="button" onClick={() => onDone(null)}>
          Close
        </button>
      </section>
    );
  }
  return (
    <section className="ccw" data-page={page}>
      <InkFilter />
      <header className="ccw-head">
        <h2>C&amp;C Character Creation Wizard</h2>
        <span className="ccw-head-buttons">
          <button type="button" className="wizard-next" data-wizard-next disabled={page === pages.at(-1)} onClick={() => setPage(next)} title={`Next: ${PAGE_LABEL[next]}`}>
            Next ›
          </button>
          <button type="button" onClick={() => onDone(null)}>
            Cancel
          </button>
        </span>
      </header>
      <nav className="ccw-tabs" role="tablist">
        {pages.map((name) => (
          <button key={name} type="button" role="tab" aria-selected={page === name} data-wizard-tab={name} onClick={() => setPage(name)}>
            {PAGE_LABEL[name]}
            <span className={alerts[name].length > 0 ? "ccw-tab-badge todo" : "ccw-tab-badge done"} title={alerts[name].join("; ") || "Done"}>
              {alerts[name].length > 0 ? <img src={`${ART_BASE}/alert.webp`} alt="!" /> : "✓"}
            </span>
          </button>
        ))}
      </nav>
      {note ? (
        <p className="ccw-note" role="status">
          {note}
          <button type="button" aria-label="Dismiss" onClick={() => setNote("")}>
            ×
          </button>
        </p>
      ) : null}

      <div className="ccw-page" data-art="" style={{ ["--ccw-art" as string]: `url(${new URL(`${ART_BASE}/${ART[page]}.webp`, document.baseURI).href})` }}>
        <Instructions page={page} />

        {page === "abilities" ? <AbilitiesPage {...state.abilities} /> : null}

        {page === "race" ? <RacePage {...state.race} /> : null}

        {page === "class" ? <ClassPage {...state.class} /> : null}

        {page === "primes" ? <PrimesPage {...state.primes} /> : null}

        {page === "hp" ? <HitPointsPage {...state.hp} /> : null}

        {page === "equipment" ? <EquipmentPage {...state.equipment} /> : null}

        {page === "spells" ? <SpellsPage {...state.spells} /> : null}

        {page === "finish" ? <FinishPage {...state.finish} /> : null}
      </div>
    </section>
  );
}
