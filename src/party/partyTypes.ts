export type PartyMember = {
  id: string;
  name: string;
  owner: string;
  portrait: string | null;
  race: string;
  classes: string;
  level: number;
  hp: number;
  wounds: number;
  ac: number;
  exp: number;
  expnext: number;
  /** FG's party sheet: abilities with their bonuses, Hit Dice left, passive Perception and senses (the games that have them). */
  abilities?: { key: string; score: number; bonus: number }[];
  saves?: { key: string; stat: string; bonus: number; prof?: boolean }[];
  passives?: { perc?: number; ins?: number; inv?: number };
  hitdice?: { die: string; total: number; used: number };
  passive?: number;
  senses?: string[];
  // FG's Defenses column: resistances, immunities and the like.
  defenses?: string;
  /** Cairn: its attributes, slots, Fatigue, state, Scars and Growth (no experience). */
  cairn?: { str: number; dex: number; wil: number; fatigue: number; slots: number; status: string; scars: string[]; growth: string[] };
  /** Fate: fate points and refresh, the high concept and trouble, consequences, milestones (no experience or coin). */
  fate?: { game: string; fatepoints: number; refresh: number; highconcept: string; trouble: string; status: string; consequences: string[]; milestones: string[]; skillpoints: number };
  coins: { name: string; amount: number }[];
  /** Forged in the Dark: the playbook, stress and trauma, harm, xp, stash. */
  forged?: { playbook: string; alias: string; stress: number; stressmax: number; traumas: string[]; harm: string[]; xp: Record<string, number>; stash: number; status: string };
  /** Ironsworn / Starforged: health, spirit, supply, momentum (no AC/XP). */
  ironsworn?: { health: number; spirit: number; supply: number; momentum: number };
  /** Traveller (MgT2): armour and UPP (no AC/XP). */
  traveller?: { armour: number; upp: string; careers: string };
  /** Custom ruleset pack: declarative party.columns values. */
  customCols?: { label: string; value: string; color?: string }[];
};
type Entry = { name: string; xp: number; awarded?: number };

export type PartyView = {
  members: PartyMember[];
  inventory: { name: string; count: number; carriedBy: Record<string, number> }[];
  // Off for a player when the GM hides the members' details (FG's PSMN) or what they carry (PSIN).
  details?: boolean;
  carried?: boolean;
  parcel: { coins: Record<string, number>; items: Record<string, { name: string; count: number; assign?: string; identified?: number; item?: { isidentified?: unknown; cost?: string; nonid_name?: string } | null }> };
  // The party's name and its token for big maps (an art id), the GM's to choose.
  name?: string;
  token?: string;
  // The stash the players trade through: put in from a sheet, taken out onto a sheet.
  stash?: { id: string; name: string; count: number; from: string }[];
  quests: Record<string, Entry>;
  encounters: Record<string, Entry>;
  awards?: Record<string, Entry & { reason?: string; memberId?: string; memberName?: string }>;
  order: { marching: string[]; watches: Record<string, { name: string; members: string[] }>; formation: { facing: number; slots: { x: number; y: number; id: string }[] } };
};
