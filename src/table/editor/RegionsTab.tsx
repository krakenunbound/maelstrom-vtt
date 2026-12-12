import { GM } from "../../ui/gmTitle";
import type { EditTool, RegionDraft, MapEditorProps } from "./editorTypes";

export function RegionsTab(props: MapEditorProps) {
  const { map, tool, setTool, regionDraft: draft, setRegionDraft: setDraft, actions } = props;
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
            <label>
              Destination region name
              <input value={draft.to} placeholder="Exit pad" onChange={(event) => setDraft({ ...draft, to: event.target.value })} aria-label="Teleport destination" />
            </label>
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
