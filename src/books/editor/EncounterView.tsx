import { useEffect, useState } from "react";
import type { Session, TableRecord } from "../../session/useSession";
import { Field } from "../../core/fields/Field";
import { Icon } from "../../ui/icons";
import { slotDrag } from "../../ui/linkDrag";
import { useOpenLink } from "../../ui/useOpenLink";
import { useWindows } from "../../ui/Windows";
import { encounterPlacing, spotsWanted } from "../../table/encounterPlacing";
import { mapWindow } from "../../table/imageWindow";
import { QuickMapPanel } from "../QuickMapPanel";
import { DropZone, linkRecord } from "./RecordDrop";

// --- Encounters -----------------------------------------------------------------------
type NpcRow = { name?: string; count?: string | number; faction?: string; unidentified?: string; isidentified?: number | string; token?: string; link?: { recordname?: string } };
const FACTIONS = ["foe", "neutral", "friend"] as const;
const FACTION_WORDS: Record<string, string> = { foe: "Foe", neutral: "Neutral", friend: "Friend" };
export function EncounterView({ session, record, editable }: { session: Session; record: TableRecord; editable: boolean }) {
  const windows = useWindows();
  const openLink = useOpenLink(session);
  const [status, setStatus] = useState("");
  const [xp, setXp] = useState<number | null>(null);
  const [calcCr, setCalcCr] = useState<string>("");
  const [partyLevel, setPartyLevel] = useState<number | null>(null);
  const [xpMode, setXpMode] = useState<"fixed" | "party" | "baseline">("fixed");
  // Each creature's challenge rating and its record to open (the host reads them from the creature, a book's too).
  const [crs, setCrs] = useState<Record<string, string>>({});
  const [npcs, setNpcs] = useState<Record<string, string>>({});
  const rows = Object.entries((record.data.npclist ?? {}) as Record<string, NpcRow>).sort(([a], [b]) => a.localeCompare(b));
  // A book's encounter (opened from its list or a page): read, run and ended as the book has it; its lock makes the
  // campaign's copy to change.
  const fgPath = typeof record.data.fgPath === "string" ? record.data.fgPath : "";
  const fromBook = !session.records[record.id] && Boolean(fgPath);
  const act = (action: string, more: Record<string, unknown> = {}) =>
    session
      .content<Record<string, unknown>>("encounter", { action, ...(fromBook ? { path: fgPath } : { id: record.id }), ...more })
      .then((result) => {
        if (action === "xp" || action === "recalc") {
          setXp(Number(result.xp) || 0);
          setCalcCr(String(result.cr ?? ""));
          setPartyLevel(result.partyLevel !== undefined && result.partyLevel !== null ? Number(result.partyLevel) : null);
          setXpMode((result.xpMode as "fixed" | "party" | "baseline") ?? "fixed");
          setCrs((result.crs as Record<string, string>) ?? {});
          setNpcs((result.npcs as Record<string, string>) ?? {});
          if (action === "recalc") setStatus(`Updated CR ${String(result.cr || "–")} / ${Number(result.xp) || 0} XP.`);
        }
        if (action === "run") setStatus(`On the tracker: ${(result.added as string[]).join(", ")}.`);
        if (action === "place") setStatus(`${result.placed} spots kept for ${result.scene}.`);
        if (action === "end") setStatus(`${result.xp} XP to award on the party sheet.`);
        if (action === "generate") {
          setStatus(`Generated: ${(result.rolled as string[]).join(", ") || "no one came"}.`);
          windows.open("record", String(result.name), String(result.id));
        }
      })
      .catch((error) => setStatus(error instanceof Error ? error.message : "Could not do that."));
  // FG's placement: a click on the map for each creature in turn (src/table/EncounterPlacer.tsx draws it).
  const [quickOpen, setQuickOpen] = useState(false);
  const pickSpots = () => {
    const steps = rows.flatMap(([key, row]) => Array.from({ length: spotsWanted(row.count) }, () => ({ row: key, name: String(row.name ?? "Creature") })));
    encounterPlacing.start({
      encounter: record.name,
      steps,
      place: (step, x, y, first) => session.content("encounter", { action: "spots", id: record.id, spots: { [step.row]: [{ x, y }] }, add: !first }),
    });
    setStatus("Click a square on the map for each creature in turn.");
    mapWindow.front?.();
  };
  const linked = rows.map(([, row]) => String(row.link?.recordname ?? "")).join("|");
  useEffect(() => void act("xp"), [linked, rows.map(([, row]) => row.count).join("|")]);
  // A row's token: its book's picture ("tokens/displacerbeast.png@DD MM Monster Manual"), else its creature's.
  const tokenUrl = (row: NpcRow, key: string) => {
    const token = String(row.token ?? "");
    const file = token.split("@")[0];
    const book = token.split("@").slice(1).join("@").trim() || fgPath.split("@").slice(1).join("@");
    if (file && book) return session.bookUrl("picture", book, file);
    return npcs[key] && !npcs[key].includes("|") ? session.recordArtUrl(npcs[key], "token") : "";
  };
  const linkOf = (row: NpcRow, key: string) => ({ kind: "record" as const, record: npcs[key] || String(row.link?.recordname ?? ""), label: String(row.name ?? "") });
  // Encounter CR and XP: use saved override if present, else computed from creatures & Party Sheet APL.
  const cr = String(record.data.cr ?? "").trim() || calcCr;
  const exp = record.data.exp !== undefined && record.data.exp !== "" && Number(record.data.exp) > 0 ? Number(record.data.exp) : xp;
  const xpHint =
    xpMode === "party" && partyLevel
      ? `Calculated from Party Sheet APL ${partyLevel}`
      : xpMode === "baseline"
        ? "No PCs in Party Sheet yet — showing equal-level baseline XP (adjusts automatically once PCs join)"
        : xp !== null && exp !== xp
          ? `Creatures calculate to ${xp} XP`
          : undefined;
  const identified = (row: NpcRow) => !row.unidentified && Number(row.isidentified ?? 1) !== 0;
  const faction = (row: NpcRow) => (FACTIONS as readonly string[]).includes(String(row.faction)) ? String(row.faction) : "foe";
  const isNpcDrop = (link: { kind: string; record?: string }) => {
    if (link.kind !== "record" || !link.record) return false;
    if (session.records[link.record]?.type === "npc") return true;
    const p = link.record.includes("|") ? link.record.slice(link.record.indexOf("|") + 1) : link.record;
    return /^(?:npc|reference\.npcdata)\./i.test(p);
  };
  return (
    <div className="encounter-view" data-encounter={record.id}>
      <div className="encounter-totals">
        <span data-encounter-total-cr={cr}>
          <b>CR</b> {cr || "–"}
        </span>
        <span data-encounter-total-xp={exp ?? ""} title={xpHint}>
          <b>XP</b> {exp ?? "…"}
          {xpMode === "party" && partyLevel ? <small className="hint" style={{ marginLeft: "4px" }}>(APL {partyLevel})</small> : xpMode === "baseline" ? <small className="hint" style={{ marginLeft: "4px" }}>(baseline)</small> : null}
        </span>
        {!fromBook && editable ? (
          <button
            type="button"
            className="ghost"
            data-action="encounter-recalc"
            title="Recalculate and save CR and XP from the encounter's creatures and active Party Sheet"
            onClick={() => void act("recalc")}
          >
            ↻ Recalc CR/XP
          </button>
        ) : null}
      </div>
      <table className="record-table encounter-npcs">
        <thead>
          <tr>
            <th aria-label="Token" />
            <th>#</th>
            <th>Name</th>
            {Object.values(crs).some(Boolean) ? <th title="Challenge rating">CR</th> : null}
            <th>Faction</th>
            <th title="Ticked, the players know what it is; else they see the name you give it until they find out">Identified</th>
            {editable ? <th /> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map(([key, row]) => (
            <tr key={key} data-encounter-row={key}>
              <td className="encounter-token">{tokenUrl(row, key) ? <img src={tokenUrl(row, key)} alt="" loading="lazy" {...slotDrag(linkOf(row, key))} /> : <Icon name="character" size={18} />}</td>
              <td>
                {/* The count: a number, or dice (1d4+1, $PC) rolled when it goes on the tracker. */}
                <input
                  type="text"
                  className="encounter-count"
                  aria-label={`How many ${row.name}`}
                  data-encounter-count={key}
                  readOnly={!editable}
                  defaultValue={String(row.count ?? 1)}
                  key={`${key}-${row.count}`}
                  onBlur={(event) => editable && event.target.value.trim() !== String(row.count ?? 1) && void act("set-npc", { row: key, count: event.target.value.trim() || "1" })}
                  onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && event.currentTarget.blur()}
                />
              </td>
              <td>
                <button type="button" className="record-link" data-encounter-npc={key} title={`Open ${row.name}`} disabled={!npcs[key]} onClick={() => openLink(linkOf(row, key))} {...slotDrag(linkOf(row, key))}>
                  {row.name}
                </button>
              </td>
              {Object.values(crs).some(Boolean) ? <td data-encounter-cr={crs[key] ?? ""}>{crs[key] ?? ""}</td> : null}
              <td>
                <button
                  type="button"
                  className={`encounter-faction faction-${faction(row)}`}
                  data-encounter-faction={key}
                  disabled={!editable}
                  title={`${FACTION_WORDS[faction(row)]}${editable ? ": click for the next" : ""}`}
                  aria-label={`${row.name} faction: ${FACTION_WORDS[faction(row)]}`}
                  onClick={() => void act("set-npc", { row: key, faction: FACTIONS[(FACTIONS.indexOf(faction(row) as (typeof FACTIONS)[number]) + 1) % FACTIONS.length] })}
                >
                  <span className="faction-dot" /> {FACTION_WORDS[faction(row)]}
                </button>
              </td>
              <td className="encounter-identity">
                <input
                  type="checkbox"
                  aria-label={`${row.name} identified`}
                  data-encounter-identified={key}
                  checked={identified(row)}
                  disabled={!editable}
                  onChange={(event) => void act("set-npc", { row: key, unidentified: event.target.checked ? "" : `Unknown ${String(row.name ?? "creature").toLowerCase()}`.slice(0, 48) })}
                />
                {identified(row) ? null : editable ? (
                  <Field value={row.unidentified ?? ""} editable label={`${row.name} players see`} onSave={(value) => void act("set-npc", { row: key, unidentified: value })} />
                ) : (
                  <span className="hint">{row.unidentified || "Unidentified"}</span>
                )}
              </td>
              {editable ? (
                <td>
                  <button type="button" className="ghost" aria-label={`Remove ${row.name}`} title="Remove" onClick={() => void act("remove-npc", { row: key })}>
                    <Icon name="trash" size={13} />
                  </button>
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
      {editable ? (
        <DropZone label="encounter" accepts={isNpcDrop} onLink={(link) => void act("add-npc", { npc: linkRecord(link) })}>
          <span className="hint">Drop NPCs here (from the NPCs list or a Monster Manual). A count may be dice (1d4+1), rolled when added to the tracker.</span>
        </DropZone>
      ) : null}
      <div className="cc-inline">
        <button type="button" data-action="encounter-run" title="Its creatures onto the combat tracker (counts rolled), hidden at their spots on this map" onClick={() => void act("run")}>
          <Icon name="combat" size={14} /> Add to tracker
        </button>
        <button type="button" data-action="encounter-place" title="Keep where its creatures' tokens stand on this map now: the next Add to tracker puts them there (none on the map: its hidden tokens go on the spots it keeps here)" onClick={() => void act("place")}>
          <Icon name="map" size={14} /> Place on this map
        </button>
        {!fromBook && editable ? (
          <>
            <button type="button" className="ghost" data-action="encounter-pick-spots" aria-label="Pick spots" title="Pick spots on this map: click a square for each creature in turn (its hidden token goes there); the encounter keeps them for this map. Escape or right-click stops" disabled={rows.length === 0} onClick={pickSpots}>
              <Icon name="target" size={14} />
            </button>
            <button type="button" className="ghost" data-action="encounter-quick-map" aria-label="Quick map" aria-pressed={quickOpen} title="Quick map: a picture made a map and opened on the table, the party and the enemies placed in the zones you pick" onClick={() => setQuickOpen(!quickOpen)}>
              <Icon name="image" size={14} />
            </button>
          </>
        ) : null}
        <button type="button" data-action="encounter-end" title="Its XP onto the party sheet, to award there" onClick={() => void act("end")}>
          <Icon name="flag" size={14} /> End encounter
        </button>
        <button type="button" data-action="encounter-generate" title="A new encounter of this one, every count rolled now (1d4+1, $PC the party's size), a creature that comes to 0 left out" onClick={() => void act("generate")}>
          <Icon name="sparkle" size={14} /> Generate
        </button>
      </div>
      {quickOpen && !fromBook && editable ? (
        <QuickMapPanel
          session={session}
          encounter={record.id}
          onDone={(done) => {
            setQuickOpen(false);
            setStatus(done);
          }}
        />
      ) : null}
      {status ? <p className="hint" role="status">{status}</p> : null}
    </div>
  );
}
