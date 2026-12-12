import { useEffect, useId, useMemo, useState } from "react";
import type { Session, TableRecord } from "../../session/useSession";
import { Field } from "../../core/fields/Field";
import { Icon } from "../../ui/icons";
import { DropZone, linkRecord } from "./RecordDrop";

// --- Shops ---------------------------------------------------------------------------------------------------
// A shop (electron/shop.cjs): the GM stocks it with the campaign's items (dropped from a list), its prices changed
// by a percent and what it pays for an item sold to it; shared with players as any record. The prices and stock come
// from the host (an unidentified item's price too), in the game's coins; a player buys for their own character, the
// GM for anyone and sells a character's item back to it.
type ShopRow = { key: string; name: string; price: number | null; priceText: string; stock: number | null };
type ShopOpen = { name: string; markup: number; sellPercent: number; money: string; items: ShopRow[]; purseText?: string };
export function ShopView({ session, record, editable }: { session: Session; record: TableRecord; editable: boolean }) {
  const gm = session.role === "dm";
  const me = session.players.find((seat) => seat.id === session.selfId)?.name ?? "";
  const characters = useMemo(() => Object.values(session.records).filter((item) => item.type === "character" && (gm || String(item.owner ?? "").toLowerCase() === me.toLowerCase())), [session.records, gm, me]);
  const [character, setCharacter] = useState("");
  const buyer = characters.some((item) => item.id === character) ? character : (characters[0]?.id ?? "");
  const [view, setView] = useState<ShopOpen | null>(null);
  const [status, setStatus] = useState("");
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [selling, setSelling] = useState("");
  const pickId = useId();
  // session.content is stable (the session object itself is new each render).
  const content = session.content;
  const buyerData = buyer ? session.records[buyer]?.data : null;
  useEffect(() => {
    let current = true;
    content<ShopOpen>("shop", { action: "open", id: record.id, ...(buyer ? { character: buyer } : {}) })
      .then((open) => current && setView(open))
      .catch((error: unknown) => current && setStatus(error instanceof Error ? error.message : "Could not open the shop."));
    return () => {
      current = false;
    };
    // The shop's data and the buyer's purse change: opened again.
  }, [content, record.id, record.data, buyer, buyerData]);
  const act = (body: Record<string, unknown>, done = "") =>
    session
      .content<ShopOpen>("shop", { id: record.id, ...body })
      .then((open) => {
        if (open?.items) setView(open);
        setStatus(done);
      })
      .catch((error: unknown) => setStatus(error instanceof Error ? error.message : "Could not do that."));
  const gear = Object.entries(((buyer ? session.records[buyer]?.data.inventorylist : null) ?? {}) as Record<string, { name?: string; count?: number; cost?: string }>);
  const sellRow = gear.find(([key]) => key === selling);
  return (
    <div className="shop-view parcel-view" data-shop={record.id}>
      {editable ? (
        <div className="cc-inline">
          <label>
            Prices %{" "}
            <Field value={Number(record.data.markup ?? 0)} editable number label="Price change, percent (+20 dearer, -10 cheaper)" onSave={(value) => void act({ action: "set", markup: Number(value) || 0 })} />
          </label>
          <label>
            Buys at %{" "}
            <Field value={Number(record.data.sellPercent ?? 50)} editable number label="What the shop pays for an item sold to it, percent of its cost" onSave={(value) => void act({ action: "set", sellPercent: Number(value) || 0 })} />
          </label>
        </div>
      ) : null}
      {characters.length ? (
        <div className="cc-inline">
          <label htmlFor={pickId}>For</label>
          <select id={pickId} value={buyer} onChange={(event) => setCharacter(event.target.value)} data-shop-character>
            {characters.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          {view?.purseText ? (
            <span className="hint" data-shop-purse title="Their purse">
              <Icon name="coins" size={13} /> {view.purseText}
            </span>
          ) : null}
        </div>
      ) : (
        <p className="hint">{gm ? "No characters to buy for." : "You have no character to buy for."}</p>
      )}
      <h4>For sale</h4>
      <ul className="parcel-items shop-items">
        {view && view.items.length === 0 ? <li className="hint">Nothing for sale.</li> : null}
        {(view?.items ?? []).map((item) => {
          const count = counts[item.key] ?? 1;
          const out = item.stock !== null && item.stock < 1;
          return (
            <li key={item.key} data-shop-item={item.key}>
              <span className="shop-name">{item.name}</span> <b className="shop-price">{item.priceText}</b>{" "}
              <small className="hint" title="In stock">
                {item.stock === null ? "" : `(${item.stock} left)`}
              </small>
              {editable ? (
                <>
                  <input type="number" className="parcel-count" min={0} max={9999} aria-label={`How many ${item.name} in stock (empty: as many as wanted)`} title="In stock (empty: as many as wanted)" defaultValue={item.stock ?? ""} key={`${item.key}-${item.stock}`} onBlur={(event) => event.target.value !== String(item.stock ?? "") && void act({ action: "item", key: item.key, stock: event.target.value === "" ? null : Number(event.target.value) })} onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && event.currentTarget.blur()} />
                  <button type="button" className="ghost" aria-label={`Remove ${item.name}`} title="Remove" onClick={() => void act({ action: "remove", key: item.key })}>
                    <Icon name="trash" size={13} />
                  </button>
                </>
              ) : null}
              {buyer ? (
                <>
                  <input type="number" className="parcel-count" min={1} max={99} aria-label={`How many ${item.name} to buy`} value={count} onChange={(event) => setCounts({ ...counts, [item.key]: Math.max(1, Math.min(99, Math.round(Number(event.target.value) || 1))) })} />
                  <button type="button" data-action="shop-buy" aria-label={`Buy ${item.name}`} title={out ? "None left" : item.price === null ? "No price" : `Buy for ${characters.find((c) => c.id === buyer)?.name ?? ""}`} disabled={out || item.price === null} onClick={() => void act({ action: "buy", key: item.key, character: buyer, count }, `Bought ${item.name}.`)}>
                    <Icon name="coins" size={14} />
                  </button>
                </>
              ) : null}
            </li>
          );
        })}
      </ul>
      {editable ? (
        <DropZone label="shop" accepts={(link) => link.kind === "record" && session.records[link.record]?.type === "item"} onLink={(link) => void act({ action: "add", item: linkRecord(link) })}>
          <span className="hint">Drop items here (from the Items list) to sell them</span>
        </DropZone>
      ) : null}
      {gm && buyer && gear.length ? (
        // The GM sells a character's item to the shop, at the shop's percent of its cost.
        <form
          className="cc-inline"
          onSubmit={(event) => {
            event.preventDefault();
            if (sellRow) void act({ action: "sell", character: buyer, key: selling }, `Sold ${sellRow[1].name}.`).then(() => setSelling(""));
          }}
        >
          <select aria-label="Sell an item of theirs to the shop" value={selling} onChange={(event) => setSelling(event.target.value)} data-shop-sell-item>
            <option value="">Sell to the shop…</option>
            {gear.map(([key, item]) => (
              <option key={key} value={key}>
                {item.name}
                {item.count && item.count > 1 ? ` (${item.count})` : ""}
                {item.cost ? ` · ${item.cost}` : ""}
              </option>
            ))}
          </select>
          <button type="submit" data-action="shop-sell" disabled={!sellRow} aria-label="Sell" title={`Sell one at ${view?.sellPercent ?? 50}% of its cost`}>
            <Icon name="export" size={14} />
          </button>
        </form>
      ) : null}
      {status ? (
        <p className="hint" role="status">
          {status}
        </p>
      ) : null}
    </div>
  );
}
