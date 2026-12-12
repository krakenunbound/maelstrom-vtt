import { useState } from "react";
import type { TableRecord } from "../../session/useSession";
import { STATS } from "../../../shared/dnd5e/rules.mjs";
import { plain, TABS } from "../../../shared/dnd5e/wizard.mjs";
import { entryText } from "../../../shared/dnd5e/kits2014.mjs";

// The D&D 5E character wizard, after Fantasy Grounds' 5E wizard (and the same
// for Descending Darkness, which FG plays through the 5E ruleset): six tabs,
// Species, Class, Abilities, Background, Equipment and Commit, each with its
// alert badge until its choices are made. A choice is made by the + beside a
// species, class or background; what it gives is listed under it as FG lists
// features, each open choice a drop-down (skills, languages, tools, ability
// increases, feats, a subclass, an Ability Score Improvement's +2 or two +1s
// or a feat). Abilities: the standard array (swapped with the arrows), point
// buy (27 points, 8 to 15), or 4d6 drop the lowest, rolled by the host for
// the table to see. Equipment: the class's and the background's starting kit
// (A, B or C: items and/or coin), a Legacy class's starting wealth rolled
// instead, items added free, the coins. Commit lists what is left undone (it
// goes in the sheet's notes), the name and a summary; Save has the host build
// the character from the spec (shared/dnd5e/rules.mjs buildFromSpec), as an
// agent's kraken_build_character does.
export type Row = Record<string, unknown>;
export type Stat = (typeof STATS)[number];
export type Tab = (typeof TABS)[number];
export type Decision = { id: string; type: string; label: string; options: string[]; adj?: number; category?: string; feature?: string; list?: string };
export type Kit = { letter: string; items: { name: string; count: number; data: Row }[]; wealth: number };

// A Legacy (2014) kit (shared/dnd5e/kits2014.mjs): items given, and choices of options; a kind's item the player picks.
export type KitEntry = { name?: string; count: number; data?: Row; kind?: string; label?: string; options?: string[] };
export type LegacyKit = { included: KitEntry[]; choices: KitEntry[][][] };
export type KitPicks = Record<string, string>;

// A Legacy kit on the Equipment page: what it gives, each choice's options, and a select for a kind ("any simple weapon").
export function LegacyKitView({ kit, picks, onPicks, what }: { kit: LegacyKit; picks: KitPicks; onPicks: (next: KitPicks) => void; what: string }) {
  const pick = (entry: KitEntry, key: string) => (
    <select value={picks[key] ?? ""} data-kit-pick={`${what}:${key}`} aria-label={`Choose ${entry.label}`} onChange={(event) => onPicks({ ...picks, [key]: event.target.value })}>
      <option value="">{`Choose ${entry.label}`}</option>
      {(entry.options ?? []).map((option) => (
        <option key={option}>{option}</option>
      ))}
    </select>
  );
  return (
    <div className="w5-legacy-kit" data-legacy-kit={what}>
      {kit.included.length ? (
        <div className="w5-kit-included">
          {kit.included.map((entry, index) => (
            <span key={index}>{entry.kind ? pick(entry, `i${index}`) : entryText(entry)}</span>
          ))}
        </div>
      ) : null}
      {kit.choices.map((choice, index) => {
        const picked = picks[`c${index}`];
        const option = picked !== undefined ? choice[Number(picked)] : undefined;
        return (
          <div key={index} className="w5-kit-choice" data-kit-choice={`${what}:${index}`}>
            <b>Choice #{index + 1}</b>
            <span className="w5-kit-options">
              {choice.map((entries, at) => (
                <button
                  key={at}
                  type="button"
                  className={String(at) === picked ? "ccw-button on" : "ccw-button"}
                  aria-pressed={String(at) === picked}
                  data-kit-option={`${what}:${index}:${at}`}
                  onClick={() => onPicks({ ...Object.fromEntries(Object.entries(picks).filter(([key]) => !key.startsWith(`c${index}:`))), [`c${index}`]: String(at) })}
                >
                  {entries.map(entryText).join(" + ")}
                </button>
              ))}
            </span>
            {option?.some((entry) => entry.kind) ? <span className="w5-kit-picks">{option.map((entry, at) => (entry.kind ? <span key={at}>{pick(entry, `c${index}:${at}`)}</span> : null))}</span> : null}
          </div>
        );
      })}
    </div>
  );
}

export type Species = { name: string; is2024: boolean; size: string; speed: number; darkvision: number; languages: { base: string[]; picks?: number }; skills: { base: string[] }; spells?: string[]; traits: Row[]; decisions: Decision[]; increases: Record<string, number> };
export type Background = { name: string; is2024: boolean; abilities: string[]; decisions: Decision[]; skills: { base: string[] }; tools: { base: string[] }; languages: { base: string[] }; feat: string; kits: Kit[]; gold: number; features: string[] };
export type ClassInfo = { name: string; is2024: boolean; saves: string[]; armor: string; weapons: string; tools: string; toolsList?: { base: string[]; picks: number; options: string[] }; skills: { base: string[] }; features: { id: string; name: string; level: number; text: string; subclass: string }[]; decisions: Decision[]; kits: Kit[]; wealthRoll: string };

export const SHORT: Record<string, string> = { strength: "STR", dexterity: "DEX", constitution: "CON", intelligence: "INT", wisdom: "WIS", charisma: "CHA" };
export const ART_BASE = "rulesets/dnd35/wizard";
export const TAB_ART: Record<Tab, string> = { species: "race", class: "class", abilities: "abilities", background: "skills", equipment: "equipment", commit: "commit" };
export const titled = (word: string) => word.replace(/\b\w/g, (letter) => letter.toUpperCase());
export const num = (value: unknown) => (Number.isFinite(Number(value)) ? Number(value) : 0);
export const zero = () => Object.fromEntries(STATS.map((stat) => [stat, 0])) as Record<Stat, number>;
const sourceOf = (record: TableRecord) => /@(.+)$/.exec(String(record.data.fgPath ?? ""))?.[1] ?? String(record.data.fgCategory ?? "Campaign");

// FG's instructions, a page at a time.
export const STEPS: Record<Tab, string[]> = {
  species: ["Review the available Race and Ancestry options by clicking on their names.", "Click the Add button next to the Race option you want.", "If the Race has Ancestry options, then click the Add button next to the Ancestry option you want.", "Review available Race Proficiencies and Traits; and resolve any outstanding choices using drop-down selection boxes."],
  class: ["Review the available Class options by clicking on their names.", "Click the Add button next to the Class option you want.", "Review available Class Proficiencies and Features; and resolve any outstanding choices using drop-down selection boxes.", "If you want to make a character higher than level 1, use the arrows next to the Class level."],
  abilities: ["Choose an Ability Score generation method from the Method drop-down.", "For Dice Roll, click the Roll button: the host rolls 4d6, dropping the lowest, for each ability. Drag a Base score onto another (or click two scores) to swap them.", "For Point Buy, use the − / + buttons in the Base row to spend up to 27 points (scores 8–15).", "For Standard Array, drag a Base score onto another (or click two scores) to swap them. For Manual, type your scores directly."],
  background: ["Review the available Background options by clicking on their names.", "Click the Add button next to the Background option you want.", "Review available Background Proficiencies and Features; and resolve any outstanding choices using drop-down selection boxes."],
  equipment: ["Once your Class and Background are selected, choose from the available Starting Kit options for both to set your Starting Equipment and Currency.", "If you are making a D&D (Legacy) character, you can make a Starting Wealth roll instead of selecting Starting Kits.", "Add any other items you need: each is paid from your starting coin at its price, and taking one back refunds it."],
  commit: ["Review warnings (if any) and return to previous sections to resolve.", "Enter your character name.", "Review character to make sure everything looks right.", "Click the Save button to finalize and create the Character record."],
};

// A list of records to choose from: Source and Name filters, + to choose, the name to read it.
export function Choose({ records, kind, onPick, blocked }: { records: TableRecord[]; kind: string; onPick: (record: TableRecord) => void; blocked?: (record: TableRecord) => string | null }) {
  const [source, setSource] = useState("");
  const [name, setName] = useState("");
  const [reading, setReading] = useState("");
  const sources = [...new Set(records.map(sourceOf))].sort();
  const shown = records.filter((record) => (!source || sourceOf(record) === source) && record.name.toLowerCase().includes(name.toLowerCase()));
  return (
    <div className="ccw-picklist">
      <div className="ccw-filter">
        <label>
          Source
          <select value={source} onChange={(event) => setSource(event.target.value)} aria-label={`${kind} source`}>
            <option value="" />
            {sources.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label>
          Name
          <input value={name} onChange={(event) => setName(event.target.value)} aria-label={`${kind} name filter`} />
        </label>
      </div>
      {shown.map((record) => {
        const why = blocked?.(record) ?? null;
        return (
          <div key={record.id} className={why ? "ccw-pick blocked" : "ccw-pick"}>
            <button type="button" className="ccw-add" disabled={Boolean(why)} title={why ?? "Add"} aria-label={`Add ${record.name}`} onClick={() => onPick(record)} {...{ [`data-${kind}`]: record.name }}>
              +
            </button>
            <button type="button" className="ccw-pick-name" onClick={() => setReading(reading === record.id ? "" : record.id)}>
              {record.name}
              {why ? <small> - {why}</small> : null}
            </button>
            <span className="ccw-pick-source">{sourceOf(record)}</span>
            {reading === record.id ? <p className="ccw-reading">{plain(record.data.text) || "No text."}</p> : null}
          </div>
        );
      })}
      {shown.length === 0 ? <p className="hint">Nothing to choose.</p> : null}
    </div>
  );
}

// A feature (a trait, a class feature, the proficiencies) with its text and its open choices.
export function Feature({ title, text, level, children, alert }: { title: string; text?: string; level?: number; children?: React.ReactNode; alert?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={open ? "ccw-card open w5-feature" : "ccw-card w5-feature"} data-feature={title}>
      <button type="button" className="ccw-card-title" onClick={() => setOpen(!open)} aria-expanded={open} disabled={!text}>
        {alert ? <span className="w5-alert" title="A choice to make">!</span> : null}
        <b>{title}</b> {level ? <small className="hint">level {level}</small> : null} {text ? <span aria-hidden>{open ? "−" : "+"}</span> : null}
      </button>
      {open && text ? <p className="ccw-card-text">{text}</p> : null}
      {children}
    </div>
  );
}
