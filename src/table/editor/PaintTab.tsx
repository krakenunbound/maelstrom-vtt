import { GM } from "../../ui/gmTitle";
import type { MapEditorProps } from "./editorTypes";
import { editorToolButton } from "./toolButton";

// FG's Paint tab: freehand, line, rectangle, ellipse and closed shapes, with
// a stroke (colour, width, opacity) and Foundry's fill, in a layer group.
export function PaintTab(props: MapEditorProps) {
  const { paintStyle: style, setPaintStyle: setStyle, map, actions } = props;
  const toolButton = editorToolButton(props);
  return (
    <>
      <div className="me-tools">
        {toolButton("free", "✎", "Paint freehand: drag")}
        {toolButton("line", "╱", "A straight line: click two points")}
        {toolButton("rect", "▭", "A rectangle: click two corners")}
        {toolButton("ellipse", "◯", "An ellipse: click two corners")}
        {toolButton("poly", "⬠", "A closed shape: click its corners, double-click to close")}
      </div>
      <div className="me-box">
        <div className="me-grid2">
          <label>
            Tint
            <input type="color" value={style.color} onChange={(event) => setStyle({ ...style, color: event.target.value })} aria-label="Paint colour" />
          </label>
          <label>
            Width (px)
            <input type="number" min={1} max={80} value={style.width} onChange={(event) => setStyle({ ...style, width: Number(event.target.value) || 6 })} aria-label="Paint width" />
          </label>
          <label>
            Opacity
            <input type="range" min={0.05} max={1} step={0.05} value={style.alpha} onChange={(event) => setStyle({ ...style, alpha: Number(event.target.value) })} aria-label="Paint opacity" />
          </label>
          <label>
            <span>
              <input type="checkbox" checked={style.fill !== null} onChange={(event) => setStyle({ ...style, fill: event.target.checked ? style.color : null })} aria-label="Fill" /> Fill
            </span>
            <input type="color" value={style.fill ?? style.color} disabled={style.fill === null} onChange={(event) => setStyle({ ...style, fill: event.target.value })} aria-label="Fill colour" />
          </label>
          <label>
            Fill opacity
            <input type="range" min={0} max={1} step={0.05} value={style.fillAlpha} disabled={style.fill === null} onChange={(event) => setStyle({ ...style, fillAlpha: Number(event.target.value) })} aria-label="Fill opacity" />
          </label>
          <label>
            Group
            <select value={style.group} onChange={(event) => setStyle({ ...style, group: event.target.value })} aria-label="Paint group">
              <option value="">(none)</option>
              {(map.groups ?? []).map((group) => (
                <option key={group.name}>{group.name}</option>
              ))}
            </select>
          </label>
        </div>
        <p className="me-caption">{GM("Players draw with the play bar's pen; the GM's paint can be put in a group players do not see (make groups in the Text tab).")}</p>
      </div>
      <div className="me-foot">
        <span className="hint">{map.drawings?.length ?? 0} drawings</span>
        <button type="button" onClick={actions.clearDrawings}>
          Clear all
        </button>
      </div>
    </>
  );
}
