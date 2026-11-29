import { useEffect, useState } from "react";
import type { Session, TableRecord } from "../session/useSession";
import { sheetFor, wizardFor } from "../rulesets";

// A character's window: its sheet (in its own game's layout), or the
// campaign game's character wizard. Only the character, as FG's charsheet:
// picking, making, importing and exporting characters is Character
// Selection's (CharacterSelect.tsx), which the sidebar's Characters opens.

// The sheet of a character's own game, and the campaign game's wizard (src/rulesets).
function CharacterSheet({ record, session }: { record: TableRecord; session: Session }) {
  const Sheet = sheetFor(record);
  return <Sheet record={record} session={session} />;
}
function ChosenWizard({ session, onDone }: { session: Session; onDone: (id: string | null) => void }) {
  const Chosen = wizardFor(session.ruleset);
  return <Chosen session={session} onDone={onDone} />;
}

// selected: the character to show (else the first this seat can see).
// create: open on the creation wizard; when it finishes, the new character's sheet; cancelled, onClose.
export function CharacterPanel({ session, selected: chosen, create = false, onSheet, onClose }: { session: Session; selected?: string | null; create?: boolean; onSheet?: (id: string, name: string) => void; onClose?: () => void }) {
  const characters = Object.values(session.records)
    .filter((record) => record.type === "character")
    .sort((a, b) => a.name.localeCompare(b.name));
  const [selected, setSelected] = useState<string | null>(chosen ?? null);
  const [creating, setCreating] = useState(create);
  useEffect(() => {
    if (chosen) setSelected(chosen);
  }, [chosen]);
  const current = characters.find((record) => record.id === selected) ?? (creating ? null : characters[0]) ?? null;
  // Once the wizard is done the character's own sheet window takes its place (the one Character Selection opens,
  // so the windows reopened after a reload show the sheet, not a new wizard).
  const made = !creating && create && current ? current : null;
  useEffect(() => {
    if (made) onSheet?.(made.id, made.name);
  }, [made?.id]);
  return (
    <section className="characters dock-characters" role="tabpanel">
      {creating ? (
        <ChosenWizard
          session={session}
          onDone={(id) => {
            // Cancelled: the window closes, rather than showing someone else's sheet.
            if (!id && create && onClose) return onClose();
            setCreating(false);
            if (id) setSelected(id);
          }}
        />
      ) : current ? (
        <CharacterSheet record={current} session={session} />
      ) : (
        <p className="hint empty-state">No character here: make one, or take one, in Character Selection (the sidebar's Characters).</p>
      )}
    </section>
  );
}
