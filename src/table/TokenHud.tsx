import { useState } from "react";
import { Icon } from "../ui/icons";
import { BuffBar, ConditionGrid } from "../effects/BuffBar";
import { LIGHT_PRESETS } from "../../shared/map/geometry.mjs";
import { lightOf, nameOf, presetsFor } from "../../shared/actions/effects.mjs";
import { rulesetFor } from "../../shared/rulesets/registry.mjs";
import type { MapToken, Session } from "../session/useSession";
import type { MapActions } from "./MapView";

type Palette = "light" | "effects" | "aura" | null;

// The token's ring (right-click): icon buttons round the token itself, the common things one click away. Left:
// elevation, its light, hide (GM), the full menu (gear). Right: combat (GM), target, effects, its sheet. Under it (GM, in
// the fight): a box that takes "-7" as damage and "+7" as healing. Whisper (whoever speaks for it: its player, else
// the GM) and Act on it (a player's: their character targets it, its sheet opens at its combat tab): the engine's,
// in every game.
export function TokenHud({ token, left, top, size, gm, entryId, group, entryOf, targeted, units, cellDist, actions, onMore, onClose, onSheet, whisperTo = null, onWhisper, onAct = null }: {
  token: MapToken;
  left: number;
  top: number;
  size: number;
  gm: boolean;
  entryId: string | null;
  // Every picked token when this one is among them (hide and combat reach them all), else it alone.
  group: MapToken[];
  entryOf: (token: MapToken) => string | null;
  targeted: boolean;
  units: string;
  cellDist: number;
  actions: MapActions;
  onMore: () => void;
  onClose: () => void;
  onSheet: (() => void) | null;
  // Who a whisper from here goes to (its owner, or the GM for a creature of the GM's), none on one's own.
  whisperTo?: string | null;
  onWhisper?: (name: string) => void;
  // A player's: their character targets this token and its sheet opens where its actions are.
  onAct?: (() => void) | null;
}) {
  const [palette, setPalette] = useState<Palette>(null);
  const [hp, setHp] = useState("");
  const toggle = (name: Palette) => setPalette((current) => (current === name ? null : name));
  // As wide as the token; at least as tall as its columns (five controls), so the name and the damage box clear them.
  const box = Math.max(size, 40);
  const tall = Math.max(size, 250);
  const [auraRadius, setAuraRadius] = useState(token.auras?.[0]?.radius ?? 10);
  const [auraColor, setAuraColor] = useState(token.auras?.[0]?.color ?? "#f2c14e");
  const [auraGmOnly, setAuraGmOnly] = useState(Boolean(token.auras?.[0]?.gmOnly));
  const effectLightKey = (() => {
    const list = token.effects?.list ?? [];
    for (const eff of list) {
      if (eff.paused) continue;
      if (!/\bLIGHT\s*:/i.test(eff.label)) continue;
      const head = eff.label.split(";")[0]?.trim().toLowerCase() ?? "";
      if (/\bbullseye\b/.test(head)) return "bullseye";
      if (/\bflashlight\b/.test(head)) return "flashlight";
      if (/\bhead ?lamp\b/.test(head)) return "headlamp";
      if (/\bglow ?stick\b/.test(head)) return "glowstick";
      if (/\bflare\b/.test(head)) return "flare";
      if (/\btorch\b/.test(head)) return "torch";
      if (/\blantern\b/.test(head)) return "lantern";
      if (/\blamp\b/.test(head)) return "lamp";
      if (/\bcandle\b/.test(head)) return "candle";
      if (/^light\b/.test(head)) return "light-spell";
      if (/^daylight\b/.test(head)) return "daylight";
      return "custom";
    }
    return "none";
  })();
  const lightKey = token.light ? Object.entries(LIGHT_PRESETS).find(([, preset]) => preset.name === token.light?.name)?.[0] ?? "custom" : effectLightKey;
  // Ruleset-aware light menu: fantasy games offer Candle/Torch/Lamp/Lantern/Bullseye Lantern/Light spell;
  // sci-fi & modern games (Apeira Astra, Traveller, Starforged) offer Flashlight (50° cone), Headlamp (70° cone), Glowstick, Flare, etc.
  const rulesetName = (actions as unknown as Session).ruleset ?? "";
  const lightOptions: readonly [string, string][] = (() => {
    const decl = rulesetName ? rulesetFor(rulesetName).actions : null;
    const fromRules = presetsFor(decl)
      .filter((item) => item.kind === "light" && !["faerie-fire", "glowing-weapon"].includes(item.id))
      .map((item) => {
        const parsed = lightOf(item.label);
        if (!parsed) return null;
        const coneTag = parsed.angle < 360 ? ` · ${parsed.angle}° cone` : "";
        return [item.id, `${nameOf(item.label)} (${parsed.bright}/${parsed.dim} ${units}${coneTag})`] as [string, string];
      })
      .filter((item): item is [string, string] => Boolean(item));
    if (fromRules.length) return [["none", "None"], ...fromRules];
    return [["none", "None"], ...Object.entries(LIGHT_PRESETS).map(([key, preset]) => [key, `${preset.name} (${preset.bright * cellDist}/${preset.dim * cellDist} ${units}${"angle" in preset && preset.angle ? ` · ${preset.angle}° cone` : ""})`] as [string, string])];
  })();
  const applyHp = () => {
    const text = hp.trim();
    const match = /^([+-])?\s*(\d+)$/.exec(text);
    if (!match || !entryId) return;
    const amount = Number(match[2]);
    if (amount > 0) actions.ct(match[1] === "+" ? "heal" : "damage", { id: entryId, amount });
    setHp("");
  };
  return (
    <div
      className="token-hud"
      role="toolbar"
      aria-label={`${token.name}: token controls`}
      data-token-hud={token.id}
      style={{ left: left - box / 2, top: top - tall / 2, width: box, height: tall }}
      onPointerDown={(event) => event.stopPropagation()}
      onContextMenu={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <span className="token-hud-name">
        {token.name}
        {group.length > 1 ? <small data-hud-group={group.length}> +{group.length - 1}</small> : null}
      </span>
      <div className="token-hud-col left">
        {gm || token.mine ? (
          <label className="token-hud-elevation" title={`Elevation (${units})`}>
            <input type="number" step={5} value={token.elevation ?? 0} aria-label="Elevation" data-field="hud-elevation" onChange={(event) => actions.updateToken(token.id, { elevation: Number(event.target.value) || 0 })} />
          </label>
        ) : null}
        {gm || token.mine ? (
          <button type="button" className="control-icon" data-action="hud-light" aria-pressed={palette === "light"} aria-label="Light" title="Light" data-on={token.light ? "" : undefined} onClick={() => toggle("light")}>
            <Icon name="flame" />
          </button>
        ) : null}
        {gm || token.mine ? (
          <button
            type="button"
            className="control-icon"
            data-action="hud-rotate"
            aria-label="Rotate token 45 degrees"
            title="Rotate +45° (Q / E keys or Shift+Wheel)"
            onClick={() => group.forEach((item) => actions.updateToken(item.id, { facing: ((item.facing ?? 0) + 45) % 360 }))}
          >
            <Icon name="rotate" />
          </button>
        ) : null}
        {gm || token.mine ? (
          <button
            type="button"
            className="control-icon"
            data-action="hud-flip"
            aria-pressed={Boolean(token.flipX)}
            aria-label="Flip token horizontally"
            title="Flip token horizontally"
            onClick={() => group.forEach((item) => actions.updateToken(item.id, { flipX: !token.flipX }))}
          >
            <Icon name="flip" />
          </button>
        ) : null}
        {gm ? (
          <button type="button" className="control-icon" data-action="hud-aura" aria-pressed={palette === "aura"} data-on={token.auras?.length ? "" : undefined} aria-label="Token aura" title="Token aura ring" onClick={() => toggle("aura")}>
            <Icon name="aura" />
          </button>
        ) : null}
        {gm ? (
          <button type="button" className="control-icon" data-action="hud-lock" aria-pressed={Boolean(token.locked)} aria-label={token.locked ? "Unlock token" : "Lock token in place"} title={token.locked ? "Unlock token" : "Lock token in place"} onClick={() => group.forEach((item) => actions.updateToken(item.id, { locked: !token.locked }))}>
            <Icon name={token.locked ? "lock" : "unlock"} />
          </button>
        ) : null}
        {gm ? (
          <button
            type="button"
            className="control-icon"
            data-action="hud-duplicate"
            aria-label="Duplicate token"
            title="Duplicate token (Ctrl+D)"
            onClick={() => {
              for (const item of group) {
                actions.placeToken(item.recordId, item.x + 50, item.y + 50, item.name, {
                  squares: item.squares,
                  ...(item.w ? { w: item.w, h: item.h } : {}),
                  faction: item.faction,
                  hidden: item.hidden,
                  elevation: item.elevation,
                  facing: item.facing,
                  light: item.light,
                  auras: item.auras,
                  flipX: item.flipX,
                  flipY: item.flipY,
                  bar2: item.bar2,
                  ...(item.artId ? { art: item.artId } : {}),
                  ...(item.artScale ? { artScale: item.artScale } : {}),
                  ...(item.unidentified ? { unidentified: item.unidentified } : {}),
                });
              }
              onClose();
            }}
          >
            <Icon name="copy" />
          </button>
        ) : null}
        {gm ? (
          <button type="button" className="control-icon" data-action="hud-hide" aria-pressed={token.hidden} aria-label={token.hidden ? "Show to players" : "Hide from players"} title={token.hidden ? "Show to players (H)" : "Hide from players (H)"} onClick={() => group.forEach((item) => actions.updateToken(item.id, { hidden: !token.hidden }))}>
            <Icon name={token.hidden ? "eye-off" : "eye"} />
          </button>
        ) : null}
        {whisperTo && onWhisper ? (
          <button type="button" className="control-icon" data-action="hud-whisper" data-whisper-to={whisperTo} aria-label={`Whisper to ${whisperTo}`} title={`Whisper to ${whisperTo}: only you and they read it${whisperTo === "GM" || gm ? "" : " (and the GM)"}`} onClick={() => { onWhisper(whisperTo); onClose(); }}>
            <Icon name="whisper" />
          </button>
        ) : null}
        {gm || token.mine ? (
          <button type="button" className="control-icon" data-action="hud-more" aria-label="All options" title="All options" onClick={onMore}>
            <Icon name="settings" />
          </button>
        ) : null}
      </div>
      <div className="token-hud-col right">
        {gm ? (
          <button
            type="button"
            className="control-icon"
            data-action="hud-combat"
            aria-pressed={Boolean(entryId)}
            aria-label={entryId ? "Take out of combat" : "Add to combat"}
            title={entryId ? "Take out of combat" : "Add to combat"}
            onClick={() => {
              for (const item of group) {
                const entry = item.id === token.id ? entryId : entryOf(item);
                if (entryId) {
                  if (entry) actions.ct("remove", { id: entry });
                } else if (!entry) actions.ct("add", item.recordId ? { recordId: item.recordId } : { entry: { name: item.name, faction: item.faction === "none" ? "foe" : item.faction, hp: 1, ac: 10, tokenId: item.id } });
              }
            }}
          >
            <Icon name="combat" />
          </button>
        ) : null}
        <button type="button" className="control-icon" data-action="hud-target" aria-pressed={targeted} aria-label={targeted ? "Drop target" : "Target"} title={targeted ? "Drop target" : "Target (Ctrl+click)"} onClick={() => actions.ct("target", { tokenId: token.id })}>
          <Icon name="target" />
        </button>
        {gm || token.mine ? (
          <button type="button" className="control-icon" data-action="hud-effects" aria-pressed={palette === "effects"} aria-label="Effects" title="Effects" onClick={() => toggle("effects")}>
            <Icon name="flask" />
          </button>
        ) : null}
        {onAct ? (
          <button type="button" className="control-icon" data-action="hud-act" aria-label="Act on it" title="Act on it: your character targets it and your sheet opens where your attacks and spells are" onClick={() => { onAct(); onClose(); }}>
            <Icon name="wand" />
          </button>
        ) : null}
        {onSheet ? (
          <button type="button" className="control-icon" data-action="hud-sheet" aria-label="Open its sheet" title="Open its sheet (double-click)" onClick={onSheet}>
            <Icon name="character" />
          </button>
        ) : null}
      </div>
      {(gm || token.mine) && entryId ? (
        <input
          className="token-hud-hp"
          type="text"
          inputMode="numeric"
          value={hp}
          placeholder={token.health?.status ?? "HP"}
          aria-label="Damage (-7) or healing (+7)"
          title="Type -7 for damage or +7 for healing, then Enter"
          data-field="hud-hp"
          onChange={(event) => setHp(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) applyHp();
          }}
        />
      ) : null}
      {palette === "aura" && gm ? (
        <div className="token-hud-palette token-aura-palette" role="group" aria-label="Token aura">
          <label>
            Radius ({units})
            <input type="number" min={0} max={500} step={cellDist} value={auraRadius} onChange={(event) => setAuraRadius(Math.max(0, Number(event.target.value) || 0))} />
          </label>
          <label>
            Color
            <input type="color" value={auraColor} onChange={(event) => setAuraColor(event.target.value)} />
          </label>
          <label className="aura-gm-check">
            <input type="checkbox" checked={auraGmOnly} onChange={(event) => setAuraGmOnly(event.target.checked)} /> GM only
          </label>
          <div className="aura-actions">
            <button type="button" data-action="aura-apply" onClick={() => { actions.updateToken(token.id, { auras: auraRadius > 0 ? [{ radius: auraRadius, color: auraColor, gmOnly: auraGmOnly }] : [] }); setPalette(null); }}>
              Apply
            </button>
            {token.auras?.length ? (
              <button type="button" data-action="aura-clear" onClick={() => { actions.updateToken(token.id, { auras: [] }); setPalette(null); }}>
                Clear
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      {palette === "light" ? (
        <div className="token-hud-palette" role="menu" aria-label="Light">
          {lightOptions.map(([key, label]) => (
            <button key={key} type="button" role="menuitemradio" aria-checked={lightKey === key || (lightKey === "light-spell" && key === "light") || (lightKey === "light" && key === "light-spell")} data-light={key} onClick={() => actions.updateToken(token.id, { light: key })}>
              {label}
            </button>
          ))}
        </div>
      ) : null}
      {palette === "effects" ? (
        <div className="token-hud-palette effects token-menu-effects" role="group" aria-label={`${token.name}'s effects`}>
          <ConditionGrid session={actions as unknown as Session} at={{ tokenId: token.id }} />
          <BuffBar session={actions as unknown as Session} at={{ tokenId: token.id }} />
        </div>
      ) : null}
    </div>
  );
}
