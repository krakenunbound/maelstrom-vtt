import { tellUser } from "./Ask";
import type { StudioSettings } from "../kraken";
import { pickerPreview, usePreviewed, type PreviewKey } from "./pickerPreview";
import { diceStore, type DiceLook } from "../dice/diceStore";
import { dicePacks } from "../dice/dicePacks";
import { DiceWindow, PALETTE } from "../dice/DiceWindow";
import { TOWER_LOOKS, TowerArt, towerLook } from "./TowerArt";
import { useEffect, useMemo, useState, useSyncExternalStore, type DragEvent, useRef } from "react";
import { cardsStore } from "../cards/cardsStore";
import type { DecalItem, PictureKind, Session, WallpaperFit } from "../session/useSession";
import { Emblem } from "./Emblem";
import { getUiScale, setUiScale } from "./chatCommands";
import { TEXT_SIZE_MAX, TEXT_SIZE_MIN } from "./accessibility";
import { SettingRow, SettingsSection, Toggle } from "./SettingsParts";
import { manifestOf, PANELS } from "../rulesets";
import { TokenOptionsSection } from "../table/TokenOptions";
import { BookkeepingSettings } from "../bookkeeping/BookkeepingSettings";
import { KritsWindow } from "../combat/KritsWindow";
import { DeathMarkersWindow } from "../combat/DeathMarkersWindow";
import { rulesetFor } from "../../shared/rulesets/registry.mjs";
import { ALL_TRAY_IDS, defaultTrayIdsFor, resolveTrayIdsFor } from "../../shared/rulesets/diceTray.mjs";
import { choicesOf, gameOptionsFor, optionValue, type GameOption } from "../../shared/rulesets/gameOptions.mjs";
import { gameLanguages } from "../../shared/text/languages.mjs";
import { GM } from "./gmTitle";
import { agentCommands } from "./agentCommands";
import { TABLE_THEMES, resolveThemeDice, rulesetThemeFor, themeInfoOf } from "./themes";
import { loadCustomThemes, persistCustomThemes, type CustomTheme, type ThemeColors } from "./customThemes";
import { FRAME_STYLES, frameStyleInfoOf } from "./frameStyles";
import { LicensesSection } from "./Licenses";
import {
  COMBAT_VFX_CATEGORIES,
  DEFAULT_TABLE_COMBAT_VFX,
  combatVfxPrefs,
  combatVfxTestBus,
  type LocalStageFxMode,
  type LocalVfxMode,
  type LocalVfxQuality,
} from "../table/combatVfxPrefs";
import { useWindows } from "./Windows";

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
function AccessibilitySettings() {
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

function YouAtTheTable({ session }: { session: Session }) {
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

type SettingsTab =
  | "you"
  | "themes"
  | "dice"
  | "decal"
  | "wallpaper"
  | "gmicon"
  | "combat"
  | "tokens"
  | "krits"
  | "deathmarkers"
  | "bookkeeping"
  | "party"
  | "chat"
  | "rules";

type SettingsSearchItem = {
  id: string;
  tab: SettingsTab;
  tabLabel: string;
  label: string;
  hint: string;
  keywords?: string;
  setting?: string;
  gameOption?: string;
};

const STATIC_SETTINGS_INDEX: Omit<SettingsSearchItem, "tabLabel">[] = [
  // You
  { id: "you-color", tab: "you", label: "Your colour", hint: "Rings your tokens and colours your pings and drawings.", keywords: "color ring ping drawing swatch", setting: "you" },
  { id: "ui-scale", tab: "you", label: "UI scale", hint: "How big everything is: windows, text and pictures.", keywords: "zoom size scaleui interface", setting: "ui-scale" },
  { id: "dice-in-chat-local", tab: "you", label: "3D dice on table (this screen)", hint: "Follow the table setting, or switch 3D dice off on a slower device.", keywords: "3d dice performance chat faster", setting: "dice-in-chat-local" },
  { id: "dice-trails", tab: "you", label: "Dice trails", hint: "Themed particle trails and bounce effects behind rolling 3D dice.", keywords: "particles bounce effects", setting: "dice-trails" },
  { id: "token-effects-local", tab: "you", label: "Token effects (this screen)", hint: "Follow the table setting, or reduce animated token effects on your screen.", keywords: "animations icons", setting: "token-effects-local" },
  { id: "combat-vfx-local", tab: "you", label: "Combat map VFX (this device)", hint: "Smart hardware auto-detection and personal overrides for spell and attack animations on the map.", keywords: "vfx spell attack projectile fireball laptop performance auto", setting: "combat-vfx-local" },
  { id: "stage-display-local", tab: "you", label: "Theater Stage (this screen)", hint: "Show, dim, or hide the Theater of the Mind backdrop on your own screen.", keywords: "theater stage totm backdrop landing scene", setting: "stage-display-local" },
  { id: "tower-external-local", tab: "you", label: "Dice tower (this screen)", hint: "Choose whether your dice tower sits in the chat or floats on the table.", keywords: "floating chat", setting: "tower-external-local" },
  { id: "turn-sound", tab: "you", label: "Chime on your turn", hint: "A soft chime when your turn comes round in combat.", keywords: "audio alert sound notification", setting: "turn-sound" },
  { id: "whisper-sound", tab: "you", label: "Chime on a whisper", hint: "A soft chime when someone whispers to you.", keywords: "audio pm message notification", setting: "whisper-sound" },
  { id: "manual-dice", tab: "you", label: "Type in my own dice", hint: "Roll your own physical dice at the table and type the faces.", keywords: "manual physical dice", setting: "manual-dice" },
  { id: "read-aloud-popup", tab: "you", label: "Read aloud on screen", hint: "The GM's read-aloud text also pops up over the map in a bubble.", keywords: "boxed text popup story", setting: "read-aloud-popup" },
  { id: "turn-banner", tab: "you", label: "Banner on your turn", hint: "Your name across the screen when it is your turn.", keywords: "combat alert", setting: "turn-banner" },
  { id: "turn-card", tab: "you", label: "Whose turn it is", hint: "The portrait of whoever acts next, and the round as it begins.", keywords: "turn portrait round", setting: "turn-card" },
  { id: "turn-focus", tab: "you", label: "At your turn, the map", hint: "Move the map to your token, select it, or stay where it is.", keywords: "center camera pan focus token", setting: "turn-focus" },
  { id: "token-floats", tab: "you", label: "Damage and healing over tokens", hint: "Floating numbers over tokens as they are hurt or healed.", keywords: "floating numbers hp", setting: "token-floats" },
  { id: "speech-bubbles", tab: "you", label: "Speech over tokens", hint: "Show what a character or creature says in a bubble over its token.", keywords: "chat talk bubble", setting: "speech-bubbles" },
  { id: "use-alt", tab: "you", label: "Use the Alt key", hint: "Drag tokens without grid snapping, Alt+Enter for OOC.", keywords: "hotkey shortcut snap", setting: "use-alt" },
  { id: "effects-short", tab: "you", label: "Short effect summary", hint: "Compact effect summaries on the combat tracker.", keywords: "conditions buffs tracker", setting: "effects-short" },
  { id: "reopen-windows", tab: "you", label: "Reopen my windows", hint: "Reopen windows you had open when you come back to this table.", keywords: "layout restore remember", setting: "reopen-windows" },
  { id: "toast-combat", tab: "you", label: "Combat toasts", hint: "Corner notification for attacks, damage and effects.", keywords: "notifications popup", setting: "toast-combat" },
  { id: "toast-interface", tab: "you", label: "Record toasts", hint: "Corner notification when a record is added or deleted.", keywords: "notifications popup", setting: "toast-interface" },
  { id: "combat-list", tab: "you", label: "Combat list", hint: "Upcoming creatures in turn order along the top of the table.", keywords: "initiative bar strip", setting: "combat-list" },
  { id: "speech-seconds", tab: "you", label: "Speech bubble time", hint: "How long a speech bubble stays over a token.", keywords: "duration chat", setting: "speech-seconds" },
  { id: "text-size", tab: "you", label: "Text size", hint: "Accessibility: makes words bigger or smaller without changing UI scale.", keywords: "font accessibility larger", setting: "text-size" },
  { id: "reduce-motion", tab: "you", label: "Reduce motion", hint: "Accessibility: stops looping animations and calms token effects.", keywords: "accessibility animation", setting: "reduce-motion" },
  { id: "color-safe", tab: "you", label: "Colour-blind-safe colours", hint: "Accessibility: colour-blind-safe palette for friends, foes and health.", keywords: "colorblind accessibility palette", setting: "color-safe" },
  { id: "cards", tab: "you", label: "Spells and weapons as cards", hint: "Show spells and weapons as painted ability cards on the sheet.", keywords: "ability cards deck", setting: "cards" },
  { id: "card-effects", tab: "you", label: "Card effects", hint: "Flips, foil and sparks on ability cards.", keywords: "ability cards", setting: "card-effects" },
  // Themes
  { id: "themes-pick", tab: "themes", label: "Tabletop theme", hint: "Window borders, wallpapers, fonts, decals, and light or dark mode.", keywords: "dark mode light mode skin parchment look", setting: "theme" },
  { id: "sheet-style", tab: "themes", label: "Character sheet style", hint: "Choose Ledger or Herald look for your character sheets.", keywords: "ledger herald theme look", setting: "theme" },
  // Dice
  { id: "dice-skins", tab: "dice", label: "3D dice skins, sets & colours", hint: "Pick your dice set, colours, presets and quality.", keywords: "dice color material metal glass", setting: "dice" },
  { id: "dice-tray", tab: "dice", label: "Dice shown on the tray", hint: "Match this game's dice automatically, show all standard dice, or pick custom dice for the table.", keywords: "dice tray d6 d20 d66 ruleset hide extra", setting: "dice-tray" },
  { id: "allow-player-manual-dice", tab: "dice", label: "Allow players to enter manual dice", hint: "Let players type in physical dice results.", keywords: "physical dice", setting: "allow-player-manual-dice" },
  { id: "dice-hold", tab: "dice", label: "Dice stay on the table", hint: "Seconds landed 3D dice stay before they fade.", keywords: "fade duration linger", setting: "dice-hold" },
  { id: "dice-in-chat", tab: "dice", label: "Dice roll in the chat only", hint: "No 3D dice across the table: every roll goes straight to chat.", keywords: "disable 3d dice", setting: "dice-in-chat" },
  { id: "typed-dice", tab: "dice", label: "Dice by type", hint: "Colour damage dice by damage type (fire, cold, necrotic) and creature type.", keywords: "fire cold damage color", setting: "typed-dice" },
  { id: "reveal-gm-rolls", tab: "dice", label: "Players see your rolls", hint: "Hide or show GM rolls and creature attacks, damage and saves.", keywords: "secret hidden gm dm rolls", setting: "reveal-gm-rolls" },
  { id: "results-to-players", tab: "dice", label: "Players see results", hint: "Whether hit/miss and save success are shown to players.", keywords: "hit miss save result", setting: "results-to-players" },
  // Decal, Wallpaper, GM Icon (Dice Tower is inside the Dice hub)
  { id: "decal-pick", tab: "decal", label: "Background decal", hint: "Choose the emblem or picture on the table's background.", keywords: "logo emblem center", setting: "decal" },
  { id: "wallpaper-pick", tab: "wallpaper", label: "Desktop wallpaper", hint: "Choose the tabletop background texture or artwork.", keywords: "background texture image", setting: "wallpaper" },
  { id: "gmicon-pick", tab: "gmicon", label: "GM icon", hint: "Choose the GM's portrait icon shown in chat.", keywords: "dm avatar chat icon", setting: "gmicon" },
  { id: "tower-external", tab: "dice", label: "Dice tower on the table", hint: "Float the dice tower on the tabletop or dock it in chat.", keywords: "secret hidden rolls float", setting: "tower-external" },
  { id: "tower-reveal", tab: "dice", label: "Players see their own tower rolls", hint: "Let players see what they rolled into the dice tower.", keywords: "secret hidden dice tower", setting: "tower-reveal" },
  { id: "tower-size", tab: "dice", label: "Dice tower size", hint: "Scale the tabletop dice tower larger or smaller (50%–250%).", keywords: "scale resize bigger smaller size dice tower", setting: "tower-size" },
  { id: "tower-look", tab: "dice", label: "Dice tower appearance", hint: "Pick the painted style or custom image for the dice tower.", keywords: "skin art image", setting: "tower-options" },
  // Combat
  { id: "clear-targets", tab: "combat", label: "Clear targets", hint: "When a creature's targets are cleared on the combat tracker.", keywords: "targeting attack turn", setting: "clear-targets" },
  { id: "remove-on-miss", tab: "combat", label: "Remove on miss", hint: "Remove missed targets after an attack.", keywords: "targeting attack", setting: "remove-on-miss" },
  { id: "init-group", tab: "combat", label: "Initiative", hint: "Roll initiative per creature, by creature kind, or by side.", keywords: "group side combat order", setting: "init-group" },
  { id: "npc-hp", tab: "combat", label: "Creatures' hit points", hint: "Use listed HP, rolled hit dice, or maximum HP when adding NPCs.", keywords: "monster hp roll max", setting: "npc-hp" },
  { id: "init-each-round", tab: "combat", label: "Roll initiative every round", hint: "Re-roll initiative at the start of each combat round.", keywords: "house rule reroll", setting: "init-each-round" },
  { id: "round-stop", tab: "combat", label: "Stop at the start of each round", hint: "Pause at the top of each new round before anyone acts.", keywords: "pause round", setting: "round-stop" },
  { id: "skip-dead", tab: "combat", label: "Skip turns", hint: "Skip dead and unconscious creatures or characters in turn order.", keywords: "dead unconscious", setting: "skip-dead" },
  { id: "npc-numbering", tab: "combat", label: "NPC numbering", hint: "Number duplicate creatures in order, randomly, or not at all.", keywords: "goblin 1 2 random", setting: "npc-numbering" },
  { id: "turnOrder", tab: "combat", label: "Players see the turn order", hint: "Show everyone's initiative, allies only, or none.", keywords: "initiative tracker", setting: "turnOrder" },
  { id: "ctHealthPc", tab: "combat", label: "Players see allies' health", hint: "Show hit points, status words, or nothing on the tracker.", keywords: "hp tracker", setting: "ctHealthPc" },
  { id: "ctHealthNpc", tab: "combat", label: "Players see enemies' health", hint: "Show hit points, status words, or nothing for enemies.", keywords: "monster hp tracker", setting: "ctHealthNpc" },
  { id: "woundCategories", tab: "combat", label: "Wound categories", hint: "Simple (Wounded/Heavy) or Detailed (Light/Moderate/Heavy/Critical).", keywords: "bloodied status", setting: "woundCategories" },
  { id: "healthColors", tab: "combat", label: "Health colours", hint: "Smooth gradient from green to red, or tiered wound colours.", keywords: "colors hp bar", setting: "healthColors" },
  { id: "turnEffects", tab: "combat", label: "Effects on the turn notice", hint: "Show all effects, conditions only, or none in turn chat notices.", keywords: "conditions chat", setting: "turnEffects" },
  { id: "skip-hidden", tab: "combat", label: "Skip hidden creatures", hint: "Hidden creatures do not get a turn in the tracker.", keywords: "invisible secret", setting: "skip-hidden" },
  { id: "turn-timer", tab: "combat", label: "Turn timer", hint: "Countdown timer for each turn in combat.", keywords: "clock seconds sandglass", setting: "turn-timer" },
  { id: "auto-apply", tab: "combat", label: "Apply damage", hint: "Apply damage and healing immediately or from the chat card button.", keywords: "healing hp chat card", setting: "auto-apply" },
  { id: "combat-vfx-mode", tab: "combat", label: "Combat & spell map VFX", hint: "Off by default. Enable all or specific attack, projectile, spell, healing, miss and crit map animations.", keywords: "vfx animations fireball arrow slash lightning spell attack", setting: "combat-vfx-mode" },
  // Tokens & Map
  { id: "theater-landing-enabled", tab: "tokens", label: "Campaign Landing Scene", hint: "Off by default. Show a Stage Act behind the desktop when no battle map is open.", keywords: "landing page scene stage theater welcome", setting: "theater-landing-enabled" },
  { id: "token-fog", tab: "tokens", label: "Fog of war", hint: "Remember explored areas dim on the map, or show only live sight.", keywords: "explored vision los map", setting: "token-fog" },
  { id: "token-effects", tab: "tokens", label: "Token effects", hint: "Animated effects on tokens (flames, frost, glow), icons only, or off.", keywords: "conditions fire frost aura", setting: "token-effects" },
  { id: "health-npc", tab: "tokens", label: "Creatures' health", hint: "Show bars, dots, numbers, or nothing on NPC tokens.", keywords: "hp bar dot monster", setting: "health-npc" },
  { id: "health-pc", tab: "tokens", label: "Characters' health", hint: "Show bars, dots, numbers, or nothing on player tokens.", keywords: "hp bar dot", setting: "health-pc" },
  { id: "health-gm", tab: "tokens", label: "Health you see", hint: "What the GM sees for health on tokens.", keywords: "hp bar dot dm", setting: "health-gm" },
  { id: "effectsNpc", tab: "tokens", label: "Creatures' effects", hint: "Effect icons on NPC tokens for players.", keywords: "conditions badges", setting: "effectsNpc" },
  { id: "effectsPc", tab: "tokens", label: "Characters' effects", hint: "Effect icons on PC tokens.", keywords: "conditions badges", setting: "effectsPc" },
  { id: "effectsGm", tab: "tokens", label: "Effects you see", hint: "How the GM sees effect icons on tokens.", keywords: "conditions badges dm", setting: "effectsGm" },
  { id: "token-fill", tab: "tokens", label: "Token size", hint: "Fill 80% or 100% of grid squares with token art.", keywords: "scale square fit", setting: "token-fill" },
  { id: "token-shape", tab: "tokens", label: "Token frame", hint: "Circle, square, hexagon, or frameless tokens.", keywords: "border shape ring", setting: "token-shape" },
  { id: "init-indicator", tab: "tokens", label: "Whose turn it is, on the map", hint: "Glow, turning ring, or nothing on the active token.", keywords: "active turn ring glow", setting: "init-indicator" },
  { id: "party-vision", tab: "tokens", label: "Party vision and movement", hint: "Share vision across all party tokens and let players move any of them.", keywords: "shared sight los", setting: "party-vision" },
  { id: "facing-indicator", tab: "tokens", label: "Facing arrows", hint: "Show direction arrow on token rims.", keywords: "rotation direction", setting: "facing-indicator" },
  { id: "token-names", tab: "tokens", label: "Token names", hint: "Show token nameplates on hover, always, or off.", keywords: "labels nameplate", setting: "token-names" },
  { id: "diagonal", tab: "tokens", label: "Diagonals", hint: "Diagonal distance rule: 1 square, 5-10-5, or straight line.", keywords: "ruler measuring grid distance", setting: "diagonal" },
  // Crits & Death Markers
  { id: "krits", tab: "krits", label: "Crits & Fumbles", hint: "Critical hits and fumbles on a natural 20 or 1.", keywords: "critical fumble nat 20 nat 1", setting: "krits" },
  { id: "death-markers-on", tab: "deathmarkers", label: "Leave death markers", hint: "Leave a bloodstain or marker on the map when a creature dies.", keywords: "corpse blood skull tomb", setting: "death-markers-on" },
  // Bookkeeping
  { id: "bookkeeping-ammo", tab: "bookkeeping", label: "Ammunition", hint: "Track arrows, bolts, bullets and recovery after fights.", keywords: "arrows bolts ammo", setting: "bookkeeping-ammo" },
  { id: "bookkeeping-consumables", tab: "bookkeeping", label: "Consumables", hint: "Spend potions, scrolls, wand charges and kit uses.", keywords: "potions scrolls charges", setting: "bookkeeping-consumables" },
  { id: "bookkeeping-rations", tab: "bookkeeping", label: "Rations and water", hint: "Consume rations and water on long rests and new days.", keywords: "food water exhaustion", setting: "bookkeeping-rations" },
  { id: "bookkeeping-light", tab: "bookkeeping", label: "Light from the pack", hint: "Require torches or lantern oil from inventory to light them.", keywords: "torch lantern oil", setting: "bookkeeping-light" },
  { id: "bookkeeping-encumbrance", tab: "bookkeeping", label: "Encumbrance and bag space", hint: "Carry weight, container capacity and load penalties.", keywords: "weight load carry", setting: "bookkeeping-encumbrance" },
  { id: "torch-timer", tab: "bookkeeping", label: "Torch burn timer", hint: "Count down burning torches, lanterns and candles in real time.", keywords: "light flame minutes", setting: "torch-timer" },
  { id: "bookkeeping-variant", tab: "bookkeeping", label: "Variant encumbrance", hint: "Stricter encumbered and heavily encumbered thresholds.", keywords: "weight load", setting: "bookkeeping-variant" },
  // Party
  { id: "party-details", tab: "party", label: "Players see the party's details", hint: "Show party members' abilities, HP, AC and senses on the Party Sheet.", keywords: "sheet stats hp ac", setting: "party-details" },
  { id: "party-carried", tab: "party", label: "Players see what the party carries", hint: "Show everyone's items and coins on the Party Sheet.", keywords: "inventory loot gold", setting: "party-carried" },
  { id: "party-by-initiative", tab: "party", label: "Party portraits in initiative order", hint: "Reorder top portraits into turn order during combat.", keywords: "top bar portraits", setting: "party-by-initiative" },
  { id: "party-shown", tab: "party", label: "Characters along the top", hint: "Show all characters or only players currently connected.", keywords: "portraits top bar", setting: "party-shown" },
  { id: "party-xp-mode", tab: "party", label: "Experience awards", hint: "Bank XP in the party sheet or award immediately.", keywords: "xp leveling", setting: "party-xp-mode" },
  { id: "currency-list", tab: "party", label: "Your coins (Currency)", hint: "Custom currency names, weights and coin values.", keywords: "gold silver copper money", setting: "currency-list" },
  // Chat
  { id: "gm-voice-active", tab: "chat", label: "Speak as the creature whose turn it is", hint: "Chat automatically speaks as the active NPC on its turn.", keywords: "voice speaker npc", setting: "gm-voice-active" },
  { id: "languages-list", tab: "chat", label: "Chat languages", hint: "Custom spoken languages for the chat language menu.", keywords: "elvish dwarvish fonts script", setting: "languages-list" },
  { id: "modifier-presets", tab: "chat", label: "Your modifiers", hint: "Custom quick modifier buttons beside the modifier box.", keywords: "bonus penalty cover bless", setting: "modifier-presets" },
];

export function SettingsWindow({ session }: { session: Session }) {
  const windows = useWindows();
  const gm = session.role === "dm";
  const [tab, setTab] = useState<SettingsTab>("you");
  const [search, setSearch] = useState("");
  const [activeMatch, setActiveMatch] = useState(0);
  const [pendingJump, setPendingJump] = useState<SettingsSearchItem | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const manifestSettings = manifestOf(session.ruleset).settings ?? [];
  const hasBookkeeping = gm && Boolean(rulesetFor(session.ruleset ?? "").bookkeeping);
  const gameOptions = useMemo(() => gameOptionsOf(session), [session.ruleset, session.role]);
  const hasGameOptions = gameOptions.length > 0;
  const hasHouseRules = gm && manifestSettings.some((item) => "component" in item && Boolean(PANELS[item.component]));
  const hasPlayerManifestPanels = !gm && manifestSettings.some((item) => "component" in item && !item.gm && Boolean(PANELS[item.component]));

  const tabs: { id: SettingsTab; setting?: string; label: string; title?: string; gmOnly?: boolean; show?: boolean }[] = [
    { id: "you", label: "You", title: "Your colour, UI scale, turn alerts, bubbles and ability cards" },
    { id: "themes", label: "Themes", title: "Choose a full table theme (window borders, wallpapers, fonts and light or dark mode)" },
    { id: "dice", label: "Dice", title: gm ? "Your 3D dice skins, sets, dice tower and table dice rules" : "Your 3D dice skins, presets, colours and quality" },
    { id: "decal", label: "Background Decal", gmOnly: true },
    { id: "wallpaper", label: "Desktop Wallpaper", gmOnly: true },
    { id: "gmicon", label: GM("GM Icon"), gmOnly: true },
    { id: "combat", label: "Combat", title: "Combat tracker, targeting, initiative, NPC HP and wound display", gmOnly: true },
    { id: "tokens", label: "Tokens & Map", title: "Token health bars, effect badges, animated effects, fog of war, facing arrows and diagonals", gmOnly: true },
    { id: "krits", label: "Crits & Fumbles", title: "Critical hits and fumbles on a natural 20 or 1", gmOnly: true },
    { id: "deathmarkers", setting: "death-markers", label: "Death Markers", title: "Markers left on the map when creatures die", gmOnly: true },
    { id: "bookkeeping", label: "Bookkeeping", title: "Ammunition, consumables, rations, torches and encumbrance", show: hasBookkeeping },
    { id: "party", label: "Party", title: "Party sheet visibility, top portraits and campaign currency", gmOnly: true },
    { id: "chat", label: "Chat", title: "Creature voice, spoken languages and modifier presets", gmOnly: true },
    { id: "rules", label: "Game Options", title: "This game's options and house rules, and its character creation options", show: hasGameOptions || hasHouseRules || hasPlayerManifestPanels },
  ];
  const visibleTabs = useMemo(
    () => tabs.filter((item) => (item.show !== undefined ? item.show : !item.gmOnly || gm)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [gm, hasBookkeeping, hasGameOptions, hasHouseRules, hasPlayerManifestPanels],
  );
  const activeTab: SettingsTab = visibleTabs.some((item) => item.id === tab) ? tab : "you";

  const searchItems = useMemo<SettingsSearchItem[]>(() => {
    const tabNames = new Map(visibleTabs.map((item) => [item.id, item.label]));
    const items: SettingsSearchItem[] = [];
    for (const entry of STATIC_SETTINGS_INDEX) {
      const tabLabel = tabNames.get(entry.tab);
      if (!tabLabel) continue;
      // Hide GM-only dice table rules from players.
      if (!gm && entry.tab === "dice" && entry.id !== "dice-skins") continue;
      items.push({ ...entry, tabLabel });
    }
    if (tabNames.has("rules")) {
      const tabLabel = tabNames.get("rules")!;
      for (const opt of gameOptions) {
        items.push({
          id: `rule-${opt.key}`,
          tab: "rules",
          tabLabel,
          label: opt.label,
          hint: opt.hint ?? opt.group ?? "Game option",
          keywords: opt.group ?? "",
          gameOption: opt.key,
          setting: `rule-${opt.key}`,
        });
      }
    }
    return items;
  }, [visibleTabs, gm, gameOptions]);

  const query = search.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!query) return [];
    const terms = query.split(/\s+/).filter(Boolean);
    return searchItems
      .map((item) => {
        const labelLow = item.label.toLowerCase();
        const hay = `${labelLow} ${item.hint.toLowerCase()} ${item.tabLabel.toLowerCase()} ${(item.keywords ?? "").toLowerCase()}`;
        if (!terms.every((term) => hay.includes(term))) return null;
        const score = labelLow.startsWith(query) ? 0 : labelLow.includes(query) ? 1 : terms.every((t) => labelLow.includes(t)) ? 2 : 3;
        return { item, score };
      })
      .filter((entry): entry is { item: SettingsSearchItem; score: number } => Boolean(entry))
      .sort((a, b) => a.score - b.score || a.item.label.localeCompare(b.item.label))
      .map((entry) => entry.item);
  }, [query, searchItems]);

  useEffect(() => setActiveMatch(0), [query]);

  const jumpTo = (item: SettingsSearchItem) => {
    setTab(item.tab);
    setSearch("");
    setPendingJump(item);
  };

  useEffect(() => {
    if (!pendingJump || activeTab !== pendingJump.tab) return;
    let timer = 0;
    const raf = requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const selector = pendingJump.gameOption
        ? `[data-game-option="${CSS.escape(pendingJump.gameOption)}"]`
        : pendingJump.setting
          ? `[data-setting="${CSS.escape(pendingJump.setting)}"]`
          : "";
      let found: Element | null = selector ? panel.querySelector(selector) : null;
      if (!found) {
        const wanted = pendingJump.label.toLowerCase();
        found = [...panel.querySelectorAll(".set-label, legend")].find((el) => el.textContent?.trim().toLowerCase() === wanted) ?? null;
      }
      const target = (found?.closest(".set-row, .studio-folder-list, .set-section") ?? found) as HTMLElement | null;
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "center" });
        target.classList.remove("setting-jump-hit");
        void target.offsetWidth;
        target.classList.add("setting-jump-hit");
        timer = window.setTimeout(() => target.classList.remove("setting-jump-hit"), 1800);
      } else {
        panel.scrollTo({ top: 0, behavior: "smooth" });
      }
      setPendingJump(null);
    });
    return () => {
      cancelAnimationFrame(raf);
      if (timer) window.clearTimeout(timer);
    };
  }, [pendingJump, activeTab]);

  return (
    <div className="settings-window settings-hub">
      <div className="settings-search-bar">
        <input
          ref={searchRef}
          type="search"
          className="settings-search-input"
          data-setting="settings-search"
          aria-label="Search settings"
          placeholder="Search settings… (e.g. fog of war, UI scale, initiative, dice, currency)"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && search) {
              event.preventDefault();
              setSearch("");
            } else if (event.key === "ArrowDown" && matches.length) {
              event.preventDefault();
              setActiveMatch((index) => (index + 1) % matches.length);
            } else if (event.key === "ArrowUp" && matches.length) {
              event.preventDefault();
              setActiveMatch((index) => (index - 1 + matches.length) % matches.length);
            } else if (event.key === "Enter" && matches.length) {
              event.preventDefault();
              jumpTo(matches[activeMatch] ?? matches[0]);
            }
          }}
        />
        {search ? (
          <button
            type="button"
            className="settings-search-clear"
            aria-label="Clear search"
            onClick={() => {
              setSearch("");
              searchRef.current?.focus();
            }}
          >
            ×
          </button>
        ) : null}
      </div>

      {query ? (
        <div className="settings-search-results" role="listbox" aria-label="Matching settings">
          {matches.length === 0 ? (
            <p className="settings-search-empty">No settings match &ldquo;{search.trim()}&rdquo;.</p>
          ) : (
            matches.map((item, index) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={index === activeMatch}
                className={index === activeMatch ? "settings-search-item active" : "settings-search-item"}
                data-search-jump={item.id}
                onMouseEnter={() => setActiveMatch(index)}
                onClick={() => jumpTo(item)}
              >
                <span className="settings-search-text">
                  <strong>{item.label}</strong>
                  <small>{item.hint}</small>
                </span>
                <span className="settings-search-tab">{item.tabLabel}</span>
              </button>
            ))
          )}
        </div>
      ) : null}

      <div className="settings-grid settings-tabs" role="tablist" aria-label="Settings categories">
        {visibleTabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={activeTab === item.id}
            className={activeTab === item.id ? "settings-button on" : "settings-button"}
            data-setting={item.setting ?? item.id}
            title={item.title}
            onClick={() => {
              setTab(item.id);
              if (search) setSearch("");
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div ref={panelRef} className="settings-panel" role="tabpanel" data-settings-panel={activeTab}>
        {activeTab === "you" ? (
          <>
            <YouAtTheTable session={session} />
            <AccessibilitySettings />
            <CardsSetting />
            {/* A player's own Getting started (PlayerGettingStarted): the GM's is under Table & Tools. */}
            {!gm ? (
              <SettingsSection title="Getting started" setting="player-getting-started">
                <div className="settings-tools-row">
                  <button type="button" className="settings-button" data-setting="player-getting-started-show" title="The Getting started card again: your character, your token, dice, chat and your own settings, ticked as you do them" onClick={() => void agentCommands.run({ kind: "player-getting-started", action: "open" }).catch(() => undefined)}>
                    Show the checklist again
                  </button>
                  <button type="button" className="settings-button" data-setting="player-getting-started-tour" title="A short tour: the sidebar, the map, chat and dice, your characters, the party and your settings" onClick={() => void agentCommands.run({ kind: "player-getting-started", action: "tour", stop: 0 }).catch(() => undefined)}>
                    Take the tour
                  </button>
                </div>
              </SettingsSection>
            ) : null}
          </>
        ) : null}

        {activeTab === "themes" ? <ThemesWindow session={session} /> : null}

        {activeTab === "dice" ? <DiceHubWindow session={session} embedded /> : null}

        {activeTab === "decal" && gm ? <DecalPicker key="decal" session={session} kind="decal" /> : null}
        {activeTab === "wallpaper" && gm ? <DecalPicker key="wallpaper" session={session} kind="wallpaper" /> : null}
        {activeTab === "gmicon" && gm ? <DecalPicker key="gmicon" session={session} kind="gmicon" /> : null}

        {activeTab === "combat" && gm ? (
          <SettingsSection title="Combat" setting="combat">
            <SettingRow label="Clear targets" hint="When a creature's targets are cleared on the combat tracker.">
              <select value={(session.options as { clearTargets?: string }).clearTargets ?? "never"} onChange={(event) => session.setTableOptions({ clearTargets: event.target.value } as never)} aria-label="Clear targets" data-setting="clear-targets">
                <option value="never">Never</option>
                <option value="action">After a spell or an attack's damage</option>
                <option value="turn">At the end of the creature's turn</option>
              </select>
            </SettingRow>
            <SettingRow label="Remove on miss" hint="After an attack, the targets it missed come off the attacker's targets: never, always, or only when it had several targets.">
              <select value={(session.options as { removeOnMiss?: string }).removeOnMiss ?? "multi"} onChange={(event) => session.setTableOptions({ removeOnMiss: event.target.value } as never)} aria-label="Remove on miss" data-setting="remove-on-miss">
                <option value="multi">With several targets</option>
                <option value="on">Always</option>
                <option value="off">Never</option>
              </select>
            </SettingRow>
            <SettingRow label="Initiative" hint="Each creature rolls its own, one roll for each kind of creature (all the goblins together), or one plain roll a side (the party and their friends, then their foes; a tie goes to the party).">
              <select value={(session.options as { initGroup?: string }).initGroup ?? "each"} onChange={(event) => session.setTableOptions({ initGroup: event.target.value } as never)} aria-label="Initiative" data-setting="init-group">
                <option value="each">Each creature</option>
                <option value="kind">By kind of creature</option>
                <option value="sides">One roll a side (the party, their foes)</option>
              </select>
            </SettingRow>
            <SettingRow label="Creatures' hit points" hint="When a creature joins the tracker: the book's listed hit points, its hit dice rolled each time (no two goblins alike), or the most they can be.">
              <select value={(session.options as { npcHp?: string }).npcHp ?? "listed"} onChange={(event) => session.setTableOptions({ npcHp: event.target.value } as never)} aria-label="Creatures' hit points" data-setting="npc-hp">
                <option value="listed">As listed</option>
                <option value="roll">Rolled</option>
                <option value="max">Maximum</option>
              </select>
            </SettingRow>
            <Toggle label="Roll initiative every round" hint="A house rule: at each new round everyone rolls initiative again and the order changes." checked={Boolean((session.options as { initEachRound?: boolean }).initEachRound)} onChange={(on) => session.setTableOptions({ initEachRound: on } as never)} setting="init-each-round" />
            <Toggle label="Stop at the start of each round" hint="A new round waits for your next click before anyone acts, so you can handle what happens at the top of the round." checked={Boolean((session.options as { roundStop?: boolean }).roundStop)} onChange={(on) => session.setTableOptions({ roundStop: on } as never)} setting="round-stop" />
            <SettingRow label="Skip turns" hint="Whose turns the tracker passes over: dead and unconscious creatures, characters too, or no one.">
              <select value={(session.options as { skipDead?: string }).skipDead ?? "enemies"} onChange={(event) => session.setTableOptions({ skipDead: event.target.value } as never)} aria-label="Skip turns" data-setting="skip-dead">
                <option value="enemies">The dead and unconscious creatures</option>
                <option value="all">Characters too</option>
                <option value="off">No one</option>
              </select>
            </SettingRow>
            <SettingRow label="NPC numbering" hint="The same creature added again: numbered in order (Goblin 1, Goblin 2), with a random number (Goblin 14), or left as it is.">
              <select value={(session.options as { npcNumbering?: string }).npcNumbering ?? "append"} onChange={(event) => session.setTableOptions({ npcNumbering: event.target.value } as never)} aria-label="NPC numbering" data-setting="npc-numbering">
                <option value="append">In order</option>
                <option value="random">Random</option>
                <option value="off">Off</option>
              </select>
            </SettingRow>
            {(() => {
              const o = session.options as { ctHealthPc?: string; ctHealthNpc?: string; turnOrder?: string; skipHidden?: boolean; woundCategories?: string; healthColors?: string; turnEffects?: string };
              const pick = (key: string, label: string, hint: string, value: string, options: [string, string][]) => (
                <SettingRow key={key} label={label} hint={hint}>
                  <select value={value} onChange={(event) => session.setTableOptions({ [key]: event.target.value } as never)} aria-label={label} data-setting={key}>
                    {options.map(([id, text]) => (
                      <option key={id} value={id}>
                        {text}
                      </option>
                    ))}
                  </select>
                </SettingRow>
              );
              return (
                <>
                  {pick("turnOrder", "Players see the turn order", "Everyone's initiative, the allies' alone, or none (the tracker then lists allies first, by name).", o.turnOrder ?? "on", [["on", "Everyone"], ["friend", "Allies only"], ["off", "None"]])}
                  {pick("ctHealthPc", "Players see allies' health", "On the tracker: the hit points, the status words, or nothing.", o.ctHealthPc ?? "detailed", [["detailed", "Hit points"], ["status", "Status"], ["off", "Nothing"]])}
                  {pick("ctHealthNpc", "Players see enemies' health", "On the tracker: the hit points, the status words, or nothing.", o.ctHealthNpc ?? "status", [["detailed", "Hit points"], ["status", "Status"], ["off", "Nothing"]])}
                  {pick("woundCategories", "Wound categories", "Simple: Wounded and Heavy. Detailed: Light, Moderate, Heavy and Critical, a quarter of the hit points each.", o.woundCategories ?? "simple", [["simple", "Simple"], ["detailed", "Detailed"]])}
                  {pick("healthColors", "Health colours", "A smooth fade from green to red, or one colour for each wound category.", o.healthColors ?? "gradient", [["gradient", "Gradient"], ["tiered", "Tiered"]])}
                  {pick("turnEffects", "Effects on the turn notice", "The creature's effects with its turn in the chat: all of them, its conditions, or none. Players see an ally's, never the GM's own.", o.turnEffects ?? "conditions", [["all", "All"], ["conditions", "Conditions"], ["off", "None"]])}
                  <Toggle label="Skip hidden creatures" hint="A creature hidden from the players has no turn of its own." checked={Boolean(o.skipHidden)} onChange={(on) => session.setTableOptions({ skipHidden: on } as never)} setting="skip-hidden" />
                  <TurnTimerSetting session={session} />
                </>
              );
            })()}
            <SettingRow label="Apply damage" hint="Damage and healing land as the roll does, or wait on the chat card's buttons. Either way the card's buttons change what a creature took.">
              <select value={session.options.autoApply === false ? "card" : "auto"} onChange={(event) => session.setTableOptions({ autoApply: event.target.value === "auto" })} aria-label="Apply damage" data-setting="auto-apply">
                <option value="auto">At once</option>
                <option value="card">From the chat card</option>
              </select>
            </SettingRow>
          </SettingsSection>
        ) : null}
        {activeTab === "combat" && gm ? (() => {
          const vfx = {
            ...DEFAULT_TABLE_COMBAT_VFX,
            ...(session.options.combatVfx ?? {}),
            categories: { ...DEFAULT_TABLE_COMBAT_VFX.categories, ...(session.options.combatVfx?.categories ?? {}) },
          };
          const updateVfx = (patch: Partial<typeof vfx>) =>
            session.setTableOptions({ combatVfx: { ...vfx, ...patch, categories: { ...vfx.categories, ...(patch.categories ?? {}) } } });
          return (
            <SettingsSection title="Combat & spell map VFX" setting="combat-vfx-section">
              <SettingRow label="Map combat animations" hint="Off by default for a pure tabletop feel. Turn on all effects or pick individual categories. Every player can still disable or auto-throttle them on their own machine.">
                <select value={vfx.mode} onChange={(e) => updateVfx({ mode: e.target.value as "off" | "all" | "custom" })} aria-label="Map combat animations" data-setting="combat-vfx-mode">
                  <option value="off">Off (Classic tabletop)</option>
                  <option value="all">Enable all effects</option>
                  <option value="custom">Custom (Pick specific effects)</option>
                </select>
              </SettingRow>
              {vfx.mode !== "off" ? (
                <SettingRow label="Effect intensity" hint="How bold or subtle map animations appear across the table.">
                  <select value={vfx.intensity} onChange={(e) => updateVfx({ intensity: e.target.value as "subtle" | "standard" | "cinematic" })} aria-label="Effect intensity" data-setting="combat-vfx-intensity">
                    <option value="subtle">Subtle (lightweight tabletop accents)</option>
                    <option value="standard">Standard</option>
                    <option value="cinematic">Cinematic</option>
                  </select>
                </SettingRow>
              ) : null}
              {vfx.mode === "custom" ? (
                <div className="vfx-category-grid" data-gm-vfx-categories>
                  {COMBAT_VFX_CATEGORIES.map((cat) => (
                    <Toggle
                      key={cat.id}
                      label={cat.label}
                      hint={cat.hint}
                      checked={vfx.categories[cat.id] !== false}
                      setting={`combat-vfx-cat-${cat.id}`}
                      onChange={(on) => updateVfx({ categories: { ...vfx.categories, [cat.id]: on } })}
                    />
                  ))}
                </div>
              ) : null}
              <SettingRow label="Preview on open map" hint="Fire a sample animation right now on the active map window (local preview on your screen).">
                <div className="vfx-test-bar">
                  {(
                    [
                      ["melee", "Slash"],
                      ["ranged", "Arrow"],
                      ["fireball", "Fireball"],
                      ["lightning", "Lightning"],
                      ["cold", "Frost Cone"],
                      ["missile", "Magic Missile"],
                      ["healing", "Heal"],
                      ["miss", "Miss"],
                      ["crit", "Crit"],
                    ] as const
                  ).map(([kind, label]) => (
                    <button key={kind} type="button" className="ghost" data-vfx-test={kind} onClick={() => combatVfxTestBus.fire(kind)}>
                      {label}
                    </button>
                  ))}
                </div>
              </SettingRow>
            </SettingsSection>
          );
        })() : null}

        {activeTab === "tokens" && gm ? (
          <>
            <SettingsSection title="Map vision & effects" setting="token-effects-section">
              <SettingRow label="Fog of war" hint="What the players' tokens have seen stays on their map, dim; or they see only what is in sight now.">
                <select value={(session.options as { tokenFog?: string }).tokenFog ?? "pc"} onChange={(event) => session.setTableOptions({ tokenFog: event.target.value } as never)} aria-label="Fog of war" data-setting="token-fog">
                  <option value="pc">Remember what they saw</option>
                  <option value="off">Only what is in sight</option>
                </select>
              </SettingRow>
              <SettingRow label="Token effects" hint="Conditions and effects on tokens (Zzz, flames, frost, a buff's glow): animated, icons only, or not drawn. Everyone's screen; motion stops anyway where the computer asks for reduced motion.">
                <select value={session.options.tokenEffects ?? "full"} onChange={(event) => session.setTableOptions({ tokenEffects: event.target.value as "full" })} aria-label="Token effects" data-setting="token-effects">
                  <option value="full">Animated</option>
                  <option value="icons">Icons only</option>
                  <option value="off">Off</option>
                </select>
              </SettingRow>
            </SettingsSection>
            <SettingsSection title="Theater Stage & Campaign Landing Scene" setting="theater-settings-section">
              <Toggle
                label="Campaign Landing Scene"
                hint="Off by default. When enabled and no battle map is open, displays your chosen Stage Act behind the tabletop. Never locks or hides player windows, character sheets, notes, books, or party sheet."
                checked={session.theater.landingEnabled}
                setting="theater-landing-enabled"
                onChange={(on) => session.theaterCommand({ action: "settings", settings: { landingEnabled: on } })}
              />
              <SettingRow label="Landing Scene Act" hint="Choose which pre-built Stage Act shows when Campaign Landing Scene is enabled.">
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <select
                    value={session.theater.landingActId ?? ""}
                    aria-label="Landing Scene Act"
                    data-setting="theater-landing-act"
                    onChange={(e) => session.theaterCommand({ action: "settings", settings: { landingActId: e.target.value || null } })}
                  >
                    <option value="">— None selected —</option>
                    {session.theater.acts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="ghost" onClick={() => windows.open("theater", "Stage & Theater of the Mind")}>
                    Open Stage Director
                  </button>
                </div>
              </SettingRow>
              <Toggle
                label="Auto-tuck battle map when Stage goes live"
                hint="Tucks docked battle map windows into the tray when Theater Mode goes live and restores them when Stage ends (popped-out monitor windows are untouched; players can override locally)."
                checked={session.theater.autoMinimizeMap}
                setting="theater-auto-tuck-gm"
                onChange={(on) => session.theaterCommand({ action: "settings", settings: { autoMinimizeMap: on } })}
              />
              <Toggle
                label="Show cast portraits on stage"
                hint="Displays visible NPC/character portrait cards along the lower stage during Theater of the Mind scenes."
                checked={session.theater.showCast}
                setting="theater-show-cast-gm"
                onChange={(on) => session.theaterCommand({ action: "settings", settings: { showCast: on } })}
              />
            </SettingsSection>
            <TokenOptionsSection session={session} />
          </>
        ) : null}
        {activeTab === "krits" && gm ? <KritsWindow session={session} /> : null}
        {activeTab === "deathmarkers" && gm ? <DeathMarkersWindow session={session} /> : null}
        {activeTab === "bookkeeping" && gm ? <BookkeepingSettings session={session} /> : null}

        {activeTab === "party" && gm ? (
          <>
            <SettingsSection title="Party & portraits" setting="party">
              <Toggle label="Players see the party's details" hint="On the party sheet: every member's abilities, health, AC and senses (off: names and portraits only)." checked={session.options.partyDetails !== false} onChange={(on) => session.setTableOptions({ partyDetails: on } as never)} setting="party-details" />
              <Toggle label="Players see what the party carries" hint="On the party sheet: everyone's items and coins (off: the loot and the stash only)." checked={session.options.partyCarried !== false} onChange={(on) => session.setTableOptions({ partyCarried: on } as never)} setting="party-carried" />
              <Toggle label="Party portraits in initiative order" hint="During a fight the portraits along the top of every screen re-arrange into turn order, the first to act on the left. Off: they keep the party's order." checked={Boolean((session.options as { partyByInitiative?: boolean }).partyByInitiative)} onChange={(on) => session.setTableOptions({ partyByInitiative: on } as never)} setting="party-by-initiative" />
              <SettingRow label="Characters along the top" hint="Every character's portrait, or only those whose players are at the table.">
                <select value={session.options.partyShown ?? "all"} onChange={(event) => session.setTableOptions({ partyShown: event.target.value } as never)} aria-label="Characters along the top" data-setting="party-shown">
                  <option value="all">All</option>
                  <option value="active">Players at the table</option>
                </select>
              </SettingRow>
              <SettingRow label="Experience awards" hint="Applies to defeated foes, completed encounters, and quests. Custom RP and idea awards on the Party Sheet always wait for your click.">
                <select value={session.options.xpMode ?? "bank"} onChange={(event) => session.setTableOptions({ xpMode: event.target.value as "bank" | "immediate" })} aria-label="Experience awards" data-setting="party-xp-mode">
                  <option value="bank">Bank in the party sheet and distribute later</option>
                  <option value="immediate">Award as it is earned</option>
                </select>
              </SettingRow>
            </SettingsSection>
            <CurrencySetting session={session} />
          </>
        ) : null}

        {activeTab === "chat" && gm ? (
          <>
            <SettingsSection title="Chat & table voice" setting="chat">
              <Toggle label="Speak as the creature whose turn it is" hint="Your chat speaks as the active creature on its turn, and as you again on a character's turn." setting="gm-voice-active" checked={Boolean((session.options as { gmVoiceActive?: boolean }).gmVoiceActive)} onChange={(on) => session.setTableOptions({ gmVoiceActive: on } as never)} />
            </SettingsSection>
            <LanguagesSetting session={session} />
            <ModifierPresetsSetting session={session} />
          </>
        ) : null}

        {activeTab === "rules" ? (
          <>
            <GameOptionsSetting session={session} />
            {manifestSettings.map((item) => {
              const ref = "component" in item && (!item.gm || gm) ? item.component : "";
              const Part = ref ? PANELS[ref] : null;
              return Part ? <Part key={ref} session={session} /> : null;
            })}
          </>
        ) : null}
      </div>
    </div>
  );
}

// Dedicated Dice hub (opened from the top-right Dice d20 icon, and also shown in Settings > Dice):
// 3D dice skins & packs, personal dice display, table dice rules, and dice tower controls in one place.
export function DiceHubWindow({ session, embedded = false }: { session: Session; embedded?: boolean }) {
  const gm = session.role === "dm";
  const settings = useSyncExternalStore(diceStore.subscribe, diceStore.settings);
  const allowManual = gm || Boolean(session.options.allowPlayerManualDice);
  const [sub, setSub] = useState<"skins" | "rules" | "tower">("skins");
  return (
    <div className={embedded ? "dice-hub embedded" : "settings-window dice-hub"} data-window={embedded ? undefined : "dice"}>
      <div className="settings-tabs" role="tablist" aria-label="Dice options">
        <button type="button" role="tab" aria-selected={sub === "skins"} className={sub === "skins" ? "active" : ""} onClick={() => setSub("skins")}>
          3D Dice &amp; Packs
        </button>
        <button type="button" role="tab" aria-selected={sub === "rules"} className={sub === "rules" ? "active" : ""} onClick={() => setSub("rules")}>
          {gm ? "Table & Display Rules" : "Display & Manual Dice"}
        </button>
        {gm ? (
          <button type="button" role="tab" aria-selected={sub === "tower"} className={sub === "tower" ? "active" : ""} onClick={() => setSub("tower")}>
            Dice Tower
          </button>
        ) : null}
      </div>
      <div className={embedded ? "" : "settings-body"}>
        {sub === "skins" ? <DiceWindow session={session} /> : null}
        {sub === "rules" ? (
          <>
            <SettingsSection title="Your screen's dice display" setting="dice-local">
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
              {allowManual ? (
                <Toggle label="Type in my own dice" hint="Roll your own dice at the table: a roll from the dice tray, the chat, a character sheet or the combat tracker asks for the faces they show." setting="manual-dice" checked={Boolean(settings.manualDice)} onChange={(on) => diceStore.update({ manualDice: on })} />
              ) : null}
            </SettingsSection>
            {gm ? (
              <SettingsSection title="Table dice rules" setting="dice-table">
                <DiceTraySetting session={session} />
                <Toggle label="Allow players to enter manual dice" hint="Off: only you may type in physical dice results. On: players may turn on Type in my own dice in their own settings." checked={Boolean(session.options.allowPlayerManualDice)} onChange={(on) => session.setTableOptions({ allowPlayerManualDice: on })} setting="allow-player-manual-dice" />
                <DiceHoldSetting session={session} />
                <Toggle label="Dice roll in the chat only" hint="No dice across the table: every roll's result goes straight to the chat." setting="dice-in-chat" checked={Boolean((session.options as { diceInChat?: boolean }).diceInChat)} onChange={(on) => session.setTableOptions({ diceInChat: on } as never)} />
                <Toggle label="Dice by type" hint="Damage dice in their damage type's colours (fire red, cold blue, necrotic black...), a creature's dice in its type's (undead, fiends, celestials...), over each person's own set." setting="typed-dice" checked={(session.options as { typedDice?: boolean }).typedDice !== false} onChange={(on) => session.setTableOptions({ typedDice: on } as never)} />
                <Toggle label="Players see your rolls" hint="Off: your rolls, and your creatures' attacks, damage and saves, are yours alone." setting="reveal-gm-rolls" checked={(session.options as { revealGmRolls?: boolean }).revealGmRolls !== false} onChange={(on) => session.setTableOptions({ revealGmRolls: on } as never)} />
                <SettingRow label="Players see results" hint="Whether an attack hit, a save succeeded: always, when an ally is involved, only between allies, or never. You always see them; a hidden target's are never shown.">
                  <select value={(session.options as { resultsToPlayers?: string }).resultsToPlayers ?? "on"} onChange={(event) => session.setTableOptions({ resultsToPlayers: event.target.value } as never)} aria-label="Players see results" data-setting="results-to-players">
                    <option value="on">Always</option>
                    <option value="pc">When an ally is involved</option>
                    <option value="pconly">Only between allies</option>
                    <option value="off">Never</option>
                  </select>
                </SettingRow>
              </SettingsSection>
            ) : null}
          </>
        ) : null}
        {sub === "tower" && gm ? (
          <>
            <SettingsSection title="Dice tower options" setting="tower-options">
              <Toggle
                label="Dice tower on the table"
                hint="It stands apart from the chat, for everyone; each person places it where they like (right-click to lock it). Off: it sits in the chat."
                setting="tower-external"
                checked={Boolean(session.options.towerExternal)}
                onChange={(on) => {
                  diceStore.update({ towerExternalLocal: null });
                  session.setTableOptions({ towerExternal: on });
                }}
              />
              <Toggle label="Players see their own tower rolls" hint="Off: only you see what goes into the dice tower." checked={Boolean(session.options.towerReveal)} onChange={(on) => session.setTableOptions({ towerReveal: on })} setting="tower-reveal" />
              <SettingRow label="Dice tower size" hint="Make the tabletop dice tower larger or smaller (50%–250%).">
                <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                  <input type="range" min={0.5} max={2.5} step={0.1} value={session.options.towerScale ?? 1} onChange={(event) => session.setTableOptions({ towerScale: Number(event.target.value) })} aria-label="Dice tower size" data-setting="tower-size" />
                  <span style={{ minWidth: 42, textAlign: "right" }}>{Math.round((session.options.towerScale ?? 1) * 100)}%</span>
                  {(session.options.towerScale ?? 1) !== 1 ? (
                    <button type="button" className="ghost" onClick={() => session.setTableOptions({ towerScale: 1 })}>
                      Reset
                    </button>
                  ) : null}
                </div>
              </SettingRow>
            </SettingsSection>
            <DecalPicker key="tower" session={session} kind="tower" />
          </>
        ) : null}
      </div>
    </div>
  );
}

// Reusable System-level panels moved into the dedicated System window.
export function SystemDataFoldersPanel() {
  return (
    <>
      <SettingsSection title="Content root & refresh" setting="tools">
        <div className="settings-tools-row">
          {window.kraken?.pickContentRoot ? <ChangeContentFolderButton /> : null}
          {window.kraken?.contentRefresh ? <RefreshAllFoldersButton /> : null}
        </div>
      </SettingsSection>
      <StudioFoldersSetting />
      <DataFoldersSetting />
    </>
  );
}

export function SystemExportImportPanel({ session }: { session: Session }) {
  return (
    <SettingsSection title="Export & import table settings" setting="settings-backup">
      <div className="settings-tools-row">
        <button
          type="button"
          className="settings-button"
          data-setting="settings-export"
          title="Save the table's settings (house rules, combat, tokens, chat, look) as a file, to load into another campaign"
          onClick={() => {
            const { paused: _paused, ...kept } = session.options as Record<string, unknown>;
            const file = new Blob([JSON.stringify({ maelstromSettings: 1, options: kept }, null, 2)], { type: "application/json" });
            const link = document.createElement("a");
            link.href = URL.createObjectURL(file);
            link.download = "maelstrom-settings.json";
            link.click();
            URL.revokeObjectURL(link.href);
          }}
        >
          Export settings
        </button>
        <label className="settings-button" data-setting="settings-import" title="Load a settings file saved by Export settings (it replaces these settings)">
          Import settings
          <input
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              void file.text().then((words) => {
                try {
                  const loaded = JSON.parse(words) as { maelstromSettings?: number; options?: Record<string, unknown> };
                  if (loaded.maelstromSettings !== 1 || !loaded.options || typeof loaded.options !== "object") throw new Error("not a settings file");
                  const { paused: _paused, ...options } = loaded.options;
                  session.setTableOptions(options as never);
                } catch {
                  void tellUser("That is not a Maelstrom settings file.");
                }
              });
            }}
          />
        </label>
      </div>
    </SettingsSection>
  );
}

export function SystemGettingStartedPanel() {
  return (
    <SettingsSection title="Getting started" setting="getting-started">
      <div className="settings-tools-row">
        <button type="button" className="settings-button" data-setting="getting-started-show" title="The Getting started card again, beside the sidebar: each step to set up a table, ticked as it is done" onClick={() => void agentCommands.run({ kind: "getting-started", action: "open" }).catch(() => undefined)}>
          Show the checklist again
        </button>
        <button type="button" className="settings-button" data-setting="getting-started-tour" title="A short tour of the table: the sidebar, the map, chat and dice, combat, the party and Settings" onClick={() => void agentCommands.run({ kind: "getting-started", action: "tour" }).catch(() => undefined)}>
          Take the tour
        </button>
      </div>
    </SettingsSection>
  );
}

export function SystemLicensesPanel() {
  return <LicensesSection />;
}

// The game's options (FG's Options window, game by game: the manifest's house rules, C&C's SiegeCore options;
// shared/rulesets/gameOptions.mjs), grouped, each a switch, a choice or a number. The GM's choice is kept with the
// campaign (table options rules) and the host's rules read it; players see the table's choices, read-only.
function gameOptionsOf(session: Session): GameOption[] {
  return gameOptionsFor(manifestOf(session.ruleset)).filter((item) => item.kind !== "checklist" && (session.role === "dm" || !item.gmOnly));
}
function GameOptionsSetting({ session }: { session: Session }) {
  const gm = session.role === "dm";
  const items = gameOptionsOf(session);
  if (!items.length) return null;
  const chosen: Record<string, unknown> = session.options.rules ?? {};
  // An option kept in the Game Settings record (C&C's) shows the book's value until the GM makes a choice.
  // The host sends their values as the rules use them (gameValues); the record itself when the GM has it.
  const sent = (session.options as { gameValues?: Record<string, unknown> }).gameValues ?? {};
  const stored = (Object.values(session.records).find((record) => record.type === "siegegame")?.data as { options?: Record<string, unknown> } | undefined)?.options ?? {};
  const valueOf = (item: GameOption) => optionValue(item, chosen[item.key] ?? (item.store === "siegegame" ? (stored[item.key] ?? sent[item.key]) : undefined));
  // Only the option changed: the host merges it with the others.
  const set = (key: string, value: string | boolean) => session.setTableOptions({ rules: { [key]: value } });
  const groups = [...new Set(items.map((item) => item.group ?? ""))];
  return (
    <SettingsSection title="Game options" setting="game-options" note={gm ? undefined : "The GM's choices for this game."}>
      {groups.map((group) => {
        const rows = items
          .filter((item) => (item.group ?? "") === group)
          .map((item) => {
            const value = valueOf(item);
            if (item.kind === "toggle") return <Toggle key={item.key} label={item.label} hint={item.hint} checked={Boolean(value)} disabled={!gm} setting={`rule-${item.key}`} attrs={{ "data-game-option": item.key }} onChange={(on) => set(item.key, on)} />;
            if (item.kind === "number") return <NumberOption key={`${item.key}:${String(value)}`} item={item} value={Number(value)} disabled={!gm} onSet={(next) => set(item.key, String(next))} />;
            return (
              <SettingRow key={item.key} label={item.label} hint={item.hint}>
                <select data-game-option={item.key} aria-label={item.label} value={String(value)} disabled={!gm} onChange={(event) => set(item.key, event.target.value)}>
                  {choicesOf(item).map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </SettingRow>
            );
          });
        return group ? (
          <fieldset key={group} className="game-option-group">
            <legend>{group}</legend>
            {rows}
          </fieldset>
        ) : (
          <div key="options">{rows}</div>
        );
      })}
    </SettingsSection>
  );
}

// A number option: typed, then kept on Enter or leaving the box (held to its range by the host as well).
function NumberOption({ item, value, disabled, onSet }: { item: GameOption; value: number; disabled: boolean; onSet: (value: number) => void }) {
  const [text, setText] = useState(String(value));
  const commit = () => {
    const n = Number(text);
    if (text.trim() === "" || !Number.isFinite(n)) return setText(String(value));
    const kept = Number(optionValue(item, n));
    setText(String(kept));
    if (kept !== value) onSet(kept);
  };
  return (
    <SettingRow label={item.label} hint={item.hint}>
      <input
        type="number"
        className="set-number"
        data-game-option={item.key}
        aria-label={item.label}
        min={item.min}
        max={item.max}
        step={1}
        value={text}
        disabled={disabled}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) commit();
        }}
      />
    </SettingRow>
  );
}

// Dedicated Themes window (Settings > Themes button): GM sets the live table
// theme for every screen (and can optionally override their own); players choose
// "Follow the table" or pick any of the 10 themes just for their own screen.
export function ThemesWindow({ session }: { session: Session }) {
  const gm = session.role === "dm";
  const settings = useSyncExternalStore(diceStore.subscribe, diceStore.settings);
  const packs = useSyncExternalStore(dicePacks.subscribe, dicePacks.list);
  const packSets = useMemo(() => packs.flatMap((pack) => pack.sets), [packs]);
  const [applyDice, setApplyDice] = useState(true);
  const [customThemes, setCustomThemes] = useState<CustomTheme[]>([]);
  const [savingOpen, setSavingOpen] = useState(false);
  const [saveName, setSaveName] = useState("");
  const [saveBlurb, setSaveBlurb] = useState("");
  const [saveNote, setSaveNote] = useState("");
  const [confirmMatch, setConfirmMatch] = useState(false);
  const tableTheme = session.options.theme ?? "";
  const tableFrame = session.options.frameStyle ?? "";
  const tableColors: ThemeColors = session.options.themeColors ?? {};
  const activeCustomId = session.options.customThemeId ?? "";
  const override = settings.themeOverride ?? "";
  const active = gm ? tableTheme : override === "default" ? "" : override;
  const following = !gm && !override;
  const game = rulesetFor(session.ruleset ?? "");
  const rulesetTheme = rulesetThemeFor(game.id, session.ruleset ?? "");
  const tableInfo = TABLE_THEMES.find((item) => item.id === tableTheme) ?? TABLE_THEMES[0];

  useEffect(() => {
    let alive = true;
    void loadCustomThemes().then((list) => {
      if (alive) setCustomThemes(list);
    });
    return () => {
      alive = false;
    };
  }, []);

  const flashNote = (msg: string) => {
    setSaveNote(msg);
    window.setTimeout(() => setSaveNote((cur) => (cur === msg ? "" : cur)), 2400);
  };

  const applyDiceLook = (next: DiceLook) => {
    if (!applyDice) return;
    const picture = next.theme === "picture";
    const cleanLook: DiceLook = {
      ...next,
      dieColors: next.dieColors,
      inclusion: next.inclusion,
      emblem: next.emblem,
      pips: Boolean(next.pips),
      texture: picture ? next.texture : undefined,
      glowTexture: picture ? next.glowTexture : undefined,
    };
    if (picture) void dicePacks.preload([cleanLook]);
    diceStore.update({ look: cleanLook });
  };

  const applyDiceChoice = (diceSet: string, diceFallback: string) => {
    if (!applyDice) return;
    const resolved = resolveThemeDice(diceSet, diceFallback, packSets);
    if (!resolved) return;
    applyDiceLook(resolved.look);
  };

  const pick = (id: string) => {
    const info = themeInfoOf(id);
    if (gm) {
      // A full tabletop theme switches the chrome, wallpaper, matching decal, matching painted dice tower, GM icon, and (when enabled) matching dice.
      // Any of those can still be customized individually afterwards in their own tabs.
      session.setTableOptions({ theme: id, frameStyle: "", themeColors: null, customThemeId: "", wallpaper: "", decal: info.decal, towerStyle: info.towerStyle, gmIcon: info.gmIcon });
      // Clearing a stale local override makes the GM immediately see the table theme they just picked.
      if (override) diceStore.update({ themeOverride: "" });
    } else {
      diceStore.update({ themeOverride: id || "default" });
    }
    applyDiceChoice(info.diceSet, info.diceFallback);
  };

  const pickRulesetMatch = () => {
    if (gm) {
      session.setTableOptions({
        theme: rulesetTheme.theme,
        frameStyle: "",
        themeColors: null,
        customThemeId: "",
        wallpaper: "",
        decal: rulesetTheme.decal,
        towerStyle: rulesetTheme.towerStyle,
        gmIcon: rulesetTheme.gmIcon,
      });
      if (override) diceStore.update({ themeOverride: "" });
    } else {
      diceStore.update({ themeOverride: rulesetTheme.theme || "default" });
    }
    applyDiceChoice(rulesetTheme.diceSet, rulesetTheme.diceFallback);
  };

  const snapshotCurrent = (id: string, name: string, blurb: string): CustomTheme => ({
    id,
    name: name.trim(),
    ...(blurb.trim() ? { blurb: blurb.trim() } : {}),
    baseTheme: tableTheme,
    ...(tableFrame ? { frameStyle: tableFrame } : {}),
    themeColors: tableColors.accent || tableColors.panel || tableColors.edge || tableColors.text || tableColors.muted ? { ...tableColors } : null,
    wallpaper: session.options.wallpaper ?? "",
    wallpaperFit: session.options.wallpaperFit ?? "tile",
    decal: session.options.decal ?? "",
    decalFit: session.options.decalFit ?? "center",
    gmIcon: session.options.gmIcon ?? "",
    towerStyle: session.options.towerStyle ?? "",
    towerScale: session.options.towerScale ?? 1,
    towerExternal: Boolean(session.options.towerExternal),
    diceLook: settings.look,
    playerColor: settings.color ?? null,
    sheetStyle: settings.sheetStyle === "herald" ? "herald" : "ledger",
    savedAt: new Date().toISOString(),
  });

  const saveCurrentAsTheme = async () => {
    const cleanName = saveName.trim();
    if (!cleanName) return;
    const id = `custom-${Date.now().toString(36)}`;
    const entry = snapshotCurrent(id, cleanName, saveBlurb);
    const next = await persistCustomThemes([entry, ...customThemes]);
    setCustomThemes(next);
    setSavingOpen(false);
    setSaveName("");
    setSaveBlurb("");
    if (gm) session.setTableOptions({ customThemeId: id });
    flashNote(`Saved "${cleanName}"`);
  };

  const applyCustomTheme = (ct: CustomTheme) => {
    if (gm) {
      session.setTableOptions({
        theme: ct.baseTheme ?? "",
        frameStyle: ct.frameStyle ?? "",
        themeColors: ct.themeColors ?? null,
        customThemeId: ct.id,
        wallpaper: ct.wallpaper ?? "",
        wallpaperFit: ct.wallpaperFit ?? "tile",
        decal: ct.decal ?? "",
        decalFit: ct.decalFit ?? "center",
        gmIcon: ct.gmIcon ?? "",
        ...(ct.towerStyle ? { towerStyle: ct.towerStyle } : {}),
        ...(typeof ct.towerScale === "number" ? { towerScale: ct.towerScale } : {}),
        ...(typeof ct.towerExternal === "boolean" ? { towerExternal: ct.towerExternal } : {}),
      });
      if (override) diceStore.update({ themeOverride: "" });
    } else {
      diceStore.update({ themeOverride: ct.baseTheme || "default" });
    }
    if (ct.diceLook) applyDiceLook(ct.diceLook);
    if (ct.playerColor !== undefined) diceStore.update({ color: ct.playerColor });
    if (ct.sheetStyle) diceStore.update({ sheetStyle: ct.sheetStyle === "herald" ? "herald" : "" });
    flashNote(`Applied "${ct.name}"`);
  };

  const updateCustomTheme = async (ct: CustomTheme) => {
    const updated = snapshotCurrent(ct.id, ct.name, ct.blurb ?? "");
    const next = await persistCustomThemes(customThemes.map((item) => (item.id === ct.id ? updated : item)));
    setCustomThemes(next);
    if (gm) session.setTableOptions({ customThemeId: ct.id });
    flashNote(`Updated "${ct.name}"`);
  };

  const deleteCustomTheme = async (ct: CustomTheme) => {
    const next = await persistCustomThemes(customThemes.filter((item) => item.id !== ct.id));
    setCustomThemes(next);
    if (gm && activeCustomId === ct.id) session.setTableOptions({ customThemeId: "" });
    flashNote(`Removed "${ct.name}"`);
  };

  const setColorOverride = (key: keyof ThemeColors, value: string) => {
    const merged: ThemeColors = { ...tableColors, [key]: value };
    session.setTableOptions({ themeColors: merged });
  };

  const clearColorOverrides = () => {
    session.setTableOptions({ themeColors: null });
  };

  const matchedDice = resolveThemeDice(rulesetTheme.diceSet, rulesetTheme.diceFallback, packSets);
  const hasCustomColors = Boolean(tableColors.accent || tableColors.panel || tableColors.edge || tableColors.text || tableColors.muted);
  const hasCustomSetup = hasCustomColors || Boolean(tableFrame) || Boolean(session.options.wallpaper);
  const niceLeaf = (p?: string) => (p ? p.split("/").pop()?.replace(/\.[^.]+$/, "") ?? p : "");

  const requestRulesetMatch = () => {
    if (gm && hasCustomSetup && !confirmMatch) {
      setConfirmMatch(true);
      return;
    }
    setConfirmMatch(false);
    pickRulesetMatch();
  };

  return (
    <div className="settings-window themes-window" data-setting="theme">
      <div className="theme-picker-stack">
        <p className="hint" style={{ margin: 0 }}>
          {gm
            ? "Full tabletop theme: updates window borders, font colors, desktop wallpaper, decal, dice tower, GM icon, dice, right menu, quick slots and top portraits live. Customize any piece individually, then save your setup as your own reusable theme."
            : `The table is currently using ${tableInfo.label}. Follow the table, or pick any theme below just for your screen.`}
        </p>

        {!gm ? (
          <div className="theme-header-actions">
            <button
              type="button"
              className={`theme-match-btn${following ? " on" : ""}`}
              aria-pressed={following}
              data-theme-follow
              onClick={() => {
                diceStore.update({ themeOverride: "" });
                applyDiceChoice(tableInfo.diceSet, tableInfo.diceFallback);
              }}
            >
              {following ? `Following table: ${tableInfo.label}` : `Follow table (${tableInfo.label})`}
            </button>
            <label className="theme-dice-toggle">
              <input type="checkbox" checked={applyDice} onChange={(e) => setApplyDice(e.target.checked)} />
              <span>Also switch dice</span>
            </label>
          </div>
        ) : null}

        {gm ? (
          <div className="theme-custom-colors" data-theme-colors>
            <span className="theme-colors-title">Custom colors</span>
            <label className="theme-color-chip" title="Accent & highlight color (gold/brass trim, active tabs, headings)">
              <input type="color" value={tableColors.accent || tableInfo.accent} onChange={(e) => setColorOverride("accent", e.target.value)} aria-label="Accent color" />
              <span>Accent</span>
            </label>
            <label className="theme-color-chip" title="Window background panel color">
              <input type="color" value={tableColors.panel || tableInfo.panel} onChange={(e) => setColorOverride("panel", e.target.value)} aria-label="Panel color" />
              <span>Panel</span>
            </label>
            <label className="theme-color-chip" title="Window frame & border line color">
              <input type="color" value={tableColors.edge || tableInfo.edge} onChange={(e) => setColorOverride("edge", e.target.value)} aria-label="Border color" />
              <span>Border</span>
            </label>
            <label className="theme-color-chip" title="Main font & text color across windows, chat and buttons">
              <input type="color" value={tableColors.text || tableInfo.text} onChange={(e) => setColorOverride("text", e.target.value)} aria-label="Font color" />
              <span>Text</span>
            </label>
            <label className="theme-color-chip" title="Secondary font color for hints, labels and subtitles">
              <input type="color" value={tableColors.muted || tableInfo.muted} onChange={(e) => setColorOverride("muted", e.target.value)} aria-label="Muted font color" />
              <span>Muted text</span>
            </label>
            {hasCustomColors ? (
              <button type="button" className="ghost theme-color-reset" data-action="theme-colors-reset" onClick={clearColorOverrides}>
                Reset colors
              </button>
            ) : (
              <small className="hint" style={{ margin: 0 }}>
                Optional overrides over {tableInfo.label}
              </small>
            )}
          </div>
        ) : null}

        {gm ? (
          <div className="theme-frame-section" data-theme-frames>
            <div className="theme-frame-head">
              <span className="theme-colors-title">Window border style</span>
              <small className="hint" style={{ margin: 0 }}>
                {tableFrame ? frameStyleInfoOf(tableFrame).blurb : `Using ${tableInfo.label}'s default frame`}
              </small>
            </div>
            <div className="theme-frame-grid" role="radiogroup" aria-label="Window border style">
              {FRAME_STYLES.map((frame) => {
                const picked = tableFrame === frame.id;
                return (
                  <button
                    key={frame.id || "default"}
                    type="button"
                    role="radio"
                    aria-checked={picked}
                    className={`theme-frame-card${picked ? " is-active" : ""}`}
                    data-frame-pick={frame.id || "default"}
                    title={frame.blurb}
                    onClick={() => session.setTableOptions({ frameStyle: frame.id })}
                  >
                    <span className="theme-frame-swatch" aria-hidden="true">
                      {frame.cornerSvg ? (
                        <span className="theme-frame-svg" dangerouslySetInnerHTML={{ __html: frame.cornerSvg }} />
                      ) : (
                        <span className="theme-frame-auto">Auto</span>
                      )}
                    </span>
                    <span className="theme-frame-label">{frame.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {gm ? (
          <div className="theme-save-bar">
            <button
              type="button"
              className="theme-save-trigger"
              data-action="theme-save-open"
              onClick={() => {
                setSavingOpen((o) => !o);
                if (!saveName) setSaveName(`My ${tableInfo.label}`);
              }}
            >
              + Save current setup as theme
            </button>
            {saveNote ? <span className="theme-save-toast">{saveNote}</span> : null}
          </div>
        ) : null}

        {gm && savingOpen ? (
          <form
            className="theme-save-form"
            data-theme-save-form
            onSubmit={(e) => {
              e.preventDefault();
              void saveCurrentAsTheme();
            }}
          >
            <div className="theme-save-fields">
              <label>
                <span>Theme name</span>
                <input
                  type="text"
                  required
                  maxLength={48}
                  placeholder="e.g. Saltmarsh Storm, Greyhawk Night…"
                  value={saveName}
                  data-theme-save-name
                  onChange={(e) => setSaveName(e.target.value)}
                />
              </label>
              <label>
                <span>Short note (optional)</span>
                <input
                  type="text"
                  maxLength={90}
                  placeholder="e.g. Custom walnut wallpaper, Kraken decal & sea glass dice"
                  value={saveBlurb}
                  onChange={(e) => setSaveBlurb(e.target.value)}
                />
              </label>
            </div>
            <p className="hint" style={{ margin: 0 }}>
              Captures your active base theme, window border style, custom colors (including font colors), desktop wallpaper &amp; fit, background decal, GM icon, dice tower, 3D dice look, seat color, and character sheet style — available in every campaign.
            </p>
            <div className="theme-save-buttons">
              <button type="submit" className="primary" data-action="theme-save-confirm" disabled={!saveName.trim()}>
                Save Theme
              </button>
              <button type="button" className="ghost" onClick={() => setSavingOpen(false)}>
                Cancel
              </button>
            </div>
          </form>
        ) : null}

        {customThemes.length > 0 ? (
          <>
            <h3 className="theme-section-title">Your saved themes</h3>
            <div className="theme-cards theme-custom-grid" role="radiogroup" aria-label="Your saved themes">
              {customThemes.map((ct) => {
                const base = themeInfoOf(ct.baseTheme);
                const checked = gm && activeCustomId === ct.id;
                const swatchAccent = ct.themeColors?.accent || base.accent;
                const swatchPanel = ct.themeColors?.panel || base.panel;
                const swatchEdge = ct.themeColors?.edge || base.edge;
                const summary = [
                  ct.frameStyle ? `Frame: ${frameStyleInfoOf(ct.frameStyle).label}` : "",
                  ct.wallpaper ? `Wall: ${niceLeaf(ct.wallpaper)}` : "",
                  ct.decal ? `Decal: ${niceLeaf(ct.decal)}` : "",
                  ct.gmIcon ? `Icon: ${niceLeaf(ct.gmIcon)}` : "",
                  ct.themeColors ? "Custom colors" : "",
                ]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <div key={ct.id} className={`theme-card-wrap${checked ? " is-active" : ""}`} data-custom-theme={ct.id}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      className={`theme-card${base.mode === "light" ? " is-light" : ""}`}
                      style={{ "--swatch-accent": swatchAccent, "--swatch-panel": swatchPanel, "--swatch-edge": swatchEdge } as React.CSSProperties}
                      onClick={() => applyCustomTheme(ct)}
                    >
                      <span className="theme-card-preview" aria-hidden="true">
                        <i className="theme-card-bar" />
                        <i className="theme-card-dot" />
                      </span>
                      <span className="theme-card-info">
                        <strong>
                          {ct.name}
                          <em className="theme-card-mode theme-custom-badge">Custom</em>
                        </strong>
                        <small>{ct.blurb || summary || `Based on ${base.label}`}</small>
                        {ct.blurb && summary ? <small className="theme-card-dice">{summary}</small> : null}
                      </span>
                    </button>
                    {gm ? (
                      <div className="theme-card-actions">
                        <button type="button" className="ghost" title="Overwrite this saved theme with your current tabletop setup" onClick={() => void updateCustomTheme(ct)}>
                          Update
                        </button>
                        <button type="button" className="ghost danger" title="Delete this saved theme" onClick={() => void deleteCustomTheme(ct)}>
                          Delete
                        </button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </>
        ) : null}

        <div className="theme-builtin-head">
          <h3 className="theme-section-title">Built-in themes</h3>
          {gm ? (
            <div className="theme-builtin-tools">
              <label className="theme-dice-toggle">
                <input type="checkbox" checked={applyDice} onChange={(e) => setApplyDice(e.target.checked)} />
                <span>Also switch dice</span>
              </label>
              {confirmMatch ? (
                <span className="theme-match-confirm">
                  <span>Replace current custom setup?</span>
                  <button type="button" className="danger" data-theme-match-confirm onClick={requestRulesetMatch}>
                    Yes, reset
                  </button>
                  <button type="button" className="ghost" onClick={() => setConfirmMatch(false)}>
                    Cancel
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  className="ghost theme-match-btn"
                  data-theme-match
                  title="Switch the table back to the recommended built-in theme and dice for this game"
                  onClick={requestRulesetMatch}
                >
                  Reset to {session.ruleset || game.names?.[0] || "game"} preset ({rulesetTheme.label}
                  {matchedDice ? ` · ${matchedDice.name} dice` : ""})
                </button>
              )}
            </div>
          ) : null}
        </div>

        <div className="theme-cards" role="radiogroup" aria-label="Theme">
          {TABLE_THEMES.map((theme) => {
            const checked = gm ? !activeCustomId && tableTheme === theme.id : !following && active === theme.id;
            const resolvedDice = resolveThemeDice(theme.diceSet, theme.diceFallback, packSets);
            return (
              <button
                key={theme.id || "kraken"}
                type="button"
                role="radio"
                aria-checked={checked}
                className={`theme-card${theme.mode === "light" ? " is-light" : ""}`}
                data-theme-pick={theme.id || "kraken"}
                style={{ "--swatch-accent": theme.accent, "--swatch-panel": theme.panel, "--swatch-edge": theme.edge } as React.CSSProperties}
                onClick={() => pick(theme.id)}
              >
                <span className="theme-card-preview" aria-hidden="true">
                  <i className="theme-card-bar" />
                  <i className="theme-card-dot" />
                </span>
                <span className="theme-card-info">
                  <strong>
                    {theme.label}
                    <em className="theme-card-mode">{theme.mode === "light" ? "Light" : "Dark"}</em>
                  </strong>
                  <small>{theme.blurb}</small>
                  {resolvedDice ? <small className="theme-card-dice">Dice: {resolvedDice.name}</small> : null}
                </span>
              </button>
            );
          })}
        </div>
        <SheetStylePicker style={settings.sheetStyle ?? ""} />
      </div>
    </div>
  );
}

// The look of character sheets, each person's own choice (the GM's too): the same sheet, the same fields.
export const SHEET_STYLES = [
  { id: "", label: "Ledger", blurb: "The standard sheet: ruled boxes, everything in reach" },
  { id: "herald", label: "Herald", blurb: "Banner art, heraldic shields and bright bars" },
] as const;

function SheetStylePicker({ style }: { style: string }) {
  return (
    <>
      <h3 className="theme-section-title">Character sheets</h3>
      <p className="hint" style={{ margin: 0 }}>
        Only your screen: every sheet you open takes this look.
      </p>
      <div className="theme-cards sheet-style-cards" role="radiogroup" aria-label="Character sheet style">
        {SHEET_STYLES.map((item) => (
          <button key={item.id || "ledger"} type="button" role="radio" aria-checked={style === item.id} className="theme-card sheet-style-card" data-sheet-style-pick={item.id || "ledger"} onClick={() => diceStore.update({ sheetStyle: item.id })}>
            <span className="theme-card-preview" data-sheet-preview={item.id || "ledger"} aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span className="theme-card-info">
              <strong>{item.label}</strong>
              <small>{item.blurb}</small>
            </span>
          </button>
        ))}
      </div>
    </>
  );
}

// The GM's own modifiers (FG's Modifiers window, which the GM may add to): one a line, "Higher ground +1".
function ModifierPresetsSetting({ session }: { session: Session }) {
  const saved = (session.options.modifierPresets ?? []).map((item) => `${item.label} ${item.value >= 0 ? "+" : ""}${item.value}`).join("\n");
  const [draft, setDraft] = useState(saved);
  useEffect(() => setDraft(saved), [saved]);
  const send = (value: string) => {
    const list = value
      .split("\n")
      .map((line) => /^(.*?)\s*([+-]?\d+)\s*$/.exec(line.trim()))
      .filter((match): match is RegExpExecArray => Boolean(match && match[1].trim()))
      .map((match) => ({ label: match[1].trim(), value: Number(match[2]) }));
    if (JSON.stringify(list) !== JSON.stringify(session.options.modifierPresets ?? [])) session.setTableOptions({ modifierPresets: list });
  };
  return (
    <SettingsSection title="Modifiers" setting="modifier-presets">
      <SettingRow className="set-row-wide" label="Your modifiers" hint="Named numbers beside every player's modifier box, one a line: a click puts it in the box for the next roll. Higher ground +1, Bless +2, Fog -2.">
        <textarea className="set-textarea" rows={3} value={draft} placeholder={"Higher ground +1\nPartial cover +2"} aria-label="Your modifiers" data-setting="modifier-presets" onChange={(event) => setDraft(event.target.value)} onBlur={(event) => send(event.target.value)} />
      </SettingRow>
    </SettingsSection>
  );
}

// The GM's own coins (FG's Currency list): the party sheet's and parcels' coins instead of the game's.
function CurrencySetting({ session }: { session: Session }) {
  const game = (manifestOf(session.ruleset).party?.currency ?? []).join(", ");
  const saved = (session.options.currencies ?? []).join(", ");
  const [draft, setDraft] = useState(saved);
  useEffect(() => setDraft(saved), [saved]);
  const send = (value: string) => {
    const list = value.split(",").map((name) => name.trim()).filter(Boolean);
    if (list.join(", ") !== saved) session.setTableOptions({ currencies: list });
  };
  return (
    <SettingsSection title="Currency" setting="currency">
      <SettingRow className="set-row-wide" label="Your coins" hint={`The money of your world, most valuable first, comma between: the party sheet's and treasure parcels' coins. Empty: the game's own (${game || "none"}).`}>
        <input className="set-textarea" value={draft} placeholder={game || "Crowns, Shields, Pennies"} aria-label="Your coins" data-setting="currency-list" onChange={(event) => setDraft(event.target.value)} onBlur={(event) => send(event.target.value)} onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && send((event.target as HTMLInputElement).value)} />
      </SettingRow>
      <CoinDetails session={session} coins={(session.options.currencies?.length ? session.options.currencies : manifestOf(session.ruleset).party?.currency) ?? []} />
    </SettingsSection>
  );
}

// FG's currency weight and value: each coin's weight (the game's unit, one coin) and value (in the first coin). A
// weight counts toward a character's load in place of the game's coins to the pound; values give the coins' worth.
function CoinDetails({ session, coins }: { session: Session; coins: string[] }) {
  const info = session.options.currencyInfo ?? {};
  const set = (coin: string, field: "weight" | "value", text: string) => {
    const value = text.trim() === "" ? undefined : Number(text);
    if (value !== undefined && !Number.isFinite(value)) return;
    const next = { ...info, [coin]: { ...info[coin], [field]: value } };
    if (value === undefined) delete next[coin][field];
    if (JSON.stringify(next) !== JSON.stringify(info)) session.setTableOptions({ currencyInfo: next });
  };
  if (!coins.length) return null;
  return (
    <SettingRow className="set-row-wide" label="Weight and value" hint={`Each coin's weight (one coin, in the game's unit; empty: the game's own) and its value in ${coins[0]} (empty: no worth shown).`}>
      <table className="coin-details" data-setting="currency-details">
        <thead>
          <tr>
            <th scope="col">Coin</th>
            <th scope="col">Weight</th>
            <th scope="col">Value</th>
          </tr>
        </thead>
        <tbody>
          {coins.map((coin) => (
            <tr key={coin}>
              <th scope="row">{coin}</th>
              <td>
                <input key={`w-${coin}-${info[coin]?.weight ?? ""}`} type="number" min={0} step="any" defaultValue={info[coin]?.weight ?? ""} placeholder="game's" aria-label={`${coin} weight`} onBlur={(event) => set(coin, "weight", event.target.value)} />
              </td>
              <td>
                <input key={`v-${coin}-${info[coin]?.value ?? ""}`} type="number" min={0} step="any" defaultValue={info[coin]?.value ?? ""} placeholder="-" aria-label={`${coin} value`} onBlur={(event) => set(coin, "value", event.target.value)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </SettingRow>
  );
}

// The GM's own chat languages (FG's Languages list): offered in the chat's language menu beside the
// game's own and those its characters know. One per line or comma between.
function LanguagesSetting({ session }: { session: Session }) {
  const saved = (session.options.languages ?? []).join(", ");
  const [draft, setDraft] = useState(saved);
  useEffect(() => setDraft(saved), [saved]);
  const send = (value: string) => {
    const list = value.split(/[,\n]/).map((name) => name.trim()).filter(Boolean);
    if (list.join(", ") !== saved) session.setTableOptions({ languages: list });
  };
  return (
    <SettingsSection title="Chat languages" setting="languages">
      <SettingRow className="set-row-wide" label="Your languages" hint={`Spoken in chat from the language menu: those whose characters know one read the words, the others hear only its sounds, and you see who understood. The game's own (${gameLanguages(rulesetFor(session.ruleset ?? "").id).slice(0, 6).join(", ") || "none"}...) and the characters' are offered anyway.`}>
        <textarea className="set-textarea" rows={2} value={draft} placeholder="Thieves' Cant, Old Imperial" aria-label="Your languages" data-setting="languages-list" onChange={(event) => setDraft(event.target.value)} onBlur={(event) => send(event.target.value)} />
      </SettingRow>
    </SettingsSection>
  );
}

// Map Studio's asset packs (the GM's): the folders of Dungeondraft packs and
// of art packs (.mod) it reads. Nothing is assumed: each GM points at their
// own (Fantasy Grounds' modules folder is read anyway). Changed, Map Studio's
// library is read again.
function StudioFoldersSetting() {
  const kraken = window.kraken;
  const [settings, setSettings] = useState<StudioSettings | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    void kraken?.studioSettings?.().then(setSettings).catch((reason: Error) => setError(reason.message));
  }, []);
  if (!kraken?.studioSettings) return null;
  const save = (patch: { dungeondraftFolders?: string[]; packFolders?: string[] }) =>
    void kraken.studioSettings?.(patch).then(setSettings).catch((reason: Error) => setError(reason.message));
  const lists: [keyof Pick<StudioSettings, "dungeondraftFolders" | "packFolders">, "dd" | "pack", string, string][] = [
    ["dungeondraftFolders", "dd", "Dungeondraft packs", "Folders holding .dungeondraft_pack files"],
    ["packFolders", "pack", "Art packs", "Folders holding art packs (.mod)"],
  ];
  return (
    <SettingsSection title="Map Studio art" setting="studio-folders">
      {error ? <p className="error">{error}</p> : null}
      {lists.map(([key, kind, label, hint]) => (
        <div key={key} className="studio-folder-list" data-studio-folders={key}>
          <span className="set-text">
            <span className="set-label">{label}</span>
            <span className="set-hint">{hint}.</span>
          </span>
          <div className="studio-folder-items">
          {(settings?.[key] ?? []).length === 0 ? <span className="set-hint">None yet.</span> : null}
          {(settings?.[key] ?? []).map((folder) => (
            <span key={folder} className={settings?.found[folder] === false ? "studio-folder missing" : "studio-folder"} data-folder={folder} title={settings?.found[folder] === false ? "This folder is not there" : folder}>
              {folder}
              <button type="button" aria-label={`Stop reading ${folder}`} onClick={() => save({ [key]: (settings?.[key] ?? []).filter((item) => item !== folder) })}>
                ×
              </button>
            </span>
          ))}
          <button
            type="button"
            data-action={`studio-add-${kind}`}
            title={hint}
            onClick={() => {
              void kraken.studioPickFolder?.(kind).then((folder) => {
                if (folder) save({ [key]: [...(settings?.[key] ?? []), folder] });
              });
            }}
          >
            Add a folder…
          </button>
          </div>
        </div>
      ))}
    </SettingsSection>
  );
}

// Where Fantasy Grounds and Foundry VTT keep their data on this computer (their modules, made into packs; FG's decals
// and art): found by themselves (FG's own Data folder setting, else its default), or a folder the GM chooses.
function DataFoldersSetting() {
  const kraken = window.kraken;
  const [settings, setSettings] = useState<StudioSettings | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    void kraken?.studioSettings?.().then(setSettings).catch((reason: Error) => setError(reason.message));
  }, []);
  if (!kraken?.studioSettings) return null;
  const save = (patch: { fgDataFolder?: string; foundryDataFolder?: string }) =>
    void kraken.studioSettings?.(patch).then(setSettings).catch((reason: Error) => setError(reason.message));
  const FROM: Record<string, string> = { env: "set by KRAKEN_FG_DATA", setting: "your choice", fg: "Fantasy Grounds' own setting", foundry: "Foundry's own setting", default: "the usual place" };
  const rows: ["fgDataFolder" | "foundryDataFolder", "fgData" | "foundryData", "fg" | "foundry", string, string][] = [
    ["fgDataFolder", "fgData", "fg", "Fantasy Grounds data", "The folder holding Fantasy Grounds' modules, campaigns and extensions: books are made into packs from its modules"],
    ["foundryDataFolder", "foundryData", "foundry", "Foundry VTT data", "Foundry's Data folder, holding its modules, systems and worlds"],
  ];
  return (
    <SettingsSection title="Other programs' data folders" setting="data-folders">
      {error ? <p className="error">{error}</p> : null}
      {rows.map(([key, inUse, kind, label, hint]) => {
        const now = settings?.[inUse];
        const chosen = settings?.[key] ?? "";
        return (
          <div key={key} className="studio-folder-list" data-data-folder={kind}>
            <span className="set-text">
              <span className="set-label">{label}</span>
              <span className="set-hint">{hint}.</span>
            </span>
            <div className="studio-folder-items">
              {now ? (
                <span className={settings?.found[now.folder] === false ? "studio-folder missing" : "studio-folder"} data-folder={now.folder} data-from={now.from} title={settings?.found[now.folder] === false ? "This folder is not there" : `${now.folder} (${FROM[now.from] ?? now.from})`}>
                  {now.folder} <span className="set-hint">({FROM[now.from] ?? now.from})</span>
                  {chosen ? (
                    <button type="button" aria-label={`Find ${label} by itself`} data-action={`data-folder-auto-${kind}`} onClick={() => save({ [key]: "" })}>
                      ×
                    </button>
                  ) : null}
                </span>
              ) : null}
              <button
                type="button"
                data-action={`data-folder-pick-${kind}`}
                title={hint}
                onClick={() => {
                  void kraken.studioPickFolder?.(kind).then((folder) => {
                    if (folder) save({ [key]: folder });
                  });
                }}
              >
                Choose a folder…
              </button>
            </div>
          </div>
        );
      })}
    </SettingsSection>
  );
}

// Which dice sit on the chat tray for every seat at this table.
// Defaults to the active ruleset's own dice; GMs can switch to all dice or toggle individual dice.
function DiceTraySetting({ session }: { session: Session }) {
  const manifest = rulesetFor(session.ruleset ?? "");
  const gameName = session.ruleset || manifest.names?.[0] || "this game";
  const gameDice = defaultTrayIdsFor(manifest);
  const override = session.options.diceTray;
  const mode: "game" | "all" | "custom" = override === "all" ? "all" : Array.isArray(override) && override.length > 0 ? "custom" : "game";
  const active = resolveTrayIdsFor(manifest, override);
  const activeSet = new Set(active);
  const setMode = (next: "game" | "all") => {
    session.setTableOptions({ diceTray: next === "all" ? "all" : null } as unknown as Partial<Session["options"]>);
  };
  const toggleDie = (id: string) => {
    let next: string[];
    if (activeSet.has(id)) {
      if (activeSet.size <= 1) return;
      next = [...activeSet].filter((item) => item !== id);
    } else {
      const order = new Map(ALL_TRAY_IDS.map((item, i) => [item, i]));
      next = [...activeSet, id].sort((a, b) => (order.get(a) ?? 99) - (order.get(b) ?? 99));
    }
    const matchesGame = next.length === new Set(gameDice).size && next.every((item) => gameDice.includes(item));
    session.setTableOptions({ diceTray: matchesGame ? null : next } as unknown as Partial<Session["options"]>);
  };
  return (
    <SettingRow
      label="Dice shown on the tray"
      hint={`Automatically shows only the dice ${gameName} uses (${gameDice.join(", ")}). Switch to All dice or toggle individual dice below; any other die stays under right-click Custom Dice or /r.`}
    >
      <div className="dice-tray-setting" data-setting="dice-tray">
        <div className="dice-tray-modes" role="group" aria-label="Dice tray mode">
          <button type="button" className={mode === "game" ? "on" : ""} aria-pressed={mode === "game"} data-dice-tray-mode="game" onClick={() => setMode("game")}>
            Match {gameName}
          </button>
          <button type="button" className={mode === "all" ? "on" : ""} aria-pressed={mode === "all"} data-dice-tray-mode="all" onClick={() => setMode("all")}>
            All standard dice
          </button>
        </div>
        <div className="dice-tray-picks" role="group" aria-label="Dice on tray">
          {ALL_TRAY_IDS.map((id) => {
            const on = activeSet.has(id);
            return (
              <button
                key={id}
                type="button"
                className={on ? "on" : ""}
                aria-pressed={on}
                data-dice-tray-die={id}
                title={on ? `Hide ${id} from the dice tray` : `Show ${id} on the dice tray`}
                onClick={() => toggleDie(id)}
              >
                {id === "d100" ? "d%" : id}
              </button>
            );
          })}
        </div>
      </div>
    </SettingRow>
  );
}

// How long landed dice stay on the table before they fade, for every seat:
// the GM's to set (a slider and the seconds), sent when the slider is let go.
function DiceHoldSetting({ session }: { session: Session }) {
  const saved = session.options.diceHold ?? 2.6;
  const [seconds, setSeconds] = useState(saved);
  useEffect(() => setSeconds(saved), [saved]);
  const send = (value: number) => {
    const clean = Math.round(Math.min(60, Math.max(0.5, value)) * 10) / 10;
    setSeconds(clean);
    if (clean !== saved) session.setTableOptions({ diceHold: clean } as never);
  };
  return (
    <SettingRow label="Dice stay on the table" hint="Seconds the landed dice stay before they fade, for everyone." className="settings-dice-hold">
      <input type="range" min={0.5} max={15} step={0.1} value={Math.min(15, seconds)} aria-label="Dice on the table (slider)" data-setting="dice-hold-slider" onChange={(event) => setSeconds(Number(event.target.value))} onPointerUp={() => send(seconds)} onKeyUp={() => send(seconds)} onBlur={() => send(seconds)} />
      <input type="number" className="set-number" min={0.5} max={60} step={0.1} value={seconds} aria-label="Dice on the table (seconds)" data-setting="dice-hold" onChange={(event) => setSeconds(Number(event.target.value))} onBlur={(event) => send(Number(event.target.value))} onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && send(Number((event.target as HTMLInputElement).value))} />
      <span className="set-unit">s</span>
    </SettingRow>
  );
}

// Ability cards: off unless this player wants them (kept in this browser).
function CardsSetting() {
  const cards = useSyncExternalStore(cardsStore.subscribe, cardsStore.settings);
  return (
    <SettingsSection title="Ability cards" setting="cards-section">
      <Toggle label="Spells and weapons as cards" hint="Your character's spells and weapons as painted cards, on a Cards tab of the character sheet (Undock puts them in a window of their own, anywhere on the table or out of the app) and the Cards button in the sidebar. They roll the same as the sheet. Off unless you want them." setting="cards" checked={cards.on} onChange={(on) => cardsStore.set({ on })} />
      {cards.on ? <Toggle label="Card effects" hint="Flips, foil and sparks." setting="card-effects" checked={cards.effects} onChange={(on) => cardsStore.set({ effects: on })} /> : null}
    </SettingsSection>
  );
}

// The picture on the table's background, for every seat: FG's desktop decal.
export function TableDecal({ session }: { session: Session }) {
  const id = usePreviewed("decal", session.options.decal);
  if (id === "") return null;
  if (id === "kraken") return <Emblem />;
  const url = session.decalUrl(id);
  // FG's DECALPOS: in the middle, covering the table, or as large as fits (Maelstrom's emblem stays in the middle).
  return url ? <img key={id} className="emblem decal" data-fit={session.options.decalFit ?? "center"} src={url} alt="" draggable={false} /> : <Emblem />;
}

const KRAKEN: DecalItem = { id: "kraken", name: "Kraken", group: "Maelstrom" };
const cleanError = (error: unknown) => (error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") : "Could not add that picture.");

// The game this campaign is played with (Kraken's own pictures come in a set for each).
// A picture's game folder or name and the campaign's game, spelled loosely: "D&D 5e" and "Traveller 2e"
// go with campaigns of "D&D 5E" and "Traveller" (case, spaces and signs aside, one the start of the other).
function sameGame(folder: string | undefined, game: string): boolean {
  const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
  const a = plain(folder ?? "");
  const b = plain(game);
  return !!a && !!b && (a.startsWith(b) || b.startsWith(a));
}

function useCampaignRuleset(session: Session) {
  const [ruleset, setRuleset] = useState("");
  const campaignId = session.hostInfo?.campaignId ?? "";
  useEffect(() => {
    let live = true;
    void window.kraken
      ?.campaigns()
      .then((list) => live && setRuleset(list.find((item) => item.id === campaignId)?.ruleset ?? ""))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [campaignId]);
  return ruleset;
}

// Choose the background decal, as FG's Select Decal, or the desktop's
// wallpaper (FG's desktop theme): pictures by name, a set for each game
// (this campaign's first), a search, none at all. Better than FG: Browse picks
// a picture from anywhere on this computer (or drop one here); it is copied
// into Kraken's assets folder, so every campaign can use it from then on.
export function DecalPicker({ session, kind = "decal", onClose }: { session: Session; kind?: PictureKind; onClose?: () => void }) {
  const wallpaper = kind === "wallpaper";
  const gmIcon = kind === "gmicon";
  // The dice tower: Kraken's drawn looks first, then the GM's own tower pictures.
  const tower = kind === "tower";
  const current = wallpaper ? session.options.wallpaper : gmIcon ? session.options.gmIcon : tower ? session.options.towerStyle || "stone" : session.options.decal;
  const [items, setItems] = useState<DecalItem[] | null>(null);
  const [failed, setFailed] = useState("");
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState("");
  const [chosen, setChosen] = useState(current);
  const [dropping, setDropping] = useState(false);
  // A click makes it the table's at once (no Apply); Revert, or Cancel in the picker's own window, puts back what was
  // there when the picker opened.
  const previewKey: PreviewKey = wallpaper ? "wallpaper" : gmIcon ? "gmIcon" : tower ? "towerStyle" : "decal";
  const kept = useRef(false);
  // The wallpaper's position (as Windows'), set at once like the pictures.
  const [fit, setFit] = useState<WallpaperFit>(session.options.wallpaperFit ?? "tile");
  const opened = useRef({ id: current, fit: session.options.wallpaperFit ?? "tile" });
  useEffect(() => {
    setChosen(current);
  }, [current]);
  useEffect(() => {
    setFit(session.options.wallpaperFit ?? "tile");
  }, [session.options.wallpaperFit]);
  const choose = (id: string) => {
    setChosen(id);
    if (wallpaper && id) {
      // Panoramic Scene wallpapers (with or without leading numbering) fill the screen; standard tiled wallpapers return to Tile.
      const nextFit: WallpaperFit = /(?:^|\/)(?:\d+[\s_-]+)?Scene[\s_-]/i.test(id) ? "fill" : "tile";
      if (nextFit !== fit) setFit(nextFit);
      apply(id, nextFit);
    } else {
      apply(id);
    }
  };
  useEffect(
    () => () => {
      // Kept: the preview stays until the table's own setting has come back, so nothing flickers to the old one.
      const clear = () => {
        pickerPreview.clear(previewKey);
        if (wallpaper) pickerPreview.clear("wallpaperFit");
      };
      if (kept.current) window.setTimeout(clear, 1500);
      else clear();
    },
    [previewKey, wallpaper],
  );
  const kraken = window.kraken;
  const ruleset = useCampaignRuleset(session);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    let live = true;
    session
      .decalList(kind)
      .then((list) => live && setItems(list))
      .catch(() => live && setItems([]));
    return () => {
      live = false;
    };
  }, [session.decalList, kind, session.contentAt]);

  async function refresh() {
    setRefreshing(true);
    setFailed("");
    try {
      setItems(await session.decalList(kind, true));
    } catch (error) {
      setFailed(cleanError(error));
    } finally {
      setRefreshing(false);
    }
  }

  const all = useMemo(
    () => [
      ...(tower
        ? TOWER_LOOKS.map((look): DecalItem => ({ id: look.id, name: look.name, group: "Maelstrom" }))
        : wallpaper || gmIcon
          ? []
          : [KRAKEN]),
      ...(items ?? []),
    ],
    [items, wallpaper, gmIcon, tower],
  );
  // A chip for each set: this campaign's game first, then Kraken's, then the rest.
  const sets = useMemo(() => {
    const names = [...new Set(all.map((item) => item.ruleset ?? item.group))];
    return names.sort((a, b) => Number(sameGame(b, ruleset)) - Number(sameGame(a, ruleset)) || Number(b === "Maelstrom") - Number(a === "Maelstrom"));
  }, [all, ruleset]);
  const shown = useMemo(() => {
    const wanted = search.trim().toLowerCase();
    const mine = (item: DecalItem) => Number(sameGame(item.ruleset, ruleset));
    return all
      .filter((item) => !group || (item.ruleset ?? item.group) === group)
      .filter((item) => !wanted || `${item.group} ${item.name} ${item.ruleset ?? ""}`.toLowerCase().includes(wanted))
      .sort((a, b) => mine(b) - mine(a));
  }, [all, group, search, ruleset]);

  const [savedNote, setSavedNote] = useState(false);
  function apply(id: string, at: WallpaperFit = fit) {
    // The table's own setting, not a preview: it comes straight back (and a change made elsewhere shows at once).
    pickerPreview.clear(previewKey);
    if (wallpaper) pickerPreview.clear("wallpaperFit");
    kept.current = true;
    session.setTableOptions(wallpaper ? { wallpaper: id, wallpaperFit: at } : gmIcon ? { gmIcon: id } : tower ? { towerStyle: id || "stone" } : { decal: id });
    setSavedNote(true);
    window.setTimeout(() => setSavedNote(false), 1800);
  }
  // Back to what was there when the picker opened.
  function revert() {
    setChosen(opened.current.id);
    if (wallpaper) setFit(opened.current.fit);
    apply(opened.current.id, opened.current.fit);
  }

  function added(item: DecalItem) {
    setItems((list) => [item, ...(list ?? []).filter((other) => other.id !== item.id)]);
    choose(item.id);
    setSearch("");
    setGroup("");
  }

  async function browse() {
    setFailed("");
    try {
      const item = await kraken?.pickDecal(kind);
      if (item) added(item);
    } catch (error) {
      setFailed(cleanError(error));
    }
  }

  async function drop(event: DragEvent) {
    event.preventDefault();
    setDropping(false);
    const file = event.dataTransfer.files[0];
    if (!file || !kraken) return;
    setFailed("");
    try {
      added(await kraken.addDecal(file.name, new Uint8Array(await file.arrayBuffer()), kind));
    } catch (error) {
      setFailed(cleanError(error));
    }
  }

  return (
    <div
      className={dropping ? "decal-picker dropping" : "decal-picker"}
      data-kind={kind}
      onDragOver={(event) => {
        if ([...event.dataTransfer.types].includes("Files")) {
          event.preventDefault();
          setDropping(true);
        }
      }}
      onDragLeave={() => setDropping(false)}
      onDrop={(event) => void drop(event)}
    >
      {sets.length > 1 ? (
        <div className="decal-sets" role="tablist" aria-label="Sets">
          <button type="button" role="tab" aria-selected={group === ""} className={group === "" ? "decal-set on" : "decal-set"} onClick={() => setGroup("")}>
            All
          </button>
          {sets.map((name) => (
            <button key={name} type="button" role="tab" aria-selected={group === name} className={group === name ? "decal-set on" : "decal-set"} data-set={name} onClick={() => setGroup(name)}>
              {name}
              {name === ruleset ? <span className="decal-set-mark">this campaign</span> : null}
            </button>
          ))}
        </div>
      ) : null}
      <div className={wallpaper ? "decal-grid walls" : "decal-grid"} role="listbox" aria-label={wallpaper ? "Wallpapers" : "Decals"}>
        {shown.map((item) => (
          <button
            key={item.id}
            type="button"
            role="option"
            aria-selected={chosen === item.id}
            className={chosen === item.id ? "decal-tile on" : "decal-tile"}
            data-decal={item.id}
            title={`${item.group}\n${item.name}`}
            onClick={() => choose(item.id)}
            onDoubleClick={() => onClose?.()}
          >
            {wallpaper ? (
              <span className="decal-thumb wall" style={{ backgroundImage: `url("${session.decalUrl(item.id, "wallpaper")}")` }} />
            ) : (
              <span className={gmIcon ? "decal-thumb icon" : tower ? "decal-thumb tower" : "decal-thumb"}>
                {tower && towerLook(item.id) ? <TowerArt on={chosen === item.id} style={item.id} size={52} /> : item.id === "kraken" ? <Emblem className="decal-image" /> : <img className="decal-image" src={session.decalUrl(item.id, kind)} alt="" loading="lazy" draggable={false} />}
              </span>
            )}
            <span className="decal-name">{item.name}</span>
            {group === "" && item.group !== "Maelstrom" && item.group !== item.name ? <span className="decal-group">{item.group}</span> : null}
          </button>
        ))}
        {items === null ? <p className="hint">Gathering pictures…</p> : null}
        {items !== null && shown.length === 0 ? <p className="hint decal-empty">Nothing by that name.</p> : null}
      </div>
      <div className="decal-search">
        <input type="search" placeholder={wallpaper ? "Search wallpapers" : gmIcon ? "Search icons" : tower ? "Search towers" : "Search decals"} aria-label="Search" value={search} onChange={(event) => setSearch(event.target.value)} />
        <button type="button" className="ghost" data-action="decal-refresh" disabled={refreshing} title="Re-read this assets folder for newly added files without restarting" onClick={() => void refresh()}>
          {refreshing ? "Refreshing…" : "Refresh"}
        </button>
        {kraken ? (
          <button type="button" className="ghost" title="Open the folder Maelstrom keeps these in" onClick={() => void kraken.openDecalFolder(kind)}>
            Assets folder
          </button>
        ) : null}
      </div>
      {tower ? <p className="hint">How the dice tower looks on the table, for everyone. Browse or drop a picture of your own (a PNG with a clear background stands best); it is kept in your assets folder for every campaign.</p> : null}
      {gmIcon ? <p className="hint">Your picture beside everything you say in chat, for the whole table. It follows you into every new campaign.</p> : null}
      {wallpaper ? <p className="hint">A wallpaper repeats across the desktop, so a picture that tiles works best. A picture you add is kept in your assets folder for every campaign.</p> : null}
      {failed ? (
        <p className="error" role="alert">
          {failed}
        </p>
      ) : null}
      <div className="decal-actions">
        {kraken ? (
          <button type="button" data-action="decal-browse" onClick={() => void browse()}>
            Browse…
          </button>
        ) : null}
        {kind === "decal" ? (
          <label className="wallpaper-fit" title="A decal picture in the middle of the table, covering it, or as large as fits. Maelstrom's own emblem stays in the middle.">
            Position{" "}
            <select
              data-setting="decal-fit"
              value={session.options.decalFit ?? "center"}
              onChange={(event) => session.setTableOptions({ decalFit: event.target.value } as never)}
            >
              <option value="center">In the middle</option>
              <option value="fill">Covering the table</option>
              <option value="fit">As large as fits</option>
            </select>
          </label>
        ) : null}
        {wallpaper ? (
          <label className="wallpaper-fit" title="How the picture meets the screen, as Windows' desktop background">
            Position{" "}
            <select
              data-setting="wallpaper-fit"
              value={fit}
              onChange={(event) => {
                const next = event.target.value as WallpaperFit;
                setFit(next);
                apply(chosen, next);
              }}
            >
              <option value="fill">Fill</option>
              <option value="fit">Fit</option>
              <option value="stretch">Stretch</option>
              <option value="tile">Tile</option>
              <option value="center">Centre</option>
            </select>
          </label>
        ) : null}
        {tower ? null : (
          <button type="button" data-action="decal-empty" onClick={() => choose("")}>
            {wallpaper ? "Use Theme Wallpaper" : gmIcon ? "Name Only" : "Use Empty Decal"}
          </button>
        )}
        <span className="spacer" />
        {savedNote ? <span className="hint decal-saved">Applied</span> : null}
        <button type="button" data-action="decal-revert" title="Put back what was there when this opened" disabled={chosen === opened.current.id && (!wallpaper || fit === opened.current.fit)} onClick={revert}>
          Revert
        </button>
        {onClose ? (
          <button type="button" className="primary" data-action="decal-done" onClick={onClose}>
            Done
          </button>
        ) : null}
      </div>
    </div>
  );
}

// The turn timer (Settings > Combat): the seconds each turn has, counted down on the tracker and the active player's
// screen; at zero a chime and "Time". The turn passes on at zero only with "End the turn at zero" ticked too.
const TIMER_PRESETS = [30, 60, 90, 120];
function TurnTimerSetting({ session }: { session: Session }) {
  const seconds = session.options.turnTimer ?? 0;
  // Other: picked here, or a time none of the presets is (set by an agent, kraken_table_options turnTimer).
  const [picked, setCustom] = useState(false);
  const custom = picked || (seconds > 0 && !TIMER_PRESETS.includes(seconds));
  const [typed, setTyped] = useState(String(seconds || 45));
  useEffect(() => {
    if (seconds > 0) setTyped(String(seconds));
  }, [seconds]);
  const keep = (text: string) => {
    const value = Math.round(Number(text));
    if (Number.isFinite(value) && value >= 5) session.setTableOptions({ turnTimer: Math.min(3600, value) });
    else setTyped(String(seconds || 45));
  };
  return (
    <>
      <SettingRow label="Turn timer" hint="Each turn counts down on the tracker and on the player's screen, the same for everyone. At zero a chime and Time.">
        <span className="turn-timer-setting">
          <select
            value={custom ? "custom" : String(TIMER_PRESETS.includes(seconds) ? seconds : 0)}
            aria-label="Turn timer"
            data-setting="turn-timer"
            onChange={(event) => {
              const value = event.target.value;
              setCustom(value === "custom");
              if (value === "custom") keep(typed);
              else session.setTableOptions({ turnTimer: Number(value) });
            }}
          >
            <option value="0">Off</option>
            {TIMER_PRESETS.map((value) => (
              <option key={value} value={value}>
                {value} seconds
              </option>
            ))}
            <option value="custom">Other</option>
          </select>
          {custom ? (
            <input
              type="number"
              min={5}
              max={3600}
              step={5}
              value={typed}
              aria-label="Turn timer seconds"
              data-setting="turn-timer-seconds"
              onChange={(event) => setTyped(event.target.value)}
              onBlur={(event) => keep(event.target.value)}
              onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && keep((event.target as HTMLInputElement).value)}
            />
          ) : null}
        </span>
      </SettingRow>
      {seconds > 0 ? <Toggle label="End the turn at zero" hint="When the time runs out the next one in the order takes their turn, as Next turn does. Off, the timer only warns." checked={Boolean(session.options.turnTimerEnd)} onChange={(on) => session.setTableOptions({ turnTimerEnd: on })} setting="turn-timer-end" /> : null}
    </>
  );
}

function ChangeContentFolderButton() {
  const [rootPath, setRootPath] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void window.kraken?.contentFolders?.().then((info) => {
      if (info?.root) setRootPath(info.root);
    }).catch(() => {});
  }, []);
  const pick = async () => {
    setBusy(true);
    try {
      const next = await window.kraken?.pickContentRoot?.();
      if (next?.root) {
        setRootPath(next.root);
        await dicePacks.refresh(true);
        tellUser(`Maelstrom content & assets folder is now:\n${next.root}\n\nRestart any hosted table to pick up moved campaigns or packs.`);
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      className="settings-button"
      data-setting="kraken-folder-change"
      disabled={busy}
      title={rootPath ? `Current content folder: ${rootPath}. Click to move or choose another folder on any drive.` : "Choose where Maelstrom VTT stores Packs, Dice, Art Packs, Sound Packs, Decals, and Wallpapers"}
      onClick={() => void pick()}
    >
      {busy ? "Updating…" : "Change Maelstrom folder…"}
    </button>
  );
}

function RefreshAllFoldersButton() {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const refresh = async () => {
    setBusy(true);
    setDone(false);
    try {
      await window.kraken?.contentRefresh?.();
      setDone(true);
      window.setTimeout(() => setDone(false), 1800);
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      className="settings-button"
      data-setting="kraken-folder-refresh"
      disabled={busy}
      title="Re-read every Maelstrom folder (books, dice, towers, decals, wallpapers, GM icons, sounds, tokens, portraits, art packs) without restarting"
      onClick={() => void refresh()}
    >
      {busy ? "Refreshing…" : done ? "Refreshed" : "Refresh all folders"}
    </button>
  );
}
