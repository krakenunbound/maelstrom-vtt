import { askConfirm } from "../ui/Ask";
import type { CalendarView, TableMap } from "../session/useSession";
import { WEATHER_TYPES, type WeatherType } from "./weatherTypes";
import { clockLighting } from "../../shared/map/lighting.mjs";

export type SceneSettingsPatch = {
  darkness?: number | null;
  clockLight?: boolean;
  playerDrawing?: boolean | null;
  grid?: { show?: boolean; alpha?: number | null; color?: string | null; type?: "square" | "hexrow" | "hexcol" | "none" | null; size?: number | null; sizeY?: number | null; offsetX?: number | null; offsetY?: number | null; distance?: number | null; units?: string | null; style?: string; thickness?: number };
  weather?: { type?: WeatherType; intensity?: number; direction?: number };
  diagonal?: string | null;
};

// FG's lighting presets for an image, as darkness levels.
const LIGHTING = [
  { label: "Day", value: 0 },
  { label: "Dusk", value: 0.3 },
  { label: "Night", value: 0.75 },
  { label: "Pitch black", value: 1 },
];

// The GM's map settings: lighting, line of sight, movement, grid, weather.
export function SceneSettings({
  map,
  calendar,
  gridDefaults,
  onSettings,
  onSight,
  onLocked,
  onResetExplored,
  onClose,
  children,
}: {
  children?: import("react").ReactNode;
  map: TableMap;
  calendar?: CalendarView | null;
  gridDefaults: { alpha: number; color: string };
  onSettings: (patch: SceneSettingsPatch) => void;
  onSight: (on: boolean) => void;
  onLocked: (on: boolean) => void;
  onResetExplored?: (player: string) => void;
  onClose: () => void;
}) {
  const grid = map.settings.grid;
  const clockInfo = calendar ? clockLighting(calendar.hour, calendar.minute) : null;
  const clockTime = calendar ? `${String(calendar.hour).padStart(2, "0")}:${String(calendar.minute).padStart(2, "0")}` : "";
  // The players with tokens here, whose explored areas (fog of war) can be forgotten.
  const players = [...new Set(map.tokens.map((token) => token.owner).filter((owner) => owner && !owner.startsWith("@")))];
  const weather = map.settings.weather;
  return (
    <aside className="scene-settings" aria-label="Scene settings" onPointerDown={(event) => event.stopPropagation()}>
      <header>
        <h2>Scene</h2>
        <button type="button" onClick={onClose} aria-label="Close scene settings">
          ×
        </button>
      </header>

      <fieldset>
        <legend>Lighting</legend>
        <label className="check" data-setting="clock-light">
          <input type="checkbox" checked={Boolean(map.settings.clockLight)} onChange={(event) => onSettings({ clockLight: event.target.checked })} />
          Sync outdoor light to game clock{clockInfo ? ` (${clockTime} · ${clockInfo.phase})` : ""}
        </label>
        <div className="segmented">
          {LIGHTING.map((preset) => (
            <button key={preset.label} type="button" aria-pressed={!map.settings.clockLight && Math.abs(map.darkness - preset.value) < 0.01} onClick={() => onSettings({ darkness: preset.value, clockLight: false })}>
              {preset.label}
            </button>
          ))}
        </div>
        <label>
          Outdoor darkness {Math.round(map.darkness * 100)}%
          <input type="range" min={0} max={1} step={0.05} value={map.darkness} onChange={(event) => onSettings({ darkness: Number(event.target.value), clockLight: false })} />
        </label>
        <p className="hint">From 50% players see only lit places and what their darkvision reaches. To keep a building dark inside during the day while sunlight spills through windows, draw an Interior Zone in Map Editor → Lights.</p>
        {map.settings.darkness != null || map.settings.clockLight ? (
          <button type="button" className="link" onClick={() => onSettings({ darkness: null, clockLight: false })}>
            Use the adventure's own lighting
          </button>
        ) : null}
      </fieldset>

      <fieldset>
        <legend>Players</legend>
        <label className="check">
          <input type="checkbox" checked={map.sight} onChange={(event) => onSight(event.target.checked)} />
          Line of sight (map stays black until tokens are placed)
        </label>
        <label className="check">
          <input type="checkbox" data-setting="reveal-map" checked={!map.sight} onChange={(event) => onSight(!event.target.checked)} />
          Reveal whole map to players
        </label>
        <label className="check">
          <input type="checkbox" checked={!map.locked} onChange={(event) => onLocked(!event.target.checked)} />
          Players move their tokens at will
        </label>
        <label className="check">
          <input type="checkbox" data-setting="player-drawing" checked={map.settings.playerDrawing !== false} onChange={(event) => onSettings({ playerDrawing: event.target.checked })} />
          Players may draw on the map
        </label>
        {onResetExplored ? (
          <label>
            Reset explored
            <select
              aria-label="Reset explored"
              data-setting="reset-explored"
              value="-"
              title="Forget what a player has explored of this map (the dim areas they have seen), or everyone"
              onChange={(event) => {
                const who = event.target.value;
                if (who !== "-") void askConfirm(who ? `Forget what ${who} has explored of this map?` : "Forget what every player has explored of this map?", { ok: "Forget it", danger: true }).then((ok) => { if (ok) void onResetExplored(who); });
              }}
            >
              <option value="-">Choose…</option>
              <option value="">Every player</option>
              {players.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </fieldset>

      <fieldset>
        <legend>Grid</legend>
        <label className="check">
          <input type="checkbox" checked={grid.show} onChange={(event) => onSettings({ grid: { show: event.target.checked } })} />
          Show the grid
        </label>
        <label>
          Opacity {Math.round((grid.alpha ?? gridDefaults.alpha) * 100)}%
          <input type="range" min={0} max={1} step={0.05} value={grid.alpha ?? gridDefaults.alpha} onChange={(event) => onSettings({ grid: { alpha: Number(event.target.value) } })} />
        </label>
        <label>
          Colour
          <input type="color" value={(grid.color ?? gridDefaults.color).slice(0, 7)} onChange={(event) => onSettings({ grid: { color: event.target.value } })} />
        </label>
        <label>
          Diagonals
          <select aria-label="Diagonals" data-setting="scene-diagonal" value={map.settings.diagonal ?? ""} onChange={(event) => onSettings({ diagonal: event.target.value || null })}>
            <option value="">The campaign's (Settings)</option>
            <option value="1">Every square counts one</option>
            <option value="1.5">5-10-5</option>
            <option value="raw">Straight line</option>
          </select>
        </label>
      </fieldset>

      <fieldset>
        <legend>Weather</legend>
        <select aria-label="Weather" value={weather.type} onChange={(event) => onSettings({ weather: { type: event.target.value as WeatherType } })}>
          {WEATHER_TYPES.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
        <label>
          Intensity {Math.round(weather.intensity * 100)}%
          <input type="range" min={0} max={1} step={0.05} value={weather.intensity} onChange={(event) => onSettings({ weather: { intensity: Number(event.target.value) } })} />
        </label>
        <label>
          Wind toward {Math.round(weather.direction)}°
          <input type="range" min={0} max={359} step={5} value={weather.direction} onChange={(event) => onSettings({ weather: { direction: Number(event.target.value) } })} />
        </label>
      </fieldset>
      {children}
    </aside>
  );
}
