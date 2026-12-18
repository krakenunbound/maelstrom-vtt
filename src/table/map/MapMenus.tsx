import { cssRect } from "../../ui/pageZoom";
import { LIGHT_PRESETS } from "../../../shared/map/geometry.mjs";
import { BuffBar } from "../../effects/BuffBar";
import type { Session } from "../../session/useSession";
import { TokenMenuExtras } from "../TokenMenuExtras";
import { TokenHud } from "../TokenHud";
import { startWhisper } from "../../ui/chat/voice";
import { DoorMenu } from "../DoorMenu";
import type { MapModel } from "./useMapModel";

export function MapMenus({ model }: { model: MapModel }) {
  const { gm, map, records, actions, targeted, scene, modulePlaytest } = model.table;
  const { whisperTarget, actOn, openTokenRecord } = model.links;
  const { setEditorOpen, setEditTab, setSelectedLight } = model.editor;
  const { viewport, setPicked } = model.gestures;
  const { menu, setMenu, camera } = model.viewport;
  const { lightMenu, setLightMenu, doorMenu, setDoorMenu } = model.panels;
  const { tokenUnit } = model.grid;
  const { units, tokens } = model.layers;
  const { groupOf, entryFor } = model.play;
  return (
    <>
      {menu
        ? (() => {
            const token = tokens.find((item) => item.id === menu.id);
            if (!token) return null;
            if (!menu.full) {
              const cellDistance = scene.grid.distance > 0 ? scene.grid.distance : 5;
              return (
                <TokenHud
                  token={token}
                  left={token.x * camera.scale + camera.x}
                  top={token.y * camera.scale + camera.y}
                  size={token.squares * tokenUnit * camera.scale}
                  gm={gm}
                  entryId={entryFor(token)?.id ?? null}
                  group={groupOf(token)}
                  entryOf={(item) => entryFor(item)?.id ?? null}
                  targeted={targeted.includes(token.id)}
                  units={units}
                  cellDist={cellDistance}
                  actions={actions}
                  onMore={() => setMenu({ ...menu, full: true })}
                  onClose={() => setMenu(null)}
                  onSheet={token.recordId && (gm || token.mine) ? () => openTokenRecord(token) : null}
                  whisperTo={whisperTarget(token)}
                  onWhisper={startWhisper}
                  onAct={actOn(token)}
                />
              );
            }
            const vw = cssRect(viewport.current)?.width ?? 900;
            const vh = cssRect(viewport.current)?.height ?? 700;
            const mLeft = Math.max(8, Math.min(menu.left, vw - 250));
            const mTop = Math.max(8, Math.min(menu.top, vh - 340));
            const cellDist = scene.grid.distance > 0 ? scene.grid.distance : 5;
            return (
              <div className="token-menu" role="menu" style={{ left: mLeft, top: mTop }} onPointerDown={(event) => event.stopPropagation()}>
                <strong>{token.name}</strong>
                <label className="token-menu-row">
                  Light
                  <select
                    value={token.light ? Object.entries(LIGHT_PRESETS).find(([, preset]) => preset.name === token.light?.name)?.[0] ?? "custom" : "none"}
                    onChange={(event) => actions.updateToken(token.id, { light: event.target.value })}
                  >
                    <option value="none">None</option>
                    {Object.entries(LIGHT_PRESETS).map(([key, preset]) => (
                      <option key={key} value={key}>
                        {preset.name} ({preset.bright * cellDist}/{preset.dim * cellDist} {units})
                      </option>
                    ))}
                    {token.light && !Object.values(LIGHT_PRESETS).some((preset) => preset.name === token.light?.name) ? <option value="custom">{token.light.name}</option> : null}
                  </select>
                </label>
                {gm ? (
                  <label className="token-menu-row">
                    Sees in the dark
                    <input
                      type="number"
                      min={0}
                      step={5}
                      value={token.vision ?? token.seesFt}
                      onChange={(event) => actions.updateToken(token.id, { vision: event.target.value === "" ? null : Number(event.target.value) })}
                      style={{ width: "4.5rem" }}
                    />
                    ft
                  </label>
                ) : null}
                <TokenMenuExtras session={actions as unknown as Session} token={token} gm={gm} recordSenses={String((records.find((record) => record.id === token.recordId)?.data as { senses?: unknown } | undefined)?.senses ?? "")} units={units} update={(patch) => actions.updateToken(token.id, patch)} undo={actions.undoMove ? () => actions.undoMove?.(token.id) : undefined} />
                {gm ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      actions.ct("add", token.recordId ? { recordId: token.recordId } : { entry: { name: token.name, faction: token.faction === "none" ? "foe" : token.faction, hp: 1, ac: 10, tokenId: token.id } });
                      setMenu(null);
                    }}
                  >
                    Add to combat
                  </button>
                ) : null}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    actions.ct("target", { tokenId: token.id });
                    setMenu(null);
                  }}
                >
                  {targeted.includes(token.id) ? "Drop target" : "Target (Ctrl+click)"}
                </button>
                {gm || token.mine ? (
                  // Its effects (the buff bar): put out a torch, take one off, + puts one on.
                  <div className="token-menu-effects" role="group" aria-label={`${token.name}'s effects`}>
                    <BuffBar session={actions as unknown as Session} at={{ tokenId: token.id }} />
                  </div>
                ) : null}
                {gm ? (
                  <button type="button" role="menuitem" onClick={() => groupOf(token).forEach((item) => actions.updateToken(item.id, { hidden: !token.hidden }))}>
                    {token.hidden ? "Show to players" : "Hide from players"}
                  </button>
                ) : null}
                {gm ? (
                  <div className="token-menu-row">
                    Size
                    {[1, 2, 3, 4].map((squares) => (
                      <button key={squares} type="button" aria-pressed={token.squares === squares} onClick={() => groupOf(token).forEach((item) => actions.updateToken(item.id, { squares }))}>
                        {squares}
                      </button>
                    ))}
                    {/* Any size in squares (a tiny creature's half, a gargantuan's 6 or more). */}
                    <input
                      key={`size-${token.id}-${token.squares}`}
                      type="number"
                      min={0.25}
                      max={50}
                      step={0.25}
                      defaultValue={token.squares}
                      aria-label="Size in squares"
                      title="Any size in squares (0.25 to 50)"
                      data-token-size
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && !event.nativeEvent.isComposing) event.currentTarget.blur();
                      }}
                      onBlur={(event) => {
                        const squares = Number(event.currentTarget.value);
                        if (Number.isFinite(squares) && squares >= 0.25 && squares <= 50 && squares !== token.squares) groupOf(token).forEach((item) => actions.updateToken(item.id, { squares }));
                      }}
                    />
                  </div>
                ) : null}
                {gm ? (
                  <div className="token-menu-row">
                    {(["friend", "neutral", "foe"] as const).map((faction) => (
                      <button key={faction} type="button" aria-pressed={token.faction === faction} onClick={() => groupOf(token).forEach((item) => actions.updateToken(item.id, { faction }))}>
                        {faction}
                      </button>
                    ))}
                  </div>
                ) : null}
                <button
                  type="button"
                  role="menuitem"
                  className="danger"
                  onClick={() => {
                    for (const item of groupOf(token)) actions.removeToken(item.id);
                    setPicked([]);
                    setMenu(null);
                  }}
                >
                  {groupOf(token).length > 1 ? `Remove ${groupOf(token).length} from map` : "Remove from map"}
                </button>
              </div>
            );
          })()
        : null}

      {doorMenu && gm
        ? (() => {
            const door = map.doors.find((item) => item.id === doorMenu.id);
            if (!door) return null;
            const vw = cssRect(viewport.current)?.width ?? 900;
            const vh = cssRect(viewport.current)?.height ?? 700;
            const dLeft = Math.max(8, Math.min(doorMenu.left, vw - 260));
            const dTop = Math.max(8, Math.min(doorMenu.top, vh - 280));
            return <DoorMenu door={door} left={dLeft} top={dTop} list={actions.soundList} setDoor={actions.setDoor} setDefaultState={actions.setDoorDefault} playtestMode={Boolean(modulePlaytest)} setKind={actions.setDoorKind} setSounds={actions.setDoorSounds} setFound={actions.doorFound} onClose={() => setDoorMenu(null)} />;
          })()
        : null}

      {lightMenu
        ? (() => {
            const light = map.sceneLights.find((item) => item.id === lightMenu.id);
            if (!light) return null;
            const vw = cssRect(viewport.current)?.width ?? 900;
            const vh = cssRect(viewport.current)?.height ?? 700;
            const lLeft = Math.max(8, Math.min(lightMenu.left, vw - 250));
            const lTop = Math.max(8, Math.min(lightMenu.top, vh - 300));
            return (
              <div className="token-menu" role="menu" style={{ left: lLeft, top: lTop }} onPointerDown={(event) => event.stopPropagation()}>
                <strong>{light.name || (light.preset ? LIGHT_PRESETS[light.preset as keyof typeof LIGHT_PRESETS]?.name : "") || "Light"}</strong>
                <button
                  type="button"
                  onClick={() => {
                    setEditorOpen(true);
                    setEditTab("lights");
                    setSelectedLight(light.id);
                    setLightMenu(null);
                  }}
                >
                  Edit in Map Editor
                </button>
                <label className="token-menu-row">
                  Bright
                  <input type="number" min={0} step={5} value={light.bright} onChange={(event) => actions.updateLight(light.id, { bright: Number(event.target.value) })} style={{ width: "4.5rem" }} />
                  {units}
                </label>
                <label className="token-menu-row">
                  Dim
                  <input type="number" min={0} step={5} value={light.dim} onChange={(event) => actions.updateLight(light.id, { dim: Number(event.target.value) })} style={{ width: "4.5rem" }} />
                  {units}
                </label>
                <label className="token-menu-row">
                  Colour
                  <input type="color" value={light.color.slice(0, 7)} onChange={(event) => actions.updateLight(light.id, { color: event.target.value })} />
                </label>
                <button type="button" onClick={() => actions.updateLight(light.id, { on: !light.on })}>
                  {light.on ? "Turn off" : "Turn on"}
                </button>
                <button type="button" onClick={() => actions.updateLight(light.id, { hidden: !light.hidden })}>
                  {light.hidden ? "Let players see it" : "Hide from players"}
                </button>
                <button type="button" data-action="light-darkness" aria-pressed={Boolean(light.darkness)} onClick={() => actions.updateLight(light.id, { darkness: !light.darkness })} title="Magical darkness (the Darkness spell): nothing in it is lit or seen by darkvision; truesight, Devil's Sight and blindsight see in it">
                  {light.darkness ? "Make it light again" : "Make it magical darkness"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    actions.removeLight(light.id);
                    setLightMenu(null);
                  }}
                >
                  Remove light
                </button>
                <button type="button" onClick={() => setLightMenu(null)}>
                  Done
                </button>
              </div>
            );
          })()
        : null}
    </>
  );
}
