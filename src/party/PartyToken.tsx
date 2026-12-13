import { useState } from "react";
import { ArtPicker, Picture } from "../characters/ArtPicker";
import { Icon } from "../ui/icons";
import { TOKEN_DRAG } from "../ui/linkDrag";
import type { Session } from "../session/useSession";

// The party's token, for a big map (a city, a region): where the party is. The GM chooses it (banners, flags,
// groups of adventurers: the art library's Party folder, or any token) and drags it onto the map; one a map, and
// dropped again it moves there. Players see it.
export function PartyToken({ session, name, token, gm }: { session: Session; name: string; token: string; gm: boolean }) {
  const [picking, setPicking] = useState(false);
  const [named, setNamed] = useState(name);
  const save = (data: Record<string, unknown>) => void session.op({ op: "update", id: "party", patch: { data } }).catch(() => undefined);
  if (!gm && !token) return null;
  return (
    <section className="party-token" data-party-token aria-label="Party token">
      <div
        className="party-token-face"
        draggable={gm}
        title={gm ? "Drag onto a map: place the party's travel token (one per map; drag again to move it)" : name}
        onDragStart={(event) => {
          event.dataTransfer.setData("application/x-kraken-record", "party");
          event.dataTransfer.setData(TOKEN_DRAG, JSON.stringify({ name, record: "party", art: session.recordArtUrl("party", "token") }));
          event.dataTransfer.effectAllowed = "copyMove";
        }}
      >
        {token ? <Picture session={session} id={token} alt={name} still /> : <Icon name="flag" size={28} />}
      </div>
      <div className="party-token-info">
        {gm ? (
          <input
            aria-label="Party name"
            value={named}
            maxLength={80}
            onChange={(event) => setNamed(event.target.value)}
            onBlur={() => named.trim() && named.trim() !== name && void session.op({ op: "update", id: "party", patch: { name: named.trim() } }).catch(() => undefined)}
            onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && (event.target as HTMLInputElement).blur()}
          />
        ) : (
          <b>{name}</b>
        )}
        {gm ? (
          <span className="party-token-actions">
            <button type="button" data-action="party-token-choose" onClick={() => setPicking(true)}>
              {token ? "Change token" : "Choose a token"}
            </button>
            <span
              className="ct-faction-chip friend"
              draggable
              data-action="drag-party-members"
              title="Drag onto a map to place every party member in formation (and add them to the Combat Tracker)"
              onDragStart={(event) => {
                event.dataTransfer.setData("application/x-kraken-faction", "party");
                event.dataTransfer.effectAllowed = "copyMove";
              }}
            >
              Place party on map
            </span>
          </span>
        ) : null}
      </div>
      {picking ? (
        <ArtPicker
          session={session}
          kind="token"
          current={token || undefined}
          race="Party"
          onPick={(id) => {
            save({ token: id ?? "" });
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </section>
  );
}
