import { diceStore } from "../../dice/diceStore";
import { DiceWindow } from "../../dice/DiceWindow";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Session } from "../../session/useSession";
import { SettingRow, SettingsSection, Toggle } from "../SettingsParts";
import { rulesetFor } from "../../../shared/rulesets/registry.mjs";
import { ALL_TRAY_IDS, defaultTrayIdsFor, resolveTrayIdsFor } from "../../../shared/rulesets/diceTray.mjs";
import { DecalPicker } from "./DecalPicker";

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
              <SettingRow label="Chat tray dice size" hint="Size of the clickable dice buttons at the bottom of the Chat window (also /scaledice 60–160).">
                <div className="dice-size-control">
                  <input
                    type="range"
                    min={60}
                    max={160}
                    step={5}
                    value={Math.round((settings.tray ?? 1) * 100)}
                    onChange={(event) => diceStore.update({ tray: Number(event.target.value) / 100 })}
                    aria-label="Chat tray dice size"
                    data-setting="dice-tray-size"
                  />
                  <span>{Math.round((settings.tray ?? 1) * 100)}%</span>
                </div>
              </SettingRow>
              <SettingRow label="Table 3D roll size" hint="Size of the 3D dice rolling across the table (also /scaleroll 50–250).">
                <div className="dice-size-control">
                  <input
                    type="range"
                    min={50}
                    max={250}
                    step={10}
                    value={Math.round((settings.roll ?? 1) * 100)}
                    onChange={(event) => diceStore.update({ roll: Number(event.target.value) / 100 })}
                    aria-label="Table 3D roll size"
                    data-setting="dice-roll-size"
                  />
                  <span>{Math.round((settings.roll ?? 1) * 100)}%</span>
                </div>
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
