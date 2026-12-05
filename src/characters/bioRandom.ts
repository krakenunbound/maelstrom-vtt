// Fantasy character bio & detail randomizer shared across Character Creation Wizards.
// Produces binary gender (Male / Female), race- & gender-appropriate names, alignment,
// deity, age, height, weight, and a concise appearance line for quick character creation.

export const BINARY_GENDERS = ["Male", "Female"] as const;
export type BinaryGender = (typeof BINARY_GENDERS)[number];

const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];
const randInt = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1));

function raceKey(race: string): "dwarf" | "elf" | "gnome" | "halfling" | "halforc" | "halfelf" | "human" {
  const s = String(race ?? "").toLowerCase().replace(/[^a-z]/g, "");
  if (s.includes("dwarf")) return "dwarf";
  if (s.includes("halfelf")) return "halfelf";
  if (s.includes("halforc") || s.includes("orc")) return "halforc";
  if (s.includes("halfling") || s.includes("hobbit")) return "halfling";
  if (s.includes("gnome")) return "gnome";
  if (s.includes("elf")) return "elf";
  return "human";
}

const NAMES: Record<ReturnType<typeof raceKey>, { Male: string[]; Female: string[]; surnames: string[] }> = {
  dwarf: {
    Male: ["Brom", "Thorek", "Dain", "Borin", "Krag", "Orin", "Gimli", "Tordek", "Rurik", "Barendd", "Fargrim", "Ulfgar"],
    Female: ["Helga", "Brynja", "Astrid", "Kathra", "Diesa", "Eldeth", "Gunnloda", "Liftrasa", "Torbera", "Vistra", "Hlin", "Sannl"],
    surnames: ["Ironhammer", "Stonefist", "Deepdelver", "Copperbeard", "Anvilborn", "Granitehelm", "Frostbeard", "Fireforge", "Goldvein", "Oakenshield"],
  },
  elf: {
    Male: ["Aelar", "Aramil", "Erevan", "Galinndan", "Hadarai", "Ivellios", "Laucian", "Paelias", "Quarion", "Soveliss", "Thamior", "Varis"],
    Female: ["Elara", "Althaea", "Caelynn", "Enna", "Felosial", "Lia", "Mialee", "Naivara", "Quelenna", "Sariel", "Thia", "Valanthe"],
    surnames: ["Moonwhisper", "Starweaver", "Silverleaf", "Amastacia", "Galanodel", "Holimion", "Liadon", "Nailo", "Siannodel", "Xiloscient"],
  },
  gnome: {
    Male: ["Alston", "Boddynock", "Brocc", "Dimble", "Fonkin", "Gimble", "Jebeddo", "Namfoodle", "Orryn", "Roondar", "Seebo", "Zook"],
    Female: ["Bimpnottin", "Breena", "Caramip", "Donella", "Ellyjobell", "Lilli", "Loopmottin", "Nissa", "Oda", "Orla", "Shamil", "Tana"],
    surnames: ["Beren", "Daergel", "Folkor", "Garrick", "Nackle", "Murnig", "Ningel", "Raulnor", "Scheppen", "Timbers", "Turen"],
  },
  halfling: {
    Male: ["Finn", "Alton", "Ander", "Cade", "Corrin", "Eldon", "Garret", "Lyle", "Milo", "Osborn", "Perrin", "Roscoe"],
    Female: ["Bree", "Callie", "Cora", "Euphemia", "Jillian", "Kithri", "Lavinia", "Lidda", "Merla", "Nedda", "Paela", "Verna"],
    surnames: ["Bramblefoot", "Brushgather", "Goodbarrel", "Greenbottle", "High-Hill", "Hilltopple", "Leagallow", "Tealeaf", "Thorngage", "Underbough"],
  },
  halforc: {
    Male: ["Dench", "Feng", "Gell", "Henk", "Holg", "Imsh", "Keth", "Krusk", "Mhurren", "Ront", "Shump", "Thokk"],
    Female: ["Baggi", "Emen", "Engong", "Kansif", "Myev", "Neega", "Ovak", "Ownka", "Shautha", "Sutha", "Vola", "Yevelda"],
    surnames: ["Ironjaw", "Bloodtusk", "Skullcleaver", "Ashenhide", "Grimfang", "Stonebreaker", "Redscar", "Duskwalker", "Stormfist", "Wargborn"],
  },
  halfelf: {
    Male: ["Corvus", "Dorian", "Kaelen", "Lucian", "Rowan", "Soren", "Theren", "Valen", "Aiden", "Caelum", "Gideon", "Julian"],
    Female: ["Aria", "Bryn", "Celeste", "Elena", "Freya", "Lyra", "Mira", "Nadia", "Selene", "Talia", "Valeria", "Yara"],
    surnames: ["Dawnstrider", "Hawthorne", "Ravencrest", "Silverwind", "Thornwood", "Ashford", "Brightwood", "Crestfall", "Mistwalker", "Windrunner"],
  },
  human: {
    Male: ["Aldric", "Bram", "Cedric", "Darius", "Edmund", "Gareth", "Hector", "Marcus", "Nanoc", "Roland", "Titus", "Vance"],
    Female: ["Sera", "Alana", "Beatrice", "Clara", "Elise", "Gwendolyn", "Helena", "Isolde", "Lydia", "Maren", "Rosalind", "Valerie"],
    surnames: ["Dawnlight", "Blackwood", "Cromwell", "Dunmore", "Fairfax", "Greystone", "Hawkins", "Kestrel", "Mercer", "Vane", "Warden", "Sterling"],
  },
};

const DEITIES: Record<"good" | "neutral" | "evil", string[]> = {
  good: ["St. Luther", "Corthain", "Toth", "Wenafar", "Narrah", "Lareth", "Ehlonna", "Heironeous", "Pelor", "Moradin"],
  neutral: ["Fharlanghn", "Obad-Hai", "Boccob", "Olidammara", "Cunngar", "Drel", "Mordius", "Nulak-Kiz-Din"],
  evil: ["Unklar", "Hextor", "Nerull", "Erythnul", "Gruumsh", "Vecna", "Tiamat", "Lolth"],
};

const PHYSIQUE: Record<ReturnType<typeof raceKey>, { age: [number, number]; heightIn: [number, number]; weightLb: [number, number] }> = {
  dwarf: { age: [45, 125], heightIn: [49, 56], weightLb: [135, 195] },
  elf: { age: [110, 240], heightIn: [61, 70], weightLb: [95, 145] },
  gnome: { age: [40, 110], heightIn: [36, 44], weightLb: [38, 52] },
  halfling: { age: [22, 55], heightIn: [34, 41], weightLb: [35, 52] },
  halforc: { age: [15, 30], heightIn: [68, 79], weightLb: [185, 275] },
  halfelf: { age: [20, 48], heightIn: [62, 72], weightLb: [115, 185] },
  human: { age: [17, 36], heightIn: [62, 75], weightLb: [115, 225] },
};

const HAIR = ["raven-black", "chestnut brown", "copper-red", "golden blonde", "ash-blonde", "iron-grey", "auburn", "silver-streaked"];
const EYES = ["storm-grey", "emerald green", "deep hazel", "amber", "steel-blue", "dark brown", "pale blue", "warm brown"];
const BUILDS = ["wiry", "broad-shouldered", "lithe", "stocky", "tall and lean", "sturdy", "compact and nimble", "weathered"];
const TRAITS = [
  "a faint scar across the eyebrow",
  "calloused hands and steady gaze",
  "a silver signet ring on the left hand",
  "a travel-worn cloak clasped with brass",
  "quick, watchful eyes",
  "braided locks tucked behind one ear",
  "sun-bronzed skin from years on the road",
  "a crooked, disarming grin",
];

const formatHeight = (inches: number) => `${Math.floor(inches / 12)}'${inches % 12}"`;

export function randomGender(): BinaryGender {
  return Math.random() < 0.5 ? "Male" : "Female";
}

export function randomName(race: string, gender: string): string {
  const pool = NAMES[raceKey(race)];
  const g: BinaryGender = gender === "Female" ? "Female" : gender === "Male" ? "Male" : randomGender();
  return `${pick(pool[g])} ${pick(pool.surnames)}`;
}

export function randomDeity(alignment = ""): string {
  const s = alignment.toLowerCase();
  if (s.includes("good")) return pick(DEITIES.good);
  if (s.includes("evil")) return pick(DEITIES.evil);
  return pick(DEITIES.neutral);
}

export function randomPhysique(race: string, gender: string): { age: string; height: string; weight: string } {
  const spec = PHYSIQUE[raceKey(race)];
  const female = gender === "Female";
  const hMin = female ? Math.max(30, spec.heightIn[0] - 2) : spec.heightIn[0];
  const hMax = female ? Math.max(hMin + 2, spec.heightIn[1] - 3) : spec.heightIn[1];
  const wMin = female ? Math.max(30, Math.round(spec.weightLb[0] * 0.85)) : spec.weightLb[0];
  const wMax = female ? Math.max(wMin + 5, Math.round(spec.weightLb[1] * 0.88)) : spec.weightLb[1];
  return {
    age: String(randInt(spec.age[0], spec.age[1])),
    height: formatHeight(randInt(hMin, hMax)),
    weight: `${randInt(wMin, wMax)} lb`,
  };
}

export function randomAppearance(): string {
  const build = pick(BUILDS);
  return `${build[0].toUpperCase()}${build.slice(1)}, with ${pick(HAIR)} hair, ${pick(EYES)} eyes, and ${pick(TRAITS)}.`;
}

export function randomizeBio(options: { race?: string; gender?: string; allowedAlignments?: readonly string[] }): {
  name: string;
  alignment: string;
  deity: string;
  gender: BinaryGender;
  age: string;
  height: string;
  weight: string;
  appearance: string;
} {
  const gender: BinaryGender = options.gender === "Male" || options.gender === "Female" ? options.gender : randomGender();
  const race = options.race ?? "Human";
  const alignments = options.allowedAlignments?.length ? options.allowedAlignments : ["Lawful Good", "Neutral Good", "Chaotic Good", "Lawful Neutral", "Neutral", "Chaotic Neutral"];
  const alignment = pick(alignments);
  const physique = randomPhysique(race, gender);
  return {
    name: randomName(race, gender),
    alignment,
    deity: randomDeity(alignment),
    gender,
    ...physique,
    appearance: randomAppearance(),
  };
}
