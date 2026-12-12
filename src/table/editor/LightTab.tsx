import { LIGHT_PRESETS } from "../../../shared/map/geometry.mjs";
import { clockLighting } from "../../../shared/map/lighting.mjs";
import type { MapEditorProps } from "./editorTypes";
import { editorToolButton } from "./toolButton";

export function LightTab(props: MapEditorProps) {
  const { map, actions } = props;
  const toolButton = editorToolButton(props);
  const light = props.selectedLight ? map.sceneLights.find((item) => item.id === props.selectedLight) ?? null : null;
  return (
    <>
      <div className="me-tools">
        {toolButton("light", "✚", "Place a light: click the map (with the preset below)")}
        {toolButton("select", "⬚", "Select a light: click its handle; drag to move")}
        <span className="me-sep" />
        {toolButton("rect", "▭", "Draw an Interior / Roof shadow zone (rectangle): keeps indoors dark while sunlight pours through exterior windows & open doors")}
        {toolButton("poly", "⬠", "Draw an Interior / Roof shadow zone (polygon): click building corners, double-click or Enter to finish")}
      </div>
      {(() => {
        const clockLight = Boolean(map.settings?.clockLight);
        const clockInfo = props.calendar ? clockLighting(props.calendar.hour, props.calendar.minute) : null;
        const clockText = props.calendar && clockInfo
          ? `${String(props.calendar.hour).padStart(2, "0")}:${String(props.calendar.minute).padStart(2, "0")} · ${clockInfo.phase}`
          : null;
        return (
          <div className="me-box me-ambient" data-ambient-light>
            <div className="me-layer head me-box-head">
              <b>AMBIENT LIGHT</b>
              {clockLight && clockText ? <small className="hint">{clockText}</small> : <small className="hint">{Math.round(map.darkness * 100)}% dark</small>}
            </div>
            <label className="me-ambient-clock">
              <input
                type="checkbox"
                checked={clockLight}
                onChange={(event) => actions.updateSettings({ clockLight: event.target.checked })}
              />
              <span>
                Sync to game clock{clockText ? ` (${clockText})` : ""}
              </span>
            </label>
            <div className="me-ambient-presets" role="group" aria-label="Ambient light presets">
              {(
                [
                  ["Day", 0],
                  ["Dusk", 0.45],
                  ["Night", 0.85],
                  ["Pitch black", 1],
                ] as const
              ).map(([label, value]) => (
                <button
                  key={label}
                  type="button"
                  className={!clockLight && Math.abs(map.darkness - value) < 0.05 ? "on" : ""}
                  onClick={() => actions.updateSettings({ clockLight: false, darkness: value })}
                >
                  {label}
                </button>
              ))}
            </div>
            <label className="me-slider">
              Darkness
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={map.darkness}
                onChange={(event) => actions.updateSettings({ clockLight: false, darkness: Number(event.target.value) })}
                aria-label="Outdoor ambient darkness"
              />
              <span>{Math.round(map.darkness * 100)}%</span>
            </label>
          </div>
        );
      })()}
      <div className="me-box">
        <div className="me-layer head me-box-head">
          <b>PLACED LIGHTS</b> <small className="hint">{map.sceneLights.length}</small>
        </div>
        <div className="me-row">
          <label className="me-grow">
            Preset
            <select value={props.lightPreset} onChange={(event) => props.setLightPreset(event.target.value)} aria-label="Light preset">
              {Object.entries(LIGHT_PRESETS).map(([key, preset]) => (
                <option key={key} value={key}>
                  {(preset as { name: string }).name}
                </option>
              ))}
            </select>
          </label>
          {props.setLightStartOff ? (
            <label title="Place new lights turned off (e.g. unlit mine wall sconces you can click to light during play)">
              <input type="checkbox" checked={Boolean(props.lightStartOff)} onChange={(event) => props.setLightStartOff?.(event.target.checked)} /> Start off
            </label>
          ) : null}
        </div>
        {map.sceneLights.length > 0 ? (
          <div className="me-light-list" aria-label="Placed lights">
            {map.sceneLights.map((item, idx) => {
              const presetName = item.preset && LIGHT_PRESETS[item.preset as keyof typeof LIGHT_PRESETS]?.name;
              const title = item.name || presetName || (item.animation === "sweep" ? "Lighthouse beam" : item.darkness ? "Darkness" : "Light");
              const selectedNow = item.id === props.selectedLight;
              const animTag = item.animation && item.animation !== "none" ? ` · ${item.animation === "sweep" ? "Sweep" : item.animation}` : "";
              return (
                <div key={item.id} className={selectedNow ? "me-light-row selected" : "me-light-row"} data-light-row={item.id}>
                  <button
                    type="button"
                    className={item.on ? "me-bulb on" : "me-bulb off"}
                    data-action="light-toggle"
                    aria-pressed={item.on}
                    title={item.on ? `Turn off ${title}` : `Turn on ${title}`}
                    aria-label={item.on ? `Turn off ${title}` : `Turn on ${title}`}
                    onClick={() => actions.updateLight(item.id, { on: !item.on })}
                  >
                    <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true">
                      <path d="M10 2.5a5 5 0 0 0-3 9c.6.5 1 1.2 1 2h4c0-.8.4-1.5 1-2a5 5 0 0 0-3-9Z" fill={item.on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
                      <path d="M8.2 15.8h3.6M8.8 18h2.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="me-light-pick"
                    title={`Select and center on ${idx + 1}. ${title}`}
                    onClick={() => {
                      props.setSelectedLight?.(item.id);
                      props.focusLight?.(item);
                    }}
                  >
                    <span className="me-light-swatch" style={{ background: item.on ? item.color : "#4c5360" }} />
                    <span className="me-light-info">
                      <strong>
                        {idx + 1}. {title}
                      </strong>
                      <small>
                        {item.bright}/{item.dim} ft{animTag}
                        {item.on ? "" : " · Off"}
                        {item.hidden ? " · Hidden" : ""}
                      </small>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="me-light-btn"
                    data-action="light-edit"
                    title={`Edit ${title}`}
                    aria-label={`Edit ${title}`}
                    onClick={() => {
                      props.setSelectedLight?.(item.id);
                      props.focusLight?.(item);
                    }}
                  >
                    ✎
                  </button>
                  <button
                    type="button"
                    className="me-light-btn danger"
                    data-action="light-delete"
                    title={`Delete ${title}`}
                    aria-label={`Delete ${title}`}
                    onClick={() => {
                      actions.removeLight(item.id);
                      if (selectedNow) props.setSelectedLight?.(null);
                    }}
                  >
                    🗑
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="me-caption">Pick a preset above and click the map with ✚ to place a light, or trace an Interior / Roof shadow zone with ▭ / ⬠.</p>
        )}
        {light ? (
          <div className="me-light-editor" data-selected-light={light.id}>
            <div className="me-layer head me-box-head">
              <b>EDIT LIGHT</b>
              <button type="button" className={light.on ? "me-bulb-pill on" : "me-bulb-pill off"} onClick={() => actions.updateLight(light.id, { on: !light.on })}>
                💡 {light.on ? "Lit" : "Off"}
              </button>
            </div>
            <div className="me-grid2">
              <label>
                Name
                <input value={light.name ?? ""} placeholder={light.preset ? LIGHT_PRESETS[light.preset as keyof typeof LIGHT_PRESETS]?.name ?? "Light" : "Light"} onChange={(event) => actions.updateLight(light.id, { name: event.target.value })} aria-label="Light name" />
              </label>
              <label>
                Apply preset
                <select
                  value={light.preset ?? ""}
                  onChange={(event) => {
                    const key = event.target.value as keyof typeof LIGHT_PRESETS;
                    const p = LIGHT_PRESETS[key] as { name: string; bright: number; dim: number; color: string; intensity?: number; falloff?: number; dimFalloff?: number; angle?: number; animation?: string; speed?: number } | undefined;
                    if (!p) return;
                    actions.updateLight(light.id, {
                      preset: key,
                      name: p.name,
                      bright: p.bright * 5,
                      dim: p.dim * 5,
                      color: p.color,
                      intensity: p.intensity ?? 62,
                      falloff: p.falloff ?? 60,
                      dimFalloff: p.dimFalloff ?? 65,
                      angle: p.angle ?? 360,
                      animation: p.animation ?? "none",
                      speed: p.speed ?? 0.5,
                    });
                  }}
                  aria-label="Apply light preset"
                >
                  <option value="">Custom</option>
                  {Object.entries(LIGHT_PRESETS).map(([key, preset]) => (
                    <option key={key} value={key}>
                      {(preset as { name: string }).name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Bright (ft)
                <input type="number" min={0} step={5} value={light.bright} onChange={(event) => actions.updateLight(light.id, { bright: Math.max(0, Number(event.target.value) || 0) })} aria-label="Bright radius" />
              </label>
              <label>
                Dim (ft)
                <input type="number" min={0} step={5} value={light.dim} onChange={(event) => actions.updateLight(light.id, { dim: Math.max(0, Number(event.target.value) || 0) })} aria-label="Dim radius" />
              </label>
              <label>
                Colour
                <input type="color" value={light.color.slice(0, 7)} onChange={(event) => actions.updateLight(light.id, { color: event.target.value })} aria-label="Light colour" />
              </label>
              <label>
                Animation
                <select
                  value={light.animation ?? "none"}
                  onChange={(event) => {
                    const next = event.target.value;
                    actions.updateLight(light.id, {
                      animation: next,
                      ...(next === "sweep" && (light.angle ?? 360) >= 360 ? { angle: 35 } : {}),
                    });
                  }}
                  aria-label="Light animation"
                >
                  <option value="none">None</option>
                  <option value="flicker">Flicker (flame)</option>
                  <option value="torch">Torch</option>
                  <option value="pulse">Pulse</option>
                  <option value="flash">Flash</option>
                  <option value="strobe">Strobe</option>
                  <option value="sweep">Lighthouse sweep (rotating)</option>
                  <option value="wave">Wave</option>
                  <option value="ghost">Ghost</option>
                  <option value="twinkle">Twinkle</option>
                  <option value="chroma">Chroma</option>
                </select>
              </label>
              <label>
                Beam angle (°)
                <input type="number" min={1} max={360} value={light.angle ?? 360} onChange={(event) => actions.updateLight(light.id, { angle: Math.min(360, Math.max(1, Number(event.target.value) || 360)) })} aria-label="Light angle" />
              </label>
              <label>
                Rotation (°)
                <input type="number" min={0} max={359} value={light.rotation ?? 0} onChange={(event) => actions.updateLight(light.id, { rotation: ((Number(event.target.value) || 0) % 360 + 360) % 360 })} aria-label="Light rotation" />
              </label>
            </div>
            <label className="me-slider">
              Brightness
              <input type="range" min={0} max={100} step={5} value={light.intensity ?? 62} onChange={(event) => actions.updateLight(light.id, { intensity: Number(event.target.value) })} aria-label="Light brightness" />
              <span>{light.intensity ?? 62}%</span>
            </label>
            <label className="me-slider">
              Bright falloff
              <input type="range" min={0} max={100} step={5} value={light.falloff ?? 60} onChange={(event) => actions.updateLight(light.id, { falloff: Number(event.target.value) })} aria-label="Bright falloff" />
              <span>{light.falloff ?? 60}%</span>
            </label>
            <label className="me-slider">
              Dim falloff
              <input type="range" min={0} max={100} step={5} value={light.dimFalloff ?? 65} onChange={(event) => actions.updateLight(light.id, { dimFalloff: Number(event.target.value) })} aria-label="Dim falloff" />
              <span>{light.dimFalloff ?? 65}%</span>
            </label>
            {light.animation && light.animation !== "none" ? (
              <label className="me-slider">
                {light.animation === "sweep" ? "Spin speed" : "Speed"}
                <input type="range" min={0} max={1} step={0.05} value={light.speed ?? 0.5} onChange={(event) => actions.updateLight(light.id, { speed: Number(event.target.value) })} aria-label="Light speed" />
                <span>{light.animation === "sweep" ? `${Math.round(26 - 24 * (light.speed ?? 0.35))}s` : `${Math.round((light.speed ?? 0.5) * 100)}%`}</span>
              </label>
            ) : null}
            <div className="me-row">
              <label>
                <input type="checkbox" checked={light.on} onChange={(event) => actions.updateLight(light.id, { on: event.target.checked })} /> On
              </label>
              <label>
                <input type="checkbox" checked={light.hidden} onChange={(event) => actions.updateLight(light.id, { hidden: event.target.checked })} /> Hidden
              </label>
              <label title="Inverse light: creates magical darkness">
                <input type="checkbox" checked={Boolean(light.darkness)} onChange={(event) => actions.updateLight(light.id, { darkness: event.target.checked })} /> Darkness
              </label>
              <button
                type="button"
                className="me-spacer-btn"
                onClick={() => {
                  actions.removeLight(light.id);
                  props.setSelectedLight?.(null);
                }}
              >
                Delete
              </button>
            </div>
          </div>
        ) : null}
      </div>
      {(() => {
        const interiors = (map.regions ?? []).filter((r) => r.kind === "interior");
        return (
          <div className="me-box me-interiors" data-interior-zones={interiors.length}>
            <div className="me-layer head me-box-head">
              <b>INTERIOR / ROOF ZONES</b> <small className="hint">{interiors.length}</small>
            </div>
            {interiors.length === 0 ? (
              <p className="me-caption">Trace a building's outline with ▭ or ⬠: outdoors keeps full daylight (or game-clock lighting), indoors stays dark, and exterior windows & open doors automatically cast sunbeams inside.</p>
            ) : (
              interiors.map((zone) => (
                <div key={zone.id} className="me-interior-item" data-interior-zone={zone.id}>
                  <div className="me-region-row">
                    <span className="me-layer-name">🏠 {zone.name}</span>
                    <button type="button" onClick={() => actions.region?.("update", { id: zone.id, patch: { on: !zone.on } })}>
                      {zone.on ? "On" : "Off"}
                    </button>
                    <button type="button" data-action="region-remove" onClick={() => actions.region?.("remove", { id: zone.id })} aria-label={`Remove ${zone.name}`}>
                      ×
                    </button>
                  </div>
                  <label className="me-slider">
                    Interior dark
                    <input type="range" min={0} max={1} step={0.05} value={zone.darkness ?? 0.92} onChange={(event) => actions.region?.("update", { id: zone.id, patch: { darkness: Number(event.target.value) } })} aria-label={`${zone.name} interior darkness`} />
                    <span>{Math.round((zone.darkness ?? 0.92) * 100)}%</span>
                  </label>
                  <div className="me-grid2">
                    <label>
                      <input type="checkbox" checked={zone.windowLight !== false} onChange={(event) => actions.region?.("update", { id: zone.id, patch: { windowLight: event.target.checked } })} /> Window sunlight
                    </label>
                    <label>
                      Reach (ft)
                      <input type="number" min={5} max={100} step={5} value={zone.windowReach ?? 20} onChange={(event) => actions.region?.("update", { id: zone.id, patch: { windowReach: Math.max(5, Math.min(100, Number(event.target.value) || 20)) } })} aria-label="Window sunlight reach" />
                    </label>
                  </div>
                </div>
              ))
            )}
          </div>
        );
      })()}
      <div className="me-foot">
        <span className="hint">{map.sceneLights.length} lights</span>
      </div>
    </>
  );
}
