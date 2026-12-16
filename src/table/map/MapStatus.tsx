import { Icon } from "../../ui/icons";
import { cssRect } from "../../ui/pageZoom";
import { MoveApprovals, TrapsSprung } from "../MovePlay";
import { PlaytestBar } from "../PlaytestBar";
import { GM } from "../../ui/gmTitle";
import type { MapModel } from "./useMapModel";

export function MapStatus({ model }: { model: MapModel }) {
  const { gm, map, actions, templateAsk, gmSeat, scene } = model.table;
  const { hint, setSelected } = model.gestures;
  const { units, hasPlayerSight } = model.layers;
  const { placeable } = model.play;
  return (
    <>
      {templateAsk ? (
        <p className="map-toast template-ask" role="status" data-template-ask={templateAsk.name}>
          {`${templateAsk.name}: click where its ${templateAsk.area.label ? templateAsk.area.label.toLowerCase() : "area"} goes (it points from your token where it starts from you). Everyone inside is its target. Escape or right-click: put it away.`}
        </p>
      ) : null}
      {hint ? (
        <p className="map-toast" role="status">
          {hint}
        </p>
      ) : null}
      {gmSeat && map.testing && map.test ? <PlaytestBar test={map.test} actions={actions} /> : null}
      {gmSeat && map.previewing ? (() => {
        const activeToken = map.previewTokenId ? map.tokens.find((token) => token.id === map.previewTokenId) ?? null : null;
        const senseLabel = activeToken ? (activeToken.senses?.trim() || (activeToken.seesFt > 0 ? `Darkvision ${activeToken.seesFt} ${units}` : "Normal sight")) : "";
        return (
          <div className="vision-preview-bar" role="status" data-vision-preview={activeToken ? activeToken.id : "party"}>
            <Icon name="eye" size={14} />
            {activeToken ? (
              <>
                <span>
                  Viewing as <strong>{activeToken.name}</strong>
                  <small className="vision-sense">{senseLabel}</small>
                </span>
                <button
                  type="button"
                  className="ghost"
                  onClick={() => {
                    setSelected(null);
                    actions.visionPreview?.(true, "");
                  }}
                >
                  All party
                </button>
              </>
            ) : (
              <span>Player vision (all party) · click a token to see through its eyes</span>
            )}
            <button type="button" className="ghost" onClick={() => actions.visionPreview?.(false)}>
              Exit
            </button>
          </div>
        );
      })() : null}
      {!gm && map.sceneId === scene.id && map.spoiled?.length ? (
        // C&C: bright light spoils deepvision and darkvision.
        <p className="map-chip spoiled" role="status" data-spoiled={map.spoiled.length}>
          Bright light spoils your {map.spoiled.length > 1 ? "tokens'" : ""} darkvision: you see only what the light shows.
        </p>
      ) : null}
      {!gm && !gmSeat && map.sight && !hasPlayerSight ? (
        <p className="map-chip map-blackout-hint" role="status">
          {placeable.length > 0 ? "Your token is not on this map yet. Open Tokens (top left) to place it, or wait for the GM." : GM("Waiting for the GM to place your token on the map.")}
        </p>
      ) : null}
    </>
  );
}

export function MapApprovals({ model }: { model: MapModel }) {
  const { gm, map, notice, actions, gmSeat, scene } = model.table;
  const { viewport } = model.gestures;
  const { setCamera, imageFailed } = model.viewport;
  const { mine } = model.layers;
  const { centeredOn, pullWaiting, setPullWaiting, glideTo } = model.navigation;
  return (
    <>
      {gm || gmSeat ? (
        <MoveApprovals
          requests={map.moveRequests}
          approve={actions.approveMoves}
          onFocus={(point) => {
            const rect = viewport.current ? cssRect(viewport.current) : null;
            if (rect) setCamera((current) => centeredOn(rect, point, current.scale));
          }}
        />
      ) : null}
      {gm ? <TrapsSprung held={map.held} act={actions.trap} /> : null}
      {notice ? (
        <p className="map-toast" role="status">
          {notice}
        </p>
      ) : null}
      {pullWaiting ? (
        <p className="map-toast pull-toast" role="status" data-pull-waiting={pullWaiting.from}>
          {pullWaiting.from} is showing everyone a spot.{" "}
          <button type="button" className="ghost" data-action="pull-look" onClick={() => { setPullWaiting(null); glideTo(pullWaiting); }}>
            Look
          </button>{" "}
          <button type="button" className="ghost" aria-label="Not now" title="Not now" onClick={() => setPullWaiting(null)}>
            ×
          </button>
        </p>
      ) : null}
      <p className="map-hint">Drag to pan · wheel to zoom · right-drag to measure (left click or Space: a waypoint) · double-click (or the ping tool) to ping · Ctrl+click a token to target it{gm || mine.length > 0 ? " · arrows move the selected token · Space while dragging a token: a waypoint" : ""}</p>
      {imageFailed || !scene.imageUrl ? <p className="map-note">This scene has no background image.</p> : null}
    </>
  );
}
