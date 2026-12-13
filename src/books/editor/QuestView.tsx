import { useState } from "react";
import type { Session, TableRecord } from "../../session/useSession";
import { Field } from "../../core/fields/Field";
import { RichText } from "../../core/fields/RichText";
import { Icon } from "../../ui/icons";
import { useOpenLink } from "../../ui/useOpenLink";
import { FormattedText } from "../records/FormattedText";

// --- Quests -----------------------------------------------------------------------------
export function QuestView({ session, record, editable }: { session: Session; record: TableRecord; editable: boolean }) {
  const openLink = useOpenLink(session);
  const [status, setStatus] = useState("");
  const text = typeof record.data.text === "string" ? record.data.text : "";
  const set = (change: Record<string, unknown>) => void session.content("quest", { action: "set", id: record.id, ...change });
  return (
    <div className="quest-view" data-quest={record.id}>
      <div className="cc-inline">
        <label>
          XP {editable ? <Field value={record.data.xp ?? 0} editable number label="Quest XP" onSave={(value) => set({ xp: Number(value) || 0 })} /> : String(record.data.xp ?? 0)}
        </label>
        <label>
          Status{" "}
          {editable ? (
            <select aria-label="Quest status" value={String(record.data.status ?? "open")} onChange={(event) => set({ status: event.target.value })}>
              <option value="open">Open</option>
              <option value="done">Done</option>
            </select>
          ) : (
            String(record.data.status ?? "open")
          )}
        </label>
      </div>
      <RichText value={text} editable={editable} label="Quest text" onSave={(value) => set({ text: value })} onOpen={openLink} read={<FormattedText text={text} onOpen={openLink} />} />
      {session.role === "dm" ? (
        <button type="button" data-action="quest-party" title="Onto the party sheet's XP tab, to award there" onClick={() => void session.content("quest", { action: "party", id: record.id }).then(() => setStatus("On the party sheet."))}>
          <Icon name="party" size={14} /> To the party sheet
        </button>
      ) : null}
      {status ? <p className="hint" role="status">{status}</p> : null}
    </div>
  );
}
