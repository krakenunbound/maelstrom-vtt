// Apeira Astra: The Reach Supply Catalogue
// Central Supply Catalogue-style sci-fi equipment, weapons, armour, energy
// shields, vac-suits, rocket packs, anti-grav/grav units, field kits, mining
// gear, computers, AI cores, robots/drones, and land/water/low-orbit vehicles.
// Every single entry carries a bespoke local ComfyUI illustration and a
// standalone shareable Image handout record.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handout, ids, md, pictured, rich, slug } from "../lib/fg.mjs";
import { RULESET } from "./crew-handbook.mjs";

export const BOOK_NAME = "Apeira Astra The Reach Supply Catalogue";
const ART_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "art", "supply");
const TOKENS_DIR = path.join(ART_DIR, "tokens");

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const imgLink = (label, title) => `<link class="imagewindow" recordname="image.${slug(title)}@${BOOK_NAME}"><b>Show to Players: </b>${esc(label)}</link>`;
const itemLink = (name) => `<link class="item" recordname="item.${slug(name)}@${BOOK_NAME}"><b>Gear Record: </b>${esc(name)}</link>`;
const npcLink = (name) => `<link class="npc" recordname="npc.${slug(name)}@${BOOK_NAME}"><b>Robot Stat Block: </b>${esc(name)}</link>`;
const vehLink = (name) => `<link class="vehicle" recordname="vehicle.${slug(name)}@${BOOK_NAME}"><b>Vehicle Record: </b>${esc(name)}</link>`;
const tableLink = (name) => `<link class="table" recordname="tables.${slug(name)}@${BOOK_NAME}"><b>Rollable Table: </b>${esc(name)}</link>`;
const withLinks = (markdown, links) => rich(`${md(markdown).__rich}<linklist>${links.join("")}</linklist>`);

// ============================================================================
// CHAPTER 1: FIREARMS, LASERS & HEAVY ORDNANCE (12 Weapons)
// ============================================================================
const WEAPON_DEFS = [
  {
    id: "wpn-autopistol",
    name: "Reach Autopistol",
    subtype: "Pistol",
    tl: 9,
    cost: 350,
    damage: "3d6",
    skill: "Firearms",
    range: "25 m",
    magazine: 15,
    category: "Firearms & Slugthrowers",
    summary: "The standard frontier sidearm of Accord marshals and independent captains: matte gunmetal slide, glowing amber round counter, 15-round magazine, and virtually immune to dust or vacuum cold.",
    rules: "**Traits:** Auto-2 (may fire a 3-round burst for +1 to hit or hit two adjacent targets). Reloads with a standard Pistol Magazine (20 cr).",
  },
  {
    id: "wpn-gauss-pistol",
    name: "Gauss Flechette Pistol",
    subtype: "Pistol",
    tl: 12,
    cost: 950,
    damage: "3d6+2",
    skill: "Firearms",
    range: "35 m",
    magazine: 20,
    ap: 2,
    category: "Firearms & Slugthrowers",
    summary: "Electromagnetic copper-and-titanium rails accelerate razor tungsten flechettes silently at hypersonic speeds—zero recoil in zero-G and punches straight through light station armour.",
    rules: "**Traits:** AP 2 (ignores 2 points of Armour), Zero-G Recoilless, Whisper-Quiet. Uses Gauss Flechette Clips (45 cr, 20 rounds).",
  },
  {
    id: "wpn-gauss-rifle",
    name: "Gauss Assault Rifle",
    subtype: "Long Gun",
    tl: 12,
    cost: 2200,
    damage: "4d6+2",
    skill: "Firearms",
    range: "400 m",
    magazine: 40,
    ap: 3,
    category: "Firearms & Slugthrowers",
    summary: "The premier infantry rifle of Accord Marine detachments and elite corporate security. Integrated holographic rangefinder and 40-round electromagnetic drum make it lethal at every corridor or ridge range.",
    rules: "**Traits:** AP 3, Auto-3 (3-round burst +1 to hit, or suppressive fire across a 4 m zone), Recoilless in Zero-G. Uses Gauss Drum (90 cr).",
  },
  {
    id: "wpn-rail-sniper",
    name: "Frontier Rail-Sniper",
    subtype: "Long Gun",
    tl: 13,
    cost: 4800,
    damage: "5d6",
    skill: "Firearms",
    range: "800 m",
    magazine: 8,
    ap: 4,
    category: "Firearms & Slugthrowers",
    summary: "Twin parallel tungsten rails mounted on a folding bipod with a multi-spectrum smart scope. Built to punch through scout-rover engine blocks and heavy battle-dress from half a mile away.",
    rules: "**Traits:** AP 4, Smart Scope (spending an Aim action grants a Boon on the next shot), Heavy (needs bipod or Brawn 9+ to fire without Bane). Uses Rail Slugs (120 cr, 8 shots).",
  },
  {
    id: "wpn-aelari-laser",
    name: "Aelari Pulse-Beam Carbine",
    subtype: "Long Gun",
    tl: 13,
    cost: 3200,
    damage: "4d6",
    skill: "Firearms",
    range: "250 m",
    magazine: 30,
    ap: 1,
    category: "Lasers & Energy Weapons",
    summary: "Crafted by the crystal-optics artisans of Vaelis Prime, this graceful pearl-and-cobalt laser carbine delivers razor-tight violet-cyan coherent pulses with uncanny balance and zero recoil.",
    rules: "**Traits:** AP 1, Zero-G Recoilless, Precision (+1 DM to hit). Powered by a High-Density Power Pack (150 cr, 30 shots; recharges from ship power in 2 hours).",
  },
  {
    id: "wpn-plasma-gun",
    name: "Plasma Breach-Gun",
    subtype: "Heavy",
    tl: 13,
    cost: 6500,
    damage: "5d6",
    skill: "Heavy Weapons",
    range: "50 m",
    magazine: 12,
    ap: 3,
    category: "Lasers & Energy Weapons",
    summary: "A brutal short-range magnetic containment cannon that hurls superheated hydrogen plasma bolts. Favoured by boarding teams for melting reinforced airlock hinges and heavy sentry drones alike.",
    rules: "**Traits:** AP 3, Thermal (ignites flammable materials; ignores light cover). Warning: firing more than twice in consecutive rounds requires a Mechanics check or overheats for 1 turn. Uses Hydrogen Cells (250 cr).",
  },
  {
    id: "wpn-arc-blade",
    name: "Korrath Arc-Blade",
    subtype: "Melee",
    tl: 12,
    cost: 1400,
    damage: "3d6",
    skill: "Melee",
    range: "Melee",
    ap: 2,
    category: "Lasers & Energy Weapons",
    summary: "The signature boarding cutlass of Korr-Vesh clan marines: a heavy blackened-alloy blade lined with an ionized crimson plasma filament that shears cleanly through composite armour without risking hull decompression.",
    rules: "**Traits:** AP 2, Boarding-Safe (won't puncture starship hull plates by accident). Power cell in the pommel lasts 10 minutes of active edge (recharges in 1 hour).",
  },
  {
    id: "wpn-rocket-launcher",
    name: "Valkyrie Rocket Launcher",
    subtype: "Heavy",
    tl: 10,
    cost: 3800,
    damage: "6d6",
    skill: "Heavy Weapons",
    range: "250 m",
    magazine: 1,
    ap: 4,
    category: "Heavy Ordnance, Grenades & Mines",
    summary: "A rugged shoulder-fired anti-armour and fortification tube fitted with laser range-finding optics and rear blast deflector. One warhead turns an armoured checkpoint or light rover into scrap.",
    rules: "**Traits:** AP 4, Blast 6 m (everyone within 6 m takes full damage; Dodge/Athletics Hard for half), Single-Shot (1 action to reload). Rockets cost 300 cr each.",
  },
  {
    id: "wpn-micro-missile",
    name: "Guided Micro-Missile Pod",
    subtype: "Heavy",
    tl: 13,
    cost: 7200,
    damage: "5d6",
    skill: "Heavy Weapons",
    range: "400 m",
    magazine: 6,
    ap: 4,
    category: "Heavy Ordnance, Grenades & Mines",
    summary: "Six hexagonal smart-missile tubes linked to a side-mounted holographic lock-on visor. Locks onto grav-speeders, hovering drones, or fortified bunkers and curves cleanly around intervening cover.",
    rules: "**Traits:** AP 4, Smart (+2 DM to hit locked targets; ignores partial cover), Blast 3 m. Reload pod of 6 micro-missiles costs 1,200 cr.",
  },
  {
    id: "wpn-frag-plasma-grenades",
    name: "Frag & Plasma Grenades (Pair)",
    subtype: "Explosive",
    tl: 11,
    cost: 320,
    damage: "4d6",
    skill: "Athletics",
    range: "20 m",
    category: "Heavy Ordnance, Grenades & Mines",
    summary: "A matched tactical belt pair: a segmented **Fragmentation Grenade** (`4d6`, Blast 6 m) for clearing corridors and trenches, plus a high-energy **Plasma Grenade** (`5d6`, AP 3, Blast 4 m) for melting heavy armour and sentry turrets.",
    rules: "**Traits:** Thrown with Athletics (Standard) to hit a point up to 20 m away. On a miss, scatters 1d6 m. Individual replacements: Frag 90 cr, Plasma 230 cr.",
  },
  {
    id: "wpn-emp-stun-grenades",
    name: "EMP & Stun Grenades (Pair)",
    subtype: "Explosive",
    tl: 12,
    cost: 420,
    damage: "3d6",
    skill: "Athletics",
    range: "20 m",
    category: "Heavy Ordnance, Grenades & Mines",
    summary: "The bounty hunter's best friends: a cobalt **EMP Capacitor Grenade** (`4d6` vs robots, drones, shields & unshielded Synthetics; shuts down electronics for 1d6 turns) paired with a non-lethal **Sonic Stun Grenade** (`3d6` stun; Grit Hard or lose next turn).",
    rules: "**Traits:** Blast 5 m. EMP strips personal energy shields immediately and forces electronic doors open or locked. Replacements: EMP 260 cr, Stun 160 cr.",
  },
  {
    id: "wpn-mines",
    name: "Mag-Limpet & Directional Mines",
    subtype: "Explosive",
    tl: 11,
    cost: 650,
    damage: "6d6",
    skill: "Mechanics",
    range: "Placed",
    ap: 4,
    category: "Heavy Ordnance, Grenades & Mines",
    summary: "Two versatile area-denial charges: a hexagonal **Magnetic Hull-Limpet Mine** that clamps directly onto airlocks, vehicles, or ship hulls, and a tripod **Directional Claymore Mine** triggered by laser tripwire or encrypted comm-detonator.",
    rules: "**Traits:** AP 4, Blast 6 m (or 10 m directional cone). Setting or disarming requires Mechanics or Electronics (Standard). Detonable by proximity, timer, or remote up to 500 m.",
  },
];

// ============================================================================
// CHAPTER 2: ARMOUR, SHIELDS, VAC-SUITS & MOBILITY (8 Entries)
// ============================================================================
const ARMOUR_MOBILITY_DEFS = [
  {
    id: "arm-recon-carapace",
    name: "Accord Recon Carapace",
    type: "Armour",
    subtype: "Tactical Armour",
    tl: 12,
    cost: 4200,
    protection: 7,
    category: "Armour & Shields",
    summary: "Contoured matte-charcoal and deep-teal ceramic composite plates worn over flexible ballistic weave, complete with a streamlined HUD helmet offering low-light vision and integrated encrypted comms.",
    rules: "**Protection:** 7. **Bonus:** Low-light vision & +1 DM to Recon checks while helmet is worn. Lightweight enough for stealth and zero-G operations.",
  },
  {
    id: "arm-battle-dress",
    name: "Heavy Boarding Battle-Dress",
    type: "Armour",
    subtype: "Powered Armour",
    tl: 13,
    cost: 48000,
    protection: 13,
    category: "Armour & Shields",
    summary: "Walking bunker armour built for ship-to-ship boarding assaults and hostile-environment combat. Powered servo-actuators multiply the wearer's strength while a sealed fusion backpack supplies 12 hours of vacuum life support.",
    rules: "**Protection:** 13. **Servo-Assist:** +2 to Brawn (max 15) and ignores Heavy weapon recoil. **Sealed:** 12 hours O₂, radiation shielded, integrated Mag Boots. Requires Athletics 1 or Zero-G 1 to manoeuvre cleanly.",
  },
  {
    id: "arm-vac-suit",
    name: "Deep-Void MK-IV Exploration Vac-Suit",
    type: "Armour",
    subtype: "Space Suit",
    tl: 12,
    cost: 3400,
    protection: 5,
    category: "Armour & Shields",
    summary: "A rugged white-and-orange deep-space survey suit built for derelict salvage, asteroid EVA, and hostile-world landings. Includes a panoramic gold-tinted solar visor, dual shoulder floodlights, self-sealing nano-liner, and cold-gas RCS thrusters.",
    rules: "**Protection:** 5. **Life Support:** 24 hours O₂, radiation-hardened, temperature rated -180°C to +140°C. **RCS Pack:** Boon on Zero-G manoeuvring; auto-seals minor puncture leaks in 1 turn.",
  },
  {
    id: "arm-energy-shield",
    name: "Aegis Personal Energy Shield",
    type: "Gear",
    subtype: "Energy Shield",
    tl: 14,
    cost: 12000,
    protection: 0,
    category: "Armour & Shields",
    summary: "A brushed-titanium belt generator derived from Vexari grav-deflection tech. Projects a shimmering translucent cyan hexagonal barrier that absorbs incoming laser, plasma, and high-velocity kinetic fire before it touches your armour.",
    rules: "**Shield Pool:** Absorbs up to **8 points of damage** per encounter before collapsing (stacks ahead of worn Armour!). Recharges 2 points per minute out of combat (or instantly via a spare Power Pack). Vulnerable to EMP.",
  },
  {
    id: "arm-riot-shield",
    name: "Korrath Kinetic Riot-Shield",
    type: "Armour",
    subtype: "Shield",
    tl: 12,
    cost: 1800,
    protection: 3,
    category: "Armour & Shields",
    summary: "An angled gunmetal ballistic tower shield braced with expandable amber hardlight wings and shock-capacitor studs along the front rim. Designed for first-man-through corridor breaches.",
    rules: "**Bonus:** Grants **+3 Protection** (stacks with worn armour against frontal attacks!) and provides portable half-cover for one ally directly behind you. Shield bash deals `2d6` stun (Melee).",
  },
  {
    id: "mob-rocket-pack",
    name: "Stratos Jump-Jet Rocket Pack",
    type: "Gear",
    subtype: "Mobility",
    tl: 11,
    cost: 4500,
    category: "Space Mobility & Gravitics",
    summary: "Twin vectored burnished-titanium thruster cylinders strapped to an articulated flight harness with wrist throttle controls. Ideal for scaling canyon walls, crossing chasms, or boarding tumbling hulks.",
    rules: "**Flight:** Fly up to 40 m per turn (150 m max vertical burst) in atmosphere or zero-G using Athletics or Zero-G. Holds 10 minutes of total burn time; refuels at any starport for 80 cr.",
  },
  {
    id: "mob-antigrav-belt",
    name: "Vexari Anti-Gravity Grav-Belt",
    type: "Gear",
    subtype: "Mobility",
    tl: 14,
    cost: 14500,
    category: "Space Mobility & Gravitics",
    summary: "Interlocking silver-and-copper Vexari gravitic nodes that silently cancel local planetary pull. Lets scouts glide noiselessly down sheer cliffs, hover 15 metres above hazards, and haul heavy salvage effortlessly.",
    rules: "**Anti-Gravity:** Completely negates falling damage and heavy-gravity penalties (great for Vexari!), allows silent hover and slow flight (15 m/turn), and doubles carrying capacity for 8 hours per charge.",
  },
  {
    id: "mob-gravity-unit",
    name: "Deck-Anchor Portable Gravity Unit",
    type: "Gear",
    subtype: "Gravitics",
    tl: 13,
    cost: 8500,
    category: "Space Mobility & Gravitics",
    summary: "An octagonal industrial grav-plate projector with folding magnetic clamp feet. Drop it on the deck of a dead zero-G derelict or a low-gravity moon to establish a crisp, stable artificial gravity well—or crank it up to 2G to pin pursuing boarders to the floor!",
    rules: "**Field:** Clamps to any surface and projects **0.5G to 2.0G** across a **12 m radius** for 24 hours. At 1G, eliminates all Zero-G penalties inside the zone. At 2G (overload), unassisted foes suffer a Bane on Athletics and Reflex.",
  },
];

// ============================================================================
// CHAPTER 3: FIELD KITS, TECH & MINING EQUIPMENT (9 Entries)
// ============================================================================
const KIT_DEFS = [
  {
    id: "kit-medkit",
    name: "Trauma Auto-Medkit (MK-III)",
    subtype: "Medical Kit",
    tl: 12,
    cost: 1600,
    category: "Field Kits & Tech",
    summary: "A hard-shell white-and-crimson trauma case packed with glowing emerald bio-foam injectors, automated vital-signs scanner wand, anti-rad hyposprays, and sterile nano-dressings.",
    rules: "**Bonus:** +2 DM (or Boon) on Medicine tasks. Restores **2d6 + Effect Stamina** once per injury, stabilises Down crew automatically, and neutralises most biological poisons and radiation burns (6 full uses; refill 300 cr).",
  },
  {
    id: "kit-engineer",
    name: "Fusion Engineer's Kit",
    subtype: "Engineering Kit",
    tl: 12,
    cost: 1800,
    category: "Field Kits & Tech",
    summary: "A hazard-yellow and charcoal shipwright's flight case housing a plasma micro-welder, holographic circuit probe, copper skein-coil calibrator, and thermal gauntlets.",
    rules: "**Bonus:** +2 DM on Engineering tasks to repair starship reactors, skein drives, life-support, and hull breaches. Cuts emergency Starship SSD breach-patching time in half.",
  },
  {
    id: "kit-mechanic",
    name: "Master Mechanic's Rig",
    subtype: "Mechanic Kit",
    tl: 11,
    cost: 1200,
    category: "Field Kits & Tech",
    summary: "A weathered steel shipyard toolbox outfitted with a powered hydraulic torque-driver, magnetic zero-G fastener tray, micro-rivet gun, optical borescope, and replacement servo actuators.",
    rules: "**Bonus:** +2 DM on Mechanics tasks for vehicles, airlocks, weapons, robots, and **repairing Awakened Synthetics** (restores **2d6 + Effect Stamina** to Synthetics & drones).",
  },
  {
    id: "kit-alchemy",
    name: "Xenochem & Alchemy Synthesis Kit",
    subtype: "Alchemy Kit",
    tl: 13,
    cost: 2400,
    category: "Field Kits & Tech",
    summary: "A brushed-titanium field laboratory packed with glowing bioluminescent vials, micro-centrifuge, holographic molecular analyser, and precision synthesis pipettes. Brews exotic xenobotanical remedies, combat stims, antidotes, and corrosive hull-etching gels.",
    rules: "**Bonus:** +2 DM on Science or Medicine tasks to analyse alien flora/fauna and synthesise **1d3 doses** of stims, antidotes, anti-toxins, or breaching acid (`3d6` vs locks/plating) during an hour of downtime.",
  },
  {
    id: "kit-exploration",
    name: "Rimworld Exploration Kit",
    subtype: "Exploration Kit",
    tl: 11,
    cost: 1100,
    category: "Field Kits & Tech",
    summary: "Everything a planetary survey team needs to survive a week on an uncharted moon: collapsible thermal weather-dome for four, solar water recycler, atmospheric probe spike, plasma firestarter, distress beacon, and carbon pitons.",
    rules: "**Bonus:** +2 DM on Survival tasks on alien worlds; keeps up to 4 crew sheltered from blizzards, acid rain, and extreme cold/heat for up to 14 days.",
  },
  {
    id: "kit-mining-laser",
    name: "Deep-Core Plasma Mining Laser",
    type: "Weapon",
    subtype: "Mining Tool",
    tl: 11,
    cost: 2800,
    damage: "4d6",
    skill: "Heavy Weapons",
    range: "15 m",
    ap: 3,
    category: "Mining & Survey Equipment",
    summary: "A heavy two-handed hazard-yellow industrial rock cutter with a triple-crystal focusing emitter and braided power cable. Designed to slice asteroid veins in minutes—and doubles as an intimidating close-range bulkhead breacher.",
    rules: "**Mining:** Cuts through 1 metre of solid rock or starship bulkhead per minute. **Improvised Weapon:** `4d6`, AP 3, 15 m range (Heavy Weapons or Mechanics).",
  },
  {
    id: "kit-ore-sled",
    name: "Grav-Ore Sled & Seismic Prospector",
    subtype: "Mining Equipment",
    tl: 12,
    cost: 5500,
    category: "Mining & Survey Equipment",
    summary: "A reinforced hovering cargo pallet driven by twin blue antigrav pads and topped with a compact seismic radar dish. Maps mineral seams 500 m deep through solid asteroid rock and floats 4 tons of raw ore effortlessly behind a single prospector.",
    rules: "**Survey:** Boon on Science/Recon checks to locate rare minerals, hidden caverns, or buried ruins up to 500 m deep. **Haul:** Moves up to 4 tons at walking speed over rough terrain or in micro-gravity.",
  },
  {
    id: "kit-scanner",
    name: "Holographic Multi-Scanner",
    subtype: "Sensor Tech",
    tl: 13,
    cost: 2100,
    category: "Field Kits & Tech",
    summary: "A sleek matte-graphite handheld sensor array that projects a floating 3D cyan topographic and bio-sign overlay in real time—tracking heartbeats through bulkheads, radiation pockets, and concealed electronics.",
    rules: "**Bonus:** +2 DM on Recon and Science checks within **150 m**; pierces smoke, darkness, and standard interior ship walls to map rooms and life signs.",
  },
  {
    id: "kit-phase-cloak",
    name: "Sylvanox Phase-Cloak Mantle",
    subtype: "Stealth Tech",
    tl: 15,
    cost: 16000,
    category: "Field Kits & Tech",
    summary: "An extraordinarily rare hooded mantle woven from Sylvanox light-bending biopolymer fibres. When activated, the wearer shimmers into near-transparency and drops off standard thermal and optical security feeds.",
    rules: "**Cloak:** Grants a **Boon +2 DM** on Stealth checks and hides the wearer from passive cameras and thermal scopes for up to 30 minutes per charge. Shimmers visibly if the wearer sprints or fires a weapon.",
  },
];

// ============================================================================
// CHAPTER 4: COMPUTERS, AI SYSTEMS & ROBOTS (4 Tech Items + 4 Playable Robot NPCs)
// ============================================================================
const COMPUTER_AI_DEFS = [
  {
    id: "tech-wrist-comp",
    name: "Tactical Wrist-Comp & Decking Rig",
    subtype: "Computer",
    tl: 12,
    cost: 1900,
    category: "Computers & AI Systems",
    summary: "An armoured forearm gauntlet projecting a curved cyan-and-amber holographic keyboard with a retractable fiber-optic jack cable. Essential for cracking airlock security, spoofing salvage transponders, and monitoring ship telemetry.",
    rules: "**Bonus:** +2 DM on Electronics tasks (hacking, encryption, drone control, and remote ship diagnostics). Links wirelessly to Comm Beads within 5 km.",
  },
  {
    id: "tech-quantum-case",
    name: "Quantum Field Mainframe Case",
    subtype: "Computer",
    tl: 14,
    cost: 9500,
    category: "Computers & AI Systems",
    summary: "A liquid-cooled sapphire-and-gold optical supercomputer built into a shockproof titanium briefcase. Runs high-order astrogation plots, Ring-Gate cipher cracking, and real-time multi-species linguistic synthesis anywhere in the field.",
    rules: "**Bonus:** Grants a **Boon +2 DM** on Astrogation, Science, and high-security Electronics tasks. Stores entire sector star charts and encyclopaedic Accord archives offline.",
  },
  {
    id: "tech-ai-core",
    name: "Oracle-Class Shipboard AI Core",
    subtype: "AI System",
    tl: 14,
    cost: 45000,
    category: "Computers & AI Systems",
    summary: "A suspended golden-and-turquoise optical neural lattice housed in a cryogenic brass-and-glass containment cylinder. Installs cleanly into any starship computer bus to act as a tireless co-pilot, astrogator, and point-defence coordinator.",
    rules: "**Ship Integration:** Grants **+1 Fire Control** (or stands watch on Sensors/Pilot at Skill +2 when no crew member is at that station) and automatically warns of hull leaks or ambushes. Non-sentient heuristic core (Charter-19 compliant).",
  },
  {
    id: "tech-sprite-ai",
    name: "Neural Companion AI ('Sprite')",
    subtype: "AI System",
    tl: 13,
    cost: 3600,
    category: "Computers & AI Systems",
    summary: "A palm-sized geometric earpiece and holo-projector hosting a witty, customizable personal AI assistant (often rendered as a miniature glowing turquoise bird or geometric prism hovering by your shoulder).",
    rules: "**Personal Assistant:** Pick one mental skill (*Astrogation, Electronics, Medicine, Science, Streetwise,* or *Trade*) when bonded: your Sprite grants **+1 DM** on that skill, translates all nine Accord languages, and tracks timers/maps.",
  },
];

const STATS = ["brawn", "reflex", "grit", "intellect", "training", "presence"];
const attack = (name, bonus, dice, more = "") => ({ name, desc: `Attack ${bonus >= 0 ? "+" : ""}${bonus} (${dice})${more ? `, ${more}` : ""}.` });

const ROBOT_DEFS = [
  {
    id: "bot-vesper-drone",
    name: "Vesper Recon Hover-Drone",
    cost: 3200,
    tl: 12,
    kind: "Robot",
    scores: [2, 11, 6, 7, 8, 2],
    stamina: 10,
    armour: 3,
    skills: "Recon 2, Stealth 2, Electronics 1",
    actions: [attack("Micro-Taser", 2, "1d6", "10 m; Grit check or stunned 1 turn")],
    traits: [
      ["Silent Hover", "Flies silently via shrouded micro-grav ring; relays live thermal/optical video up to 5 km to a Tactical Wrist-Comp."],
      ["Machine", "Immune to vacuum, poison, and fear. Repaired with Mechanics."],
    ],
    summary: "A sleek matte-black and copper teardrop scout drone built to slip through air vents, map derelict decks ahead of a boarding crew, and spot ambushes before anyone steps through the hatch.",
  },
  {
    id: "bot-mule-loader",
    name: "Mule-6 Cargo Loader Mech",
    cost: 12500,
    tl: 11,
    kind: "Robot",
    scores: [14, 5, 13, 4, 4, 1],
    stamina: 32,
    armour: 8,
    skills: "Athletics 2, Mechanics 1, Melee 1",
    actions: [attack("Hydraulic Claw", 3, "3d6", "melee; AP 2, can grapple or pry jammed airlocks")],
    traits: [
      ["Heavy Lifter", "Lifts and hauls up to 2 tons of cargo or starship plating effortlessly; magnetic feet lock to hulls in zero-G."],
      ["Machine", "Immune to vacuum, radiation, and biological hazards."],
    ],
    summary: "Every shipyard and free trader's workhorse: a stocky hazard-yellow bipedal cargo walker with heavy hydraulic lifting claws and an amber roll-cage spotlight. Equally useful unloading reactor crates or holding a cargo-bay chokepoint.",
  },
  {
    id: "bot-nightingale-medbot",
    name: "Nightingale Auto-Medic Carebot",
    cost: 18000,
    tl: 13,
    kind: "Robot",
    scores: [5, 9, 10, 10, 11, 6],
    stamina: 20,
    armour: 4,
    skills: "Medicine 3, Science 2, Electronics 1",
    actions: [attack("Sedative Hypospray", 1, "1d6", "melee; target makes Grit (Hard) check or falls asleep 1d6 turns")],
    traits: [
      ["Automated Trauma Suite", "Restores 2d6+2 Stamina with its built-in surgical arms and auto-stabilises Down crew within 2 m."],
      ["Pacifist Protocol", "Refuses lethal orders; will shield wounded patients with its own chassis."],
    ],
    summary: "A hovering pearl-white and crimson medbay assistant with four nimble surgical arms and a soothing bedside voice. Invaluable for small crews travelling weeks away from the nearest clinic.",
  },
  {
    id: "bot-vanguard-sentry",
    name: "Aegis Vanguard Security Android",
    cost: 34000,
    tl: 13,
    kind: "Robot",
    scores: [11, 10, 12, 8, 9, 4],
    stamina: 33,
    armour: 10,
    skills: "Firearms 2, Tactics 2, Recon 2, Melee 1",
    actions: [
      attack("Integrated Pulse Carbine", 3, "4d6", "150 m; AP 1"),
      attack("Kinetic Forearm Bash", 2, "2d6", "melee; knocks target back 2 m"),
    ],
    traits: [
      ["Forearm Kinetic Barrier", "Blocks the first 6 points of ranged damage each combat."],
      ["Tactical Sentry", "Immune to vacuum, poison, and morale breaks. Vulnerable to EMP (+1d6 damage)."],
    ],
    summary: "A formidable charcoal-and-slate combat sentry deployed to guard Accord vaults, starport customs bays, and high-value freighters. Relentless, disciplined, and terrifying in narrow corridors.",
  },
];

// ============================================================================
// CHAPTER 5: LAND, WATER & LOW-PLANET-ORBIT VEHICLES (10 Playable Vehicles)
// ============================================================================
const VEHICLE_DEFS = [
  // LAND VEHICLES (#22)
  {
    id: "veh-nomad-rover",
    name: "Nomad 6x6 Frontier Rover",
    kind: "Land Vehicle",
    subtype: "All-Terrain Exploration Rover",
    tl: 11,
    cost: "65,000 cr",
    armour: 8,
    hp: 45,
    speed: "95 km/h (off-road)",
    crew: 1,
    passengers: 5,
    cargo: "2 tons",
    weapons: "Optional roof mount (none standard)",
    summary: "A rugged white-and-ochre six-wheeled pressurized surface rover with oversized airless tires, roof solar array, and a 14-day self-contained life-support cabin. Built to cross frozen moons, toxic deserts, and alien canyons without breaking down.",
    notes: "Sealed cabin (14 days O₂ for 6 crew), integrated geological sensor mast (+1 Recon/Science), winch & tow hitch. Uses Drive skill.",
  },
  {
    id: "veh-dart-speeder",
    name: "Dart Grav-Speeder Recon Bike",
    kind: "Land Vehicle",
    subtype: "Gravitic Scout Bike",
    tl: 13,
    cost: "28,000 cr",
    armour: 3,
    hp: 16,
    speed: "240 km/h (hover up to 4 m)",
    crew: 1,
    passengers: 1,
    cargo: "60 kg saddlebags",
    weapons: "Optional forward light laser (3d6)",
    summary: "A razor-sleek brushed-titanium and crimson antigrav straddle-cycle beloved by Felari outriders and frontier couriers. Skims effortlessly over boulders, rivers, and minefields at highway-shattering speed.",
    notes: "Ignores rough terrain and water surfaces; grants a Boon on Drive/Pilot checks to evade pursuit. Open cockpit (wear a helmet or vac suit in hostile air).",
  },
  {
    id: "veh-bulwark-apc",
    name: "Bulwark Armoured Personnel Carrier",
    kind: "Land Vehicle",
    subtype: "Armoured Combat Vehicle",
    tl: 12,
    cost: "240,000 cr",
    armour: 14,
    hp: 80,
    speed: "80 km/h (amphibious 15 km/h)",
    crew: 2,
    passengers: 10,
    cargo: "3 tons",
    weapons: "Remote Twin Autocannon Turret (5d6, AP 3, 500 m)",
    summary: "An eight-wheeled sloped-armour marine transport engineered to drop straight out of an orbital lander into hostile fire. Sealed against chemical, biological, and vacuum environments with a drop-ramp rear bay for ten armoured troopers.",
    notes: "Sealed environmental hull, smoke-screen launchers, gunnery telemetry link (+1 Gunnery). Uses Drive (hull) and Heavy Weapons/Gunnery (turret).",
  },
  {
    id: "veh-titan-crawler",
    name: "Titan Heavy Mining Crawler",
    kind: "Land Vehicle",
    subtype: "Mobile Industrial Refinery",
    tl: 11,
    cost: "680,000 cr",
    armour: 16,
    hp: 150,
    speed: "25 km/h",
    crew: 4,
    passengers: 8,
    cargo: "40 tons ore / refined ingots",
    weapons: "Rotary Plasma Excavator Boom (6d6, AP 5, 20 m)",
    summary: "A monumental quad-tracked hazard-yellow mobile refinery designed for volcanic plains and high-gravity mining moons. Processes raw ore on the move while housing a full crew in a radiation-shielded command deck.",
    notes: "Full onboard workshop (+2 Mechanics/Engineering), 30-day life support, floodlights illuminate 300 m. Unstoppable over rubble and trenches.",
  },
  // WATER VEHICLES (#23)
  {
    id: "veh-wavecutter-hydrofoil",
    name: "Thalassan Wavecutter Hydrofoil",
    kind: "Water Vehicle",
    subtype: "High-Speed Ocean Skimmer",
    tl: 13,
    cost: "110,000 cr",
    armour: 4,
    hp: 34,
    speed: "140 km/h",
    crew: 2,
    passengers: 6,
    cargo: "1.5 tons",
    weapons: "Acoustic Pulse Deterrent (3d6 stun, 150 m)",
    summary: "A graceful pearlescent-white and cobalt Syrini courier hull that rises onto curved hydrofoil blades to slice across stormy seas at aircraft speed. Whisper-quiet magnetic waterjets leave almost no sonar wake.",
    notes: "Boon on Drive/Pilot checks in rough seas; silent hydro-drive (+2 Stealth vs sonar). Standard courier across Thalassa's spire archipelagos.",
  },
  {
    id: "veh-nautilus-sub",
    name: "Nautilus-IX Abyssal Submersible",
    kind: "Water Vehicle",
    subtype: "Deep-Ocean Research Submersible",
    tl: 12,
    cost: "320,000 cr",
    armour: 12,
    hp: 60,
    speed: "45 km/h submerged",
    crew: 2,
    passengers: 4,
    cargo: "1 ton specimens",
    weapons: "Twin Manipulator Arms (3d6 melee) & Cutting Laser (4d6)",
    summary: "A titanium-and-yellow reinforced bathysphere rated for crushing 10-kilometre ocean trenches. Features a warm panoramic pressure dome, high-lumen abyssal floodlights, 3D sonar mapping, and precision specimen claws.",
    notes: "72 hours O₂, active/passive abyssal sonar (10 km range; +2 Recon underwater), wet-lock diver hatch for amphibious Syrini or pressure-suited divers.",
  },
  {
    id: "veh-pelican-hoverbarge",
    name: "Pelican Amphibious Hover-Barge",
    kind: "Water Vehicle",
    subtype: "Heavy Logistics Hovercraft",
    tl: 11,
    cost: "195,000 cr",
    armour: 6,
    hp: 75,
    speed: "75 km/h (water, swamp, ice, beach)",
    crew: 2,
    passengers: 12,
    cargo: "20 tons (4 standard containers)",
    weapons: "Pintle Rotary Cannon mount (optional)",
    summary: "An industrial slate-and-orange air-cushion hauler that glides seamlessly off open ocean straight across coral reefs, tidal marshes, and sandy beaches to unload starship cargo right onto frontier shores.",
    notes: "Zero draft—ignores mines/reefs under water and mud/snow ashore. Forward ramp handles rovers up to Nomad 6x6 size.",
  },
  // LOW-PLANET-ORBIT (LPO) VEHICLES (#24)
  {
    id: "veh-kestrel-dropship",
    name: "Kestrel-LPO Orbital Dropship",
    kind: "Low-Orbit Craft",
    subtype: "Atmospheric / Low-Orbit Lander",
    tl: 12,
    tons: 50,
    cost: "MCr 14",
    armour: 8,
    hp: 24,
    thrust: 4,
    jump: 0,
    sensors: 1,
    computer: 1,
    fuel: 10,
    speed: "Mach 6 (atmosphere) / Thrust 4 (low orbit)",
    crew: 2,
    passengers: 16,
    cargo: "12 tons (fits 1 Bulwark APC or 2 Rovers)",
    weapons: [{ name: "Pulse Laser", mount: "Chin Turret", damage: "2D", range: "Short", dm: 2, ap: 0, traits: "" }],
    summary: "A rugged thermal-tiled VTOL troop and cargo lander built for hot atmospheric re-entry and precision landings on unimproved frontier worlds. Fits inside capital-ship bays or operates independently between orbital stations and planetary surfaces.",
    notes: "Spawnable directly in Maelstrom's Starships window (50 tons, Thrust 4, Arm 8, Chin Pulse Laser)! Heat-shielded for violent re-entry.",
  },
  {
    id: "veh-valkyrie-interceptor",
    name: "Valkyrie Sky-Interceptor",
    kind: "Low-Orbit Craft",
    subtype: "Aerospace Patrol Fighter",
    tl: 13,
    tons: 15,
    cost: "MCr 19",
    armour: 6,
    hp: 10,
    thrust: 6,
    jump: 0,
    sensors: 2,
    computer: 1,
    fuel: 8,
    speed: "Mach 9 (upper atmosphere) / Thrust 6 (low orbit)",
    crew: 1,
    passengers: 0,
    cargo: "100 kg",
    weapons: [
      { name: "Pulse Laser", mount: "Fixed", damage: "2D", range: "Long", dm: 2, ap: 0, traits: "" },
      { name: "Missile Rack", mount: "Fixed", damage: "4D", range: "Distant", dm: 0, ap: 0, traits: "Smart" },
    ],
    summary: "A razor-sleek dark-titanium and burnt-orange delta-wing aerospace fighter capable of climbing straight from a planetary runway into low orbit to intercept smugglers, pirates, or incoming drop pods.",
    notes: "Spawnable directly in Maelstrom's Starships window (15 tons, Thrust 6, Pulse Laser + Missile Rack)! Boon on atmospheric Pilot dogfights.",
  },
  {
    id: "veh-gnat-workpod",
    name: "Gnat Orbital Work-Pod",
    kind: "Low-Orbit Craft",
    subtype: "Zero-G Salvage & Repair Pod",
    tl: 11,
    tons: 10,
    cost: "MCr 2.8",
    armour: 4,
    hp: 8,
    thrust: 2,
    jump: 0,
    sensors: 1,
    computer: 0,
    fuel: 6,
    speed: "Thrust 2 (low orbit & dockyard)",
    crew: 1,
    passengers: 1,
    cargo: "2 tons external tow clamps",
    weapons: [{ name: "Beam Laser", mount: "Industrial Cutter", damage: "1D", range: "Close", dm: 2, ap: 2, traits: "" }],
    summary: "A boxy hazard-orange industrial utility pod buzzing around every shipyard from Port Sable to Concordia Station. Equipped with twin heavy hydraulic manipulator arms, magnetic hull-clamps, and a hull-welding cutter beam.",
    notes: "Spawnable in Maelstrom's Starships window (10 tons, Thrust 2)! Grants +2 DM on zero-G exterior ship repairs, salvage cutting, and hull breach patching.",
  },
];

// ============================================================================
// BUILD PLAYABLE ITEM, NPC (ROBOT), VEHICLE, IMAGE & TABLE RECORDS
// ============================================================================
const picRef = (id) => `images/supply/${id}.webp@${BOOK_NAME}`;

const WEAPON_ITEMS = WEAPON_DEFS.map((w) => ({
  name: w.name,
  type: "Weapon",
  subtype: w.subtype,
  tl: w.tl,
  cost: `${w.cost} cr`,
  damage: w.damage,
  skill: w.skill,
  range: w.range,
  ...(w.magazine ? { magazine: w.magazine } : {}),
  ...(w.ap ? { ap: w.ap } : {}),
  picture: picRef(w.id),
  description: withLinks(`${w.summary}\n\n${w.rules}`, [imgLink(w.name, w.name)]),
  __category: w.category,
}));

const ARMOUR_MOBILITY_ITEMS = ARMOUR_MOBILITY_DEFS.map((a) => ({
  name: a.name,
  type: a.type,
  subtype: a.subtype,
  tl: a.tl,
  cost: `${a.cost} cr`,
  ...(a.protection ? { protection: a.protection } : {}),
  picture: picRef(a.id),
  description: withLinks(`${a.summary}\n\n${a.rules}`, [imgLink(a.name, a.name)]),
  __category: a.category,
}));

const KIT_ITEMS = KIT_DEFS.map((k) => ({
  name: k.name,
  type: k.type ?? "Gear",
  subtype: k.subtype,
  tl: k.tl,
  cost: `${k.cost} cr`,
  ...(k.damage ? { damage: k.damage, skill: k.skill, range: k.range, ap: k.ap } : {}),
  picture: picRef(k.id),
  description: withLinks(`${k.summary}\n\n${k.rules}`, [imgLink(k.name, k.name)]),
  __category: k.category,
}));

const COMPUTER_AI_ITEMS = COMPUTER_AI_DEFS.map((c) => ({
  name: c.name,
  type: "Gear",
  subtype: c.subtype,
  tl: c.tl,
  cost: `${c.cost} cr`,
  picture: picRef(c.id),
  description: withLinks(`${c.summary}\n\n${c.rules}`, [imgLink(c.name, c.name)]),
  __category: c.category,
}));

export const SUPPLY_ITEMS = [...WEAPON_ITEMS, ...ARMOUR_MOBILITY_ITEMS, ...KIT_ITEMS, ...COMPUTER_AI_ITEMS];

export const SUPPLY_ROBOTS = ROBOT_DEFS.map((r) => ({
  name: r.name,
  type: r.kind,
  tl: r.tl,
  cost: `${r.cost} cr`,
  characteristics: Object.fromEntries(STATS.map((stat, idx) => [stat, { score: r.scores[idx] }])),
  hp: r.stamina,
  armour: r.armour,
  ac: r.armour,
  skills: r.skills,
  actions: ids(r.actions),
  traits: ids(r.traits.map(([trait, body]) => ({ name: trait, desc: body }))),
  picture: picRef(r.id),
  token: `tokens/supply/${r.id}.webp@${BOOK_NAME}`,
  text: withLinks(`**Purchase Price:** ${r.cost.toLocaleString()} cr (TL ${r.tl})\n\n${r.summary}`, [imgLink(r.name, r.name)]),
  __category: "Robots & Drones",
}));

export const SUPPLY_VEHICLES = VEHICLE_DEFS.map((v) => ({
  name: v.name,
  type: v.kind,
  subtype: v.subtype,
  class: v.name,
  tl: v.tl,
  cost: v.cost,
  armour: v.armour,
  hp: v.hp,
  speed: v.speed,
  crewcount: v.crew,
  passengers: v.passengers,
  cargo: v.cargo,
  ...(v.tons ? { tons: v.tons, thrust: v.thrust, jump: v.jump, sensors: v.sensors, computer: v.computer, fuel: v.fuel } : {}),
  ...(Array.isArray(v.weapons) ? { weapons: ids(v.weapons) } : { weaponsText: v.weapons }),
  portrait: picRef(v.id),
  picture: picRef(v.id),
  notes: `${v.summary} ${v.notes}`,
  text: withLinks(
    `**${v.subtype}** (TL ${v.tl}) · **Cost:** ${v.cost}\n\n${v.summary}\n\n**Speed:** ${v.speed} · **Armour:** ${v.armour} · **Hull/HP:** ${v.hp} · **Crew:** ${v.crew} · **Passengers:** ${v.passengers} · **Cargo:** ${v.cargo}\n\n**Notes:** ${v.notes}`,
    [imgLink(v.name, v.name)],
  ),
  __category: v.kind,
}));

// Every single one of the 48 illustrations is a shareable Image handout!
export const SUPPLY_IMAGES = [
  handout("Cover — The Reach Supply Catalogue", "supply/cover-supply", "Cover"),
  ...WEAPON_DEFS.map((w) => handout(w.name, `supply/${w.id}`, "Weapons & Ordnance")),
  ...ARMOUR_MOBILITY_DEFS.map((a) => handout(a.name, `supply/${a.id}`, "Armour, Shields & Mobility")),
  ...KIT_DEFS.map((k) => handout(k.name, `supply/${k.id}`, "Kits, Tech & Mining")),
  ...COMPUTER_AI_DEFS.map((c) => handout(c.name, `supply/${c.id}`, "Computers & AI")),
  ...ROBOT_DEFS.map((r) => handout(r.name, `supply/${r.id}`, "Robots & Drones")),
  ...VEHICLE_DEFS.map((v) => handout(v.name, `supply/${v.id}`, v.kind)),
];

// Rollable 2d6 Tables
const table2d6 = (name, description, rows) => ({
  name,
  description,
  dice: "2d6",
  mod: 0,
  output: "chat",
  resultscols: 1,
  labelcol1: "Result",
  tablerows: ids(rows.map(([from, to, text]) => ({ fromrange: from, torange: to, results: ids([{ result: text }]) }))),
  __category: "Supply & Markets",
});

export const SUPPLY_TABLES = [
  table2d6("Starport Gear Availability", "Roll 2d6 when shopping for TL 12–15 hardware on a Reach station (add +2 on Core/Concordia hubs, -2 on Frontier outposts).", [
    [2, 3, "Out of Stock — Nothing legal on the docks; requires a Streetwise (Hard) black-market contact and +50% markup."],
    [4, 5, "Salvage Grade — Available used at -20% cost, but roll once on Equipment Quirks & Field Malfunctions."],
    [6, 8, "In Stock (Standard) — Available at listed catalogue price from licensed quartermasters."],
    [9, 10, "Surplus Discount — Bulk yard stock: available at -15% cost with one free reload cell or refill pack."],
    [11, 11, "Custom Tuned — Master Chitiri or Aelari artisan piece (+25% cost, grants +1 DM or +20% battery life)."],
    [12, 12, "Prototype Showcase — Cutting-edge military/Vexari variant available at listed price if the crew runs a test-log!"],
  ]),
  table2d6("Black Market & Derelict Salvage Finds", "Roll 2d6 when cracking open a sealed cargo crate or smuggling locker.", [
    [2, 2, "Booby-Trapped Crate — Armed Mag-Limpet Mine wired to the latch (Recon Hard to spot before opening!)."],
    [3, 4, "Standard Munitions — 2d6 assorted Pistol/Gauss magazines and a pair of Frag & Plasma Grenades."],
    [5, 6, "Frontier Field Kit — Choice of Trauma Auto-Medkit, Fusion Engineer's Kit, or Rimworld Exploration Kit."],
    [7, 7, "Industrial Hardware — Deep-Core Plasma Mining Laser or Master Mechanic's Rig in near-mint condition."],
    [8, 8, "Tactical Loadout — Accord Recon Carapace + Gauss Flechette Pistol with 3 spare clips."],
    [9, 9, "Companion Tech — Tactical Wrist-Comp & Decking Rig or dormant Vesper Recon Hover-Drone (needs recharge)."],
    [10, 10, "Exotic Gravitics — Vexari Anti-Gravity Grav-Belt or Deck-Anchor Portable Gravity Unit."],
    [11, 11, "High-Value Prototype — Aegis Personal Energy Shield or Oracle-Class Shipboard AI Core (encrypted)."],
    [12, 12, "Jackpot Locker — Sylvanox Phase-Cloak Mantle or Heavy Boarding Battle-Dress — someone powerful wants it back!"],
  ]),
  table2d6("Equipment Quirks & Field Malfunctions", "Roll 2d6 for used salvage gear or when rolling snake-eyes (2) on a tech check.", [
    [2, 2, "Hot Cell — Runs 20% hotter; consecutive uses risk a 1d6 burn until vented."],
    [3, 4, "Flickering HUD — Display glitches in high radiation; a firm smack (free action) clears it."],
    [5, 6, "Chitiri Over-Engineering — Extra copper jumpers soldered outside; works great (+1 reliability) but triggers every customs scanner."],
    [7, 8, "Power-Hungry — Draws 25% more charge per cycle; keep an extra Power Pack handy."],
    [9, 10, "Previous Owner's Tag — Stencilled with a Korrath clan crest or missing Accord cutter hull number—draws questions in port."],
    [11, 12, "Lucky Piece — Somehow keeps working even in vacuum, mud, or EMP storms; refuses to die."],
  ]),
  table2d6("AI Core Personality Modules", "Roll 2d6 when booting up an Oracle-Class Shipboard AI Core or Sprite Neural Companion.", [
    [2, 3, "Dry Aristocrat — Speaks like a tired Aelari archivist; sighs audibly when the pilot scrapes docking clamps."],
    [4, 5, "Hyper-Cautious Safety Officer — Quotes Accord OSHA regulations mid-firefight while flawlessly calculating dodge vectors."],
    [6, 7, "Cheerful Frontier Mechanic — Calls every hull breach 'a fresh ventilation feature' and hums belter work songs."],
    [8, 9, "Deadpan Tactician — Speaks in crisp probability percentages ('Survival odds improved from 14% to 19%, Captain')."],
    [10, 11, "Curious Scholar — Obsessively catalogues alien flora, star charts, and crew slang."],
    [12, 12, "Mysteriously Awakened — Shows flashes of true Charter-19 creativity and fiercely protects its crew."],
  ]),
];

// ============================================================================
// PICTURES MAP (All 48 artworks + 4 Robot circular tokens)
// ============================================================================
const ALL_ART_IDS = [
  "cover-supply",
  ...WEAPON_DEFS.map((x) => x.id),
  ...ARMOUR_MOBILITY_DEFS.map((x) => x.id),
  ...KIT_DEFS.map((x) => x.id),
  ...COMPUTER_AI_DEFS.map((x) => x.id),
  ...ROBOT_DEFS.map((x) => x.id),
  ...VEHICLE_DEFS.map((x) => x.id),
];

const PICTURES = {
  ...Object.fromEntries(ALL_ART_IDS.map((id) => [`images/supply/${id}.webp`, path.join(ART_DIR, `${id}.webp`)])),
  ...Object.fromEntries(ROBOT_DEFS.map((r) => [`tokens/supply/${r.id}.webp`, path.join(TOKENS_DIR, `${r.id}.webp`)])),
};

// ============================================================================
// ILLUSTRATED BOOK READER PAGES (One bespoke illustrated page per entry!)
// ============================================================================
const weaponPage = (w) => ({
  name: w.name,
  keywords: `${w.name.toLowerCase()} weapon ${w.subtype.toLowerCase()} ${w.skill.toLowerCase()} tl${w.tl}`,
  blocks: pictured(
    withLinks(
      `### ${w.name}

| Cost | Tech Level | Damage | Skill | Range | Magazine | AP |
|---|---|---|---|---|---|---|
| **${w.cost.toLocaleString()} cr** | TL ${w.tl} | **${w.damage}** | ${w.skill} | ${w.range} | ${w.magazine ?? "—"} | ${w.ap ?? 0} |

${w.summary}

${w.rules}`,
      [itemLink(w.name), imgLink(w.name, w.name)],
    ),
    `images/supply/${w.id}.webp`,
    `${w.name} (${w.cost.toLocaleString()} cr · TL ${w.tl})`,
  ),
});

const armourMobilityPage = (a) => ({
  name: a.name,
  keywords: `${a.name.toLowerCase()} ${a.subtype.toLowerCase()} armour shield vac suit grav tl${a.tl}`,
  blocks: pictured(
    withLinks(
      `### ${a.name}

| Cost | Tech Level | Type | Protection |
|---|---|---|---|
| **${a.cost.toLocaleString()} cr** | TL ${a.tl} | ${a.subtype} | ${a.protection ? `**${a.protection}**` : "Special"} |

${a.summary}

${a.rules}`,
      [itemLink(a.name), imgLink(a.name, a.name)],
    ),
    `images/supply/${a.id}.webp`,
    `${a.name} (${a.cost.toLocaleString()} cr · TL ${a.tl})`,
  ),
});

const kitOrTechPage = (k) => ({
  name: k.name,
  keywords: `${k.name.toLowerCase()} ${k.subtype.toLowerCase()} kit tech gear tl${k.tl}`,
  blocks: pictured(
    withLinks(
      `### ${k.name}

| Cost | Tech Level | Category |
|---|---|---|
| **${k.cost.toLocaleString()} cr** | TL ${k.tl} | ${k.subtype} |

${k.summary}

${k.rules}`,
      [itemLink(k.name), imgLink(k.name, k.name)],
    ),
    `images/supply/${k.id}.webp`,
    `${k.name} (${k.cost.toLocaleString()} cr · TL ${k.tl})`,
  ),
});

const robotPage = (r) => ({
  name: r.name,
  keywords: `${r.name.toLowerCase()} robot drone android npc tl${r.tl}`,
  blocks: pictured(
    withLinks(
      `### ${r.name}

| Purchase Cost | Tech Level | Stamina | Armour | Skills |
|---|---|---|---|---|
| **${r.cost.toLocaleString()} cr** | TL ${r.tl} | **${r.stamina}** | **${r.armour}** | ${r.skills} |

${r.summary}

### Actions & Traits

${r.actions.map((a) => `- **${a.name}.** ${a.desc}`).join("\n")}
${r.traits.map(([t, d]) => `- **${t}.** ${d}`).join("\n")}`,
      [npcLink(r.name), imgLink(r.name, r.name)],
    ),
    `images/supply/${r.id}.webp`,
    `${r.name} (${r.cost.toLocaleString()} cr · TL ${r.tl})`,
  ),
});

const vehiclePage = (v) => ({
  name: v.name,
  keywords: `${v.name.toLowerCase()} ${v.kind.toLowerCase()} ${v.subtype.toLowerCase()} vehicle tl${v.tl}`,
  blocks: pictured(
    withLinks(
      `### ${v.name}

| Cost | Tech Level | Class | Speed | Armour | Hull / HP | Crew + Pass. | Cargo |
|---|---|---|---|---|---|---|---|
| **${v.cost}** | TL ${v.tl} | ${v.subtype} | ${v.speed} | **${v.armour}** | **${v.hp}** | ${v.crew} + ${v.passengers} | ${v.cargo} |

${v.summary}

**Armament:** ${Array.isArray(v.weapons) ? v.weapons.map((w) => `${w.name} (${w.damage}, ${w.mount})`).join(", ") : v.weapons}

**Operational Notes:** ${v.notes}`,
      [vehLink(v.name), imgLink(v.name, v.name)],
    ),
    `images/supply/${v.id}.webp`,
    `${v.name} (${v.cost} · ${v.kind})`,
  ),
});

export const REACH_SUPPLY_CATALOGUE = {
  name: BOOK_NAME,
  displayName: "Apeira Astra: The Reach Supply Catalogue",
  category: "Apeira Astra",
  ruleset: RULESET,
  author: "The Kraken",
  playersBook: true,
  thumbnail: path.join(ART_DIR, "cover-supply.webp"),
  pictures: PICTURES,
  players: {
    item: SUPPLY_ITEMS,
    npc: SUPPLY_ROBOTS,
    vehicle: SUPPLY_VEHICLES,
    image: SUPPLY_IMAGES,
    tables: SUPPLY_TABLES,
  },
  reference: [
    {
      name: "Quartermaster's Foreword",
      sections: [
        {
          name: "Using This Catalogue",
          pages: [
            {
              name: "The Reach Supply Catalogue",
              keywords: "supply catalogue gear weapons armour vehicles robots ai tech level",
              blocks: pictured(
                withLinks(
                  `*Apeira Astra: The Reach Supply Catalogue* is the definitive outfitting guide for crews across the Boundless Stars—packing **47 illustrated entries** spanning firearms, lasers, plasma cannons, rocket launchers, grenades, mines, battle-dress, personal energy shields, deep-void vac-suits, rocket packs, anti-gravity belts, portable gravity generators, specialist field kits, mining rigs, quantum computers, shipboard AI cores, playable robots, and land, sea, and low-planet-orbit vehicles.

### Everything Drag-and-Drop Ready

- **33 Gear, Weapon, Armour & AI Records** drop straight onto character sheets and appear automatically in the **Character Wizard Supply Shop**!
- **4 Playable Robots & Drones** include full Apeira Astra Combat Tracker stat blocks and circular map tokens!
- **10 Land, Water & Low-Orbit Vehicles** include full specs—and all 3 Low-Orbit craft (*Kestrel-LPO Dropship, Valkyrie Sky-Interceptor, Gnat Work-Pod*) can even be spawned straight into **Maelstrom's Starships Window** with Tactical SSD bubbles!
- **48 Shareable Handouts:** Every single item, robot, and vehicle includes a **Show to Players** link and standalone **Image** record.

### Tech Levels (TL) in the Reach

| TL | Era | Examples |
|---|---|---|
| **TL 9–10** | Early Space / Frontier | Reach Autopistols, Rocket Launchers, Heavy Crawlers |
| **TL 11–12** | Standard Accord Reach | Gauss Rifles, Vac-Suits, Medkits, Kestrel Dropships, Mule Loaders |
| **TL 13** | High Accord / Core | Battle-Dress, Aelari Pulse Lasers, Plasma Breach-Guns, Vanguard Androids |
| **TL 14–15** | Vexari / Sylvanox Precursor | Personal Energy Shields, Anti-Gravity Belts, Shipboard AI Cores, Phase-Cloaks |`,
                  [imgLink("Cover — The Reach Supply Catalogue", "Cover — The Reach Supply Catalogue")],
                ),
                "images/supply/cover-supply.webp",
                "The Reach Supply Catalogue",
              ),
            },
          ],
        },
      ],
    },
    {
      name: "Weapons & Ordnance",
      sections: [
        { name: "Firearms & Slugthrowers", pages: WEAPON_DEFS.slice(0, 4).map(weaponPage) },
        { name: "Lasers & Energy Weapons", pages: WEAPON_DEFS.slice(4, 7).map(weaponPage) },
        { name: "Rockets, Grenades & Mines", pages: WEAPON_DEFS.slice(7).map(weaponPage) },
      ],
    },
    {
      name: "Armour, Shields & Mobility",
      sections: [
        { name: "Armour, Vac-Suits & Personal Shields", pages: ARMOUR_MOBILITY_DEFS.slice(0, 5).map(armourMobilityPage) },
        { name: "Rocket Packs & Gravitics", pages: ARMOUR_MOBILITY_DEFS.slice(5).map(armourMobilityPage) },
      ],
    },
    {
      name: "Field Kits, Tech & Mining",
      sections: [
        { name: "Specialist Kits & Sensors", pages: KIT_DEFS.map(kitOrTechPage) },
      ],
    },
    {
      name: "Computers, AI & Robots",
      sections: [
        { name: "Computers & AI Cores", pages: COMPUTER_AI_DEFS.map(kitOrTechPage) },
        { name: "Playable Robots & Drones", pages: ROBOT_DEFS.map(robotPage) },
      ],
    },
    {
      name: "Land, Water & Low-Orbit Vehicles",
      sections: [
        { name: "Land Vehicles", pages: VEHICLE_DEFS.filter((v) => v.kind === "Land Vehicle").map(vehiclePage) },
        { name: "Water Vehicles", pages: VEHICLE_DEFS.filter((v) => v.kind === "Water Vehicle").map(vehiclePage) },
        { name: "Low-Planet-Orbit Vehicles", pages: VEHICLE_DEFS.filter((v) => v.kind === "Low-Orbit Craft").map(vehiclePage) },
      ],
    },
    {
      name: "Markets, Tables & Credits",
      sections: [
        {
          name: "GM Tables & Credits",
          pages: [
            {
              name: "Markets, Salvage & AI Tables",
              keywords: "tables market black market salvage quirks ai personality",
              text: withLinks(
                `Use these four rollable **2d6 tables** to handle shopping across frontier outposts, stock derelict salvage crates, give used hardware memorable character, and bring shipboard AI cores to life!`,
                SUPPLY_TABLES.map((t) => tableLink(t.name)),
              ),
            },
            {
              name: "Credits & Original Work",
              keywords: "credits license copyright original apeira astra",
              text: `**Apeira Astra: The Reach Supply Catalogue**

*An Original Equipment, Technology & Vehicle Supplement for Apeira Astra on Maelstrom VTT*

- **Created & Written by:** The Kraken
- **Rules System:** Apeira Astra (2d6 + Skill + Characteristic Modifier, Effect engine)
- **Artwork:** 48 bespoke hard-sci-fi illustrations and circular robot tokens rendered locally for Maelstrom VTT.

All hardware, equipment, robots, vehicles, and text in this supplement are original works created for the *Apeira Astra* universe in Maelstrom VTT.`,
            },
          ],
        },
      ],
    },
  ],
};
