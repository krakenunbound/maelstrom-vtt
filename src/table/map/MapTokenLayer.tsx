import { cssRect, cssX, cssY } from "../../ui/pageZoom";
import { altHeld } from "../../dice/diceStore";
import { TokenBadges as EffectBadges, TokenFx, tokenFxClasses, type FxKey } from "../TokenFx";
import { TokenBadges } from "../TokenBadges";
import { sideColor } from "../../ui/accessibility";
import { HEX_POINTS, tokenShapeClass } from "../tokenShape";
import type { MapModel } from "./useMapModel";
import { initials, capture, tokenBox } from "./mapTools";

export function MapTokenLayer({ model }: { model: MapModel }) {
  const { gm, actions, targeted, targeters, templateAsk, fxMode, tokenLook, gmSeat, scene } = model.table;
  const { tool, openTokenRecord, reachSquares } = model.links;
  const { editorOpen, editTab, editTool } = model.editor;
  const { canMove, viewport, drag, setDrag, selected, setSelected, picked, setPicked } = model.gestures;
  const { setMenu, camera } = model.viewport;
  const { size, tokenUnit } = model.grid;
  const { units, tokens } = model.layers;
  const { worldAt } = model.art;
  const { picking } = model.selection;
  const { targeterId } = model.play;
  const pxPerUnit = size / (scene.grid.distance > 0 ? scene.grid.distance : 5);
  return (
    <>
      {tokens.map((token) => {
        // Locked, a player still drags: the move goes to the GM to approve. The GM drags any token, also while their
        // screen is drawn as a player's (the player vision preview, a play test), to see what the token sees as it moves.
        const canDrag = canMove(token);
        const box = tokenBox(token, tokenUnit);
        // Its ring, letters and signs by its shorter side (a cart 2 x 1's are a square's).
        const span = Math.min(box.w, box.h);
        const isDragged = drag?.id === token.id && drag.moved;
        return (
          <div
            key={token.id}
            className={["token", ...tokenFxClasses((token.effects?.fx ?? []) as FxKey[], fxMode), token.sensed ? "token-sensed" : "", token.held ? "token-held" : "", token.locked ? "token-locked" : "", canDrag ? "token-draggable" : "", token.mine ? "token-mine" : "", token.active && tokenLook.initIndicator !== "off" ? (tokenLook.initIndicator === "ring" ? "token-active token-active-ring" : "token-active") : "", targeted.includes(token.id) ? "token-targeted" : "", selected === token.id ? "token-selected" : "", picked.includes(token.id) ? "token-picked" : "", token.hidden ? "token-hidden" : "", token.dead ? "token-dead" : "", isDragged ? "token-lifted" : "", token.w ? "token-rect" : "", tokenShapeClass(tokenLook.shape ?? "circle", Boolean(token.art))]
              .filter(Boolean)
              .join(" ")}
            data-token={token.id}
            data-name={token.name}
            data-record={token.recordId ?? ""}
            title={token.hidden ? `${token.name} (hidden from players)` : token.name}
            style={{ left: token.x - box.w / 2, top: token.y - box.h / 2, width: box.w, height: box.h }}
            onDoubleClick={(event) => {
              if (!token.recordId) return;
              event.stopPropagation();
              openTokenRecord(token);
            }}
            onPointerDown={(event) => {
              if (event.button === 2) return;
              // Laying a template, measuring, or drawing in the Map Editor: the press is the map's, even on a token.
              if (event.button === 0 && (tool === "template" || tool === "measure" || templateAsk || picking || (gm && editorOpen && editTool && (editTab === "walls" || editTab === "fx" || editTab === "mask" || editTab === "paint" || editTab === "lights" || editTab === "regions")))) return;
              event.stopPropagation();
              setMenu(null);
              // Ctrl+click targets (FG): with your character, or for the GM the creature whose turn it is.
              if (event.button === 0 && (event.ctrlKey || event.metaKey || tool === "target")) {
                actions.ct("target", { tokenId: token.id, sourceId: targeterId(token.id) });
                return;
              }
              setSelected(token.id);
              if (event.button === 0 && event.shiftKey) {
                // Shift+click picks it too, or lets it go.
                if (canDrag) setPicked((current) => (current.includes(token.id) ? current.filter((id) => id !== token.id) : [...current, token.id]));
                return;
              }
              const group = picked.includes(token.id) ? tokens.filter((item) => item.id !== token.id && picked.includes(item.id) && canMove(item)) : [];
              if (!picked.includes(token.id)) setPicked([]);
              if (event.button !== 0 || !canDrag) return;
              const point = worldAt(cssX(event.clientX), cssY(event.clientY));
              if (!point) return;
              if (viewport.current) capture(viewport.current, event.pointerId);
              setDrag({ pointerId: event.pointerId, id: token.id, start: { x: token.x, y: token.y }, grab: point, at: point, moved: false, snap: !altHeld(event), squares: token.squares, group: group.map((item) => ({ id: item.id, x: item.x, y: item.y, squares: item.squares, w: item.w, h: item.h })) });
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              // A player's ring on a token not theirs: target, Whisper and Act on it only (TokenHud).
              const rect = cssRect(viewport.current);
              if (rect) setMenu({ id: token.id, left: cssX(event.clientX) - rect.left, top: cssY(event.clientY) - rect.top });
              if (gm || gmSeat || token.mine) setSelected(token.id);
            }}
          >
            {token.auras?.length ? (
              token.auras.map((aura, idx) => {
                const diam = span + aura.radius * pxPerUnit * 2;
                return (
                  <i
                    key={idx}
                    className={`token-aura${aura.gmOnly ? " gm-only" : ""}`}
                    data-aura-radius={aura.radius}
                    aria-hidden="true"
                    style={{
                      width: diam,
                      height: diam,
                      borderColor: aura.color,
                      background: `${aura.color}1a`,
                    }}
                  />
                );
              })
            ) : null}
            <div
              className="token-disc"
              style={{
                width: `${tokenLook.fill * 100}%`,
                height: `${tokenLook.fill * 100}%`,
                borderColor: sideColor(token.color, Boolean(token.owner)),
                borderWidth: Math.max(2, span * 0.05),
                // A picture shows on the map itself (a creature cut out on a transparent ground reads as it is, not on a
                // dark disc); no picture: the token's colour.
                background: token.art ? "transparent" : sideColor(token.color, Boolean(token.owner)),
                fontSize: span * tokenLook.fill * 0.38,
              }}
            >
              {(() => {
                const artTransform = [
                  token.facing != null ? `rotate(${token.facing}deg)` : "",
                  token.flipX ? "scaleX(-1)" : "",
                  token.flipY ? "scaleY(-1)" : "",
                ].filter(Boolean).join(" ") || undefined;
                const content = token.art && token.artScale ? null : token.art && token.video ? (
                <video src={token.art} autoPlay loop muted playsInline style={artTransform ? { transform: artTransform } : undefined} />
              ) : token.art ? (
                <>
                  {/* A picture that will not load (deleted since): the token's letters, never a broken image. */}
                  <img
                    key={token.art}
                    src={token.art}
                    alt=""
                    draggable={false}
                    style={artTransform ? { transform: artTransform } : undefined}
                    onError={(event) => {
                      event.currentTarget.style.display = "none";
                      event.currentTarget.nextElementSibling?.removeAttribute("hidden");
                    }}
                  />
                  <span hidden>{initials(token.name)}</span>
                </>
              ) : (
                <span>{initials(token.name)}</span>
              );
                // The hexagon: the picture cut to it by a frame that does not turn with the token's facing, and its ring
                // drawn over it (a picture's transparent ground shows the map, as in the circle).
                if (tokenShapeClass(tokenLook.shape ?? "circle", Boolean(token.art)) !== "token-shape-hex") return content;
                const ring = sideColor(token.color, Boolean(token.owner));
                return (
                  <>
                    <div className="token-hex-art" style={{ background: token.art ? "transparent" : ring }}>
                      {content}
                    </div>
                    <svg className="token-hex-ring" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                      <polygon points={HEX_POINTS} fill="none" stroke={ring} strokeWidth={Math.max(2, span * 0.05)} vectorEffect="non-scaling-stroke" />
                    </svg>
                  </>
                );
              })()}
            </div>
            {token.art && token.artScale ? (
              // A picture at its own scale (an animated top-down token): over the ring, centred, unclipped, its
              // transparency and animation as they are; turned with the token's facing.
              <div className="token-art-free" data-art-scale={token.artScale} style={{ width: span * tokenLook.fill * token.artScale, height: span * tokenLook.fill * token.artScale, transform: `translate(-50%, -50%)${token.facing != null ? ` rotate(${token.facing}deg)` : ""}${token.flipX ? " scaleX(-1)" : ""}${token.flipY ? " scaleY(-1)" : ""}` }}>
                {token.video ? <video src={token.art} autoPlay loop muted playsInline /> : <img src={token.art} alt="" draggable={false} />}
              </div>
            ) : null}
            {token.effects ? <TokenFx fx={token.effects.fx as FxKey[]} span={span} mode={fxMode} /> : null}
            {token.effects && fxMode !== "off" ? <EffectBadges badges={token.effects.badges.map((badge) => ({ ...badge, tone: badge.tone as "good" | "bad" | "neutral" }))} span={span} show={token.effectsShow} /> : null}
            {token.facing != null && tokenLook.facing ? (
              <i className="token-facing" data-facing={token.facing} style={{ transform: `rotate(${token.facing}deg)` }} aria-hidden>
                <b style={{ borderBottomColor: sideColor(token.color, Boolean(token.owner)), borderWidth: `0 ${span * 0.09}px ${span * 0.13}px` }} />
              </i>
            ) : null}
            {targeted.includes(token.id) || targeters[token.id]?.length ? (
              <svg className="target-reticle" viewBox="0 0 100 100" aria-label={`Targeted${(targeters[token.id]?.length ?? 0) > 1 ? ` by ${targeters[token.id].length}` : ""}`} data-targeters={(targeters[token.id] ?? []).length}>
                {(targeters[token.id]?.length ? targeters[token.id] : ["#ff5a4d"]).slice(0, 4).map((color, index) => (
                  <circle key={index} cx="50" cy="50" r={44 - index * 6} style={{ stroke: color }} />
                ))}
                <path d="M50 0v18M50 82v18M0 50h18M82 50h18" style={{ stroke: targeters[token.id]?.[0] }} />
              </svg>
            ) : null}
            <TokenBadges token={token} span={span} labelSize={Math.max(size * 0.2, 12 / camera.scale)} units={units} />
            {/* FG's reach underlay on hover: the GM's for every creature, a player's for friends and their own. */}
            {gm || token.mine || token.faction === "friend" ? (
              <i className="token-reach hover-only" aria-hidden style={{ width: span + 2 * reachSquares(token) * tokenUnit, height: span + 2 * reachSquares(token) * tokenUnit }} />
            ) : null}
          </div>
        );
      })}
    </>
  );
}
