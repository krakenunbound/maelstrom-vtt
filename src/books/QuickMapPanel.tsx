// FG's Quick Map, in an encounter's window (the GM's): a picture (one of the campaign's Images, a book's picture
// dropped here, or a picture file of the GM's) made a map and opened on the table, the party in one of its nine
// zones and the encounter's creatures in another (src/table/imageWindow.ts quickMap; the host places them).
import { useId, useState } from "react";
import type { Session } from "../session/useSession";
import { Icon } from "../ui/icons";
import { hasLink, linkFrom } from "../ui/QuickSlots";
import { quickMap, type ImageRef } from "../table/imageWindow";

const ZONES = ["top-left", "top", "top-right", "left", "center", "right", "bottom-left", "bottom", "bottom-right"] as const;
const ZONE_WORDS: Record<string, string> = { "top-left": "Top left", top: "Top", "top-right": "Top right", left: "Left", center: "Middle", right: "Right", "bottom-left": "Bottom left", bottom: "Bottom", "bottom-right": "Bottom right" };

function ZonePicker({ label, value, other, onChange }: { label: string; value: string; other: string; onChange: (zone: string) => void }) {
  const name = useId();
  return (
    <fieldset className="quick-map-zones" data-quick-map-zones={label}>
      <legend>{label}</legend>
      <div className="quick-map-grid">
        {ZONES.map((zone) => (
          <label key={zone} title={`${label}: ${ZONE_WORDS[zone]}`} className={zone === other ? "taken" : undefined}>
            <input type="radio" name={name} value={zone} checked={value === zone} disabled={zone === other} aria-label={`${label}: ${ZONE_WORDS[zone]}`} onChange={() => onChange(zone)} />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function QuickMapPanel({ session, encounter, onDone }: { session: Session; encounter: string; onDone: (status: string) => void }) {
  const images = Object.values(session.records)
    .filter((record) => record.type === "image" && typeof (record.data as { file?: unknown })?.file === "string")
    .sort((a, b) => a.name.localeCompare(b.name));
  const [choice, setChoice] = useState(images[0]?.id ?? "file");
  const [dropped, setDropped] = useState<{ book: string; file: string; label: string } | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [party, setParty] = useState("bottom-left");
  const [enemies, setEnemies] = useState("top-right");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const picked = images.find((record) => record.id === choice);
  const ready = choice === "dropped" ? Boolean(dropped) : choice === "file" ? Boolean(file) : Boolean(picked);
  const make = async () => {
    if (!quickMap.make || !ready) return;
    setBusy(true);
    setStatus("Making the map…");
    try {
      const data = (picked?.data ?? {}) as { book?: string; file?: string; own?: boolean };
      const image: ImageRef | undefined = choice === "dropped" && dropped ? { book: dropped.book, file: dropped.file, name: dropped.label } : picked ? { book: data.book ?? "", file: data.file, name: picked.name, own: data.own } : undefined;
      const result = image ? await quickMap.make({ id: encounter, party, enemies, image }) : await quickMap.make({ id: encounter, party, enemies, bytes: new Uint8Array(await file!.arrayBuffer()), name: file!.name });
      onDone(`Quick map ${String(result.scene ?? "")}: the party ${ZONE_WORDS[party].toLowerCase()}, the enemies ${ZONE_WORDS[enemies].toLowerCase()} (hidden).`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not make the map.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      className="quick-map-panel"
      data-quick-map={encounter}
      onDragOver={(event) => {
        if (hasLink(event)) event.preventDefault();
      }}
      onDrop={(event) => {
        const link = linkFrom(event);
        if (link?.kind !== "picture") return;
        event.preventDefault();
        setDropped({ book: link.book, file: link.file, label: link.label });
        setChoice("dropped");
      }}
    >
      <label className="quick-map-picture">
        <Icon name="image" size={14} />
        <select aria-label="The map's picture" data-quick-map-picture value={choice} onChange={(event) => setChoice(event.target.value)}>
          {images.length ? (
            <optgroup label="Images">
              {images.map((record) => (
                <option key={record.id} value={record.id}>
                  {record.name}
                </option>
              ))}
            </optgroup>
          ) : null}
          {dropped ? <option value="dropped">{dropped.label || dropped.file}</option> : null}
          <option value="file">A picture file…</option>
        </select>
      </label>
      {choice === "file" ? <input type="file" accept="image/png,image/jpeg,image/webp" aria-label="A picture file" data-quick-map-file onChange={(event) => setFile(event.target.files?.[0] ?? null)} /> : null}
      <span className="hint">Or drop a picture here (from a book or Images).</span>
      <div className="quick-map-zone-row">
        <ZonePicker label="Party" value={party} other={enemies} onChange={setParty} />
        <ZonePicker label="Enemies" value={enemies} other={party} onChange={setEnemies} />
      </div>
      <button type="button" data-action="encounter-quick-map-make" disabled={!ready || busy || !quickMap.make} title="Make it a map and open it on the table, the party and the enemies in their zones" onClick={() => void make()}>
        <Icon name="map" size={14} /> Open on the table
      </button>
      {status ? <p className="hint" role="status">{status}</p> : null}
    </div>
  );
}
