import { askText } from "../../ui/Ask";
import { useState } from "react";
import type { MapModel } from "./useMapModel";
import { initials } from "./mapTools";

// A token list row's picture: the record's token, else its initials.
function TrayFace({ url, name }: { url: string; name: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className={url && !failed ? "tray-chip has-art" : "tray-chip"}>
      {url && !failed ? <img src={url} alt="" draggable={false} onError={() => setFailed(true)} /> : initials(name)}
    </span>
  );
}

export function MapTray({ model }: { model: MapModel }) {
  const { gm, actions } = model.table;
  const { trayOpen, setTrayOpen } = model.panels;
  const { tokens, mine } = model.layers;
  const { lookAt } = model.navigation;
  const { viewCenter } = model.art;
  const { placeable } = model.play;
  return (
    <>
      {placeable.length > 0 || mine.length > 0 ? (
        <aside className={trayOpen ? "token-tray" : "token-tray closed"} onPointerDown={(event) => event.stopPropagation()}>
          <button type="button" className="tray-toggle" onClick={() => setTrayOpen(!trayOpen)} aria-expanded={trayOpen}>
            {trayOpen ? "Tokens ▾" : "Tokens ▸"}
          </button>
          {trayOpen ? (
            <>
              <ul>
                {placeable.map((record) => {
                  const onMap = tokens.find((token) => token.recordId === record.id);
                  const canPlace = gm || record.owner !== "";
                  return (
                    <li
                      key={record.id}
                      data-tray={record.id}
                      draggable={canPlace && !onMap}
                      onDragStart={(event) => {
                        event.dataTransfer.setData("application/x-kraken-record", record.id);
                        event.dataTransfer.effectAllowed = "copy";
                      }}
                      title={onMap ? "On the map: click to find it" : "Drag onto the map, or click to place it in the middle of the view"}
                      onClick={() => {
                        if (onMap) lookAt(onMap);
                        else {
                          const center = viewCenter();
                          actions.placeToken(record.id, center?.x, center?.y);
                        }
                      }}
                    >
                      <TrayFace url={actions.recordArtUrl?.(record.id) ?? ""} name={record.name} />
                      <span className="tray-name">{record.name}</span>
                      <span className="tray-state">{onMap ? "on map" : "place"}</span>
                    </li>
                  );
                })}
              </ul>
              {gm ? (
                <button
                  type="button"
                  className="tray-add"
                  onClick={async () => {
                    const name = await askText("Token name", "Monster");
                    const center = viewCenter();
                    if (name) actions.placeToken(null, center?.x, center?.y, name);
                  }}
                >
                  Add a token
                </button>
              ) : null}
            </>
          ) : null}
        </aside>
      ) : null}
    </>
  );
}
