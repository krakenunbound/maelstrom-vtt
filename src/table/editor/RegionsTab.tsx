import { GM } from "../../ui/gmTitle";
import type { EditTool, RegionDraft, MapEditorProps } from "./editorTypes";

export function RegionsTab(props: MapEditorProps) {
  const { map, tool, setTool, regionDraft: draft, setRegionDraft: setDraft, actions, pickedTokens, selectedToken } = props;
  const triggerPayload = (id: string) => ({
    id,
    ...(pickedTokens && pickedTokens.length > 1 ? { tokenIds: pickedTokens } : {}),
    ...(selectedToken ? { fallbackTokenIds: [selectedToken] } : {}),
  });
  const regions = map.regions ?? [];
  const toolButton = (id: EditTool, icon: string, title: string) => (
    <button key={String(id)} type="button" className={tool === id ? "me-tool on" : "me-tool"} aria-pressed={tool === id} title={title} aria-label={title} data-edit-tool={id ?? "none"} onClick={() => setTool(tool === id ? null : id)}>
      {icon}
    </button>
  );
  return (
    <>
      <div className="me-tools">
        {toolButton("rect", "▭", "Draw a rectangular region: click two corners")}
        {toolButton("poly", "⬠", "Draw a polygon region: click corners, double-click or Enter to finish")}
        <span className="me-spacer" />
        <span className="hint">{regions.length} regions</span>
      </div>
      <div className="me-box">
        <p className="me-caption">Pick a region type below, choose ▭ or ⬠, and draw on the map. Traps and pits spring when a player token enters them.</p>
        <div className="me-grid2">
          <label>
            Kind
            <select value={draft.kind} onChange={(event) => setDraft({ ...draft, kind: event.target.value as RegionDraft["kind"] })} aria-label="Region kind" data-region-kind>
              <option value="trap">⚠ Trap</option>
              <option value="pit">🕳 Pit</option>
              <option value="difficult">🪨 Difficult terrain</option>
              <option value="teleport">✦ Teleport</option>
            </select>
          </label>
          <label>
            Name
            <input value={draft.name} placeholder="Spiked pit" onChange={(event) => setDraft({ ...draft, name: event.target.value })} aria-label="Region name" data-region-name />
          </label>
          {draft.kind === "trap" || draft.kind === "pit" ? (
            <>
              <label>
                Damage
                <input value={draft.damage} placeholder="2d6" onChange={(event) => setDraft({ ...draft, damage: event.target.value })} aria-label="Trap damage" />
              </label>
              <label>
                Damage type
                <input value={draft.damageType} placeholder="piercing" onChange={(event) => setDraft({ ...draft, damageType: event.target.value })} aria-label="Trap damage type" />
              </label>
              <label>
                Save ability
                <input value={draft.saveAttr} placeholder="dex" onChange={(event) => setDraft({ ...draft, saveAttr: event.target.value })} aria-label="Trap save ability" />
              </label>
              <label>
                Save DC
                <input type="number" min={1} max={40} value={draft.saveDc} placeholder="14" onChange={(event) => setDraft({ ...draft, saveDc: event.target.value })} aria-label="Trap save DC" />
              </label>
            </>
          ) : null}
          {draft.kind === "difficult" ? (
            <label>
              Movement cost
              <input type="number" min={1} max={5} value={draft.cost} onChange={(event) => setDraft({ ...draft, cost: Math.max(1, Math.min(5, Number(event.target.value) || 2)) })} aria-label="Difficult terrain cost" />
            </label>
          ) : null}
          {draft.kind === "teleport" ? (
            <>
              <label>
                Destination region name
                <input value={draft.to} placeholder="Exit pad" onChange={(event) => setDraft({ ...draft, to: event.target.value })} aria-label="Teleport destination" />
              </label>
              <label>
                Trigger
                <select value={draft.teleportTrigger} onChange={(event) => setDraft({ ...draft, teleportTrigger: event.target.value as RegionDraft["teleportTrigger"] })} aria-label="Teleport trigger">
                  <option value="enter">On step-in</option>
                  <option value="door-close">On door close</option>
                  <option value="manual">Manual DM trigger</option>
                </select>
              </label>
              <label>
                Scope
                <select value={draft.teleportScope} onChange={(event) => setDraft({ ...draft, teleportScope: event.target.value as RegionDraft["teleportScope"] })} aria-label="Teleport scope">
                  <option value="single">Single token</option>
                  <option value="region">Whole room</option>
                  <option value="nearby">Room + nearby party</option>
                </select>
              </label>
              <label>
                Rotate formation
                <select value={String(draft.teleportRotate)} onChange={(event) => setDraft({ ...draft, teleportRotate: Number(event.target.value) as RegionDraft["teleportRotate"] })} aria-label="Teleport rotation">
                  <option value="0">0° (none)</option>
                  <option value="90">90° CW</option>
                  <option value="180">180°</option>
                  <option value="270">270° CW</option>
                </select>
              </label>
              {draft.teleportScope === "nearby" ? (
                <label>
                  Nearby radius (ft)
                  <input type="number" min={5} max={120} step={5} value={draft.teleportRadius} onChange={(event) => setDraft({ ...draft, teleportRadius: Math.max(5, Math.min(120, Number(event.target.value) || 20)) })} aria-label="Teleport nearby radius" />
                </label>
              ) : null}
              <label title="Cut players' map to pure black for N seconds while tokens relocate & zoom in close (0 = instant)">
                Blackout (sec)
                <input type="number" min={0} max={10} step={0.5} value={draft.teleportBlackout} onChange={(event) => setDraft({ ...draft, teleportBlackout: Math.max(0, Math.min(10, Number(event.target.value) || 0)) })} aria-label="Teleport blackout seconds" />
              </label>
              <label className="me-check" title="No player notice or sound; keeps illusion hidden">
                <input type="checkbox" checked={draft.teleportSilent} onChange={(event) => setDraft({ ...draft, teleportSilent: event.target.checked })} /> Silent
              </label>
              <label className="me-check" title="Silently match destination door open/closed state to source door">
                <input type="checkbox" checked={draft.teleportSyncDoors} onChange={(event) => setDraft({ ...draft, teleportSyncDoors: event.target.checked })} /> Sync doors
              </label>
              <label className="me-check" title="Clear teleported players' explored fog so old corridors don't spoil the trick">
                <input type="checkbox" checked={draft.teleportClearFog} onChange={(event) => setDraft({ ...draft, teleportClearFog: event.target.checked })} /> Clear fog
              </label>
            </>
          ) : null}
        </div>
        <label className="me-row">
          GM note
          <input value={draft.note} placeholder="Optional note for you when triggered" onChange={(event) => setDraft({ ...draft, note: event.target.value })} aria-label="Region note" />
        </label>
      </div>
      <div className="me-layers" aria-label="Map regions">
        <div className="me-layer head">
          <b>REGIONS</b> <small className="hint">{GM("GM only")}</small>
        </div>
        {regions.length === 0 ? <p className="me-caption">No regions on this map yet.</p> : null}
        {regions.map((region) => (
          <div key={region.id} className="me-region-row" data-region-row={region.id}>
            <span className="me-layer-name">
              {region.kind === "trap" ? "⚠" : region.kind === "pit" ? "🕳" : region.kind === "difficult" ? "🪨" : region.kind === "interior" ? "🏠" : "✦"} {region.name}
            </span>
            <button type="button" onClick={() => actions.region?.("update", { id: region.id, patch: { on: !region.on } })} title={region.on ? "Active: click to disarm/disable" : "Disabled: click to arm"}>
              {region.on ? "Armed" : "Off"}
            </button>
            {region.kind === "teleport" ? (
              <button
                type="button"
                data-action="region-trigger"
                onClick={() => actions.region?.("trigger", triggerPayload(region.id))}
                title="Trigger teleport now (uses multi-selected tokens if any, else tokens inside region)"
              >
                ⚡ Trigger
              </button>
            ) : null}
            {region.kind === "trap" || region.kind === "pit" ? (
              <button type="button" onClick={() => actions.region?.("update", { id: region.id, patch: { revealed: !region.revealed } })} title="Toggle visibility to players">
                {region.revealed ? "Shown" : "Hidden"}
              </button>
            ) : null}
            <button type="button" data-action="region-remove" onClick={() => actions.region?.("remove", { id: region.id })} aria-label={`Remove ${region.name}`}>
              ×
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
