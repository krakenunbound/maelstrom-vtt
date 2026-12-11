import { useEffect, useMemo, useState } from "react";
import type { Session, TableRecord } from "../session/useSession";
import { ArtChoice } from "./ArtPicker";
import { BINARY_GENDERS, randomGender, randomizeBio } from "./bioRandom";
import { RailFrame, WizardPlate as Plate } from "../core/wizard/RailFrame";
import { useHostRolls } from "./Wizard";
import { abilityAdjustments, CASTERS, mod, profileFor, signed, SKILLS, skillKey, slotsFor, STATS } from "../../shared/dnd5e/rules.mjs";
import {
  addableItem,
  ancestriesOf,
  subclassesOf,
  decisionOptions,
  expandDecisions,
  backgroundFixedIncreases,
  backgroundInfo,
  classInfo,
  classSpells,
  currenciesOf,
  gearCost,
  GEN_ROLL,
  itemKind,
  kitText,
  mainCurrency,
  METHODS,
  payFrom,
  plain,
  POINT_BUY_MAX,
  pointCost,
  pointsSpent,
  speciesInfo,
  spellCounts,
  swapScores,
  TAB_LABEL,
  TABS,
  totalWealth,
  wealthRoll,
} from "../../shared/dnd5e/wizard.mjs";
import { GM } from "../ui/gmTitle";
import { backgroundKit2014, entryText, legacyKit, legacyKitItems } from "../../shared/dnd5e/kits2014.mjs";
import { Icon } from "../ui/icons";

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

type Row = Record<string, unknown>;
type Stat = (typeof STATS)[number];
type Tab = (typeof TABS)[number];
type Decision = { id: string; type: string; label: string; options: string[]; adj?: number; category?: string; feature?: string; list?: string };
type Kit = { letter: string; items: { name: string; count: number; data: Row }[]; wealth: number };
// A Legacy (2014) kit (shared/dnd5e/kits2014.mjs): items given, and choices of options; a kind's item the player picks.
type KitEntry = { name?: string; count: number; data?: Row; kind?: string; label?: string; options?: string[] };
type LegacyKit = { included: KitEntry[]; choices: KitEntry[][][] };
type KitPicks = Record<string, string>;

// A Legacy kit on the Equipment page: what it gives, each choice's options, and a select for a kind ("any simple weapon").
function LegacyKitView({ kit, picks, onPicks, what }: { kit: LegacyKit; picks: KitPicks; onPicks: (next: KitPicks) => void; what: string }) {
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

type Species = { name: string; is2024: boolean; size: string; speed: number; darkvision: number; languages: { base: string[]; picks?: number }; skills: { base: string[] }; spells?: string[]; traits: Row[]; decisions: Decision[]; increases: Record<string, number> };
type Background = { name: string; is2024: boolean; abilities: string[]; decisions: Decision[]; skills: { base: string[] }; tools: { base: string[] }; languages: { base: string[] }; feat: string; kits: Kit[]; gold: number; features: string[] };
type ClassInfo = { name: string; is2024: boolean; saves: string[]; armor: string; weapons: string; tools: string; toolsList?: { base: string[]; picks: number; options: string[] }; skills: { base: string[] }; features: { id: string; name: string; level: number; text: string; subclass: string }[]; decisions: Decision[]; kits: Kit[]; wealthRoll: string };

const SHORT: Record<string, string> = { strength: "STR", dexterity: "DEX", constitution: "CON", intelligence: "INT", wisdom: "WIS", charisma: "CHA" };
const ART_BASE = "rulesets/dnd35/wizard";
const TAB_ART: Record<Tab, string> = { species: "race", class: "class", abilities: "abilities", background: "skills", equipment: "equipment", commit: "commit" };
const titled = (word: string) => word.replace(/\b\w/g, (letter) => letter.toUpperCase());
const num = (value: unknown) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const zero = () => Object.fromEntries(STATS.map((stat) => [stat, 0])) as Record<Stat, number>;
const sourceOf = (record: TableRecord) => /@(.+)$/.exec(String(record.data.fgPath ?? ""))?.[1] ?? String(record.data.fgCategory ?? "Campaign");

// FG's instructions, a page at a time.
const STEPS: Record<Tab, string[]> = {
  species: ["Review the available Race and Ancestry options by clicking on their names.", "Click the Add button next to the Race option you want.", "If the Race has Ancestry options, then click the Add button next to the Ancestry option you want.", "Review available Race Proficiencies and Traits; and resolve any outstanding choices using drop-down selection boxes."],
  class: ["Review the available Class options by clicking on their names.", "Click the Add button next to the Class option you want.", "Review available Class Proficiencies and Features; and resolve any outstanding choices using drop-down selection boxes.", "If you want to make a character higher than level 1, use the arrows next to the Class level."],
  abilities: ["Choose an Ability Score generation method from the Method drop-down.", "For Dice Roll, click the Roll button: the host rolls 4d6, dropping the lowest, for each ability. Drag a Base score onto another (or click two scores) to swap them.", "For Point Buy, use the − / + buttons in the Base row to spend up to 27 points (scores 8–15).", "For Standard Array, drag a Base score onto another (or click two scores) to swap them. For Manual, type your scores directly."],
  background: ["Review the available Background options by clicking on their names.", "Click the Add button next to the Background option you want.", "Review available Background Proficiencies and Features; and resolve any outstanding choices using drop-down selection boxes."],
  equipment: ["Once your Class and Background are selected, choose from the available Starting Kit options for both to set your Starting Equipment and Currency.", "If you are making a D&D (Legacy) character, you can make a Starting Wealth roll instead of selecting Starting Kits.", "Add any other items you need: each is paid from your starting coin at its price, and taking one back refunds it."],
  commit: ["Review warnings (if any) and return to previous sections to resolve.", "Enter your character name.", "Review character to make sure everything looks right.", "Click the Save button to finalize and create the Character record."],
};


// A list of records to choose from: Source and Name filters, + to choose, the name to read it.
function Choose({ records, kind, onPick, blocked }: { records: TableRecord[]; kind: string; onPick: (record: TableRecord) => void; blocked?: (record: TableRecord) => string | null }) {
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
function Feature({ title, text, level, children, alert }: { title: string; text?: string; level?: number; children?: React.ReactNode; alert?: boolean }) {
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

export function Wizard5e({ session, onDone }: { session: Session; onDone: (id: string | null) => void }) {
  const rollOnHost = useHostRolls(session);
  const profile = profileFor(session.ruleset);
  const words = profile.labels;
  const records = useMemo(() => Object.values(session.records), [session.records]);
  const of = (type: string) => records.filter((item) => item.type === type).sort((a, b) => a.name.localeCompare(b.name));
  const classes = of("class");
  const speciesList = of("race");
  const ancestryList = of("race_subrace");
  const backgrounds = of("background");
  const subclasses = of("class_specialization");
  const feats = of("feat");
  const items = of("item");
  const spellsAll = of("spell");
  const coins = currenciesOf(profile.id) as string[];
  const main = mainCurrency(profile.id) as string;

  // Open on the first tab (Race / Species) so the wizard flows left-to-right.
  const [tab, setTab] = useState<Tab>("species");
  const [skillConflict, setSkillConflict] = useState<{ source: string; skills: string[]; targetTab: Tab } | null>(null);
  const [speciesName, setSpeciesName] = useState("");
  const [ancestryName, setAncestryName] = useState("");
  const [className, setClassName] = useState("");
  const [level, setLevel] = useState(1);
  const [backgroundName, setBackgroundName] = useState("");
  const [method, setMethod] = useState("");
  const [base, setBase] = useState<Record<Stat, number>>(() => Object.fromEntries(STATS.map((stat) => [stat, 10])) as Record<Stat, number>);
  const [dragging, setDragging] = useState<Stat | null>(null);
  const [picked, setPicked] = useState<Stat | null>(null);
  const [misc, setMisc] = useState<Record<Stat, number>>(zero);
  const [rolling, setRolling] = useState(false);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [spells, setSpells] = useState<string[]>([]);
  const [spellFilter, setSpellFilter] = useState({ name: "", level: "" });
  const [kits, setKits] = useState<{ class?: string; background?: string }>({});
  const [kitPicks, setKitPicks] = useState<{ class: KitPicks; background: KitPicks }>({ class: {}, background: {} });
  const [rolled, setRolled] = useState(0);
  const [custom, setCustom] = useState<Record<string, number>>({});
  const [extra, setExtra] = useState<[string, number][]>([]);
  const [itemFilter, setItemFilter] = useState({ kind: "", name: "" });
  const [name, setName] = useState("");
  const [art, setArt] = useState<{ portrait?: string; token?: string }>({});
  // A book's pregenerated characters (FG 5E character sheets, type pregencharsheet): one taken whole, no steps.
  const pregens = useMemo(() => records.filter((record) => record.type === "pregencharsheet" && (record.data as { abilities?: unknown })?.abilities && !/:$/.test(record.name)).sort((a, b) => a.name.localeCompare(b.name)), [records]);
  const [pregen, setPregen] = useState("");
  const chosenPregen = pregens.find((record) => record.id === pregen);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [instructions, setInstructions] = useState(true);
  // The character's details, and the background's tables (a 2014 book's "Acolyte Personality Trait" and the rest) to roll them on.
  const [details, setDetails] = useState<Record<string, string>>({});
  const [rollingDetail, setRollingDetail] = useState("");

  const speciesRecord = speciesList.find((item) => item.name === speciesName) ?? null;
  const ancestries = ancestriesOf(speciesRecord, ancestryList) as TableRecord[];
  const ancestryRecord = ancestries.find((item) => item.name === ancestryName) ?? null;
  const classRecord = classes.find((item) => item.name === className) ?? null;
  const backgroundRecord = backgrounds.find((item) => item.name === backgroundName) ?? null;
  const kin = speciesInfo(speciesRecord, ancestryRecord) as Species | null;
  const bg = backgroundInfo(backgroundRecord, items) as Background | null;
  const subclassName = Object.entries(choices).find(([id]) => id.endsWith(":subclass") && id.startsWith("class:"))?.[1] ?? "";
  const subclassRecord = (subclassesOf(classRecord, subclasses) as TableRecord[]).find((item) => item.name === subclassName) ?? null;
  const klass = classInfo(classRecord, level, subclassRecord) as ClassInfo | null;
  const kinAdjust = abilityAdjustments(speciesRecord) as Record<string, number>;
  // A kin may limit the classes (Descending Darkness: a dwarf is a fighter, cleric or thief).
  const allowedClasses = speciesRecord?.data.classes ? String(speciesRecord.data.classes).split(/,\s*/).map((item) => item.trim().toLowerCase()) : null;

  // Every decision now open, the follow-on ones (an option's +2 and +1, an Ability Score Improvement's choice) after their parent.
  const expand = (list: Decision[], page: Tab): Decision[] => expandDecisions(list, choices, { page, backgroundAbilities: bg?.abilities ?? [] }) as Decision[];
  const decisions: Record<"species" | "class" | "background", Decision[]> = {
    species: kin ? expand(kin.decisions, "species") : [],
    class: klass ? expand(klass.decisions, "class") : [],
    background: bg ? expand(bg.decisions, "background") : [],
  };
  const allDecisions = [...decisions.species, ...decisions.class, ...decisions.background];
  const chosen = (type: string, page?: string) => allDecisions.filter((item) => item.type === type && (!page || item.id.startsWith(`${page}:`))).map((item) => choices[item.id]).filter(Boolean);

  // Ability scores (updateAbilities): base, background (2024), species (Legacy), ASI, misc.
  const increasesFrom = (prefix: string) => {
    const out: Record<string, number> = {};
    for (const item of allDecisions) if (item.type === "asi" && item.id.startsWith(prefix) && choices[item.id]) out[choices[item.id].toLowerCase()] = (out[choices[item.id].toLowerCase()] ?? 0) + (item.adj ?? 1);
    return out;
  };
  const backgroundAsi = bg?.is2024 ? { ...increasesFrom("background:"), ...backgroundFixedIncreases(choices["background:asioption"] ?? "", bg.abilities) } : {};
  const speciesDecisionAsi = !bg?.is2024 ? increasesFrom("species:") : {};
  const speciesAsi: Record<string, number> = Object.fromEntries(STATS.map((stat) => [stat, (kinAdjust[stat] ?? 0) + (!bg?.is2024 ? kin?.increases[stat] ?? 0 : 0) + (speciesDecisionAsi[stat] ?? 0)]));
  const classAsi = increasesFrom("class:");
  const total = (stat: Stat) => base[stat] + (backgroundAsi[stat] ?? 0) + (speciesAsi[stat] ?? 0) + (classAsi[stat] ?? 0) + misc[stat];
  const spent = pointsSpent(base);

  // A class skill the background or race now gives anyway (Insight chosen, then the Acolyte): the choice opens again.
  const fixedSkills = [...(bg?.skills.base ?? []), ...(kin?.skills.base ?? [])].join(",");
  useEffect(() => {
    const fixed = fixedSkills.split(",").filter(Boolean);
    const clash = Object.entries(choices).filter(([id, value]) => id.startsWith("class:") && /:skill:\d+$/.test(id) && fixed.includes(skillKey(value)));
    if (clash.length) setChoices((now) => Object.fromEntries(Object.entries(now).filter(([id]) => !clash.some(([taken]) => taken === id))));
  }, [fixedSkills]); // eslint-disable-line react-hooks/exhaustive-deps

  // The background's tables of traits, ideals, bonds and flaws (its supporting tables, named in the book).
  const detailTables = useMemo(() => {
    // Rolled by name on the host: a campaign table, or the book's own (a handbook shared with the players).
    const names = String(backgroundRecord?.data.supportingtables ?? "").split(",").map((item) => item.trim()).filter(Boolean);
    const find = (word: RegExp) => names.find((item) => word.test(item)) ?? null;
    return { personalitytraits: find(/personality/i), ideals: find(/ideal/i), bonds: find(/bond/i), flaws: find(/flaw/i) };
  }, [backgroundRecord]);
  const rollDetail = (key: keyof typeof detailTables) => {
    const tableRecord = detailTables[key];
    if (!tableRecord) return;
    setRollingDetail(key);
    session
      .content<{ result: string }>("table-roll", { action: "roll", name: tableRecord })
      .then((result) => setDetails((now) => ({ ...now, [key]: now[key] && key === "personalitytraits" ? `${now[key]}\n${result.result}` : result.result })))
      .catch((error) => setProblem(error instanceof Error ? error.message : "Could not roll that."))
      .finally(() => setRollingDetail(""));
  };

  // Skills, for the expertise choices and the summary: every proficiency the character will have.
  const skillsHave = [...new Set([...(bg?.skills.base ?? []), ...(kin?.skills.base ?? []), ...chosen("skill").map(skillKey)])];
  // A choice's options: what another choice of its kind took is gone (refreshOverallDecision); a feat by category.
  // (shared/dnd5e/wizard.mjs decisionOptions: a race's cantrip from a class's list, a language the race or background
  // already gives not offered again.)
  const optionsFor = (item: Decision): string[] =>
    decisionOptions(item, {
      decisions: allDecisions,
      choices,
      feats,
      subclasses,
      classRecord,
      spells: spellsAll,
      knownSpells: spells,
      fixedSkills: [...(bg?.skills.base ?? []), ...(kin?.skills.base ?? [])],
      haveSkills: skillsHave,
      knownLanguages: [...(kin?.languages.base ?? []), ...(bg?.languages.base ?? [])],
      takenFeats: bg?.feat ? [bg.feat] : [],
    }) as string[];
  const choose = (item: Decision, value: string) => {
    const next = { ...choices, [item.id]: value };
    // A parent's change closes its follow-on choices (handleASIOrFeatDecision, the ASI options).
    const parent = item.id.replace(/:asioption$/, "");
    for (const key of Object.keys(next)) {
      if (item.type === "asiorfeat" && key.startsWith(`${item.id}:`)) delete next[key];
      if (item.type === "asioption" && new RegExp(`^${parent.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:asi:\\d+$`).test(key)) delete next[key];
    }
    setChoices(next);
  };
  const clearChoices = (prefix: string) => setChoices(Object.fromEntries(Object.entries(choices).filter(([key]) => !key.startsWith(prefix))));
  const decisionRow = (item: Decision) => {
    const options = optionsFor(item);
    const value = choices[item.id] ?? "";
    return (
      <label key={item.id} className={value ? "w5-decision" : "w5-decision open"}>
        {!value ? <span className="w5-alert">!</span> : null}
        <span>{item.label}</span>
        <select value={value} data-decision={item.id} aria-label={`${item.feature ?? ""} ${item.label}`.trim()} onChange={(event) => choose(item, event.target.value)}>
          <option value="" />
          {(value && !options.includes(value) ? [value, ...options] : options).map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
      </label>
    );
  };
  const decisionsUnder = (page: "species" | "class" | "background", prefix: string) => decisions[page].filter((item) => item.id.startsWith(prefix)).map(decisionRow);
  const open = (page: "species" | "class" | "background", prefix: string) => decisions[page].some((item) => item.id.startsWith(prefix) && !choices[item.id]);

  // Spells (classspells_sub_spells.lua): the class's list up to its highest slot, learned and unlearned.
  const caster = CASTERS[skillKey(className) as keyof typeof CASTERS];
  const legacyClass = Boolean(klass && !klass.is2024);
  const casterMod = caster ? mod(total(caster.stat as Stat)) : null;
  const slots = caster ? (slotsFor(className, level, { legacy: legacyClass }) as Record<string, { max: number }>) : {};
  const maxSpellLevel = Math.max(0, ...Object.keys(slots).map((key) => Number(key.slice(1))));
  const counts = spellCounts(className, level, { legacy: legacyClass, abilityMod: casterMod }) as { cantrips: number; prepared: number; dailyPrepared?: number | null; kind?: string };
  const hasSpellcasting = Boolean(caster && (maxSpellLevel > 0 || counts.cantrips > 0));
  const available = hasSpellcasting ? (classSpells(spellsAll, className, maxSpellLevel, subclassName) as TableRecord[]) : [];

  // Equipment (manager_charwizard_equipment.lua): kits, or a Legacy class's rolled wealth.
  const classKits = klass?.kits ?? [];
  const backgroundKits = bg?.kits ?? [];
  const kitClass = classKits.find((kit) => kit.letter === kits.class) ?? null;
  const kitBackground = backgroundKits.find((kit) => kit.letter === kits.background) ?? null;
  const showRolled = Boolean(klass) && classKits.length === 0;
  // A Legacy class's kit (the ruleset's table) and a Legacy background's (read from its equipment sentence).
  const legacyClassKit = klass && classKits.length === 0 ? (legacyKit(classRecord, items) as LegacyKit | null) : null;
  const legacyBackgroundKit = bg && !bg.is2024 && backgroundKits.length === 0 ? (backgroundKit2014(backgroundRecord?.data.equipment, items) as LegacyKit | null) : null;
  const legacyClassItems = legacyClassKit ? (legacyKitItems(legacyClassKit, kitPicks.class, items) as { items: KitEntry[]; open: string[] }) : null;
  const legacyBackgroundItems = legacyBackgroundKit ? (legacyKitItems(legacyBackgroundKit, kitPicks.background, items) as { items: KitEntry[]; open: string[] }) : null;
  const processKits = classKits.length > 0 || rolled === 0;
  const wealthDice = wealthRoll(klass?.wealthRoll) as { dice: string; times: number } | null;
  const classGold = processKits ? kitClass?.wealth ?? 0 : 0;
  const backgroundGold = processKits ? (kitBackground?.wealth ?? 0) + (bg && !bg.kits.length ? bg.gold : 0) : 0;
  const totals = totalWealth({ custom, rolled: showRolled ? rolled : 0, classGold, backgroundGold, profileId: profile.id }) as Record<string, number>;
  const inventory: [string, number][] = [];
  const addTo = (itemName: string, count: number) => {
    const found = inventory.find(([existing]) => existing.toLowerCase() === itemName.toLowerCase());
    if (found) found[1] += count;
    else inventory.push([itemName, count]);
  };
  if (processKits) for (const item of [...(kitClass?.items ?? []), ...(kitBackground?.items ?? []), ...(legacyClassItems?.items ?? []), ...(legacyBackgroundItems?.items ?? [])]) addTo(String(item.name), item.count);
  for (const [itemName, count] of extra) addTo(itemName, count);
  // The items bought are paid for (FG gives them free): spent, what is left, and whether one more fits the purse.
  const gearSpent = gearCost(extra, items) as number;
  const left = (payFrom(totals, gearSpent, profile.id) as Record<string, number> | null) ?? totals;
  const affords = (item: TableRecord) => payFrom(totals, gearSpent + (gearCost([[item.name, 1]], [item]) as number), profile.id) !== null;
  const addable = useMemo(() => {
    const seen = new Map<string, TableRecord>();
    for (const item of items) {
      if (!addableItem(item)) continue;
      if (itemFilter.kind && itemKind(item) !== itemFilter.kind) continue;
      if (itemFilter.name && !item.name.toLowerCase().includes(itemFilter.name.toLowerCase())) continue;
      const key = item.name.trim().toLowerCase();
      const prev = seen.get(key);
      if (!prev || (!String(prev.data.cost ?? "").trim() && String(item.data.cost ?? "").trim())) seen.set(key, item);
    }
    return [...seen.values()];
  }, [items, itemFilter]);

  // The badges (updateAlerts) and the warnings Commit lists (and the sheet's notes keep).
  const alerts: Record<Tab, string[]> = {
    species: !kin ? ["Select Race"] : [...(ancestries.length && !ancestryRecord ? ["Select Ancestry"] : []), ...decisions.species.filter((item) => !choices[item.id]).map((item) => item.label)],
    class: !klass ? ["Select Class"] : decisions.class.filter((item) => !choices[item.id]).map((item) => `Select ${item.feature ?? "Proficiencies"} Choice`),
    abilities: !method ? ["Select Ability Scores"] : method === "Point Buy" && spent !== POINT_BUY_MAX ? ["Select Ability Scores - Not all points used"] : method === "Dice Roll" && STATS.every((stat) => !base[stat]) ? ["Select Ability Scores"] : [],
    background: !bg
      ? ["Select Background"]
      : [
          ...decisions.background.filter((item) => !choices[item.id]).map((item) => item.label),
          ...(kin && kin.is2024 && !bg.is2024 ? ["You chose a 2024 Race and a Legacy Background: adjust the MISC ability scores by increasing one score by 2 and a different one by 1, or three scores by 1; and if the background doesn't include a feat, choose an Origin feat."] : []),
          ...(kin && !kin.is2024 && bg.is2024 && !speciesRecord?.data.classes ? ["You chose a Legacy Race and a 2024 Background: the ASI for the Race will be ignored."] : []),
        ],
    // FG's equipment badge shows without a warning line.
    equipment: [],
    commit: [],
  };
  const equipmentAlert = processKits && ((classKits.length > 0 && !kitClass) || (backgroundKits.length > 0 && !kitBackground) || Boolean(legacyClassItems?.open.length) || Boolean(legacyBackgroundItems?.open.length));
  const warnings = [...alerts.species, ...alerts.class, ...alerts.abilities, ...alerts.background];
  const badge = (page: Tab) => (page === "commit" ? false : page === "equipment" ? equipmentAlert : alerts[page].length > 0);

  const pickSpecies = (record: TableRecord | null) => {
    setSpeciesName(record?.name ?? "");
    setAncestryName("");
    const nextKin = speciesInfo(record, null) as Species | null;
    const granted = new Set((nextKin?.skills.base ?? []).map(skillKey));
    const cleared: string[] = [];
    let targetTab: Tab = "class";
    const nextChoices: Record<string, string> = {};
    for (const [key, val] of Object.entries(choices)) {
      if (key.startsWith("species:")) continue;
      const dec = allDecisions.find((item) => item.id === key);
      if (dec?.type === "skill" && val && granted.has(skillKey(val))) {
        cleared.push(SKILLS[skillKey(val) as keyof typeof SKILLS]?.[0] ?? val);
        if (key.startsWith("background:")) targetTab = "background";
        else if (key.startsWith("class:")) targetTab = "class";
        continue;
      }
      nextChoices[key] = val;
    }
    setChoices(nextChoices);
    if (cleared.length && record) setSkillConflict({ source: record.name, skills: [...new Set(cleared)], targetTab });
    else if (skillConflict?.source === speciesName) setSkillConflict(null);
  };
  const pickClass = (record: TableRecord | null) => {
    setClassName(record?.name ?? "");
    setLevel(1);
    clearChoices("class:");
    setSpells([]);
    setKits({ ...kits, class: undefined });
    setRolled(0);
    if (skillConflict?.targetTab === "class") setSkillConflict(null);
  };
  const pickBackground = (record: TableRecord | null) => {
    setBackgroundName(record?.name ?? "");
    const nextBg = backgroundInfo(record, items) as Background | null;
    const granted = new Set((nextBg?.skills.base ?? []).map(skillKey));
    const cleared: string[] = [];
    let targetTab: Tab = "class";
    const nextChoices: Record<string, string> = {};
    for (const [key, val] of Object.entries(choices)) {
      if (key.startsWith("background:")) continue;
      const dec = allDecisions.find((item) => item.id === key);
      if (dec?.type === "skill" && val && granted.has(skillKey(val))) {
        cleared.push(SKILLS[skillKey(val) as keyof typeof SKILLS]?.[0] ?? val);
        if (key.startsWith("species:")) targetTab = "species";
        else if (key.startsWith("class:")) targetTab = "class";
        continue;
      }
      nextChoices[key] = val;
    }
    setChoices(nextChoices);
    setKits({ ...kits, background: undefined });
    if (cleared.length && record) setSkillConflict({ source: record.name, skills: [...new Set(cleared)], targetTab });
    else if (skillConflict?.source === backgroundName) setSkillConflict(null);
  };
  useEffect(() => {
    if (!skillConflict) return;
    const stillOpen = decisions[skillConflict.targetTab as "species" | "class" | "background"]?.some((item) => item.type === "skill" && !choices[item.id]);
    if (!stillOpen) setSkillConflict(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choices, decisions]);
  const wizard5eOpts = session.options.wizard5e ?? { methods: [...METHODS], rollLock: false };
  const allowedMethods = useMemo(() => {
    const picked = METHODS.filter((m: string) => wizard5eOpts.methods.includes(m));
    return picked.length ? picked : [METHODS[0]];
  }, [wizard5eOpts.methods]);
  const [rolledAbilities, setRolledAbilities] = useState(false);
  const changeMethod = (value: string) => {
    if (wizard5eOpts.rollLock && rolledAbilities) return;
    setMethod(value);
    setDragging(null);
    setPicked(null);
    // setGenMethod: the array in order, 8s for point buy, 0s to roll, 10s for manual.
    setBase(Object.fromEntries(STATS.map((stat, index) => [stat, value === "Standard Array" ? profile.standardArray[index] : value === "Point Buy" ? 8 : value === "Dice Roll" ? 0 : 10])) as Record<Stat, number>);
  };
  useEffect(() => {
    if (method && !allowedMethods.includes(method)) changeMethod("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowedMethods]);
  // performGenRoll: 4d6 drop the lowest for each ability, rolled by the host into chat.
  // Keep every score empty until ALL 3D dice have naturally come to a full stop.
  const rollAbilities = async () => {
    if (wizard5eOpts.rollLock && rolledAbilities) return;
    setRolling(true);
    setBase(Object.fromEntries(STATS.map((stat) => [stat, 0])) as Record<Stat, number>);
    try {
      const rolls = await Promise.all(STATS.map((stat) => rollOnHost(GEN_ROLL, `[ABILITY SCORE GENERATION] ${titled(stat)}`)));
      const next = Object.fromEntries(STATS.map((stat, index) => [stat, rolls[index].total])) as Record<Stat, number>;
      setBase(next);
      setRolledAbilities(true);
    } finally {
      setRolling(false);
    }
  };
  // handleWealthRoll: the class's starting wealth (a Legacy class), rolled by the host.
  const rollWealth = async () => {
    if (!wealthDice) return;
    setRolling(true);
    try {
      const roll = await rollOnHost(wealthDice.dice, `[STARTING WEALTH GENERATION] ${klass?.wealthRoll}`);
      setRolled(roll.total * wealthDice.times);
    } finally {
      setRolling(false);
    }
  };

  const finish = async () => {
    setBusy(true);
    setProblem("");
    try {
      const increases = Object.fromEntries(STATS.map((stat) => [stat, (backgroundAsi[stat] ?? 0) + (speciesDecisionAsi[stat] ?? 0) + (classAsi[stat] ?? 0) + misc[stat]]));
      const pick = (type: string, page: string) => chosen(type, page);
      const spec = {
        name: name.trim() || "Adventurer",
        species: speciesName,
        ...(ancestryName ? { ancestry: ancestryName } : {}),
        ...(choices["species:size"] ? { size: choices["species:size"] } : {}),
        class: className,
        ...(subclassName ? { subclass: subclassName } : {}),
        background: backgroundName,
        level,
        scores: Object.fromEntries(STATS.map((stat) => [stat, method ? base[stat] : 10])),
        increases,
        skills: pick("skill", "class"),
        speciesSkills: pick("skill", "species"),
        backgroundSkills: pick("skill", "background"),
        expertise: pick("expertise", "class"),
        languages: [...pick("language", "species"), ...pick("language", "background")],
        tools: [...pick("toolprof", "species"), ...pick("toolprof", "background")],
        feats: chosen("feat"),
        kits: processKits ? { ...(kits.class ? { class: kits.class } : {}), ...(kits.background ? { background: kits.background } : {}) } : {},
        ...(processKits && (legacyClassKit || legacyBackgroundKit) ? { kitPicks } : {}),
        gear: extra,
        payGear: true,
        coins: custom,
        ...(showRolled && rolled > 0 ? { wealth: rolled } : {}),
        spells: [...spells, ...chosen("cantrip").filter((spell) => !spells.includes(spell))],
        warnings,
        details,
        ...art,
      };
      const id = await session.buildCharacter(spec);
      onDone(id);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  if (classes.length === 0) return <p className="hint">{GM("No classes yet: the GM makes the ")}{profile.id === "dnd5e" ? "5E Player's Handbook" : `${profile.name} Player's Handbook`} active (Modules).</p>;
  const next = TABS[Math.min(TABS.length - 1, TABS.indexOf(tab) + 1)];
  const pageArt = (artName: string) => ({ ["--ccw-art" as string]: `url(${new URL(`${ART_BASE}/${artName}.webp`, document.baseURI).href})` });

  return (
    <RailFrame
      className="ccw w5-wizard"
      attrs={{ "data-wizard": profile.id, "data-page": tab }}
      aria={`${words.game} character wizard`}
      heading={
        <h2>
          Character Wizard <small className="hint">New {words.game} character</small>
        </h2>
      }
      next={{ label: "Next ›", title: `Next: ${(TAB_LABEL as Record<string, string>)[next]}`, disabled: tab === "commit" || Boolean(pregen), onClick: () => setTab(next) }}
      onCancel={() => onDone(null)}
      top={
        pregens.length ? (
          <label className="wizard-2e-pregen ccw-row">
            A ready-made character from your books
            <select value={pregen} onChange={(event) => setPregen(event.target.value)} aria-label="Pregenerated character" data-pregens={pregens.length}>
              <option value="">None: make my own</option>
              {pregens.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} ({String((item.data as { race?: string }).race ?? "")}, {item.source})
                </option>
              ))}
            </select>
          </label>
        ) : null
      }
      tabs={pregen ? null : TABS.map((page: Tab) => ({
        id: page,
        label: page === "species" ? words.species : (TAB_LABEL as Record<string, string>)[page],
        ...(page !== "commit" ? { badge: { done: !badge(page), todo: <img src="rulesets/cnc/wizard/alert.webp" alt="!" />, title: alerts[page].join("; ") || (badge(page) ? "Choose" : "Done"), attrs: { "data-alert": badge(page) ? "todo" : "done" } } } : {}),
      }))}
      page={tab}
      onPage={(id) => setTab(id as Tab)}
      note={
        skillConflict ? (
          <span className="w5-conflict-note">
            <b>{skillConflict.source}</b> already grants <b>{skillConflict.skills.join(", ")}</b>, which you picked under {skillConflict.targetTab === "species" ? words.species : (TAB_LABEL as Record<string, string>)[skillConflict.targetTab]}. Your duplicate pick was cleared — please pick a different proficiency.
            {tab !== skillConflict.targetTab ? (
              <button type="button" className="ccw-button w5-conflict-go" onClick={() => setTab(skillConflict.targetTab)}>
                Go to {skillConflict.targetTab === "species" ? words.species : (TAB_LABEL as Record<string, string>)[skillConflict.targetTab]}
              </button>
            ) : null}
          </span>
        ) : undefined
      }
      onNote={() => setSkillConflict(null)}
    >
      {chosenPregen ? (
        <div className="ccw-page" data-art="" style={pageArt("commit")}>
          <Plate>Pregenerated Character</Plate>
          <div className="ccw-panel ccw-details">
            <p className="hint">The character comes as the book made it: scores, hit points, gear, proficiencies, spells. Change anything on the sheet.</p>
            <ArtChoice session={session} race={String((chosenPregen.data as { race?: string }).race ?? "")} cls="" gender="" value={art} onChange={setArt} />
            <label>
              Name <input value={name} onChange={(event) => setName(event.target.value)} aria-label="Character name" placeholder={chosenPregen.name} />
            </label>
            <button
              type="button"
              className="play-button ccw-create"
              data-action="wizard-finish"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                setProblem("");
                session
                  .buildCharacter({ pregen, ...(name.trim() ? { name: name.trim() } : {}), ...art })
                  .then((id) => onDone(id))
                  .catch((error: unknown) => setProblem(error instanceof Error ? error.message : String(error)))
                  .finally(() => setBusy(false));
              }}
            >
              {busy ? "Creating…" : "Create Character"}
            </button>
            {problem ? <p className="error">{problem}</p> : null}
          </div>
        </div>
      ) : (
      <div className="ccw-page" data-art="" style={pageArt(TAB_ART[tab])}>
        <section className="ccw-instructions">
          <button type="button" className="ccw-plate" aria-expanded={instructions} onClick={() => setInstructions(!instructions)}>
            Instructions <span aria-hidden>{instructions ? "−" : "+"}</span>
          </button>
          {instructions ? (
            <div className="ccw-lore">
              <ol>
                {STEPS[tab].map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ol>
            </div>
          ) : null}
        </section>

        {tab === "species" ? (
          <>
            <Plate action={kin ? <button type="button" className="ccw-change" data-action="change-species" onClick={() => pickSpecies(null)}>Change {words.species}</button> : null}>{kin ? `${kin.name}${ancestryRecord ? ` (${ancestryRecord.name})` : ""}`.toUpperCase() : words.species.toUpperCase()}</Plate>
            {!kin ? (
              <Choose records={speciesList} kind="species" onPick={(record) => pickSpecies(record)} />
            ) : (
              <>
                {ancestries.length ? (
                  ancestryRecord ? (
                    <div className="ccw-row">
                      <button type="button" data-action="change-ancestry" onClick={() => setAncestryName("")}>
                        Change Ancestry
                      </button>
                    </div>
                  ) : (
                    <>
                      <Plate>ANCESTRY</Plate>
                      <Choose records={ancestries} kind="ancestry" onPick={(record) => setAncestryName(record.name)} />
                    </>
                  )
                ) : null}
                <div className="ccw-panel w5-summary-bar">
                  {Object.entries(speciesAsi).some(([, n]) => n !== 0) ? (
                    <span>
                      <b>Ability Bonuses:</b> {Object.entries(speciesAsi).filter(([, n]) => n !== 0).map(([stat, n]) => `${SHORT[stat]} ${signed(n)}`).join(", ")}
                    </span>
                  ) : null}
                  <span>
                    <b>Size:</b> {choices["species:size"] || kin.size}
                  </span>
                  <span>
                    <b>Speed:</b> {kin.speed} ft.
                  </span>
                  {kin.darkvision ? (
                    <span>
                      <b>Darkvision:</b> {kin.darkvision} ft.
                    </span>
                  ) : null}
                  {kin.languages.base.length ? (
                    <span>
                      <b>Default Languages:</b> {kin.languages.base.join(", ")}
                    </span>
                  ) : null}
                  {kin.skills.base.length ? (
                    <span>
                      <b>Skills:</b> {kin.skills.base.map((key) => SKILLS[key as keyof typeof SKILLS]?.[0] ?? key).join(", ")}
                    </span>
                  ) : null}
                  {kin.spells?.length ? (
                    <span>
                      <b>Innate Spells:</b> {kin.spells.join(", ")}
                    </span>
                  ) : null}
                </div>
                <div className="ccw-panel w5-features">
                  <Feature title="Size" text={plain(kin.traits.find((trait) => /^size$/i.test(String(trait.name)))?.text ?? "") || String(speciesRecord?.data.size ?? kin.size)} alert={open("species", "species:size")}>
                    {decisionsUnder("species", "species:size")}
                  </Feature>
                  <Feature title="Speed" text={`${kin.speed} feet`} />
                  {kin.is2024 ? (
                    <Feature title="Languages" text="Your character knows at least three languages: Common plus two languages you choose from the Standard Languages table." alert={open("species", "species:language")}>
                      {decisionsUnder("species", "species:language")}
                    </Feature>
                  ) : null}
                  {Object.keys(kinAdjust).length ? <Feature title="Ability Adjustments" text={Object.entries(kinAdjust).map(([stat, n]) => `${titled(stat)} ${signed(n)}`).join(", ")} /> : null}
                  {decisions.species.some((item) => item.id.startsWith("species:asi")) ? (
                    <Feature title="Ability Score Increase" alert={open("species", "species:asi")}>
                      {decisionsUnder("species", "species:asi")}
                    </Feature>
                  ) : null}
                  {kin.traits.filter((trait) => !/^(size|speed)$/i.test(String(trait.name))).map((trait) => {
                    const key = String(trait.name ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
                    return (
                      <Feature key={`${String(trait.from)}-${String(trait.name)}`} title={String(trait.name)} text={plain(trait.text)} alert={open("species", `species:${key}`) || (key === "versatile" && open("species", "species:feat"))}>
                        {decisionsUnder("species", `species:${key}:`)}
                        {key === "versatile" || /feat/.test(key) ? decisionsUnder("species", "species:feat") : null}
                      </Feature>
                    );
                  })}
                </div>
              </>
            )}
          </>
        ) : null}

        {tab === "class" ? (
          <>
            <Plate action={klass ? <button type="button" className="ccw-change" data-action="change-class" onClick={() => pickClass(null)}>Change Class</button> : null}>{klass ? `${klass.name.toUpperCase()}${subclassName ? ` (${subclassName})` : ""}` : "CLASSES"}</Plate>
            {!klass ? (
              <Choose records={classes} kind="class" onPick={(record) => pickClass(record)} blocked={(record) => (allowedClasses && !allowedClasses.includes(record.name.toLowerCase()) ? `not for ${/^[aeiou]/i.test(speciesName) ? "an" : "a"} ${speciesName}` : null)} />
            ) : (
              <>
                <div className="ccw-row ccw-panel">
                  <b>Level</b>
                  <button type="button" aria-label="Class level down" data-action="level-down" disabled={level <= 1} onClick={() => setLevel(level - 1)}>
                    ◄
                  </button>
                  <span className="w5-level" data-class-level>{level}</span>
                  <button type="button" aria-label="Class level up" data-action="level-up" disabled={level >= profile.maxLevel} onClick={() => setLevel(level + 1)}>
                    ►
                  </button>
                  {allowedClasses && !allowedClasses.includes(className.toLowerCase()) ? <span className="ccw-warn">{/^[aeiou]/i.test(speciesName) ? "An" : "A"} {speciesName} cannot be {/^[aeiou]/i.test(className) ? "an" : "a"} {className}.</span> : null}
                </div>
                <div className="ccw-panel w5-features">
                  <Feature
                    title="Proficiencies"
                    text={[`Saving Throws: ${klass.saves.map(titled).join(", ")}`, `Skills: ${String((((classRecord?.data.proficiencies ?? {}) as Row).skills as Row | undefined)?.text ?? "")}`, klass.armor ? `Armor: ${klass.armor}` : "", klass.weapons ? `Weapons: ${klass.weapons}` : "", klass.tools ? `Tools: ${klass.tools}` : ""].filter(Boolean).join(". ")}
                    alert={open("class", "class:proficiencies")}
                  >
                    {decisions.class.some((item) => item.id.startsWith("class:proficiencies")) ? (
                      <p className="w5-choice-hint">
                        Select your proficiencies from the drop-down boxes below.
                        {skillConflict?.targetTab === "class" ? (
                          <span className="w5-conflict-inline"> ({skillConflict.source} already grants {skillConflict.skills.join(", ")} — choose a different option.)</span>
                        ) : null}
                      </p>
                    ) : null}
                    {decisionsUnder("class", "class:proficiencies")}
                  </Feature>
                  {klass.features.map((feature) => (
                    <Feature key={feature.id} title={feature.name} level={feature.level} text={feature.text} alert={open("class", `${feature.id}:`)}>
                      {decisionsUnder("class", `${feature.id}:`)}
                    </Feature>
                  ))}
                </div>
                {hasSpellcasting ? (
                  <>
                    <Plate>SPELLS</Plate>
                    <div className="ccw-panel w5-spells">
                      {(() => {
                        const pickedCantrips = spells.filter((spell) => !num(spellsAll.find((item) => item.name === spell)?.data.level)).length;
                        const pickedLeveled = spells.filter((spell) => num(spellsAll.find((item) => item.name === spell)?.data.level) > 0).length;
                        const ordinal = (n: number) => (n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`);
                        const levelRange = maxSpellLevel <= 1 ? "1st Level" : `1st–${ordinal(maxSpellLevel)} Level`;
                        const spellKindLabel =
                          counts.kind === "spellbook"
                            ? `${levelRange} Spellbook Spells`
                            : counts.kind === "known"
                              ? `${levelRange} Spells Known`
                              : `${levelRange} Prepared Spells`;
                        const slotSummary = Object.entries(slots)
                          .sort(([a], [b]) => Number(a.slice(1)) - Number(b.slice(1)))
                          .map(([key, val]) => `${val.max} × ${ordinal(Number(key.slice(1)))}-level`)
                          .join(", ");
                        const classKey = skillKey(className);
                        const statLabel = caster ? SHORT[caster.stat as Stat] : "";
                        return (
                          <div className="w5-spell-guide">
                            <div className="w5-spell-guide-head">Please choose:</div>
                            <ul className="w5-spell-guide-list">
                              {counts.cantrips ? (
                                <li className={pickedCantrips >= counts.cantrips ? "done" : ""}>
                                  <b data-count="cantrips">{counts.cantrips}</b> Cantrips — You have selected <b>{pickedCantrips}</b> out of <b>{counts.cantrips}</b> available
                                </li>
                              ) : null}
                              {counts.prepared ? (
                                <li className={pickedLeveled >= counts.prepared ? "done" : ""}>
                                  <b data-count="prepared">{counts.prepared}</b> {spellKindLabel} — You have selected <b>{pickedLeveled}</b> out of <b>{counts.prepared}</b> available
                                  {legacyClass && classKey === "wizard" && level > 1 ? ` (6 at 1st level + 2 per level gained)` : ""}
                                </li>
                              ) : null}
                            </ul>
                            <div className="w5-spell-meta">
                              {slotSummary ? (
                                <span>
                                  <b>Spell Slots:</b> {slotSummary}
                                </span>
                              ) : null}
                              {legacyClass && classKey === "wizard" && counts.dailyPrepared != null && casterMod !== null ? (
                                <span>
                                  <b>Prepare per Day:</b> {counts.dailyPrepared} ({statLabel} {signed(casterMod)} + Level {level})
                                </span>
                              ) : null}
                              {legacyClass && (classKey === "cleric" || classKey === "druid" || classKey === "paladin") && casterMod !== null ? (
                                <span>
                                  <b>Prepared Formula:</b> {statLabel} {signed(casterMod)} + {classKey === "paladin" ? "½ Level" : `Level ${level}`} (updates if you change {statLabel} on Abilities)
                                </span>
                              ) : null}
                            </div>
                            {maxSpellLevel >= 2 ? (
                              <p className="hint w5-spell-note">
                                In 5E, spells {counts.kind === "spellbook" ? "in your spellbook" : counts.kind === "known" ? "known" : "prepared"} are a single shared pool across any spell level you can cast (not split by level — your Spell Slots above limit how many of each level you cast per rest).
                              </p>
                            ) : null}
                          </div>
                        );
                      })()}
                      <div className="ccw-filter">
                        <label>
                          Name <input value={spellFilter.name} aria-label="Spell name filter" onChange={(event) => setSpellFilter({ ...spellFilter, name: event.target.value })} />
                        </label>
                        {["", ...Array.from({ length: maxSpellLevel + 1 }, (_, index) => String(index))].map((value) => (
                          <button key={value || "all"} type="button" aria-pressed={spellFilter.level === value} data-spell-level={value || "all"} onClick={() => setSpellFilter({ ...spellFilter, level: value })}>
                            {value === "" ? "All" : value === "0" ? "Cantrips" : value}
                          </button>
                        ))}
                      </div>
                      <div className="w5-spell-lists">
                        <div>
                          <b>Spells</b>
                          {available
                            .filter((spell) => !spells.includes(spell.name) && (!spellFilter.level || String(num(spell.data.level)) === spellFilter.level) && spell.name.toLowerCase().includes(spellFilter.name.toLowerCase()))
                            .map((spell) => (
                              <div key={spell.id} className="ccw-pick">
                                <button type="button" className="ccw-add" title="Learn" aria-label={`Learn ${spell.name}`} data-learn-spell={spell.name} onClick={() => setSpells([...spells, spell.name])}>
                                  +
                                </button>
                                <span>{spell.name}</span>
                                <small className="hint">{num(spell.data.level) ? `level ${num(spell.data.level)}` : "cantrip"}</small>
                              </div>
                            ))}
                        </div>
                        <div>
                          <b>Known</b>
                          {spells.map((spell) => (
                            <div key={spell} className="ccw-pick" data-known-spell={spell}>
                              <button type="button" className="ccw-add" title="Unlearn" aria-label={`Unlearn ${spell}`} onClick={() => setSpells(spells.filter((item) => item !== spell))}>
                                −
                              </button>
                              <span>{spell}</span>
                              <span />
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </>
                ) : null}
              </>
            )}
          </>
        ) : null}

        {tab === "abilities" ? (
          <>
            <Plate>ABILITY SCORES</Plate>
            <div className="ccw-panel">
              <div className="ccw-row">
                <label>
                  Method{" "}
                  <select value={method} disabled={wizard5eOpts.rollLock && rolledAbilities} aria-label="Ability method" onChange={(event) => changeMethod(event.target.value)}>
                    <option value="" />
                    {allowedMethods.map((item: string) => (
                      <option key={item}>{item}</option>
                    ))}
                  </select>
                </label>
                {method === "Dice Roll" ? (
                  <button type="button" className="ccw-button" data-action="roll-abilities" disabled={rolling || (wizard5eOpts.rollLock && rolledAbilities)} onClick={() => void rollAbilities()}>
                    <Icon name="d20" size={16} />
                    {rolling ? "Rolling…" : wizard5eOpts.rollLock && rolledAbilities ? "Rolled (locked)" : "Roll 4d6 drop lowest"}
                  </button>
                ) : null}
                {method === "Point Buy" ? (
                  <span data-points>
                    Points Spent <b data-points-used>{spent}</b> / {POINT_BUY_MAX} ({POINT_BUY_MAX - spent} left)
                  </span>
                ) : null}
                <span className="hint">
                  {method === "Point Buy"
                    ? "Spend up to 27 points (scores 8–15)."
                    : method === "Manual"
                      ? "Type scores directly, or drag two to swap."
                      : method === "Standard Array" || method === "Dice Roll"
                        ? "Drag or click two scores to swap them."
                        : "Pick a method above to set your ability scores."}
                </span>
              </div>
              <div className="ccw-badges">
                {STATS.map((stat: Stat) => {
                  const value = total(stat);
                  return (
                    <div key={stat} className="ccw-badge" data-ability={stat}>
                      <span className="ccw-badge-label">{SHORT[stat]}</span>
                      <b className="ccw-badge-total" data-total={stat}>
                        {method === "Dice Roll" && base[stat] === 0 && !speciesAsi[stat] && !backgroundAsi[stat] && !classAsi[stat] && !misc[stat] ? "" : value}
                      </b>
                      <span className="ccw-badge-mod">
                        {method === "Dice Roll" && base[stat] === 0 && !speciesAsi[stat] && !backgroundAsi[stat] && !classAsi[stat] && !misc[stat] ? "" : signed(mod(value))}
                      </span>
                    </div>
                  );
                })}
              </div>
              <Plate>Base</Plate>
              <div className="ccw-slots">
                {STATS.map((stat: Stat) => {
                  if (method === "Point Buy") {
                    return (
                      <span key={stat} className="ccw-slot readonly" data-stat={stat}>
                        <button type="button" className="ccw-step" aria-label={`${stat} down`} data-point={`${stat}:down`} disabled={base[stat] <= 8} onClick={() => setBase({ ...base, [stat]: base[stat] - 1 })}>
                          −
                        </button>
                        <span data-base={stat}>{base[stat]}</span>
                        <button type="button" className="ccw-step" aria-label={`${stat} up`} data-point={`${stat}:up`} disabled={base[stat] >= 15 || spent - pointCost(base[stat]) + pointCost(base[stat] + 1) > POINT_BUY_MAX} onClick={() => setBase({ ...base, [stat]: base[stat] + 1 })}>
                          +
                        </button>
                      </span>
                    );
                  }
                  if (method === "Manual") {
                    return (
                      <span
                        key={stat}
                        className={`ccw-slot${dragging && dragging !== stat ? " target" : ""}`}
                        data-stat={stat}
                        draggable
                        onDragStart={(event) => {
                          event.dataTransfer.setData("text/kraken-score", stat);
                          setDragging(stat);
                        }}
                        onDragEnd={() => setDragging(null)}
                        onDragOver={(event) => {
                          if (dragging) event.preventDefault();
                        }}
                        onDrop={(event) => {
                          event.preventDefault();
                          const from = (event.dataTransfer.getData("text/kraken-score") || dragging) as Stat;
                          setDragging(null);
                          if (from && from !== stat) setBase((now) => swapScores(now, from, stat) as Record<Stat, number>);
                        }}
                        title="Type a score, or drag onto another slot to swap"
                      >
                        <input
                          type="number"
                          className="w5-slot-input"
                          min={1}
                          max={30}
                          value={base[stat]}
                          data-base={stat}
                          aria-label={`${stat} base`}
                          onChange={(event) => setBase({ ...base, [stat]: Math.max(0, Math.min(30, Number(event.target.value) || 0)) })}
                        />
                      </span>
                    );
                  }
                  const canSwap = Boolean(method) && (method !== "Dice Roll" || base[stat] > 0);
                  return (
                    <span
                      key={stat}
                      className={`ccw-slot${!canSwap ? " readonly" : ""}${dragging && dragging !== stat ? " target" : ""}${picked === stat ? " picked" : ""}`}
                      data-stat={stat}
                      data-base={stat}
                      role={canSwap ? "button" : undefined}
                      tabIndex={canSwap ? 0 : undefined}
                      onClick={() => {
                        if (!canSwap) return;
                        if (picked && picked !== stat) {
                          setBase((now) => swapScores(now, picked, stat) as Record<Stat, number>);
                          setPicked(null);
                        } else setPicked(picked === stat ? null : stat);
                      }}
                      onKeyDown={(event) => {
                        if (!canSwap || (event.key !== "Enter" && event.key !== " ")) return;
                        event.preventDefault();
                        if (picked && picked !== stat) {
                          setBase((now) => swapScores(now, picked, stat) as Record<Stat, number>);
                          setPicked(null);
                        } else setPicked(picked === stat ? null : stat);
                      }}
                      draggable={canSwap}
                      onDragStart={(event) => {
                        event.dataTransfer.setData("text/kraken-score", stat);
                        setDragging(stat);
                        setPicked(null);
                      }}
                      onDragEnd={() => setDragging(null)}
                      onDragOver={(event) => {
                        if (dragging && canSwap) event.preventDefault();
                      }}
                      onDrop={(event) => {
                        event.preventDefault();
                        const from = (event.dataTransfer.getData("text/kraken-score") || dragging) as Stat;
                        setDragging(null);
                        if (from && from !== stat) setBase((now) => swapScores(now, from, stat) as Record<Stat, number>);
                      }}
                      title={canSwap ? "Drag onto another score (or click two scores) to swap" : ""}
                    >
                      {method === "Dice Roll" && base[stat] === 0 ? "" : base[stat]}
                    </span>
                  );
                })}
              </div>
              <Plate>{words.species}</Plate>
              <div className="ccw-slots">
                {STATS.map((stat: Stat) => (
                  <span key={stat} className="ccw-slot readonly" data-from="species" data-adjust={speciesAsi[stat] ? stat : undefined}>
                    {speciesAsi[stat] ? signed(speciesAsi[stat]) : ""}
                  </span>
                ))}
              </div>
              {bg?.is2024 || STATS.some((stat) => backgroundAsi[stat]) ? (
                <>
                  <Plate>Background</Plate>
                  <div className="ccw-slots">
                    {STATS.map((stat: Stat) => (
                      <span key={stat} className="ccw-slot readonly" data-from="background">
                        {backgroundAsi[stat] ? signed(backgroundAsi[stat]) : ""}
                      </span>
                    ))}
                  </div>
                </>
              ) : null}
              {STATS.some((stat) => classAsi[stat]) ? (
                <>
                  <Plate>ASI</Plate>
                  <div className="ccw-slots">
                    {STATS.map((stat: Stat) => (
                      <span key={stat} className="ccw-slot readonly" data-from="asi">
                        {classAsi[stat] ? signed(classAsi[stat]) : ""}
                      </span>
                    ))}
                  </div>
                </>
              ) : null}
              <Plate>Misc</Plate>
              <div className="ccw-slots">
                {STATS.map((stat: Stat) => (
                  <span key={stat} className="ccw-slot readonly">
                    <input type="number" className="w5-slot-input" value={misc[stat]} aria-label={`${stat} misc`} onChange={(event) => setMisc({ ...misc, [stat]: Number(event.target.value) || 0 })} />
                  </span>
                ))}
              </div>
            </div>
          </>
        ) : null}

        {tab === "background" ? (
          <>
            <Plate action={bg ? <button type="button" className="ccw-change" data-action="change-background" onClick={() => pickBackground(null)}>Change Background</button> : null}>{bg ? bg.name.toUpperCase() : "BACKGROUND"}</Plate>
            {!bg ? (
              <Choose records={backgrounds} kind="background" onPick={(record) => pickBackground(record)} />
            ) : (
              <div className="ccw-panel w5-features">
                {bg.is2024 && backgroundRecord?.data.abilities ? (
                  <Feature title="Abilities" text={String(backgroundRecord.data.abilities)} alert={open("background", "background:asi")}>
                    {decisionsUnder("background", "background:asi")}
                  </Feature>
                ) : null}
                {backgroundRecord?.data.skill ? (
                  <Feature title="Skill" text={String(backgroundRecord.data.skill)} alert={open("background", "background:skill")}>
                    {bg.skills.base.length ? (
                      <p className="w5-choice-hint">
                        Granted by {bg.name}: <b>{bg.skills.base.map((key) => SKILLS[key as keyof typeof SKILLS]?.[0] ?? key).join(", ")}</b>
                      </p>
                    ) : null}
                    {decisionsUnder("background", "background:skill")}
                  </Feature>
                ) : null}
                {backgroundRecord?.data.tool ? (
                  <Feature title="Proficiency" text={String(backgroundRecord.data.tool)} alert={open("background", "background:toolprof")}>
                    {decisionsUnder("background", "background:toolprof")}
                  </Feature>
                ) : null}
                {!bg.is2024 && backgroundRecord?.data.languages ? (
                  <Feature title="Languages" text={String(backgroundRecord.data.languages)} alert={open("background", "background:language")}>
                    {decisions.background.some((item) => item.id.startsWith("background:language")) ? (
                      <p className="w5-choice-hint">
                        {kin?.languages.base.length ? (
                          <>
                            Known by default ({kin.name}): <b>{kin.languages.base.join(", ")}</b>.{" "}
                          </>
                        ) : null}
                        Choose <b>{decisions.background.filter((item) => item.id.startsWith("background:language")).length}</b> additional language{decisions.background.filter((item) => item.id.startsWith("background:language")).length === 1 ? "" : "s"} below (in 5E, Intelligence does not grant extra languages).
                      </p>
                    ) : null}
                    {decisionsUnder("background", "background:language")}
                  </Feature>
                ) : null}
                {bg.feat || bg.is2024 ? (
                  <Feature title="Feat" text={bg.feat || undefined} alert={open("background", "background:feat")}>
                    {decisionsUnder("background", "background:feat")}
                  </Feature>
                ) : null}
                {bg.features.map((feature) => (
                  <Feature key={feature} title={feature} />
                ))}
                <Feature title="Equipment" text={plain(backgroundRecord?.data.equipment)} />
              </div>
            )}
          </>
        ) : null}

        {tab === "equipment" ? (
          <>
            <Plate>STARTING EQUIPMENT AND CURRENCY</Plate>
            <div className="ccw-panel w5-wealth">
              <Plate>Currency</Plate>
              {!klass ? (
                <div className="ccw-row">
                  <b>Rolled Starting Gold</b>
                  <button type="button" className="ccw-button" disabled title="Choose a class first">
                    <Icon name="d20" size={16} />
                    Roll Starting Gold
                  </button>
                  <span className="hint">Choose a class first — each class has its own starting wealth roll.</span>
                  <button type="button" className="w5-conflict-go" onClick={() => setTab("class")}>
                    Go to Class
                  </button>
                </div>
              ) : showRolled ? (
                <div className="ccw-row" title="Rolling Starting Gold replaces Starting Kits until you click Clear.">
                  <b>Rolled Starting Gold</b>
                  <button type="button" className="ccw-button" data-action="roll-wealth" disabled={!wealthDice || rolling} onClick={() => void rollWealth()}>
                    <Icon name="d20" size={16} />
                    {rolling ? "Rolling…" : `Roll ${klass?.wealthRoll || "Wealth"}`}
                  </button>
                  <span className="w5-rolled-val" data-wealth="rolled">{rolled}</span> {main}
                  {rolled > 0 ? (
                    <>
                      <button type="button" data-action="clear-wealth" onClick={() => setRolled(0)}>
                        Clear
                      </button>
                      <span className="hint">Using rolled gold (replaces starting kits — buy gear below, or click Clear to use kits).</span>
                    </>
                  ) : (
                    <span className="hint">Roll instead of taking Starting Kits below.</span>
                  )}
                </div>
              ) : null}
              {rolled === 0 || !showRolled ? (
                <>
                  {bg ? (
                    <div className="ccw-row">
                      <b>Background</b> <span data-wealth="background">{backgroundGold}</span> {main}
                    </div>
                  ) : null}
                  {klass ? (
                    <div className="ccw-row">
                      <b>Class</b> <span data-wealth="class">{classGold}</span> {main}
                    </div>
                  ) : null}
                </>
              ) : null}
              <div className="ccw-row w5-purse-row">
                <b>{gearSpent > 0 ? "Remaining Purse" : "Available Purse"}</b>
                {coins.map((coin) => {
                  const amount = (gearSpent > 0 ? left[coin] : totals[coin]) ?? 0;
                  return (
                    <span key={coin} className={amount > 0 ? "w5-purse-box has" : "w5-purse-box"} data-total-coin={coin} data-left-coin={gearSpent > 0 ? coin : undefined}>
                      <b>{amount}</b> <small>{coin}</small>
                    </span>
                  );
                })}
                {gearSpent > 0 ? (
                  <span className="hint" data-wealth="spent">
                    (Spent {gearSpent >= 100 ? `${gearSpent / 100} ${main}` : gearSpent >= 10 ? `${gearSpent / 10} SP` : `${gearSpent} CP`} of {totals[main] ?? 0} {main})
                  </span>
                ) : null}
              </div>
              <div className="ccw-row">
                <b>Bonus Coin</b>
                {coins.map((coin) => (
                  <label key={coin} className="w5-coin">
                    <input type="number" value={custom[coin] ?? 0} aria-label={`custom ${coin}`} onChange={(event) => setCustom({ ...custom, [coin]: Number(event.target.value) || 0 })} /> {coin}
                  </label>
                ))}
                <span className="hint">(optional extra funds added on top)</span>
              </div>
            </div>
            {processKits ? (
              <div className="ccw-panel w5-kits">
                {(
                  [
                    ["background", "Background Kit", backgroundKits, kitBackground, bg],
                    ["class", "Class Kit", classKits, kitClass, klass],
                  ] as [keyof typeof kits, string, Kit[], Kit | null, unknown][]
                ).map(([kind, title, options, picked, owner]) => (
                  <div key={kind} className="w5-kit" data-kit-kind={kind}>
                    <Plate>{title}</Plate>
                    {!owner ? <p className="hint">Choose a {kind} first.</p> : null}
                    {owner && options.length === 0 && (kind === "class" ? legacyClassKit : legacyBackgroundKit) ? (
                      <LegacyKitView kit={(kind === "class" ? legacyClassKit : legacyBackgroundKit) as LegacyKit} picks={kitPicks[kind]} what={kind} onPicks={(next) => setKitPicks({ ...kitPicks, [kind]: next })} />
                    ) : owner && options.length === 0 ? (
                      <p className="hint">{kind === "background" && bg && !bg.kits.length ? `${bg.gold} ${main} from its equipment.` : "No starting kit."}</p>
                    ) : null}
                    {picked ? (
                      <div className="ccw-row" data-kit-chosen={`${kind}:${picked.letter}`}>
                        <button type="button" className="ccw-add" aria-label={`Change the ${kind} kit`} data-kit-reset={kind} onClick={() => setKits({ ...kits, [kind]: undefined })}>
                          ×
                        </button>
                        <b>
                          {picked.letter}: {kitText(picked, main)}
                        </b>
                      </div>
                    ) : (
                      options.map((option) => (
                        <div key={option.letter} className="ccw-pick">
                          <button type="button" className="ccw-add" aria-label={`Choose ${kind} kit ${option.letter}`} data-kit={`${kind}:${option.letter}`} onClick={() => setKits({ ...kits, [kind]: option.letter })}>
                            +
                          </button>
                          <span>
                            <b>{option.letter}:</b> {kitText(option, main)}
                          </span>
                          <span />
                        </div>
                      ))
                    )}
                  </div>
                ))}
              </div>
            ) : null}
            <Plate>Inventory</Plate>
            <div className="ccw-panel w5-inventory">
              {inventory.length === 0 ? <p className="hint">No items currently added to inventory.</p> : null}
              {inventory.map(([itemName, count]) => {
                const added = extra.find(([existing]) => existing === itemName);
                return (
                  <div key={itemName} className="ccw-pick" data-inventory={itemName}>
                    {added ? (
                      <button type="button" className="ccw-add" aria-label={`Remove ${itemName}`} onClick={() => setExtra(extra.filter(([existing]) => existing !== itemName))}>
                        −
                      </button>
                    ) : (
                      <span />
                    )}
                    <span>{itemName}</span>
                    <span>{count > 1 ? count : ""}</span>
                  </div>
                );
              })}
            </div>
            <Plate>Add Items</Plate>
            <div className="ccw-panel w5-additems">
              <div className="ccw-filter">
                {[["", "All"], ["armor", "Armor"], ["weapon", "Weapons"], ["gear", "Gear"]].map(([kind, label]) => (
                  <button key={kind || "all"} type="button" aria-pressed={itemFilter.kind === kind} data-item-filter={kind || "all"} onClick={() => setItemFilter({ ...itemFilter, kind })}>
                    {label}
                  </button>
                ))}
                <label>
                  Name <input value={itemFilter.name} aria-label="Item name filter" onChange={(event) => setItemFilter({ ...itemFilter, name: event.target.value })} />
                </label>
              </div>
              <div className="w5-item-list">
                {addable.map((item) => (
                  <div key={item.id} className="ccw-pick">
                    <button type="button" className="ccw-add" aria-label={`Add ${item.name}`} data-add-item={item.name} disabled={!affords(item)} title={affords(item) ? `Buy for ${String(item.data.cost ?? "nothing")}` : "Not enough coin left"} onClick={() => setExtra(extra.some(([existing]) => existing === item.name) ? extra.map(([existing, count]) => [existing, existing === item.name ? count + 1 : count] as [string, number]) : [...extra, [item.name, 1]])}>
                      +
                    </button>
                    <span>{item.name}</span>
                    <span className="ccw-pick-source">{String(item.data.cost ?? "")}</span>
                  </div>
                ))}
              </div>
            </div>
          </>
        ) : null}

        {tab === "commit" ? (
          <>
            {warnings.length || equipmentAlert ? (
              <>
                <Plate>WARNINGS</Plate>
                <ul className="ccw-panel w5-warnings" data-warnings>
                  {warnings.map((text, index) => (
                    <li key={index}>{text}</li>
                  ))}
                  {equipmentAlert ? <li>Select Equipment Choice</li> : null}
                </ul>
              </>
            ) : null}
            <Plate>SAVE</Plate>
            <div className="ccw-panel">
              <div className="ccw-row">
                <label>
                  Name <input value={name} onChange={(event) => setName(event.target.value)} aria-label="Character name" />
                </label>
                <button type="button" className="ccw-button" data-action="wizard-finish" disabled={busy || !className} title={className ? "Make the character" : "Choose a class first"} onClick={() => void finish()}>
                  {busy ? "Saving…" : "Save"}
                </button>
              </div>
              <ArtChoice session={session} race={speciesName} cls={className} gender={details.gender ?? ""} value={art} onChange={setArt} />
              {problem ? <p className="ccw-warn">{problem}</p> : null}
            </div>
            <Plate>
              DETAILS{" "}
              <button
                type="button"
                className="ccw-button"
                data-action="randomize-details"
                onClick={() => {
                  const bio = randomizeBio({ race: speciesName });
                  setName(bio.name);
                  setDetails((c) => ({ ...c, gender: bio.gender, age: bio.age, height: bio.height, weight: bio.weight, deity: bio.deity, alignment: bio.alignment }));
                }}
              >
                Randomize All
              </button>
            </Plate>
            <div className="ccw-panel w5-details" data-details>
              <div className="w5-details-grid">
                <label>
                  Gender{" "}
                  <span className="ccw-inline-roll">
                    <select value={details.gender ?? ""} onChange={(event) => setDetails({ ...details, gender: event.target.value })} data-detail="gender">
                      <option value="">—</option>
                      {BINARY_GENDERS.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                    <button type="button" className="ccw-step" title="Roll Male or Female" onClick={() => setDetails((c) => ({ ...c, gender: randomGender() }))}>
                      🎲
                    </button>
                  </span>
                </label>
                {(
                  [
                    ["age", "Age"],
                    ["height", "Height"],
                    ["weight", "Weight"],
                    ["deity", "Deity"],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key}>
                    {label} <input value={details[key] ?? ""} onChange={(event) => setDetails({ ...details, [key]: event.target.value })} data-detail={key} />
                  </label>
                ))}
                <label>
                  Alignment{" "}
                  <select value={details.alignment ?? ""} onChange={(event) => setDetails({ ...details, alignment: event.target.value })} data-detail="alignment">
                    <option value="" />
                    {["Lawful Good", "Neutral Good", "Chaotic Good", "Lawful Neutral", "Neutral", "Chaotic Neutral", "Lawful Evil", "Neutral Evil", "Chaotic Evil", "Unaligned"].map((item) => (
                      <option key={item}>{item}</option>
                    ))}
                  </select>
                </label>
              </div>
              {(
                [
                  ["personalitytraits", "Personality traits"],
                  ["ideals", "Ideals"],
                  ["bonds", "Bonds"],
                  ["flaws", "Flaws"],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="w5-detail-text">
                  <span className="w5-detail-label">
                    {label}
                    {detailTables[key] ? (
                      <button type="button" className="ccw-button" data-roll-detail={key} disabled={Boolean(rollingDetail)} title={`Roll on ${detailTables[key]} (the roll goes to chat)`} onClick={() => rollDetail(key)}>
                        {rollingDetail === key ? "Rolling…" : <Icon name="d20" size={16} title="Roll" />}
                      </button>
                    ) : null}
                  </span>
                  <textarea rows={2} value={details[key] ?? ""} onChange={(event) => setDetails({ ...details, [key]: event.target.value })} data-detail={key} aria-label={label} />
                </div>
              ))}
            </div>
            <Plate>SUMMARY</Plate>
            <div className="ccw-panel w5-summary" data-summary>
              <div className="ccw-badges">
                {STATS.map((stat: Stat) => (
                  <div key={stat} className="ccw-badge" data-badge={stat}>
                    <span className="ccw-badge-label">{SHORT[stat]}</span>
                    <b className="ccw-badge-total" data-final={stat}>
                      {total(stat)}
                    </b>
                    <span className="ccw-badge-mod">{signed(mod(total(stat)))}</span>
                  </div>
                ))}
              </div>
              <p>
                <b>{words.species}:</b> {kin ? `${kin.name}${ancestryRecord ? ` (${ancestryRecord.name})` : ""}` : "—"} · <b>Background:</b> {bg?.name ?? "—"} · <b>Class:</b> {klass ? `${klass.name} ${level}${subclassName ? ` (${subclassName})` : ""}` : "—"}
              </p>
              <p>
                <b>Speed:</b> {kin ? `${kin.speed} ft.` : "—"} · <b>Size:</b> {choices["species:size"] ?? kin?.size ?? "—"} {kin?.darkvision ? <> · <b>Senses:</b> Darkvision {kin.darkvision}</> : null}
              </p>
              <p>
                <b>Skills:</b> {[...new Set([...skillsHave, ...chosen("skill", "class").map(skillKey)])].map((key) => SKILLS[key as keyof typeof SKILLS]?.[0] ?? key).join(", ") || "—"}
              </p>
              <p>
                <b>Languages:</b> {[...(kin?.languages.base ?? []), ...(bg?.languages.base ?? []), ...chosen("language")].join(", ") || "—"}
              </p>
              <p>
                <b>Feats:</b> {[bg?.feat, ...chosen("feat")].filter(Boolean).join(", ") || "—"}
              </p>
              <p>
                <b>Proficiencies:</b> {[klass?.armor ? `Armor: ${klass.armor}` : "", klass?.weapons ? `Weapons: ${klass.weapons}` : "", [...new Set([...(bg?.tools.base ?? []), ...(klass?.toolsList?.base ?? []), ...chosen("toolprof")])].length ? `Tools: ${[...new Set([...(bg?.tools.base ?? []), ...(klass?.toolsList?.base ?? []), ...chosen("toolprof")])].join(", ")}` : ""].filter(Boolean).join("; ") || "—"}
              </p>
              <p>
                <b>Features:</b> {(klass?.features ?? []).map((feature) => feature.name).join(", ") || "—"}
              </p>
              <p>
                <b>Equipment:</b> {inventory.map(([itemName, count]) => (count > 1 ? `${count} ${itemName}` : itemName)).join(", ") || "—"} · {coins.filter((coin) => (gearSpent > 0 ? left[coin] : totals[coin])).map((coin) => `${gearSpent > 0 ? left[coin] : totals[coin]} ${coin}`).join(", ") || `0 ${main}`}
              </p>
            </div>
          </>
        ) : null}
      </div>
      )}
    </RailFrame>
  );
}
