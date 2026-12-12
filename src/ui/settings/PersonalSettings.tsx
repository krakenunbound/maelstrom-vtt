import { diceStore } from "../../dice/diceStore";
import { PALETTE } from "../../dice/DiceWindow";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Session } from "../../session/useSession";
import { getUiScale, setUiScale } from "../chatCommands";
import { TEXT_SIZE_MAX, TEXT_SIZE_MIN } from "../accessibility";
import { SettingRow, SettingsSection, Toggle } from "../SettingsParts";
import { GM } from "../gmTitle";
import { COMBAT_VFX_CATEGORIES, combatVfxPrefs, combatVfxTestBus, type LocalStageFxMode, type LocalVfxMode, type LocalVfxQuality } from "../../table/combatVfxPrefs";

// Settings, as FG's settings cog: a button for each thing to set. Everyone
// sets their own dice; the GM also sets what the whole table sees.
// You at the table (every seat): your colour (your token's ring, your pings,
// your drawings on the map, for everyone) and what happens when your turn
// comes round. Kept with your name by the GM's app, so they follow you.
// How big everything on this screen is (also /scaleui): smaller fits more on it.
function UiScaleRow() {
  const [scale, setScale] = useState(() => Math.round(getUiScale() * 100));
  const apply = (value: number) => setUiScale(Math.min(200, Math.max(50, value)) / 100);
  return (
    <SettingRow label="UI scale" hint="How big everything is: windows, text and pictures. Smaller fits more on the screen. It follows your account, like your window layout: the app or any browser you sit down at." className="settings-ui-scale">
      <input type="range" min={50} max={150} step={5} value={Math.min(150, scale)} aria-label="UI scale (slider)" data-setting="ui-scale-slider" onChange={(event) => setScale(Number(event.target.value))} onPointerUp={() => apply(scale)} onKeyUp={() => apply(scale)} />
      <input type="number" className="set-number" min={50} max={200} step={5} value={scale} aria-label="UI scale (percent)" data-setting="ui-scale" onChange={(event) => setScale(Number(event.target.value))} onBlur={() => apply(scale)} onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) apply(scale); }} />
      <span className="set-unit">%</span>
    </SettingRow>
  );
}

// Accessibility, each person's own (kept with their name by the GM's app): text size apart from the UI scale, less
// motion, and a palette told apart without red and green (src/ui/accessibility.ts applies them).
export function AccessibilitySettings() {
  const settings = useSyncExternalStore(diceStore.subscribe, diceStore.settings);
  const [size, setSize] = useState(() => Math.round((settings.textSize ?? 1) * 100));
  useEffect(() => setSize(Math.round((settings.textSize ?? 1) * 100)), [settings.textSize]);
  const apply = (value: number) => diceStore.update({ textSize: Math.min(TEXT_SIZE_MAX * 100, Math.max(TEXT_SIZE_MIN * 100, Math.round(value))) / 100 });
  return (
    <SettingsSection title="Accessibility" setting="accessibility">
      <SettingRow label="Text size" hint="Makes the words bigger or smaller without changing the rest of the screen (the UI scale above changes everything)." className="settings-ui-scale">
        <input type="range" min={TEXT_SIZE_MIN * 100} max={TEXT_SIZE_MAX * 100} step={5} value={size} aria-label="Text size (slider)" data-setting="text-size-slider" onChange={(event) => setSize(Number(event.target.value))} onPointerUp={() => apply(size)} onKeyUp={() => apply(size)} />
        <input type="number" className="set-number" min={TEXT_SIZE_MIN * 100} max={TEXT_SIZE_MAX * 100} step={5} value={size} aria-label="Text size (percent)" data-setting="text-size" onChange={(event) => setSize(Number(event.target.value))} onBlur={() => apply(size)} onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) apply(size); }} />
        <span className="set-unit">%</span>
      </SettingRow>
      <SettingRow label="Reduce motion" hint="Stops looping animations and shows token effects as still icons; the 3D dice still roll, without trails or flares. Follow this device uses your system's own setting; Don't reduce stops the extra calming here (parts your system calms stay calm).">
        <select value={settings.reduceMotion ?? "system"} onChange={(event) => diceStore.update({ reduceMotion: event.target.value as "system" | "on" | "off" })} aria-label="Reduce motion" data-setting="reduce-motion">
          <option value="system">Follow this device</option>
          <option value="on">Reduce</option>
          <option value="off">Don't reduce</option>
        </select>
      </SettingRow>
      <Toggle label="Colour-blind-safe colours" hint="Friends blue, neutrals yellow, foes orange; health from blue to orange to vermillion; enemy targets vermillion. Player colours stay as chosen." checked={settings.colorSafe === true} onChange={(on) => diceStore.update({ colorSafe: on })} setting="color-safe" />
    </SettingsSection>
  );
}

export function YouAtTheTable({ session }: { session: Session }) {
  const settings = useSyncExternalStore(diceStore.subscribe, diceStore.settings);
  const vfxLocal = useSyncExternalStore(combatVfxPrefs.subscribe, combatVfxPrefs.get);
  const vfxStatus = combatVfxPrefs.statusSummary(session.options.combatVfx);
  const gm = session.role === "dm";
  const allowManual = gm || Boolean(session.options.allowPlayerManualDice);
  return (
    <SettingsSection title="You at the table" setting="you">
      <div className="set-row set-colours">
        <span className="set-text">
          <span className="set-label">Your colour</span>
          <span className="set-hint">Rings your tokens and colours your pings and drawings, so everyone knows who is who.</span>
        </span>
        <div className="you-colours" role="radiogroup" aria-label="Your colour">
          <button type="button" role="radio" aria-checked={settings.color === null} className={settings.color === null ? "swatch mine on" : "swatch mine"} title="The table's colour for your name" data-you-color="default" onClick={() => diceStore.update({ color: null })}>
            Auto
          </button>
          {PALETTE.map((color) => (
            <button key={color} type="button" role="radio" aria-checked={settings.color === color} aria-label={`Colour ${color}`} className={settings.color === color ? "swatch on" : "swatch"} style={{ background: color }} data-you-color={color} onClick={() => diceStore.update({ color })} />
          ))}
          <label className="you-other" title="Pick any colour">
            <input type="color" aria-label="Pick your colour" value={settings.color ?? "#e8c46a"} onChange={(event) => diceStore.update({ color: event.target.value })} />
          </label>
        </div>
      </div>
      <UiScaleRow />
      <SettingRow label="3D dice on table (this screen)" hint="Follow the table setting, or switch 3D dice off on a slower device so rolls go straight to chat.">
        <select
          value={settings.diceInChatLocal === true ? "chat" : settings.diceInChatLocal === false ? "3d" : ""}
          onChange={(event) => diceStore.update({ diceInChatLocal: event.target.value === "chat" ? true : event.target.value === "3d" ? false : null })}
          aria-label="3D dice override"
          data-setting="dice-in-chat-local"
        >
          <option value="">Follow the table</option>
          <option value="3d">Show 3D dice</option>
          <option value="chat">Chat only (faster)</option>
        </select>
      </SettingRow>
      <Toggle label="Dice trails" hint="Themed particle trails and bounce effects behind rolling 3D dice on this screen." setting="dice-trails" checked={settings.trails !== false} onChange={(on) => diceStore.update({ trails: on })} />
      <SettingRow label="Token effects (this screen)" hint="Follow the table setting, or reduce animated token effects on your screen.">
        <select value={settings.tokenEffectsLocal ?? ""} onChange={(event) => diceStore.update({ tokenEffectsLocal: event.target.value as "" | "full" | "icons" | "off" })} aria-label="Token effects override" data-setting="token-effects-local">
          <option value="">Follow the table</option>
          <option value="full">Animated</option>
          <option value="icons">Icons only</option>
          <option value="off">Off</option>
        </select>
      </SettingRow>
      <SettingRow label="Combat map VFX (this device)" hint="Auto-detects slow or software-rendered laptops and pauses heavy map animations automatically. Choosing any option manually locks your choice permanently across future sessions.">
        <select value={vfxLocal.mode} onChange={(event) => combatVfxPrefs.setMode(event.target.value as LocalVfxMode)} aria-label="Combat map VFX on this device" data-setting="combat-vfx-local">
          <option value="auto">Auto (Smart hardware detect)</option>
          <option value="follow">Follow table (Always allow)</option>
          <option value="custom">Custom (Pick my categories)</option>
          <option value="off">Off on this device</option>
        </select>
      </SettingRow>
      <div className={`vfx-status-note${vfxStatus.active ? " active" : ""}`} data-vfx-local-status>
        <span>{vfxStatus.text}</span>
        <span style={{ display: "inline-flex", gap: 6, flexShrink: 0 }}>
          {vfxLocal.manualOverride ? (
            <button type="button" className="ghost" data-action="vfx-reset-auto" onClick={() => combatVfxPrefs.resetAuto()}>
              Reset to Auto
            </button>
          ) : null}
          <button type="button" className="ghost" data-action="vfx-local-test" title="Preview a spell burst on your open map (only visible on your screen)" onClick={() => combatVfxTestBus.fire("fireball")}>
            Test locally
          </button>
        </span>
      </div>
      {vfxLocal.mode !== "off" ? (
        <SettingRow label="Combat VFX quality (this device)" hint="Light reduces particle count for older laptops; Auto matches your GPU.">
          <select value={vfxLocal.quality} onChange={(event) => combatVfxPrefs.setQuality(event.target.value as LocalVfxQuality)} aria-label="Combat VFX quality" data-setting="combat-vfx-quality">
            <option value="auto">Auto</option>
            <option value="full">Full</option>
            <option value="light">Light (faster)</option>
          </select>
        </SettingRow>
      ) : null}
      {vfxLocal.mode === "custom" ? (
        <div className="vfx-category-grid" data-vfx-local-categories>
          {COMBAT_VFX_CATEGORIES.map((cat) => (
            <label key={cat.id} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }} title={cat.hint}>
              <input
                type="checkbox"
                checked={vfxLocal.categories[cat.id] !== false}
                data-local-vfx-cat={cat.id}
                onChange={(e) => combatVfxPrefs.setCategory(cat.id, e.target.checked)}
              />
              {cat.label}
            </label>
          ))}
        </div>
      ) : null}
      <SettingRow label="Theater Stage (this screen)" hint="Show the GM's Theater of the Mind backdrop, dim it for crisp window contrast, or hide it completely on your screen. Never alters your open windows.">
        <select value={settings.stageDisplayLocal ?? ""} onChange={(event) => diceStore.update({ stageDisplayLocal: event.target.value as "" | "show" | "dim" | "hide" })} aria-label="Theater stage display" data-setting="stage-display-local">
          <option value="">Show stage</option>
          <option value="dim">Dim stage (extra window contrast)</option>
          <option value="hide">Hide stage on my screen</option>
        </select>
      </SettingRow>
      <SettingRow label="Stage weather (this device)" hint="Auto pauses weather shaders on low-spec devices; manual choice sticks across sessions.">
        <select value={vfxLocal.stageWeather} onChange={(event) => combatVfxPrefs.setStageWeather(event.target.value as LocalStageFxMode)} aria-label="Stage weather" data-setting="stage-weather-local">
          <option value="auto">Auto (Smart hardware detect)</option>
          <option value="on">Always on</option>
          <option value="off">Off on this device</option>
        </select>
      </SettingRow>
      <SettingRow label="Stage motion / pan (this device)" hint="Gentle Ken Burns slow drift on Theater backdrops.">
        <select value={vfxLocal.stageMotion} onChange={(event) => combatVfxPrefs.setStageMotion(event.target.value as LocalStageFxMode)} aria-label="Stage motion" data-setting="stage-motion-local">
          <option value="auto">Auto (Smart hardware detect)</option>
          <option value="on">Always on</option>
          <option value="off">Still backdrop</option>
        </select>
      </SettingRow>
      <SettingRow label="Auto-tuck battle map in Theater Mode" hint="When the GM launches a Theater Act, tuck your docked map window into the tray and restore it when Theater Mode ends (popped-out monitor maps are never touched).">
        <select value={settings.stageAutoHideMapLocal ?? ""} onChange={(event) => diceStore.update({ stageAutoHideMapLocal: event.target.value as "" | "yes" | "no" })} aria-label="Auto-tuck map in Theater Mode" data-setting="stage-auto-tuck-local">
          <option value="">Follow the GM's setting</option>
          <option value="yes">Yes — tuck docked map into tray</option>
          <option value="no">No — keep my map window open</option>
        </select>
      </SettingRow>
      <SettingRow label="Dice tower (this screen)" hint="Follow the table setting, or choose whether your dice tower sits in the chat or floats on the table.">
        <select
          value={settings.towerExternalLocal === true ? "external" : settings.towerExternalLocal === false ? "chat" : ""}
          onChange={(event) => diceStore.update({ towerExternalLocal: event.target.value === "external" ? true : event.target.value === "chat" ? false : null })}
          aria-label="Dice tower override"
          data-setting="tower-external-local"
        >
          <option value="">Follow the table</option>
          <option value="chat">In the chat</option>
          <option value="external">Floating on the table</option>
        </select>
      </SettingRow>
      <Toggle label="Chime on your turn" hint="A soft chime when your turn comes round in combat." setting="turn-sound" checked={settings.turnSound !== false} onChange={(on) => diceStore.update({ turnSound: on })} />
      <Toggle label="Chime on a whisper" hint="A soft chime when someone whispers to you." setting="whisper-sound" checked={settings.whisperSound !== false} onChange={(on) => diceStore.update({ whisperSound: on })} />
      {allowManual ? (
        <Toggle label="Type in my own dice" hint="Roll your own dice at the table: a roll from the dice tray, the chat, a character sheet or the combat tracker asks for the faces they show." setting="manual-dice" checked={Boolean(settings.manualDice)} onChange={(on) => diceStore.update({ manualDice: on })} />
      ) : null}
      <Toggle label="Read aloud on screen" hint={GM("The GM's read-aloud text also pops up over the map in a bubble (it is always in the chat).")} setting="read-aloud-popup" checked={settings.readAloud !== false} onChange={(on) => diceStore.update({ readAloud: on })} />
      <Toggle label="Banner on your turn" hint="Your name across the screen when it is your turn." setting="turn-banner" checked={settings.turnBanner !== false} onChange={(on) => diceStore.update({ turnBanner: on })} />
      <Toggle label="Whose turn it is" hint="The portrait of whoever acts next, and the round as it begins, for a moment on every turn." setting="turn-card" checked={settings.turnCard !== false} onChange={(on) => diceStore.update({ turnCard: on })} />
      <SettingRow label="At your turn, the map" hint="When your turn comes round the map moves to your token, or moves to it and selects it, or stays where it is.">
        <select value={settings.turnFocus ?? "on"} onChange={(event) => diceStore.update({ turnFocus: event.target.value as "on" })} aria-label="At your turn, the map" data-setting="turn-focus">
          <option value="on">Centres on your token</option>
          <option value="select">Centres on it and selects it</option>
          <option value="off">Stays where it is</option>
        </select>
      </SettingRow>
      <Toggle label="Damage and healing over tokens" hint="The numbers float up from a token as it is hurt or healed." setting="token-floats" checked={settings.tokenFloats !== false} onChange={(on) => diceStore.update({ tokenFloats: on })} />
      <Toggle label="Speech over tokens" hint="What a character or creature says shows in a bubble over its token as well as in the chat." setting="speech-bubbles" checked={settings.speechBubbles !== false} onChange={(on) => diceStore.update({ speechBubbles: on })} />
      <Toggle label="Use the Alt key" hint="Alt at the table: a token dragged without snapping, Alt+Enter for out of character. Off when another program uses Alt (a voice chat's overlay)." setting="use-alt" checked={settings.useAlt !== false} onChange={(on) => diceStore.update({ useAlt: on })} />
      <Toggle label="Short effect summary" hint="On the combat tracker: each effect as its first part (* when there is more), its time and [T] when it is targeted. Off: the whole effect." setting="effects-short" checked={settings.effectsShort !== false} onChange={(on) => diceStore.update({ effectsShort: on })} />
      <Toggle label="Reopen my windows" hint="The windows you had open when you left open again when you come back to this table." setting="reopen-windows" checked={settings.reopenWindows !== false} onChange={(on) => diceStore.update({ reopenWindows: on })} />
      <SettingRow label="Combat toasts" hint="A note in the corner for attacks, damage and effects, for so many seconds.">
        <select value={settings.toastCombat ?? 0} onChange={(event) => diceStore.update({ toastCombat: Number(event.target.value) })} aria-label="Combat toasts" data-setting="toast-combat">
          <option value={0}>None</option>
          <option value={3}>3 seconds</option>
          <option value={5}>5 seconds</option>
          <option value={10}>10 seconds</option>
        </select>
      </SettingRow>
      <SettingRow label="Record toasts" hint="A note in the corner when a record is added or deleted, for so many seconds.">
        <select value={settings.toastInterface ?? 3} onChange={(event) => diceStore.update({ toastInterface: Number(event.target.value) })} aria-label="Record toasts" data-setting="toast-interface">
          <option value={0}>None</option>
          <option value={3}>3 seconds</option>
          <option value={5}>5 seconds</option>
          <option value={10}>10 seconds</option>
        </select>
      </SettingRow>
      <SettingRow label="Combat list" hint="During a fight, the creatures to come in turn order along the top of the table (the round's end marked).">
        <select value={settings.combatList ?? 6} onChange={(event) => diceStore.update({ combatList: Number(event.target.value) })} aria-label="Combat list" data-setting="combat-list">
          <option value={0}>None</option>
          <option value={6}>6</option>
          <option value={8}>8</option>
          <option value={10}>10</option>
          <option value={12}>12</option>
        </select>
      </SettingRow>
      <SettingRow label="Speech bubble time" hint="How long a bubble stays over a token.">
        <select value={settings.speechSeconds ?? 0} onChange={(event) => diceStore.update({ speechSeconds: Number(event.target.value) })} aria-label="Speech bubble time" data-setting="speech-seconds">
          <option value={0}>As long as it takes to read</option>
          <option value={3}>3 seconds</option>
          <option value={5}>5 seconds</option>
          <option value={10}>10 seconds</option>
          <option value={20}>20 seconds</option>
        </select>
      </SettingRow>
    </SettingsSection>
  );
}
