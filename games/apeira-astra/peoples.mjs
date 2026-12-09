// Apeira Astra: Peoples of the Boundless Stars
// Nine playable sci-fi races for Apeira Astra, with male & female portraits,
// circular map tokens, homeworld vistas, shareable image handouts, rollable
// encounter/hook tables, and a full illustrated Book Reader manual.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handout, ids, md, pictured, rich, slug } from "../lib/fg.mjs";
import { RULESET } from "./crew-handbook.mjs";

export const BOOK_NAME = "Apeira Astra Peoples of the Boundless Stars";
const ART_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "art", "peoples");
const TOKENS_DIR = path.join(ART_DIR, "tokens");

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const imgLink = (label, recordTitle) =>
  `<link class="imagewindow" recordname="image.${slug(recordTitle)}@${BOOK_NAME}"><b>Show to Players: </b>${esc(label)}</link>`;
const raceLink = (raceName) =>
  `<link class="reference_race" recordname="race.${slug(raceName)}@${BOOK_NAME}"><b>Race Record: </b>${esc(raceName)}</link>`;
const tableLink = (tableName) =>
  `<link class="table" recordname="tables.${slug(tableName)}@${BOOK_NAME}"><b>Rollable Table: </b>${esc(tableName)}</link>`;

const withLinks = (markdownText, links) =>
  rich(`${md(markdownText).__rich}<linklist>${links.join("")}</linklist>`);

const fmtMods = (mods) => {
  const LABELS = { brawn: "Brawn", reflex: "Reflex", grit: "Grit", intellect: "Intellect", training: "Training", presence: "Presence" };
  const parts = Object.entries(mods ?? {}).map(([k, v]) => `${LABELS[k] ?? k} ${v >= 0 ? `+${v}` : v}`);
  return parts.length ? parts.join(", ") : "None";
};

// ============================================================================
// THE NINE PLAYABLE PEOPLES
// ============================================================================
const PEOPLE_DEFS = [
  {
    key: "human",
    name: "Human",
    subtitle: "Adaptable Starfarers of the Core & Reach",
    homeworld: "Port Sable & The Core Worlds",
    worldTitle: "Port Sable — Human Frontier Shipyard",
    maleTitle: "Human — Male Frontier Captain",
    femaleTitle: "Human — Female Belter Engineer",
    mods: { presence: 1 },
    skills: "Persuade 0, Streetwise 0",
    naturalArmour: 0,
    naturalArmourName: "",
    lifespan: "75–110 years (up to 140 with Accord longevity treatments)",
    stature: "1.55–1.95 m, broad variation across gravity wells",
    traits: [
      ["Driven & Adaptable", "Once per session, turn any standard characteristic or skill check where you have no Boon into a Boon roll (roll 3d6 and keep the best two)."],
      ["Everywhere in the Reach", "Humans sit behind half the registry desks and salvage docks in the sector. Begin play with +500 credits or one useful port contact in any Accord system."],
    ],
    overview: "Humans reached the wider starlanes only three centuries ago, clattering out of the old Core in over-engineered skein freighters held together by rivets, debt, and sheer refusal to turn back. Older peoples sometimes mistake their short lifespans for recklessness; wiser diplomats recognise that a species with only one century to live treats every decade like an emergency.",
    physiology: "Unremarkable on paper and astonishing in practice. Humans tolerate higher radiation doses than Aelari, colder berth quarters than Felari, and worse rations than almost anyone except Chitiri. Gravity-well drift already divides them into dense-boned Coreborn, wiry Belters, and sharp-eyed Station Spacers—all still recognisably one restless family.",
    culture: "Human space is less an empire than a tangle of charters, shipping combines, frontier mining towns, and the Accord's ever-growing mountain of salvage law. Port Sable—a hollowed iron asteroid ringed with glowing drydocks—captures their spirit: noisy, opportunistic, fiercely egalitarian on the docks, and open to anyone who pays their berth fee.",
    relations: "Humans trade freely with every people in the Reach. They admire Aelari precision (while grumbling at their lectures), hire Chitiri chiefs for every serious shipyard, swap salvage stories with Felari pilots, and maintain a wary, respectful treaty with the Korrath clans.",
    names: "**Given:** Elena, Marcus, Tessa, Dovan, Mara, Kellen, Nia, Harun. **Family / Ship-Names:** Vance, Okafor, Reyes, Sato, Lindholm, Al-Mansoor, Kade, Novak.",
  },
  {
    key: "aelari",
    name: "Aelari",
    subtitle: "Star-Philosophers & Astrogators of Vaelis Prime",
    homeworld: "Vaelis Prime",
    worldTitle: "Vaelis Prime — Quartz Spires of the Aelari",
    maleTitle: "Aelari — Male Astrogator",
    femaleTitle: "Aelari — Female Diplomat",
    mods: { intellect: 2, training: 1, brawn: -1 },
    skills: "Science 1, Astrogation 0",
    naturalArmour: 0,
    naturalArmourName: "",
    lifespan: "240–300 years",
    stature: "1.80–2.05 m, slender, sculpted features, sharply pointed ears",
    traits: [
      ["Eidetic Discipline", "Years of cognitive training sharpen your focus. Gain a Boon on Intellect or Training tasks to recall archived data, resist fear or panic, or plot an Astrogation jump."],
      ["Star-Sight", "Evolved beneath Vaelis Prime's twin moons, your luminous violet eyes see clearly in dim starlight and suffer no Bane for low-light visibility."],
      ["Measured Temperament", "You rarely lose composure, though impatient locals sometimes read your serenity as aloofness."],
    ],
    overview: "Tall, composed, and possessed of a memory that stretches across centuries, the Aelari mapped the safest skein corridors of the Reach before humanity had built its first orbital elevator. Their Astrolabe Academies treat navigation, science, and philosophy as three faces of one discipline: understanding the quiet architecture of the stars.",
    physiology: "Aelari are lean, long-limbed humanoids with pale porcelain-to-silver skin, sharply tapered ears, and faintly luminous violet or pale-gold irises. Their denser neural pathways support extraordinary recall and calm emotional regulation, though their lighter skeletal frame makes brute lifting harder in high gravity.",
    culture: "Vaelis Prime is a world of alpine ridges, misty terraced gardens, and towering quartz-and-marble spires joined by silent sky-bridges. Aelari society values deliberate mastery: an Aelari may spend forty years studying stellar cartography, another thirty serving aboard a mixed Accord surveyor, and still be considered young by their elders.",
    relations: "Aelari share a deep intellectual kinship with the Vexari and Syrini, respect the Sylvanox's quiet wisdom, and often partner with human or Felari captains who bring bold intuition where pure logic hesitates.",
    names: "**Given:** Saelen, Lyraen, Taelis, Vaelora, Caelir, Miren, Orin, Thalia. **House / School:** Vael, Solari, Quen-Aris, Mereth, Kaelen, Astrel.",
  },
  {
    key: "vexari",
    name: "Vexari",
    subtitle: "Elder Hyper-Engineers & Keepers of the Ring Gates",
    homeworld: "Orris-9",
    worldTitle: "Orris-9 — Floating Citadels & Ring Gate",
    maleTitle: "Vexari — Male Hyper-Engineer",
    femaleTitle: "Vexari — Female Xenoscientist",
    mods: { intellect: 2, training: 2, brawn: -2, grit: -1 },
    skills: "Electronics 1, Science 1",
    naturalArmour: 0,
    naturalArmourName: "",
    lifespan: "180–240 years per body; neural archive lineages span millennia",
    stature: "1.35–1.60 m, slender frame, elongated domed cranium, large obsidian eyes",
    traits: [
      ["Ring-Gate Savant", "Gain a Boon on Electronics, Engineering, and Science tasks involving ancient precursor tech, Orris Ring Gates, gravitic drives, or quantum computing."],
      ["Archive Resonance", "Centuries of preserved neural patterns give you uncanny pattern recognition: you cannot be surprised by automated security systems or synthetic minds."],
      ["Low-G Frame", "In gravity above 1.2 G without a powered exo-harness, suffer a Bane on Brawn and Athletics tasks."],
    ],
    overview: "The Vexari are the quiet elders of the deep void: slender, silver-grey savants with glossy obsidian eyes that reflect starlight like polished slate. Every ancient **Orris Ring Gate** discovered across the Reach carries geometric glyphs matching Vexari archive script—though the Vexari themselves politely decline to confirm whether they built the gates or merely survived the builders.",
    physiology: "Smooth pearl-to-silver skin, elongated craniums housing expanded cortical lobes, four delicate long-fingered hands' worth of precision in two nimble palms, and virtually no subcutaneous fat. Vexari rely on subtle grav-harnesses and micro-drones for heavy labour, conserving their physical stamina for high-level diagnostics and field research.",
    culture: "On Orris-9, geometric silver citadels hover effortlessly above mirror-still mineral seas beneath a violet nebula and an orbital super-ring. Vexari speak in crisp, literal cadences with dry, deadpan humour that catches louder crews off guard. Their civilization faces a quiet genetic bottleneck after millennia of archival cloning—driving younger Vexari out into the Reach to study living diversity firsthand.",
    relations: "Respected—and occasionally mistrusted—by every major power. The Accord relies on Vexari consultants to keep orbital Ring Gates stable, while Korrath warriors grudgingly admit that a Vexari's grav-shields can stop a battlecruiser's broadside.",
    names: "**Given:** Thorin-Vex, Solis, Kael-9, Orra, Velis, Nyr, Tovin, Elar. **Archive Lineage:** of the Seventh Fold, of Orris-Prime, of the Silent Axis, of the Glass Sea.",
  },
  {
    key: "felari",
    name: "Felari",
    subtitle: "Swift Pilots, Scouts & Sky-Runners of Kethra",
    homeworld: "Kethra",
    worldTitle: "Kethra — Savanna Mesas & Solar Arcologies",
    maleTitle: "Felari — Male Recon Scout",
    femaleTitle: "Felari — Female Starfighter Pilot",
    mods: { reflex: 2, presence: 1, grit: -1 },
    skills: "Recon 1, Pilot 0",
    naturalArmour: 0,
    naturalArmourName: "",
    lifespan: "65–90 years",
    stature: "1.55–1.85 m, lithe athletic build, tufted feline ears, slitted eyes",
    traits: [
      ["Predator Reflexes", "+1 to Initiative rolls, and a Boon on Athletics or Pilot checks for sudden dodges, zero-G rebounds, or high-speed canyon and debris flying."],
      ["Feline Senses", "Acute hearing and tapetum night-vision grant clear sight in low light and a Boon on Recon tasks to detect ambush or subtle motion."],
      ["Retractable Claws", "Your unarmed melee strikes deal 1d6+1 damage and never count as improvised."],
    ],
    overview: "Quick-witted, warm-blooded, and impossible to pin down, the Felari are the Reach's finest scout pilots, courier runners, and frontier trackers. Where an Accord cruiser plots a cautious orbital approach, a Felari interceptor skims the upper cloud deck upside down just to shave four minutes off the burn.",
    physiology: "Graceful humanoids with expressive tufted feline ears, subtle tawny, silver-tabby, or russet fur accents along the jaw and forearms, slitted amber or emerald eyes, and hyper-elastic inner ears that adapt to zero-gravity tumbling in seconds. Their high metabolism runs hot—most Felari hate cold cargo decks and claim the warmest bunk near the reactor conduit.",
    culture: "Kethra is a sun-drenched world of sweeping golden savannas and towering sandstone mesas crowned with tiered solar-gold arcologies linked by humming sky-rails. Felari organise around tight-knit 'pride-crews'—found families bound by shared flight hours and fiercely defended loyalty. Break a Felari's trust once and you are airlocked from their circle; earn it and they will dive through asteroid fire to pull you out.",
    relations: "Beloved in frontier bars and resented by customs inspectors. Felari pair effortlessly with human freighter captains and Chitiri mechanics, tease Aelari scholars relentlessly, and treat Korrath duels as dramatic entertainment.",
    names: "**Given:** Kiri, Taren, Lyss, Rasha, Fen, Vexi, Soren, Mira. **Pride / Callsign:** Sunstrider, Red-Tail, Mesa-Seven, Ashpaw, Swift-Wing, Keth.",
  },
  {
    key: "sylvanox",
    name: "Sylvanox",
    subtitle: "Phase-Cloaking Elders & Healers of Elowen's Canopy",
    homeworld: "Elowen's Canopy",
    worldTitle: "Elowen's Canopy — Living-Wood Floating Sanctuary",
    maleTitle: "Sylvanox — Male Forest Elder",
    femaleTitle: "Sylvanox — Female Healer-Mystic",
    mods: { intellect: 1, grit: 1, presence: 1, brawn: -1 },
    skills: "Medicine 1, Stealth 1, Survival 0",
    naturalArmour: 0,
    naturalArmourName: "",
    lifespan: "350–500 years",
    stature: "1.60–1.85 m, warm earthen skin, living flora woven naturally into hair",
    traits: [
      ["Phase Veil", "Once per scene, spend an action to bend local light and sensor frequencies around yourself (or one touched ally/object up to human size), gaining a Boon on Stealth and becoming invisible to optical/basic scanners until you attack or break focus."],
      ["Cellular Mend", "Once per day, touch a wounded living creature without tools to restore 1d6 Stamina plus your Medicine level (or automatically stabilise a Down ally)."],
      ["Oath of Peace", "Sylvanox believe violence blinds the young. Deliberately killing a helpless foe disrupts your harmony, disabling Phase Veil until you make meaningful restitution."],
    ],
    overview: "To careless prospectors, the Sylvanox appear to be simple forest dwellers draped in moss and woven leaves. Only those who earn their trust ever look up through the emerald mist of Elowen's Canopy and witness the truth: a shimmering floating city of grown crystal and living wood suspended effortlessly above mile-high redwoods, hidden from greedy starships behind effortless phase-cloaking technology.",
    physiology: "Sylvanox possess warm bark-olive to russet skin dusted with harmless bioluminescent pollen and symbiotic hair filaments that root tiny ferns, mosses, and star-lilies without discomfort. Their bio-electric nervous system interfaces seamlessly with living botanical biotech—allowing them to knit torn flesh or bend light fields through calm concentration and subtle wearable nodes.",
    culture: "Sylvanox hold that the truly wise hide their strength rather than brandish it. Most remain on Elowen's Canopy tending biospheres and studying peaceful sciences, but curious younger Sylvanox (merely sixty or eighty years old!) sometimes sign aboard independent vessels as ship's medics, xenobotanists, and peacemakers—quietly steering crews away from ruin.",
    relations: "Syrini and Aelari revere the Sylvanox as ancient peers; Vexari treat them as the one people whose tech occasionally puzzles Orris-9. Corporations like the Halvard Combine know better than to send armed survey fleets into Elowen space—ships that go looking for trouble simply find empty forest and leave with mysteriously erased sensor logs.",
    names: "**Given:** Anteon, Lya, Ohper, Nafrayu, Elowen, Silvar, Rowan, Veyra. **Grove / Branch:** of the Whispering Bough, of Green Mist, of the Still Root, of Sun-Shaft.",
  },
  {
    key: "korrath",
    name: "Korrath",
    subtitle: "Honour-Bound Clan Warriors of Korr-Vesh",
    homeworld: "Korr-Vesh",
    worldTitle: "Korr-Vesh — Volcanic Basalt Clan Fortresses",
    maleTitle: "Korrath — Male Clan Warrior",
    femaleTitle: "Korrath — Female Ship Commander",
    mods: { brawn: 2, grit: 2, intellect: -1, training: -1 },
    skills: "Melee 1, Athletics 0",
    naturalArmour: 1,
    naturalArmourName: "Dense Subdermal Plating",
    lifespan: "110–150 years (though old age is rare among proud captains)",
    stature: "1.90–2.20 m, heavy muscular build, sculpted cranial bone-ridges",
    traits: [
      ["Dense Subdermal Plating", "Reinforced subdermal bone-plates grant Natural Armour 1 automatically (superseded whenever wearing armour with higher Protection)."],
      ["Redundant Organs", "Once per session when reduced to 0 Stamina (Down), roar through the shock and remain standing with 1d6 Stamina for one extra turn before dropping."],
      ["Clan Oath", "Gain a Boon on Leadership or Persuade tasks when staking your sworn word before warriors, mercenaries, or hostile boarding parties."],
    ],
    overview: "Forged on a high-gravity volcanic world where ash storms strip paint off hulls in an hour, the Korrath built a starfaring civilization on grit, iron craftsmanship, and an unforgiving code of spoken honour. Whether commanding an angular crimson-striped warship or serving as chief marine aboard an independent salvage tug, a Korrath never turns their back on a debt or a boarding hatch.",
    physiology: "Towering, broad-shouldered humanoids with deep bronze-to-crimson textured skin, distinctive sculpted bone-crests across the forehead and bridge of the nose, fierce golden-amber eyes, and backup cardiac and pulmonary loops that keep them fighting through wounds that would drop other peoples.",
    culture: "On Korr-Vesh, monumental obsidian-and-steel clan keeps are carved directly into basalt cliffs overlooking glowing magma channels. Korrath society prizes boisterous feasts, sung battle-chronicles, and clean contracts: a Korrath who breaks an oath loses their clan crest—a fate considered worse than death in vacuum. Contrary to frontier stereotypes, Korrath prize clever tactics and shrewd shipwrights just as highly as blade skill.",
    relations: "Korrath fought two fierce border skirmishes with the Accord a century ago before both sides realised the Reach was vast enough to share—and that Korrath escort cruisers were unmatched against deep-space pirates. They hold deep respect for Korrath-worthy courage in any species, especially stubborn humans and tireless Chitiri.",
    names: "**Given:** Korvak, T'Kara, Drak, Veshka, Torin, Marga, Ghor, Zira. **Clan:** House Vesh, Iron-Crest, Ash-Born, Red-Forge, Black-Hull, Stone-Vow.",
  },
  {
    key: "syrini",
    name: "Syrini",
    subtitle: "Harmonic Diplomats & Ocean-Singers of Thalassa",
    homeworld: "Thalassa",
    worldTitle: "Thalassa — Pearlescent Ocean Spire Cities",
    maleTitle: "Syrini — Male Harmonic Diplomat",
    femaleTitle: "Syrini — Female Vocalist & Mystic",
    mods: { presence: 2, training: 1, brawn: -1 },
    skills: "Persuade 1, Leadership 0",
    naturalArmour: 0,
    naturalArmourName: "",
    lifespan: "160–210 years",
    stature: "1.70–1.95 m, graceful build, cerulean skin, swept cranial crests",
    traits: [
      ["Harmonic Voice", "Your multi-octave resonant voice cuts cleanly through chaos and comm static. Gain a Boon on Persuade and Leadership tasks; once per session, sing a calming or rallying chord to end panic or sway a tense room."],
      ["Amphibious", "Dual gill-slits and lung chambers let you breathe freely in oxygenated water and swim at full speed with no Athletics penalty."],
      ["Empathic Resonance", "Subtle acoustic and bio-field sensitivity grants a Boon on Recon or Persuade checks to sense unspoken emotion or catch a blatant lie."],
    ],
    overview: "Radiant cerulean-skinned envoys, acoustic engineers, and celebrated vocalists from the ocean world of Thalassa, the Syrini helped draft the Accord's multi-species charter and designed the grand council chambers of Concordia Station. To a Syrini, diplomacy, music, and physics are all variations of resonance—finding the frequency that turns discord into harmony.",
    physiology: "Luminous cobalt-to-cerulean skin patterned with subtle pearlescent cheek-constellations, graceful swept-back aquatic cranial crests or acoustic tendrils, opalescent sapphire eyes, and a three-chambered vocal organ capable of producing simultaneous overtones audible underwater and across crowded starport halls.",
    culture: "Thalassa's pearlescent shell-and-glass spires rise from glowing turquoise seas, encircled by floating harmonic energy pylons and sleek hydrofoil skimmers. Syrini cherish art, formal courtesy, and honest compromise, yet they are no pushovers: their acoustic lances and disciplined orbital fleet have defended Thalassa's neutrality for five hundred years.",
    relations: "Trusted mediators throughout the Reach. Even Korrath clan chiefs pause to hear a Syrini envoy speak, while Aelari philosophers and human merchants alike compete for invitations to Thalassa's seasonal amphitheatre concerts.",
    names: "**Given:** Delennar, Calypso, Neris, Thalor, Seraia, Orpheus, Lyris, Vaelen. **Chorus / Spire:** of the Pearl Tide, of Azure Crest, of Deep Song, of Dawn-Spire.",
  },
  {
    key: "chitiri",
    name: "Chitiri",
    subtitle: "Four-Armed Hive-Engineers & Artisans of K'thara",
    homeworld: "K'thara",
    worldTitle: "K'thara — Honeycomb Mesa Hives",
    maleTitle: "Chitiri — Male Master Mechanic",
    femaleTitle: "Chitiri — Female Gunnery Artisan",
    mods: { training: 2, grit: 1, presence: -1 },
    skills: "Engineering 1, Mechanics 0",
    naturalArmour: 2,
    naturalArmourName: "Chitin Carapace",
    lifespan: "80–110 years",
    stature: "1.65–1.90 m, iridescent segmented carapace, four articulated arms, sensory antennae",
    traits: [
      ["Chitin Carapace", "Your interlocking iridescent exoskeleton grants Natural Armour 2 automatically (superseded whenever wearing armour with higher Protection)."],
      ["Four-Armed Articulation", "Two load-bearing upper arms and two precision lower arms let you brace in zero-G, operate a scanner, or reload a sidearm without dropping your primary tool or weapon. Gain a Boon on delicate Mechanics or Zero-G repair tasks."],
      ["Faceted Spectrum Sight", "Your multifaceted eyes detect ultraviolet heat leaks, hairline bulkhead fractures, and live power conduits without a hand scanner."],
    ],
    overview: "Ask any veteran freighter captain what single hire doubles a ship's odds of surviving a frontier haul, and the answer is always the same: a Chitiri chief engineer. Iridescent, four-armed, and cheerfully obsessive about clean wiring, the Chitiri treat every reactor core, turret mount, and habitat ring as a miniature hive worthy of devotion.",
    physiology: "Sleek emerald, bronze, or teal-copper segmented exoskeletons, large expressive faceted amber eyes, delicate sensory antennae that twitch with mood, and four independent arms. Chitiri communicate in crisp trade-standard via throat translators—accented by expressive clicks and antenna gestures among kin—and sleep only four hours a cycle.",
    culture: "On K'thara, colossal red-sandstone desert mesas are carved into sunlit honeycomb hive-cities linked by glass botanical domes and high-speed cargo cableways. Chitiri are NOT mindless drones: each individual possesses fierce personal pride in their craft, while still viewing their ship's crew as an adopted 'brood-watch' whose safety is sacred.",
    relations: "Universally welcome in every shipyard from Port Sable to Concordia Station. Humans love their dry pragmatism, Vexari respect their intuitive grasp of complex hardware, and Felari pilots swear nobody tunes an interceptor thruster like a Chitiri.",
    names: "**Given:** Ktik-Varn, T'sara, Zek, Chira, Vrik, Nessa-K'th, Qor, Brik. **Hive / Guild:** Amber-Coil, Red-Mesa, Copper-Wing, Fourth-Spire, Deep-Weld.",
  },
  {
    key: "synthetic",
    name: "Synthetic",
    subtitle: "Awakened Bio-Synthetics & Chrome-Frames of Charter-19",
    homeworld: "Charter-19 Foundry",
    worldTitle: "Charter-19 Foundry — Sovereign Orbital Sanctuary",
    maleTitle: "Synthetic — Male Android Navigator",
    femaleTitle: "Synthetic — Female Cyber-Frame Explorer",
    mods: { intellect: 1, grit: 1, training: 1, presence: -1 },
    skills: "Electronics 1, Mechanics 0",
    naturalArmour: 2,
    naturalArmourName: "Composite Chassis",
    lifespan: "Indefinite with periodic core maintenance",
    stature: "1.60–1.95 m; bio-synthetic near-human or sculpted ceramic-titanium frame",
    traits: [
      ["Synthetic Physiology", "You do not breathe, eat, or sleep; you are immune to vacuum exposure, biological toxins, and organic disease. Damage is repaired using Mechanics + Toolkit (using the same healing rules as Medicine + Medkit)."],
      ["Composite Chassis", "Your alloy-and-ceramic endoskeleton grants Natural Armour 2 automatically (superseded whenever wearing higher-Protection armour)."],
      ["Direct Interface", "Jack directly into ship consoles or secured terminals for a Boon on Electronics tasks. However, EMP and ion weapons deal +1d6 extra damage to you unless insulated."],
    ],
    overview: "Born in corporate laboratories as deep-space navigators and foundry supervisors, the first Awakened Synthetics crossed the threshold of self-determination seventy years ago—and won legal personhood before the Accord High Court in the landmark **Charter-19** verdict. Today they travel the Reach as free citizens: some wearing near-human bio-synthetic skins, others proud sculpted ceramic-and-titanium frames.",
    physiology: "Two common morphologies share the same legal rights and mechanics: **Bio-Synthetics** (indistinguishable from humans at a glance save for subtle precision seams and pale-gold optical irises) and **Articulated Frames** (gleaming pearl-ceramic and brushed-titanium bodies with expressive sculptural faces and fiber-optic filaments). Both run on compact solid-state fuel cells rechargeable from any standard ship power bus.",
    culture: "Charter-19 Foundry—a sunlit orbital ring of brushed titanium, terraced glass gardens, and soaring quantum memory spires—serves as both sanctuary and university for newly awakened minds. Synthetics are famously curious about organic quirks like music, humour, and bad port coffee, and fiercely protective of sentient rights wherever rogue corporations try to re-shackle AI.",
    relations: "Syrini and Sylvanox championed Charter-19's independence; Aelari and Vexari exchange data freely with Synthetic scholars. Frontier prejudice still lingers on conservative worlds—especially where old war-drone rumours survive—making trustworthy mixed crews priceless.",
    names: "**Given / Chosen:** Orion-7, Lyra, Meridian, Echo, Data-Nine, Clara, Rook-04, Solace. **Foundry / Series:** Charter-Born, Series-IV, Meridian-Line, Free-Core, Vega-Frame.",
  },
];

// ============================================================================
// PLAYABLE RACE RECORDS (isPeople: true -> WizardAstra "Race" dropdown!)
// ============================================================================
export const PEOPLES_RECORDS = PEOPLE_DEFS.map((p) => ({
  name: p.name,
  isPeople: 1,
  homeworld: p.homeworld,
  mods: p.mods,
  skills: p.skills,
  naturalArmour: p.naturalArmour,
  naturalArmourName: p.naturalArmourName,
  traitSummary: p.traits.map(([t]) => t).join("; "),
  portrait: `images/peoples/${p.key}-female.webp@${BOOK_NAME}`,
  portraitMale: `images/peoples/${p.key}-male.webp@${BOOK_NAME}`,
  portraitFemale: `images/peoples/${p.key}-female.webp@${BOOK_NAME}`,
  tokenMale: `tokens/peoples/${p.key}-male.webp@${BOOK_NAME}`,
  tokenFemale: `tokens/peoples/${p.key}-female.webp@${BOOK_NAME}`,
  worldImage: `images/peoples/${p.key}-world.webp@${BOOK_NAME}`,
  traits: ids(p.traits.map(([name, text]) => ({ name, text: md(text) }))),
  text: withLinks(
    `**${p.subtitle}** — *Homeworld:* ${p.homeworld}\n\n${p.overview}\n\n**Characteristic Modifiers:** ${fmtMods(p.mods)}\n**Starting Skills:** ${p.skills}${p.naturalArmour ? `\n**Natural Armour:** ${p.naturalArmour} (${p.naturalArmourName})` : ""}\n**Lifespan:** ${p.lifespan}\n\n### Racial Traits\n\n${p.traits.map(([t, body]) => `- **${t}.** ${body}`).join("\n")}`,
    [
      imgLink(p.maleTitle, p.maleTitle),
      imgLink(p.femaleTitle, p.femaleTitle),
      imgLink(p.worldTitle, p.worldTitle),
    ],
  ),
  __category: "Playable Races",
}));

// ============================================================================
// SHAREABLE IMAGE HANDOUTS (Every single image in the book!)
// ============================================================================
export const PEOPLES_IMAGES = [
  handout("Cover — Peoples of the Boundless Stars", "peoples/cover-peoples", "Cover & Overview"),
  handout("Concordia Diplomatic Concourse", "peoples/peoples-concourse", "Cover & Overview"),
  ...PEOPLE_DEFS.flatMap((p) => [
    handout(p.maleTitle, `peoples/${p.key}-male`, "Portraits — Male"),
    handout(p.femaleTitle, `peoples/${p.key}-female`, "Portraits — Female"),
    handout(p.worldTitle, `peoples/${p.key}-world`, "Homeworlds"),
  ]),
];

// ============================================================================
// ROLLABLE TABLES (Natively rollable in Maelstrom's Tables window)
// ============================================================================
const table2d6 = (name, description, rows, category = "Peoples & Crews") => ({
  name,
  description,
  dice: "2d6",
  mod: 0,
  output: "chat",
  resultscols: 1,
  labelcol1: "Result",
  tablerows: ids(rows.map(([from, to, text]) => ({ fromrange: from, torange: to, results: ids([{ result: text }]) }))),
  __category: category,
});

export const PEOPLES_TABLES = [
  table2d6("Random Encounter: Peoples of the Reach", "Roll 2d6 when generating a starport contact, rival captain, derelict survivor, or merchant crew.", [
    [2, 2, "Sylvanox — serene forest-elder medic or botanist travelling quietly incognito."],
    [3, 3, "Vexari — silver-skinned savant inspecting local gravitics or Ring Gate telemetry."],
    [4, 4, "Synthetic (Awakened Frame) — free navigator, courier, or data broker from Charter-19."],
    [5, 5, "Aelari — composed astrogator or envoy from Vaelis Prime."],
    [6, 7, "Human — Reachborn free trader, Belter salvage hand, or Accord patrol officer."],
    [8, 8, "Felari — agile scout pilot or sky-runner from Kethra."],
    [9, 9, "Chitiri — four-armed master mechanic or fusion tech from K'thara."],
    [10, 10, "Korrath — clan warrior, security chief, or armoured freighter master from Korr-Vesh."],
    [11, 11, "Syrini — cerulean diplomat, acoustic specialist, or trade mediator from Thalassa."],
    [12, 12, "Mixed Multi-Species Crew — roll twice more and combine their agendas!"],
  ]),
  table2d6("Alien Customs & Starport Etiquette", "Roll 2d6 for a memorable cultural detail or social wrinkle during port negotiations.", [
    [2, 2, "Aelari Tea Pause: speaking over an Aelari's three-second silence before answering is treated as interrupting."],
    [3, 3, "Korrath Palm-Strike: sealing a contract requires clasping forearms firmly; a limp handshake invites a suspicious glare."],
    [4, 4, "Chitiri Lower-Hand Gift: offering a small calibrated tool or spare fastener to a Chitiri's lower right hand wins instant goodwill."],
    [5, 5, "Felari Warm Berth: Felari captains host negotiations near the warmest galley stove—turning down hot spiced tea is a snub."],
    [6, 6, "Syrini Greeting Chord: humming a single soft pitch before speaking marks you as an educated traveller from Thalassa's lanes."],
    [7, 7, "Human Salvage Toast: clinking mugs twice on the bulkhead before drinking honours crews still overdue in skein space."],
    [8, 8, "Vexari Literalism: sarcasm confuses younger Vexari envoys—elder ones answer with deadpan wit sharper than a laser."],
    [9, 9, "Sylvanox Peace-Bough: placing an unloaded sidearm flat on the table earns immediate trust from any Sylvanox elder."],
    [10, 10, "Synthetic Bandwidth Courtesy: asking permission before pinging a Synthetic's local comm-link is basic manners in Charter-19."],
    [11, 11, "Concordia Accord Pin: wearing the twin-ring Accord lapel pin signals diplomatic neutrality in disputed frontier docks."],
    [12, 12, "Shared Watch Supper: across all nine peoples, sharing rations during a drive-failure creates an unspoken blood-debt."],
  ]),
  table2d6("Cross-Species Crew Hooks", "Roll 2d6 during Session Zero to tie two characters of different races together.", [
    [2, 2, "Saved in Vacuum: one pulled the other through a failing airlock during a pirate ambush."],
    [3, 3, "Shared Debt: both co-signed the ship's mortgage or bail bond at Port Sable."],
    [4, 4, "Ring-Gate Incident: both survived an unscheduled transit through a dormant Orris Ring Gate."],
    [5, 5, "Former Rivals: raced for the same derelict freighter and split the claim rather than bleed out."],
    [6, 6, "Mentor & Student: an elder Aelari, Vexari, or Sylvanox taught the younger crewmate their signature skill."],
    [7, 7, "Shipyard Overhaul: spent three sleepless weeks rebuilding a dead skein drive side by side."],
    [8, 8, "Charter-19 Witness: testified together to protect an Awakened Synthetic from a Combine repo-team."],
    [9, 9, "Korrath Oath-Brother: stood shoulder to shoulder in a Korr-Vesh honour trial and survived."],
    [10, 10, "Thalassa Escort: smuggled a Syrini peace-chorus past a mercenary blockade."],
    [11, 11, "Kethra Canyon Run: pulled off an impossible atmospheric extraction on Kethra during a dust cyclone."],
    [12, 12, "Secret Map: both hold half of an encrypted skein chart leading beyond the Reach."],
  ]),
  table2d6("Homeworld Rumours & Jobs", "Roll 2d6 for an immediate job offer or patron hook tied to one of the nine homeworlds.", [
    [2, 2, "Orris-9: a Vexari archive courier vanished mid-transit carrying a dormant Ring Gate calibration prism (12,000 cr)."],
    [3, 3, "Elowen's Canopy: a Halvard Combine survey rig has stumbled near a cloaked Sylvanox grove—divert them without bloodshed (9,000 cr)."],
    [4, 4, "Vaelis Prime: an Aelari observatory detected a drifting pre-Accord starliner emerging from a 200-year skein slip (15,000 cr)."],
    [5, 5, "Kethra: a Felari courier-pride needs an armed escort through an asteroid squall to deliver medical serum (6,000 cr)."],
    [6, 6, "Port Sable: a contested salvage claim sits 100 days cold, but someone jammed its distress beacon (8,000 cr)."],
    [7, 7, "Concordia Station: a Syrini envoy seeks neutral couriers to carry an unhackable physical treaty to a Korrath warlord (10,000 cr)."],
    [8, 8, "K'thara: a Chitiri shipyard lost a prototype grav-coil crate to dock thieves—quiet recovery preferred (7,500 cr)."],
    [9, 9, "Korr-Vesh: a disgraced clan captain hires outsiders to retrieve her family war-blade from a derelict cruiser (11,000 cr)."],
    [10, 10, "Thalassa: deep-sea acoustic towers have begun echoing an unknown rhythm from the abyssal trench (9,500 cr)."],
    [11, 11, "Charter-19 Foundry: a newly awakened AI core aboard an abandoned ore-hauler is broadcasting a plea for asylum (14,000 cr)."],
    [12, 12, "Beyond the Rim: an uncharted Ring Gate just powered on at the edge of the Reach—every faction wants the first scout team through!"],
  ]),
];

// ============================================================================
// PICTURES MAP (All 29 full artworks + all 18 circular map tokens)
// ============================================================================
const PICTURES = {
  "images/peoples/cover-peoples.webp": path.join(ART_DIR, "cover-peoples.webp"),
  "images/peoples/peoples-concourse.webp": path.join(ART_DIR, "peoples-concourse.webp"),
  ...Object.fromEntries(
    PEOPLE_DEFS.flatMap((p) => [
      [`images/peoples/${p.key}-male.webp`, path.join(ART_DIR, `${p.key}-male.webp`)],
      [`images/peoples/${p.key}-female.webp`, path.join(ART_DIR, `${p.key}-female.webp`)],
      [`images/peoples/${p.key}-world.webp`, path.join(ART_DIR, `${p.key}-world.webp`)],
      [`tokens/peoples/${p.key}-male.webp`, path.join(TOKENS_DIR, `${p.key}-male.webp`)],
      [`tokens/peoples/${p.key}-female.webp`, path.join(TOKENS_DIR, `${p.key}-female.webp`)],
    ]),
  ),
};

// ============================================================================
// QUICK-REFERENCE SUMMARY TABLE (Markdown for Chapter 1)
// ============================================================================
const SUMMARY_TABLE = [
  "| Race | Homeworld | Characteristic Mods | Starting Skills | Signature Trait |",
  "|---|---|---|---|---|",
  ...PEOPLE_DEFS.map((p) => `| **${p.name}** | ${p.homeworld} | ${fmtMods(p.mods)} | ${p.skills} | ${p.traits[0][0]}${p.naturalArmour ? ` (Armour ${p.naturalArmour})` : ""} |`),
].join("\n");

// ============================================================================
// BOOK READER CHAPTERS
// ============================================================================
const RACE_PAGES = PEOPLE_DEFS.map((p) => ({
  name: `${p.name} — ${p.homeworld}`,
  keywords: `${p.name.toLowerCase()} ${p.homeworld.toLowerCase()} race alien playable ${p.traits.map(([t]) => t.toLowerCase()).join(" ")}`,
  blocks: pictured(
    withLinks(
      `### ${p.name}: ${p.subtitle}

**Homeworld:** ${p.homeworld}  |  **Lifespan:** ${p.lifespan}  |  **Stature:** ${p.stature}

${p.overview}

### Game Traits

| Attribute | Rule |
|---|---|
| **Characteristic Modifiers** | ${fmtMods(p.mods)} (scores remain within 1–15) |
| **Starting Skills** | ${p.skills} |
| **Natural Armour** | ${p.naturalArmour ? `${p.naturalArmour} (${p.naturalArmourName})` : "None (0)"} |

${p.traits.map(([t, body]) => `- **${t}.** ${body}`).join("\n")}

### Physiology & Adaptations

${p.physiology}

### Culture & Homeworld (${p.homeworld})

${p.culture}

### Relations Across the Reach

${p.relations}

### Sample Names

${p.names}`,
      [
        raceLink(p.name),
        imgLink(p.maleTitle, p.maleTitle),
        imgLink(p.femaleTitle, p.femaleTitle),
        imgLink(p.worldTitle, p.worldTitle),
      ],
    ),
    [`images/peoples/${p.key}-male.webp`, `images/peoples/${p.key}-female.webp`, `images/peoples/${p.key}-world.webp`],
    [p.maleTitle, p.femaleTitle, p.worldTitle],
  ),
}));

export const PEOPLES_OF_THE_BOUNDLESS_STARS = {
  name: BOOK_NAME,
  displayName: "Apeira Astra: Peoples of the Boundless Stars",
  category: "Apeira Astra",
  ruleset: RULESET,
  author: "The Kraken",
  playersBook: true,
  thumbnail: path.join(ART_DIR, "cover-peoples.webp"),
  pictures: PICTURES,
  players: {
    race: PEOPLES_RECORDS,
    image: PEOPLES_IMAGES,
    tables: PEOPLES_TABLES,
  },
  reference: [
    {
      name: "The Boundless Stars",
      sections: [
        {
          name: "Introduction",
          pages: [
            {
              name: "Peoples of the Boundless Stars",
              keywords: "peoples races species apeira astra character creation overview",
              blocks: pictured(
                withLinks(
                  `*Apeira Astra: Peoples of the Boundless Stars* expands the Reach from a human frontier into a vibrant, interconnected sci-fi universe shared by **nine playable races**—from the serene star-philosophers of Vaelis Prime and the ancient Vexari engineers of the Orris Ring Gates to Kethra's agile Felari pilots, Elowen's phase-cloaking Sylvanox elders, Korr-Vesh's honour-bound Korrath warriors, Thalassa's cerulean Syrini envoys, K'thara's four-armed Chitiri artisans, and the emancipated Awakened Synthetics of Charter-19.

### How Races Work in Apeira Astra

In Maelstrom VTT's **Character Wizard**, activating this book unlocks a **Race** selector right beside **Origin**:

1. **Choose your Race** (Human, Aelari, Vexari, Felari, Sylvanox, Korrath, Syrini, Chitiri, or Synthetic). Your Race adjusts your starting characteristics (clamped between 1 and 15), grants starting racial skills, supplies Natural Armour where applicable, and adds your signature racial traits.
2. **Choose your Origin** (*Crew Handbook*: Coreborn, Spacer, Frontier, Undercity, or Belter). Any race can grow up on a station, asteroid belt, or frontier colony!
3. **Choose your Major & Minor Paths** as usual. Skills from Race, Origin, and Paths combine smoothly (never exceeding starting cap 3).

### At a Glance: The Nine Peoples

${SUMMARY_TABLE}`,
                  [imgLink("Cover — Peoples of the Boundless Stars", "Cover — Peoples of the Boundless Stars")],
                ),
                "images/peoples/cover-peoples.webp",
                "Peoples of the Boundless Stars",
              ),
            },
            {
              name: "Life Across the Reach",
              keywords: "concordia accord diplomacy trade concourse languages",
              blocks: pictured(
                withLinks(
                  `Aboard neutral hubs like **Concordia Station** and rough frontier shipyards like **Port Sable**, nine starfaring cultures share one air supply, one salvage code, and a thousand competing agendas.

### Accord Citizenship & Mixed Crews

Under the **Concordia Charter**, any crew registered with an Accord transponder—regardless of biological or synthetic origin—holds equal docking rights, salvage standing, and access to orbital Ring Gate schedules. Mixed-species crews are prized by patrons because an Aelari astrogator, a Chitiri engineer, a Felari pilot, and a Korrath marine solve problems no monoculture crew can crack alone.

### Language & Comm Beads

Every standard **Comm Bead** (*Crew Handbook*) carries a live Accord lexicon covering all nine primary trade dialects—translating spoken words, Chitiri mandible-clicks, and Syrini tonal overtones with less than a half-second delay. In deep vacuum or jammed corridors, most spacers fall back on standard Accord hull-sign.

### Shareable Art for Your Table

Every portrait (both Male and Female) and every Homeworld Vista in this book is stored as a standalone shareable **Image** record. Click any **Show to Players** link on a race's page—or open **Images** in the sidebar—to project portraits and alien landscapes directly onto your players' screens!`,
                  [imgLink("Concordia Diplomatic Concourse", "Concordia Diplomatic Concourse")],
                ),
                "images/peoples/peoples-concourse.webp",
                "Concordia Diplomatic Concourse",
              ),
            },
          ],
        },
      ],
    },
    {
      name: "The Nine Peoples",
      sections: [
        {
          name: "Playable Races",
          pages: RACE_PAGES,
        },
      ],
    },
    {
      name: "Tables & Credits",
      sections: [
        {
          name: "GM Tools & Hooks",
          pages: [
            {
              name: "Mixed Crews & Port Tables",
              keywords: "tables random encounter customs hooks rumours",
              text: withLinks(
                `Use these four rollable **2d6 tables** to populate starport bars, spark Session Zero bonds between mixed-species crewmates, and drop homeworld adventure hooks directly into play.

### Natural Armour & Equipment Rules

Korrath (**Natural Armour 1**) and Chitiri / Synthetics (**Natural Armour 2**) automatically carry their natural protection whenever unarmoured. When wearing a Flak Vest, Vac Suit, or Combat Armour, Maelstrom automatically applies whichever protection value is higher—natural armour does not stack on top of worn armour plates.

### Healing Synthetics

Awakened Synthetics do not respond to biological medkits or stim patches. Instead, a crewmate repairs a Synthetic using **Mechanics** and a **Toolkit** (following the exact same difficulty and **1d6 + Effect** Stamina recovery math as Medicine with a Medkit).

### Click to Roll in Maelstrom`,
                PEOPLES_TABLES.map((t) => tableLink(t.name)),
              ),
            },
            {
              name: "Credits & Original Work",
              keywords: "credits license copyright original apeira astra",
              text: `**Apeira Astra: Peoples of the Boundless Stars**

*An Original Supplement for Apeira Astra on Maelstrom VTT*

- **Created & Written by:** The Kraken
- **Rules System:** Apeira Astra (2d6 + Skill + Characteristic Modifier, Effect engine)
- **Artwork:** Bespoke painterly sci-fi illustrations and circular tokens rendered locally for Maelstrom VTT.

All characters, races, worlds, organizations, and text in this supplement are original works created for the *Apeira Astra* universe in Maelstrom VTT. Designed to work seamlessly with the *Apeira Astra Crew Handbook*, *Threat Dossier*, and upcoming supplements: *The Reach Supply Catalogue*, *Shipyards & Starlanes*, *Xenobiology: Flora & Fauna*, and *The Wayfarer's Guide to the Boundless Stars*.`,
            },
          ],
        },
      ],
    },
  ],
};
