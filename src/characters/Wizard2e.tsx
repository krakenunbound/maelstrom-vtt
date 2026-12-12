import type { Session } from "../session/useSession";
import { ArtChoice } from "./ArtPicker";
import { RailFrame, WizardPlate as Plate } from "../core/wizard/RailFrame";
import { useWizard2e } from "./wizard2e/useWizard2e";
import { PAGE_LABEL, type Row, rows, num, PAGE_ART, EXT, LORE } from "./wizard2e/shared";
import { AbilitiesPage } from "./wizard2e/AbilitiesPage";
import { RacePage } from "./wizard2e/RacePage";
import { ClassPage } from "./wizard2e/ClassPage";
import { KitPage } from "./wizard2e/KitPage";
import { AlignmentPage } from "./wizard2e/AlignmentPage";
import { EquipmentPage } from "./wizard2e/EquipmentPage";
import { WeaponsPage, NonweaponPage, LanguagesPage } from "./wizard2e/ProficiencyPages";
import { SpellsPage } from "./wizard2e/SpellsPage";
import { FinishPage } from "./wizard2e/FinishPage";

export { useHostRolls } from "./wizard2e/rolls";

export function Wizard2e(props: { session: Session; onDone: (id: string | null) => void }) {
  const state = useWizard2e(props);
  const {
    session, onDone, library, page, setPage, pregen, setPregen, race, cls, name, setName, bio, art, setArt,
    note, setNote, error, creating, done, pages, create, next,
  } = state.shell;
  return (
    <RailFrame
      className="ccw wizard-2e"
      attrs={{ "data-wizard": "adnd2e", "data-page": page }}
      aria="AD&D 2E character wizard"
      heading={<h2>AD&amp;D 2E Character Wizard</h2>}
      next={{ label: "Next ›", title: `Next: ${PAGE_LABEL[next]}`, disabled: Boolean(pregen) || page === pages.at(-1), onClick: () => setPage(next) }}
      onCancel={() => onDone(null)}
      top={
        library.pregens.length ? (
        <label className="wizard-2e-pregen ccw-row">
          A ready-made character from your books
          <select value={pregen} onChange={(event) => setPregen(event.target.value)} aria-label="Pregenerated character">
            <option value="">None: make my own</option>
            {library.pregens.map((item) => {
              const data = item.data as Row;
              const what = rows(data.classes).map(([, row]) => `${String(row.name)} ${num(row.level)}`).join("/");
              return (
                <option key={item.id} value={item.id}>
                  {item.name} ({String(data.race ?? "")} {what})
                </option>
              );
            })}
          </select>
        </label>
        ) : null
      }
      // A ready-made character has no pages: its one page in place of the rail.
      tabs={pregen ? null : pages.map((item) => ({ id: item, label: PAGE_LABEL[item], attrs: { "data-done": done[item] ? "1" : "0" }, badge: { done: Boolean(done[item]), todo: "!" } }))}
      page={page}
      onPage={(id) => setPage(id as typeof page)}
      note={note}
      onNote={() => setNote("")}
    >
      {pregen ? (
        <div className="ccw-page">
          <Plate>Pregenerated Character</Plate>
          <div className="ccw-panel ccw-details">
            <p className="hint">The character comes as the book made it: scores, hit points, gear, proficiencies. Change anything on the sheet.</p>
            <ArtChoice session={session} race={race} cls={cls} gender={bio.gender ?? ""} value={art} onChange={setArt} />
            <label>
              Name <input value={name} onChange={(event) => setName(event.target.value)} aria-label="Character name" placeholder="as the book has it" />
            </label>
            <button type="button" className="play-button ccw-create" data-action="wizard-finish" disabled={creating} onClick={() => void create()}>
              {creating ? "Creating…" : "Create Character"}
            </button>
            {error ? <p className="error">{error}</p> : null}
          </div>
        </div>
      ) : (
        <>
          <div className="ccw-page" data-art={PAGE_ART[page] ? "" : undefined} style={{ ["--ccw-art" as string]: PAGE_ART[page] ? `url(${session.wizardArtUrl(EXT, PAGE_ART[page], true)})` : "none" }}>
            <p className="hint">{LORE[page]}</p>

            {page === "abilities" ? <AbilitiesPage {...state.abilities} /> : null}

            {page === "race" ? <RacePage {...state.race} /> : null}

            {page === "class" ? <ClassPage {...state.class} /> : null}

            {page === "kit" ? <KitPage {...state.kit} /> : null}

            {page === "alignment" ? <AlignmentPage {...state.alignment} /> : null}

            {page === "equipment" ? <EquipmentPage {...state.equipment} /> : null}

            {page === "weapons" ? <WeaponsPage {...state.weapons} /> : null}

            {page === "nonweapon" ? <NonweaponPage {...state.nonweapon} /> : null}

            {page === "languages" ? <LanguagesPage {...state.languages} /> : null}

            {page === "spells" ? <SpellsPage {...state.spells} /> : null}

            {page === "commit" ? <FinishPage {...state.commit} /> : null}
          </div>
        </>
      )}
    </RailFrame>
  );
}
