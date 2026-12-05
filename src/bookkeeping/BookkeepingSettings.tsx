import { useEffect, useState } from "react";
import type { BookkeepingOptions, Session } from "../session/useSession";
import { rulesetFor } from "../../shared/rulesets/registry.mjs";
import { SettingRow, SettingsSection, Toggle } from "../ui/SettingsParts";

// Settings > Bookkeeping (the GM's): each part of the bookkeeping switched on or off for the whole
// table, as the GM asked ("a DM option to disable so that the nice dm's can have a fun mode where
// they hand-wave off that stuff"). Only the parts this game counts are shown.
const PARTS: { key: keyof BookkeepingOptions; decl: "ammo" | "consumables" | "rations" | "light" | "encumbrance"; label: string; hint: string }[] = [
  { key: "ammo", decl: "ammo", label: "Ammunition", hint: "An attack with a bow, crossbow, sling or firearm spends its arrows, bolts, bullets or rounds; with none left it is refused. After a fight, part of it can be picked up (5E: half)." },
  { key: "consumables", decl: "consumables", label: "Consumables", hint: "Potions, scrolls, a wand's charges and a kit's uses are used up from the sheet or by dragging them onto a creature." },
  { key: "rations", decl: "rations", label: "Rations and water", hint: "Each day that ends on the calendar, and each long rest, eats a ration and drinks a day's water; going without brings the game's penalty (5E: Exhaustion)." },
  { key: "light", decl: "light", label: "Light from the pack", hint: "Lighting a torch takes one from the pack, a lantern a flask of oil; a player with none cannot light it." },
  { key: "encumbrance", decl: "encumbrance", label: "Encumbrance and bag space", hint: "The load, containers' capacity and the game's penalties (speed, checks) on the sheet and on the creature. Off: carried weight is shown, nothing is penalised." },
];

const TORCH_PRESETS = [30, 60, 90, 120];
function TorchTimerSetting({ session }: { session: Session }) {
  const minutes = session.options.torchTimer === undefined ? 60 : session.options.torchTimer;
  const [picked, setCustom] = useState(false);
  const custom = picked || (minutes > 0 && !TORCH_PRESETS.includes(minutes));
  const [typed, setTyped] = useState(String(minutes || 60));
  useEffect(() => {
    if (minutes > 0) setTyped(String(minutes));
  }, [minutes]);
  const keep = (text: string) => {
    const value = Math.round(Number(text));
    if (Number.isFinite(value) && value >= 1) session.setTableOptions({ torchTimer: Math.min(480, value) });
    else setTyped(String(minutes || 60));
  };
  return (
    <SettingRow label="Torch burn timer" hint="Starts automatically whenever someone lights a torch, lantern, or candle (60 min for a torch, 4x for a lantern), tracks each lit flame independently, consumes it from inventory, and extinguishes at zero. Hidden when no lights are burning; pauses when the game is paused.">
      <span className="turn-timer-setting">
        <select
          value={custom ? "custom" : String(TORCH_PRESETS.includes(minutes) ? minutes : 0)}
          aria-label="Torch burn timer"
          data-setting="torch-timer"
          onChange={(event) => {
            const value = event.target.value;
            setCustom(value === "custom");
            if (value === "custom") keep(typed);
            else session.setTableOptions({ torchTimer: Number(value) });
          }}
        >
          <option value="0">Off</option>
          <option value="30">30 minutes</option>
          <option value="60">60 minutes (1 hour, classic)</option>
          <option value="90">90 minutes</option>
          <option value="120">2 hours</option>
          <option value="custom">Other</option>
        </select>
        {custom ? (
          <input
            type="number"
            min={1}
            max={480}
            step={5}
            value={typed}
            aria-label="Torch timer minutes"
            data-setting="torch-timer-minutes"
            onChange={(event) => setTyped(event.target.value)}
            onBlur={(event) => keep(event.target.value)}
            onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && keep((event.target as HTMLInputElement).value)}
          />
        ) : null}
      </span>
    </SettingRow>
  );
}

export function BookkeepingSettings({ session }: { session: Session }) {
  const decl = rulesetFor(session.ruleset ?? "").bookkeeping;
  const now: BookkeepingOptions = { ammo: true, consumables: true, rations: true, light: true, encumbrance: true, variant: false, ...(session.options.bookkeeping ?? {}) };
  const shown = PARTS.filter((part) => decl && decl[part.decl]);
  const set = (patch: Partial<BookkeepingOptions>) => session.setTableOptions({ bookkeeping: { ...now, ...patch } });
  const variant = decl?.encumbrance ? decl.encumbrance.variant : undefined;
  return (
    <SettingsSection title="Bookkeeping" setting="bookkeeping" note="Switch off what your table would rather hand-wave.">
      {shown.map((part) => (
        <Toggle key={part.key} label={part.label} hint={part.hint} checked={now[part.key]} onChange={(on) => set({ [part.key]: on })} setting={`bookkeeping-${part.key}`} />
      ))}
      <TorchTimerSetting session={session} />
      {variant && decl?.encumbrance ? (
        <Toggle label={decl.encumbrance.variantLabel ?? "Variant encumbrance"} hint="Encumbered and heavily encumbered at lower loads, with their speed and disadvantage." checked={now.variant} onChange={(on) => set({ variant: on })} setting="bookkeeping-variant" />
      ) : null}
    </SettingsSection>
  );
}
