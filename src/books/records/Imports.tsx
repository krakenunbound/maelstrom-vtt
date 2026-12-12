import { useId, useRef, useState } from "react";
import type { Session, TableRecord } from "../../session/useSession";
import { Icon } from "../../ui/icons";

// A Foundry VTT export ("Export Data": an Actor, Item or JournalEntry as .json), picked from the computer; the
// same as dropping the file on the lists.
export const isJsonFile = (file: File) => file.type === "application/json" || /\.json$/i.test(file.name);
export function FoundryImportButton({ onFile }: { onFile: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className="ghost" data-action="foundry-import" aria-label="Import from Foundry" title="Import from Foundry: an Actor, Item or Journal Entry exported with Foundry's Export Data (.json); or drop the file on the list" onClick={() => input.current?.click()}>
        <Icon name="import" size={15} />
      </button>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onFile(file);
        }}
      />
    </>
  );
}

// FG's Import NPC from text: a 5E stat block pasted (2014 or 2024), a campaign NPC made of it and opened.
export function NpcImport({ session, onMade }: { session: Session; onMade: (record: TableRecord) => void }) {
  const [text, setText] = useState("");
  const [status, setStatus] = useState("");
  return (
    <details className="table-import npc-import">
      <summary>Import from a stat block (paste it)</summary>
      <textarea value={text} onChange={(event) => setText(event.target.value)} placeholder="Paste a 5E stat block: its name on the first line, then size, type and alignment, AC, HP, the abilities…" aria-label="The stat block, pasted" rows={8} />
      <button
        type="button"
        data-action="npc-import"
        disabled={!text.trim()}
        onClick={() =>
          void session
            .content<TableRecord & { problems?: string[] }>("npc-import", { text })
            .then((record) => {
              setStatus(record.problems?.length ? `Made ${record.name}. Not found: ${record.problems.join(" ")}` : `Made ${record.name}.`);
              setText("");
              onMade(record);
            })
            .catch((error: unknown) => setStatus(error instanceof Error ? error.message : "Could not read that."))
        }
      >
        Import
      </button>
      {status ? <p className="hint" role="status">{status}</p> : null}
    </details>
  );
}

// FG's race import: a race pasted as text, a campaign race (and its subraces) made of it and opened.
export function RaceImport({ session, onMade }: { session: Session; onMade: (record: TableRecord) => void }) {
  const [text, setText] = useState("");
  const [status, setStatus] = useState("");
  const own = useId();
  return (
    <details className="table-import race-import">
      <summary>Import a race (paste it)</summary>
      <label htmlFor={own} className="sr-only">
        The race, pasted
      </label>
      <textarea id={own} value={text} onChange={(event) => setText(event.target.value)} placeholder={"Paste a race: its name on the first line, its description, then \u201c<Race> Traits\u201d and each trait (Darkvision. You have\u2026); subraces after (High Elf, or Drow Traits)"} rows={8} />
      <button
        type="button"
        data-action="race-import"
        disabled={!text.trim()}
        onClick={() =>
          void session
            .content<TableRecord & { subraces?: TableRecord[]; problems?: string[] }>("race-import", { text })
            .then((record) => {
              const subs = record.subraces?.length ? ` and ${record.subraces.map((sub) => sub.name).join(", ")}` : "";
              setStatus(`Made ${record.name}${subs}.${record.problems?.length ? ` ${record.problems.join(" ")}` : ""}`);
              setText("");
              onMade(record);
            })
            .catch((error: unknown) => setStatus(error instanceof Error ? error.message : "Could not read that."))
        }
      >
        Import
      </button>
      <p className="hint" role="status">
        {status}
      </p>
    </details>
  );
}

// FG's Import Item: a table of items and their descriptions, or magic items as the books print them, made into
// campaign items (the first opened).
export function ItemImport({ session, onMade }: { session: Session; onMade: (record: TableRecord) => void }) {
  const [list, setList] = useState("");
  const [text, setText] = useState("");
  const [status, setStatus] = useState("");
  const own = useId();
  return (
    <details className="table-import item-import">
      <summary>Import items (paste them)</summary>
      <label htmlFor={`${own}-text`}>Magic items as printed, or the table's descriptions</label>
      <textarea id={`${own}-text`} value={text} onChange={(event) => setText(event.target.value)} placeholder={"Flame Tongue\nWeapon (Any Melee Weapon), Rare (Requires Attunement)\nWhile holding this magic weapon\u2026"} rows={7} />
      <label htmlFor={`${own}-list`}>A table of items (optional)</label>
      <textarea id={`${own}-list`} value={list} onChange={(event) => setList(event.target.value)} placeholder={"Weapon\nMartial Melee Weapons\nName | Damage | Properties | Mastery | Weight | Cost\nLongsword | 1d8 Slashing | Versatile (1d10) | Sap | 3 lb. | 15 GP"} rows={5} />
      <button
        type="button"
        data-action="item-import"
        disabled={!text.trim() && !list.trim()}
        onClick={() =>
          void session
            .content<{ made: TableRecord[]; problems: string[] }>("item-import", { list, text })
            .then(({ made, problems }) => {
              setStatus(`Made ${made.length} item${made.length === 1 ? "" : "s"}: ${made.map((record) => record.name).join(", ")}.${problems.length ? ` ${problems.join(" ")}` : ""}`);
              setList("");
              setText("");
              if (made[0]) onMade(made[0]);
            })
            .catch((error: unknown) => setStatus(error instanceof Error ? error.message : "Could not read that."))
        }
      >
        Import
      </button>
      <p className="hint" role="status">
        {status}
      </p>
    </details>
  );
}
