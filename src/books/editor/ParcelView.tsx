import { useMemo, useState } from "react";
import type { Session, TableRecord } from "../../session/useSession";
import { Icon } from "../../ui/icons";
import { rulesetFor } from "../../../shared/rulesets/registry.mjs";
import { DropZone, linkRecord } from "./RecordDrop";
import { ParcelDetails } from "../EmbeddedDetails";
import { FormattedText } from "../records/FormattedText";

// --- Treasure parcels ------------------------------------------------------------------
export function ParcelView({ session, record, editable }: { session: Session; record: TableRecord; editable: boolean }) {
  const [status, setStatus] = useState("");
  const currency = session.options.currencies?.length ? session.options.currencies : (rulesetFor(session.ruleset).party?.currency ?? ["GP"]);
  const [coin, setCoin] = useState(currency[0] ?? "GP");
  const [amount, setAmount] = useState("");
  const [to, setTo] = useState("");
  const items = Object.entries((record.data.itemlist ?? {}) as Record<string, { name?: string; count?: number; isidentified?: number; nonid_name?: string }>).sort(([a], [b]) => a.localeCompare(b));
  const coins = Object.entries((record.data.coinlist ?? {}) as Record<string, { description?: string; amount?: number }>);
  const characters = useMemo(() => Object.values(session.records).filter((item) => item.type === "character"), [session.records]);
  // A book's parcel (an adventure's treasure, opened from its story or a page): shown as the book has it, and
  // handed to the party sheet's parcel as the Library's Parcels list does; it is not the campaign's to change.
  const fgPath = typeof record.data.fgPath === "string" ? record.data.fgPath : "";
  const fromBook = !session.records[record.id] && Boolean(fgPath);
  const act = (action: string, more: Record<string, unknown> = {}, done = "") =>
    (fromBook && action === "party" ? Promise.resolve(session.libraryAction("parcel", { module: fgPath.split("@").slice(1).join("@"), path: fgPath })) : session.content("parcel", { action, id: record.id, ...more }))
      .then(() => setStatus(done))
      .catch((error) => setStatus(error instanceof Error ? error.message : "Could not do that."));
  return (
    <div className="parcel-view" data-parcel={record.id}>
      <ParcelDetails
        dm={session.role === "dm"}
        description={record.data.description ?? record.data.text}
        format={(text) => <FormattedText text={text} />}
      />
      <h4>Items</h4>
      <ul className="parcel-items">
        {items.length === 0 ? <li className="hint">No items.</li> : null}
        {items.map(([key, item]) => (
          <li key={key} data-parcel-item={key}>
            {editable ? (
              // FG's count: how many of it the parcel holds.
              <input type="number" className="parcel-count" min={1} max={9999} aria-label={`How many ${item.name}`} data-parcel-count={key} defaultValue={item.count || 1} key={`${key}-${item.count}`} onBlur={(event) => Number(event.target.value) !== (item.count || 1) && void act("count", { key, count: Number(event.target.value) })} onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && event.currentTarget.blur()} />
            ) : item.count && item.count > 1 ? (
              `${item.count} × `
            ) : (
              ""
            )}
            {item.name}
            {item.isidentified === 0 ? <small className="hint"> (unidentified: {item.nonid_name || "Unidentified item"})</small> : null}
            {editable ? (
              <>
                <label className="hint" title="Identified">
                  <input type="checkbox" checked={item.isidentified !== 0} onChange={(event) => void session.content("identify", { id: record.id, item: key, on: event.target.checked })} /> Identified
                </label>
                <button type="button" className="ghost" aria-label={`Remove ${item.name}`} onClick={() => void act("remove", { key })}>
                  <Icon name="trash" size={13} />
                </button>
              </>
            ) : null}
          </li>
        ))}
      </ul>
      <h4>Coins</h4>
      <ul className="parcel-coins">
        {coins.length === 0 ? <li className="hint">No coins.</li> : null}
        {coins.map(([key, row]) => (
          <li key={key}>
            {row.amount} {row.description}
            {editable ? (
              <button type="button" className="ghost" aria-label={`Remove ${row.description}`} onClick={() => void act("remove", { key, coin: true })}>
                <Icon name="trash" size={13} />
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {editable ? (
        <>
          <DropZone label="parcel" accepts={(link) => link.kind === "record" && session.records[link.record]?.type === "item"} onLink={(link) => void act("add", { item: linkRecord(link) })}>
            <span className="hint">Drop items here (from the Items list)</span>
          </DropZone>
          <form
            className="cc-inline"
            onSubmit={(event) => {
              event.preventDefault();
              if (Number(amount) > 0) void act("add", { coin, amount: Number(amount) }).then(() => setAmount(""));
            }}
          >
            <input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="numeric" placeholder="Amount" aria-label="Coin amount" />
            <select aria-label="Coin" value={coin} onChange={(event) => setCoin(event.target.value)}>
              {currency.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
            <button type="submit" data-action="parcel-add-coin" disabled={!(Number(amount) > 0)}>
              <Icon name="coins" size={14} /> Add
            </button>
          </form>
        </>
      ) : null}
      <div className="cc-inline">
        <button type="button" data-action="parcel-party" title="Into the party sheet's parcel, to hand out" onClick={() => void act("party", {}, "On the party sheet's parcel.")}>
          <Icon name="party" size={14} /> To the party sheet
        </button>
        {fromBook ? null : (
          <>
        <select aria-label="Give to" value={to} onChange={(event) => setTo(event.target.value)}>
          <option value="">Give to a character…</option>
          {characters.map((character) => (
            <option key={character.id} value={character.id}>
              {character.name}
            </option>
          ))}
        </select>
        <button type="button" data-action="parcel-character" disabled={!to} title="Its items into that character's gear, its coins into the purse" onClick={() => void act("character", { character: to }, "Given.")}>
          Give
        </button>
          </>
        )}
      </div>
      {status ? <p className="hint" role="status">{status}</p> : null}
    </div>
  );
}
