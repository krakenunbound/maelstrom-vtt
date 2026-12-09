// Apeira Astra: The Wayfarer's Guide to the Boundless Stars
// Solar system archetypes, planet & habitat types, 8 iconic original hubs
// (Concordia Diplomatic Ring Station, Aurelia Floating Star-Spire, Neo-Veridia
// Sky-Metropolis, Colonial Exodus Fleet, Accord Explorer Fleet HQ, Orris Gate
// Nexus Vault, Cinder-Spindle Bazaar, Event Horizon Cantina), Hitchhiker's-
// inspired Wayfarer survival etiquette, and a full 2d6 Sector & World Builder.
// Every single entry carries a bespoke local ComfyUI illustration and a
// standalone shareable Image handout record!
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handout, ids, md, pictured, rich, slug } from "../lib/fg.mjs";
import { RULESET } from "./crew-handbook.mjs";

export const BOOK_NAME = "Apeira Astra The Wayfarer's Guide";
const ART_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "art", "wayfarers");

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const imgLink = (label, title) => `<link class="imagewindow" recordname="image.${slug(title)}@${BOOK_NAME}"><b>Show to Players: </b>${esc(label)}</link>`;
const tableLink = (name) => `<link class="table" recordname="tables.${slug(name)}@${BOOK_NAME}"><b>Rollable Table: </b>${esc(name)}</link>`;
const withLinks = (markdown, links) => rich(`${md(markdown).__rich}<linklist>${links.join("")}</linklist>`);

// ============================================================================
// CHAPTER 1: SOLAR SYSTEM ARCHETYPES (6 Illustrated Entries)
// ============================================================================
const SYSTEM_DEFS = [
  {
    id: "sys-main-sequence",
    name: "Golden Main-Sequence System",
    classCode: "Class G / K",
    hazard: "Low (Calm Stellar Wind)",
    summary: "Stable yellow-gold suns forming the densely populated heart of the Reach. Wide temperate belts support lush garden worlds, ring habitats, high-capacity Class A shipyards, and busy Accord trade corridors.",
    rules: "**Astrogation & Operations:** Standard fuel skimming at outer gas giants; **+1 DM** to Astrogation and Comms checks thanks to dense navigation beacon networks. Accord Patrol Cutters answer distress calls within **1d6 hours**.",
  },
  {
    id: "sys-binary-stars",
    name: "Twin-Sun Binary System",
    classCode: "Class F + M Binary",
    hazard: "Moderate (Double Gravity Wells & Flares)",
    summary: "Two suns dancing around a shared barycentre cast double shadows across crimson canyon worlds and weave luminous plasma bridges across the inner orbital plane—stunning on viewports and tricky on jump computers.",
    rules: "**Astrogation & Operations:** Plotting a Skein-Fold jump requires **Astrogation (Average 8+, -1 DM)** due to shifting gravity shadows. Periodic twin-star flares add **+1 SSD Heat** to ships operating unshielded inside Close solar orbit.",
  },
  {
    id: "sys-red-dwarf",
    name: "Crimson Dwarf Rim System",
    classCode: "Class M Red Dwarf",
    hazard: "Moderate (Tidally Locked Twilight Belts)",
    summary: "Dim crimson suns whose habitable planets orbit so close they become tidally locked—creating blazing sun-baked deserts on one hemisphere, glittering frozen glaciers on the far side, and thriving emerald twilight colonies along the perpetual sunset ring.",
    rules: "**Astrogation & Operations:** Stellar wind bursts disrupt long-range radio (**-1 DM to Sensors**). Frontier colonies along the terminator ring prize imported power cells and medical supplies (+25% trade margin!).",
  },
  {
    id: "sys-blue-nebula",
    name: "Sapphire Giant & Nursery Nebula",
    classCode: "Class O / B Hypergiant",
    hazard: "High (Ionized Dust & Blind Sensors)",
    summary: "Blinding sapphire-white stars lighting up cathedral-sized pillars of jewel-toned dust and newborn proto-planets. Rich in exotic fuel isotopes and ancient wrecks—and the favourite hiding place of Fang Corsairs.",
    rules: "**Astrogation & Operations:** Nebular interference cuts passive sensor range in half (**-2 DM to Sensors** beyond Medium range), making ambushes deadly. Scooping rare ionized fuel grants **+2 free SSD Fuel bubbles**!",
  },
  {
    id: "sys-pulsar-remnant",
    name: "Dead Pulsar & Ring-Gate Anchor",
    classCode: "Neutron Remnant",
    hazard: "Extreme (Radiation Sweeps)",
    summary: "A whirling white-violet stellar corpse slicing dark space with twin relativistic lighthouse beams. Precursor civilizations loved anchoring **Orris Orbital Super-Rings** near pulsars to harvest limitless rotational power.",
    rules: "**Astrogation & Operations:** Ships crossing the polar beam suffer **3D Radiation** straight through uncharged shields! Outside the beam cones, debris rings hide priceless TL 14–15 salvage and uncharted Super-Rings.",
  },
  {
    id: "sys-rogue-wanderer",
    name: "Dark-Space Rogue World",
    classCode: "Starless Nomad",
    hazard: "High (Deep Cold & Zero Resupply)",
    summary: "A lonely sunless planet drifting silently through interstellar black, kept faintly warm only by churning radioactive magma rifts beneath an obsidian crust—home to secret research vaults, smuggler caches, and forgotten Precursor bunkers.",
    rules: "**Astrogation & Operations:** Nearly invisible on standard star charts (**Astrogation Formidable 12+** without exact coordinates). Zero solar power; ships rely entirely on internal fusion reactors and fuel reserves.",
  },
];

// ============================================================================
// CHAPTER 2: PLANET & HABITAT TYPES (10 Illustrated Entries)
// ============================================================================
const PLANET_DEFS = [
  {
    id: "pln-garden",
    name: "Garden Paradise World",
    atmos: "Standard Breathable (O₂/N₂)",
    gravity: "0.9G – 1.1G",
    summary: "Sunlit turquoise rivers, emerald valleys, breathable blue skies, and clean glass-and-stone eco-arcologies. Garden worlds anchor Accord diplomacy, agriculture, and university shipyards—making them wealthy, well-policed, and heavily taxed.",
    hooks: "**Typical Trade:** Exports fine food, pharmaceuticals & luxury crafts; imports rare metals & starship parts. **Wayfarer Note:** Keep your plasma rifles locked in the ship's arms locker—Garden Law Levels average **6–8**!",
  },
  {
    id: "pln-ocean",
    name: "Archipelago Ocean World",
    atmos: "Standard Humid Breathable",
    gravity: "1.0G",
    summary: "Planet-wide sapphire seas broken only by coral atolls, floating white-and-cyan hydro-spire cities, and abyssal trench domes. Hydrofoils and submersible couriers replace wheeled rovers across endless sparkling waves.",
    hooks: "**Typical Trade:** Exports exotic seafood, bio-alchemical frost-kelp, and deuterium fuel. **Wayfarer Note:** Landing pads are floating ring-barges; watch for **Voltaic Tide-Rays** and sunken ruins!",
  },
  {
    id: "pln-desert",
    name: "Twin-Sun Desert Mesa World",
    atmos: "Dry Thin Breathable (Dust Filter Advised)",
    gravity: "0.85G",
    summary: "Towering red sandstone monoliths spanned by cable-hung markets, tall wind-catcher moisture towers, sand-skimmer convoys, and ancient wind-scoured Precursor vaults half-buried in ochre dunes.",
    hooks: "**Typical Trade:** Exports rare crystals, ancient relics & rugged frontier mercenaries; imports water purifiers & chilled rations. **Wayfarer Note:** Always carry twice the water your table planner suggests.",
  },
  {
    id: "pln-volcanic",
    name: "Volcanic Forge World",
    atmos: "Tainted / Ash-Thick (Respirator Required)",
    gravity: "1.2G",
    summary: "Black basalt continents laced with incandescent magma rivers harnessed by armoured geothermal smelting towers. Frontier shipyards rely on Forge Worlds for titanium hull plating and railgun tungsten.",
    hooks: "**Typical Trade:** Exports refined hull armour, heavy alloys & munitions; imports food, medical kits & atmosphere scrubbers. **Wayfarer Note:** Mind the **Basalt Maw-Worms** near outlying ore mines!",
  },
  {
    id: "pln-ice-moon",
    name: "Sub-Glacial Ice Moon",
    atmos: "Trace / Vacuum Surface (Vac-Suit Required)",
    gravity: "0.3G – 0.5G",
    summary: "Cracked crystal-blue ice crusts orbiting ringed gas giants, scored by turquoise cryo-geysers. Beneath ten kilometres of frozen shield lie dark warm oceans teeming with bioluminescent frost-kelp and hydrothermal research bases.",
    hooks: "**Typical Trade:** Exports cheap refined hydrogen fuel & cryo-biologics; imports heated hab-modules. **Wayfarer Note:** Low gravity doubles jumping distance—and triples how far a badly thrown wrench flies.",
  },
  {
    id: "pln-gas-cloudcity",
    name: "Gas Giant & Floating Cloud City",
    atmos: "Crushing Hydrogen/Helium Outside (Pressurized Domes)",
    gravity: "1.0G Buoyant Platforms",
    summary: "Buoyant pearl-and-gold refinery platforms drifting gracefully amid golden-amber upper storm canyons while starships skim free hydrogen fuel straight from the clouds—and **Cloud-Sea Sky-Mantas** glide past the promenade windows.",
    hooks: "**Typical Trade:** Exports cheap fuel, exotic gases & stealth polymers; imports everything solid. **Wayfarer Note:** Never drop your keys over the promenade rail—the nearest solid floor is 40,000 km down.",
  },
  {
    id: "pln-shattered-belt",
    name: "Shattered Asteroid Belt & Hollowed Rock Ports",
    atmos: "Vacuum (Spin-Habitat Tunnels)",
    gravity: "0.0G – 0.3G Spin",
    summary: "Thousands of tumbling nickel-iron boulders connected by neon-lit zero-G tether cables, hollowed mining taverns, and hidden salvage yards where nobody asks whose hull serial number you just ground off.",
    hooks: "**Typical Trade:** Exports raw metals, salvaged ship modules & black-market gear; imports fresh food & O₂. **Wayfarer Note:** Perfect place to hire a cheap welder—terrible place to leave your cargo bay unlocked.",
  },
  {
    id: "pln-ecumenopolis",
    name: "Hive-Spire Ecumenopolis",
    atmos: "Filtered Urban Standard",
    gravity: "1.0G",
    summary: "A single unbroken metropolis carpeting an entire continent in multi-kilometre towers, luminous rivers of flying grav-traffic, sunlit penthouse sky-bridges, and rain-slicked neon undercity bazaars.",
    hooks: "**Typical Trade:** Exports advanced computers, AI cores, fashion & starships; imports colossal volumes of grain & water. **Wayfarer Note:** Anything legal or illegal in the Reach can be bought here—for the right Broker roll.",
  },
  {
    id: "pln-jungle-canopy",
    name: "Bioluminescent Canopy World",
    atmos: "Dense Oxygen-Rich Breathable",
    gravity: "0.95G",
    summary: "Mile-tall glowing rainforest titans whose upper boughs hold entire timber-and-titanium skywalk settlements above misty predatory depths teeming with rare healing flora and **Thermals-Crest Canopy Wyverns**.",
    hooks: "**Typical Trade:** Exports medicinal Lumina-Lotus, Prism-Bark optical sap & xenobiology data; imports laser tools & dry-storage pods. **Wayfarer Note:** Never step off the skywalk without a harness and a flare!",
  },
  {
    id: "pln-ringworld",
    name: "Precursor Halo Ringworld",
    atmos: "Artificially Maintained Ideal",
    gravity: "1.0G Spin-Gravity",
    summary: "An impossibly ancient artificial band curving seamlessly up into the sky like a luminous silver bridge across the stars, cradling alpine lakes, silent monolithic control spires, and long-forgotten precursor mysteries.",
    hooks: "**Typical Trade:** Priceless TL 15 precursor artifacts & uncharted archive keys (strictly regulated by the Accord!). **Wayfarer Note:** Do NOT poke glowing hexagonal console pillars unless your medic is standing right behind you.",
  },
];

// ============================================================================
// CHAPTER 3: 8 ICONIC HUBS & FACTIONS OF THE REACH (100% Original Tributes!)
// ============================================================================
const HUB_DEFS = [
  {
    id: "hub-concordia",
    name: "Concordia Diplomatic Ring Station",
    type: "Neutral Neutral-Space Rotating Cylinder (Class A Port)",
    population: "250,000+ (All 9 Reach Races)",
    summary: "An eight-kilometre gleaming blue-titanium rotating cylinder built in neutral space as the last best hope for peace across the Boundless Stars. Inside its spinning central garden drum, ambassadors from the Accord, Aelari Enclaves, Vexari Conclaves, and frontier republics negotiate treaties while shadow-brokers trade secrets in the dimly lit Down-Core levels.",
    hooks: "**Adventure Hooks:** Diplomatic hostage crises, mysterious cloaked vessels emerging from the nearby Hyperspace Rift Beacon, smuggling rings hiding in Grey Sector, and secret factions pulling strings behind Council votes!",
  },
  {
    id: "hub-aurelia",
    name: "Aurelia Floating Star-Spire",
    type: "Ancient Oceanic City-Ship & Expedition Base",
    population: "1,200 Explorers, Scientists & Marines",
    summary: "A breathtaking snowflake-shaped crystalline city-ship resting on an endless turquoise ocean far beyond normal Skein lanes. Discovered dormant by Accord trailblazers, its towering silver-and-amber spires house a glowing central **Orris Planetary Dial-Gate**, hangar bays for compact gate-skiffs, shimmering energy shields, and miles of unexplored precursor labs.",
    hooks: "**Adventure Hooks:** Dialing uncharted frontier gates to gather power crystals, defending the ocean shield dome from predatory hive-raiders, and unlocking sealed precursor chambers deep beneath the lower piers!",
  },
  {
    id: "hub-neoveridia",
    name: "Neo-Veridia Vertical Sky-Metropolis",
    type: "Sunlit Retro-Futuristic Mega-Port (Class A Port)",
    population: "14,000,000",
    summary: "A dazzling mile-high vertical city of sun-bleached sandstone towers, neon holo-billboards, canyon-wide multi-level traffic lanes buzzing with bright yellow hover-cabs, flying noodle-kitchen barges hovering right outside apartment windows, and floating luxury opera yachts drifting toward orbit.",
    hooks: "**Adventure Hooks:** High-speed hover-cab chases through 400-story vertical canyons, smuggling ancient cosmic stones past eccentric weapons tycoons, and catching a mysterious diva's performance aboard an orbital cruise liner!",
  },
  {
    id: "hub-exodus-fleet",
    name: "The Colonial Exodus Ragtag Fleet",
    type: "Mobile Deep-Space Refugee Convoy (72 Vessels)",
    population: "48,000 Survivors",
    summary: "A haunting, inspiring convoy of passenger liners, rotating farm-ring ships, fuel tankers, and battered freighters crawling across uncharted dark space under the iron shield of a scarred **Valkyrion-E Exodus Ark Battlestar**—always conserving Fuel, water, and O₂ while jumping one step ahead of relentless synthetic pursuers.",
    hooks: "**Adventure Hooks:** Desperate gas-giant fuel-skimming runs under ambush, hunting covert synthetic infiltrators hidden among civilian delegates, and chasing ancient star-maps toward a rumored lost homeworld!",
  },
  {
    id: "hub-accord-fleet",
    name: "Accord Explorer Fleet Spacedock & Academy",
    type: "Pearl-White Orbital Fleet HQ (Class A Shipyard)",
    population: "35,000 Officers, Cadets & Engineers",
    summary: "A majestic luminous pearl-white mushroom-domed spacedock orbiting the Accord's blue garden capital. Behind vast transparent bay doors sit sleek twin-nacelle **Aegis-Class Explorer Cruisers** preparing for five-year Slipstream Warp voyages of peaceful science, first contact, and mutual defence.",
    hooks: "**Adventure Hooks:** Graduating from the Academy into a first deep-space commission, testing experimental Slipstream Warp coils, responding to distress beacons from uncharted anomalies, and upholding the Accord Non-Interference Charter!",
  },
  {
    id: "hub-orris-nexus",
    name: "The Orris Gate Nexus Vault",
    type: "Subterranean Mountain Portal Command (Top Secret)",
    population: "420 Specialists & Recon Teams",
    summary: "Carved twenty-eight levels beneath a granite mountain peak on a core Accord world, this hardened blast-door vault houses an active **Orris Planetary Dial-Gate** aimed down a steel boarding ramp. Four-person **Gate-Survey Teams** step daily through its shimmering silver event horizon to explore hundreds of frontier worlds in minutes!",
    hooks: "**Adventure Hooks:** Rapid-response off-world rescue missions when a team misses check-in, decoding newly discovered star-glyph addresses, sealing the titanium iris against incoming raider fire, and forging alliances with isolated colonies!",
  },
  {
    id: "hub-cinder-bazaar",
    name: "Cinder-Spindle Freeholder Market",
    type: "Hollowed-Asteroid Free Port (Class B Frontier Yard)",
    population: "18,000 Miners, Salvagers & Traders",
    summary: "Carved inside a spinning four-kilometre nickel-iron asteroid along the Rim, Cinder-Spindle operates on one law: *pay your docking tab and leave your grenades outside the spice stalls*. Its zero-G catwalks, neon lanterns, and legendary Chitiri refit drydocks make it the #1 hangout for independent Free Trader crews!",
    hooks: "**Adventure Hooks:** Buying questionable salvaged ship upgrades, winning a battered **Meridian Free Trader** in a high-stakes card game, and negotiating freelance escorts with desperate belt-miners.",
  },
  {
    id: "hub-vesper-cantina",
    name: "The Event Horizon Cantina & Lounge",
    type: "Rim-Edge Orbital Tavern & Broker Hub",
    population: "Varies (200–600 Patrons Nightly)",
    summary: "Perched dramatically on the rim of a glowing violet micro-nebula, this iconic multi-species orbital tavern serves gravity-defying neon cocktails, fresh synth-jazz, and the most reliable black-market job board in four subsectors—all under a cheerful glowing sign reading *STAY CALM & CHECK YOUR SEALS*.",
    hooks: "**Adventure Hooks:** Classic Session-1 patron meetups, barroom brawls where the gravity plating flickers out halfway through Round 2, and eccentric Wayfarers selling half-torn coordinates to lost Precursor Ringworlds!",
  },
];

// ============================================================================
// CHAPTER 4: WAYFARER'S SURVIVAL & ETIQUETTE GUIDE (7 Illustrated Chapters)
// ============================================================================
const WAYFARER_GUIDES = [
  {
    id: "way-towel-seal",
    name: "Rule #1: Stay Calm, Pack a Micro-Towel & Check Your Seals",
    keywords: "towel wayfarer wrap survival seals decompression airlock etiquette",
    body: `### The Golden Rule of the Boundless Stars

Printed in reassuringly large luminous amber letters across the cover of every Wayfarer's holo-slate are six words that have saved more starfarers than all the Battle-Dress ever forged: **STAY CALM & CHECK YOUR SEALS.**

And right underneath it is Rule #1B: **Always know where your Micro-Fiber Wayfarer's Wrap is.**

Why does every seasoned Reach traveller keep a woven thermal-reactive microfiber wrap clipped to their vac-belt?
- **Thermal Shield & Blanket:** Retains body warmth across freezing ice-moon nights or doubles as a shade hood under twin desert suns.
- **Emergency Seal & Filter:** Soaked in water or foam-gel, it temporarily plugs hairline helmet cracks, filters volcanic ash, or signals rescue shuttles in high-visibility reflective neon!
- **Universal Sign of Competence:** Any starport customs officer, Cinder-Spindle fence, or Aelari captain who sees a traveller carrying a well-kept Wayfarer's Wrap immediately assumes they also carry spare fuses, clean socks, and honest credits—granting **+1 DM** on first-impression Streetwise checks!`,
  },
  {
    id: "way-customs-law",
    name: "Starport Classes, Law Levels & Customs Etiquette",
    keywords: "starport class a b c d e law level customs bribery weapons",
    body: `### Reading Any Starport at a Glance

Before lowering your boarding ramp, always pull the local **Starport Class** and **Law Level** from orbital traffic control:

| Class | Facilities | Fuel & Shipyards | Berthing Fee |
|---|---|---|---|
| **Class A** | Premier Hub (Concordia, Neo-Veridia) | Refined Fuel, Full Capital Shipyards & Annual Overhaul | 1,000 cr |
| **Class B** | Good Frontier Yard (Cinder-Spindle) | Refined Fuel, Non-Capital Repair & Refits | 500 cr |
| **Class C** | Routine Colony Port | Unrefined Fuel, Patch Repairs Only | 200 cr |
| **Class D** | Frontier Landing Pad | Unrefined Fuel Only, No Shipyard | 50 cr |
| **Class E** | Beacon & Flat Dirt | None (Bring your own fuel scoops!) | Free |

### Law Levels (0 = Wild Space · 9 = Total Control)

- **Law 0–2 (Free Frontier):** Open carry of pistols, rifles, and ship weapons; settle disputes yourself.
- **Law 3–5 (Accord Standard):** Sidearms permitted with licence; military auto-rifles, plasma guns, and grenades stay locked aboard ship!
- **Law 6–9 (Core / Diplomatic Hubs):** All weapons bonded at customs; unauthorised scanning or unlicensed smuggling draws immediate Vigil Patrol Cutter response.`,
  },
  {
    id: "way-first-contact",
    name: "First Contact & Multi-Race Diplomatic Etiquette",
    keywords: "first contact diplomacy alien customs etiquette aelari chitiri vexari",
    body: `### How Not to Start an Interstellar Incident Before Breakfast

Across the Boundless Stars, nine major spacefaring races—and dozens of isolated rim worlds—share the same hyperlanes. Keep these quick Wayfarer reminders handy:

- **With Aelari Star-Weavers:** Pause two seconds after they finish speaking before replying; interrupting a thought is treated like slamming a door. Gifts of live music or star-charts earn warm respect.
- **With Chitiri Artisans:** Compliment the precision of their engineering or hull-seams, never the cheapness of the price. Clicking antennae rapidly means excitement, not hostility!
- **With Vexari Scholars:** Lead with clean data and honest caveats. Exaggerating sensor numbers is considered painfully childish.
- **With Uncontacted Worlds (Accord Protocol):** Never land a glowing cruiser in the town square unless the locals already broadcast orbital radio! Send a cloaked **Pathfinder-R** probe first, check local microbiology, and carry at least one linguist or AI Translator Module.`,
  },
  {
    id: "way-comms-beacons",
    name: "Subspace Relays, Mail-Ships & Information Lag",
    keywords: "comms subspace relays mail beacons news lag skein warp",
    body: `### How Fast Does News Travel Across the Reach?

The speed of information shapes every adventure—making frontier captains true decision-makers far from headquarters:

- **In-System Radio / Laser-Comms:** Travels at light-speed (seconds across planetary orbits, 20–60 minutes across a wide star system).
- **Skein-Fold Mail Couriers:** Along standard Skein starlanes, news moves only as fast as the fastest **Pathfinder Courier** jumping 2 parsecs per week—meaning a border crisis or bounty notice can take **2 to 4 weeks** to reach neighbouring hubs!
- **Subspace Relay Buoys:** Along major Accord corridors and **Slipstream Warp** lanes, anchored golden relay buoys bounce encrypted bursts at **1 parsec per day** (50 cr per text message, 500 cr for high-res holo-packets).
- **Orris Dial-Gate Telemetry:** Whenever an **Orris Ring Gate** locks open, standard radio passes instantaneously across the galaxy—making Gate Nexus outposts the fastest nerve centres in known space!`,
  },
  {
    id: "way-bounties-patrons",
    name: "Patrons, Guilds & The Frontier Rumour Mill",
    keywords: "patrons contracts bounties rumors negotiation hazard pay",
    body: `### Turning Cantina Whispers Into Paid Campaigns

Every memorable job starts with a veiled message, a stressed portmaster, or a patron sliding an encrypted data-wafer across a neon booth at the **Event Horizon Cantina**:

1. **Negotiating Hazard Pay:** Standard frontier courier or escort jobs pay **10,000–25,000 cr** plus expenses. A crew with **Broker** or **Persuade (Average 8+)** adds **+20% per point of Effect** (and insists on **25% upfront** for fuel and ammo!).
2. **Spotting the Catch:** Whenever a patron offers double market rate for a "simple sealed-crate delivery," roll **Recon / Insight (Average 8+)**—on success, notice the hidden biometric lock, the forged Accord seal, or the two quiet bounty hunters watching the door.
3. **Reputation Follows Your Transponder:** Delivering cargo intact, rescuing stranded crews with zero gouging, or honouring salvage treaties earns **Reach Standing**—unlocking cheaper drydock rates, trusted patrons, and priority clearance at Class A hubs!`,
  },
  {
    id: "way-nebula-hazards",
    name: "Cosmic Hazards: Solar Storms, Ion Squalls & Derelicts",
    keywords: "hazards solar storm ion squall radiation derelict space weather",
    body: `### When Space Itself Tries to Ruin Your Schedule

Space combat isn't the only reason to keep an eye on your **Starship Tactical SSD**! Drop these hazards into voyages to give Pilots, Engineers, and Sensor Officers heroic moments:

- **Ion Squall:** Crackling nebular lightning batters shields every round (**2D Ion** against a random facing arc—drains Shields and adds **+1 SSD Heat** without damaging Armour). Pilot rolls **Pilot (8+)** to surf the calm eye!
- **Solar Flare / Radiation Belt:** Forces shields up (**Divert Shields** to Fore) or exposes unshielded compartments to radiation until the crew seals bulkheads or ducks behind an asteroid's shadow.
- **Micro-Meteorite Swarm:** Pelts the hull for **1D kinetic per round**; Engineer can patch armour bubbles on the fly while Gunners clear boulders with Beam Lasers.
- **Silent Derelict Hulk:** Cold reactors, zero O₂, flickering emergency strobes, and sealed bulkheads hiding either 150,000 cr of intact trade goods—or whatever killed the original crew!`,
  },
  {
    id: "way-sector-gen",
    name: "Charting Your Own Sector (GM Worldbuilding Workshop)",
    keywords: "sector generator worldbuilding planets stars gm workshop 2d6",
    body: `### Build a Living Star System in 60 Seconds

Use the **6 rollable 2d6 generator tables** in this book whenever your crew jumps off the edge of the map or dials an unknown **Orris Ring Gate**:

1. **Roll Star System Type** (Main-Sequence, Binary, Red Dwarf, Blue Nebula, Pulsar, or Rogue World).
2. **Roll Primary Planet & Biome** (Garden, Ocean, Desert Mesa, Volcanic Forge, Ice Moon, Cloud City, Asteroid Belt, Ecumenopolis, Jungle Canopy, or Precursor Ringworld).
3. **Roll Starport Class & Law Level** (from bustling Class A mega-ports to lawless Class E dirt beacons).
4. **Roll Local Faction / Hub Vibe** (Accord outpost, Concordia enclave, Freeholder bazaar, Exodus convoy, or Secret Gate Vault).
5. **Roll Active Starport Rumour & Adventure Hook** — drop the result straight into chat or whisper it to the crew's broker!
6. **Roll Wayfarer's Weird Local Quirk** — add a pinch of *Hitchhiker's Guide* charm (a local law banning whistling in zero-G, sentient vending machines, or clouds that rain harmless glowing jelly-sparks every Tuesday!).`,
  },
];

// ============================================================================
// BUILD PICTURES, PLAYABLE ITEM, SHAREABLE HANDOUTS & 6 GENERATOR TABLES
// ============================================================================
const ALL_ART_IDS = [
  "cover-wayfarers",
  ...SYSTEM_DEFS.map((s) => s.id),
  ...PLANET_DEFS.map((p) => p.id),
  ...HUB_DEFS.map((h) => h.id),
  ...WAYFARER_GUIDES.map((w) => w.id),
];

const PICTURES = Object.fromEntries(ALL_ART_IDS.map((id) => [`images/wayfarers/${id}.webp`, path.join(ART_DIR, `${id}.webp`)]));

export const WAYFARER_ITEMS = [
  {
    name: "Wayfarer's Micro-Fiber Wrap (Towel)",
    type: "Gear",
    subtype: "Essential Survival Kit",
    tl: 11,
    cost: "45 cr",
    picture: `images/wayfarers/way-towel-seal.webp@${BOOK_NAME}`,
    description: withLinks(
      `The single most massively useful item an interstellar Wayfarer can carry: thermal-reactive microfiber wrap serving as cold-weather blanket, desert sun-hood, emergency ash filter, high-vis rescue beacon, and universal badge of a competent starfarer (**+1 DM** on first-impression Streetwise checks!).`,
      [imgLink("Wayfarer's Micro-Fiber Wrap", "Rule #1: Stay Calm, Pack a Micro-Towel & Check Your Seals")],
    ),
    __category: "Wayfarer Essentials",
  },
];

export const WAYFARER_IMAGES = [
  handout("Cover — The Wayfarer's Guide", "wayfarers/cover-wayfarers", "Cover"),
  ...SYSTEM_DEFS.map((s) => handout(s.name, `wayfarers/${s.id}`, "Solar Systems")),
  ...PLANET_DEFS.map((p) => handout(p.name, `wayfarers/${p.id}`, "Planets & Habitats")),
  ...HUB_DEFS.map((h) => handout(h.name, `wayfarers/${h.id}`, "Iconic Hubs")),
  ...WAYFARER_GUIDES.map((w) => handout(w.name, `wayfarers/${w.id}`, "Wayfarer Guides")),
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
  __category: "Sector & World Generator",
});

export const WAYFARER_TABLES = [
  table2d6("Star System Generator", "Roll 2d6 to determine the primary star and cosmic setting of a newly charted system.", [
    [2, 2, "Dark-Space Rogue World — Sunless nomad drifting in black void with warm geothermal rifts and secret vaults."],
    [3, 4, "Dead Pulsar & Ring-Gate Anchor — Whirling neutron star flanked by ancient salvage and an Orbital Super-Ring."],
    [5, 6, "Crimson Dwarf Rim System — Moody red sun with tidally locked twilight frontier colonies."],
    [7, 8, "Golden Main-Sequence System — Stable yellow sun, rich habitable zone, and busy Accord starlanes."],
    [9, 10, "Twin-Sun Binary System — Radiant amber & white companion stars casting double shadows and solar flares."],
    [11, 12, "Sapphire Giant & Nursery Nebula — Blinding blue star inside iridescent sensor-blinding dust pillars!"],
  ]),
  table2d6("Planet & Habitat Generator", "Roll 2d6 to determine the primary world or station awaiting the crew.", [
    [2, 2, "Precursor Halo Ringworld — Impossibly vast artificial sky-ribbon with silent monolithic control spires!"],
    [3, 3, "Volcanic Forge World — Basalt ridges, lava rivers, and armoured orbital alloy smelters."],
    [4, 4, "Sub-Glacial Ice Moon — Cracked azure ice shell hiding warm bioluminescent oceans beneath a ringed giant."],
    [5, 5, "Shattered Asteroid Belt — Hollowed spinning rock ports, neon catwalks, and freeholder shipyards."],
    [6, 6, "Twin-Sun Desert Mesa World — Red sandstone canyon markets, wind-traps, and sand-skimmers."],
    [7, 7, "Garden Paradise World — Breathable skies, turquoise waterfalls, and gleaming eco-arcologies."],
    [8, 8, "Archipelago Ocean World — Endless sapphire seas, floating hydro-spires, and deep-reef ruins."],
    [9, 9, "Gas Giant & Floating Cloud City — Buoyant pearl-and-gold refinery platforms drifting through golden storms."],
    [10, 10, "Bioluminescent Canopy World — Mile-high glowing rainforests with timber-and-titanium skywalk towns."],
    [11, 12, "Hive-Spire Ecumenopolis — Planet-spanning vertical megacity with flying hover-cabs and neon sky-bridges!"],
  ]),
  table2d6("Starport Class & Law Level", "Roll 2d6 when approaching an uncharted or frontier destination.", [
    [2, 3, "Class E Beacon (Law 0) — Flat dirt and a solar transponder; zero fuel, zero law, total frontier freedom."],
    [4, 5, "Class D Frontier Pad (Law 2) — Unrefined fuel tanks, dusty cantina, local marshal with a Reach Autopistol."],
    [6, 8, "Class C Colony Port (Law 4) — Patch repairs, customs shed, small-arms legal with registration."],
    [9, 10, "Class B Freeholder Yard (Law 5) — Refined fuel, refit drydocks, active bounty board & broker guild."],
    [11, 12, "Class A Orbital Mega-Port (Law 7) — Full capital shipyards, luxury lounges, strict weapons bonding!"],
  ]),
  table2d6("Local Power & Hub Affiliation", "Roll 2d6 to determine who runs the local orbital docks or planetary authority.", [
    [2, 3, "Pirate / Syndicate Free Port — Run by a charismatic corsair captain; credits talk and customs look away."],
    [4, 5, "Corporate Mining / Trade Charter — Efficient, profit-obsessed, eager to hire discreet outside troubleshooters."],
    [6, 8, "Accord Frontier Protectorate — Clean blue-and-silver Accord patrols, fair courts, active science beacons."],
    [9, 10, "Concordia Neutral Council Enclave — Multi-species diplomatic hub teeming with envoys and quiet spies."],
    [11, 11, "Ancient Expedition / Gate Team Outpost — Scientists guarding a newly awakened Orris Planetary Dial-Gate!"],
    [12, 12, "Nomadic Exodus Fleet Anchor — A mobile convoy of civilian ships resupplying under Battlestar escort!"],
  ]),
  table2d6("Cantina Rumours & Adventure Hooks", "Roll 2d6 whenever the crew buys a round at the Event Horizon Cantina or checks the local job board.", [
    [2, 3, "Missing Medevac Cutter — A Mercy-Class hospital ship vanished near an ion squall carrying a VIP cryo-pod (30,000 cr reward)."],
    [4, 5, "Unlisted Orris Dial-Gate — A belt miner swears they spotted glowing cyan stone glyphs on a dead moon and wants escorts."],
    [6, 7, "Urgent Speculative Run — A Cloud City refinery needs 40 tons of cryo-coolant delivered before a hurricane hits (+60% bonus!)."],
    [8, 9, "The Q-Ship Bounty — Accord authorities offer 45,000 cr + Salvage Prize rights for disabling a disguised Fang-Q raider."],
    [10, 11, "Diplomatic Escort — An Aelari envoy needs quiet, off-manifest passage to Concordia Station with zero questions asked."],
    [12, 12, "Ghost Signal From a Ringworld — A faint century-old Explorer Fleet distress code just pinged from uncharted space!"],
  ]),
  table2d6("Wayfarer's Weird Local Quirks", "Roll 2d6 to add unforgettable Hitchhiker's-Guide-style flavour to any port or planet!", [
    [2, 3, "Overly Polite Shipboard AIs — Every airlock and vending machine locally insists on critiquing your posture and offering herbal tea."],
    [4, 5, "Bizarre Local Bylaw — Whistling inside docking bays is fined 50 cr because it confuses the automated cargo-loader acoustic sensors."],
    [6, 7, "Culinary Legend — The port's famous glowing purple noodle soup cures zero-G nausea instantly (and stains your tongue neon blue for 24 hours)."],
    [8, 9, "Gravity Quirk — Artificial gravity in the east promenade accidentally runs at 0.6G every alternate hour; locals play mid-air chess."],
    [10, 11, "Harmless Sky Spectacle — Every sunset, luminous Drift-Jellies or shimmering aurora ribbons rain harmless static sparkles across the market."],
    [12, 12, "Wayfarer's Discount — Anyone visibly carrying a clean Micro-Fiber Wrap gets free berthing and half-price drinks all week!"],
  ]),
];

// Book Reader page helpers
const systemPage = (s) => ({
  name: s.name,
  keywords: `${s.name.toLowerCase()} ${s.classCode.toLowerCase()} solar system star`,
  blocks: pictured(
    withLinks(
      `### ${s.name}

| Stellar Class | Navigational Hazard |
|---|---|
| **${s.classCode}** | ${s.hazard} |

${s.summary}

${s.rules}`,
      [imgLink(s.name, s.name)],
    ),
    `images/wayfarers/${s.id}.webp`,
    `${s.name} (${s.classCode})`,
  ),
});

const planetPage = (p) => ({
  name: p.name,
  keywords: `${p.name.toLowerCase()} planet world habitat biome`,
  blocks: pictured(
    withLinks(
      `### ${p.name}

| Atmosphere | Gravity |
|---|---|
| ${p.atmos} | **${p.gravity}** |

${p.summary}

${p.hooks}`,
      [imgLink(p.name, p.name)],
    ),
    `images/wayfarers/${p.id}.webp`,
    `${p.name} (${p.gravity})`,
  ),
});

const hubPage = (h) => ({
  name: h.name,
  keywords: `${h.name.toLowerCase()} ${h.type.toLowerCase()} hub station fleet metropolis`,
  blocks: pictured(
    withLinks(
      `### ${h.name}

| Classification | Population |
|---|---|
| **${h.type}** | ${h.population} |

${h.summary}

${h.hooks}`,
      [imgLink(h.name, h.name)],
    ),
    `images/wayfarers/${h.id}.webp`,
    `${h.name}`,
  ),
});

const guidePage = (w) => ({
  name: w.name,
  keywords: w.keywords,
  blocks: pictured(withLinks(w.body, [imgLink(w.name, w.name)]), `images/wayfarers/${w.id}.webp`, w.name),
});

export const WAYFARERS_GUIDE = {
  name: BOOK_NAME,
  displayName: "Apeira Astra: The Wayfarer's Guide to the Boundless Stars",
  category: "Apeira Astra",
  ruleset: RULESET,
  author: "The Kraken",
  playersBook: true,
  thumbnail: path.join(ART_DIR, "cover-wayfarers.webp"),
  pictures: PICTURES,
  players: {
    item: WAYFARER_ITEMS,
    image: WAYFARER_IMAGES,
    tables: WAYFARER_TABLES,
  },
  reference: [
    {
      name: "Stay Calm & Check Your Seals",
      sections: [
        {
          name: "Welcome, Wayfarer",
          pages: [
            {
              name: "The Wayfarer's Guide to the Boundless Stars",
              keywords: "wayfarer guide galaxy worlds hubs concordia aurelia neo-veridia sector generator",
              blocks: pictured(
                withLinks(
                  `Space is unimaginably big, surprisingly noisy on open comms, and packed with people who would love to sell you an under-inspected Skein Drive. Fortunately, you now hold *Apeira Astra: The Wayfarer's Guide to the Boundless Stars*—featuring **32 bespoke illustrated cosmic vistas, worlds, iconic sci-fi hubs, and survival guides**, every single one ready to flash straight onto your players' screens!

### Inside This Atlas

- **6 Solar System Archetypes:** From tranquil Golden Main-Sequence hubs to sensor-blinding Nursery Nebulae, Dead Pulsar Super-Ring anchors, and starless Rogue Worlds.
- **10 Planet & Habitat Types:** Garden worlds, Archipelago Ocean cities, Desert Mesas, Volcanic Forges, Ice Moons, Floating Cloud Cities, Shattered Belts, Ecumenopolis sky-towers, Bioluminescent Canopies, and Precursor Halo Ringworlds.
- **8 Iconic Hubs of the Reach:** Drop your campaign straight into **Concordia Diplomatic Ring Station**, **Aurelia Floating Star-Spire**, **Neo-Veridia Sky-Metropolis**, **The Colonial Exodus Ragtag Fleet**, **Accord Explorer Fleet Spacedock**, **The Orris Gate Nexus Vault**, **Cinder-Spindle Bazaar**, or **The Event Horizon Cantina**!
- **6 Rollable 2d6 Sector & Adventure Generator Tables:** Spin up a whole uncharted star system, planet, port, faction, job hook, and weird local quirk in under a minute!`,
                  [imgLink("Cover — The Wayfarer's Guide", "Cover — The Wayfarer's Guide")],
                ),
                "images/wayfarers/cover-wayfarers.webp",
                "Apeira Astra: The Wayfarer's Guide to the Boundless Stars",
              ),
            },
          ],
        },
      ],
    },
    {
      name: "Solar System Archetypes",
      sections: [{ name: "Stars & Cosmic Regions", pages: SYSTEM_DEFS.map(systemPage) }],
    },
    {
      name: "Planets & Habitats of the Reach",
      sections: [
        { name: "Habitable & Frontier Worlds", pages: PLANET_DEFS.slice(0, 5).map(planetPage) },
        { name: "Exotic Worlds & Megastructures", pages: PLANET_DEFS.slice(5).map(planetPage) },
      ],
    },
    {
      name: "Iconic Hubs & Factions",
      sections: [{ name: "Stations, Cities, Fleets & Gate Vaults", pages: HUB_DEFS.map(hubPage) }],
    },
    {
      name: "Wayfarer's Survival & GM Workshop",
      sections: [{ name: "Etiquette, Hazards & Sector Building", pages: WAYFARER_GUIDES.map(guidePage) }],
    },
    {
      name: "Sector Generator Tables & Credits",
      sections: [
        {
          name: "GM Tables & Credits",
          pages: [
            {
              name: "Sector, World & Hook Generator Tables",
              keywords: "tables generator star system planet starport faction rumor quirk",
              text: withLinks(
                `Six rollable **2d6 tables** to generate complete uncharted star systems, habitable planets, starport classes, faction hubs, cantina adventure hooks, and unforgettable Wayfarer quirks!`,
                WAYFARER_TABLES.map((t) => tableLink(t.name)),
              ),
            },
            {
              name: "Credits & Original Work",
              keywords: "credits license copyright original apeira astra",
              text: `**Apeira Astra: The Wayfarer's Guide to the Boundless Stars**

*An Original Cosmic Atlas, Hub Gazetteer & Sector Generator for Apeira Astra on Maelstrom VTT*

- **Created & Written by:** The Kraken
- **Rules System:** Apeira Astra (2d6 + Skill + Characteristic Modifier, Effect engine)
- **Artwork:** 32 bespoke hard-sci-fi cosmic, planetary, and hub illustrations rendered locally for Maelstrom VTT.

All worlds, stations, fleets, hubs, and text in this supplement are original works created for the *Apeira Astra* universe in Maelstrom VTT.`,
            },
          ],
        },
      ],
    },
  ],
};
