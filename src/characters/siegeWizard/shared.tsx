import { useState, useSyncExternalStore } from "react";
import { STATS } from "../siege";
import { plainHtml } from "../../../shared/siege/usable.mjs";

// Character creation for Castles & Crusades, after the SC C&C Character
// Creation Wizard in Fantasy Grounds (KrakenCharWizardCC): eight pages in any
// order, each with its badge ("!" while it needs something, a check when it
// is done), its art faint behind it and its instructions above (open or
// closed on every page at once). Races and classes come from every active
// book, with a Source and Name filter; once chosen, the list gives way to the
// choice (portrait, numbers, traits) and a Change button. Scores are dragged
// onto one another to swap them. Every die is rolled by the host, so the
// table sees it, and the finished character is built by the host from a spec
// (shared/siege/builder.mjs), the same way FG's wizard and an agent build one.
// Changing an earlier choice clears what depended on it, as FG's does.
export type Row = Record<string, unknown>;
export type Stat = (typeof STATS)[number];
export type Method = "3d6order" | "3d6" | "4d6order" | "4d6" | "array" | "pointbuy";
export type SupportRow = { name: string; class: string; sub: boolean; prime: string; abilities: string; adv?: Record<string, { xp: number; gained: string }>; spells?: Record<string, Record<string, number>> };

export const STAT_NAME: Record<string, string> = { strength: "Strength", dexterity: "Dexterity", constitution: "Constitution", intelligence: "Intelligence", wisdom: "Wisdom", charisma: "Charisma" };
export const SHORT: Record<string, string> = { strength: "STR", dexterity: "DEX", constitution: "CON", intelligence: "INT", wisdom: "WIS", charisma: "CHA" };
export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8] as const;
export const POINT_BUY_MAX = 27;
export const POINT_BUY_COST: Record<number, number> = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
export const METHODS: { id: Method; label: string; formula: string; arrange: boolean; kind: "roll" | "array" | "pointbuy"; note: string }[] = [
  { id: "3d6order", label: "3d6 in order (no swapping)", formula: "3d6", arrange: false, kind: "roll", note: "3d6 in order" },
  { id: "3d6", label: "3d6, arrange as you like (Player's Handbook)", formula: "3d6", arrange: true, kind: "roll", note: "3d6" },
  { id: "4d6order", label: "4d6 drop lowest, in order (no swapping)", formula: "4d6dl1", arrange: false, kind: "roll", note: "4d6 drop lowest in order" },
  { id: "4d6", label: "4d6 drop lowest, arrange", formula: "4d6dl1", arrange: true, kind: "roll", note: "4d6 drop lowest" },
  { id: "array", label: "Standard array (15, 14, 13, 12, 10, 8)", formula: "", arrange: true, kind: "array", note: "standard array" },
  { id: "pointbuy", label: "Point buy (27 points, 8–15)", formula: "", arrange: false, kind: "pointbuy", note: "point buy" },
];
export const PAGES = ["abilities", "race", "class", "primes", "hp", "equipment", "spells", "finish"] as const;
export type Page = (typeof PAGES)[number];
export const PAGE_LABEL: Record<Page, string> = { abilities: "Abilities", race: "Race", class: "Class", primes: "Primes", hp: "Hit Points", equipment: "Equipment", spells: "Spells", finish: "Finish" };
export const ART: Record<Page, string> = { abilities: "abilities", race: "race", class: "class", primes: "primes", hp: "hp", equipment: "equipment", spells: "spells", finish: "commit" };
export const ART_BASE = "rulesets/cnc/wizard";
export const RACE_ART = new Set(["dwarf", "elf", "gnome", "halfelf", "halfling", "halforc", "human"]);
export const CLASS_ART = new Set(["assassin", "barbarian", "bard", "cleric", "druid", "fighter", "illusionist", "knight", "monk", "paladin", "ranger", "rogue", "wizard"]);

// The page's words, as the SC C&C wizard says them.
const LORE: Record<Page, string[]> = {
  abilities: [
    "Every hero begins as six numbers: Strength, Dexterity, Constitution, Intelligence, Wisdom and Charisma. Roll the dice, then drag one score onto another to swap them until the spread suits the hero you have in mind. Scores run from 3 to 18; each gives a modifier from -3 to +3 that follows the character into every check, attack and saving throw.",
    "Think ahead as you arrange them. Your race will nudge a score or two, your class names one attribute as prime, and the attributes you make prime are the ones your character can rely on when it matters most.",
  ],
  race: [
    "Your people shape how you see the world and how the world sees you. Dwarves are stubborn and stone-wise, elves long-lived and keen-eyed, gnomes clever tinkers, halflings quiet and nimble, half-orcs strong and hardy, half-elves at home in two worlds, and humans adaptable above all.",
    "A race may raise or lower an attribute, grant senses and skills no training can teach, and set how fast you move. Humans choose two extra prime attributes; every other race chooses one.",
  ],
  class: [
    "Your class is your calling: how you fight, what you know, and how you grow. It sets your hit die, your base to hit, the abilities you gain as you rise in level, and one prime attribute that cannot be changed.",
    "The Castle Keeper has set the level this adventure starts at. The wizard builds your character at that level: its abilities, hit points, experience and, for spellcasters, the spells it can cast.",
  ],
  primes: ["Prime attributes are what your character does best. A check on a prime attribute starts from a challenge base of 12; any other starts from 18. Your class gives one prime. Tick the others you are allowed below."],
  hp: [
    "Hit points are your hero's staying power: toughness, luck and the will to keep standing. Each level rolls the class's hit die and adds your Constitution modifier. Roll once for every level the Castle Keeper has given you; the dice go to chat for all to see. If the selected class has a blank high-level HP and BtH table entry, enter the Castle Keeper's explicit total HP and BtH decision here instead; the wizard will not invent a continuation.",
  ],
  equipment: [
    "Every adventurer starts with a purse of coin, set by class. Roll it, then shop: the list shows only what you can still afford, and each purchase comes out of your purse. Armor you buy is worn when the character is made; weapons appear ready on the Combat tab. Whatever you do not spend goes into your purse.",
  ],
  spells: [
    "Spellcasters begin with the spells their training allows. The table shows how many spells of each level your character can cast each day at its starting level. Tick the spells to put on your character's Powers tab. A class that casts the spells it knows (the elf magi) picks as many as it knows, which can be more than it casts each day.",
  ],
  finish: [
    "Give your hero a name and a few words of who they are. You can create the character at any point: anything not chosen yet is listed in the sheet's notes, to finish later with your Castle Keeper. Press Create Character: the wizard builds the sheet, adds your race and class, rolls nothing further, and opens it for you.",
  ],
};
const STEPS: Record<Page, string[]> = {
  abilities: ["Choose a method (the Castle Keeper may have set one).", "Click Roll All to roll all six scores; each roll shows in chat.", "Drag one Base score onto another to swap them (not with 3d6 in order).", "The Race row and the totals fill in once you choose a race."],
  race: ["The list holds the races of every book the Castle Keeper has made active; Source shows which book, and narrows the list.", "Review the races by clicking their names.", "Click the + next to the race you want.", "Read its traits below; click Change Race to choose again."],
  class: ["The list holds the classes of every active book (the Adventurer's Backpack adds 17); Source shows which book, and narrows the list.", "Review the classes by clicking their names.", "Click the + next to the class you want.", "Set the starting level with the arrows next to Level.", "Read the class abilities below."],
  primes: ["Your class's prime is ticked already.", "Tick the other primes your race and class allow."],
  hp: ["Click Roll Hit Points: one roll for each level, hit die plus Constitution.", "Above the published tables, the Castle Keeper enters hit points and base to hit."],
  equipment: ["Roll your starting coin.", "Buy from the shop; it lists only what you can still afford and your class can use.", "Click Return in Purchased to give an item back."],
  spells: ["Tick one spell for each spell your character can cast per day.", "Use Search and Level to narrow the list; click a name to read the spell."],
  finish: ["Review the warnings and return to those pages to resolve them.", "Enter a name, alignment and any other details (they can wait: the sheet lists what is left).", "Review the summary, then click Create Character."],
};

const ALIGNMENTS = ["Lawful Good", "Lawful Neutral", "Lawful Evil", "Neutral Good", "Neutral", "Neutral Evil", "Chaotic Good", "Chaotic Neutral", "Chaotic Evil"];

// The alignments a class allows (the SC C&C wizard's class rules).
export function alignmentsFor(className: string): { allowed: string[]; rule: string } {
  const name = className.toLowerCase();
  const has = (word: string) => (alignment: string) => alignment.toLowerCase().includes(word);
  const rules: [RegExp, (alignment: string) => boolean, string][] = [
    [/^paladin/, (a) => a === "Lawful Good", "Lawful good"],
    [/^assassin/, (a) => !has("good")(a), "any non-good"],
    [/^druid, primal|^primal druid/, (a) => ["Chaotic Neutral", "Neutral", "Lawful Neutral"].includes(a), "chaotic neutral, neutral or lawful neutral"],
    [/^druid/, (a) => has("neutral")(a), "any with a neutral part"],
    [/^foresworn/, (a) => ["Neutral", "Neutral Good", "Neutral Evil"].includes(a), "neutral, neutral good or neutral evil"],
    [/^skald/, (a) => a === "Neutral" || has("chaotic")(a), "neutral or any chaotic"],
    [/^thief/, (a) => has("neutral")(a) || has("evil")(a), "any neutral or evil"],
    [/^warlock/, (a) => has("chaotic")(a), "any chaotic"],
    [/^elf, magi/, (a) => a === "Neutral Good" || has("chaotic")(a), "neutral good or any chaotic"],
    [/^gnome, primeval/, (a) => a === "Neutral", "neutral"],
  ];
  const found = rules.find(([pattern]) => pattern.test(name));
  return found ? { allowed: ALIGNMENTS.filter(found[1]), rule: found[2] } : { allowed: ALIGNMENTS, rule: "any" };
}

export const num = (value: unknown) => (Number.isFinite(Number(value)) ? Number(value) : 0);
export const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
export const plain = (html: unknown) => plainHtml(html);
export const sourceOf = (row: Row) => /@(.+)$/.exec(String(row.fgPath ?? ""))?.[1]?.replace(/^SC C&C /, "C&C ") ?? "Campaign";
export const artKey = (name: string) => name.replace(/\(.*?\)/g, "").toLowerCase().replace(/[^a-z]/g, "");
export const copper = (cp: number) => {
  const gp = Math.floor(cp / 100);
  const sp = Math.floor((cp % 100) / 10);
  const c = cp % 10;
  return [gp ? `${gp} gp` : "", sp ? `${sp} sp` : "", c ? `${c} cp` : ""].filter(Boolean).join(" ") || "0 cp";
};

// A race class of the Adventurer's Backpack ("Dwarf, Iron Born") is only for its race.
export const RACE_CLASS = /^(dwarf|elf|gnome|halfling)\b/i;
export const PEOPLE: Record<string, string> = { dwarf: "dwarves", elf: "elves", gnome: "gnomes", halfling: "halflings" };

export const CATEGORIES = [
  ["all", "Everything"],
  ["weapon", "Weapons"],
  ["armor", "Armor, shields and helms"],
  ["gear", "Adventuring gear"],
  ["clothing", "Clothing"],
  ["provisions", "Provisions"],
  ["transport", "Transport and tack"],
] as const;
export function categoryOf(item: Row): string {
  const type = String(item.type ?? "").toLowerCase();
  const subtype = String(item.subtype ?? "").toLowerCase();
  if (type === "weapon") return "weapon";
  if (type === "armor" || subtype === "shield" || subtype === "helm") return "armor";
  if (subtype.includes("cloth")) return "clothing";
  if (subtype.includes("provision") || subtype.includes("food")) return "provisions";
  if (subtype.includes("transport") || subtype.includes("tack") || subtype.includes("mount")) return "transport";
  return "gear";
}
export const CATEGORY_ORDER = ["armor", "weapon", "gear", "clothing", "provisions", "transport"];

// Open or closed on every page at once, as FG's.
const instructions = (() => {
  let open = (() => {
    try {
      return window.localStorage.getItem("kraken-wizard-instructions") !== "closed";
    } catch {
      return true;
    }
  })();
  const listeners = new Set<() => void>();
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    get: () => open,
    toggle() {
      open = !open;
      try {
        window.localStorage.setItem("kraken-wizard-instructions", open ? "open" : "closed");
      } catch {
        /* this screen only */
      }
      for (const listener of listeners) listener();
    },
  };
})();

export function Instructions({ page }: { page: Page }) {
  const open = useSyncExternalStore(instructions.subscribe, instructions.get);
  return (
    <section className="ccw-instructions">
      <button type="button" className="ccw-plate" aria-expanded={open} onClick={instructions.toggle}>
        Instructions <span aria-hidden>{open ? "−" : "+"}</span>
      </button>
      {open ? (
        <div className="ccw-lore">
          {LORE[page].map((text, index) => (
            <p key={index}>{text}</p>
          ))}
          <ol>
            {STEPS[page].map((text, index) => (
              <li key={index}>{text}</li>
            ))}
          </ol>
        </div>
      ) : null}
    </section>
  );
}

export function Plate({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="ccw-plate">
      {action}
      <span>{children}</span>
    </div>
  );
}

// A card that opens to its text (a race trait, a class ability).
export function Card({ title, text }: { title: string; text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={open ? "ccw-card open" : "ccw-card"}>
      <button type="button" className="ccw-card-title" disabled={!text} onClick={() => setOpen(!open)} aria-expanded={open}>
        <b>{title}</b> {text ? <span aria-hidden>{open ? "−" : "+"}</span> : null}
      </button>
      {open ? <p className="ccw-card-text">{text}</p> : null}
    </div>
  );
}

// A list to choose from: a Source and Name filter, a row per record with +
// to choose it and its name to read it.
export function PickList({ rows, chosen, onPick, blockedWhy, kind }: { rows: Row[]; chosen: string; onPick: (row: Row) => void; blockedWhy?: (row: Row) => string | null; kind: string }) {
  const [source, setSource] = useState("(all)");
  const [name, setName] = useState("");
  const [reading, setReading] = useState("");
  const sources = ["(all)", ...[...new Set(rows.map(sourceOf))].sort()];
  const shown = rows.filter((row) => (source === "(all)" || sourceOf(row) === source) && String(row.name).toLowerCase().includes(name.toLowerCase()));
  return (
    <div className="ccw-picklist">
      <div className="ccw-filter">
        <label>
          Source
          <select value={source} onChange={(event) => setSource(event.target.value)} aria-label={`${kind} source`}>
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
      {shown.map((row) => {
        const why = blockedWhy?.(row) ?? null;
        const id = String(row.name);
        return (
          <div key={String(row.fgPath ?? id)} className={why ? "ccw-pick blocked" : chosen === id ? "ccw-pick on" : "ccw-pick"}>
            <button type="button" className="ccw-add" disabled={Boolean(why)} title={why ?? "Choose"} aria-label={`Choose ${id}`} onClick={() => onPick(row)} {...{ [`data-${kind}`]: id }}>
              +
            </button>
            <button type="button" className="ccw-pick-name" title="Read it" onClick={() => setReading(reading === id ? "" : id)}>
              {id}
              {why ? <small> - {why}</small> : null}
            </button>
            <span className="ccw-pick-source">{sourceOf(row)}</span>
            {reading === id ? <p className="ccw-reading">{plain(row.text) || "No text."}</p> : null}
          </div>
        );
      })}
      {shown.length === 0 ? <p className="hint">Nothing matches.</p> : null}
    </div>
  );
}
