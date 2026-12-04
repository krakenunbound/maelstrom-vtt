import { useState } from "react";
import { createPortal } from "react-dom";
import { parseSenses } from "../../shared/map/geometry.mjs";
import type { MapToken, Session } from "../session/useSession";
import { ArtPicker } from "../characters/ArtPicker";
import { Icon } from "../ui/icons";

type Patch = { name?: string; unidentified?: string; senses?: string; elevation?: number; noSight?: boolean; sightAngle?: number; artScale?: number | null; forRecord?: boolean; width?: number; height?: number; art?: string; randomArt?: string };

// A size in squares, sent on Enter or when it loses focus (0.25 to 50).
function SquaresField({ label, value, onCommit }: { label: string; value: number; onCommit: (value: number) => void }) {
  return (
    <input
      key={value}
      type="number"
      min={0.25}
      max={50}
      step={0.25}
      defaultValue={value}
      aria-label={label}
      title={label}
      style={{ width: "4rem" }}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !event.nativeEvent.isComposing) event.currentTarget.blur();
      }}
      onBlur={(event) => {
        const next = Number(event.currentTarget.value);
        if (Number.isFinite(next) && next >= 0.25 && next <= 50 && next !== value) onCommit(next);
      }}
    />
  );
}

// A text field that sends its value on Enter or when it loses focus (never
// mid-word in a Chinese, Japanese or Korean input method).
function CommitField({ label, value, placeholder, onCommit, width = "11rem" }: { label: string; value: string; placeholder?: string; onCommit: (value: string) => void; width?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? value;
  const commit = () => {
    if (draft !== null && draft !== value) onCommit(draft);
    setDraft(null);
  };
  return (
    <label className="token-menu-row">
      {label}
      <input
        type="text"
        value={shown}
        placeholder={placeholder}
        style={{ width }}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) commit();
        }}
      />
    </label>
  );
}

// The token menu's own rows for the map's newer options: the name players see
// until it is known (FG's unidentified name), the token's senses, its elevation.
export function TokenMenuExtras({ session, token, gm, recordSenses, units, update, undo }: { session: Session; token: MapToken; gm: boolean; recordSenses: string; units: string; update: (patch: Patch) => void; undo?: () => void }) {
  const [picking, setPicking] = useState(false);
  const [pickerHome, setPickerHome] = useState<HTMLElement | null>(null);
  const wide = token.w ?? token.squares;
  const high = token.h ?? token.squares;
  const line = token.senses || recordSenses;
  const senses = parseSenses(line);
  const known = Object.entries(senses).filter(([, feet]) => feet > 0);
  const names: Record<string, string> = { darkvision: "Darkvision", blindsight: "Blindsight", tremorsense: "Tremorsense", truesight: "Truesight", devilsight: "Devil's Sight" };
  return (
    <>
      {/* FG's token rename (the GM's): what the token is called on the map. */}
      {gm ? <CommitField label="Name" value={token.name} placeholder="Name" onCommit={(value) => value.trim() && update({ name: value.trim() })} /> : null}
      {gm ? <CommitField label="Players call it" value={token.unidentified ?? ""} placeholder={token.name} onCommit={(value) => update({ unidentified: value })} /> : null}
      {gm ? <CommitField label="Senses" value={token.senses ?? ""} placeholder={recordSenses || "Darkvision 60 ft"} onCommit={(value) => update({ senses: value })} /> : null}
      {gm ? (
        // Its sight (the token vision panel): whether it shows its owner anything, and a cone on its facing.
        <label className="token-menu-row">
          <input type="checkbox" checked={!token.noSight} aria-label="Gives sight" data-field="token-sight" onChange={(event) => update({ noSight: !event.target.checked })} />
          Gives sight
        </label>
      ) : null}
      {gm && !token.noSight ? (
        <label className="token-menu-row" title="How wide it sees, centred on the way it faces (360: all round)">
          Sight angle
          <input type="number" min={10} max={360} step={15} value={token.sightAngle ?? 360} onChange={(event) => update({ sightAngle: Number(event.target.value) || 360 })} style={{ width: "4.5rem" }} aria-label="Sight angle" data-field="token-sight-angle" />
          °
        </label>
      ) : null}
      {known.length ? (
        <p className="token-menu-note" data-senses={known.map(([key, feet]) => `${key}:${feet}`).join(",")}>
          {known.map(([key, feet]) => `${names[key]} ${feet} ${units}`).join(" · ")}
        </p>
      ) : null}
      {token.undo && undo ? (
        <button type="button" role="menuitem" data-action="undo-move" title="Its last move back (Ctrl+Z)" onClick={undo}>
          Undo move
        </button>
      ) : null}
      {gm && token.art ? (
        // Its picture's scale (an animated top-down token's figure fills its square at 2 to 2.5): this token, or
        // every token of its creature or character.
        <label className="token-menu-row" title="How large its picture is drawn: 1 fills the disc; larger draws it over the ring, unclipped (animated top-down tokens: about 2 to 2.5)">
          Art scale
          <input type="number" min={0.2} max={4} step={0.1} value={token.artScale ?? 1} onChange={(event) => update({ artScale: Number(event.target.value) || 1 })} style={{ width: "4.5rem" }} aria-label="Art scale" data-field="token-art-scale" />
          {token.recordId ? (
            <button type="button" data-action="art-scale-all" title="Every token of this creature or character at this scale (now and placed later)" onClick={() => update({ artScale: token.artScale ?? 1, forRecord: true })}>
              For all
            </button>
          ) : null}
        </label>
      ) : null}
      {gm ? (
        // Width and height in squares (Foundry's): a cart 2 x 1, a long serpent 4 x 1; the same both ways is square.
        <div className="token-menu-row" title="Width and height in squares, for a token that is not square (a cart 2 x 1)" data-field="token-rect">
          W
          <SquaresField label="Width in squares" value={wide} onCommit={(width) => update({ width, height: high })} />
          H
          <SquaresField label="Height in squares" value={high} onCommit={(height) => update({ width: wide, height })} />
        </div>
      ) : null}
      {gm && token.randomArt !== undefined ? (
        // A creature's token picture from the art library, or a folder each of its tokens picks one from at random
        // (Foundry's randomized wildcard images: ten goblins, not all alike).
        <div className="token-menu-row">
          <button
            type="button"
            data-action="token-art"
            aria-label="Token picture"
            title="Its picture from the art library, or a folder its tokens pick theirs from at random"
            onClick={(event) => {
              // The map may be in a window of its own (another monitor): the picker opens there.
              setPickerHome(event.currentTarget.ownerDocument.body);
              setPicking(true);
            }}
          >
            <Icon name="folder" size={15} />
          </button>
          {token.randomArt ? (
            <button type="button" data-action="token-art-random" aria-pressed="true" aria-label="Random picture on" title={`Random from ${token.randomArt}: each token placed picks one of its pictures (click to stop)`} onClick={() => update({ randomArt: "", forRecord: true })}>
              <Icon name="d20" size={15} />
            </button>
          ) : null}
        </div>
      ) : null}
      {/* The picker hangs off the window's body, not the map (whose wheel zooms and whose keys move tokens). */}
      {picking && pickerHome ? createPortal(
        <ArtPicker
          session={session}
          kind="token"
          current={token.artId}
          randomFolder={token.randomArt}
          onPick={(id) => {
            update({ art: id ?? "" });
            setPicking(false);
          }}
          onPickFolder={(folder) => {
            update({ randomArt: folder, forRecord: true });
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />,
        pickerHome,
      ) : null}
      {gm || token.mine ? (
        <label className="token-menu-row">
          Elevation
          <input type="number" step={5} value={token.elevation ?? 0} onChange={(event) => update({ elevation: Number(event.target.value) || 0 })} style={{ width: "4.5rem" }} aria-label="Elevation" />
          {units}
        </label>
      ) : null}
    </>
  );
}
