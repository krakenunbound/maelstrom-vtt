import { useEffect, useState } from "react";
import type { MapVfxProp, MapVfxPropKind } from "../../session/useSession";
import { GM } from "../../ui/gmTitle";
import type { MapEditorProps } from "./editorTypes";

const FX_LIST = ["rain", "storm", "snow", "blizzard", "fog", "clouds", "sandstorm", "embers", "ash", "leaves", "water"] as const;

const HAZARD_PRESETS: { kind: MapVfxPropKind; label: string; glyph: string; palette: string; cycle: boolean; radiusMul: number; spokes?: number; tip: string }[] = [
  { kind: "fire-wheel", label: "Fire Wheel", glyph: "☀", palette: "fire", cycle: false, radiusMul: 2.1, spokes: 4, tip: "Rotating hub with 2–8 blazing spokes of fire" },
  { kind: "flame-jet", label: "Wall Flame Jet", glyph: "🔥", palette: "fire", cycle: true, radiusMul: 1.9, tip: "Hallway flamethrower shooting out from a wall nozzle (continuous or pulsing)" },
  { kind: "spike-trap", label: "Spike Trap", glyph: "▲", palette: "steel", cycle: true, radiusMul: 1.15, tip: "Metallic floor or wall spikes snapping up from an iron grate" },
  { kind: "tesla-arc", label: "Electric Posts", glyph: "⚡", palette: "lightning", cycle: false, radiusMul: 1.4, tip: "Twin metal pylons with crackling forked electric arcs between them" },
  { kind: "saw-blade", label: "Saw Blade", glyph: "⚙", palette: "steel", cycle: false, radiusMul: 1.25, tip: "Spinning serrated steel trap blade with sparks" },
  { kind: "portal", label: "Arcane Portal", glyph: "◎", palette: "arcane", cycle: false, radiusMul: 1.45, tip: "Swirling dimensional rift with rotating rune circle" },
  { kind: "brazier", label: "Brazier Fire", glyph: "🕯", palette: "fire", cycle: false, radiusMul: 0.72, tip: "Crackling campfire or dungeon brazier with rising embers" },
  { kind: "steam-vent", label: "Steam / Poison", glyph: "💨", palette: "steam", cycle: true, radiusMul: 1.6, tip: "Pressurized steam or toxic poison gas jet" },
  { kind: "geyser", label: "Lava / Acid Pool", glyph: "🌋", palette: "fire", cycle: false, radiusMul: 1.2, tip: "Bubbling magma or caustic acid vent" },
  { kind: "rune-circle", label: "Rune Circle", glyph: "✦", palette: "radiant", cycle: false, radiusMul: 1.4, tip: "Slowly rotating magical summoning or ward sigil" },
];

const HAZARD_PALETTES = [
  ["fire", "Fire / Magma"],
  ["lightning", "Electric Cyan"],
  ["cold", "Frost Blue"],
  ["acid", "Acid Green"],
  ["poison", "Toxic Poison"],
  ["arcane", "Arcane Violet"],
  ["necrotic", "Necrotic Shadow"],
  ["radiant", "Radiant Gold"],
  ["steel", "Forged Steel"],
  ["steam", "Pressurized Steam"],
] as const;

// FG's FX tab: Weather FX layers + Placeable Animated Map Hazards & VFX MapEditorProps.
export function FxTab(props: MapEditorProps) {
  const { map, actions, selectedFx, setSelectedFx, selectedVfxProp = null, setSelectedVfxProp, tool, setTool, fxBrush, setFxBrush, viewCenter, gridScene } = props;
  const [sub, setSub] = useState<"weather" | "props">(() => ((map.vfxProps?.length ?? 0) > 0 && (map.fx?.length ?? 0) === 0 ? "props" : "weather"));
  const layers = map.fx ?? [];
  const vfxProps = map.vfxProps ?? [];
  const layer = layers.find((item) => item.id === selectedFx) ?? null;
  const activeProp: MapVfxProp | null = vfxProps.find((item) => item.id === selectedVfxProp) ?? vfxProps[0] ?? null;
  const interiorZones = (map.regions ?? []).filter((r) => r.kind === "interior" && r.on !== false && r.points.length >= 6);
  const [prevCount, setPrevCount] = useState(layers.length);
  const [prevPropCount, setPrevPropCount] = useState(vfxProps.length);
  // Auto-select the newly created FX layer whenever + adds one (so changing FX Type edits the new layer, not FX 1!).
  useEffect(() => {
    if (layers.length > prevCount && layers.length > 0) {
      setSelectedFx(layers[layers.length - 1].id);
    } else if (!selectedFx && layers.length > 0) {
      setSelectedFx(layers[layers.length - 1].id);
    }
    if (layers.length !== prevCount) setPrevCount(layers.length);
  }, [layers, prevCount, selectedFx, setSelectedFx]);
  useEffect(() => {
    if (vfxProps.length > prevPropCount && vfxProps.length > 0) {
      setSelectedVfxProp?.(vfxProps[vfxProps.length - 1].id);
    } else if (!selectedVfxProp && vfxProps.length > 0) {
      setSelectedVfxProp?.(vfxProps[0].id);
    }
    if (vfxProps.length !== prevPropCount) setPrevPropCount(vfxProps.length);
  }, [vfxProps, prevPropCount, selectedVfxProp, setSelectedVfxProp]);
  const set = (patch: Record<string, unknown>) => layer && actions.fx("update", { id: layer.id, patch });
  const setProp = (patch: Partial<MapVfxProp>) => activeProp && actions.fx("prop-update", { id: activeProp.id, patch });
  const placeHazard = (preset: (typeof HAZARD_PRESETS)[number]) => {
    const c = viewCenter() ?? { x: 400, y: 400 };
    const gs = Math.max(40, gridScene.size || 70);
    const radius = Math.round(gs * preset.radiusMul);
    // Spawn slightly left of center so the newly placed hazard and its gold drag handle
    // are immediately visible beside the floating Map Editor drawer (never hidden under it).
    const idx = vfxProps.length;
    const ox = Math.round(c.x - gs * 2.2 + ((idx % 3) - 1) * gs * 0.55);
    const oy = Math.round(c.y + ((Math.floor(idx / 3) % 3) - 1) * gs * 0.55);
    actions.fx("prop-add", {
      prop: {
        name: `${preset.label} ${idx + 1}`,
        kind: preset.kind,
        x: ox,
        y: oy,
        ...(preset.kind === "tesla-arc" ? { x2: Math.round(ox + gs * 2.4), y2: oy } : {}),
        radius,
        angle: 0,
        speed: 1,
        spokes: preset.spokes ?? 4,
        cycle: preset.cycle,
        cycleSeconds: 4,
        phase: 0,
        palette: preset.palette,
        active: true,
        players: true,
      },
    });
    setSub("props");
  };
  const slider = (key: "amount" | "intensity" | "speed", label: string) =>
    layer ? (
      <label className="me-slider">
        {label}
        <input type="range" min={0} max={100} value={Math.round(layer[key] * 100)} onChange={(event) => set({ [key]: Number(event.target.value) / 100 })} aria-label={`FX ${label}`} />
        <span>{Math.round(layer[key] * 100)}</span>
      </label>
    ) : null;
  return (
    <>
      <div className="me-row" style={{ gap: 6, marginBottom: 6 }}>
        <button type="button" className={sub === "weather" ? "me-tool on" : "me-tool"} style={{ flex: 1, width: "auto", padding: "4px 8px", fontSize: 11.5 }} data-fx-sub="weather" onClick={() => setSub("weather")}>
          Weather FX ({layers.length})
        </button>
        <button type="button" className={sub === "props" ? "me-tool on" : "me-tool"} style={{ flex: 1, width: "auto", padding: "4px 8px", fontSize: 11.5 }} data-fx-sub="props" onClick={() => setSub("props")}>
          Hazards &amp; MapEditorProps ({vfxProps.length})
        </button>
      </div>
      {sub === "props" ? (
        <>
          <div className="me-box">
            <p className="me-caption" style={{ marginTop: 0 }}>Click a hazard to place it at the center of your map view, then drag its gold handle directly on the map (Electric Posts have two draggable post handles!).</p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 5, marginBottom: 8 }}>
              {HAZARD_PRESETS.map((preset) => (
                <button
                  key={preset.kind}
                  type="button"
                  className="ghost"
                  style={{ fontSize: 11.5, padding: "5px 6px", textAlign: "left", justifyContent: "flex-start" }}
                  title={preset.tip}
                  data-place-hazard={preset.kind}
                  onClick={() => placeHazard(preset)}
                >
                  {preset.glyph} {preset.label}
                </button>
              ))}
            </div>
            {activeProp ? (
              <>
                <label className="me-row">
                  Name
                  <input value={activeProp.name} onChange={(e) => setProp({ name: e.target.value })} aria-label="Hazard name" />
                </label>
                <label className="me-row">
                  Element / Look
                  <select value={activeProp.palette} onChange={(e) => setProp({ palette: e.target.value })} aria-label="Hazard palette">
                    {HAZARD_PALETTES.map(([id, label]) => (
                      <option key={id} value={id}>{label}</option>
                    ))}
                  </select>
                </label>
                <label className="me-slider">
                  Size
                  <input type="range" min={30} max={700} step={5} value={activeProp.radius} onChange={(e) => setProp({ radius: Number(e.target.value) })} aria-label="Hazard size" />
                  <span>{activeProp.radius}px</span>
                </label>
                {activeProp.kind !== "tesla-arc" && activeProp.kind !== "brazier" && activeProp.kind !== "geyser" ? (
                  <label className="me-slider">
                    Angle
                    <input type="range" min={0} max={359} value={activeProp.angle} onChange={(e) => setProp({ angle: Number(e.target.value) })} aria-label="Hazard angle" />
                    <span>{activeProp.angle}°</span>
                  </label>
                ) : null}
                <label className="me-slider">
                  Speed
                  <input type="range" min={10} max={300} step={10} value={Math.round(activeProp.speed * 100)} onChange={(e) => setProp({ speed: Number(e.target.value) / 100 })} aria-label="Hazard speed" />
                  <span>{activeProp.speed.toFixed(1)}×</span>
                </label>
                {activeProp.kind === "fire-wheel" ? (
                  <label className="me-row">
                    Spokes
                    <select value={activeProp.spokes} onChange={(e) => setProp({ spokes: Number(e.target.value) })} aria-label="Fire wheel spokes">
                      {[2, 3, 4, 6, 8].map((n) => (
                        <option key={n} value={n}>{n} spokes</option>
                      ))}
                    </select>
                  </label>
                ) : null}
                <div className="me-row">
                  <label title="Toggle between running continuously or firing in periodic on/off bursts">
                    <input type="checkbox" checked={activeProp.cycle} onChange={(e) => setProp({ cycle: e.target.checked })} /> Cycle on/off
                  </label>
                  <label title="Arm or disarm this hazard live during play">
                    <input type="checkbox" checked={activeProp.active} onChange={(e) => setProp({ active: e.target.checked })} /> Active
                  </label>
                  <label title="Uncheck to hide a secret trap until you reveal it">
                    <input type="checkbox" checked={activeProp.players} onChange={(e) => setProp({ players: e.target.checked })} /> Players see
                  </label>
                </div>
                {activeProp.cycle ? (
                  <>
                    <label className="me-slider">
                      Cycle
                      <input type="range" min={15} max={150} step={5} value={Math.round(activeProp.cycleSeconds * 10)} onChange={(e) => setProp({ cycleSeconds: Number(e.target.value) / 10 })} aria-label="Cycle seconds" />
                      <span>{activeProp.cycleSeconds.toFixed(1)}s</span>
                    </label>
                    <label className="me-slider" title="Offset timing so corridor flame jets or spike traps fire in staggered alternating waves">
                      Phase
                      <input type="range" min={0} max={100} step={5} value={Math.round(activeProp.phase * 100)} onChange={(e) => setProp({ phase: Number(e.target.value) / 100 })} aria-label="Cycle phase" />
                      <span>{Math.round(activeProp.phase * 100)}%</span>
                    </label>
                  </>
                ) : null}
                <div className="me-row">
                  <button
                    type="button"
                    onClick={() =>
                      actions.fx("prop-add", {
                        prop: { ...activeProp, id: undefined, name: `${activeProp.name} (Copy)`, x: activeProp.x + 50, y: activeProp.y + 50, ...(activeProp.x2 !== undefined ? { x2: activeProp.x2 + 50, y2: (activeProp.y2 ?? activeProp.y) + 50 } : {}) },
                      })
                    }
                  >
                    Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      actions.fx("prop-remove", { id: activeProp.id });
                      setSelectedVfxProp?.(null);
                    }}
                  >
                    Delete
                  </button>
                </div>
              </>
            ) : null}
          </div>
          <div className="me-layers" aria-label="Animated hazards">
            <div className="me-layer head">
              <b>PLACED HAZARDS &amp; PROPS</b>
            </div>
            {vfxProps.map((item) => (
              <button
                key={item.id}
                type="button"
                className={item.id === activeProp?.id ? "me-layer-row on" : "me-layer-row"}
                data-vfx-prop-row={item.id}
                onClick={() => setSelectedVfxProp?.(item.id)}
              >
                {HAZARD_PRESETS.find((p) => p.kind === item.kind)?.glyph ?? "✦"} {item.name || item.kind}{" "}
                <small className="hint">{item.active ? (item.cycle ? `${item.cycleSeconds}s cycle` : "on") : "paused"}{item.players ? "" : GM(" · GM only")}</small>
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="me-tools">
        <button type="button" className="me-tool" title="New FX layer (rain)" aria-label="New FX layer" data-action="fx-add" onClick={() => actions.fx("add", { fx: { type: "rain", name: `FX ${layers.length + 1}` } })}>
          ✚
        </button>
        {layer
          ? ([
              ["rect", "▭", "Paint an area: a rectangle, click two corners"],
              ["poly", "⬠", "Paint an area: a shape, click its corners, double-click to close"],
              ["free", "🖌", "Paint an area with the brush: drag along a river, round a pond"],
            ] as const).map(([id, glyph, title]) => (
              <button key={id} type="button" className={tool === id ? "me-tool on" : "me-tool"} aria-pressed={tool === id} title={title} aria-label={title} data-edit-tool={`fx-${id}`} onClick={() => setTool(tool === id ? null : id)}>
                {glyph}
              </button>
            ))
          : null}
      </div>
      <div className="me-box">
        {layer ? (
          <>
            <label className="me-row">
              FX Type
              <select value={layer.type} onChange={(event) => set({ type: event.target.value })} aria-label="FX type">
                {FX_LIST.map((type) => (
                  <option key={type} value={type}>
                    {type[0].toUpperCase() + type.slice(1)}
                  </option>
                ))}
              </select>
            </label>
            {slider("amount", "Amount")}
            {slider("intensity", "Intensity")}
            {slider("speed", "Speed")}
            <label className="me-slider">
              Direction
              <input type="range" min={0} max={359} value={layer.direction} onChange={(event) => set({ direction: Number(event.target.value) })} aria-label="FX direction" />
              <span>{layer.direction}°</span>
            </label>
            <div className="me-row">
              <label>
                <input
                  type="checkbox"
                  checked={layer.mask.use}
                  onChange={(event) => {
                    const on = event.target.checked;
                    set({ mask: { use: on } });
                    if (on && !layer.mask.polygons.length && !layer.mask.strokes?.length && !tool) setTool("free");
                  }}
                />{" "}
                Use mask
              </label>
              <select value={layer.mask.mode} onChange={(event) => set({ mask: { mode: event.target.value } })} aria-label="FX mask mode">
                <option value="inside">Only inside</option>
                <option value="outside">Everywhere but inside</option>
              </select>
              <button type="button" data-action="fx-clear-mask" onClick={() => set({ mask: { use: false, polygons: [], strokes: [] } })} disabled={!layer.mask.polygons.length && !layer.mask.strokes?.length}>
                Clear mask
              </button>
            </div>
            {interiorZones.length > 0 ? (
              <div className="me-row">
                <button
                  type="button"
                  data-action="fx-copy-interiors"
                  title="Copy your Interior / Roof Zones from the Lights tab into this weather mask (keeps weather outside buildings)"
                  onClick={() =>
                    set({
                      mask: {
                        use: true,
                        mode: "outside",
                        polygons: interiorZones.map((z) => z.points),
                        strokes: [],
                      },
                    })
                  }
                >
                  Use Interior zones ({interiorZones.length})
                </button>
              </div>
            ) : null}
            <label className="me-slider">
              Brush
              <input type="range" min={10} max={400} step={5} value={fxBrush} onChange={(event) => setFxBrush(Number(event.target.value))} aria-label="FX brush width" />
              <span>{fxBrush}px</span>
            </label>
            <label className="me-slider">
              Soft edge
              <input type="range" min={0} max={120} step={2} value={layer.mask.soft ?? 12} onChange={(event) => set({ mask: { soft: Number(event.target.value) } })} aria-label="FX mask soft edge" />
              <span>{layer.mask.soft ?? 12}px</span>
            </label>
            {(() => {
              const areas = [...layer.mask.polygons.map((points) => (points.length === 8 && points[1] === points[3] && points[2] === points[4] && points[5] === points[7] && points[6] === points[0] ? "Rectangle" : `Shape (${points.length / 2} corners)`)), ...(layer.mask.strokes ?? []).map((item) => `Brush (${item.width}px)`)];
              return (
                <div className="me-areas" aria-label="Painted areas">
                  {areas.length === 0 ? <p className="me-caption">No areas yet: paint where the effect shows (or, with Everywhere but inside, where it does not) with the tools above.</p> : null}
                  {areas.map((label, index) => (
                    <div key={index} className="me-area-row" data-fx-area={index}>
                      <span>
                        {index + 1}. {label}
                      </span>
                      <button
                        type="button"
                        title="Remove this area"
                        aria-label={`Remove area ${index + 1}`}
                        onClick={() => {
                          const polygons = [...layer.mask.polygons];
                          const strokes = [...(layer.mask.strokes ?? [])];
                          if (index < polygons.length) polygons.splice(index, 1);
                          else strokes.splice(index - polygons.length, 1);
                          set({ mask: { use: polygons.length + strokes.length > 0 && layer.mask.use, polygons, strokes } });
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              );
            })()}
            <div className="me-row">
              <label>
                <input type="checkbox" checked={layer.players} onChange={(event) => set({ players: event.target.checked })} /> Players see it
              </label>
              <label>
                <input type="checkbox" checked={layer.shown} onChange={(event) => set({ shown: event.target.checked })} /> Shown
              </label>
              <button type="button" onClick={() => {
                actions.fx("remove", { id: layer.id });
                setSelectedFx(null);
              }}>
                Delete
              </button>
            </div>
          </>
        ) : (
          <p className="me-caption">Add an FX layer, or pick one below. Several can run at once: water in a river, rain everywhere but under a roof.</p>
        )}
      </div>
      <div className="me-layers" aria-label="FX layers">
        <div className="me-layer head">
          <b>FX LAYERS</b>
        </div>
        {layers.map((item) => (
          <button key={item.id} type="button" className={item.id === selectedFx ? "me-layer-row on" : "me-layer-row"} data-fx={item.id} onClick={() => setSelectedFx(item.id)}>
            ƒx {item.name || item.type} <small className="hint">{item.type}{item.mask.use ? ` · ${item.mask.polygons.length + (item.mask.strokes?.length ?? 0)} areas, ${item.mask.mode}` : ""}{item.players ? "" : GM(" · GM only")}</small>
          </button>
        ))}
      </div>
        </>
      )}
    </>
  );
}
