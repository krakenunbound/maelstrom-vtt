import { useState } from "react";
import type { Session } from "../session/useSession";
import { INVENTORY_DRAG, STASH_DRAG } from "../core/parts/inventoryDrag";
import type { PartyView } from "./partyTypes";

// The party's stash, where the players trade: drag an item from your character's inventory here to put it in;
// drag one from here onto your inventory (or press Take) to have it. Chat says who put and took what.
export function PartyStash({ session, stash }: { session: Session; stash: NonNullable<PartyView["stash"]> }) {
  const [over, setOver] = useState(false);
  const me = session.players.find((seat) => seat.id === session.selfId)?.name ?? "";
  // Take: into the player's own character (the first they hold).
  const mine = Object.values(session.records).find((record) => record.type === "character" && record.owner && record.owner.toLowerCase() === me.toLowerCase());
  return (
    <section
      className={over ? "party-stash drop-over" : "party-stash"}
      data-party-stash
      aria-label="Party stash"
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes(INVENTORY_DRAG)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        setOver(false);
        const [character, key] = event.dataTransfer.getData(INVENTORY_DRAG).split("|");
        if (!character || !key) return;
        event.preventDefault();
        session.partyStash({ action: "put", character, key });
      }}
    >
      <h3>Party stash</h3>
      <p className="hint">Drag an item from your character's inventory here to share it; drag it from here onto an inventory (or press Take) to have it.</p>
      <ul className="sheet-list">
        {stash.length === 0 ? <li className="hint empty-state">Nothing in the stash.</li> : null}
        {stash.map((entry) => (
          <li
            key={entry.id}
            data-stash-item={entry.id}
            draggable
            title={`Put in by ${entry.from || "someone"}: drag it onto an inventory to take it`}
            onDragStart={(event) => {
              event.dataTransfer.setData(STASH_DRAG, entry.id);
              event.dataTransfer.effectAllowed = "move";
            }}
          >
            <span>
              {entry.name} {entry.count > 1 ? `×${entry.count}` : ""}
            </span>
            <small className="hint">from {entry.from || "?"}</small>
            {mine ? (
              <button type="button" data-action="stash-take" title={`Into ${mine.name}'s gear`} onClick={() => session.partyStash({ action: "take", id: entry.id, character: mine.id })}>
                Take
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
