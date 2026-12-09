// Apeira Astra: Starfarer Lifepath Career Engine (100% original 2d6 sci-fi lifepath).
// Gives players an interactive Traveller-style term-by-term career generator built
// natively on Apeira Astra's six characteristics, 23 skills, and 7 Paths:
// Fleet, Marine, Scout, Merchant, Engineer, Medic, and Drifter.

export const CAREERS = {
  Fleet: {
    name: "Fleet",
    tagline: "Accord patrol cutters, bridge watches, and long skein deployments.",
    qualify: { stat: "training", target: 7 },
    survival: { stat: "intellect", target: 6 },
    advance: { stat: "training", target: 7 },
    signature: "pilot",
    ranks: [
      { rank: 0, title: "Rating", bonus: "zerog" },
      { rank: 1, title: "Ensign", bonus: "pilot" },
      { rank: 2, title: "Lieutenant", bonus: "tactics" },
      { rank: 3, title: "Commander", bonus: "leadership" },
      { rank: 4, title: "Captain", bonus: "astrogation" },
    ],
    tables: {
      personal: ["+1 Reflex", "+1 Training", "+1 Grit", "+1 Intellect", "athletics", "leadership"],
      service: ["pilot", "zerog", "gunnery", "electronics", "astrogation", "tactics"],
      specialist: ["astrogation", "gunnery", "engineering", "electronics", "leadership", "tactics"],
    },
    cash: [1000, 2000, 3000, 5000, 8000, 12000],
    benefits: ["Service Pistol", "+1 Presence", "Ship Share (1)", "Data Slate", "Ship Share (2)", "Combat Armour"],
  },
  Marine: {
    name: "Marine",
    tagline: "Airlock breachers, station security, and zero-G boarding squads.",
    qualify: { stat: "grit", target: 7 },
    survival: { stat: "grit", target: 7 },
    advance: { stat: "presence", target: 7 },
    signature: "firearms",
    ranks: [
      { rank: 0, title: "Trooper", bonus: "firearms" },
      { rank: 1, title: "Corporal", bonus: "melee" },
      { rank: 2, title: "Sergeant", bonus: "tactics" },
      { rank: 3, title: "Lieutenant", bonus: "leadership" },
      { rank: 4, title: "Major", bonus: "heavyweapons" },
    ],
    tables: {
      personal: ["+1 Brawn", "+1 Reflex", "+1 Grit", "athletics", "melee", "survival"],
      service: ["firearms", "melee", "zerog", "heavyweapons", "tactics", "recon"],
      specialist: ["heavyweapons", "tactics", "leadership", "medicine", "electronics", "stealth"],
    },
    cash: [800, 1500, 2500, 4000, 6000, 10000],
    benefits: ["Carbine", "+1 Brawn", "Flak Vest", "Laser Pistol", "+1 Grit", "Combat Armour"],
  },
  Scout: {
    name: "Scout",
    tagline: "Charting dead systems, first landings, and Ring-Gate anomalies.",
    qualify: { stat: "intellect", target: 6 },
    survival: { stat: "grit", target: 7 },
    advance: { stat: "intellect", target: 7 },
    signature: "recon",
    ranks: [
      { rank: 0, title: "Surveyor", bonus: "recon" },
      { rank: 1, title: "Pathfinder", bonus: "survival" },
      { rank: 2, title: "Senior Scout", bonus: "pilot" },
      { rank: 3, title: "Lead Cartographer", bonus: "astrogation" },
      { rank: 4, title: "Rim Explorer", bonus: "science" },
    ],
    tables: {
      personal: ["+1 Reflex", "+1 Grit", "+1 Intellect", "survival", "athletics", "stealth"],
      service: ["recon", "pilot", "survival", "astrogation", "drive", "mechanics"],
      specialist: ["science", "electronics", "stealth", "astrogation", "medicine", "zerog"],
    },
    cash: [1000, 1800, 3000, 4500, 7000, 10000],
    benefits: ["Hand Scanner", "Ship Share (1)", "Skein Chart", "+1 Intellect", "Vac Suit", "Ship Share (2)"],
  },
  Merchant: {
    name: "Merchant",
    tagline: "Cargo manifests, frontier trade lanes, and portside deals.",
    qualify: { stat: "presence", target: 6 },
    survival: { stat: "intellect", target: 5 },
    advance: { stat: "presence", target: 7 },
    signature: "trade",
    ranks: [
      { rank: 0, title: "Deckhand", bonus: "trade" },
      { rank: 1, title: "Purser", bonus: "persuade" },
      { rank: 2, title: "Factor", bonus: "streetwise" },
      { rank: 3, title: "Master", bonus: "pilot" },
      { rank: 4, title: "Syndicate Captain", bonus: "leadership" },
    ],
    tables: {
      personal: ["+1 Presence", "+1 Intellect", "+1 Training", "persuade", "deceive", "streetwise"],
      service: ["trade", "persuade", "pilot", "electronics", "streetwise", "deceive"],
      specialist: ["astrogation", "trade", "leadership", "mechanics", "firearms", "science"],
    },
    cash: [1500, 3000, 5000, 8000, 12000, 20000],
    benefits: ["Ship Share (1)", "+1 Presence", "Mesh Undersuit", "Ship Share (2)", "Data Slate", "Ship Share (2)"],
  },
  Engineer: {
    name: "Engineer",
    tagline: "Fusion cores, skein coils, and keeping dead hulls breathing.",
    qualify: { stat: "training", target: 6 },
    survival: { stat: "training", target: 6 },
    advance: { stat: "intellect", target: 7 },
    signature: "engineering",
    ranks: [
      { rank: 0, title: "Greasehand", bonus: "mechanics" },
      { rank: 1, title: "Drive Mate", bonus: "engineering" },
      { rank: 2, title: "Second Engineer", bonus: "electronics" },
      { rank: 3, title: "Chief Engineer", bonus: "zerog" },
      { rank: 4, title: "Yard Master", bonus: "science" },
    ],
    tables: {
      personal: ["+1 Brawn", "+1 Grit", "+1 Training", "zerog", "athletics", "mechanics"],
      service: ["engineering", "mechanics", "electronics", "zerog", "science", "drive"],
      specialist: ["engineering", "electronics", "gunnery", "pilot", "science", "trade"],
    },
    cash: [1000, 2000, 3500, 5000, 8000, 12000],
    benefits: ["Toolkit", "Vac Suit", "Cutting Laser", "+1 Training", "Ship Share (1)", "Ship Share (2)"],
  },
  Medic: {
    name: "Medic",
    tagline: "Shipboard clinics, trauma response, and xeno-biology.",
    qualify: { stat: "training", target: 7 },
    survival: { stat: "intellect", target: 5 },
    advance: { stat: "training", target: 7 },
    signature: "medicine",
    ranks: [
      { rank: 0, title: "Orderly", bonus: "medicine" },
      { rank: 1, title: "Field Medic", bonus: "survival" },
      { rank: 2, title: "Ship's Doctor", bonus: "science" },
      { rank: 3, title: "Chief Surgeon", bonus: "persuade" },
      { rank: 4, title: "Xenomedic Director", bonus: "leadership" },
    ],
    tables: {
      personal: ["+1 Intellect", "+1 Training", "+1 Presence", "persuade", "survival", "recon"],
      service: ["medicine", "science", "electronics", "persuade", "recon", "survival"],
      specialist: ["medicine", "science", "zerog", "leadership", "firearms", "deceive"],
    },
    cash: [1000, 2000, 3500, 5500, 8500, 14000],
    benefits: ["Medkit", "+1 Intellect", "Doc Box", "+1 Training", "Ship Share (1)", "Laser Pistol"],
  },
  Drifter: {
    name: "Drifter",
    tagline: "Salvage belts, undercity bars, and surviving outside the registry.",
    qualify: { stat: "grit", target: 4 },
    survival: { stat: "reflex", target: 6 },
    advance: { stat: "streetwise", target: 7 },
    signature: "streetwise",
    ranks: [
      { rank: 0, title: "Spacer", bonus: "streetwise" },
      { rank: 1, title: "Fixer", bonus: "stealth" },
      { rank: 2, title: "Salvage Boss", bonus: "deceive" },
      { rank: 3, title: "Free Captain", bonus: "pilot" },
      { rank: 4, title: "Reach Legend", bonus: "leadership" },
    ],
    tables: {
      personal: ["+1 Reflex", "+1 Grit", "+1 Presence", "melee", "stealth", "survival"],
      service: ["streetwise", "stealth", "deceive", "firearms", "melee", "athletics"],
      specialist: ["pilot", "mechanics", "trade", "zerog", "recon", "persuade"],
    },
    cash: [500, 1000, 1800, 3000, 5000, 8000],
    benefits: ["Service Pistol", "Grapple Line", "Ship Share (1)", "Scattergun", "+1 Reflex", "Ship Share (2)"],
  },
};

export const CAREER_NAMES = Object.keys(CAREERS);

// 2d6 Reach Life Events (rolls 2..12)
export const LIFE_EVENTS = {
  2: { title: "Narrow Escape from Disaster", text: "A failing reactor or pirate ambush nearly ended your run. You walked out scarred and sharper.", reward: { skill: "survival", contact: "Rival pirate captain who remembers your face" } },
  3: { title: "Alien Cultural Exchange", text: "You spent six months posted alongside an alien crew across the Reach, picking up their customs and methods.", reward: { skill: "persuade", contact: "Trusted alien envoy or guild artisan" } },
  4: { title: "Salvage Claim Windfall", text: "Your crew tagged a clean derelict past the 100-day Accord mark and split a tidy registry payout.", reward: { credits: 3000 } },
  5: { title: "Trusted Crewmate", text: "An old watch-partner pulled you out of a bad berth and still answers when you hail on an encrypted band.", reward: { contact: "Loyal port fixer or former shipmate" } },
  6: { title: "Intensive Cross-Training", text: "A quiet posting gave you months of simulator time and technical manuals.", reward: { skill: "electronics" } },
  7: { title: "Ring-Gate Transit Anomaly", text: "An Orris Ring Gate surge briefly showed you a starfield that isn't on any Accord chart. You kept the telemetry.", reward: { skill: "astrogation", contact: "Curious Vexari or Aelari researcher" } },
  8: { title: "Commendation & Bonus", text: "You kept a cool head during a hull emergency; the port authority logged your name in gold ink.", reward: { credits: 2000, bonusBenefit: 1 } },
  9: { title: "Patron's Favour", text: "A wealthy merchant house or Accord inspector owes you one quiet favour.", reward: { contact: "Influential Concordia patron", credits: 1500 } },
  10: { title: "Shipyard Equity", text: "Instead of back pay, a cash-strapped captain signed over a registered share in a starship.", reward: { shipShares: 1 } },
  11: { title: "Master Mentor", text: "A grizzled veteran took you under their wing and drilled real frontier craft into your bones.", reward: { stat: "training", amount: 1 } },
  12: { title: "Legendary Haul", text: "Ports across three systems still retell what you pulled off during a desperate run.", reward: { shipShares: 1, credits: 4000, bonusBenefit: 1 } },
};

// 1d6 Dramatic Career Mishaps (when Survival fails — forces leaving career with a hook!)
export const MISHAPS = {
  1: { title: "Severe Hull Breach Injury", text: "An explosive decompression nearly killed you. You survived, carrying medical debt and hard-earned grit.", effect: { stat: "grit", amount: -1, contact: "Clinic doctor who saved your life" } },
  2: { title: "Halvard Combine Foreclosure", text: "Corporate repo-agents impounded your vessel over rigged port fees. You walked away swearing payback.", effect: { contact: "Halvard Combine collector (Enemy)" } },
  3: { title: "Blamed for a Bad Jump", text: "A superior covered up their own skein-drive mistake and pinned the inquiry on you.", effect: { contact: "Corrupt former officer (Rival)", skill: "deceive" } },
  4: { title: "Marooned on a Frontier Moon", text: "Three months rationing water in an emergency pod taught you how to survive on nothing.", effect: { skill: "survival" } },
  5: { title: "Mutiny on the Berth", text: "Your captain crossed a line you wouldn't cross. You left the ship—and took half the crew's respect.", effect: { skill: "leadership", contact: "Two loyal former deckhands" } },
  6: { title: "Quiet Discharge with Severance", text: "You saw something in a sealed cargo hold nobody wanted reported. They paid you well to walk away.", effect: { credits: 2500, skill: "streetwise" } },
};
