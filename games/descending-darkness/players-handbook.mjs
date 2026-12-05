// Descending Darkness Player's Handbook: the complete player ruleset (Levels 1-12),
// and the records the character wizard and sheets use (12 classes with 3 paths each,
// 8 races, 14 backgrounds, 8 professions, 16 talents, spells across Circles 1-6, and gear).
import path from "node:path";
import { fileURLToPath } from "node:url";
import { artKey, handout, md, pictured } from "../lib/fg.mjs";
import { BACKGROUNDS, CLASSES, PROFESSIONS, RACES, TALENTS } from "./classes.mjs";
import { ARMOUR, GEAR, WEAPONS } from "./gear.mjs";
import { SPELL_PICTURES, SPELLS } from "./spells.mjs";

export const RULESET = "Descending Darkness";
export const AUTHOR = "The Kraken";
const plain = (html) => String(html?.__rich ?? html ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

const GAMES = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const ART = path.join(path.dirname(fileURLToPath(import.meta.url)), "art");

// Portraits from Maelstrom's bundled portrait gallery (games/portraits).
const RACE_PORTRAIT = {
  Human: "Human Paladin",
  Dwarf: "Dwarf Fighter",
  Elf: "Elf Ranger",
  "Half-Elf": "Half-Elf Bard",
  Halfling: "Human Burglar",
  Gnome: "Gnome Wizard",
  Ashborn: "Human Enforcer",
  Paleborn: "Human Tracker",
};
const CLASS_PORTRAIT = {
  Fighter: "Human Fighter",
  Barbarian: "Human Enforcer",
  Paladin: "Human Paladin",
  Ranger: "Elf Ranger",
  Thief: "Half-Elf Thief",
  Bard: "Half-Elf Bard",
  Cleric: "Dwarf Cleric",
  Druid: "Human Tracker",
  Wizard: "Elf Wizard",
  Sorcerer: "Human Occultist",
  Warlock: "Human Schemer",
  Necromancer: "Human Occultist",
};
const portraitFile = (name) => `images/portraits/${artKey(name)}.webp`;
const PORTRAITS = Object.fromEntries(
  [...new Set([...Object.values(RACE_PORTRAIT), ...Object.values(CLASS_PORTRAIT)])].map((name) => [
    portraitFile(name),
    path.join(GAMES, "portraits", name.split(" ").slice(0, -1).join(" "), `${name}.webp`),
  ]),
);

const classPage = (record) => {
  const paths = Object.values(record.abilities ?? {});
  return {
    name: record.name,
    keywords: "class path subclass",
    blocks: pictured(
      [
        `*${plain(record.text)}*`,
        `| Hit Die | Saves | Armour | Weapons |\n|---|---|---|---|\n| d${/D(\d+)/.exec(record.hp.hitdice.text)[1]} | ${record.proficiencies.savingthrows.text} | ${record.proficiencies.armor.text} | ${record.proficiencies.weapons.text} |`,
        `**Skills.** ${record.proficiencies.skills.text}. **Starting gear.** ${record.startingequipment}`,
        `### Class Features (Levels 1-12)`,
        ...Object.values(record.features).map((feature) => `**${feature.name}** (level ${feature.level}). ${plain(feature.text)}`),
        ...(paths.length
          ? [`### Paths (Chosen at Level 3)`, ...paths.map((p) => `**${p.name}.** ${plain(p.text)}`)]
          : []),
      ].join("\n\n"),
      portraitFile(CLASS_PORTRAIT[record.name]),
      CLASS_PORTRAIT[record.name],
    ),
  };
};

const racePage = (record) => ({
  name: record.name,
  keywords: "race vision racial",
  blocks: pictured(
    [
      `*${plain(record.text)}*`,
      `**Size** ${record.size}. **Speed** ${record.speed}. **Abilities** ${record.abilityadjust || "no adjustment"}. **Allowed Classes** ${record.classes}.`,
      ...Object.values(record.traits).map((trait) => `**${trait.name}.** ${plain(trait.text)}`),
    ].join("\n\n"),
    portraitFile(RACE_PORTRAIT[record.name]),
    RACE_PORTRAIT[record.name],
  ),
});

const professionPage = (prof) => ({
  name: prof.name,
  keywords: `profession craft ${prof.name.toLowerCase()}`,
  text: [
    `*"Judge the maker not by the boast at the market stall, but by what happens when the blade meets bone in the dark." — Saying of Varn's Anvil-Priests*`,
    `${prof.summary}`,
    `**Key Ability.** ${prof.ability}. **Required Toolkit.** ${prof.tools}.`,
    `### Ranks & Recipes`,
    ...prof.tiers,
  ].join("\n\n"),
});

export const PLAYERS_HANDBOOK = {
  name: "Descending Darkness Player's Handbook",
  displayName: "Descending Darkness Player's Handbook",
  category: "Descending Darkness",
  ruleset: RULESET,
  author: AUTHOR,
  playersBook: true,
  thumbnail: path.join(ART, "cover-handbook.webp"),
  pictures: {
    ...SPELL_PICTURES,
    ...PORTRAITS,
    "images/cover-handbook.webp": path.join(ART, "cover-handbook.webp"),
    "images/map-western-reach.webp": path.join(ART, "map-western-reach.webp"),
    ...Object.fromEntries(
      ["rules-light", "rules-dread", "rules-resting", "rules-fighting", "rules-dying", "rules-spells", "rules-backgrounds"].map((name) => [
        `images/${name}.webp`,
        path.join(ART, `${name}.webp`),
      ]),
    ),
  },
  players: {
    class: CLASSES,
    race: RACES,
    background: BACKGROUNDS,
    spell: SPELLS,
    item: [...WEAPONS, ...ARMOUR, ...GEAR],
    image: [handout("Map of the Western Reach (Annweryn)", "map-western-reach", "Maps")],
  },
  reference: [
    {
      name: "Getting Started",
      sections: [
        {
          name: "The Game",
          pages: [
            {
              name: "Welcome to the Dark",
              blocks: pictured(
                `*"Keep the hearth banked, bolt the shutter before dusk, and never answer a voice at the door until you have seen its shadow by the lamp." — Old watch-town proverb of Annweryn*

*Descending Darkness* is a tabletop roleplaying game of fragile, stubborn people carrying flickering light into the shadowed ruins of **Annweryn** — and finding out what it costs to come back home.

Two centuries after the Long Dusk broke the Old Kingdom, Annweryn's walled **watch-towns** still hold — barely. Beyond their timber palisades and boundary-stones, the old paved roads sink into drowned peat fens, ash-choked pinewoods, sunken dwarven shafts, and collapsed beacon towers where the circle of a torch is the whole safe world and the dark beyond it is patient, hungry, and listening. Worse still, something old is unravelling: across the mud-lane hamlets of Annweryn, **the dead have begun remembering the way home**.

Your characters are not untouchable demigods draped in glittering destiny. They are lamp-bearers, scarred soldiers, hedge-priests, smiths' apprentices, river-smugglers, and desperate scholars who step past the town gate for honest silver, for answers nobody else will fetch, for a sworn oath that cannot wait, or for someone who went up the ridge and never came down.

One player takes the chair of the **Game Master**, breathing life into Annweryn's rain-slicked towns, its seven watchful temples, its trembling hirelings, and the horrors waiting beneath the flagstones. The other players each guide an adventurer — mortal, resourceful, and armed with cold iron, honest craft, competing faiths, and whatever nerve they can keep until sunrise.

This **Player's Handbook** holds everything players need to build and play characters from **Level 1 to Level 12**. The **Game Master's Guide** and the **Bestiary** belong behind the Game Master's screen.`,
                "images/cover-handbook.webp",
                "Descending Darkness",
              ),
            },
            {
              name: "The Western Reach of Annweryn",
              keywords: "map annweryn western reach sella haven auneth ford three hearths varn anvil barrowfields toll peaks rusk wood lampless abbey widow rocks",
              blocks: pictured(
                `*"Westward to the Widow Rocks, northward to the Barrowfields, eastward to Varn's Anvil, and south into Rusk's Wood — keep to the stone road, pay the ferryman, and be indoors before the lamps go down." — Road-Charter of Auneth's Ford*

**The Western Reach** is the bruised coastal borderland of **Annweryn** where most campaigns begin — a region of rain-slicked cobbles, river crossings, sunken barrows, iron-rich mountain spurs, and deep timberlands where every landmark still bears the mark of the Seven Gods:

- **Sella's Haven & The Widow Rocks:** A fortified cliff-port overlooking the river mouth and the jagged ship-breaker shoals offshore — home to sailors, ferry-shrines, smugglers, and watch patrols.
- **Auneth's Ford:** The stone-bridged market town at the heart of the Reach, where Auneth's ford-priests lay the dead to rest and travellers gather news from every road.
- **Three Hearths:** A sanctuary crossroads hamlet and hospice-inn south of the river, built around Hessa's law of bread, fire, and shelter until sunrise.
- **Varn's Anvil:** A soot-haloed mining and iron-foundry town wedged into the eastern foothills of **The Toll Peaks**, where Dwarves, Humans, and Ashborn haul bog-ore from the deep shafts.
- **The Barrowfields:** Rolling northern moorland dotted with Old Kingdom burial mounds, standing stones, and half-forgotten ridge watchtowers (including Hollowmere and *The Empty Watchtower*).
- **Rusk's Wood & Lampless Abbey:** A vast, watchful forest south of the river kept at bay only by Rusk's ancient village bargains — hiding the ruined stone cloisters of **Lamless Abbey**, once a great scriptorium of Iven whose lamps have been cold for a century.`,
                "images/map-western-reach.webp",
                "The Western Reach — Annweryn",
              ),
            },
            {
              name: "The Core Roll",
              keywords: "check difficulty dc advantage disadvantage",
              text: `When the outcome is uncertain and something is at stake, roll a **d20**, add the ability modifier that fits (and your **proficiency bonus** if you are trained in the skill, save, tool, or weapon), and compare the total to the **Difficulty Class (DC)**:

| Difficulty | DC | Examples |
|---|---|---|
| Routine pressure | 10 | Climb a knotted rope in rain, calm a spooked mule |
| Risky | 12 | Force a swollen oak door, pick a rusty padlock, spot a loose flagstone |
| Hard | 15 | Scale wet masonry, disarm a spring-scythe, endure grave-rot |
| Severe | 18 | Read a shattered ward-glyph, hold a crumbling ledge in the dark |
| Desperate | 20 | Leap a widening chasm in plate, resist an ancient curse |

Meet or beat the DC and you succeed. Before you roll, the Game Master tells you what failing will cost: time, torchlight, noise, position, Health, Dread, or attention from something in the dark.

**Advantage** (circumstance, tools, or an ally helps you): roll two d20 and keep the higher. **Disadvantage** (dim light, wounds, Dread, or poor footing): roll two d20 and keep the lower. Advantage and disadvantage cancel each other out.

**Helping.** If you are trained in a task — or explain how you physically assist — you may use your action to grant an ally Advantage on their check.

In Maelstrom VTT, click any ability, skill, save, or weapon on your sheet to roll it on the table; set the DC first and chat announces success or failure automatically.`,
            },
            {
              name: "Abilities and Proficiency",
              keywords: "ability score modifier proficiency skills",
              text: `Six abilities describe every character: **Strength** (brawn, melee force, carry capacity), **Dexterity** (quickness, balance, finesse, archery), **Constitution** (stamina, grit, resisting poison and cold), **Intelligence** (lore, arcana, craft, deduction), **Wisdom** (watchfulness, nerve, survival, divine will), and **Charisma** (presence, leadership, guile, force of soul).

The **ability modifier** is the score minus 10, halved and rounded down (to a maximum mortal score of 20):

| Score | 6-7 | 8-9 | 10-11 | 12-13 | 14-15 | 16-17 | 18-19 | 20 |
|---|---|---|---|---|---|---|---|---|
| Modifier | -2 | -1 | +0 | +1 | +2 | +3 | +4 | +5 |

Your **proficiency bonus** climbs across three tiers of mortal play: **+2** at Levels 1-4, **+3** at Levels 5-8, and **+4** at Levels 9-12. Add it to checks with trained skills or profession toolkits, to your class's saving throws, to your spell save DC and spell attacks, and to attacks with weapons you know.

### Skills by Ability
- **Strength:** Athletics
- **Dexterity:** Acrobatics, Sleight of Hand, Stealth
- **Intelligence:** Arcana, History, Investigation, Nature, Religion
- **Wisdom:** Animal Handling, Insight, Medicine, Perception, Survival
- **Charisma:** Deception, Intimidation, Performance, Persuasion`,
            },
          ],
        },
        {
          name: "Gods and Faith of Annweryn",
          pages: [
            {
              name: "The Seven Gods of Annweryn",
              keywords: "gods religion faith annweryn hessa orven auneth varn sella rusk iven",
              text: `People in **Annweryn** do not worship distant abstractions; they keep bargains with seven old gods whose laws hold the living, the dead, and the wild apart.

| God | Who Calls on Them | Their Law & Bargain | Common Token |
|---|---|---|---|
| **Hessa of the Banked Fire** | Healers, innkeepers, refugees, and paladins who defend ordinary people | Hessa gave mortals the right to ask for shelter. Once you offer someone bread and a place at your fire, you owe them protection until sunrise. Her priests have sheltered murderers overnight and testified against them in the morning. | Brass hearth-pin or ash smudge |
| **Orven of the Last Word** | Judges, knights, guildmasters, and anyone who needs a promise to hold | Orven heard the bargain between the living and the dead. An oath freely sworn binds the mighty as surely as the weak. His priests keep copies of every sworn treaty in their temples; during a succession war, stealing the temple copy can be worth more than taking the castle. | Stamped grey wax seal |
| **Auneth Below the Ford** | Gravekeepers, mourners, monster hunters, and priests who lay the restless dead to rest | Auneth receives the dead and teaches them to forget the way home. At a funeral, her priest asks for one story about the deceased and speaks it over the grave. Families who keep summoning an ancestor for advice may eventually find the ancestor coming back unasked. | Smooth river-pebble |
| **Varn at the Anvil** | Smiths, miners, engineers, artillery crews, and fighters who trust their gear | Varn judges the maker by what happens when the work leaves their hands. A smith who stamps a maker's mark onto a bad sword takes responsibility for the death it causes. When a bridge collapses or a cannon bursts, Varn's priests hear testimony from the apprentices first. | Stamped iron maker's mark |
| **Sella of the Far Bank** | Sailors, ferrymen, smugglers, scouts, and adventurers headed somewhere new | Sella governs crossings. Her oldest law says a boat within reach of a drowning person must take them aboard. Her faithful also help people escape debts, marriages, and feuds, making her shrines popular with fugitives and regularly searched by the watch. | Knotted hemp ferry-cord |
| **Rusk at the Boundary** | Hunters, shepherds, druids, and families on the edge of settled land | Rusk witnessed the first bargain that let people clear the woods. Every village founded under his protection owes something back — one leaves its first calf to the wolves, another keeps a strip of woodland where no axe may fall. His priests are called when a village outgrows its bargain and wants to renegotiate. | Rowan twig bound in twine |
| **Iven of the Covered Lamp** | Scholars, mages, spies, and people hiding knowledge that could get someone killed | Iven taught mortals to read what the dead had written before the worlds were divided. His priests copy dangerous books by hand and decide who can read them. Some believe a secret should die with its keeper; others say anyone who buries a cure is responsible for the next death. | Shuttered tin pocket-lamp |

### Lived Faith & Competing Claims
A character may hold **one patron** and still call upon all seven as life demands. A Fighter wearing **Varn's** mark still tosses a copper to **Sella** before a river crossing and pays **Auneth's** priest to learn the names of the men buried under a barrow.

For a **Paladin**, **Hessa** and **Orven** often stand side by side: one asks *"Who did you take under your protection?"* and the other asks *"What did you swear to do?"* Both can hold a claim on the same oath — and when those claims collide, that is where heroism (or heartbreak) lives.

### What the Darkness Does to Faith
The first sign of the **Descending Darkness** in Annweryn is not an army of demons — it is something every ordinary villager recognizes: **the dead are starting to remember the way home.** A widow hears her buried husband knock at the shutter. He knows where they kept the spare key. He remembers a joke she never told another soul. And before anyone can stop him, their child has already opened the door and handed him bread.`,
            },
          ],
        },
        {
          name: "Making a Character",
          pages: [
            {
              name: "Six Steps",
              keywords: "character creation wizard",
              text: `1. **Choose a race:** Human, Dwarf, Elf, Half-Elf, Halfling, Gnome, Ashborn, or Paleborn. Your race gives distinctive ability adjustments, senses, traits, and shapes which classes fit your people.
2. **Choose a class:** Fighter, Barbarian, Paladin, Ranger, Thief, Bard, Cleric, Druid, Wizard, Sorcerer, Warlock, or Necromancer.
3. **Assign ability scores:** Place the array **17, 14, 14, 13, 12, 8** across your six abilities, then apply your race's modifiers. (Alternatively, if the GM allows, roll 4d6 drop lowest six times.)
4. **Choose a background:** Pick one of the 14 backgrounds for two trained skills, starting kit, and roots in the world. Then select your class's trained skills.
5. **Choose a starting profession:** Every adventurer has a practical trade — Blacksmithing, Alchemy, Herbalism, Leatherworking, Engineering, Enchanting, Jewelcrafting, or Provisions — starting at **Apprentice** rank (see *Professions & Crafting*).
6. **Gear up & name your fear:** Take your class's starting gear and light sources, record your Health and Defense, name your character, and write down one thing they are truly afraid of.

**Health.** At 1st level your maximum Health is your class's Hit Die at its maximum plus your Constitution modifier (minimum 1). At each level after 1st, roll your Hit Die (or take its fixed average, rounded up) and add your Constitution modifier.

In Maelstrom VTT, open **Characters → Character Wizard**: it applies your race's ability adjustments, enforces race-class eligibility, builds your starting inventory, and populates your spell cards automatically.`,
            },
            {
              name: "Advancement (Levels 1-12)",
              keywords: "experience level tier advancement asi talent",
              text: `Characters advance from **Level 1 to Level 12** across three gritty tiers of play. You earn **Experience (XP)** for treasure brought safely back to civilization, monsters overcome, hazards survived, and secrets uncovered. The Game Master awards XP at the end of a session or upon returning to town.

| Level | Tier | Experience | Proficiency | Milestone |
|---|---|---|---|---|
| 1 | Delver | 0 | +2 | Starting features, Apprentice Profession |
| 2 | Delver | 250 | +2 | Core class identity |
| 3 | Delver | 750 | +2 | **Choose Class Path (Subclass)**, Circle 2 spells (full casters) |
| 4 | Delver | 1,750 | +2 | **+2 Ability Score or Talent** |
| 5 | Veteran | 3,500 | +3 | **Extra Attack** or Circle 3 spells, Journeyman Profession |
| 6 | Veteran | 6,500 | +3 | Path feature / class edge |
| 7 | Veteran | 11,000 | +3 | Circle 4 spells (full casters) |
| 8 | Veteran | 17,000 | +3 | **+2 Ability Score or Talent** |
| 9 | Warden | 25,000 | +4 | Circle 5 spells (full casters), Master Profession |
| 10 | Warden | 35,000 | +4 | Major Path feature |
| 11 | Warden | 48,000 | +4 | Circle 6 spells (full casters) / martial surge |
| 12 | Warden | 65,000 | +4 | **Capstone Feature + (+2 Ability Score or Talent)** |

### The Three Tiers
- **Levels 1-4 (Delvers):** Torch-bearers, sell-swords, village wardens, and tomb-robbers fighting to survive the edge of the Pale.
- **Levels 5-8 (Veterans):** Scarred survivors who know silver from iron, command a band or hold a watchtower, and hunt named horrors.
- **Levels 9-12 (Wardens):** Legendary mortal champions — the highest a mortal climbs before legend or the grave claims them. Even at Level 12, an ambush in pitch dark can kill a careless Warden.`,
            },
          ],
        },
      ],
    },
    {
      name: "Races, Classes & Craft",
      sections: [
        { name: "Races", pages: RACES.map(racePage) },
        { name: "Classes", pages: CLASSES.map(classPage) },
        {
          name: "Backgrounds",
          pages: [
            {
              name: "Backgrounds",
              keywords: "background origin skills",
              blocks: pictured(
                md(BACKGROUNDS.map((item) => `**${item.name}** (${item.skill}). ${plain(item.text)} *Gear:* ${item.equipment}.`).join("\n\n")),
                "images/rules-backgrounds.webp",
                "Where adventurers come from",
              ),
            },
          ],
        },
        {
          name: "Professions & Crafting",
          pages: [
            {
              name: "How Professions Work",
              keywords: "profession crafting downtime recipes tools",
              text: `In a dark world where towns are far apart and broken steel gets you killed, every adventurer learns a trade. Your **Profession** grows alongside your level without competing for combat feats.

### Choosing & Advancing
- Every character begins at Level 1 with **one Primary Profession** at **Apprentice** rank (and starts with or can buy its toolkit).
- At **Level 5**, your craft matures to **Journeyman** rank automatically.
- At **Level 9**, you reach **Master** rank, capable of forging silvered masterwork arms, rare elixirs, clockwork contraptions, and runic wards.
- You may learn a **second Profession** (at Apprentice rank) during downtime by spending 2 weeks and 50 gc training with a master artisan.

### Crafting Rules
- **Materials:** Crafting costs roughly **half the item's market price** in raw materials (ore, herbs, hides, ink, bone-ash, or monster parts salvaged in the field).
- **Time:** Consumables (potions, bombs, salves, rations, arrows) take **1 short rest or evening camp** (1-2 hours). Armour, weapons, and masterwork gear take **1 to 5 days of downtime** in town or at a proper forge/bench.
- **Crafting Check:** Roll **d20 + Profession's Key Ability + Proficiency Bonus** against the recipe's DC (Apprentice DC 11, Journeyman DC 14, Master DC 17). On a success, you craft the item. On a failure by 4 or less, the item takes twice as long; on a failure by 5 or more, half the materials are ruined.
- **Field Salvage:** Herbalists, Leatherworkers, and Alchemists can harvest reagents from slain beasts, undead, and dungeon flora with a DC 12 Survival or Profession check during an exploration turn.`,
            },
            ...PROFESSIONS.map(professionPage),
          ],
        },
        {
          name: "Talents",
          pages: [
            {
              name: "Gritty Talents",
              keywords: "talent feat asi level 4 8 12",
              text: `*"Books teach you how to swing a sword in a courtyard; surviving three winters past the boundary-stones teaches you everything else."*

At **Levels 4, 8, and 12**, you may either raise one ability score by +2 (or two scores by +1 each, to a mortal maximum of 20), **or** claim one **Talent** forged from hard experience below. Each Talent may be taken once unless noted otherwise.\n\n` +
                TALENTS.map(([name, desc]) => `**${name}.** ${desc}`).join("\n\n"),
            },
          ],
        },
      ],
    },
    {
      name: "Equipment & Survival",
      sections: [
        {
          name: "Gear and Steel",
          pages: [
            {
              name: "Weapons, Armour & Materials",
              keywords: "weapons armour silver cold iron shield damage",
              text: `Gold crowns (**gc**) are the standard coin of the watch-towns; 10 silver pieces (**sp**) = 1 gc, and 10 copper pennies (**cp**) = 1 sp. Every weapon, suit of armour, toolkit, and consumable in this book is a drag-and-drop Item in Maelstrom VTT's **Items** window.

### Weapon Properties
- **Finesse:** Use Strength or Dexterity for attack and damage rolls.
- **Light:** Suitable for fighting with a weapon in each hand.
- **Heavy:** Small characters (Halflings and Gnomes) have disadvantage on attack rolls with Heavy weapons.
- **Two-Handed:** Requires both hands to attack.
- **Versatile (dX):** May be wielded in one hand or two hands (using the larger die in two hands).
- **Reach:** Adds 5 feet to your melee reach (10 feet total).
- **Thrown (short/long):** May be thrown using the same ability modifier as melee.
- **Loading:** Only one shot per action, bonus action, or reaction unless a feature says otherwise.

### Special Materials
- **Silvered Weapons (+50 gc or Blacksmithing):** Overcomes the resistance of lycanthropes, shades, wights, and many cursed undead.
- **Cold Iron (+40 gc):** Forged without high-heat tempering; bypasses the resistance of fey, mire-witches, and hollow-folk, and deals +1 damage to them.
- **Pitch & Oil:** Splashed on a creature or floor, a flask of oil burns for 2 rounds (5 fire damage on ignition) and lights beacons or funeral pyres cleanly.`,
            },
            {
              name: "Encumbrance & Supply",
              keywords: "encumbrance weight carry rations water",
              text: `The dark punishes greed as swiftly as carelessness.

- **Carry Limit:** You can carry up to **10 × Strength score** pounds comfortably. Above **10 × Strength** (up to **15 × Strength**), you are **Encumbered**: your speed drops by 10 feet and you have disadvantage on Strength, Dexterity, and Constitution checks. You cannot move while carrying more than **15 × Strength** pounds.
- **Food & Water:** Each adventurer needs **1 day of rations** and **1 full waterskin** per day. Going a day without either prevents a Safe Rest and inflicts **1 level of Fatigue** (disadvantage on checks; 2 levels halves speed; 3 levels gives disadvantage on attacks and saves; 4 levels drops max Health by half; 5 levels brings collapse and death).
- **Ammunition:** After a fight, you can recover **half** of the arrows or bolts you fired if you spend a minute searching the floor.`,
            },
          ],
        },
      ],
    },
    {
      name: "Danger and Exploration",
      sections: [
        {
          name: "The Dark",
          pages: [
            {
              name: "Light, Vision & Torch Timer",
              keywords: "light torch lantern vision deep-sight far-sight timer exploration turn",
              blocks: pictured(
                `*"A rich fool buys a gilded sword. A live delver buys six dry pine torches, a spare tin of flint, and a brass lantern that will not die in a draught." — Lampbearers' Primer, Cinderford*

Below ground and after dusk, time is not measured in idle minutes — it is measured in wax, pitch, and oil. Every **exploration turn** lasts **10 minutes**: enough time for a watchful company to creep 120 feet down a damp gallery while chalking corners and tapping loose flagstones, to search a dusty tomb, pick a stubborn iron lock, or bind a bleeding leg. Every two turns — or whenever iron rings loudly on stone — the Game Master checks whether something listening in the dark has caught your scent.

### Vision Rules: Nobody Sees in Total Darkness
In Annweryn, darkness is not a minor inconvenience; it is a predator. **No mortal race sees in absolute pitch blackness.** Strip away the last ember, moonlight crack, or shuttered wick, and elf, dwarf, and human alike stand utterly **Blinded**.
- **Deep-Sight (Dwarves):** Shaped by centuries working narrow ore-seams by tiny tallow-dips, Dwarves boast the finest low-light vision of any mortal people. They treat dim light as bright light out to **60 feet** (in stark slate monochrome) and spot hazards from faint embers or distant starlight far better than surface folk. Underground they also rely on **Depth-Sense**, reading true north, passage slope, depth, and treacherous stonework by instinct.
- **Low-Light & Tunnel-Sight (Gnomes, Paleborn):** Accustomed to lamp-lit burrows and deep salt-quarries, Gnomes (30 ft) and Paleborn (45 ft) stretch every candle and hooded lamp well past human sight — though they still stumble blind when the last spark dies.
- **Far-Sight (Elves & Half-Elves):** Elven eyes were honed on wind-scoured ridges rather than cramped crypts. In daylight, bright moonshine, or clear air, Elves discern faces, banners, and tracks at **twice normal distance** (and Half-Elves at half again normal distance) without penalty at long bow range — yet in a pitch-black cellar they need a torch as desperately as anyone.

### Light Sources & Burn Times
| Light Source | Bright | Dim | Burn Time | Notes |
|---|---|---|---|---|
| Candle | — | 5 ft | 1 hour (6 turns) | Snuffed by any sudden draught |
| **Torch** | **20 ft** | **+20 ft** | **1 hour (6 turns)** | Classic delving standard; occupies one hand |
| **Hooded Lantern** | **30 ft** | **+30 ft** | **4 hours (24 turns)** | Burns 1 flask of oil; shutter reduces to 5 ft dim |
| Bullseye Lantern | 60 ft cone | +60 ft | 4 hours (24 turns) | Long narrow beam; leaves your flanks in shadow |
| Bright-Oil (in lantern) | +10 ft | +10 ft | 4 hours | Alchemical blend that resists Lantern Wights |
| Kindle (Cantrip) | 20 ft | +20 ft | 1 hour | Cold white magic; no wind or damp puts it out |

**Light cuts both ways.** A blazing torch gives you forty feet of sight, yet announces your coming from three hundred feet down a dark corridor. Things that live beneath Annweryn's barrows see your yellow glow bobbing through the arches long before you hear their fingernails on the stone.

### Maelstrom VTT Torch Tracking
Whenever a character lights a torch, lantern, or candle (from **Inventory → Supplies**, the **Effects** list, or their **Token HUD**), Maelstrom automatically consumes the torch or oil flask from their pack and starts an independent burn timer (**60 minutes** for a torch, **4 hours** for a lantern, pausing whenever the GM pauses the table). Multiple lit flames are tracked side-by-side — click the glowing torch badge in the top bar to view every active light. Below ten minutes the flame flickers amber and warns the table; at **0:00**, that flame gutters out in chat and extinguishes automatically on the map. When no lights are lit, the timer stays hidden.`,
                "images/rules-light.webp",
                "Light, Vision & Torch Timer",
              ),
            },
            {
              name: "Dread and Breaking",
              keywords: "dread fear horror sanity shaken broken",
              blocks: pictured(
                `*"Steel turns a wolf's teeth, friend. It does nothing for the cold that gets behind your ribs when the dead knock on the door and call you by your childhood name." — Brother Dain, Priest of Auneth*

Every adventurer tracks **Dread** on a six-mark track from **0 to 6**. In Annweryn, courage is a finite resource — spent slowly in wet cellars, haunted fens, and pitch-black hallways until the strongest mind frays at the seam.

- **Gaining Dread:** The Game Master awards **1 Dread** (or calls for a Wisdom saving throw) when your last torch dies in hostile dark, when a comrade hits the flagstones bleeding out, when you look upon something no living eye was meant to behold, or when hollow magic scrapes across your thoughts. Truly soul-scarring horrors inflict **2 Dread** at once.
- **Shaken (3-5 Dread):** Your pulse hammers in your throat, lamp-shadows look like reaching fingers, and every creak sounds like a footstep behind you. While Shaken, you suffer **disadvantage on all Wisdom checks and Wisdom saving throws**.
- **Broken (6 Dread):** Something inside your nerve snaps clean in half. Roll on the **Dread Breaking Table** in the *Game Master's Guide* (or choose a fitting collapse with the GM): you bolt blindly down the hall, drop your torch, freeze staring into the dark, or lash out wildly for 1d4 rounds, carrying away a lasting **Scar or Phobia**. Once the storm passes, your Dread drops back to **3**.
- **Pushing Dread Back:** A **Safe Rest** beside a banked fire lowers Dread by 1; a full week of tavern warmth, companionship, and quiet sleep in a watch-town clears Dread to 0. In the field, Clerics (*Steadying Word*), Bards (*Fireside Tales*), Paladins (*Laying On of Hands*), Camp Cooks (*Provisions*), and spells like *Banish Fear* keep trembling companions on their feet.

In Maelstrom VTT, Dread sits as six clickable ember-marks right on your character sheet's main page.`,
                "images/rules-dread.webp",
                "Dread",
              ),
            },
            {
              name: "Resting & Downtime",
              keywords: "rest recovery dice short rest safe rest downtime carousing",
              blocks: pictured(
                `**Short Rest (1 Exploration Turn / 10 minutes).** Catch your breath, bind wounds, sharpen blades, or brew a quick salve. You may spend **Recovery Dice** (equal to your level; each die is your class's Hit Die) and regain the roll plus your Constitution modifier per die spent.

**Safe Rest (8 hours in safety).** Requires **shelter, warmth, 1 ration, 1 waterskin, and a bedroll** — and either a safe settlement or an undisturbed watch rotation. You regain:
- **Half your maximum Health** (rounded up, minimum 1) — *never* instant full healing overnight in the wilds; a second Safe Rest in town restores full Health.
- **Half your Recovery Dice** (minimum 1).
- **All spell slots** and daily class features.
- **-1 Dread** and **-1 Fatigue**.

Without food, water, or real safety, a night in the dark grants **no Health** and **no Dread recovery** (though casters still regain half their spell levels rounded up).

### Downtime in the Watch-Towns
Between delves, characters may spend days or weeks in town:
- **Recuperate:** 3 days of bed rest and a chirurgeon's care (5 gc) clears all Health, 2 Dread, and grants advantage on saves against disease or lingering wounds.
- **Craft:** Work your Profession at a forge, apothecary bench, or shrine (see *Professions & Crafting*).
- **Carouse:** Spend 25 × your level in gc at the tavern to clear all Dread, gather rumours, make contacts, and earn **half the gold spent as bonus XP** (with a risk of morning trouble).
- **Research & Train:** Spend 1 week and 25 gc to learn a monster's weakness, copy a spell into a grimoire, or train a new tool or language.`,
                "images/rules-resting.webp",
                "Resting",
              ),
            },
          ],
        },
        {
          name: "Combat",
          pages: [
            {
              name: "Fighting and Tactics",
              keywords: "combat initiative attack defense cover flanking grapple shove opportunity",
              blocks: pictured(
                `**Initiative.** Everyone rolls **d20 + Dexterity modifier**. Highest goes first (ties go to higher Dexterity, then players before monsters).

**Your Turn.** Move up to your speed (you may split movement before and after acting) and take **one Action**: *Attack, Cast a Spell, Dash, Disengage, Dodge, Help, Hide, Ready, Search,* or *Use an Object*. Some features grant a **Bonus Action**, and you have **one Reaction** per round (resetting at the start of your turn).

**Attacking.** Roll **d20 + Strength** (melee) or **Dexterity** (ranged or finesse) + **Proficiency Bonus** (if proficient) against the target's **Defense (AC)**.
- **Natural 20 (Critical Hit):** Always hits; roll all damage dice twice and add modifiers once.
- **Natural 1:** Always misses; in perilous terrain the GM may rule your footing slips or a bowstring frays.

**Defense (AC)** is 10 + Dexterity (unarmoured), or your armour's base value (+ Dexterity as allowed), plus +2 with a shield.

### Battlefield Tactics
- **Opportunity Attacks:** Leaving a hostile creature's melee reach without using *Disengage* lets it spend its Reaction to make one melee attack against you.
- **Cover:** **Half Cover** (+2 Defense and Dexterity saves behind low walls, crates, or allies); **Three-Quarters Cover** (+5 Defense and Dexterity saves behind arrow slits or thick pillars).
- **Flanking (Optional GM Rule):** When two allies stand on opposite sides of an enemy and neither is incapacitated, both gain **+2 to melee attack rolls** against it.
- **Grapple & Shove:** Replace one melee attack with a **Strength (Athletics)** contest against the target's Athletics or Acrobatics. *Grapple* reduces its speed to 0; *Shove* knocks it **Prone** or pushes it 5 feet away.
- **Two-Weapon Fighting:** When you attack with a **Light** melee weapon in one hand, you may use your **Bonus Action** to attack with a different Light melee weapon in your other hand (do not add your ability modifier to the off-hand damage unless a class feature says so).

In Maelstrom VTT, target a token (**Ctrl+click**) and click your weapon or spell card: attacks, saves, Defense checks, and damage roll and apply automatically.`,
                "images/rules-fighting.webp",
                "Fighting",
              ),
            },
            {
              name: "Conditions",
              keywords: "conditions blinded charmed deafened frightened grappled incapacitated paralyzed petrified poisoned prone restrained stunned unconscious",
              text: `Conditions alter what a creature can do until cured or ended:

- **Blinded:** Automatically fails sight checks. Attack rolls against it have Advantage; its own attack rolls have Disadvantage. (Everyone in total darkness is Blinded.)
- **Charmed:** Cannot attack or target the charmer with harmful abilities. The charmer has Advantage on social checks against it.
- **Deafened:** Automatically fails hearing checks.
- **Frightened:** Disadvantage on ability checks and attack rolls while the source of fear is in line of sight. Cannot willingly move closer to the source.
- **Grappled:** Speed becomes 0. Ends if the grappler is incapacitated or forced out of reach.
- **Incapacitated:** Cannot take Actions, Bonus Actions, or Reactions.
- **Paralyzed:** Incapacitated, cannot move or speak, automatically fails Strength and Dexterity saves. Attacks against it have Advantage, and any hit from within 5 feet is a **Critical Hit**.
- **Poisoned:** Disadvantage on attack rolls and ability checks.
- **Prone:** May only crawl (half speed) or spend half its movement to stand up. Disadvantage on its attack rolls. Melee attacks from within 5 feet against it have Advantage; ranged attacks beyond 5 feet have Disadvantage.
- **Restrained:** Speed becomes 0; attacks against it have Advantage; its own attacks and Dexterity saves have Disadvantage.
- **Stunned:** Incapacitated, cannot move, speaks falteringly, automatically fails Strength and Dexterity saves, and attacks against it have Advantage.
- **Unconscious:** Incapacitated, drops held items, falls Prone, unaware of surroundings, fails Strength and Dexterity saves, attacks against it have Advantage, and hits from within 5 feet are **Critical Hits**.`,
            },
            {
              name: "Dying and Scars",
              keywords: "dying death zero health stabilize scar bleeding",
              blocks: pictured(
                `At **0 Health**, a player character drops **Unconscious** and is **Dying**.

- **Bleeding Out:** At the start of each of your turns while Dying, you **lose 1 Health** (moving into negative numbers: -1, -2, -3...).
- **Steadying the Fallen:** An adjacent ally may spend an Action to steady you with a **Wisdom (Medicine) check (DC 12)** — or automatically without a roll using a **Healer's Satchel**. A steadied character stops losing Health and stays unconscious until healed.
- **Back from the Brink:** Any magical healing or potion brings a Dying character back from 0 (count healed Health upward from 0, not from negative HP). Standing back up after hitting 0 Health grants **1 Dread** (the brush with the grave leaves its mark).
- **Death:** A character dies outright when their Health reaches **minus their maximum Health** (or from a single massive blow that takes them there). Monsters die at 0 Health.
- **Lingering Scars (Optional Gritty Rule):** Whenever a character drops to 0 Health and survives, the GM may have them roll on the **Lingering Injuries Table** in the *Game Master's Guide* (a facial scar, cracked ribs, ruined eye, or stiff knee until tended by a master healer).

In Maelstrom VTT, a dying character's combat tracker row shows a **Steady** button so an ally can roll Medicine with one click.`,
                "images/rules-dying.webp",
                "Dying",
              ),
            },
            {
              name: "Spells and Circles (1-6)",
              keywords: "spells magic slots circle concentration ritual upcasting",
              blocks: pictured(
                `Magic in *Descending Darkness* is potent, costly, and noticed by things in the dark.

### Who Casts What
- **Full Casters** (*Cleric, Druid, Wizard, Sorcerer, Bard, Warlock, Necromancer*) cast from **Level 1**, reaching **Circle 6** at Level 11.
- **Half Casters** (*Paladin, Ranger*) begin casting at **Level 2**, reaching **Circle 3** at Level 9.

| Level | Full Caster Slots (C1 / C2 / C3 / C4 / C5 / C6) | Half Caster Slots (C1 / C2 / C3) |
|---|---|---|
| 1 | 2 / — / — / — / — / — | — |
| 2 | 3 / — / — / — / — / — | 2 / — / — |
| 3 | 4 / 2 / — / — / — / — | 3 / — / — |
| 4 | 4 / 3 / — / — / — / — | 3 / — / — |
| 5 | 4 / 3 / 2 / — / — / — | 4 / 2 / — |
| 6 | 4 / 3 / 3 / — / — / — | 4 / 2 / — |
| 7 | 4 / 3 / 3 / 1 / — / — | 4 / 3 / — |
| 8 | 4 / 3 / 3 / 2 / — / — | 4 / 3 / — |
| 9 | 4 / 3 / 3 / 3 / 1 / — | 4 / 3 / 2 |
| 10 | 4 / 3 / 3 / 3 / 2 / — | 4 / 3 / 2 |
| 11 | 4 / 3 / 3 / 3 / 2 / 1 | 4 / 3 / 3 |
| 12 | 4 / 3 / 3 / 3 / 2 / 1 | 4 / 3 / 3 |

### Casting Rules
- **Spell Save DC:** 8 + Proficiency Bonus + Casting Ability Modifier.
- **Spell Attack Bonus:** Proficiency Bonus + Casting Ability Modifier.
- **Concentration:** You can concentrate on only **one** spell at a time. Taking damage requires a **Constitution saving throw** (DC 10 or half the damage taken, whichever is higher) to hold the spell.
- **Upcasting:** Casting a spell using a higher-circle slot often increases its damage, healing, or targets as described in the spell.
- **Light & Noise:** Magic does not light the dark unless the spell says so, and loud or brilliant spells draw wandering creatures.`,
                "images/rules-spells.webp",
                "Spells",
              ),
            },
          ],
        },
      ],
    },
    {
      name: "Credits",
      sections: [
        {
          name: "About This Book",
          pages: [
            {
              name: "Credits and License",
              keywords: "license credits author",
              text: `**Descending Darkness** is an original tabletop roleplaying game created by **The Kraken** for **Maelstrom VTT**. Its setting, lore, races, classes, professions, spells, creatures, and adventures are original works owned by The Kraken and distributed with Maelstrom VTT.

Its core d20 mechanics sit in the tradition of classic fantasy roleplaying games. Portions of those mechanics are informed by the **System Reference Document 5.1** by Wizards of the Coast LLC, available at dndbeyond.com/srd and licensed under the **Creative Commons Attribution 4.0 International License** (creativecommons.org/licenses/by/4.0). No copyrighted text of that document is reproduced here. *Descending Darkness* is not affiliated with or endorsed by Wizards of the Coast.`,
            },
          ],
        },
      ],
    },
  ],
};
