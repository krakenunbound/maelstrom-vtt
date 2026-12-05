// The Empty Watchtower: Descending Darkness's starter adventure in the Western Reach
// of Annweryn (on the ridge overlooking the Barrowfields), for 3-5 characters of
// 1st level. Ships both as a full illustrated Book (with embedded maps, handouts,
// read-aloud boxes, and clickable map/handout/encounter/item links) AND as Story,
// Encounter, Map, Handout, and Item records.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handout, ids, imageRecord, link, md, pictured, rich, slug } from "../lib/fg.mjs";
import { AUTHOR, RULESET } from "./players-handbook.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const BESTIARY = "Descending Darkness Bestiary";
const MODULE = "The Empty Watchtower";

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Build rich FG formattedtext from markdown + optional read-aloud boxes + clickable record links.
// linkSpec: [kind, label, recordname] where kind is "imagewindow" | "battle" | "item" | "npc"
const linkHtml = (links = []) =>
  links.length
    ? `<linklist>${links
        .map(([cls, prefix, label, target]) => `<link class="${esc(cls)}" recordname="${esc(target)}">${prefix ? `<b>${esc(prefix)}: </b>` : ""}${esc(label)}</link>`)
        .join("")}</linklist>`
    : "";

const imgLink = (label, name) => ["imagewindow", label, name, `image.${slug(name)}@${MODULE}`];
const batLink = (name) => ["battle", "Encounter", name, `battle.${slug(name)}@${MODULE}`];
const itemLink = (name) => ["item", "Treasure", name, `item.${slug(name)}@${MODULE}`];
const npcLink = (name) => ["npc", "Creature", name, `npc.${slug(name)}@${BESTIARY}`];

// Turns markdown blocks into FG rich text, supporting "> read-aloud" quote blocks as <frame>
// read-aloud boxes and appending a clickable <linklist> when links are provided.
function entryRich(text, links = []) {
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

const battle = (name, foes, category = "Encounters") => ({
  name,
  npclist: ids(foes.map(([creature, count]) => ({ name: creature, count, faction: "foe", isidentified: 1, link: link("npc", `npc.${slug(creature)}@${BESTIARY}`) }))),
  __category: category,
});

const MAPS = new Set(["watchtower-yard", "watchtower-upper", "watchtower-crypt"]);
const MAP_AMBIENT = {
  // Moonlit dusk in the courtyard (darkness ~0.68): torches carve bright golden pools across the shadows.
  "watchtower-yard": { on: "on", ambientcolor: "#ff485268" },
  // Dark unlit stone tower interior & pitch-black underground crypt (darkness 1.0).
};
const map = (name, file) => {
  const walls = JSON.parse(fs.readFileSync(path.join(here, "maps", `${file}-studio.walls.json`), "utf8"));
  return imageRecord({ name, file: `images/${file}.webp`, width: walls.width, height: walls.height, grid: walls.grid, walls: walls.walls, category: "Maps", lighting: true, ambient: MAP_AMBIENT[file] ?? null });
};

// Unified chapter/scene definitions — generate BOTH Story records (gm.encounter)
// AND full illustrated Book pages (reference) with embedded art & clickable links!
const SCENES = [
  {
    name: "00 About This Adventure",
    section: "Introduction",
    image: "images/cover-watchtower.webp",
    caption: "The Empty Watchtower",
    keywords: "overview introduction hollowmere saranth aldous",
    links: [imgLink("Handout", "Hollowmere and the Ridge"), imgLink("Map", "The Watchtower Yard"), npcLink("Warden Saranth")],
    text: `**The Empty Watchtower** is a first adventure for *Descending Darkness*, set on the rain-slicked western ridge overlooking **The Barrowfields** in **The Western Reach of Annweryn**, half a day's walk north of **Auneth's Ford**. Written for three to five 1st-level characters (two to three sessions; most parties reach 2nd level), it teaches the heart of the game: torches burn down, the dark is listening, oaths outlive kings, and not every fight should be settled with steel.

**What has happened.** Above the village of **Hollowmere** stands an old border watchtower whose iron beacon basket once warned the valley of raiders. For thirty quiet winters only **Brother Aldous**, an ageing priest of **Auneth Below the Ford**, tended the tower, lighting its pitch-fire every dusk out of stubborn habit. Three nights ago the beacon stayed dark. Since then the village dogs will not stop howling up at the black ridge.

Aldous had been sorting the tower's damp muster rolls when he discovered that its last commander, **Warden Saranth**, was buried in the crypt beneath the storeroom wearing his sworn oath-ring — having vowed before **Orven of the Last Word** to hold the tower *until relieved*. No relief ever came; the kingdom of Old Annweryn broke and forgot the ridge. Aldous carried his lamp down into the crypt to speak a funeral story over Saranth's stones and lay him to rest. Instead, opening the vault woke the Warden — still holding his post — and every dead soldier buried beside him. Aldous stumbled back upstairs and died beside his bed of wounds and terror; Saranth's **Grave Hound** now claims the beacon platform.

**What the characters can do.** Fight their way down and shatter Saranth (dangerous: he rises again at dusk unless his oath-ring is taken or his bones burned), or **relieve him**: relight the great beacon above, place his oath-ring in his gauntleted hand, and speak the truth aloud that his watch is over. Aldous's last journal pages explain how.`,
  },
  {
    name: "01 Hollowmere",
    section: "The Road Up",
    image: "images/handout-hollowmere.webp",
    caption: "Hollowmere and the Ridge",
    keywords: "hollowmere mother hesk rumours hook",
    links: [imgLink("Handout", "Hollowmere and the Ridge")],
    text: `> Hollowmere is a village of thirty mossy roofs huddled around a muddy green, with the black ridge and its dark watchtower brooding above it. The reeve, a tired woman called Mother Hesk, meets you beside the stone well with a shawl pulled tight against the drizzle. "Aldous lit that fire every night for thirty years," she says. "Three nights now, nothing. And the dogs won't stop howling."

Mother Hesk offers **40 gc** and the village's thanks for relighting the beacon and finding out what became of Aldous. A **Persuasion check (DC 12)** gets 20 gc more, or a sturdy pack-mule for the ridge road.

**What the villagers know** (one rumour each for asking around the green or the taproom):

- Aldous kept to himself and spent the whole winter reading *"old soldiers' letters"* up in the tower.
- A shepherd saw grey **Ash Wolves** prowling the ridge track two nights ago, ribs showing through their pelts.
- The tower is far older than Hollowmere — *"soldiers built it for a king of Annweryn nobody remembers."*
- Old Tam, nursing sour ale by the stove, swears his grandmother told him a sworn knight is buried beneath the tower's cellar, *"waiting for somebody to take his shift."*

Before they set out, ask each player what their character carries for light and how many pine torches they packed. When dusk falls on the ridge and someone lights a torch (via **Inventory → Light a torch**, dragging a **Torch** effect onto their token, or choosing **Torch** on their token), Maelstrom consumes it from their pack and tracks each lit flame automatically!`,
  },
  {
    name: "02 The Ridge Road",
    section: "The Road Up",
    keywords: "ridge road wolves howl dread",
    links: [batLink("Ash Wolves on the Ridge Road"), npcLink("Ash Wolf")],
    text: `The ridge track climbs for an hour through charred pinewoods blackened by an old brushfire. **Three Ash Wolves** have followed the copper scent of Aldous's death up the hill and now stalk the road; they shadow the party through the grey trunks and strike where the track narrows beside the tower's tumbled outer wall.

Wolves that lose two of their pack break morale and bolt into the trees. A character who tosses them food (a day's rations) and passes an **Animal Handling check (DC 12)** buys safe passage without bloodshed.

When the party rounds the last bend and sees the tower looming through the drizzle, read aloud:

> The watchtower stands square and black against the low clouds, its curtain wall collapsed into mossy rubble on the west side. At its parapet, where the great iron beacon basket should be blazing orange, there is nothing — no smoke, no spark, only cold iron. Somewhere inside the stone, a hound is barking: a deep, hoarse, rhythmic sound that never pauses for breath.

Hearing the Grave Hound's voice gives each adventurer **1 Dread** unless they pass a **Wisdom save (DC 10)**.`,
  },
  {
    name: "03 The Yard and the Stone Door",
    section: "The Watchtower",
    image: "images/watchtower-yard.webp",
    caption: "The Watchtower Yard",
    keywords: "yard stone door well cart badge of the watch",
    links: [imgLink("Map", "The Watchtower Yard")],
    text: `> A wind-scoured courtyard enclosed by broken masonry. A dry stone well sits near the centre beside a tilted supply cart, and the tower's single doorway is sealed by a heavy slab of grey slate hung on rusted iron pins.

The tower's stone door is **jammed shut**: forcing it requires a **Strength check (DC 12)**, grinding loud enough that everything inside the tower hears them arrive. A crowbar or two characters heaving together grants Advantage.

- **The Well:** Deep, dry, and foul-smelling; a dead mule and Aldous's lost oak bucket lie forty feet down.
- **The Supply Cart:** Parked by the west wall under rotting oilcloth — a week's worth of spoiled turnips and damp flour sent up from Hollowmere before the beacon died.
- **The Fallen Watchman (East Wall):** Tucked behind nettles along the outer east wall lies a human skeleton in the rotted wool of an Old Kingdom uniform. Clenched inside its dry finger-bones is a tarnished tin badge stamped with a flaming tower — the **Badge of the Watch**. Saranth and his sentinels will pause and listen to whoever displays it (see **08 The Crypt of the Watch**).`,
  },
  {
    name: "04 The Hall",
    section: "The Watchtower",
    keywords: "hall brazier blood aldous note safe rest",
    links: [imgLink("Map", "The Watchtower Yard")],
    text: `> A long, cold guard-hall furnished with a scarred trestle table, overturned benches, and a dead iron brazier in the far corner. A dark smear of dried blood drags across the flagstones toward the stair doorway.

The blood is Brother Aldous's, three days old. A **Medicine or Investigation check (DC 12)** reads the trail clearly: a wounded man staggered out of the north storeroom, collapsed once beside the table, and dragged himself toward the spiral stairs.

- **The Brazier:** Still stacked with dry ash-wood and pitch kindling. Lighting it fills the hall with warm bright light (20 feet) for the rest of the day, turning the hall into a viable **Safe Rest** camp *once the Grave Hound above is dealt with*.
- **The Table:** Holds a cracked tallow lamp, a bowl of grey mouldy porridge, and a trembling scrap of paper pinned under the rim: *"Fed the hound. It is not a hound. Auneth forgive me. — A."*`,
  },
  {
    name: "05 The Storeroom",
    section: "The Watchtower",
    keywords: "storeroom barrow rats oil crypt stairs",
    links: [batLink("Barrow Rats in the Storeroom"), npcLink("Barrow Rats"), imgLink("Map", "The Watchtower Yard")],
    text: `> Barrels, broken salt-crates, and a floor dusted with fallen ceiling plaster. In the far north corner, narrow stone steps descend into a cellar darkness that breathes out air colder than winter rain.

**Barrow Rats** have swarmed up from the unsealed crypt and nested inside a cracked flour cask; they boil out the moment anyone steps past the threshold (1 swarm; 2 swarms for a party of five).

- **Supplies Worth Salvaging:** Six sealed clay flasks of **lamp oil** (invaluable for lanterns or burning bones), salt pork, and an old soldier's footlocker holding a sound **Chain Shirt**, a **Shield**, and a **Spear**.
- **The Crypt Stairs:** Lead down to **08 The Crypt of the Watch**. Any character who pauses at the top step and listens hears, very faintly beneath the wind, the slow, metallic *clink-pace-clink* of armoured boots walking back and forth.`,
  },
  {
    name: "06 The Stair Room",
    section: "The Watchtower",
    keywords: "stairs trap rubble gloomcrawler webs",
    links: [batLink("Gloomcrawler on the Stair"), npcLink("Gloomcrawler"), imgLink("Map", "The Watchtower Upper Floor")],
    text: `> A tight spiral stair of worn slate climbs into thick shadow. Broken mortar litters the treads, and pale, sticky webbing drapes the vaulted ceiling above.

- **Cracked Steps (Hazard):** Three stone treads near the upper landing have fractured cleanly through. A **Perception check (DC 12)** spots the hairline cracks before anyone puts weight on them. Crossing carelessly requires a **Dexterity check (DC 12)** — or no roll at all if the party ropes together or steps along the inner pillar. Failing plunges the climber 15 feet back to the lower room (**2d6 bludgeoning damage**) with a loud crash.
- **Ceiling Ambush:** A black, man-length **Gloomcrawler** clings motionless inside the upper webs and drops silently onto the *last* climber in line.`,
  },
  {
    name: "07 The Upper Floor and the Beacon",
    section: "The Watchtower",
    image: "images/watchtower-upper.webp",
    caption: "The Watchtower Upper Floor",
    keywords: "upper floor aldous journal beacon grave hound",
    links: [imgLink("Map", "The Watchtower Upper Floor"), imgLink("Handout", "Aldous's Journal"), batLink("The Grave Hound"), npcLink("Grave Hound")],
    text: `> Aldous's living chamber: a narrow straw pallet, a table piled high with damp muster rolls, and a banded oak chest. Brother Aldous himself lies curled beside the bed, grey eyes fixed open on the ceiling.

Aldous died of his bite wounds and sheer terror; he has not risen (he died clutching Auneth's river-pebble in prayer, and Saranth spared him). Seeing his body forces a **Wisdom save (DC 10)** or **1 Dread**.

- **On the Table:** **Aldous's Journal** (share the handout *Aldous's Journal* and read **10 Handout: Aldous's Journal**) alongside the tower's ancient muster roll naming *Warden Saranth*.
- **The Beacon Platform:** Beyond the weather-beaten timber door sits the open parapet and its huge iron beacon basket, stacked high with dry pine and pitch — and guarded by the **Grave Hound**, curled among the pitch barrels. It attacks anyone approaching the basket. If its *Hunting Howl* echoes down the shaft while the hall brazier is lit, Saranth hears it and waits below with steel drawn.
- **Relighting the Beacon:** Takes one Action with a lit torch, spark, or fire spell. The moment pitch catches, orange flame roars into the night sky — visible across Hollowmere and felt deep in the crypt below (see *"When the beacon burns"* in entry 08).`,
  },
  {
    name: "08 The Crypt of the Watch",
    section: "The Crypt",
    image: "images/watchtower-crypt.webp",
    caption: "The Crypt of the Watch",
    keywords: "crypt warden saranth bone sentinels oath ring watchkeeper treasure",
    links: [
      imgLink("Map", "The Crypt of the Watch"),
      imgLink("Handout", "Warden Saranth"),
      batLink("The Watch in the Crypt"),
      batLink("Warden Saranth"),
      npcLink("Warden Saranth"),
      itemLink("Watchkeeper"),
      itemLink("Silver Flask of Healing Water"),
    ],
    text: `> The stairs open into a vaulted hall lined with six stone sarcophagi, every lid shoved crookedly aside. At the far end an iron-bound arch stands wide, and beyond it — bathed in the cold blue glow of twin braziers — an armoured figure paces slowly before an open coffin, bare longsword resting on his shoulder.

**Four Bone Sentinels** — Saranth's sworn watch — stand motionless beside their tombs. They attack anyone who enters *without* showing the **Badge of the Watch**; if the badge is raised, they salute stiffly and stand aside.

**Warden Saranth** halts before his coffin and challenges them in formal, archaic Annweryn speech:

> "Who comes? Give the watch-word, or give your name to the dark."

**How the climax can play out:**

- **Steel:** Saranth and any remaining sentinels fight relentlessly; he is a deadly foe for a 1st-level party. Even if shattered, his oath before Orven raises him again at the next dusk unless his oath-ring is removed from the tower or his bones burned in lamp oil.
- **Parley & Relief:** Saranth is not evil — he is bound by an iron promise. Showing the **Badge of the Watch**, speaking truthfully that Old Annweryn has fallen (**Persuasion or Religion DC 15**, or **DC 12** with Aldous's journal), and laying his **oath-ring** from the altar into his gauntleted hand convinces him his watch is done. **If the beacon is already burning overhead, no roll is needed.**
- **When the beacon burns:**

> Saranth stops pacing. Slowly he tilts his helmed face toward the cold vault ceiling, listening to the distant roar of pine and pitch overhead. "The fire," he whispers. "Relief has come at last." He lays his sword cleanly across the coffin lid, lies down inside the stone, and goes utterly still. Out in the hall, his four sentinels crumble gently to dust.

**The Hidden Pay-Niche:** Behind Saranth's sarcophagus, a concealed stone catch (**Investigation DC 15**, or speaking the carved motto *"The watch keeps what the watch is given"*) opens the tower's last pay-vault: **210 gc** in Old Kingdom crowns, a **Silver Flask of Healing Water** (heals 2d4+2), and Saranth's own beacon-stamped blade, **Watchkeeper** (+1 longsword; ignore 1 Dread once per day).`,
  },
  {
    name: "09 Aftermath & Hooks",
    section: "Conclusion",
    keywords: "aftermath rewards xp campaign hooks western reach",
    links: [itemLink("Watchkeeper"), itemLink("Silver Flask of Healing Water")],
    text: `**Experience & Rewards:** Award each adventurer **150 XP** for relieving or destroying Warden Saranth, **50 XP** for relighting the beacon, and **1 XP per gold crown** hauled safely down to Hollowmere. Most 1st-level parties reach **Level 2**.

When the beacon blazes orange above the ridge, Hollowmere rings its brass chapel bell in relief. Mother Hesk pays every promised crown — and asks quietly who will climb the ridge to tend the fire now that Brother Aldous is gone.

**Where to Go Next in the Western Reach:**

- **The Sister Beacons:** Aldous's letters mention four sister watchtowers strung along the northern edge of **The Barrowfields** toward **The Toll Peaks**. One of them is *still burning a steady blue fire* — and nobody from Hollowmere or Auneth's Ford has climbed that crag in eighty years.
- **Auneth's Ford (Half a Day South):** As the party carries news of Aldous's burial down to Auneth's grand temple at the bridge, they arrive just as freezing sleet falls — and a drowned millwright knocks on his widow's door (leading straight into **Session One: The Man at the Fire** in the *Game Master's Guide*).`,
  },
  {
    name: "10 Handout: Aldous's Journal",
    section: "Handouts",
    image: "images/handout-journal.webp",
    caption: "Aldous's Journal",
    keywords: "handout aldous journal clue saranth",
    links: [imgLink("Handout", "Aldous's Journal"), imgLink("Handout", "Warden Saranth")],
    text: `*The last four pages of a rain-warped leather journal, written in an old priest's careful ink.*

> **Day 3.** The muster roll names him: Saranth, Warden of the Watch, buried below with his ring, sworn before Orven "until relieved". Relieved by whom? The kingdom that built this tower broke before my grandfather's grandfather drew breath. He is still waiting.

> **Day 5.** I have found the stair beneath the storeroom. The cold rising from the flagstones is wrong — colder than any winter cellar. Tomorrow I will take my pebble and lamp down to speak his name and pray him across Auneth's ford.

> **Day 6.** Auneth forgive me. He rose from his stone bed and asked me for the watch-word, and I had no word. He asked who relieves him, and I had no answer. His dog — it is not a living dog — followed me up the spiral stairs.

> **Day 7.** I cannot reach the beacon basket. My hands will not stop shaking. If anyone finds these pages: he is not a monster, he is a soldier. Light the fire on the roof. Show him the badge of the watch. Place his ring in his hand. Tell him the truth — his watch is over.`,
  },
];

const STORY_RECORDS = SCENES.map((s) => ({
  name: s.name,
  text: entryRich(s.text, s.links),
  __category: MODULE,
}));

const BOOK_SECTIONS = [...new Set(SCENES.map((s) => s.section))].map((sectionName) => ({
  name: sectionName,
  pages: SCENES.filter((s) => s.section === sectionName).map((s) => {
    const body = entryRich(s.text, s.links);
    return s.image
      ? { name: s.name, keywords: s.keywords, blocks: pictured(body, s.image, s.caption ?? s.name) }
      : { name: s.name, keywords: s.keywords, text: body };
  }),
}));

const TREASURE_ITEMS = [
  {
    name: "Watchkeeper",
    type: "Weapon",
    subtype: "Martial Melee Weapons",
    cost: "350 gc",
    weight: 3,
    damage: "1d8 slashing",
    properties: "Versatile (1d10), Magic (+1)",
    bonus: 1,
    rarity: "Uncommon",
    isidentified: 1,
    description: md("Warden Saranth's iron longsword, stamped with a burning beacon. Grants +1 to attack and damage rolls; once per day when you would gain 1 Dread, the hilt warms in your grip and you ignore it."),
    __category: MODULE,
  },
  {
    name: "Silver Flask of Healing Water",
    type: "Adventuring Gear",
    subtype: "Potion",
    cost: "75 gc",
    weight: 0.5,
    rarity: "Common",
    isidentified: 1,
    description: md("Drawn from a blessed spring long ago and sealed in tarnished silver. Drinking it as an action restores **2d4 + 2 Health**."),
    __category: MODULE,
  },
];

export const EMPTY_WATCHTOWER = {
  name: MODULE,
  displayName: "The Empty Watchtower (Descending Darkness)",
  category: "Descending Darkness Adventures",
  ruleset: RULESET,
  author: AUTHOR,
  gm: {
    encounter: STORY_RECORDS,
    battle: [
      battle("Ash Wolves on the Ridge Road", [["Ash Wolf", 3]]),
      battle("Barrow Rats in the Storeroom", [["Barrow Rats", 1]]),
      battle("Gloomcrawler on the Stair", [["Gloomcrawler", 1]]),
      battle("The Grave Hound", [["Grave Hound", 1]]),
      battle("The Watch in the Crypt", [["Bone Sentinel", 4]]),
      battle("Warden Saranth", [["Warden Saranth", 1]]),
    ],
    item: TREASURE_ITEMS,
    image: [
      map("The Watchtower Yard", "watchtower-yard"),
      map("The Watchtower Upper Floor", "watchtower-upper"),
      map("The Crypt of the Watch", "watchtower-crypt"),
      handout("Hollowmere and the Ridge", "handout-hollowmere"),
      handout("Aldous's Journal", "handout-journal"),
      handout("Warden Saranth", "handout-warden"),
    ],
  },
  reference: [
    {
      name: "The Empty Watchtower",
      sections: BOOK_SECTIONS,
    },
  ],
  thumbnail: path.join(here, "art", "cover-watchtower.webp"),
  pictures: Object.fromEntries(
    ["cover-watchtower", "watchtower-yard", "watchtower-upper", "watchtower-crypt", "handout-hollowmere", "handout-journal", "handout-warden"].map((file) => [
      `images/${file}.webp`,
      MAPS.has(file) ? path.join(here, "maps", `${file}-studio.webp`) : path.join(here, "art", `${file}.webp`),
    ]),
  ),
};
