import { Fragment, useEffect, useState } from "react";
import type { Session, TableRecord } from "../../session/useSession";
import { Field } from "../../core/fields/Field";
import { Icon } from "../../ui/icons";
import { slotDrag } from "../../ui/linkDrag";
import { useOpenLink } from "../../ui/useOpenLink";
import { useWindows } from "../../ui/Windows";
import { encounterPlacing, spotsWanted } from "../../table/encounterPlacing";
import { ENCOUNTER_SPOT_DRAG, encounterPlacementStore, type EncounterFaction, type EncounterOverlaySpot } from "../../table/encounterPlacement";
import { imageWindow, mapWindow, type MapSpot } from "../../table/imageWindow";
import { QuickMapPanel } from "../QuickMapPanel";
import { DropZone, linkRecord } from "./RecordDrop";

// --- Encounters -----------------------------------------------------------------------
type NpcRow = { name?: string; count?: string | number; faction?: string; unidentified?: string; isidentified?: number | string; token?: string; link?: { recordname?: string }; maplink?: unknown };
type PlacedSpot = { book?: string; file?: string; scene?: string; mapName?: string; x: number; y: number };
type PlacementInfo = {
  rows: Record<string, { wanted: number; placed: number; spots: PlacedSpot[] }>;
  totalWanted: number;
  totalPlaced: number;
  map: { book?: string; file?: string; scene?: string; name: string; at?: MapSpot } | null;
};
const FACTIONS = ["foe", "neutral", "friend", "none"] as const;
const FACTION_WORDS: Record<string, string> = { foe: "Foe", neutral: "Neutral", friend: "Friend", none: "Unknown" };

export function EncounterView({ session, record, editable }: { session: Session; record: TableRecord; editable: boolean }) {
  const windows = useWindows();
  const openLink = useOpenLink(session);
  const [status, setStatus] = useState("");
  const [xp, setXp] = useState<number | null>(null);
  const [calcCr, setCalcCr] = useState<string>("");
  const [partyLevel, setPartyLevel] = useState<number | null>(null);
  const [xpMode, setXpMode] = useState<"fixed" | "party" | "baseline">("fixed");
  // Each creature's challenge rating, record link, and pre-placed map coordinates.
  const [crs, setCrs] = useState<Record<string, string>>({});
  const [npcs, setNpcs] = useState<Record<string, string>>({});
  const [placement, setPlacement] = useState<PlacementInfo | null>(null);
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
          if (result.placement && typeof result.placement === "object") {
            setPlacement(result.placement as PlacementInfo);
          }
          if (action === "recalc") setStatus(`Updated CR ${String(result.cr || "–")} / ${Number(result.xp) || 0} XP.`);
        }
        if (action === "run") setStatus(`On the tracker: ${(result.added as string[]).join(", ")}.`);
        if (action === "place") {
          setStatus(`${result.placed} spots kept for ${result.scene}.`);
          void act("xp");
        }
        if (action === "unplace-spot") {
          setStatus("Token unplaced from map — drag its token onto a map to place it again.");
          void act("xp");
        }
        if (action === "move-spot") {
          setStatus(`Moved token position on ${String(result.scene ?? "map")}.`);
          void act("xp");
        }
        if (action === "end") setStatus(`${result.xp} XP to award on the party sheet.`);
        if (action === "generate") {
          setStatus(`Generated: ${(result.rolled as string[]).join(", ") || "no one came"}.`);
          windows.open("record", String(result.name), String(result.id));
        }
      })
      .catch((error) => setStatus(error instanceof Error ? error.message : "Could not do that."));

  // Open the encounter's map focused on the creatures' pre-placed coordinates (or a single clicked spot).
  const showOnMap = async (spot?: PlacedSpot) => {
    const targetBook = spot?.book ?? placement?.map?.book ?? "";
    const targetFile = spot?.file ?? placement?.map?.file ?? "";
    const targetName = spot?.mapName ?? placement?.map?.name ?? "Map";
    const targetAt: MapSpot | undefined = spot
      ? { x: spot.x, y: spot.y, r: 160 }
      : placement?.map?.at;
    if (targetFile && imageWindow.open) {
      setStatus(`Opening ${targetName}…`);
      try {
        await imageWindow.open({ book: targetBook, file: targetFile, name: targetName, ...(targetAt ? { at: targetAt } : {}) });
        setStatus(`Showing ${record.name} on ${targetName}.`);
      } catch (error) {
        setStatus(error instanceof Error ? error.message : `Could not open ${targetName}.`);
      }
      return;
    }
    if (placement?.map?.scene) {
      mapWindow.front?.();
      setStatus(`Showing ${placement.map.name}.`);
      return;
    }
    setStatus("No map placement saved for this encounter yet.");
  };

  // Add to tracker: if the encounter has pre-placed book map coordinates, open that map first so tokens drop
  // straight onto their pre-placed squares in one click.
  const runEncounter = async () => {
    if (placement?.map?.file && imageWindow.open) {
      try {
        await imageWindow.open({
          book: placement.map.book ?? "",
          file: placement.map.file,
          name: placement.map.name,
          ...(placement.map.at ? { at: placement.map.at } : {}),
        });
        // Give the host a brief moment to receive the published prep/live scene frame before placing tokens.
        await new Promise((resolve) => setTimeout(resolve, 250));
      } catch {
        /* still add to combat tracker even if map open fails */
      }
    }
    await act("run");
  };

  // Placement spot picker: click a square on the map for each creature in turn.
  const [quickOpen, setQuickOpen] = useState(false);
  const pickSpots = () => {
    const steps = rows.flatMap(([key, row]) => Array.from({ length: spotsWanted(row.count) }, () => ({ row: key, name: String(row.name ?? "Creature") })));
    encounterPlacing.start({
      encounter: record.name,
      steps,
      place: (step, x, y, first) =>
        session
          .content("encounter", { action: "spots", id: record.id, spots: { [step.row]: [{ x, y }] }, add: !first })
          .then((res) => {
            void act("xp");
            return res;
          }),
    });
    setStatus("Click a square on the map for each creature in turn.");
    mapWindow.front?.();
  };
  const linked = rows.map(([, row]) => String(row.link?.recordname ?? "")).join("|");
  const countsSig = rows.map(([, row]) => `${row.count ?? 1}:${row.faction ?? "foe"}:${row.maplink ? Object.keys(row.maplink as object).length : 0}`).join("|");
  useEffect(() => void act("xp"), [linked, countsSig]);

  // A row's token: its book's picture, else its creature's.
  const tokenUrl = (row: NpcRow, key: string) => {
    const token = String(row.token ?? "");
    const file = token.split("@")[0];
    const book = token.split("@").slice(1).join("@").trim() || fgPath.split("@").slice(1).join("@");
    if (file && book) return session.bookUrl("picture", book, file);
    return npcs[key] && !npcs[key].includes("|") ? session.recordArtUrl(npcs[key], "token") : "";
  };

  // Keep this encounter's pre-placed tokens visible on the GM's map while the encounter window is open,
  // and wire drag-drop placement of unplaced tokens + drag-reposition of placed tokens.
  useEffect(() => {
    const spots: EncounterOverlaySpot[] = [];
    for (const [key, row] of rows) {
      const rowSpots = placement?.rows[key]?.spots ?? [];
      const url = tokenUrl(row, key);
      rowSpots.forEach((spot, idx) => {
        const rowFaction: EncounterFaction = (FACTIONS as readonly string[]).includes(String(row.faction))
          ? (String(row.faction) as EncounterFaction)
          : "foe";
        spots.push({
          rowKey: key,
          spotIndex: idx,
          name: String(row.name ?? "Creature"),
          faction: rowFaction,
          tokenUrl: url,
          x: spot.x,
          y: spot.y,
          isBookCoord: !spot.scene,
          mapName: spot.mapName,
        });
      });
    }
    encounterPlacementStore.set({
      encounterId: record.id,
      encounterName: record.name,
      editable,
      fromBook,
      mapFile: placement?.map?.file ?? "",
      mapName: placement?.map?.name ?? "",
      sceneId: placement?.map?.scene,
      spots,
      onMoveSpot: editable && !fromBook
        ? (rowKey, spotIndex, worldX, worldY) => {
            void act("move-spot", { row: rowKey, index: spotIndex, x: worldX, y: worldY });
          }
        : undefined,
      onPlaceSpot: editable && !fromBook
        ? (rowKey, worldX, worldY) => {
            void session
              .content("encounter", { action: "spots", id: record.id, spots: { [rowKey]: [{ x: worldX, y: worldY }] }, add: true, place: false })
              .then(() => {
                setStatus("Token placed on map.");
                void act("xp");
              })
              .catch((error) => setStatus(error instanceof Error ? error.message : "Could not place token."));
          }
        : undefined,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [record.id, record.name, editable, fromBook, placement, linked, countsSig, npcs]);

  useEffect(() => () => encounterPlacementStore.remove(record.id), [record.id]);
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
  const hasRandomCounts = record.type === "battlerandom" || rows.some(([, row]) => /d|\$PC/i.test(String(row.count ?? "")));
  const hasCrs = Object.values(crs).some(Boolean);
  const colSpan = 6 + (hasCrs ? 1 : 0) + (editable ? 1 : 0);
  const allPlaced = Boolean(placement && placement.totalWanted > 0 && placement.totalPlaced >= placement.totalWanted);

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
        {placement && placement.totalWanted > 0 ? (
          placement.map ? (
            <button
              type="button"
              className={`encounter-placement-pill ${allPlaced ? "placed" : "partial"}`}
              data-encounter-placement-status={allPlaced ? "placed" : "partial"}
              title={`Open ${placement.map.name} and jump to this encounter`}
              onClick={() => void showOnMap()}
            >
              <span className="encounter-check-dot">✓</span> {placement.map.name} ({placement.totalPlaced}/{placement.totalWanted})
            </button>
          ) : (
            <span className="encounter-placement-pill unplaced" data-encounter-placement-status="unplaced" title="These creatures are not placed on a map yet">
              Not placed on map (0/{placement.totalWanted})
            </span>
          )
        ) : null}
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
            <th aria-label="NPC Link" />
            <th aria-label="Token" />
            <th>#</th>
            <th>Name</th>
            {hasCrs ? <th title="Challenge rating">CR</th> : null}
            <th>Faction</th>
            <th title="Ticked, the players know what it is; else they see the name you give it until they find out">Identified</th>
            {editable ? <th /> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map(([key, row]) => {
            const rowPlace = placement?.rows[key];
            const wanted = rowPlace?.wanted ?? (/^\d+$/.test(String(row.count ?? "").trim()) ? Math.max(1, Number(row.count)) : 1);
            const spots = rowPlace?.spots ?? [];
            const slotCount = Math.max(wanted, spots.length);
            const shownSlots = Math.min(slotCount, 24);
            const tok = tokenUrl(row, key);
            return (
              <Fragment key={key}>
                <tr data-encounter-row={key}>
                  <td className="encounter-link-cell">
                    <button
                      type="button"
                      className="records-drag-icon"
                      data-encounter-npc-link={key}
                      disabled={!npcs[key]}
                      title={`Open ${row.name} statblock · Drag anywhere`}
                      onClick={() => openLink(linkOf(row, key))}
                      {...slotDrag(linkOf(row, key))}
                    >
                      <Icon name="skull" size={13} />
                    </button>
                  </td>
                  <td className="encounter-token">{tok ? <img src={tok} alt="" loading="lazy" {...slotDrag(linkOf(row, key))} /> : <Icon name="character" size={18} />}</td>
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
                  {hasCrs ? <td data-encounter-cr={crs[key] ?? ""}>{crs[key] ?? ""}</td> : null}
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
                <tr className="encounter-placement-row" data-encounter-placement={key}>
                  <td colSpan={colSpan}>
                    <div className="encounter-placement-bar">
                      <span className="encounter-placement-label">Placement:</span>
                      {Array.from({ length: shownSlots }, (_, idx) => {
                        const spot = spots[idx];
                        if (spot) {
                          const canUnplace = editable && !fromBook;
                          return (
                            <button
                              key={idx}
                              type="button"
                              className={`encounter-spot placed${canUnplace ? " toggleable" : ""}`}
                              data-spot-placed="true"
                              title={
                                canUnplace
                                  ? `Placed on ${spot.mapName || "Map"} — click to unplace (turns back into a draggable token)`
                                  : `Placed on ${spot.mapName || "Map"} — unlock encounter to unplace or drag-reposition on the map`
                              }
                              onClick={() => {
                                if (canUnplace) {
                                  void act("unplace-spot", { row: key, index: idx });
                                } else {
                                  setStatus(`Placed on ${spot.mapName || "map"}. Click "Show on map" to view, or unlock/copy to campaign to edit placements.`);
                                }
                              }}
                            >
                              ✓
                            </button>
                          );
                        }
                        const canPlace = editable && !fromBook;
                        return (
                          <button
                            key={idx}
                            type="button"
                            className={`encounter-spot unplaced${canPlace ? " draggable" : ""}`}
                            data-spot-placed="false"
                            draggable={canPlace}
                            disabled={!canPlace}
                            title={
                              canPlace
                                ? `Not placed on a map — drag this token onto a map to place ${row.name}, or click to pick spots`
                                : "Not placed on a map yet — unlock or copy to campaign to drag-place on a map"
                            }
                            onDragStart={
                              canPlace
                                ? (event) => {
                                    event.dataTransfer.setData(
                                      ENCOUNTER_SPOT_DRAG,
                                      JSON.stringify({ encounterId: record.id, rowKey: key, name: String(row.name ?? "Creature") }),
                                    );
                                    event.dataTransfer.effectAllowed = "copy";
                                  }
                                : undefined
                            }
                            onClick={() => canPlace && pickSpots()}
                          >
                            {tok ? <img src={tok} alt={String(row.name ?? "")} loading="lazy" draggable={false} /> : "•"}
                          </button>
                        );
                      })}
                      {slotCount > shownSlots ? <small className="hint">+{slotCount - shownSlots} more</small> : null}
                    </div>
                  </td>
                </tr>
              </Fragment>
            );
          })}
        </tbody>
      </table>
      {editable ? (
        <DropZone label="encounter" accepts={isNpcDrop} onLink={(link) => void act("add-npc", { npc: linkRecord(link) })}>
          <span className="hint">Drop NPCs here (from the NPCs list or a Monster Manual). A count may be dice (1d4+1), rolled when added to the tracker.</span>
        </DropZone>
      ) : null}
      <div className="cc-inline">
        {placement?.map ? (
          <button
            type="button"
            className="primary"
            data-action="encounter-show-map"
            title={`Open ${placement.map.name} and jump directly to where these creatures are placed`}
            onClick={() => void showOnMap()}
          >
            <Icon name="map" size={14} /> Show on map
          </button>
        ) : null}
        <button
          type="button"
          data-action="encounter-run"
          title={placement?.map ? `Open ${placement.map.name} (if not open) and add these creatures to the Combat Tracker at their pre-placed squares` : "Add these creatures to the Combat Tracker"}
          onClick={() => void runEncounter()}
        >
          <Icon name="combat" size={14} /> Add to tracker
        </button>
        {editable || !allPlaced ? (
          <button type="button" data-action="encounter-place" title="Save where these creatures' tokens currently stand on the open map (or place saved spots)" onClick={() => void act("place")}>
            <Icon name="target" size={14} /> Place on this map
          </button>
        ) : null}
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
        <button type="button" data-action="encounter-end" title="Send this encounter's XP to the Party Sheet to award" onClick={() => void act("end")}>
          <Icon name="flag" size={14} /> End encounter
        </button>
        {hasRandomCounts ? (
          <button type="button" data-action="encounter-generate" title="Roll dice counts (like 1d4+2 or $PC) into a new fixed encounter" onClick={() => void act("generate")}>
            <Icon name="sparkle" size={14} /> Generate
          </button>
        ) : null}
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
