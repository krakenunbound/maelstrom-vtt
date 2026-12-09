// Apeira Astra: Xenobiology — Flora & Fauna of the Reach
// Alien plants, megafauna trees, exotic botanical hazards, and 18 playable
// Land, Sea, and Air/Void fauna with full Apeira Astra Combat Tracker stat
// blocks, circular map tokens, harvestable xenobotanical items, and bespoke
// local ComfyUI shareable handouts for every single entry!
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handout, ids, md, pictured, rich, slug } from "../lib/fg.mjs";
import { RULESET } from "./crew-handbook.mjs";

export const BOOK_NAME = "Apeira Astra Xenobiology Flora & Fauna";
const ART_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "art", "xenobiology");
const TOKENS_DIR = path.join(ART_DIR, "tokens");

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const imgLink = (label, title) => `<link class="imagewindow" recordname="image.${slug(title)}@${BOOK_NAME}"><b>Show to Players: </b>${esc(label)}</link>`;
const itemLink = (name) => `<link class="item" recordname="item.${slug(name)}@${BOOK_NAME}"><b>Harvested Specimen: </b>${esc(name)}</link>`;
const npcLink = (name) => `<link class="npc" recordname="npc.${slug(name)}@${BOOK_NAME}"><b>Creature Stat Block: </b>${esc(name)}</link>`;
const tableLink = (name) => `<link class="table" recordname="tables.${slug(name)}@${BOOK_NAME}"><b>Rollable Table: </b>${esc(name)}</link>`;
const withLinks = (markdown, links) => rich(`${md(markdown).__rich}<linklist>${links.join("")}</linklist>`);

// ============================================================================
// CHAPTERS 1–3: PLANTS, TREES & EXOTIC FLORA (14 Illustrated + Harvestable Items!)
// ============================================================================
const FLORA_DEFS = [
  // Plants (6)
  {
    id: "flr-lumina-lotus",
    name: "Kethran Lumina-Lotus",
    group: "Alien Plants",
    biome: "Garden Wetlands & Mist Ponds",
    harvestCost: 350,
    harvestDc: "Science / Survival (Routine 6+)",
    summary: "Floating translucent sapphire lotus glowing warmly from within with golden medicinal pollen filaments. Beloved by frontier medics and Sylvanox herbalists across the Reach.",
    rules: "**Harvested Use (Lumina-Lotus Salve):** Pressing three fresh petals into a field poultice acts as a natural Trauma Stim, immediately restoring **1d6 Stamina** and granting **+1 DM** to poison recovery checks.",
  },
  {
    id: "flr-void-moss",
    name: "Vacuum Void-Moss",
    group: "Alien Plants",
    biome: "Sunlit Asteroids & Derelict Hulls",
    harvestCost: 500,
    harvestDc: "Science / Vacc Suit (Average 8+)",
    summary: "Remarkable extremophile metallic-violet lichen that anchors directly onto shadowed asteroid ice and abandoned station bulkheads, photosynthesizing starlight to crack water-ice into gaseous oxygen.",
    rules: "**Harvested Use (Void-Moss Breather Culture):** A living canister sealed inside a disabled compartment or shelter produces **1 extra unit of breathable O₂ per hour**—saving stranded crews from suffocation!",
  },
  {
    id: "flr-snap-orchids",
    name: "Virex Amber Snap-Pod",
    group: "Alien Plants",
    biome: "Humid Jungles & River Canopies",
    harvestCost: 600,
    harvestDc: "Survival / Science (Difficult 10+)",
    summary: "Carnivorous pitcher vine with ribbed crimson-and-amber jaws that snap shut on passing gliders and carelessly placed scout boots, secreting sweet-smelling paralytic acid.",
    rules: "**Hazard:** Brushing an active pod triggers an attack (**+2 vs Reflex 8+**, **2d6 acid** + **Grit 8+** or slowed for 2 rounds). **Harvested Use (Snap-Pod Antitoxin):** Distilled sap yields a potent antitoxin (+2 DM vs organic venoms) or paralytic dart coating.",
  },
  {
    id: "flr-cinder-reed",
    name: "Pyre-Reed Stalks",
    group: "Alien Plants",
    biome: "Volcanic Basalt Plains & Geothermal Vents",
    harvestCost: 220,
    harvestDc: "Survival (Routine 6+)",
    summary: "Slender copper-sheened silicon-fiber reeds thriving right beside active magma vents. Their glassy hollow stems remain cool to the touch even in blistering 400 °C volcanic gales.",
    rules: "**Harvested Use (Pyre-Reed Heat-Weave):** Woven reed bundles line vac-suits or camp shelters, granting **+4 Armour against fire, plasma splash, and extreme thermal hazards**.",
  },
  {
    id: "flr-whisper-fern",
    name: "Resonant Whisper-Fern",
    group: "Alien Plants",
    biome: "High-Magnetic Forests & Precursor Ruins",
    harvestCost: 450,
    harvestDc: "Science (Average 8+)",
    summary: "Silvery-teal fern whose geometric metallic leaf-veins chime softly whenever radio transmissions, cloaked drones, or psionic impulses pass within 30 metres.",
    rules: "**Harvested Use (Potted Whisper-Fern):** Kept on a ship's bridge or camp perimeter, grants **+2 DM** to Recon/Sensors checks to detect stealth drones, hidden transmitters, or psionic intrusion.",
  },
  {
    id: "flr-frost-kelp",
    name: "Abyssal Frost-Kelp",
    group: "Alien Plants",
    biome: "Sub-Glacial Ice-Moon Oceans",
    harvestCost: 700,
    harvestDc: "Survival / Diver (Average 8+)",
    summary: "Luminous golden sea-ribbons growing upside-down from the underside of planetary ice sheets, storing natural biological antifreeze inside glowing crystalline buoyancy bulbs.",
    rules: "**Harvested Use (Frost-Kelp Cryo-Gel):** Grants **+2 DM** to Medic checks reviving Low-Passage cryo-sleepers and protects exposed skin from cryogenic frostbite for 6 hours.",
  },

  // Trees (4)
  {
    id: "tre-crystal-banyan",
    name: "Prism-Bark Crystal Banyan",
    group: "Alien Trees & Megafauna Forests",
    biome: "Twilight Rainforests & Tidally Locked Worlds",
    harvestCost: 1200,
    harvestDc: "Science / Recon (Average 8+)",
    summary: "Towering 60-metre forest giants whose braided translucent quartz-and-amber trunks pipe high-canopy starlight down to dark forest floors in shimmering rainbow shafts.",
    rules: "**Harvested Use (Prism-Heart Crystal Sap):** Optical-grade solidified resin can replace a shattered laser focusing lens in the field (**Engineering Average 8+**) or fetch 1,200 cr per kilogram on Core worlds.",
  },
  {
    id: "tre-float-canopy",
    name: "Zephyr Balloon-Tree",
    group: "Alien Trees & Megafauna Forests",
    biome: "Dense-Atmosphere Canyons & Gas-Moon Valleys",
    harvestCost: 850,
    harvestDc: "Athletics / Survival (Difficult 10+)",
    summary: "Giant turquoise gas-sac canopies bobbing half a kilometre above misty valleys, tethered to canyon walls by thick braided vine-trunks that double as natural sky-bridges for arboreal fauna.",
    rules: "**Harvested Use (Zephyr Lift-Membrane):** Tough airtight bladder fabric patches torn vac-suits, inflates emergency high-altitude signal balloons, or cushions orbital drops.",
  },
  {
    id: "tre-iron-baobab",
    name: "Ferro-Iron Baobab",
    group: "Alien Trees & Megafauna Forests",
    biome: "High-Gravity Red Mesas & Iron-Rich Worlds",
    harvestCost: 900,
    harvestDc: "Engineering / Mining (Average 8+)",
    summary: "Squat colossal trees evolving under 1.8G gravity that draw dissolved iron straight from volcanic soil, sheathing their trunks in dark-bronze metallic plates hard enough to deflect rifle fire.",
    rules: "**Tactical Terrain:** Provides **Hard Cover (+8 Armour)** in firefights; hollow ancient baobabs often house entire frontier trading posts. **Harvested Bark:** Yields durable zero-cost makeshift armour plates.",
  },
  {
    id: "tre-spore-spire",
    name: "Mycelial Spore-Spire",
    group: "Alien Trees & Megafauna Forests",
    biome: "Humid Twilight Swamps & Cavern Worlds",
    harvestCost: 650,
    harvestDc: "Science / Survival (Difficult 10+)",
    summary: "Cathedral-tall tiered fungal towers crowned with glowing magenta-and-gold gill umbrellas. At moonrise, synchronized spires release shimmering curtains of mildly narcotic golden pollen.",
    rules: "**Hazard:** Breathing raw spore clouds without a respirator requires **Grit (Average 8+)** or suffer **-2 DM** from vivid euphoria for 1 hour. **Harvested Spores:** Prized by Aelari perfumers and neuro-chemists.",
  },

  // Exotic Flora (4)
  {
    id: "exo-grav-blossom",
    name: "Null-Grav Star-Blossom",
    group: "Exotic Flora & Botanical Hazards",
    biome: "Orbital Conservatories & Zero-G Habitats",
    harvestCost: 1100,
    harvestDc: "Science (Average 8+)",
    summary: "Bred aboard Concordia and Aelari ring-gardens, this floating silver-ribbon orchid suspends luminous spheres of sweet nectar in microgravity around its glowing violet core.",
    rules: "**Harvested Use (Star-Blossom Nectar):** Drinking a vial instantly cures zero-G disorientation and grants **+2 DM** on Zero-G / Vacc Suit agility rolls for 8 hours!",
  },
  {
    id: "exo-razor-bramble",
    name: "Mono-Thorn Bramble",
    group: "Exotic Flora & Botanical Hazards",
    biome: "Arid Twin-Sun Deserts & Frontier Badlands",
    harvestCost: 400,
    harvestDc: "Survival (Difficult 10+)",
    summary: "Jet-black carbon-filament desert scrub bearing microscopic serrated obsidian spines evolved to snag migrating grazers—and notorious for slicing straight through standard pressure-suit leggings.",
    rules: "**Hazard:** Crossing at full speed forces **Athletics / Reflex (Average 8+)** or suffer **2d6 slashing** and a **Vac-Suit Seal Tear**! **Harvested Spines:** Fashioned into AP-2 frontier survival blades.",
  },
  {
    id: "exo-mimic-lichen",
    name: "Chameleon Hull-Lichen",
    group: "Exotic Flora & Botanical Hazards",
    biome: "Jungle Starports & Derelict Crash Sites",
    harvestCost: 950,
    harvestDc: "Recon / Science (Difficult 10+)",
    summary: "Intelligent-seeming chromatophore moss that copies the exact colour, rivet pattern, and thermal warmth of whatever metal or stone it grows across—turning whole crashed shuttles invisible overnight.",
    rules: "**Harvested Use (Living Camo-Tarp):** Draped over a parked rover, cache, or sniper blind, imposes a **-3 DM** penalty on visual and thermal Recon checks to spot it!",
  },
  {
    id: "exo-chrono-bloom",
    name: "Orris Phase-Orchid",
    group: "Exotic Flora & Botanical Hazards",
    biome: "Ancient Orris Dial-Gate Pedestals",
    harvestCost: 2500,
    harvestDc: "Science (Formidable 12+)",
    summary: "Luminous golden orchid found exclusively within ten metres of active Precursor Orris Dial-Gates. Its petals subtly shimmer with temporal starlight and close backwards whenever a wormhole locks.",
    rules: "**Harvested Use (Phase-Petal Catalyst):** Consuming or distilling a single petal lets a character **reroll one failed Astrogation, Science, or Initiative check** once per session (1 use per petal)!",
  },
];

// ============================================================================
// CHAPTERS 4–6: LAND, SEA & AIR/VOID FAUNA (18 Playable Combat Tracker NPCs!)
// ============================================================================
const STATS = ["brawn", "reflex", "grit", "intellect", "training", "presence"];

const FAUNA_DEFS = [
  // --- Land Fauna (6) ---
  {
    id: "fna-land-stalker",
    name: "Dune-Shadow Six-Limbed Stalker",
    group: "Land Fauna",
    biome: "Arid Desert Mesas & Red Canyons",
    scores: [10, 12, 9, 4, 2, 5],
    stamina: 28,
    armour: 4,
    skills: "Stealth 3, Athletics 2, Melee 2, Recon 2",
    actions: [
      { name: "Obsidian Claw Rake", desc: "Melee +4 (2d6+3 slashing, AP 1). If attacking from stealth, gains a Boon (+1 extra die)." },
      { name: "Pounce Pin", desc: "Athletics +4 vs target Reflex; on hit, target is knocked prone beneath its six limbs." },
    ],
    traits: [
      ["Thermal Pit-Senses", "Sees warm-blooded prey in pitch darkness and sandstorms up to 60 m."],
      ["Pack Flanker", "Gains +1 DM to attacks for each allied Stalker within 5 m of the prey."],
    ],
    summary: "Sleek matte-obsidian six-limbed desert ambush predator whose thermal slit-eyes lock onto travellers crossing canyon passes at twilight.",
  },
  {
    id: "fna-land-goliath",
    name: "Obsidian Shell-Goliath",
    group: "Land Fauna",
    biome: "High-Gravity Plains & Frontier Highlands",
    scores: [16, 5, 15, 3, 2, 6],
    stamina: 56,
    armour: 9,
    skills: "Athletics 2, Melee 2, Survival 2",
    actions: [
      { name: "Shovel-Tusk Sweep", desc: "Melee +4 (4d6+2 impact, knocks targets back 4 m and prone on Grit 8+ fail)." },
      { name: "Thunder Trample", desc: "Moves up to 12 m in a straight line; every creature in path suffers 4d6+4 impact (Reflex 10+ halves)." },
    ],
    traits: [
      ["Armoured Titan", "Heavy layered slate-and-ochre carapace grants Armour 9; ignores small-arms knockback."],
      ["Domesticated Beast of Burden", "Calm unless provoked; frontier settlers harness Goliaths to haul 8-ton cargo sleds!"],
    ],
    summary: "Monumental six-legged armoured herbivore standing four metres at the shoulder. Peaceful grazers by nature, unstoppable living bulldozers when spooked by gunshots.",
  },
  {
    id: "fna-land-strider",
    name: "Kethran Canopy Strider",
    group: "Land Fauna",
    biome: "Garden Rainforests & Root-Bridges",
    scores: [8, 12, 8, 5, 3, 7],
    stamina: 22,
    armour: 2,
    skills: "Athletics 3, Recon 2, Melee 1, Stealth 2",
    actions: [
      { name: "Talon Kick", desc: "Melee +3 (2d6+1 piercing) followed by a free 6 m leap or glide away." },
      { name: "Harmonic Alarm Call", desc: "Melodic chorus alerts all nearby Striders (and bonded Kethran rangers) within 300 m." },
    ],
    traits: [
      ["Gliding Flanks", "Can leap and glide up to 40 m between forest branches without taking fall damage."],
      ["Swift Mount", "Tamed by Kethran scouts as fast, silent jungle mounts (sprints 18 m/round)."],
    ],
    summary: "Iridescent teal-and-gold feathered bipedal runner capable of sprinting across mossy roots and gliding effortlessly across jungle ravines.",
  },
  {
    id: "fna-land-burrower",
    name: "Basalt Maw-Worm",
    group: "Land Fauna",
    biome: "Volcanic Wastes & Deep Mineral Basins",
    scores: [15, 7, 14, 2, 1, 3],
    stamina: 52,
    armour: 8,
    skills: "Melee 3, Stealth 2 (Underground), Survival 3",
    actions: [
      { name: "Magma-Heated Mandibles", desc: "Melee +5 (4d6+3 piercing + thermal, AP 2); on Effect 4+, grapples target!" },
      { name: "Seismic Eruption", desc: "Bursts out beneath a vehicle or squad: 3d6 impact in 4 m radius + Reflex 8+ or knocked prone." },
    ],
    traits: [
      ["Tremorsense 80 m", "Detects heavy footsteps, mining drills, and idling rovers through solid basalt."],
      ["Thermal Hide", "Immune to fire and volcanic heat; vulnerable (+1d6) to cryogenic or cryo-foam attacks."],
    ],
    summary: "Ten-metre segmented subterranean terror wrapped in overlapping obsidian rings that hunts mining crawlers by their engine vibrations.",
  },
  {
    id: "fna-land-frostbear",
    name: "Glacier White-Crest Ursid",
    group: "Land Fauna",
    biome: "Ice-Moon Tundras & Glacial Ridges",
    scores: [14, 8, 13, 4, 2, 6],
    stamina: 44,
    armour: 6,
    skills: "Melee 3, Athletics 2, Stealth 2 (Snow), Recon 2",
    actions: [
      { name: "Rending Maul", desc: "Melee +5 (3d6+3 slashing); on Effect 3+, slashes vac-suit seals unless Armour 8+!" },
      { name: "Ice-Crest Charge", desc: "Charges up to 14 m, slamming into target for 3d6+4 impact." },
    ],
    traits: [
      ["Six-Eyed Snow Camouflage", "Pearlescent thermal fur hides its heat signature (-2 DM to infrared scanners in blizzards)."],
      ["Cryo-Adapted", "Completely immune to sub-zero cold and vacuum chill."],
    ],
    summary: "Massive six-eyed apex predator of frozen frontier moons, cloaked in radar-muting white thermal fur and ice-blue bony shoulder crests.",
  },
  {
    id: "fna-land-symbiote",
    name: "Crystalline Hive-Hound",
    group: "Land Fauna",
    biome: "Precursor Ruins & Quartz Badlands",
    scores: [9, 11, 9, 5, 2, 4],
    stamina: 24,
    armour: 5,
    skills: "Melee 2, Recon 3, Athletics 2, Stealth 2",
    actions: [
      { name: "Quartz Bite", desc: "Melee +4 (2d6+2 piercing, AP 1)." },
      { name: "Ultrasonic Throat-Pulse", desc: "Cone 10 m: targets roll Grit (8+) or suffer 1d6 sonic shock and -2 DM next turn." },
    ],
    traits: [
      ["Refractive Chitin", "Smoky-quartz armour plates reflect +3 extra Armour specifically against Laser weapons!"],
      ["Hive Link", "Cannot be surprised while another Hive-Hound is within 50 m."],
    ],
    summary: "Faceted crystal-armoured pack scavenger that nests inside ancient ruins and disorients explorers with glowing cyan ultrasonic barks.",
  },

  // --- Sea Fauna (6) ---
  {
    id: "fna-sea-leviathan",
    name: "Pelagic Glow-Leviathan",
    group: "Sea & Ocean Fauna",
    biome: "Deep Ocean Worlds & Abyssal Trenches",
    scores: [18, 6, 16, 7, 3, 10],
    stamina: 75,
    armour: 6,
    skills: "Athletics 3, Recon 3, Survival 3",
    actions: [
      { name: "Tail-Fluke Surge", desc: "Melee +4 (4d6 impact across 8 m wake; pushes boats and divers 10 m back)." },
      { name: "Sonar Beacon Song", desc: "Deep harmonic pulse clears dark water navigation (+2 DM to submersible sensors for 1 hour)." },
    ],
    traits: [
      ["Gentle Giant", "Peaceful filter-feeder; often escorts lost submersibles away from abyssal hazards if treated kindly."],
      ["Constellation Bioluminescence", "Illuminates 60 m of pitch-black ocean in serene turquoise starlight."],
    ],
    summary: "Bus-sized indigo ocean whale adorned with flowing constellations of turquoise light—revered by ocean-world pilots as living lighthouses.",
  },
  {
    id: "fna-sea-kraken",
    name: "Abyssal Reef-Lasher",
    group: "Sea & Ocean Fauna",
    biome: "Sunken Ruins & Deep Hydro-Rigs",
    scores: [13, 10, 12, 6, 2, 4],
    stamina: 40,
    armour: 4,
    skills: "Melee 3, Stealth 3 (Underwater), Athletics 3",
    actions: [
      { name: "Shock-Barbed Tentacle", desc: "Melee +5 (Reach 6 m, 2d6+2 impact + 1d6 bio-electric shock; grapples on Effect 2+)." },
      { name: "Crushing Beak", desc: "Against grappled target: 3d6+3 piercing (AP 2 — cracks dive helmets and sub viewports!)." },
    ],
    traits: [
      ["Bio-Electric Ink Cloud", "Once per encounter, releases an ionized ink burst (6 m radius) blinding optics and jamming sonar for 2 rounds."],
      ["Eight Arms", "May grapple up to two separate targets simultaneously."],
    ],
    summary: "Cunning crimson-and-obsidian giant cephalopod haunting sunken precursor vaults and deep-sea mining rigs with crackling electric tentacles.",
  },
  {
    id: "fna-sea-manta",
    name: "Voltaic Tide-Ray",
    group: "Sea & Ocean Fauna",
    biome: "Sunlit Archipelago Lagoons & Coral Reefs",
    scores: [8, 12, 8, 4, 2, 7],
    stamina: 22,
    armour: 2,
    skills: "Athletics 3, Stealth 2, Melee 2",
    actions: [
      { name: "Electric Wing-Whip", desc: "Melee +4 (2d6 shock damage; disrupts unshielded electronics for 1 round)." },
      { name: "Arc Discharge (Recharge 5+)", desc: "4 m underwater radius: 2d6+2 electric shock (Reflex 8+ halves)." },
    ],
    traits: [
      ["Graceful Swimmer", "Glides at 16 m/round through reefs; harmless unless cornered or speared."],
      ["Bio-Capacitor Organs", "Valued by frontier engineers as living emergency battery inspirations."],
    ],
    summary: "Broad emerald-and-gold reef glider trailing sparks of golden bio-electricity through warm tropical ocean worlds.",
  },
  {
    id: "fna-sea-shellback",
    name: "Thermal Vent Dread-Crab",
    group: "Sea & Ocean Fauna",
    biome: "Hydrothermal Black Smokers & Boiling Seafloors",
    scores: [14, 6, 14, 3, 1, 3],
    stamina: 46,
    armour: 10,
    skills: "Melee 3, Athletics 2, Survival 3",
    actions: [
      { name: "Hydraulic Shearing Claw", desc: "Melee +5 (3d6+3 crushing, AP 3 — shears straight through hull steel and dive cages!)." },
      { name: "Scalding Steam Jet", desc: "Line 8 m: 2d6+2 thermal damage + blinds sensors in boiling bubbles for 1 round." },
    ],
    traits: [
      ["Basalt-Plated Carapace", "Armour 10 resists crushing abyssal pressure and small-arms fire."],
      ["Mineral Hoarder", "Nests around rare heavy-metal vent nodules worth thousands of credits to deep-sea salvagers."],
    ],
    summary: "Vehicle-sized volcanic crustacean guarding superheated seafloor mineral chimneys with steam-venting hydraulic pincers.",
  },
  {
    id: "fna-sea-siren",
    name: "Singing Glass-Medusa",
    group: "Sea & Ocean Fauna",
    biome: "Abyssal Twilight Zones & Submerged Caverns",
    scores: [5, 9, 8, 5, 2, 9],
    stamina: 20,
    armour: 1,
    skills: "Stealth 3, Melee 2, Recon 2",
    actions: [
      { name: "Harmonic Chime Trance", desc: "All divers within 15 m roll Intellect or Grit (8+) or drift mesmerized toward the bell for 1 round." },
      { name: "Glass-Filament Sting", desc: "Melee +3 (2d6 toxin; Grit 8+ or suffer -2 DM from numbness for 3 rounds)." },
    ],
    traits: [
      ["Crystal Transparency", "Nearly invisible in clear water (-2 DM to visual Recon checks until its bell pulses!)."],
      ["Resonant Acoustics", "Its crystal bell hums clearly even through submersible hulls."],
    ],
    summary: "Haunting translucent deep-ocean jellyfish pulsing with magenta-and-cyan harmonic rings that lure unwary divers into its glass-filament tendrils.",
  },
  {
    id: "fna-sea-eel",
    name: "Razor-Fin Pack-Eel",
    group: "Sea & Ocean Fauna",
    biome: "Kelp Forests & Sunken Wrecks",
    scores: [7, 13, 7, 3, 1, 3],
    stamina: 16,
    armour: 2,
    skills: "Athletics 3, Melee 2, Stealth 2",
    actions: [
      { name: "Frenzied Snap", desc: "Melee +4 (1d6+2 piercing; +1d6 extra if target is already wounded!)." },
    ],
    traits: [
      ["Schooling Swarm", "Hunts in packs of 4–8; gains +1 DM to hit for every packmate attacking the same diver."],
      ["Blood-Scent", "Detects torn dive suits or wounded swimmers from 200 m away."],
    ],
    summary: "Darting cobalt-armoured reef predators with glowing yellow eyes and razor dorsal spines that turn sunken wrecks into lethal obstacle courses.",
  },

  // --- Air & Void Fauna (6) ---
  {
    id: "fna-air-skyray",
    name: "Cloud-Sea Sky-Manta",
    group: "Air & Void Fauna",
    biome: "Gas Giant Upper Atmospheres & Cloud Cities",
    scores: [11, 11, 10, 5, 2, 8],
    stamina: 32,
    armour: 2,
    skills: "Athletics 3 (Flight), Recon 2, Survival 3",
    actions: [
      { name: "Wing-Buffet Draft", desc: "Melee +3 (2d6 impact + pushes flying/grav-belt targets 6 m sideways)." },
    ],
    traits: [
      ["Thermal Soarer", "Flies effortlessly at 30 m/round riding golden gas-giant storm currents."],
      ["Cloud-Harvester Friend", "Locals around gas-giant stations follow Sky-Manta flocks to spot safe updrafts and storm fronts."],
    ],
    summary: "Opalescent twelve-metre atmospheric glider that sails endlessly across the sunlit upper cloud canyons of ringed gas giants.",
  },
  {
    id: "fna-air-raptor",
    name: "Storm-Talon Aerovore",
    group: "Air & Void Fauna",
    biome: "Wind-Carved Canyon Spires & Mountain Worlds",
    scores: [10, 13, 9, 4, 2, 5],
    stamina: 26,
    armour: 3,
    skills: "Athletics 3 (Flight), Melee 3, Recon 3",
    actions: [
      { name: "Diving Talon Strike", desc: "Melee +5 (3d6+2 slashing when diving 15+ m; attempts free Grapple to hoist light prey!)." },
      { name: "Hooked Beak Rend", desc: "Melee +4 (2d6+2 piercing)." },
    ],
    traits: [
      ["Four-Winged Agility", "Can hover in gale-force crosswinds and bank sharply without losing speed."],
      ["Eagle Optics", "Spots moving scouts on open mesas from 2 km aloft."],
    ],
    summary: "Fierce four-winged crimson-and-charcoal cliff raptor with a metallic-black beak capable of plucking unwary scouts off mountain ledges.",
  },
  {
    id: "fna-air-lantern",
    name: "Luminous Drift-Jelly",
    group: "Air & Void Fauna",
    biome: "Twilight Rainforest Canopies & Mist Valleys",
    scores: [4, 7, 7, 2, 1, 6],
    stamina: 14,
    armour: 1,
    skills: "Stealth 2, Survival 2",
    actions: [
      { name: "Static Tendril Brush", desc: "Melee +2 (1d6 shock + harmless glowing bio-dust that marks target for 1 hour)." },
      { name: "Hydrogen Flash-Pop (On Death)", desc: "If punctured by fire or laser, pops in a bright 3 m flare (1d6 thermal, Reflex 6+ avoids)." },
    ],
    traits: [
      ["Living Lantern", "Buoyant hydrogen dome floats gently aloft, illuminating 20 m in warm amber-and-teal light."],
      ["Docile Drifter", "Harmless unless punctured by weapons fire—a breathtaking hazard for laser gunfights at night!"],
    ],
    summary: "Translucent buoyant sky-jellyfish rising in drifting constellations above alien forests at dusk like living paper lanterns.",
  },
  {
    id: "fna-air-wasp",
    name: "Needle-Wing Hive-Swarm",
    group: "Air & Void Fauna",
    biome: "Canyon Cliffs & Abandoned Outpost Towers",
    scores: [5, 13, 8, 2, 1, 2],
    stamina: 24,
    armour: 2,
    skills: "Athletics 3 (Flight), Melee 2, Recon 2",
    actions: [
      { name: "Piercing Swarm Cloud", desc: "Attacks all targets in a 4 m zone: Melee +4 (2d6 piercing; ignores soft cover, Armour applies normally)." },
    ],
    traits: [
      ["Swarm Body", "Takes half damage from single-target pistols/rifles; takes double damage from grenades, plasma splash, or flamers!"],
      ["Metallic Carapace", "Nests inside radar dishes and cooling vents, chewing through soft wiring."],
    ],
    summary: "Buzzing emerald-metallic cloud of fist-sized aerial insectoids notorious for colonizing abandoned relay towers and ambushing salvage crews.",
  },
  {
    id: "fna-air-drake",
    name: "Thermals-Crest Canopy Wyvern",
    group: "Air & Void Fauna",
    biome: "Lush Garden Worlds & Waterfall Plateaus",
    scores: [14, 11, 12, 5, 2, 7],
    stamina: 44,
    armour: 6,
    skills: "Athletics 3 (Flight), Melee 3, Recon 3",
    actions: [
      { name: "Apex Jaws & Talons", desc: "Melee +5 (3d6+3 slashing/piercing, AP 1)." },
      { name: "Sonic Crest Screech (Recharge 5+)", desc: "15 m cone: 2d6 sonic damage + Grit (8+) or staggered (-2 DM next turn)." },
    ],
    traits: [
      ["Sky Sovereign", "Flies 28 m/round; commands an entire valley hunting territory."],
      ["Trophy Apex", "Often encountered guarding cliffside Orris Dial-Gates or pristine Crystal Banyan groves."],
    ],
    summary: "Bronze-and-jade winged apex reptile boasting a dramatic fanned acoustic head-crest whose echoing shrieks shake canopy waterfalls.",
  },
  {
    id: "fna-air-voidwhale",
    name: "Nebula Star-Grazer",
    group: "Air & Void Fauna",
    biome: "Planetary Ice Rings & Solar Coronae (Vacuum!)",
    scores: [20, 8, 18, 8, 4, 11],
    stamina: 90,
    armour: 12,
    skills: "Astrogation 3, Athletics 3 (Zero-G), Recon 3",
    actions: [
      { name: "Plasma-Siphon Wake", desc: "Space Scale: Deals 3D ion wash to any small craft within Close range (no hull damage, adds +2 SSD Heat!)." },
      { name: "Gravity-Sing Call", desc: "Broadcasts haunting low-frequency radio harmonics across an entire star system." },
    ],
    traits: [
      ["True Vacuum Lifeform", "Swims silently through hard vacuum via magnetic solar-wind sails; feeds on ionized ring-ice and coronal plasma."],
      ["Starfarer's Omen", "Accord law strictly protects Star-Grazers (50,000 cr fine for harming one); crews who track a migrating pod gain +2 DM to discover hidden mineral-rich ice rings!"],
    ],
    summary: "Legendary 60-metre dark-sapphire vacuum leviathan swimming gracefully through golden planetary rings with luminous plasma-siphon fins trailing stardust.",
  },
];

// ============================================================================
// BUILD PICTURES, PLAYABLE RECORDS, SHAREABLE HANDOUTS & ROLLABLE TABLES
// ============================================================================
const ALL_ART_IDS = ["cover-xenobiology", ...FLORA_DEFS.map((f) => f.id), ...FAUNA_DEFS.map((c) => c.id)];

const PICTURES = {
  ...Object.fromEntries(ALL_ART_IDS.map((id) => [`images/xenobiology/${id}.webp`, path.join(ART_DIR, `${id}.webp`)])),
  ...Object.fromEntries(FAUNA_DEFS.map((c) => [`tokens/xenobiology/${c.id}.webp`, path.join(TOKENS_DIR, `${c.id}.webp`)])),
};

const picRef = (id) => `images/xenobiology/${id}.webp@${BOOK_NAME}`;

export const XENO_ITEMS = FLORA_DEFS.map((f) => ({
  name: `${f.name} (Specimen)`,
  type: "Gear",
  subtype: f.group,
  tl: 9,
  cost: `${f.harvestCost} cr`,
  picture: picRef(f.id),
  description: withLinks(`**Biome:** ${f.biome} · **Harvest Check:** ${f.harvestDc}\n\n${f.summary}\n\n${f.rules}`, [imgLink(f.name, f.name)]),
  __category: "Harvested Xenobotanicals",
}));

export const XENO_NPCS = FAUNA_DEFS.map((c) => ({
  name: c.name,
  type: c.group,
  characteristics: Object.fromEntries(STATS.map((stat, idx) => [stat, { score: c.scores[idx] }])),
  hp: c.stamina,
  armour: c.armour,
  ac: c.armour,
  skills: c.skills,
  actions: ids(c.actions),
  traits: ids(c.traits.map(([trait, desc]) => ({ name: trait, desc }))),
  picture: picRef(c.id),
  token: `tokens/xenobiology/${c.id}.webp@${BOOK_NAME}`,
  text: withLinks(`**Biome:** ${c.biome}\n\n${c.summary}`, [imgLink(c.name, c.name)]),
  __category: c.group,
}));

export const XENO_IMAGES = [
  handout("Cover — Xenobiology Flora & Fauna", "xenobiology/cover-xenobiology", "Cover"),
  ...FLORA_DEFS.map((f) => handout(f.name, `xenobiology/${f.id}`, f.group)),
  ...FAUNA_DEFS.map((c) => handout(c.name, `xenobiology/${c.id}`, c.group)),
];

const table2d6 = (name, description, rows) => ({
  name,
  description,
  dice: "2d6",
  mod: 0,
  output: "chat",
  resultscols: 1,
  labelcol1: "Result",
  tablerows: ids(rows.map(([from, to, text]) => ({ fromrange: from, torange: to, results: ids([{ result: text }]) }))),
  __category: "Xenobiology",
});

export const XENO_TABLES = [
  table2d6("Frontier Flora Foraging Finds", "Roll 2d6 when scouting an uncharted biome for useful plants, trees, or hazards (add +1 per Survival/Science level).", [
    [2, 2, "Botanical Ambush! — A thicket of Mono-Thorn Bramble or Virex Amber Snap-Pods blocks the trail."],
    [3, 4, "Spore Drift — Wind shifts from a distant Mycelial Spore-Spire; roll Grit (8+) or suffer mild euphoria."],
    [5, 6, "Common Useful Patch — Find 1d3 doses of Pyre-Reed Stalks or Kethran Lumina-Lotus."],
    [7, 8, "Rich Grove — Discover Resonant Whisper-Ferns beneath towering Prism-Bark Crystal Banyans (1d3 × 400 cr harvest)."],
    [9, 10, "Rare Bio-Sample — Uncover Chameleon Hull-Lichen or Abyssal Frost-Kelp (900+ cr scientific bounty!)."],
    [11, 12, "Precursor Botanical Wonder — A blooming Orris Phase-Orchid thriving beside buried ancient stonework!"],
  ]),
  table2d6("Land Biome Wildlife Encounters", "Roll 2d6 during overland planetary surveys on habitable or frontier worlds.", [
    [2, 3, "Apex Ambush — A pack of 1d3 Dune-Shadow Stalkers or a Glacier White-Crest Ursid stalks the party's thermal trail."],
    [4, 5, "Subterranean Tremor — Ground cracks beneath the rover as a Basalt Maw-Worm surges upward!"],
    [6, 7, "Crystalline Scavengers — 1d6 Crystalline Hive-Hounds barking ultrasonically over a derelict cargo pod."],
    [8, 9, "Peaceful Herd — A slow procession of Obsidian Shell-Goliaths crossing the canyon road."],
    [10, 11, "Swift Scouts — A flock of Kethran Canopy Striders gliding overhead, alerting the party to clean water ahead."],
    [12, 12, "Uncharted Nesting Sanctuary — Peaceful clearing packed with rare flora and zero predators; ideal camp site."],
  ]),
  table2d6("Ocean & Ice-Sea Encounters", "Roll 2d6 while diving, boating, or piloting submersibles on ocean and ice-moon worlds.", [
    [2, 3, "Tentacles in the Wreck — An Abyssal Reef-Lasher guards a sunken starship vault or hydro-rig!"],
    [4, 5, "Frenzy in the Kelp — A school of 1d6 Razor-Fin Pack-Eels circles the hull."],
    [6, 7, "Vent Guardians — A Thermal Vent Dread-Crab defends a cluster of precious black-smoker ore nodules."],
    [8, 9, "Hypnotic Glow — Translucent Singing Glass-Medusae drift past the viewport, chiming eerily through the hull."],
    [10, 11, "Electric Shoal — Voltaic Tide-Rays skim gracefully under the keel, lighting the reef in emerald-gold."],
    [12, 12, "Lighthouse of the Deep — A gentle Pelagic Glow-Leviathan escorts the craft safely past an unseen trench hazard!"],
  ]),
  table2d6("Sky, Cloud-Sea & Deep-Void Encounters", "Roll 2d6 during atmospheric flight, cloud-city skimming, or planetary-ring prospecting.", [
    [2, 3, "Sky Predator Dive — A Storm-Talon Aerovore or Thermals-Crest Canopy Wyvern dives from upper spires!"],
    [4, 5, "Intake Hazard — A Needle-Wing Hive-Swarm erupts from an abandoned relay tower toward the shuttle."],
    [6, 8, "Lantern Drift — Dozens of Luminous Drift-Jellies float gently past the viewport at twilight."],
    [9, 10, "Cloud-Sea Gliders — A majestic pod of Cloud-Sea Sky-Mantas rides a safe thermal highway ahead."],
    [11, 12, "Omen of the Rings — A breathtaking Nebula Star-Grazer glides silently past the bridge windows through the ice rings!"],
  ]),
];

// Book Reader page helpers
const floraPage = (f) => ({
  name: f.name,
  keywords: `${f.name.toLowerCase()} ${f.group.toLowerCase()} ${f.biome.toLowerCase()} plant tree flora xenobiology`,
  blocks: pictured(
    withLinks(
      `### ${f.name}

| Classification | Native Biome | Harvest Check | Specimen Value |
|---|---|---|---|
| **${f.group}** | ${f.biome} | ${f.harvestDc} | **${f.harvestCost.toLocaleString()} cr** |

${f.summary}

${f.rules}`,
      [itemLink(`${f.name} (Specimen)`), imgLink(f.name, f.name)],
    ),
    `images/xenobiology/${f.id}.webp`,
    `${f.name} (${f.biome})`,
  ),
});

const faunaPage = (c) => ({
  name: c.name,
  keywords: `${c.name.toLowerCase()} ${c.group.toLowerCase()} ${c.biome.toLowerCase()} fauna creature monster alien`,
  blocks: pictured(
    withLinks(
      `### ${c.name}

| Habitat | Stamina | Armour | Skills |
|---|---|---|---|
| ${c.biome} | **${c.stamina}** | **${c.armour}** | ${c.skills} |

${c.summary}

### Actions & Natural Traits

${c.actions.map((a) => `- **${a.name}.** ${a.desc}`).join("\n")}
${c.traits.map(([t, d]) => `- **${t}.** ${d}`).join("\n")}`,
      [npcLink(c.name), imgLink(c.name, c.name)],
    ),
    `images/xenobiology/${c.id}.webp`,
    `${c.name} (Stamina ${c.stamina} · Armour ${c.armour})`,
  ),
});

export const XENOBIOLOGY_FLORA_FAUNA = {
  name: BOOK_NAME,
  displayName: "Apeira Astra: Xenobiology — Flora & Fauna of the Reach",
  category: "Apeira Astra",
  ruleset: RULESET,
  author: "The Kraken",
  playersBook: false,
  thumbnail: path.join(ART_DIR, "cover-xenobiology.webp"),
  pictures: PICTURES,
  gm: {
    item: XENO_ITEMS,
    npc: XENO_NPCS,
    image: XENO_IMAGES,
    tables: XENO_TABLES,
  },
  reference: [
    {
      name: "Xenobiologist's Foreword",
      sections: [
        {
          name: "Field Survey Guide",
          pages: [
            {
              name: "Xenobiology — Flora & Fauna of the Reach",
              keywords: "xenobiology flora fauna plants trees exotic land sea air monsters",
              blocks: pictured(
                withLinks(
                  `*Apeira Astra: Xenobiology — Flora & Fauna of the Reach* catalogs **32 illustrated living wonders and frontier hazards** across garden moons, volcanic plains, sub-glacial oceans, gas-giant clouds, and hard vacuum!

### Everything Table-Ready

- **14 Illustrated Alien Plants, Trees & Exotic Flora:** Every single specimen includes field-harvest rules, biome notes, and a drag-and-drop **Harvested Specimen Item** ready for inventories and trade holds.
- **18 Playable Land, Sea & Air/Void Fauna:** Complete Apeira Astra **Combat Tracker NPCs** with stats, attacks, natural traits, and **circular map tokens**—from Dune-Shadow Stalkers and Abyssal Reef-Lashers to Cloud-Sea Sky-Mantas and vacuum-swimming **Nebula Star-Grazers**!
- **33 Shareable Handouts:** Every cover, plant, tree, and alien creature includes a **Show to Players** link and standalone **Image** record.`,
                  [imgLink("Cover — Xenobiology Flora & Fauna", "Cover — Xenobiology Flora & Fauna")],
                ),
                "images/xenobiology/cover-xenobiology.webp",
                "Apeira Astra: Xenobiology — Flora & Fauna of the Reach",
              ),
            },
          ],
        },
      ],
    },
    {
      name: "Alien Flora & Botanicals",
      sections: [
        { name: "Alien Plants", pages: FLORA_DEFS.filter((f) => f.group === "Alien Plants").map(floraPage) },
        { name: "Alien Trees & Megafauna Forests", pages: FLORA_DEFS.filter((f) => f.group === "Alien Trees & Megafauna Forests").map(floraPage) },
        { name: "Exotic Flora & Botanical Hazards", pages: FLORA_DEFS.filter((f) => f.group === "Exotic Flora & Botanical Hazards").map(floraPage) },
      ],
    },
    {
      name: "Alien Fauna & Apex Wildlife",
      sections: [
        { name: "Land Fauna", pages: FAUNA_DEFS.filter((c) => c.group === "Land Fauna").map(faunaPage) },
        { name: "Sea & Ocean Fauna", pages: FAUNA_DEFS.filter((c) => c.group === "Sea & Ocean Fauna").map(faunaPage) },
        { name: "Air & Void Fauna", pages: FAUNA_DEFS.filter((c) => c.group === "Air & Void Fauna").map(faunaPage) },
      ],
    },
    {
      name: "Survey Tables & Credits",
      sections: [
        {
          name: "GM Tables & Credits",
          pages: [
            {
              name: "Foraging & Biome Encounter Tables",
              keywords: "tables foraging wildlife land sea air encounters xenobiology",
              text: withLinks(
                `Four rollable **2d6 xenobiology tables** for foraging alien herbs, populating overland surveys, running underwater dives, and staging dramatic sky and ring-field encounters!`,
                XENO_TABLES.map((t) => tableLink(t.name)),
              ),
            },
            {
              name: "Credits & Original Work",
              keywords: "credits license copyright original apeira astra",
              text: `**Apeira Astra: Xenobiology — Flora & Fauna of the Reach**

*An Original Alien Ecology, Botany & Bestiary Supplement for Apeira Astra on Maelstrom VTT*

- **Created & Written by:** The Kraken
- **Rules System:** Apeira Astra (2d6 + Skill + Characteristic Modifier, Effect engine)
- **Artwork:** 33 bespoke xenobiology field-guide illustrations and 18 circular creature tokens rendered locally for Maelstrom VTT.

All flora, fauna, ecosystems, and text in this supplement are original works created for the *Apeira Astra* universe in Maelstrom VTT.`,
            },
          ],
        },
      ],
    },
  ],
};
