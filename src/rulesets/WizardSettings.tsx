import type { Session } from "../session/useSession";
import { Checklist, SettingRow, SettingsSection, Toggle } from "../ui/SettingsParts";

// Settings rows a ruleset adds to the Settings window (its manifest's
// settings: { component }), each only in its own game.

// The D&D 3.5E character wizard's options, as the GM's FG extension has them
// (CW35M1-4, CW35RL, CW35LOW, CW35VOTK): for every player who makes a character.
const WIZARD35_METHODS: [number, string, string][] = [
  [1, "PHB default", "4d6 drop lowest, arrange"],
  [2, "Classic", "3d6 in order"],
  [3, "Standard array", "15, 14, 13, 12, 10, 8"],
  [4, "Manual entry", "Type the scores"],
];
export function Wizard35Setting({ session }: { session: Session }) {
  const options = session.options.wizard35 ?? { methods: [1, 2, 3, 4], rollLock: false, lowReroll: false, vault: false };
  const set = (patch: Partial<typeof options>) => session.setTableOptions({ wizard35: { ...options, ...patch } });
  return (
    <SettingsSection title="D&D 3.5E character wizard" setting="wizard35" note="For every player who makes a character.">
      <Checklist
        label="Ability methods players may use"
        items={WIZARD35_METHODS.map(([id, label, detail]) => ({
          key: id,
          label,
          detail,
          setting: `wizard35-method-${id}`,
          checked: options.methods.includes(id),
          onChange: (on: boolean) => set({ methods: on ? [...options.methods, id].sort() : options.methods.filter((item) => item !== id) }),
        }))}
      />
      <Toggle label="Lock ability scores" hint="After the first roll; no rolling again." setting="wizard35-roll-lock" checked={options.rollLock} onChange={(on) => set({ rollLock: on })} />
      <Toggle label="Reroll a low score" hint="House rule: a 4d6 score under 8 may be rerolled once with 3d6, and the new result stands." setting="wizard35-low-reroll" checked={options.lowReroll} onChange={(on) => set({ lowReroll: on })} />
      <Toggle label="Vault of the Kraken hand-me-downs" hint="Its poor or secondhand gear is free in the wizard's shop." setting="wizard35-vault" checked={options.vault} onChange={(on) => set({ vault: on })} />
    </SettingsSection>
  );
}

// The AD&D 2E character wizard's options, as the FG extension's (Options >
// Kraken Character Wizard): ability rolls once only, the PHB methods players
// may pick from, starting gold above 1st level.
const METHOD_NAMES: [string, string][] = [
  ["Method I", "3d6, in order"],
  ["Method II", "3d6 twice each, keep the higher"],
  ["Method III", "3d6 six times, arrange"],
  ["Method IV", "3d6 twelve times, keep the best 6"],
  ["Method V", "4d6, drop the lowest"],
  ["Method VI", "All 8s, then place 7d6"],
];
export function Wizard2eSetting({ session }: { session: Session }) {
  const options = session.options.wizard2e ?? { rollLock: false, methods: [1, 2, 3, 4, 5, 6], gold: "phb" as const };
  const set = (patch: Partial<typeof options>) => session.setTableOptions({ wizard2e: { ...options, ...patch } });
  return (
    <SettingsSection title="AD&D 2E character wizard" setting="wizard2e" note="For every player who makes a character.">
      <Checklist
        label="Ability methods players may use"
        hint="From the Player's Handbook."
        items={METHOD_NAMES.map(([label, detail], index) => ({
          key: label,
          label,
          detail,
          setting: `wizard2e-method${index + 1}`,
          checked: options.methods.includes(index + 1),
          onChange: (on: boolean) => set({ methods: on ? [...options.methods, index + 1].sort() : options.methods.filter((n) => n !== index + 1) }),
        }))}
      />
      <Toggle label="Lock ability rolls" hint="One roll only; no rolling again." setting="wizard2e-lock" checked={options.rollLock} onChange={(on) => set({ rollLock: on })} />
      <SettingRow label="Starting gold above 1st level" hint="For a character who starts at a higher level.">
        <select value={options.gold} aria-label="Starting gold above 1st level" data-setting="wizard2e-gold" onChange={(event) => set({ gold: event.target.value as typeof options.gold })}>
          <option value="phb">PHB (one roll)</option>
          <option value="perlevel">One roll per level</option>
          <option value="xlevel">Roll x level</option>
        </select>
      </SettingRow>
    </SettingsSection>
  );
}

// Castles & Crusades character creation wizard GM options: which ability score
// methods players are allowed to use, plus roll locking so players can build
// characters unsupervised at the table without rerolling.
const WIZARD_CC_METHODS: [string, string, string][] = [
  ["3d6order", "3d6 in order", "No swapping"],
  ["3d6", "3d6, allow swapping", "Player's Handbook default"],
  ["4d6order", "4d6 drop lowest, in order", "No swapping"],
  ["4d6", "4d6 drop lowest, allow swapping", "Arrange as you like"],
  ["array", "Standard array", "15, 14, 13, 12, 10, 8 — arrange"],
  ["pointbuy", "Point buy", "27 points, scores 8 to 15"],
];
export function WizardCcSetting({ session }: { session: Session }) {
  const all = WIZARD_CC_METHODS.map(([id]) => id);
  const options = session.options.wizardCc ?? { methods: all, rollLock: false, maxHpFirstLevel: false };
  const set = (patch: Partial<typeof options>) => session.setTableOptions({ wizardCc: { ...options, ...patch } });
  return (
    <SettingsSection title="Castles & Crusades character wizard" setting="wizardCc" note="Only checked methods appear in the Character Creation Wizard. Every roll is posted to chat.">
      <Checklist
        label="Ability methods players may use"
        hint="Check the dice roll, array, or point buy methods you allow at this table."
        items={WIZARD_CC_METHODS.map(([id, label, detail]) => ({
          key: id,
          label,
          detail,
          setting: `wizardCc-method-${id}`,
          checked: options.methods.includes(id),
          onChange: (on: boolean) => {
            const next = on ? all.filter((item) => item === id || options.methods.includes(item)) : options.methods.filter((item) => item !== id);
            if (next.length > 0) set({ methods: next });
          },
        }))}
      />
      <Toggle label="Lock ability rolls" hint="One roll only: after rolling ability scores, players cannot roll again or switch to another rolled method." setting="wizardCc-roll-lock" checked={options.rollLock} onChange={(on) => set({ rollLock: on })} />
      <Toggle label="Full hit dice for new characters" hint="Automatically fill the maximum hit die at 1st level (e.g. 8 on 1d8) plus Constitution bonus instead of rolling." setting="wizardCc-max-hp" checked={Boolean(options.maxHpFirstLevel)} onChange={(on) => set({ maxHpFirstLevel: on })} />
    </SettingsSection>
  );
}

// D&D 5E character creation wizard GM options.
const WIZARD_5E_METHODS: [string, string, string][] = [
  ["Standard Array", "Standard array", "15, 14, 13, 12, 10, 8 — arrange"],
  ["Point Buy", "Point buy", "27 points, scores 8 to 15"],
  ["Dice Roll", "4d6 drop lowest, allow swapping", "Rolled on host and posted to chat"],
  ["Manual", "Manual entry", "Type scores directly (e.g. rolled at the table)"],
];
export function Wizard5eSetting({ session }: { session: Session }) {
  const all = WIZARD_5E_METHODS.map(([id]) => id);
  const options = session.options.wizard5e ?? { methods: all, rollLock: false };
  const set = (patch: Partial<typeof options>) => session.setTableOptions({ wizard5e: { ...options, ...patch } });
  return (
    <SettingsSection title="D&D 5E character wizard" setting="wizard5e" note="Only checked methods appear in the Character Creation Wizard. Every roll is posted to chat.">
      <Checklist
        label="Ability methods players may use"
        items={WIZARD_5E_METHODS.map(([id, label, detail]) => ({
          key: id,
          label,
          detail,
          setting: `wizard5e-method-${id.toLowerCase().replace(/\s+/g, "-")}`,
          checked: options.methods.includes(id),
          onChange: (on: boolean) => {
            const next = on ? all.filter((item) => item === id || options.methods.includes(item)) : options.methods.filter((item) => item !== id);
            if (next.length > 0) set({ methods: next });
          },
        }))}
      />
      <Toggle label="Lock ability rolls" hint="One roll only: after rolling 4d6 drop lowest, players cannot roll again." setting="wizard5e-roll-lock" checked={options.rollLock} onChange={(on) => set({ rollLock: on })} />
    </SettingsSection>
  );
}

// Basic Fantasy RPG character creation wizard GM options.
const WIZARD_BF_METHODS: [string, string, string][] = [
  ["3d6order", "3d6 in order", "Basic Fantasy default, no swapping"],
  ["3d6", "3d6, allow swapping", "Arrange as you like"],
  ["4d6order", "4d6 drop lowest, in order", "No swapping"],
  ["4d6", "4d6 drop lowest, allow swapping", "Arrange as you like"],
  ["manual", "Manual entry", "Type scores directly"],
];
export function WizardBfSetting({ session }: { session: Session }) {
  const all = WIZARD_BF_METHODS.map(([id]) => id);
  const options = session.options.wizardBf ?? { methods: all, rollLock: false, maxHpFirstLevel: false };
  const set = (patch: Partial<typeof options>) => session.setTableOptions({ wizardBf: { ...options, ...patch } });
  return (
    <SettingsSection title="Basic Fantasy character wizard" setting="wizardBf" note="Only checked methods appear in the Character Creation Wizard. Every roll is posted to chat.">
      <Checklist
        label="Ability methods players may use"
        items={WIZARD_BF_METHODS.map(([id, label, detail]) => ({
          key: id,
          label,
          detail,
          setting: `wizardBf-method-${id}`,
          checked: options.methods.includes(id),
          onChange: (on: boolean) => {
            const next = on ? all.filter((item) => item === id || options.methods.includes(item)) : options.methods.filter((item) => item !== id);
            if (next.length > 0) set({ methods: next });
          },
        }))}
      />
      <Toggle label="Lock ability rolls" hint="One roll only: after rolling ability scores, players cannot roll again or overwrite scores." setting="wizardBf-roll-lock" checked={options.rollLock} onChange={(on) => set({ rollLock: on })} />
      <Toggle label="Full hit dice for new characters" hint="Automatically fill the maximum hit die at 1st level (e.g. 8 on 1d8) plus Constitution bonus instead of rolling." setting="wizardBf-max-hp" checked={Boolean(options.maxHpFirstLevel)} onChange={(on) => set({ maxHpFirstLevel: on })} />
    </SettingsSection>
  );
}
