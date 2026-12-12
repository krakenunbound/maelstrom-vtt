import { useEffect, useState, useSyncExternalStore } from "react";
import { cardsStore } from "../../cards/cardsStore";
import type { Session } from "../../session/useSession";
import { SettingRow, SettingsSection, Toggle } from "../SettingsParts";
import { manifestOf } from "../../rulesets";
import { rulesetFor } from "../../../shared/rulesets/registry.mjs";
import { choicesOf, gameOptionsFor, optionValue, type GameOption } from "../../../shared/rulesets/gameOptions.mjs";
import { gameLanguages } from "../../../shared/text/languages.mjs";

// The game's options (FG's Options window, game by game: the manifest's house rules, C&C's SiegeCore options;
// shared/rulesets/gameOptions.mjs), grouped, each a switch, a choice or a number. The GM's choice is kept with the
// campaign (table options rules) and the host's rules read it; players see the table's choices, read-only.
export function gameOptionsOf(session: Session): GameOption[] {
  return gameOptionsFor(manifestOf(session.ruleset)).filter((item) => item.kind !== "checklist" && (session.role === "dm" || !item.gmOnly));
}
export function GameOptionsSetting({ session }: { session: Session }) {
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

// The GM's own modifiers (FG's Modifiers window, which the GM may add to): one a line, "Higher ground +1".
export function ModifierPresetsSetting({ session }: { session: Session }) {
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
export function CurrencySetting({ session }: { session: Session }) {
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
export function LanguagesSetting({ session }: { session: Session }) {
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

// Ability cards: off unless this player wants them (kept in this browser).
export function CardsSetting() {
  const cards = useSyncExternalStore(cardsStore.subscribe, cardsStore.settings);
  return (
    <SettingsSection title="Ability cards" setting="cards-section">
      <Toggle label="Spells and weapons as cards" hint="Your character's spells and weapons as painted cards, on a Cards tab of the character sheet (Undock puts them in a window of their own, anywhere on the table or out of the app) and the Cards button in the sidebar. They roll the same as the sheet. Off unless you want them." setting="cards" checked={cards.on} onChange={(on) => cardsStore.set({ on })} />
      {cards.on ? <Toggle label="Card effects" hint="Flips, foil and sparks." setting="card-effects" checked={cards.effects} onChange={(on) => cardsStore.set({ effects: on })} /> : null}
    </SettingsSection>
  );
}

// The turn timer (Settings > Combat): the seconds each turn has, counted down on the tracker and the active player's
// screen; at zero a chime and "Time". The turn passes on at zero only with "End the turn at zero" ticked too.
const TIMER_PRESETS = [30, 60, 90, 120];
export function TurnTimerSetting({ session }: { session: Session }) {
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
