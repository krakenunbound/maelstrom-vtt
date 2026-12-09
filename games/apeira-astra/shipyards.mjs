// Apeira Astra: Shipyards & Starlanes
// Starships & variations, ship acquisition & financing (mortgages, salvage
// refits, patron charters, crew shares, monthly ledger, speculative trade),
// engines & FTL drives (Reaction, M-Drive, Skein, Slipstream Warp, Hyperspace
// Rift), Orris Ring Gates (planetary dial-gates & orbital super-rings), and
// ship weapon systems. Every entry carries a bespoke local ComfyUI illustration
// and a standalone shareable Image handout record; every starship & variation
// spawns directly into Maelstrom's interactive Starship Tactical SSD!
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handout, ids, md, pictured, rich, slug } from "../lib/fg.mjs";
import { RULESET } from "./crew-handbook.mjs";

export const BOOK_NAME = "Apeira Astra Shipyards & Starlanes";
const ART_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "art", "shipyards");
const TOKENS_DIR = path.join(ART_DIR, "tokens");

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const imgLink = (label, title) => `<link class="imagewindow" recordname="image.${slug(title)}@${BOOK_NAME}"><b>Show to Players: </b>${esc(label)}</link>`;
const vehLink = (name) => `<link class="vehicle" recordname="vehicle.${slug(name)}@${BOOK_NAME}"><b>Starship Record: </b>${esc(name)}</link>`;
const tableLink = (name) => `<link class="table" recordname="tables.${slug(name)}@${BOOK_NAME}"><b>Rollable Table: </b>${esc(name)}</link>`;
const withLinks = (markdown, links) => rich(`${md(markdown).__rich}<linklist>${links.join("")}</linklist>`);

// ============================================================================
// CHAPTER 1: ACQUIRING, FINANCING & OPERATING A CREW SHIP (3 Illustrated Guides)
// ============================================================================
const SYSTEM_GUIDES = [
  {
    id: "sys-ship-mortgage",
    name: "40-Year Reach Mortgage & Crew Ship Shares",
    keywords: "mortgage financing ship shares down payment monthly ledger starting ship debt",
    body: `### Owning Your First Starship

Most independent crews in the Boundless Stars begin play either flying a mortgaged hull or pooling **Ship Shares** earned during their **Starfarer Lifepath** terms.

| Acquisition Path | Down Payment | Monthly Payment | Catch / Story Hook |
|---|---|---|---|
| **Reach Bank Mortgage** | 10% of Hull Cost (reduced by **1% per Ship Share** pooled by the crew) | **1/240th of Hull Cost** every 4 weeks for 40 years | Missed payments trigger Repo Cutters & starport docking locks. |
| **Older Used Hull (-20% Cost)** | 10% (min 0% with 10+ Ship Shares) | **1/240th of Reduced Cost** | Roll **1d3 times** on *Starting Ship Quirks & History*. |
| **Paid-Off Lifepath Vessel** | 25+ pooled Ship Shares (or Scout/Navy detachment loan) | **0 cr mortgage** (pay running costs only!) | The issuing Service retains **Recall Rights** for crisis missions. |

### Monthly Operating Ledger (Every 4 Weeks)

| Line Item | Standard Cost | Operational Note |
|---|---|---|
| **Hull Maintenance** | **0.1% of Hull Cost / year** (paid monthly or at annual drydock) | Skipping annual overhaul adds **-1 DM** to Engineering & M-Drive checks. |
| **Life Support (O₂ & Scrubbers)** | **1,000 cr / stateroom** + **500 cr / passenger** | Keeps O₂ tanks topped up and air-scrubbers clean between jumps. |
| **Refined Hydrogen Fuel** | **500 cr / ton** (Unrefined: **100 cr / ton**, Gas Giant Skim: **Free**) | Unrefined fuel imposes **-2 DM** on Skein-Fold Astrogation and adds **+1 SSD Heat** on jump. |
| **Starport Berthing** | **100 cr × 1d6** (Class A/B hubs) · **50 cr** (Frontier pad) | Covers docking clamps, shore power, and customs clearance. |
| **NPC Crew Salaries** | Pilot 6,000 cr · Engineer 4,000 cr · Gunner 2,000 cr · Medic 3,000 cr | Player-character crew divide net profits into equal **Crew Shares**! |`,
  },
  {
    id: "sys-salvage-charter",
    name: "Salvage Refits, Patron Charters & Syndicate Leases",
    keywords: "salvage refit patron charter guild contract prize ship starting options",
    body: `### Four Ways to Get a Ship Without a 40-Year Bank Debt

Not every crew wants to answer to a Core-world lender. Use any of these four campaign starts to put players on a bridge on Session 1:

1. **Derelict Salvage Refit:** The crew discovers or buys auction rights to a listing **Ironclad Salvage Tug** or scorched **Meridian Free Trader** at **40% hull cost**. Two hull compartments begin sealed with patch-welds and the crew must run **3–4 frontier jobs** to clear shipyard drydock bills before unlocking full **Thrust** and **Skein-2** performance.
2. **Patron-Sponsored Charter:** A wealthy noble house, Accord Science Directorate, or Concordia diplomat fronts a **Pathfinder Scout** or **Solaris Star Yacht** with **zero mortgage**. In return, the patron owns **40% of net cargo profit** and may dispatch encrypted mission orders once per month.
3. **Merchant Guild Freight Lease:** A trade consortium hands the crew keys to a **Meridian Free Trader** on a **rolling 6-month cargo quota** (deliver 240 tons of designated freight per quarter). Beat the quota and keep every extra credit; miss twice and the guild pulls the transponder.
4. **Captured Pirate Prize:** Under Accord Admiralty Law, a crew that disables and boards a wanted **Fang Corsair** or **Jackal Skiff** may register a **Letter of Salvage Prize** at any Class A–C starport for a **15% title fee**—inheriting the hull, its hidden smuggling baffles, and whoever used to own it!`,
  },
  {
    id: "sys-trade-ledger",
    name: "Speculative Cargo, Freight & Passenger Passage",
    keywords: "trade speculative cargo freight passage broker profit credits starport",
    body: `### Paying the Mortgage Across the Starlanes

Between adventures, crews turn empty hold tonnage and spare staterooms into hard Reach credits:

| Revenue Stream | Formula / Base Pay | Roll Required |
|---|---|---|
| **Standard Freight** | **1,000 cr / ton per jump-parsec** (1d6 lots available per starport) | None (reliable bread-and-butter income) |
| **Mail & Diplomatic Pouch** | **25,000 cr flat** (5 tons armored locker; requires armed ship) | **Presence / Broker (Average 8+)** |
| **High Passage (Luxury Cabin)** | **9,000 cr** (1 jump) — expects fine dining & Steward service | **Steward (Average 8+)** for tip bonus |
| **Middle Passage (Standard)** | **6,500 cr** (1 jump) — standard cabin & galley rations | None |
| **Low Passage (Cryo-Berth)** | **700 cr** (1 jump) — requires **Medic (Routine 6+)** on revival | Roll **Medic**; failure risks cryo-shock! |
| **Speculative Trade Goods** | Buy low on Agricultural/Industrial worlds, sell high on Rich/Core worlds | **Broker (2d6 + Broker + Intellect DM)**: consult price swing (**-30% to +80%**) |

### Refitting & Upgrading Your Hull

At any Class A or B orbital shipyard, crews can install aftermarket upgrades directly onto their **Starship Tactical SSD**:
- **Extra Shield Capacitors (+2 Shield Bubbles per arc):** *4.5 MCr*, requires 2 tons & +1 Power.
- **Ablative Armour Plating (+2 Armour Bubbles per arc):** *2.0 MCr*, adds 4 tons hull mass.
- **Auxiliary Fuel Bladders (+4 Fuel Bubbles):** *0.8 MCr*, consumes 10 tons cargo hold.
- **Cryo-Radiator Heat Sinks (+2 Max SSD Heat before Overheat):** *1.5 MCr*, takes 1 week in drydock.`,
  },
];

// ============================================================================
// CHAPTER 2: ENGINES, FTL DRIVES & ORRIS RING GATES (7 Illustrated Entries)
// ============================================================================
const DRIVE_DEFS = [
  {
    id: "drv-reaction",
    name: "Ion & Fusion Reaction Thrusters",
    tl: 9,
    category: "Sublight Propulsion",
    summary: "Raw torch-drive propulsion burning liquid deuterium-helium pellets or xenon ion streams. Loud on thermal sensors, cheap to repair on frontier moons, and beloved by belt hoppers and high-G racers.",
    rules: "**Tactical SSD Rules:** High-burn maneuvers cost **1 Fuel bubble** per Roll Facing or Boost action. Generates **+1 Heat** when pushing above rated Thrust. Easy to field-repair (**Engineering Routine 6+**).",
  },
  {
    id: "drv-mdrive",
    name: "Gravitic Maneuver Drive (M-Drive)",
    tl: 11,
    category: "Sublight Propulsion",
    summary: "Reactionless gravimetric thrusters that push against local spacetime curvature, delivering smooth 1G to 6G acceleration inside star systems without scorching landing pads or gulping reaction mass.",
    rules: "**Tactical SSD Rules:** Powers all standard combat movement and **Roll Facing (-1 Fuel)** maneuvers on the Starship SSD. Thrust rating adds directly to **Space Combat Initiative (2d6 + Pilot + Thrust)**.",
  },
  {
    id: "drv-skein",
    name: "Skein-Fold Jump Drive (Skein-1 to Skein-4)",
    tl: 12,
    category: "FTL Starlane Drive",
    summary: "The backbone of interstellar commerce across the Reach. A Skein Drive injects refined hydrogen plasma into a hull-wide lattice grid, folding the vessel into a self-contained pocket of woven fold-space for exactly **168 hours (one week)** regardless of distance (1 to 4 parsecs).",
    rules: "**Tactical SSD Rules:** Consumes **4 Fuel bubbles** (10% of hull tonnage per parsec jumped). Requires **Astrogation (Average 8+)** and **Engineering (Routine 6+)**. A failed Astrogation check by -4 or more triggers a **Misjump** (off-course arrival + **+3 SSD Heat** & random system critical!).",
  },
  {
    id: "drv-warp",
    name: "Slipstream Warp Drive",
    tl: 14,
    category: "FTL Starlane Drive",
    summary: "Signature twin-nacelle technology of the Accord Explorer Fleet. Rather than vanishing into week-long fold-space silence, a Slipstream Warp field wraps the ship in a luminous real-space distortion bubble—allowing continuous sensor watch, live subspace comms, and rapid course corrections at **1.5 parsecs per day**.",
    rules: "**Tactical SSD Rules:** Uses only **2 Fuel bubbles** per parsec, but running sustained Warp pushes the reactor hard—building **+2 SSD Heat per day** of high-warp cruise (must drop to sublight and **Vent Heat** or risk nacelle overload!).",
  },
  {
    id: "drv-hyperspace",
    name: "Hyperspace Rift Core",
    tl: 14,
    category: "FTL Starlane Drive",
    summary: "Massive amber-phase rift projectors fitted to capital cruisers, cruisers of the Concordia line, and deep-space jump beacons. A Rift Core tears open a swirling crimson-gold vortex into turbulent **Hyperspace**, where distances contract a hundredfold—provided the ship stays locked onto a **Rift Beacon**.",
    rules: "**Tactical SSD Rules:** Opening a self-generated Rift costs **3 Fuel bubbles** and **+2 SSD Heat**; transiting through an existing Station Rift Gate is **free of Heat**. Losing beacon lock inside Hyperspace forces a **Hard (10+) Astrogation** check or the ship drifts into uncharted space!",
  },
  {
    id: "gate-orris-planetary",
    name: "Orris Planetary Dial-Gate",
    tl: 15,
    category: "Precursor Portal Network",
    summary: "Six-metre-wide rings of dark resonant precursor alloy planted on hundreds of worlds across the Reach. Locking seven harmonic star-glyphs around the outer ring tears open an instantaneous two-way silver-ripple wormhole to any matching Dial-Gate across the galaxy—wide enough for foot teams, scout rovers, or compact gate-skiffs.",
    rules: "**Operational Rules:** One-way matter transit (matter only goes from dialing gate to receiving gate; radio & telemetry pass both ways!). Maximum open duration is **38 minutes** before automatic harmonic shutdown. Dialing unknown glyphs requires **Science / Astrogation (Difficult 10+)**.",
  },
  {
    id: "gate-orris-supergate",
    name: "Orris Orbital Super-Ring",
    tl: 15,
    category: "Precursor Portal Network",
    summary: "Colossal four-kilometre-wide segmented rings suspended in high orbit above major sector capitals like Concordia and Kethra. Powered by tethered micro-singularity taps, an Orbital Super-Ring flings entire starships, merchant convoys, and Battlestar task forces across fifty parsecs in three heartbeats.",
    rules: "**Operational Rules:** Ships transiting an active Super-Ring expend **0 Jump Fuel** and arrive instantaneously! Toll fees on Accord-held Super-Rings run **500 cr per 100 tons**; uncontrolled frontier Super-Rings are fiercely contested strategic choke points.",
  },
];

// ============================================================================
// CHAPTER 3: SHIP WEAPON SYSTEMS & DEFENCES (6 Illustrated Entries)
// ============================================================================
const SHIP_WEAPON_DEFS = [
  {
    id: "swpn-laser-turret",
    name: "Pulse & Beam Laser Turrets",
    mount: "Turret",
    tl: 11,
    damage: "2D (Pulse) / 1D (Beam)",
    range: "Long / Medium",
    dm: "+2 / +4",
    ap: 0,
    heat: 1,
    summary: "The universal workhorse armament of traders, scouts, and patrol cutters. Pulse Lasers hammer enemy shields out to Long range; Beam Lasers sacrifice raw punch for razor-sharp +4 targeting precision and anti-missile point defence.",
    rules: "**SSD Heat:** +1 Heat per salvo. **Beam Laser Point Defence:** As a reaction, a gunner may roll **Gunnery (8+)** to shoot down **1 + Effect** incoming missiles.",
  },
  {
    id: "swpn-particle-barbette",
    name: "Particle Beam Barbette",
    mount: "Barbette",
    tl: 12,
    damage: "3D",
    range: "Very Long",
    dm: "+0",
    ap: 0,
    heat: 2,
    summary: "Heavy dorsal or chin-mounted relativistic particle accelerator prized by corsairs and patrol interceptors. Floods struck hull arcs with ionizing radiation alongside blistering kinetic impact.",
    rules: "**SSD Heat:** +2 Heat per shot. **Radiation Trait:** Any hit that penetrates Shields into Structure forces an immediate **Crew Radiation Critical** check unless the compartment bulkhead is sealed!",
  },
  {
    id: "swpn-railgun-bay",
    name: "Electromagnetic Railgun Bay",
    mount: "Bay",
    tl: 12,
    damage: "5D",
    range: "Long",
    dm: "+0",
    ap: 2,
    heat: 2,
    summary: "Twin hypervelocity tungsten-core accelerator rails mounted in armoured bays along destroyers, strike cruisers, and dreadnoughts. Punches straight through ablative armour plating with terrifying kinetic violence.",
    rules: "**SSD Heat:** +2 Heat per salvo. **AP 2:** Ignores 2 points of target Armour / skips up to 2 filled Armour bubbles when punching into Internal Structure.",
  },
  {
    id: "swpn-torpedo-tubes",
    name: "Smart Missile & Plasma Torpedo Tubes",
    mount: "Turret / Bay",
    tl: 11,
    damage: "4D (Missile) / 6D (Torpedo)",
    range: "Distant",
    dm: "+0",
    ap: 0,
    heat: 1,
    summary: "Guided standoff ordnance launched from armoured dorsal cells. Smart seekers curve around asteroid cover and lock onto engine heat signatures from across the battlefield.",
    rules: "**SSD Heat:** +1 Heat per salvo. **Smart Trait:** Reroll 1s on Gunnery attack dice; may be intercepted by Point-Defence Beams or Flak Curtains before impact.",
  },
  {
    id: "swpn-flak-pds",
    name: "Flak Curtain & Point-Defence Grid",
    mount: "Batteries",
    tl: 11,
    damage: "2D (Close Area)",
    range: "Close / Short",
    dm: "+3",
    ap: 0,
    heat: 1,
    summary: "Signature defensive doctrine of Valkyrion Fleet Carriers and Halberd Destroyers. Synchronized rotary autocannons fill an entire defensive firing arc with a blazing wall of proximity-fused shrapnel.",
    rules: "**SSD Flak Curtain:** Activating a Flak Curtain on one arc (Fore/Port/Starboard/Aft) adds **+1 Heat** and imposes a **Bane (-2 DM)** on all incoming Fighter and Missile attacks against that arc until the next round!",
  },
  {
    id: "swpn-spinal-lance",
    name: "Spinal Tachyon / Nova Lance",
    mount: "Spinal Mount",
    tl: 14,
    damage: "10D",
    range: "Distant",
    dm: "+1",
    ap: 4,
    heat: 4,
    summary: "Built along the entire keel of Sovereign Dreadnoughts, a Spinal Lance channels main reactor output into a blinding city-breaking lance of coherent tachyon-plasma capable of vaporizing a corvette in one discharge.",
    rules: "**SSD Heat:** Generates a massive **+4 Heat** per shot (often forcing a Vent Heat cycle next round!). Must fire through the ship's **Fore** arc; **AP 4** shreds heavy capital armour.",
  },
];

// ============================================================================
// CHAPTER 4: 24 PLAYABLE STARSHIPS & VARIATIONS (SSD-READY VEHICLE RECORDS!)
// ============================================================================
const SHIP_DEFS = [
  // --- Solar-System & Small Craft (4) ---
  {
    id: "ship-belt-hopper",
    name: "Cinder-Class Belt Hopper",
    group: "Solar-System & Small Craft",
    role: "Solar-System Asteroid Prospector",
    tons: 40,
    tl: 10,
    armour: 2,
    thrust: 2,
    jump: 0,
    sensors: 0,
    computer: 0,
    fuel: 8,
    crew: 2,
    passengers: 2,
    cargo: "18 tons ore bay",
    cost: "MCr 14",
    weapons: [{ name: "Mining Cutting Laser", mount: "Fixed", damage: "2D", range: "Close", dm: 1, ap: 1, traits: "Industrial" }],
    summary: "No-FTL inner-system workhorse built to hop between asteroid belts, moons, and refinery stations. Tough yellow-and-gunmetal plating, hydraulic grapple claws, and huge floodlights.",
    notes: "Cannot make interstellar jumps; carries external fuel pods and an ore-assay scanner (+1 DM to prospecting).",
  },
  {
    id: "ship-belt-hopper-racer",
    name: "Cinder-S System Runner",
    group: "Solar-System & Small Craft",
    role: "High-G Courier & Racing Variation",
    tons: 40,
    tl: 11,
    armour: 1,
    thrust: 5,
    jump: 0,
    sensors: 1,
    computer: 1,
    fuel: 10,
    crew: 1,
    passengers: 1,
    cargo: "4 tons",
    cost: "MCr 19",
    weapons: [{ name: "Pulse Laser", mount: "Fixed", damage: "2D", range: "Long", dm: 2, ap: 0, traits: "" }],
    summary: "A stripped-down Cinder hull gutted of mining claws and crammed with oversized twin fusion bells for the treacherous Ring-Run races and urgent in-system courier dashes.",
    notes: "Variation of the Cinder-Class Belt Hopper. Gains Thrust 5 (+5 Initiative!) and +1 DM on Pilot evade rolls.",
  },
  {
    id: "ship-shuttle-atlas",
    name: "Atlas Orbital Shuttle",
    group: "Solar-System & Small Craft",
    role: "Surface-to-Orbit Utility Shuttle",
    tons: 50,
    tl: 11,
    armour: 2,
    thrust: 3,
    jump: 0,
    sensors: 0,
    computer: 0,
    fuel: 6,
    crew: 2,
    passengers: 16,
    cargo: "15 tons",
    cost: "MCr 18",
    weapons: [],
    summary: "Blunt-nosed ceramic lifting body linking planetary spaceports to high-orbit stations. Handles fierce atmospheric re-entry, hurricane crosswinds, and rough frontier landing pads alike.",
    notes: "Streamlined atmospheric hull; standard docking collar fits every Accord starship and ring station.",
  },
  {
    id: "ship-shuttle-dropship",
    name: "Atlas-M Armoured Marine Shuttle",
    group: "Solar-System & Small Craft",
    role: "Combat Assault Lander Variation",
    tons: 50,
    tl: 12,
    armour: 5,
    thrust: 4,
    jump: 0,
    sensors: 1,
    computer: 1,
    fuel: 8,
    crew: 2,
    passengers: 14,
    cargo: "4 tons munitions",
    cost: "MCr 29",
    weapons: [
      { name: "Twin Pulse Laser", mount: "Chin Turret", damage: "2D+2", range: "Long", dm: 2, ap: 0, traits: "Anti-Infantry" },
      { name: "Micro-Rocket Pod", mount: "Wing Pods", damage: "3D", range: "Short", dm: 0, ap: 1, traits: "Barrage" },
    ],
    summary: "Military assault refit of the Atlas shuttle wrapped in angled stealth-ceramic armour with rapid-drop ventral ramps and chin-mounted suppression lasers for hot orbital insertions.",
    notes: "Variation of the Atlas Orbital Shuttle. Carries one full 14-trooper Accord Marine platoon in battle-dress.",
  },

  // --- Starting Crew Ships & Variations (6) ---
  {
    id: "ship-trader-meridian",
    name: "Meridian-Class Free Trader",
    group: "Starting Crew Ships & Variations",
    role: "Iconic 200t Starting Merchant Ship",
    tons: 200,
    tl: 12,
    armour: 2,
    thrust: 1,
    jump: 1,
    sensors: 0,
    computer: 1,
    fuel: 24,
    crew: 5,
    passengers: 6,
    cargo: "82 tons",
    cost: "MCr 50",
    weapons: [
      { name: "Pulse Laser", mount: "Dorsal Turret", damage: "2D", range: "Long", dm: 2, ap: 0, traits: "" },
      { name: "Beam Laser", mount: "Ventral Turret", damage: "1D", range: "Medium", dm: 4, ap: 0, traits: "Point Defence" },
    ],
    summary: "The quintessential Reach starter ship: boxy, forgiving to repair with a wrench and prayers, packed with 82 tons of cargo hold, six passenger staterooms, and a 40-year mortgage.",
    notes: "Monthly mortgage (0 Ship Shares): 208,333 cr. Includes fuel scoops for free gas-giant refuelling.",
  },
  {
    id: "ship-trader-smuggler",
    name: "Meridian-X Ghost Runner",
    group: "Starting Crew Ships & Variations",
    role: "Stealth Smuggler Free Trader Variation",
    tons: 200,
    tl: 13,
    armour: 3,
    thrust: 2,
    jump: 2,
    sensors: 1,
    computer: 2,
    fuel: 44,
    crew: 4,
    passengers: 2,
    cargo: "48 tons (12t hidden)",
    cost: "MCr 68",
    weapons: [
      { name: "Pulse Laser", mount: "Concealed Dorsal", damage: "2D", range: "Long", dm: 2, ap: 0, traits: "Hidden" },
      { name: "Missile Rack", mount: "Concealed Ventral", damage: "4D", range: "Distant", dm: 0, ap: 0, traits: "Smart" },
    ],
    summary: "A notorious black-market refit of the Meridian hull sacrificing half its passenger cabins for a Skein-2 drive, thermal engine baffles, concealed weapon hatches, and sensor-shielded smuggling lockers.",
    notes: "Variation of the Meridian-Class Free Trader. Imposes -2 DM on customs sensor sweeps trying to scan its hidden holds.",
  },
  {
    id: "ship-scout-pathfinder",
    name: "Pathfinder-Class Deep Scout",
    group: "Starting Crew Ships & Variations",
    role: "100t Starting Exploration & Courier Ship",
    tons: 100,
    tl: 12,
    armour: 2,
    thrust: 2,
    jump: 2,
    sensors: 2,
    computer: 1,
    fuel: 24,
    crew: 3,
    passengers: 1,
    cargo: "12 tons + Air/Raft Bay",
    cost: "MCr 38",
    weapons: [{ name: "Pulse Laser", mount: "Dorsal Turret", damage: "2D", range: "Long", dm: 2, ap: 0, traits: "" }],
    summary: "Sleek arrowhead wedge hull built for long-range starlane charting, diplomatic couriers, and small adventuring crews who prize speed and Skein-2 jump reach over bulk cargo.",
    notes: "Streamlined for planetary landings; carries an onboard fuel processor and survey lab (+1 DM to planetary scans).",
  },
  {
    id: "ship-scout-seeker",
    name: "Pathfinder-R Recon Skiff",
    group: "Starting Crew Ships & Variations",
    role: "Orris Gate & Deep Recon Variation",
    tons: 100,
    tl: 14,
    armour: 3,
    thrust: 3,
    jump: 2,
    sensors: 3,
    computer: 2,
    fuel: 24,
    crew: 3,
    passengers: 2,
    cargo: "6 tons + Drone Rack",
    cost: "MCr 56",
    weapons: [{ name: "Beam Laser", mount: "Retractable Turret", damage: "1D", range: "Medium", dm: 4, ap: 0, traits: "Point Defence" }],
    summary: "Upgraded intelligence and precursor-survey variant of the Pathfinder equipped with folding telemetry dishes, six autonomous recon probes, and harmonic resonance scanners tuned to locate Orris Ring Gates.",
    notes: "Variation of the Pathfinder-Class Deep Scout. +3 Sensors DM and stealth coating (-2 DM to enemy long-range locks).",
  },
  {
    id: "ship-salvage-ironclad",
    name: "Ironclad-Class Salvage Tug",
    group: "Starting Crew Ships & Variations",
    role: "300t Heavy Derelict-Breaker Starter Ship",
    tons: 300,
    tl: 11,
    armour: 5,
    thrust: 2,
    jump: 1,
    sensors: 0,
    computer: 1,
    fuel: 36,
    crew: 6,
    passengers: 2,
    cargo: "95 tons breaker hold",
    cost: "MCr 72",
    weapons: [
      { name: "Beam Laser", mount: "Cutting Turret", damage: "1D", range: "Medium", dm: 4, ap: 1, traits: "Salvage Cutter" },
      { name: "Mass Driver", mount: "Forward Mount", damage: "4D", range: "Very Long", dm: -1, ap: 0, traits: "Debris Clearer" },
    ],
    summary: "Built like an industrial anvil in hazard-orange and bolted titanium: massive hydraulic grapple mandibles, magnetic tow clamps, and an internal machine shop capable of patching breached derelicts in deep vacuum.",
    notes: "Ideal starter ship for salvage crews; grants +2 DM to hull-repair and derelict-cutting Engineering checks.",
  },
  {
    id: "ship-yacht-solaris",
    name: "Solaris-Class Star Yacht",
    group: "Starting Crew Ships & Variations",
    role: "200t Luxury Patron & Diplomatic Vessel",
    tons: 200,
    tl: 13,
    armour: 2,
    thrust: 3,
    jump: 2,
    sensors: 1,
    computer: 2,
    fuel: 44,
    crew: 4,
    passengers: 8,
    cargo: "16 tons + Shuttle Bay",
    cost: "MCr 84",
    weapons: [{ name: "Beam Laser", mount: "Retractable Turret", damage: "1D", range: "Medium", dm: 4, ap: 0, traits: "Point Defence" }],
    summary: "Pearl-white and brushed-gold curves housing a panoramic crystal lounge, four luxury suites, and a fast Skein-2 drive—the preferred vessel of Accord envoys, eccentric patrons, and high-stakes heist crews.",
    notes: "Grants +2 DM to Presence/Diplomacy negotiations hosted aboard its observation deck.",
  },

  // --- Patrol, Customs & Emergency Vessels (4) ---
  {
    id: "ship-patrol-vigil",
    name: "Vigil-Class System Patrol Cutter",
    group: "Patrol, Customs & Emergency Ships",
    role: "400t Accord Customs & Anti-Piracy Corvette",
    tons: 400,
    tl: 13,
    armour: 6,
    thrust: 4,
    jump: 2,
    sensors: 2,
    computer: 2,
    fuel: 88,
    crew: 10,
    passengers: 6,
    cargo: "30 tons + Brig",
    cost: "MCr 162",
    weapons: [
      { name: "Pulse Laser", mount: "Dorsal Turret", damage: "2D", range: "Long", dm: 2, ap: 0, traits: "" },
      { name: "Missile Rack", mount: "Forward Cells", damage: "4D", range: "Distant", dm: 0, ap: 0, traits: "Smart" },
      { name: "Beam Laser", mount: "Ventral Turret", damage: "1D", range: "Medium", dm: 4, ap: 0, traits: "Point Defence" },
    ],
    summary: "The sharp blue-and-silver fist of Accord law along the frontier starlanes. Fast enough to run down smugglers, tough enough to trade broadsides with corsairs, and carrying a six-cell armoured brig.",
    notes: "Includes an internal launch bay for a 20-ton customs gig and a marine boarding squad.",
  },
  {
    id: "ship-patrol-interceptor",
    name: "Vigil-V Fast Interceptor",
    group: "Patrol, Customs & Emergency Ships",
    role: "High-Thrust Pursuit Corvette Variation",
    tons: 400,
    tl: 14,
    armour: 5,
    thrust: 6,
    jump: 2,
    sensors: 3,
    computer: 3,
    fuel: 96,
    crew: 8,
    passengers: 0,
    cargo: "10 tons",
    cost: "MCr 195",
    weapons: [
      { name: "Particle Beam", mount: "Dorsal Barbette", damage: "3D", range: "Very Long", dm: 0, ap: 0, traits: "Radiation" },
      { name: "Pulse Laser", mount: "Port Turret", damage: "2D", range: "Long", dm: 2, ap: 0, traits: "" },
      { name: "Pulse Laser", mount: "Starboard Turret", damage: "2D", range: "Long", dm: 2, ap: 0, traits: "" },
    ],
    summary: "Pursuit variant of the Vigil Patrol Cutter that rips out its brig and cargo bay for a quad-cluster Thrust-6 M-Drive and a heavy dorsal Particle Beam Barbette designed to cripple fleeing raiders.",
    notes: "Variation of the Vigil-Class Patrol Cutter. Thrust 6 (+6 Initiative!) makes it the fastest patrol vessel in the sector.",
  },
  {
    id: "ship-medevac-mercy",
    name: "Mercy-Class Orbital Medevac Cutter",
    group: "Patrol, Customs & Emergency Ships",
    role: "200t Rapid Trauma & Hospital Ship",
    tons: 200,
    tl: 13,
    armour: 3,
    thrust: 4,
    jump: 2,
    sensors: 2,
    computer: 2,
    fuel: 44,
    crew: 6,
    passengers: 18,
    cargo: "12 tons medical supplies",
    cost: "MCr 78",
    weapons: [{ name: "Beam Laser", mount: "Defensive Turret", damage: "1D", range: "Medium", dm: 4, ap: 0, traits: "Point Defence" }],
    summary: "High-visibility clinical white and rescue-amber emergency frigate equipped with two full robotic surgical suites, twelve cryo-stasis pods, and an extendable pressurized rescue collar.",
    notes: "Protected by Accord Medevac Neutrality Transponders; grants +2 DM to all Medic & Surgery checks aboard.",
  },
  {
    id: "ship-rescue-triage",
    name: "Samaritan-Class Deep-Space Rescue Tender",
    group: "Patrol, Customs & Emergency Ships",
    role: "300t Hull-Breach & Emergency Tanker Variation",
    tons: 300,
    tl: 12,
    armour: 5,
    thrust: 3,
    jump: 2,
    sensors: 2,
    computer: 1,
    fuel: 90,
    crew: 8,
    passengers: 24,
    cargo: "35 tons patch plates & O₂",
    cost: "MCr 96",
    weapons: [{ name: "Beam Laser", mount: "Debris Turret", damage: "1D", range: "Medium", dm: 4, ap: 0, traits: "Point Defence" }],
    summary: "Emergency response tender built to race into asteroid storms and battle aftermath: carries rapid-seal foam cannons, pressurized hydrogen transfer booms to refuel stranded ships, and oxygen tanks for 24 survivors.",
    notes: "Variation of the Mercy-Class Medevac. Can transfer up to 6 Fuel bubbles and restore full O₂ to a docked ship in 10 minutes.",
  },

  // --- Pirate Corsairs & Raiders (3) ---
  {
    id: "ship-pirate-fang",
    name: "Fang-Class Void Corsair",
    group: "Pirate Corsairs & Raiders",
    role: "400t Heavy Frontier Raider",
    tons: 400,
    tl: 12,
    armour: 5,
    thrust: 3,
    jump: 2,
    sensors: 1,
    computer: 1,
    fuel: 84,
    crew: 12,
    passengers: 8,
    cargo: "65 tons loot hold",
    cost: "MCr 142",
    weapons: [
      { name: "Particle Beam", mount: "Dorsal Barbette", damage: "3D", range: "Very Long", dm: 0, ap: 0, traits: "Radiation" },
      { name: "Pulse Laser", mount: "Port Turret", damage: "2D", range: "Long", dm: 2, ap: 0, traits: "" },
      { name: "Missile Rack", mount: "Starboard Rack", damage: "4D", range: "Distant", dm: 0, ap: 0, traits: "Smart" },
    ],
    summary: "Asymmetrical matte-black predator bristling with welded-on scrap armour, forward magnetic boarding clamps, and enough firepower to crack a Free Trader's shields in two salvos.",
    notes: "Carries a dedicated breaching airlock and spare transponder spoofing rig.",
  },
  {
    id: "ship-pirate-qship",
    name: "Fang-Q Armed Merchant Q-Ship",
    group: "Pirate Corsairs & Raiders",
    role: "Disguised Raider Ambush Variation",
    tons: 400,
    tl: 12,
    armour: 6,
    thrust: 3,
    jump: 2,
    sensors: 2,
    computer: 2,
    fuel: 84,
    crew: 14,
    passengers: 6,
    cargo: "40 tons",
    cost: "MCr 165",
    weapons: [
      { name: "Particle Beam", mount: "Hidden Bay", damage: "3D", range: "Very Long", dm: 0, ap: 0, traits: "Ambush" },
      { name: "Missile Rack", mount: "Hidden Port Bay", damage: "4D", range: "Distant", dm: 0, ap: 0, traits: "Smart" },
      { name: "Missile Rack", mount: "Hidden Starboard Bay", damage: "4D", range: "Distant", dm: 0, ap: 0, traits: "Smart" },
    ],
    summary: "Looks on passive sensors like a rust-streaked bulk freighter limping on one engine—until its hinged cargo panels blow open at Short range to unveil twin Missile Racks and a charged Particle Beam.",
    notes: "Variation of the Fang-Class Corsair. Detecting its concealed weapons before firing requires Sensors (Difficult 10+).",
  },
  {
    id: "ship-pirate-skiff",
    name: "Jackal-Class Boarding Skiff",
    group: "Pirate Corsairs & Raiders",
    role: "60t Fast Hull-Breacher Pod",
    tons: 60,
    tl: 11,
    armour: 4,
    thrust: 5,
    jump: 0,
    sensors: 0,
    computer: 1,
    fuel: 10,
    crew: 2,
    passengers: 12,
    cargo: "4 tons breaching gear",
    cost: "MCr 22",
    weapons: [{ name: "Plasma Hull-Cutter", mount: "Nose Ring", damage: "3D", range: "Adjacent", dm: 2, ap: 3, traits: "Breacher" }],
    summary: "Jagged charcoal assault pod launched from corsair motherships or asteroid hideouts. Slams onto an enemy hull with magnetic spikes and burns a boarding hole straight into a target compartment in two rounds.",
    notes: "Once clamped at Adjacent range, inflicts an automatic Compartment Hull Breach unless repelled!",
  },

  // --- Capital Ships: Cruisers, Battleships & Battlestar Carriers (7) ---
  {
    id: "ship-cruiser-aegis",
    name: "Aegis-Class Accord Explorer Cruiser",
    group: "Cruisers, Battleships & Fleet Carriers",
    role: "1,200t Slipstream Warp Science & Diplomacy Cruiser",
    tons: 1200,
    tl: 14,
    armour: 8,
    thrust: 4,
    jump: 3,
    sensors: 4,
    computer: 3,
    fuel: 180,
    crew: 85,
    passengers: 40,
    cargo: "110 tons + 2 Atlas Shuttles",
    cost: "MCr 680",
    weapons: [
      { name: "Particle Beam", mount: "Dorsal Array", damage: "3D", range: "Very Long", dm: 1, ap: 0, traits: "Radiation" },
      { name: "Pulse Laser", mount: "Port Array", damage: "2D", range: "Long", dm: 2, ap: 0, traits: "" },
      { name: "Pulse Laser", mount: "Starboard Array", damage: "2D", range: "Long", dm: 2, ap: 0, traits: "" },
      { name: "Missile Rack", mount: "Fore Torpedo Bay", damage: "4D", range: "Distant", dm: 1, ap: 0, traits: "Smart" },
    ],
    summary: "Flagship of the Accord Explorer Fleet: pearl-silver saucer command hull, graceful engineering spine, and twin luminous azure Slipstream Warp nacelles built for five-year deep-reach voyages and first-contact diplomacy.",
    notes: "Equipped with a Slipstream Warp Drive (1.5 parsecs/day), full xenobiology labs, and high-capacity multi-arc deflector shields.",
  },
  {
    id: "ship-cruiser-strike",
    name: "Aegis-S Frontier Strike Cruiser",
    group: "Cruisers, Battleships & Fleet Carriers",
    role: "1,200t Heavy Combat Cruiser Variation",
    tons: 1200,
    tl: 14,
    armour: 11,
    thrust: 5,
    jump: 3,
    sensors: 3,
    computer: 4,
    fuel: 180,
    crew: 95,
    passengers: 24,
    cargo: "60 tons + Marine Dropship",
    cost: "MCr 790",
    weapons: [
      { name: "Railgun Barbette", mount: "Fore Port Bay", damage: "5D", range: "Long", dm: 0, ap: 2, traits: "" },
      { name: "Railgun Barbette", mount: "Fore Starboard Bay", damage: "5D", range: "Long", dm: 0, ap: 2, traits: "" },
      { name: "Particle Beam", mount: "Dorsal Barbette", damage: "3D", range: "Very Long", dm: 0, ap: 0, traits: "Radiation" },
      { name: "Missile Rack", mount: "Aft Salvo Bay", damage: "4D", range: "Distant", dm: 0, ap: 0, traits: "Smart" },
    ],
    summary: "Wartime refit of the Aegis Cruiser armoured in slate-steel composite plates with reinforced forward shield projectors, twin recessed Railgun Barbettes, and armoured low-profile warp nacelles.",
    notes: "Variation of the Aegis-Class Explorer Cruiser. Built to hunt enemy raiders and hold contested Orris Super-Rings.",
  },
  {
    id: "ship-destroyer-halberd",
    name: "Halberd-Class Escort Destroyer",
    group: "Cruisers, Battleships & Fleet Carriers",
    role: "800t Rotating-Centrifuge Escort Warship",
    tons: 800,
    tl: 13,
    armour: 9,
    thrust: 4,
    jump: 2,
    sensors: 2,
    computer: 3,
    fuel: 160,
    crew: 64,
    passengers: 12,
    cargo: "45 tons + 4 Fighters",
    cost: "MCr 440",
    weapons: [
      { name: "Particle Beam", mount: "Fore Port Lance", damage: "3D", range: "Very Long", dm: 0, ap: 1, traits: "Radiation" },
      { name: "Particle Beam", mount: "Fore Starboard Lance", damage: "3D", range: "Very Long", dm: 0, ap: 1, traits: "Radiation" },
      { name: "Beam Laser", mount: "Flak Defence Grid", damage: "1D", range: "Medium", dm: 4, ap: 0, traits: "Point Defence" },
    ],
    summary: "Angular dark-titanium warship patterned on Concordia fleet doctrine: a central rotating centrifuge section provides natural gravity during years-long patrols while twin forward heavy particle cannons hammer enemy hulls.",
    notes: "Fitted with a Hyperspace Rift Core and internal hangar rack for 4 interceptors.",
  },
  {
    id: "ship-battleship-sovereign",
    name: "Sovereign-Class Dreadnought Battleship",
    group: "Cruisers, Battleships & Fleet Carriers",
    role: "3,000t Capital Line-of-Battle Fortress",
    tons: 3000,
    tl: 14,
    armour: 14,
    thrust: 3,
    jump: 3,
    sensors: 3,
    computer: 4,
    fuel: 450,
    crew: 240,
    passengers: 80,
    cargo: "220 tons",
    cost: "MCr 1,950",
    weapons: [
      { name: "Spinal Nova Lance", mount: "Axial Spinal", damage: "10D", range: "Distant", dm: 1, ap: 4, traits: "Heat +4, Fore Only" },
      { name: "Railgun Barbette", mount: "Dorsal Bay Alpha", damage: "5D", range: "Long", dm: 0, ap: 2, traits: "" },
      { name: "Railgun Barbette", mount: "Dorsal Bay Beta", damage: "5D", range: "Long", dm: 0, ap: 2, traits: "" },
      { name: "Missile Rack", mount: "Broadside Salvo", damage: "4D", range: "Distant", dm: 0, ap: 0, traits: "Smart" },
    ],
    summary: "A floating armoured citadel built to anchor an entire sector fleet. Its split prow houses an axial Spinal Nova Lance backed by triple dorsal Railgun Bays and deep concentric SSD shield banks.",
    notes: "Requires a Class A shipyard for drydock service; carries a full company of Accord Marines.",
  },
  {
    id: "ship-battleship-siege",
    name: "Sovereign-B Siege Monitor",
    group: "Cruisers, Battleships & Fleet Carriers",
    role: "3,000t Orbital Bombardment Variation",
    tons: 3000,
    tl: 14,
    armour: 16,
    thrust: 2,
    jump: 2,
    sensors: 2,
    computer: 3,
    fuel: 400,
    crew: 220,
    passengers: 120,
    cargo: "300 tons munitions",
    cost: "MCr 2,100",
    weapons: [
      { name: "Orbital Mass Driver", mount: "Ventral Siege Bay", damage: "8D", range: "Very Long", dm: 0, ap: 3, traits: "Siege, Heat +3" },
      { name: "Railgun Barbette", mount: "Port Broadside", damage: "5D", range: "Long", dm: 0, ap: 2, traits: "" },
      { name: "Railgun Barbette", mount: "Starboard Broadside", damage: "5D", range: "Long", dm: 0, ap: 2, traits: "" },
      { name: "Beam Laser", mount: "Point Defence Grid", damage: "1D", range: "Medium", dm: 4, ap: 0, traits: "Point Defence" },
    ],
    summary: "Armour-encrusted siege refit of the Sovereign Dreadnought wrapped in hexagonal thermal re-entry tiles and mounting massive ventral kinetic bombardment mass-drivers to crack fortified orbital stations and bunker worlds.",
    notes: "Variation of the Sovereign-Class Dreadnought Battleship. Armour 16 resists nearly all light turret fire.",
  },
  {
    id: "ship-carrier-valkyrion",
    name: "Valkyrion-Class Fleet Battlestar",
    group: "Cruisers, Battleships & Fleet Carriers",
    role: "4,000t Ribbed-Armour Dual-Pod Fleet Carrier",
    tons: 4000,
    tl: 13,
    armour: 14,
    thrust: 3,
    jump: 3,
    sensors: 3,
    computer: 4,
    fuel: 560,
    crew: 380,
    passengers: 100,
    cargo: "320 tons + 24 Strike Fighters",
    cost: "MCr 2,400",
    weapons: [
      { name: "Railgun Barbette", mount: "Main Dorsal Battery", damage: "5D", range: "Long", dm: 0, ap: 2, traits: "" },
      { name: "Railgun Barbette", mount: "Main Ventral Battery", damage: "5D", range: "Long", dm: 0, ap: 2, traits: "" },
      { name: "Flak Curtain Grid", mount: "Port & Starboard PDS", damage: "2D", range: "Short", dm: 3, ap: 0, traits: "Flak Curtain" },
      { name: "Missile Rack", mount: "Fore Heavy Tubes", damage: "4D", range: "Distant", dm: 0, ap: 0, traits: "Smart" },
    ],
    summary: "Iconic ribbed-steel capital carrier combining dreadnought-grade armour with twin flanking flight-deck pods that catapult two full squadrons of space superiority fighters through roaring walls of defensive flak fire.",
    notes: "Twin launch pods retract flush into the main hull before executing combat Skein Jumps; hardwired air-gapped computers immune to remote hacking!",
  },
  {
    id: "ship-carrier-colonial",
    name: "Valkyrion-E Exodus Ark Carrier",
    group: "Cruisers, Battleships & Fleet Carriers",
    role: "4,000t Refugee Fleet Flagship Variation",
    tons: 4000,
    tl: 13,
    armour: 12,
    thrust: 3,
    jump: 3,
    sensors: 4,
    computer: 3,
    fuel: 600,
    crew: 340,
    passengers: 1200,
    cargo: "500 tons + 12 Fighters + Hydroponics",
    cost: "MCr 2,250",
    weapons: [
      { name: "Railgun Barbette", mount: "Dorsal Battery", damage: "5D", range: "Long", dm: 0, ap: 2, traits: "" },
      { name: "Flak Curtain Grid", mount: "Perimeter PDS", damage: "2D", range: "Short", dm: 3, ap: 0, traits: "Flak Curtain" },
      { name: "Missile Rack", mount: "Fore Salvo", damage: "4D", range: "Distant", dm: 0, ap: 0, traits: "Smart" },
    ],
    summary: "Long-endurance survival flagship refit of the Valkyrion Battlestar that converts its starboard flight pod into luminous glass hydroponic garden domes, water recyclers, and civilian refugee berths for multi-year deep-space exodus voyages.",
    notes: "Variation of the Valkyrion-Class Fleet Battlestar. Self-sustaining life support for up to 1,500 souls without starport resupply.",
  },
];

// ============================================================================
// BUILD PICTURES, PLAYABLE RECORDS, SHAREABLE HANDOUTS & ROLLABLE TABLES
// ============================================================================
const ALL_ART_IDS = [
  "cover-shipyards",
  ...SYSTEM_GUIDES.map((g) => g.id),
  ...DRIVE_DEFS.map((d) => d.id),
  ...SHIP_WEAPON_DEFS.map((w) => w.id),
  ...SHIP_DEFS.map((s) => s.id),
];

const PICTURES = {
  ...Object.fromEntries(ALL_ART_IDS.map((id) => [`images/shipyards/${id}.webp`, path.join(ART_DIR, `${id}.webp`)])),
  ...Object.fromEntries(SHIP_DEFS.map((s) => [`tokens/shipyards/${s.id}.webp`, path.join(TOKENS_DIR, `${s.id}.webp`)])),
};

const picRef = (id) => `images/shipyards/${id}.webp@${BOOK_NAME}`;

export const SHIPYARD_VEHICLES = SHIP_DEFS.map((s) => ({
  name: s.name,
  type: "Starship",
  subtype: s.role,
  class: s.name,
  tons: s.tons,
  tl: s.tl,
  cost: s.cost,
  armour: s.armour,
  hp: Math.max(4, Math.floor(s.tons / 2.5)),
  thrust: s.thrust,
  jump: s.jump,
  sensors: s.sensors,
  computer: s.computer,
  fuel: s.fuel,
  crewcount: s.crew,
  passengers: s.passengers,
  cargo: s.cargo,
  ...(s.weapons.length ? { weapons: ids(s.weapons) } : {}),
  portrait: picRef(s.id),
  picture: picRef(s.id),
  token: `tokens/shipyards/${s.id}.webp@${BOOK_NAME}`,
  notes: `${s.summary} ${s.notes}`,
  text: withLinks(
    `**${s.role}** (${s.tons} tons · TL ${s.tl}) · **Cost:** ${s.cost}\n\n${s.summary}\n\n**Hull:** ${Math.max(4, Math.floor(s.tons / 2.5))} · **Armour:** ${s.armour} · **Thrust:** ${s.thrust}G · **Jump/Skein:** ${s.jump} · **Fuel:** ${s.fuel}t · **Crew:** ${s.crew} · **Cargo:** ${s.cargo}\n\n**Notes:** ${s.notes}`,
    [imgLink(s.name, s.name)],
  ),
  __category: s.group,
}));

export const SHIPYARD_IMAGES = [
  handout("Cover — Shipyards & Starlanes", "shipyards/cover-shipyards", "Cover"),
  ...SYSTEM_GUIDES.map((g) => handout(g.name, `shipyards/${g.id}`, "Acquisition & Trade")),
  ...DRIVE_DEFS.map((d) => handout(d.name, `shipyards/${d.id}`, "Drives & Ring Gates")),
  ...SHIP_WEAPON_DEFS.map((w) => handout(w.name, `shipyards/${w.id}`, "Ship Weapons")),
  ...SHIP_DEFS.map((s) => handout(s.name, `shipyards/${s.id}`, s.group)),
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
  __category: "Shipyards & Starlanes",
});

export const SHIPYARD_TABLES = [
  table2d6("Starting Ship Quirks & History", "Roll 2d6 when acquiring a used, salvaged, or mortgaged starter ship to give the hull memorable personality.", [
    [2, 2, "Haunted Transponder — Former pirate prize! Customs patrols automatically flag the hull on approach until the crew clears its record."],
    [3, 4, "Cranky Coolant Valves — Whenever Reactor Heat crosses 50%, Engineering checks take -1 DM until purged in drydock."],
    [5, 6, "Well-Loved Galley & Bunks — Previous crew installed acoustic insulation and an espresso condenser (+1 DM to crew morale & Steward tasks)."],
    [7, 8, "Hidden Smuggler Bulkhead — A welded false wall behind Cargo Bay B conceals 4 tons of lead-lined, scan-shielded space!"],
    [9, 10, "Overclocked M-Drive Coils — Once per space combat, the Pilot may push +1 extra Thrust for one round at the cost of +2 SSD Heat."],
    [11, 11, "Precursor Astrogation Chip — Unlisted antique board tucked inside the nav-core grants +1 DM to Astrogation near Orris Ring Gates."],
    [12, 12, "Lucky Keel — Survived three sector wars; automatically ignores the first Hull Breach suffered once per campaign arc!"],
  ]),
  table2d6("Speculative Freight & Cargo Lots", "Roll 2d6 at any starport trade terminal to generate an available speculative cargo lot.", [
    [2, 3, "Frontier Ore & Raw Alloys — 2,000 cr/ton (1d6 × 10 tons). High demand on Industrial & Shipyard worlds (+40%)."],
    [4, 5, "Hydroponic Grain & Spices — 1,500 cr/ton (2d6 × 5 tons). Always sells cleanly on Asteroid Belts & Barren worlds (+35%)."],
    [6, 7, "Accord Consumer Electronics — 8,000 cr/ton (1d6 × 5 tons). Solid +25% margin on Frontier colonies."],
    [8, 9, "Cryo-Medical Biologics — 18,000 cr/ton (1d6 × 2 tons). Requires powered cryo-hold; sells +60% on plague or war zones."],
    [10, 11, "Aelari Starlight Wines & Art — 25,000 cr/ton (1d6 tons). Sells +70% on Core worlds & Star Yacht hubs."],
    [12, 12, "Sealed Precursor Relic Crates — 50,000 cr/ton (2 tons). Buyer is anonymous; Roll 2d6—on 2–5, rival collectors are watching the dock!"],
  ]),
  table2d6("Orris Ring Gate Dial Anomalies", "Roll 2d6 when dialing an uncharted, ancient, or solar-storm-disturbed Orris Planetary Dial-Gate or Orbital Super-Ring.", [
    [2, 2, "Solar Flare Temporal Slip — The team emerges cleanly, but local clocks are 3d6 hours ahead (or behind!) mission time."],
    [3, 4, "Atmospheric Pressure Surge — Receiving gate sits in deep ocean or vacuum; iris shimmer flashes amber warning before opening!"],
    [5, 6, "Static Discharge — Comms crackle out for 1d6 minutes on arrival; minor electrostatic jolt (no damage, dramatic sparks)."],
    [7, 9, "Clean Harmonic Lock — Crisp sapphire ripple; smooth transit with full radio telemetry both ways."],
    [10, 11, "Echoed Distress Beacon — A faint automated SOS from an explorer crew rides back through the wormhole before closure."],
    [12, 12, "Hidden Eighth-Glyph Cascade — The ring resonates with a forgotten deep-galaxy archive coordinate stored in its dial crystal!"],
  ]),
  table2d6("Deep-Space Starlane Encounters", "Roll 2d6 when dropping out of Skein-Fold, cruising Warp, or approaching a system jump limit.", [
    [2, 3, "Ambush on the Beacon! — A Fang-Q Q-Ship posing as a disabled freighter broadcasts a fake distress call."],
    [4, 5, "Accord Customs Sweep — A Vigil Patrol Cutter hails for transponder verification and cargo manifest inspection."],
    [6, 7, "Drifting Salvage Hulk — A silent Meridian trader tumbled off-course with blinking emergency beacons and intact cargo."],
    [8, 9, "Merchant Convoy — Three freighters escorted by a Halberd Destroyer; offers fresh sector news & trade rumors."],
    [10, 11, "Mercy Medevac Call — An emergency cutter requests fuel transfer or escort past an unstable radiation squall."],
    [12, 12, "Exodus Fleet Sighting — A majestic Valkyrion-E Ark Carrier & its civilian convoy glide silently across the starfield!"],
  ]),
];

// Book Reader page helpers
const guidePage = (g) => ({
  name: g.name,
  keywords: g.keywords,
  blocks: pictured(withLinks(g.body, [imgLink(g.name, g.name)]), `images/shipyards/${g.id}.webp`, g.name),
});

const drivePage = (d) => ({
  name: d.name,
  keywords: `${d.name.toLowerCase()} ${d.category.toLowerCase()} drive ftl gate tl${d.tl}`,
  blocks: pictured(
    withLinks(
      `### ${d.name}

| System Class | Tech Level |
|---|---|
| **${d.category}** | **TL ${d.tl}** |

${d.summary}

${d.rules}`,
      [imgLink(d.name, d.name)],
    ),
    `images/shipyards/${d.id}.webp`,
    `${d.name} (TL ${d.tl})`,
  ),
});

const shipWeaponPage = (w) => ({
  name: w.name,
  keywords: `${w.name.toLowerCase()} ship weapon ${w.mount.toLowerCase()} turret tl${w.tl}`,
  blocks: pictured(
    withLinks(
      `### ${w.name}

| Mount | Tech Level | Damage | Range | DM | AP | SSD Heat |
|---|---|---|---|---|---|---|
| **${w.mount}** | TL ${w.tl} | **${w.damage}** | ${w.range} | ${w.dm} | ${w.ap} | **+${w.heat}** |

${w.summary}

${w.rules}`,
      [imgLink(w.name, w.name)],
    ),
    `images/shipyards/${w.id}.webp`,
    `${w.name} (${w.mount} · ${w.damage})`,
  ),
});

const shipPage = (s) => ({
  name: s.name,
  keywords: `${s.name.toLowerCase()} ${s.role.toLowerCase()} ${s.group.toLowerCase()} starship ${s.tons}t tl${s.tl}`,
  blocks: pictured(
    withLinks(
      `### ${s.name}

| Cost | Tonnage | TL | Hull | Armour | Thrust | Jump | Fuel | Crew + Pass. | Cargo |
|---|---|---|---|---|---|---|---|---|---|
| **${s.cost}** | ${s.tons}t | ${s.tl} | **${Math.max(4, Math.floor(s.tons / 2.5))}** | **${s.armour}** | **${s.thrust}G** | **${s.jump}** | ${s.fuel}t | ${s.crew} + ${s.passengers} | ${s.cargo} |

${s.summary}

**Armament:** ${s.weapons.length ? s.weapons.map((w) => `${w.name} (${w.damage}, ${w.mount}, ${w.range}${w.ap ? `, AP ${w.ap}` : ""})`).join(" · ") : "Unarmed civilian hull"}

**Operational & SSD Notes:** ${s.notes}`,
      [vehLink(s.name), imgLink(s.name, s.name)],
    ),
    `images/shipyards/${s.id}.webp`,
    `${s.name} (${s.tons}t · ${s.cost})`,
  ),
});

const SHIP_GROUPS = [
  "Solar-System & Small Craft",
  "Starting Crew Ships & Variations",
  "Patrol, Customs & Emergency Ships",
  "Pirate Corsairs & Raiders",
  "Cruisers, Battleships & Fleet Carriers",
];

export const SHIPYARDS_AND_STARLANES = {
  name: BOOK_NAME,
  displayName: "Apeira Astra: Shipyards & Starlanes",
  category: "Apeira Astra",
  ruleset: RULESET,
  author: "The Kraken",
  playersBook: true,
  thumbnail: path.join(ART_DIR, "cover-shipyards.webp"),
  pictures: PICTURES,
  players: {
    vehicle: SHIPYARD_VEHICLES,
    image: SHIPYARD_IMAGES,
    tables: SHIPYARD_TABLES,
  },
  reference: [
    {
      name: "Dockmaster's Welcome",
      sections: [
        {
          name: "Using This Book",
          pages: [
            {
              name: "Shipyards & Starlanes",
              keywords: "shipyards starlanes starships ftl orris gates mortgage ssd",
              blocks: pictured(
                withLinks(
                  `*Apeira Astra: Shipyards & Starlanes* is the complete fleet, propulsion, and starlane operations manual for the Boundless Stars—featuring **41 bespoke illustrated entries** and **24 playable starships & hull variations** that spawn directly into Maelstrom's interactive **BattleTech-style Starship Tactical SSD**!

### What's Inside

- **Acquiring & Paying for Your Ship:** Complete 40-year mortgage rules, Starfarer Lifepath **Ship Shares**, salvage refits, patron charters, monthly operating ledgers, and speculative cargo trade.
- **Engines, FTL & Orris Ring Gates:** Reaction thrusters, Gravitic M-Drives, Skein-Fold Jump Drives, Slipstream Warp Drives, Hyperspace Rift Cores, Planetary Dial-Gates, and Orbital Super-Rings.
- **Ship Weapon Systems & SSD Combat:** Laser turrets, Particle Barbettes, Railgun Bays, Smart Torpedoes, Flak Curtains, and Spinal Nova Lances—all integrated with Shield, Armour, Structure, Fuel, Reactor Heat, and Bulkhead Seals.
- **24 Spawnable Starships & Variations:** Every ship class includes both its iconic base hull and distinct tactical variations—from Belt Hoppers and Shuttles to Free Traders, Medevac Cutters, Pirate Q-Ships, Explorer Cruisers, Dreadnoughts, and **Valkyrion Fleet Battlestars**—each with a circular ship token and **Show to Players** art!`,
                  [imgLink("Cover — Shipyards & Starlanes", "Cover — Shipyards & Starlanes")],
                ),
                "images/shipyards/cover-shipyards.webp",
                "Apeira Astra: Shipyards & Starlanes",
              ),
            },
          ],
        },
      ],
    },
    {
      name: "Acquiring & Financing Your Ship",
      sections: [{ name: "Mortgages, Salvage & Trade", pages: SYSTEM_GUIDES.map(guidePage) }],
    },
    {
      name: "Engines, FTL Drives & Orris Ring Gates",
      sections: [
        { name: "Sublight & FTL Propulsion", pages: DRIVE_DEFS.slice(0, 5).map(drivePage) },
        { name: "The Orris Ring Gate Network", pages: DRIVE_DEFS.slice(5).map(drivePage) },
      ],
    },
    {
      name: "Ship Weapon Systems",
      sections: [{ name: "Turrets, Bays, Flak & Spinal Mounts", pages: SHIP_WEAPON_DEFS.map(shipWeaponPage) }],
    },
    {
      name: "Starships & Hull Variations",
      sections: SHIP_GROUPS.map((group) => ({
        name: group,
        pages: SHIP_DEFS.filter((s) => s.group === group).map(shipPage),
      })),
    },
    {
      name: "Starlane Tables & Credits",
      sections: [
        {
          name: "GM Tables & Credits",
          pages: [
            {
              name: "Shipyard & Starlane Tables",
              keywords: "tables quirks cargo freight orris gate encounters",
              text: withLinks(
                `Four rollable **2d6 tables** for rolling used-ship quirks, generating speculative cargo lots, resolving Orris Ring Gate dial anomalies, and populating deep-space starlanes!`,
                SHIPYARD_TABLES.map((t) => tableLink(t.name)),
              ),
            },
            {
              name: "Credits & Original Work",
              keywords: "credits license copyright original apeira astra",
              text: `**Apeira Astra: Shipyards & Starlanes**

*An Original Starship, FTL Propulsion & Trade Supplement for Apeira Astra on Maelstrom VTT*

- **Created & Written by:** The Kraken
- **Rules System:** Apeira Astra (2d6 + Skill + Characteristic Modifier, Starship Tactical SSD)
- **Artwork:** 41 bespoke hard-sci-fi illustrations and 24 circular starship map tokens rendered locally for Maelstrom VTT.

All starship classes, hull variations, propulsion systems, Orris Ring Gates, and text in this supplement are original works created for the *Apeira Astra* universe in Maelstrom VTT.`,
            },
          ],
        },
      ],
    },
  ],
};
