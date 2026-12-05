// Tutorial Adventure: The Empty Watchtower — designed to live inside the
// Descending Darkness Game Master's Guide as a playable, step-by-step teaching
// adventure. Every scene teaches one core ruleset pillar (plus Maelstrom VTT
// workflow) to the GM first, and shows the GM how to introduce it to players
// naturally at the table.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handout, ids, imageRecord, link, md, pictured, rich, slug } from "../lib/fg.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const GMG = "Descending Darkness Game Master's Guide";
const BESTIARY = "Descending Darkness Bestiary";
const MAPS_SET = new Set(["watchtower-yard", "watchtower-upper", "watchtower-crypt"]);

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const linkHtml = (links = []) =>
  links.length
    ? `<linklist>${links
        .map(([cls, prefix, label, target]) => `<link class="${esc(cls)}" recordname="${esc(target)}">${prefix ? `<b>${esc(prefix)}: </b>` : ""}${esc(label)}</link>`)
        .join("")}</linklist>`
    : "";

const imgLink = (label, name) => ["imagewindow", label, name, `image.${slug(name)}@${GMG}`];
const batLink = (name) => ["battle", "Encounter", name, `battle.${slug(name)}@${GMG}`];
const itemLink = (name) => ["item", "Treasure", name, `item.${slug(name)}@${GMG}`];
const npcLink = (name) => ["npc", "Creature", name, `npc.${slug(name)}@${BESTIARY}`];

function tutorialRich(text, links = []) {
  const parts = String(text)
    .trim()
    .split(/\n\s*\n/)
    .map((block) => {
      const lines = block.split("\n").map((l) => l.trim());
      if (lines.every((l) => l.startsWith("> "))) {
        const body = lines
          .map((l) => esc(l.slice(2)).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\*(.+?)\*/g, "<i>$1</i>"))
          .join(" ");
        return `<frame>${body}</frame>`;
      }
      return md(block).__rich;
    });
  if (links.length) parts.push(linkHtml(links));
  return rich(parts.join(""));
}

const MAP_AMBIENT = {
  "watchtower-yard": { on: "on", ambientcolor: "#ff485268" },
};
const mapRecord = (name, file) => {
  const walls = JSON.parse(fs.readFileSync(path.join(here, "maps", `${file}-studio.walls.json`), "utf8"));
  return imageRecord({ name, file: `images/${file}.webp`, width: walls.width, height: walls.height, grid: walls.grid, walls: walls.walls, category: "Tutorial: The Empty Watchtower", lighting: true, ambient: MAP_AMBIENT[file] ?? null });
};

const battleRecord = (name, foes) => ({
  name,
  npclist: ids(foes.map(([creature, count]) => ({ name: creature, count, faction: "foe", isidentified: 1, link: link("npc", `npc.${slug(creature)}@${BESTIARY}`) }))),
  __category: "Tutorial: The Empty Watchtower",
});

export const TUTORIAL_IMAGES = [
  mapRecord("The Watchtower Yard", "watchtower-yard"),
  mapRecord("The Watchtower Upper Floor", "watchtower-upper"),
  mapRecord("The Crypt of the Watch", "watchtower-crypt"),
  handout("Hollowmere and the Ridge", "handout-hollowmere", "Tutorial: The Empty Watchtower"),
  handout("Aldous's Journal", "handout-journal", "Tutorial: The Empty Watchtower"),
  handout("Warden Saranth", "handout-warden", "Tutorial: The Empty Watchtower"),
];

export const TUTORIAL_BATTLES = [
  battleRecord("Ash Wolves on the Ridge Road", [["Ash Wolf", 3]]),
  battleRecord("Barrow Rats in the Storeroom", [["Barrow Rats", 1]]),
  battleRecord("Gloomcrawler on the Stair", [["Gloomcrawler", 1]]),
  battleRecord("The Grave Hound", [["Grave Hound", 1]]),
  battleRecord("The Watch in the Crypt", [["Bone Sentinel", 4]]),
  battleRecord("Warden Saranth", [["Warden Saranth", 1]]),
];

export const TUTORIAL_PICTURES = Object.fromEntries(
  ["cover-watchtower", "watchtower-yard", "watchtower-upper", "watchtower-crypt", "handout-hollowmere", "handout-journal", "handout-warden"].map((file) => [
    `images/${file}.webp`,
    MAPS_SET.has(file) ? path.join(here, "maps", `${file}-studio.webp`) : path.join(here, "art", `${file}.webp`),
  ]),
);

const LESSONS = [
  {
    name: "00 How to Run This Tutorial",
    section: "GM Briefing",
    image: "images/cover-watchtower.webp",
    caption: "The Empty Watchtower — Tutorial Adventure",
    keywords: "tutorial setup prep torch timer how to run gm guide",
    links: [imgLink("Handout", "Hollowmere and the Ridge"), imgLink("Map", "The Watchtower Yard"), npcLink("Warden Saranth")],
    text: `*"Do not dump forty pages of rules on your players before they throw their first die. Put a torch in their hand, show them a dark ridge, and teach each rule at the exact moment it matters."*

**The Empty Watchtower** is a complete, playable **10-lesson tutorial adventure** for **3 to 5 Level 1 characters** (2 to 3 sessions, bringing the party to **Level 2**). Every scene introduces **one core pillar of Descending Darkness** to you as the Game Master — and gives you a short **"Teach Your Players"** script so your table learns organically while playing.

### The 10-Lesson Learning Curve
1. **Lesson 1 (Hollowmere):** Core d20 Checks, Difficulty Classes (DC), Equipment, Light Supply, and starting the **Torch Timer**.
2. **Lesson 2 (The Ridge Road):** Monster **Reaction (2d6)**, **Initiative & Combat**, **Morale (2d6)**, and your first **Dread** save.
3. **Lesson 3 (The Yard & Stone Door):** **10-Minute Exploration Turns**, **Dynamic Lighting & Vision** (nobody sees in total dark!), **Helping / Advantage**, and rewarding clever play without rolls.
4. **Lesson 4 (The Hall):** Reading clues, **Short Rests (Recovery Dice)** vs. **Safe Rests**, and making camp by firelight.
5. **Lesson 5 (The Storeroom):** **Swarms**, fire/oil tactics, salvaging loot, and **Encumbrance**.
6. **Lesson 6 (The Stair Room):** **Telegraphed Traps**, bypassing hazards with gear, **Ambush**, and **Conditions (Poisoned)**.
7. **Lesson 7 (The Upper Floor & Beacon):** **How Magic & Spell Cards Work** (Cantrips, Circles, Concentration), **Dying at 0 Health** (bleeding -1/turn & **Steadying**), and interactive map objectives.
8. **Lesson 8 (The Crypt of the Watch):** **Damage Vulnerabilities** (bludgeoning vs. bone), **Faith & Social Climax** (*Orven's oath* & *Auneth's peace*), secret doors, and **Magic Items**.
9. **Lesson 9 (Aftermath & Level 2):** Awarding **XP (including 1 XP per gold crown)**, **Levelling Up**, **Professions & Carousing**, and launching across **The Western Reach of Annweryn**.

### 60-Second Table Setup in Maelstrom VTT
- Activate the three **Core Rules** books (**Player's Handbook**, **Game Master's Guide**, **Bestiary**) under **Modules**, and ensure **Player's Handbook** is checked for **Players**.
- Have players build Level 1 characters in **Characters → New character** (the Character Wizard handles Race adjustments, allowed Classes, starting kits, and spells automatically).
- **Torches work automatically:** You don't need to toggle any timer beforehand — the moment any player lights a torch (or you drag a **Torch** effect onto their token), Maelstrom consumes one torch from their pack and starts tracking that specific flame independently in the top bar.

### The Backstory (GM Eyes Only)
Above the village of **Hollowmere** (on the western ridge overlooking **The Barrowfields**, half a day north of **Auneth's Ford**) stands an Old Kingdom border watchtower. For thirty winters **Brother Aldous**, an ageing priest of **Auneth Below the Ford**, lit its beacon basket every dusk. Three nights ago, the fire went dark and howling began on the ridge.

Sorting damp muster rolls, Aldous learned the tower's last commander — **Warden Saranth** — was buried below wearing his sworn oath-ring, having vowed before **Orven of the Last Word** to hold the tower *until relieved*. When Aldous opened the crypt to speak a funeral story and lay him to rest, Saranth and his four sentinels rose still on watch. Aldous fled upstairs and died of wounds and terror; Saranth's **Grave Hound** now guards the unlit beacon.`,
  },
  {
    name: "01 Hollowmere — Checks, Supply & Torch Timer",
    section: "Part I: Out Into the Dark",
    image: "images/handout-hollowmere.webp",
    caption: "Hollowmere and the Ridge",
    keywords: "lesson 1 checks dc advantage light torch timer hollowmere",
    links: [imgLink("Handout", "Hollowmere and the Ridge")],
    text: `### GM Tutorial — What This Scene Teaches
- **The Core Roll (d20 + Ability + Proficiency vs. DC):** Start with one low-stakes social check so every player learns how to click a skill on their sheet before steel is drawn.
- **Light & Supply Bookkeeping:** Before leaving safety, make torches and oil feel real. Have players check their **Inventory** tab right now so they see how many torches they actually carry.
- **Maelstrom VTT Tip:** Click the share icon on **Hollowmere and the Ridge** below to pop the painting onto every player's screen, then click the **Read Aloud** button on the framed box to send the opening scene to chat.

> Hollowmere is a village of thirty mossy roofs huddled around a muddy green, with the black ridge and its dark watchtower brooding above it. The reeve, a tired woman called Mother Hesk, meets you beside the stone well with a shawl pulled tight against the drizzle. "Aldous lit that fire every night for thirty years," she says. "Three nights now, nothing. And the dogs won't stop howling."

### Running the Scene
Mother Hesk offers **40 gc** and the village's gratitude for relighting the beacon and learning what became of Brother Aldous. If a player haggles, call for a **Persuasion check (DC 12)** — success earns **20 gc more** or a sturdy pack-mule.

- **Teach Your Players (Checks & Helping):** Tell the speaker: *"Open your sheet's Skills tab, set DC 12, and click Persuasion. If another player backs up your argument, they can Help to give you Advantage — roll 2d20 and keep the higher!"*

**What the villagers know** (give out one rumour per player who asks around the green — no roll required for simple conversation):

- Aldous kept to himself and spent all winter poring over *"old soldiers' letters"* up in the tower.
- A shepherd spotted grey **Ash Wolves** prowling the ridge road two nights ago, ribs showing through their fur.
- The tower is far older than Hollowmere — *"soldiers built it for a king of Annweryn nobody remembers."*
- Old Tam, nursing sour ale by the stove, swears a sworn knight lies buried beneath the tower's cellar, *"waiting for somebody to take his shift."*

### Before They Leave Town (The Torch Check)
Ask every player aloud: *"Who is carrying the light, and how many pine torches or oil flasks do you have?"* Explain that in **Descending Darkness**, **nobody sees in total darkness** — Dwarves have *Deep-Sight 60 ft* in dim light and Elves have *Far-Sight* in clear light, yet everyone stands blind when the last flame dies. When dusk falls on the ridge, have the torchbearer click **Light a torch** in their **Inventory** (or drag the **Torch** effect onto their token) — Maelstrom immediately consumes 1 torch from their pack and starts tracking their flame (**60:00**) in the top bar. If another player lights a second torch later, Maelstrom tracks both flames independently!`,
  },
  {
    name: "02 The Ridge Road — Reaction, Combat, Morale & Dread",
    section: "Part I: Out Into the Dark",
    keywords: "lesson 2 reaction morale combat initiative dread ash wolves",
    links: [batLink("Ash Wolves on the Ridge Road"), npcLink("Ash Wolf")],
    text: `### GM Tutorial — What This Scene Teaches
- **Monster Reaction (2d6) & Avoiding Fights:** Teach players early that charging blindly isn't the only answer. The **Three Ash Wolves** stalking the burned pinewoods are starving, not suicidal.
- **Basic Combat & Initiative:** If steel is drawn, this is the table's first clean skirmish — simple stats (**Defense 13**, **Health 11**), one special trait (*Pack Hunter* grants Advantage beside an ally), and one save (*Strength DC 11* or knocked Prone).
- **Morale (2d6):** When **two wolves fall**, roll Morale (or have the third bolt automatically!) so players immediately see that living foes flee to survive.
- **First Dread Save:** Hearing the Grave Hound introduces the **6-mark Dread track** safely before the real fight begins.
- **Maelstrom VTT Tip:** Click **Encounter: Ash Wolves on the Ridge Road** below to drop all three onto the **Combat Tracker**, then press **Roll all** for Initiative. Show players how to **Ctrl+click** a wolf token to target it before clicking a weapon on their sheet!

### Running the Road Ambush
An hour up the blackened ridge track, the party notices pale yellow eyes pacing parallel through the charred trunks.

- **Non-Violent Solution:** If a player tosses a day's rations down the slope and succeeds on **Animal Handling (DC 12)**, the starving pack snaps up the meat and melts back into the pines. Award full encounter XP!
- **If They Fight:** Teach your players the turn rhythm: *"Move up to your speed, take one Action (Attack, Cast a Spell, Dash, Dodge, Help, or Hide). Roll d20 + Strength (or Dexterity for finesse/ranged) + Proficiency against Defense 13. Natural 20 doubles your damage dice!"*
- **Morale Break:** The moment two wolves drop, the third tucks its tail and flees into the burned timber. Tell your players: *"Monsters in Annweryn have Morale — breaking a foe's nerve wins the fight just as cleanly as killing them."*

### Reaching the Tower (First Dread Save)
When the track opens beneath the ruined curtain wall, click **Read Aloud**:

> The watchtower stands square and black against the low clouds, its curtain wall collapsed into mossy rubble on the west side. At its parapet, where the great iron beacon basket should be blazing orange, there is nothing — no smoke, no spark, only cold iron. Somewhere inside the stone, a hound is barking: a deep, hoarse, rhythmic sound that never pauses for breath.

Call for a **Wisdom saving throw (DC 10)** from every character. On a failure, have them click the **1st mark on their Dread track** on the Main sheet tab.
- **Teach Your Players (Dread):** Explain briefly: *"At 3 Dread you become **Shaken** (Disadvantage on Wisdom checks and saves). At 6 Dread, something snaps and you **Break**. Warm fires, Safe Rests, Bards, Clerics, and Paladins push Dread back."*`,
  },
  {
    name: "03 The Yard & Door — Exploration Turns, Vision & Helping",
    section: "Part II: Inside the Watchtower",
    image: "images/watchtower-yard.webp",
    caption: "The Watchtower Yard",
    keywords: "lesson 3 exploration turn vision lighting doors helping badge",
    links: [imgLink("Map", "The Watchtower Yard")],
    text: `### GM Tutorial — What This Scene Teaches
- **Dynamic Lighting & Vision:** Click **Map: The Watchtower Yard** below and place the party's tokens in the muddy road outside the broken west wall. Notice how the stone walls cast real shadows! Remind players: Dwarves stretch dim torchlight to 60 ft (*Deep-Sight*) and sense suspect stonework (*Depth-Sense*), while Elves spot far details in moonlight (*Far-Sight*).
- **The 10-Minute Exploration Turn:** Searching the yard, examining the well, and prying open the door each take **1 Exploration Turn (10 minutes)** — explain how the **Torch Timer** in the top bar tracks their precious burning time.
- **Helping & Tools Grant Advantage:** Let players solve physical obstacles creatively before touching dice.
- **No Roll Needed for Smart Exploration:** If a player explicitly says *"I walk around the outside of the east wall to check for side entrances or bodies,"* simply give them the **Badge of the Watch** without gating a crucial clue behind a Perception roll!

> A wind-scoured courtyard enclosed by broken masonry. A dry stone well sits near the centre beside a tilted supply cart, and the tower's single doorway is sealed by a heavy slab of grey slate hung on rusted iron pins.

### Running the Yard
- **The Jammed Stone Door:** Requires **Strength (DC 12)** to heave open. If a character uses a **Crowbar** or a second character **Helps**, grant **Advantage**. Warn them before rolling: *"Failing doesn't stop you forever — it costs an exploration turn and makes a grinding scrape that echoes through the whole tower!"* (Show players how clicking a **blue door marker** on the map swings it open once forced.)
- **The Well:** Deep, dry, smelling of rot; a dead mule and Aldous's oak bucket rest 40 feet down.
- **The Supply Cart (West Wall):** Spoiled turnips and wet flour sent up from Hollowmere before the fire died.
- **The Fallen Watchman (Behind East Wall):** Half-buried in wet nettles lies a skeleton in a rotten Old Kingdom coat clutching a tarnished tin **Badge of the Watch** (a flaming tower). Emphasize its importance when found — showing this badge in the crypt below stops the Bone Sentinels from attacking!`,
  },
  {
    name: "04 The Hall — Investigation, Short Rests & Safe Rests",
    section: "Part II: Inside the Watchtower",
    keywords: "lesson 4 investigation short rest recovery dice safe rest brazier",
    links: [imgLink("Map", "The Watchtower Yard")],
    text: `### GM Tutorial — What This Scene Teaches
- **Reading Clues & Picking Skills:** Let players choose *which* skill fits their character (**Medicine** to judge the age/severity of blood, or **Investigation** to trace the stagger pattern).
- **Short Rests vs. Safe Rests:** This room is the perfect spot to explain *Descending Darkness*'s gritty recovery rules — especially why **you do not snap back to full Health overnight in a damp ruin**.

> A long, cold guard-hall furnished with a scarred trestle table, overturned benches, and a dead iron brazier in the far corner. A dark smear of dried blood drags across the flagstones toward the stair doorway.

### Running the Hall
- **The Blood Trail:** A **Medicine or Investigation check (DC 12)** reveals Brother Aldous staggered out of the north storeroom three days ago, collapsed once beside the table, and dragged himself toward the spiral stairs.
- **The Table:** Holds a cracked tallow lamp, a bowl of mouldy porridge, and a scrap of paper pinned under the rim: *"Fed the hound. It is not a hound. Auneth forgive me. — A."*
- **The Cold Brazier:** Stacked with dry ash-wood and pitch. Lighting it sheds 20 feet of steady warm bright light for hours without burning any player torches.
- **Teach Your Players (Resting):** If anyone took a wolf bite on the road, pause and teach both rests:
  - **Short Rest (1 Exploration Turn / 10 min):** Spend **Recovery Dice** (equal to your level, using your class Hit Die + Constitution modifier) to patch wounds on the spot.
  - **Safe Rest (8 hours):** Needs shelter, warmth (this lit brazier once the hound upstairs is dealt with!), **1 ration, 1 waterskin, and a bedroll**. Restores **half your max Health**, half your Recovery Dice, all spell slots, and **-1 Dread**.`,
  },
  {
    name: "05 The Storeroom — Swarms, Fire/Oil & Encumbrance",
    section: "Part II: Inside the Watchtower",
    keywords: "lesson 5 swarms fire oil salvage encumbrance barrow rats",
    links: [batLink("Barrow Rats in the Storeroom"), npcLink("Barrow Rats"), imgLink("Map", "The Watchtower Yard")],
    text: `### GM Tutorial — What This Scene Teaches
- **Swarms & Damage Resistance:** **Barrow Rats** have resistance to bludgeoning, piercing, and slashing — teaching players that hitting a swarm with swords is inefficient, whereas swinging a **lit torch**, splashing **lamp oil / Alchemist's Fire**, or casting an area spell (*Burning Fan*, *Thunder Clap*) tears right through them!
- **Inventory & Encumbrance:** Finding heavy useful loot (6 flasks of oil, a Chain Shirt, a Shield, a Spear) teaches players to drag items from **Items** onto their sheet and watch their **carry limit (**10 × Strength** lbs)** rather than hoarding everything blindly.
- **Telegraphing Deeper Danger:** The cold stairwell down to the crypt warns players *before* they descend unprepared.

> Barrels, broken salt-crates, and a floor dusted with fallen ceiling plaster. In the far north corner, narrow stone steps descend into a cellar darkness that breathes out air colder than winter rain.

### Running the Storeroom
The moment anyone steps near the cracked flour casks, **Barrow Rats** boil out across their boots (1 swarm; 2 swarms for 5 players).
- **Teach Your Players (Swarms):** Explain when the Fighter's first sword blow only deals half damage: *"It's a Swarm — blades only cut a few rats at a time. Fire, oil, or area spells hit the whole carpet at once! And once you drop it below half Health, its bite damage halves too."*
- **Salvageable Supplies:** Six clay flasks of **Lamp Oil** (4 hours of lantern light each — or improvised fire!), salt pork, plus a sound **Chain Shirt**, **Shield**, and **Spear** inside an old footlocker.
- **The Cold Stairs:** Anyone listening at the top step hears a faint, rhythmic metallic *clink-pace-clink* echoing up from below. Let players choose: descend into the cold dark now, or climb upstairs first to see what became of Aldous!`,
  },
  {
    name: "06 The Stair Room — Fair Traps, Ambush & Conditions",
    section: "Part II: Inside the Watchtower",
    keywords: "lesson 6 traps telegraphing ambush conditions poisoned gloomcrawler",
    links: [batLink("Gloomcrawler on the Stair"), npcLink("Gloomcrawler"), imgLink("Map", "The Watchtower Upper Floor")],
    text: `### GM Tutorial — What This Scene Teaches
- **Fair, Telegraphed Traps:** Never punish players with invisible "roll or take damage" gotchas! Describe the cracked mortar and sagging slate near the top step; reward **Perception (DC 12)** *or* clever gear use (tying a rope, tapping steps with a 10-ft pole) with automatic safe passage.
- **Surprise & Conditions (Poisoned):** The **Gloomcrawler** dropping from the ceiling webs onto the *last* climber teaches why **marching order** matters, how **Constitution saves** work, and what a **Condition** does on the Combat Tracker.

> A tight spiral stair of worn slate climbs into thick shadow. Broken mortar litters the treads, and pale, sticky webbing drapes the vaulted ceiling above.

### Running the Stair
- **The Cracked Steps:** Three steps near the upper landing are fractured. A **Perception check (DC 12)** spots them (and a Dwarf's *Depth-Sense* gives Advantage on stonework hazards!). If players rope together or step carefully along the central stone pillar, they cross safely with **no roll**. Stepping blindly requires **Dexterity (DC 12)** or a 15-foot tumble back down (**2d6 bludgeoning damage**) plus loud clattering noise.
- **The Gloomcrawler Ambush:** As the lead climber nears the top door, the black centipede drops onto the rear guard! On a Bite hit, call for a **Constitution save (DC 11)** — failure applies **Poisoned** for 1 hour.
- **Teach Your Players (Conditions):** Point to the **Poisoned** badge on the Combat Tracker: *"While Poisoned, you roll all attacks and ability checks with Disadvantage. An Antitoxin Vial, a Cleric's Restore, or waiting an hour clears it."*`,
  },
  {
    name: "07 Upper Floor & Beacon — Magic, Dying & Objectives",
    section: "Part III: Fire and Bone",
    image: "images/watchtower-upper.webp",
    caption: "The Watchtower Upper Floor",
    keywords: "lesson 7 magic spellcasting concentration dying steady grave hound beacon",
    links: [imgLink("Map", "The Watchtower Upper Floor"), imgLink("Handout", "Aldous's Journal"), batLink("The Grave Hound"), npcLink("Grave Hound")],
    text: `### GM Tutorial — What This Scene Teaches
- **How Magic Works (Cantrips, Circles, Saves & Concentration):** The **Grave Hound** (**Health 32**, **Defense 13**, **2d6+2** bite) is the first genuinely dangerous monster — encouraging casters to spend **Circle 1 spell slots** (using **Spell Cards** or the **Spells** tab), hold **Concentration** (Constitution save DC 10 or half damage when hit), and learn **Spell Save DC (8 + Prof + Casting Stat)**.
- **Dying at 0 Health & Steadying:** With a **2d6+2** bite, a Level 1 character may well hit **0 Health** here! This is the exact moment to teach *Descending Darkness*'s signature Dying rule.
- **Interactive Objectives:** Relighting the iron beacon basket isn't just flavour — it solves the climax downstairs without a TPK!

> Aldous's living chamber: a narrow straw pallet, a table piled high with damp muster rolls, and a banded oak chest. Brother Aldous himself lies curled beside the bed, grey eyes fixed open on the ceiling.

### Running the Upper Floor
- **Aldous's Body:** Seeing the dead priest forces a **Wisdom save (DC 10)** or **1 Dread**. Share the **Aldous's Journal** handout (see **10 Handout: Aldous's Journal**) so the party reads the crucial secret: *light the fire, show the badge, give Saranth his ring, tell him his watch is over.*
- **The Beacon Platform & The Grave Hound:** Outside on the rain-swept parapet, the **Grave Hound** rises from behind the pitch barrels with a **Hunting Howl** (everyone who hears it gains **1 Dread**, once per day).
- **Teach Your Players (Magic):** When a Wizard, Cleric, Bard, or Druid casts, walk them through it: *"Cantrips like Spark Lash or Sacred Ember are free forever. Circle 1 spells like Mend Wounds, Burning Fan, or Ward of Faith spend a slot that returns after a Safe Rest. Click the card or spell on your sheet with the Grave Hound targeted — Maelstrom rolls the save or attack and applies damage automatically."*
- **Teach Your Players (Dying & Steadying):** If a hero drops to **0 Health**: *"You're **Dying** — not dead! At the start of each of your turns you bleed **-1 Health** toward minus your max Health. An ally beside you can click **Steady** on your tracker row (Wisdom/Medicine DC 12, or automatic with a Healer's Satchel) to stop the bleeding — or any healing brings you straight back up from 0 with +1 Dread!"*
- **Relighting the Beacon:** Spending 1 Action with a lit torch, spark, or fire spell ignites the pitch basket in a roaring orange pillar visible across the entire valley — and felt deep inside the crypt below!`,
  },
  {
    name: "08 The Crypt — Vulnerabilities, Faith & Climax",
    section: "Part III: Fire and Bone",
    image: "images/watchtower-crypt.webp",
    caption: "The Crypt of the Watch",
    keywords: "lesson 8 vulnerability undead roleplay climax saranth watchkeeper secret door",
    links: [
      imgLink("Map", "The Crypt of the Watch"),
      imgLink("Handout", "Warden Saranth"),
      batLink("The Watch in the Crypt"),
      batLink("Warden Saranth"),
      npcLink("Warden Saranth"),
      itemLink("Watchkeeper"),
    ],
    text: `### GM Tutorial — What This Scene Teaches
- **Damage Vulnerabilities:** If a fight breaks out, **Bone Sentinels** are *Brittle* (bludgeoning damage is **doubled**!) — teaching players to swap weapons (a mace, staff, or shield-bash shatters skeletons twice as fast as a dagger).
- **Roleplay, Faith & Avoiding a Deadly Fight:** **Warden Saranth** (CR 4, **Defense 17**, **Health 75**, 2 attacks/turn) will slaughter a reckless 1st-level party. Show your players how paying attention to clues, **Annweryn's Gods** (*Orven's sworn oath* and *Auneth's rest*), and relighting the beacon turns a lethal boss into an unforgettable triumph!
- **Secret Doors & Magic Items:** Reward curiosity behind the tomb with the party's first real relic (**Watchkeeper**).

> The stairs open into a vaulted hall lined with six stone sarcophagi, every lid shoved crookedly aside. At the far end an iron-bound arch stands wide, and beyond it — bathed in the cold blue glow of twin braziers — an armoured figure paces slowly before an open coffin, bare longsword resting on his shoulder.

### Running the Climax
Share **Handout: Warden Saranth** as he halts and speaks:

> "Who comes? Give the watch-word, or give your name to the dark."

- **The Four Bone Sentinels:** Stand aside in crisp salute if any character displays the **Badge of the Watch** from the courtyard; otherwise they draw rusted blades.
- **Relieving Saranth (Social Victory):** Showing the badge, telling him truthfully that Old Annweryn has fallen (**Persuasion or Religion DC 15**; drops to **DC 12** with *Aldous's Journal*), and laying his oath-ring from the altar into his palm convinces him his oath to Orven is fulfilled. **If the beacon on the roof is already burning, no roll is required!** Click Read Aloud:

> Saranth stops pacing. Slowly he tilts his helmed face toward the cold vault ceiling, listening to the distant roar of pine and pitch overhead. "The fire," he whispers. "Relief has come at last." He lays his sword cleanly across the coffin lid, lies down inside the stone, and goes utterly still. Out in the hall, his four sentinels crumble gently to dust.

- **If They Fight:** Let them feel the danger of his two necrotic longsword strikes — and remind them fleeing up the stairs to relight the beacon is always an option!
- **The Hidden Pay-Niche:** Behind the coffin, a concealed catch (**Investigation DC 15**, or speaking the carved motto *"The watch keeps what the watch is given"*) reveals **210 gc**, a **Silver Flask of Healing Water** (2d4+2 Health), and **Watchkeeper** (+1 longsword; ignore 1 Dread once per day — drag it straight from **Items** onto a hero's sheet!).`,
  },
  {
    name: "09 Aftermath — XP, Level 2 & Beyond",
    section: "Graduation",
    keywords: "lesson 9 xp level up downtime professions carousing western reach",
    links: [itemLink("Watchkeeper"), imgLink("Map", "Map of the Western Reach (Annweryn)")],
    text: `### GM Tutorial — Wrapping Up & Teaching Advancement
Congratulations — you and your players have just learned the entire core loop of **Descending Darkness**! Use the walk back down to Hollowmere to teach three final systems:

1. **Awarding Experience (XP):** Give each survivor **150 XP** for relieving or defeating Saranth, **50 XP** for relighting the beacon, and **1 XP per gold crown** brought safely back to Hollowmere (Mother Hesk's 40–60 gc + the 210 gc pay-chest split among the party). Everyone easily crosses **250 XP** and reaches **Level 2**!
2. **Levelling Up in Maelstrom VTT:** Have each player open their sheet and advance to **Level 2**:
   - Roll their class **Hit Die** (or take average rounded up) + Constitution modifier for new Health.
   - Add Level 2 class features (*Press On, Reckless Swing, Turn the Dead, Beast-Skin, Slip Away, Smite, Pact Magic Invocations, Speak with Dust*, etc.).
   - Paladins and Rangers unlock **Circle 1 spells**!
3. **Downtime, Professions & Carousing:** Back at Hollowmere's tavern (or down the road in **Auneth's Ford** / **Three Hearths**), let players use their **Apprentice Professions** (Blacksmithing to mend notched steel, Alchemy to brew Bright-Oil, Herbalism for Bloodroot Salve) or **Carouse** (spend 25 gc/level to clear all Dread, gain bonus XP, and roll on the **Carousing Mishaps (d12)** table!).

### Launching Your Campaign Across the Western Reach
Open **Map of the Western Reach (Annweryn)** and offer your newly minted Level 2 Delvers their next horizon:
- **South to Auneth's Ford:** Carrying word of Brother Aldous's burial straight into **Session One: The Man at the Fire** (in Chapter 1 of this book!).
- **North Across the Barrowfields:** Aldous's letters name four sister watchtowers strung toward **The Toll Peaks** — and one of them has burned a cold blue beacon for eighty years with no living keeper.
- **East to Varn's Anvil or South into Rusk's Wood:** Iron Guild contracts in the Murkling-infested deep shafts, or rumours of stolen pre-division books waiting inside **Lamless Abbey**.`,
  },
  {
    name: "10 Handout: Aldous's Journal",
    section: "Handouts",
    image: "images/handout-journal.webp",
    caption: "Aldous's Journal",
    keywords: "handout aldous journal saranth clue",
    links: [imgLink("Handout", "Aldous's Journal"), imgLink("Handout", "Warden Saranth")],
    text: `*Share the picture **Aldous's Journal** with your players and click **Read Aloud** on each journal entry when they search Brother Aldous's table on the upper floor.*

> **Day 3.** The muster roll names him: Saranth, Warden of the Watch, buried below with his ring, sworn before Orven "until relieved". Relieved by whom? The kingdom that built this tower broke before my grandfather's grandfather drew breath. He is still waiting.

> **Day 5.** I have found the stair beneath the storeroom. The cold rising from the flagstones is wrong — colder than any winter cellar. Tomorrow I will take my pebble and lamp down to speak his name and pray him across Auneth's ford.

> **Day 6.** Auneth forgive me. He rose from his stone bed and asked me for the watch-word, and I had no word. He asked who relieves him, and I had no answer. His dog — it is not a living dog — followed me up the spiral stairs.

> **Day 7.** I cannot reach the beacon basket. My hands will not stop shaking. If anyone finds these pages: he is not a monster, he is a soldier. Light the fire on the roof. Show him the badge of the watch. Place his ring in his hand. Tell him the truth — his watch is over.`,
  },
];

export const TUTORIAL_CHAPTER = {
  name: "Tutorial Adventure: The Empty Watchtower",
  sections: [...new Set(LESSONS.map((l) => l.section))].map((sectionName) => ({
    name: sectionName,
    pages: LESSONS.filter((l) => l.section === sectionName).map((l) => {
      const body = tutorialRich(l.text, l.links);
      return l.image
        ? { name: l.name, keywords: l.keywords, blocks: pictured(body, l.image, l.caption ?? l.name) }
        : { name: l.name, keywords: l.keywords, text: body };
    }),
  })),
};
