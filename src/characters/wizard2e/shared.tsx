import { useEffect, useState } from "react";
import type { RollResult, Session } from "../../session/useSession";
import { WizardPlate as Plate } from "../../core/wizard/RailFrame";
import { GM } from "../../ui/gmTitle";

// The AD&D 2E character wizard: Kraken's FG extension KrakenCharWizard2E in
// Kraken, tab for tab. Abilities (the PHB's Methods I to VI, as the GM
// allows them; 18/xx Strength), Race (PHB Table 7's ranges), Class (the
// race's classes the scores allow; starting level to the race's limit;
// multi-class for demihumans, dual-class for humans), Kit (the books' kits
// for this race and class, or none), Alignment (the class's), Equipment
// (starting wealth by class group, a shop of what the class may use),
// Equipment (starting wealth by class group, a shop of what the class may use),
// Weapons (weapon slots & specialization), Nonweapon (nonweapon proficiency slots),
// Languages (racial & Intelligence bonus languages), Spells (a caster's picks
// per spell level), Commit (name and details, then the host builds the sheet).
// Every roll is the host's, in the chat.
export type Row = Record<string, unknown>;
export const PAGES = ["abilities", "race", "class", "kit", "alignment", "equipment", "weapons", "nonweapon", "languages", "spells", "commit"] as const;
export type Page = (typeof PAGES)[number];
export const PAGE_LABEL: Record<Page, string> = { abilities: "Abilities", race: "Race", class: "Class", kit: "Kit", alignment: "Alignment", equipment: "Equipment", weapons: "Weapons", nonweapon: "Nonweapon", languages: "Languages", spells: "Spells", commit: "Commit" };
export const SHORT: Record<string, string> = { strength: "STR", dexterity: "DEX", constitution: "CON", intelligence: "INT", wisdom: "WIS", charisma: "CHA" };
export const titled = (word: string) => (word ? word[0].toUpperCase() + word.slice(1) : word);
export const num = (value: unknown) => (Number.isFinite(Number(value)) ? Number(value) : 0);
export const rows = (node: unknown): [string, Row][] => Object.entries(node && typeof node === "object" ? (node as Record<string, Row>) : {}).filter(([, row]) => row && typeof row === "object");
export const plain = (html: unknown) =>
  String(html ?? "")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
export const LORE: Record<Page, string> = {
  get abilities() { return GM("Roll your six ability scores with one of the methods your GM allows. A Strength of 18 rolls its exceptional percentage (it counts for a warrior)."); },
  race: "Choose your race. Races your scores do not allow (PHB Table 7) are not listed; the race's adjustments are added to your scores.",
  class: "Choose your class: those your race may take and your scores allow. Set your starting level (up to your race's limit), and a multi-class (demihumans) or dual-class (humans) if the class type offers one.",
  kit: "A kit from your books, for your race and class, or No Kit.",
  alignment: "Choose your alignment: your class may limit it.",
  equipment: "Roll your starting wealth (by your class group) and buy your gear: the shop lists what your class may use and you can still afford.",
  weapons: "Spend your weapon proficiency slots (single-class fighters may specialize in a weapon).",
  nonweapon: "Spend your nonweapon proficiency slots from the General and class proficiency groups.",
  languages: "Review your racial languages and choose any extra languages your Intelligence allows.",
  spells: "Choose the spells you start with: as many of each spell level as your class and level give.",
  commit: "Name your character and fill in the details (each can be rolled), then create the character.",
};

export const diceOf = (roll: RollResult) => roll.terms.flatMap((term) => (term.kind === "dice" ? term.rolls : []));

// The extension's own words and picture for a race, class or alignment (its
// bio_charwizard2e.lua, run by the host: electron/extLua.cjs), as FG's page
// shows them: the portrait beside the first block, the rest below.
export const EXT = "KrakenCharWizard2E";
export function Lore({ session, title, top, below, image, args }: { session: Session; title: string; top: string; below?: string; image?: string; args: unknown[] }) {
  const [lore, setLore] = useState<{ top: string; below: string; picture: string }>({ top: "", below: "", picture: "" });
  const key = JSON.stringify(args);
  useEffect(() => {
    let live = true;
    void Promise.all([session.wizardText(EXT, top, args), below ? session.wizardText(EXT, below, args) : Promise.resolve({ values: [], files: [] }), image ? session.wizardText(EXT, image, args) : Promise.resolve({ values: [], files: [] })]).then(([a, b, c]) => {
      if (live) setLore({ top: a.values[0] ?? "", below: b.values[0] ?? "", picture: c.files[0] ? session.wizardArtUrl(EXT, c.files[0]) : "" });
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, top, below, image]);
  if (!lore.top && !lore.below) return null;
  return (
    <div className="ccw-lore" data-lore={title}>
      <Plate>{title}</Plate>
      {lore.picture ? <img className="ccw-lore-picture" src={lore.picture} alt="" /> : null}
      {lore.top ? <p className="ccw-lore-text">{lore.top}</p> : null}
      {lore.below ? <p className="ccw-lore-text ccw-lore-below">{lore.below}</p> : null}
    </div>
  );
}

// Each page's art, faint behind it (the extension's graphics).
export const PAGE_ART: Record<string, string> = { abilities: "abilities_art.png", race: "race_art.png", class: "class_art.png", kit: "kit_art.png", alignment: "alignment_art.png", equipment: "equipment_art.png", weapons: "proficiencies_art.png", nonweapon: "proficiencies_art.png", languages: "proficiencies_art.png", spells: "class_art.png", commit: "commit_art.png" };

export type Kit = { name: string; book: string; data: Row };
export type CartRow = { name: string; cp: number; count: number };
export type Spell = { name: string; level: number; caster: string };
