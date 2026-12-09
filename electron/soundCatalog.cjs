// Kraken's own sound set: what to make (scripts/generate-sounds.mjs makes
// them with the GM's ElevenLabs account, into assets/sounds), and the chat
// triggers that play them. Each entry is a folder of sounds; a folder plays one
// of its sounds at random. `keys` are the words in a roll's name that mean it
// (a "Longsword" attack is a Sword).
//
// As Syrinscape's sounds in FG (Kraken's C&C Syrinscape extension): an attack
// roll plays the weapon's Attack (its swing, or a bow's shot), the damage roll
// its Hit; a natural 20 plays its Crit and a natural 1 its Fumble. The kinds
// are Syrinscape's too: oneshots are voices (spoken lines), sfx are sound
// effects, ambience are moods, and music.

const RESULTS = ["Attack", "Hit", "Crit", "Fumble"];
// Doors and windows on the map by what they are made of (sfx/Doors/<kind>/Open and Close, sfx/Windows/<kind>/Open and Close): shared/map/doors.mjs.
const { DOOR_KINDS, PLAIN_DOOR, WINDOW_KINDS, PLAIN_WINDOW, DOOR_LOCK_SOUNDS, WINDOW_LOCK_SOUNDS } = require("../shared/map/doors.mjs");

// Weapons: [folder, keys, what it sounds like].
const WEAPONS = [
  // The first that matches plays: a greatsword before a sword, a hand axe (thrown) not an axe.
  ["Greatsword", "greatsword|two-handed sword|claymore|zweihander|bastard sword", "a huge two-handed greatsword"],
  ["Sword", "sword|blade|scimitar|rapier|katana|falchion|sabre|saber|cutlass", "a steel sword"],
  ["Axe", "(?<!hand ?)axe|hatchet|tomahawk", "a battle axe"],
  ["Club", "club|cudgel|bludgeon", "a heavy wooden club"],
  ["Mace", "mace|morning ?star", "a heavy iron mace"],
  ["Warhammer", "hammer|maul", "a warhammer"],
  ["Chain", "\\bchains?\\b(?! ?mail| ?shirt)|kusari", "a whirling spiked chain"],
  ["Flail", "flail", "a spiked chain flail"],
  ["Throwing Knife", "throwing (?:knife|knives|dagger)|thrown (?:knife|dagger)", "a thrown knife spinning through the air"],
  ["Dagger", "dagger|knife|dirk|stiletto", "a small dagger"],
  ["Spear", "spear|pike|halberd|trident|lance|glaive|polearm|partisan|guisarme", "a long spear"],
  ["Staff", "staff|quarterstaff", "a wooden quarterstaff"],
  ["Whip", "whip", "a leather whip"],
  ["Bow", "(?<!cross)bow\\b|longbow|shortbow|arrow", "a bow and arrow"],
  ["Crossbow", "crossbow", "a crossbow bolt"],
  ["Sling", "sling", "a sling stone"],
  ["Blaster", "blaster|plasma|particle ?beam|fusion|ion ?cannon", "a blaster"],
  ["Laser", "laser|phaser|ray ?gun", "a laser"],
  ["Firearm", "pistol|rifle|carbine|scattergun|shotgun|rotary ?cannon|revolver|gunshot|slug|gauss|autocannon|railgun|mass ?driver", "a sci-fi firearm"],
  ["Thrown", "javelin|dart|throwing|thrown|hand ?axe", "a thrown javelin"],
  ["Unarmed", "unarmed|fist|punch|kick|brawl", "a bare-fisted punch"],
  ["Claws", "claw|talon|rake|slam|gore|tail", "a monster's claws"],
  ["Bite", "bite|fang|jaws", "a beast's bite"],
];
// A weapon's sounds are the weapon alone: no voice (a grunt or a cry is the
// wound lines' and the creatures' Hurt sounds, which play on their own).
const NO_VOICE = "impact sound only, no voice, no vocals, no grunt, no scream";
const WEAPON_SOUND = {
  Hit: (what) => `${what} striking an armoured opponent, a solid impact of steel on armour and flesh, ${NO_VOICE}, fantasy combat sound effect`,
  Attack: (what) => `${what} swung hard, a fast whoosh through the air, fantasy combat sound effect`,
  Crit: (what) => `a devastating critical hit with ${what}, a brutal crunching impact with a heavy ringing clang, ${NO_VOICE}, fantasy combat sound effect`,
  Fumble: (what) => `a clumsy fumble with ${what}, the weapon slipping from the hand and clattering onto stone, ${NO_VOICE}, fantasy combat sound effect`,
};
const RANGED = new Set(["Bow", "Crossbow", "Sling", "Thrown", "Throwing Knife"]);
// Energy weapons (science fiction): a shot, not a swing, and no armour clang after the hit (soundTriggers impactFor).
const ENERGY = new Set(["Blaster", "Laser", "Firearm"]);
const ENERGY_SOUND = {
  Attack: (what) => `${what} pistol firing a single bright energy bolt, ${NO_VOICE}, sci-fi sound effect`,
  Hit: (what) => `${what} bolt striking its target, a sizzling burst with crackling sparks, ${NO_VOICE}, sci-fi sound effect`,
  Crit: (what) => `${what} firing a fully charged overpowered shot that explodes on impact, ${NO_VOICE}, sci-fi sound effect`,
  Fumble: (what) => `${what} misfiring, the energy cell sputtering and fizzling out with a sad electronic whine, ${NO_VOICE}, sci-fi sound effect`,
};
const RANGED_SOUND = {
  Hit: (what) => `${what} thudding hard into its target, ${NO_VOICE}, fantasy combat sound effect`,
  Attack: (what) => `${what} loosed, the string twanging and the shot whistling away, fantasy combat sound effect`,
  Crit: (what) => `${what} loosed, a perfect shot punching deep into its target with a heavy thud, ${NO_VOICE}, fantasy combat sound effect`,
  Fumble: (what) => `${what} misfired, the string snapping or the shot dropping to the ground, ${NO_VOICE}, fantasy combat sound effect`,
};

// What a blow lands on (sfx/Impacts/<folder>), played after the weapon's hit: the target's worn armour, or its
// hide for a creature with none (soundTriggers.cjs impactOf): [folder, what it sounds like].
const IMPACTS = [
  ["Plate", "a weapon striking plate armour, a loud metallic clang"],
  ["Chain", "a weapon striking chain mail, a jangling crunch of metal rings"],
  ["Leather", "a weapon striking leather armour, a dull leathery thud"],
  ["Cloth", "a weapon striking cloth robes and the body beneath, a soft thump"],
  ["Flesh", "a weapon striking a creature's hide and flesh, a meaty thwack"],
];

// The table's own sounds, shipped with the app (sounds/); everything else comes from sound packs.
const CORE = ["sfx/Effects/Critical Hit", "sfx/Effects/Fumble", "sfx/Effects/Surprise", "sfx/Effects/Roll Initiative", "sfx/Effects/Saving Throw", "sfx/Effects/Level Up", "sfx/Effects/Turn"];

// Spells by kind: [folder, keys, what the magic is].
const SPELLS = [
  ["Fire", "fire|flame|burn|scorch|inferno|blaze|fireball|ember|heat", "roaring fire magic"],
  ["Ice", "ice|frost|cold|freez|snow|chill|winter", "freezing ice magic"],
  ["Lightning", "lightning|shock|electric|storm|spark|thunderbolt", "crackling lightning magic"],
  ["Thunder", "thunder|sonic|shatter|boom|blast(?!er)", "a booming thunderclap spell"],
  ["Acid", "acid|corrod|melt|caustic", "hissing acid magic"],
  ["Poison", "poison|venom|toxic|plague|stinking", "bubbling poison magic"],
  ["Holy", "holy|radiant|divine|sacred|bless|smite|light|sun", "radiant holy magic with a heavenly choir"],
  ["Necrotic", "necro|death|shadow|darkness|drain|wither|curse|unholy", "dark necrotic magic with ghostly whispers"],
  ["Psychic", "psychic|mind|charm|sleep|fear|confus|hold person|command", "eerie psychic magic"],
  ["Nature", "nature|thorn|vine|entangle|wind|earth|stone|plant", "rustling earthy nature magic"],
  ["Force", "force|missile|magic missile|arcane|eldritch", "glowing arcane force bolts"],
  ["Arcane", ".", "shimmering arcane magic"],
];
// Arcane's own key (".") is for a cast only, where any spell will do; on an attack or its damage that would catch every
// weapon, so there it is a spell named as one with no element word ("Chromatic Orb", "a spell").
const ARCANE_WORDS = "\\b(spells?|cantrips?|chromatic|orbs?|mystic(al)?|sorcer(y|ous)|arcana)\\b";
const spellWords = ([name, keys]) => (name === "Arcane" ? ARCANE_WORDS : keys);
const SPELL_SOUND = {
  Cast: (what) => `a wizard casting ${what}, a rising magical charge, fantasy spell sound effect`,
  Hit: (what) => `${what} striking its target with a powerful impact, fantasy spell sound effect`,
  Crit: (what) => `${what} exploding with overwhelming force on its target, fantasy spell sound effect`,
  Fumble: (what) => `${what} backfiring and sputtering out with a sad fizzle, fantasy spell sound effect`,
};

// Creatures and monsters: [folder, keys, what it is].
const ANIMALS = [
  ["Wolf", "wolf|wolves|warg|hound|dog", "a snarling wolf"],
  ["Bear", "bear", "a huge angry bear"],
  ["Boar", "boar|pig|swine", "a wild boar"],
  ["Big Cat", "lion|tiger|panther|leopard|cat|jaguar", "a big wild cat"],
  ["Horse", "horse|pony|mule|steed", "a horse"],
  ["Snake", "snake|serpent|viper|python|cobra", "a hissing giant snake"],
  ["Spider", "spider", "a giant spider"],
  ["Rat", "rat|rodent", "a giant rat"],
  ["Bat", "bat", "a giant bat"],
  ["Bird of Prey", "hawk|eagle|owl|falcon|raptor|bird", "a screeching bird of prey"],
  ["Crocodile", "crocodile|alligator|lizard", "a crocodile"],
];
const MONSTERS = [
  ["Goblin", "(?<!hob)goblin|kobold", "a small cackling goblin"],
  ["Orc", "orc|hobgoblin|gnoll", "a brutish orc warrior"],
  ["Ogre", "ogre|troll|hill giant", "a huge lumbering ogre"],
  ["Giant", "giant|cyclops|titan", "a towering giant"],
  ["Zombie", "zombie|ghoul|ghast|undead", "a rotting zombie"],
  ["Skeleton", "skeleton|bone", "a rattling skeleton warrior"],
  ["Ghost", "ghost|spirit|wraith|specter|spectre|banshee|shade", "a wailing ghost"],
  ["Vampire", "vampire|lich|death knight", "a sinister vampire lord"],
  ["Dragon", "dragon|wyrm|wyvern|drake", "a colossal dragon"],
  ["Demon", "demon|devil|fiend|imp|balor", "a roaring demon"],
  ["Werewolf", "werewolf|lycanthrope|werebear|wererat", "a howling werewolf"],
  ["Minotaur", "minotaur", "a bellowing minotaur"],
  ["Ooze", "ooze|slime|jelly|pudding|cube", "a gurgling slime"],
  ["Insect Swarm", "swarm|insect|beetle|wasp|ant", "a buzzing insect swarm"],
  ["Elemental", "elemental|golem", "a rumbling elemental"],
  ["Harpy", "harpy|siren", "a shrieking harpy"],
];
const CREATURE_SOUND = {
  Attack: (what) => `${what} attacking with a vicious roar, creature sound effect`,
  Hurt: (what) => `${what} getting hit and crying out in pain, creature sound effect`,
  Death: (what) => `${what} being killed, a final dying cry and collapse, creature sound effect`,
};

const BODY = [
  ["Wounded", "a person hurt in battle, a short grunt of pain"],
  ["Wounded", "a woman hurt in battle, a pained gasp"],
  ["Badly Wounded", "a warrior badly wounded, a loud scream of pain"],
  ["Dying", "a warrior collapsing, dying, a long anguished groan"],
  ["Death", "a warrior dying, a last breath and armour collapsing to the ground"],
  ["Unconscious", "a person falling unconscious, a groan and a body slumping to the floor"],
  ["Heal", "warm healing magic, a soft glowing chime and a relieved breath"],
  ["Bandage", "cloth bandages being torn and wrapped tightly around a wound"],
  ["Potion", "uncorking a glass potion bottle, gulping it down and a satisfied sigh"],
  ["Resurrect", "a divine resurrection, a rising heavenly choir and a sudden gasp of breath"],
  ["Stabilised", "a dying person's breathing steadying, a calm sigh"],
];

// Sound effects the GM plays by hand (and some triggers).
const EFFECTS = [
  ["Roll Initiative", "a dramatic orchestral hit and war drum, the start of a battle"],
  ["Critical Hit", "a triumphant heavy impact with a bright ringing flourish, a perfect strike"],
  ["Fumble", "a comic clatter and a deflating trombone wah-wah, a clumsy failure"],
  ["Surprise", "a sharp startled orchestral stab, caught off guard"],
  ["Saving Throw", "magical wind chimes, a shimmering protective ward"],
  ["Resist", "a magical shield flaring and repelling a spell"],
  ["Doors/Wooden Door", "a heavy wooden door creaking open slowly"],
  ["Doors/Iron Door", "a heavy iron dungeon door grinding open"],
  ["Doors/Slam", "a door slamming shut with a boom"],
  ["Doors/Locked", "rattling a locked door handle"],
  ["Doors/Portcullis", "an iron portcullis being raised with chains"],
  ["Treasure/Chest", "a wooden treasure chest creaking open"],
  ["Treasure/Coins", "a handful of gold coins jingling"],
  ["Treasure/Gem", "a sparkling magical chime as a gem is found"],
  ["Traps/Sprung", "a hidden trap springing with a sharp mechanical snap"],
  ["Traps/Click", "a pressure plate clicking underfoot"],
  ["Traps/Spikes", "a spike trap springing out of the floor"],
  ["Traps/Darts", "poison darts shooting from the wall"],
  ["Traps/Pit", "the floor giving way and rocks falling into a pit"],
  ["Traps/Boulder", "a huge boulder rolling and rumbling down a corridor"],
  ["Lever", "pulling a heavy stone lever with a clunk"],
  ["Secret Door", "a hidden stone wall sliding open with grinding"],
  ["Magic/Portal", "a magical portal swirling open"],
  ["Magic/Teleport", "a magical teleport whoosh"],
  ["Magic/Explosion", "a huge magical explosion"],
  ["Weather/Thunder", "a loud crack of thunder"],
  ["Bell", "a large church bell tolling once"],
  ["War Horn", "a war horn blowing a call to battle"],
  ["Crowd/Cheer", "a tavern crowd cheering"],
  ["Crowd/Gasp", "a crowd gasping in shock"],
  ["Scream", "a terrified scream in the distance"],
  ["Evil Laugh", "a villain's evil laugh echoing"],
  ["Glass Shatter", "a glass bottle shattering on stone"],
  ["Book", "turning the pages of an old book"],
  ["Torch", "lighting a torch, a whoosh of flame"],
  ["Footsteps", "heavy footsteps approaching in a stone corridor"],
  ["Lock Pick", "picking an old iron lock, small scratches and clicks, then the lock clicking open"],
  ["Chains", "heavy iron chains rattling and dragging on a stone floor"],
  ["Splash", "something heavy falling into deep water, a big splash"],
  ["Heartbeat", "a slow tense heartbeat, deep thumping"],
  ["Drink", "someone gulping down a mug of ale and setting it down on a table"],
  ["Level Up", "a triumphant short fantasy fanfare of achievement"],
];

// Voices (Syrinscape's one-shots): [who, the kind of voice, what they say].
// The generator speaks them with an ElevenLabs voice that fits.
const VOICES = [
  ["Guard", "male middle aged gruff", ["Halt! Who goes there?", "State your business.", "Move along.", "The gate is closed at sundown.", "You there! Stop!", "Guards! To me!", "Alright, you may pass."]],
  ["Innkeeper", "male middle aged warm", ["Welcome, travellers! Come in out of the cold.", "What'll it be?", "Room and board is two silver pieces a night.", "The ale is fresh today.", "No fighting in my tavern!", "Safe travels, friends."]],
  ["Barmaid", "female young friendly", ["What can I get you, love?", "Coming right up!", "Another round?", "You lot look like trouble.", "Mind your hands."]],
  ["Merchant", "male middle aged smooth", ["Finest wares in the land!", "For you, a special price.", "That's my final offer.", "No refunds!", "A pleasure doing business with you.", "You drive a hard bargain."]],
  ["Old Wizard", "male old wise", ["I have been expecting you.", "Magic always has a price.", "The answer lies within the old ruins.", "Be careful what you wish for.", "Hmm. Interesting.", "Leave me to my studies."]],
  ["Villain", "male deep menacing", ["You fools! You're too late!", "Kneel before me.", "You'll regret crossing me.", "Destroy them!", "Is that the best you can do?", "This isn't over!"]],
  ["Sorceress", "female sinister", ["How delightful. Visitors.", "Your souls will make fine trinkets.", "Did you really think you could stop me?", "Come closer, little ones."]],
  ["Goblin", "male high pitched raspy", ["Shinies! Give us the shinies!", "Kill them! Kill them!", "Run away! Run away!", "Hee hee hee!", "Mine! All mine!"]],
  ["Orc", "male deep gravelly", ["Smash them!", "For the warchief!", "You die now!", "Weak little things you are.", "Grrraagh!"]],
  ["Townsfolk", "female nervous", ["Help! Somebody help!", "Thank the gods you're here!", "Monsters! In the woods!", "Please, save my child!", "Thank you, kind heroes."]],
  ["Priest", "male old calm", ["May the light protect you.", "Go in peace.", "The gods have blessed this place.", "Rest here, and be healed."]],
  ["Party", "male young confident", ["Yes.", "No.", "I can do that.", "Bye.", "Follow me!", "Watch out!", "Fall back!", "We've got company.", "Did you hear that?", "Let's get out of here!", "I need healing!", "On my mark."]],
];

// Loops: [folder, what it sounds like].
const AMBIENCE = [
  ["Dripping Water", "water dripping slowly in a dark stone cave, echoing drops"],
  ["Insects", "insects buzzing and chirping in the undergrowth"],
  ["Rats", "rats squeaking and scurrying in the walls and the straw"],
  ["Gentle Meadow", "a gentle summer meadow, birdsong, buzzing insects and a soft breeze"],
  ["Forest by Day", "a forest in the daytime, birds, rustling leaves and a distant woodpecker"],
  ["Forest at Night", "a forest at night, crickets, an owl hooting and wind in the trees"],
  ["Jungle", "a dense tropical jungle, exotic birds, monkeys and insects"],
  ["Swamp", "a murky swamp, frogs croaking, bubbling water and buzzing flies"],
  ["Cave", "a damp cave, water dripping and a low echoing hum"],
  ["Dungeon", "a dark stone dungeon, distant dripping, chains rattling and a faint moan"],
  ["Crypt", "an ancient crypt, eerie wind and stone settling"],
  ["Underdark", "a vast underground cavern, deep rumbles and distant echoes"],
  ["Lava Cavern", "a volcanic cavern, bubbling lava and hissing steam"],
  ["Graveyard at Night", "a graveyard at night, wind, a crow and creaking branches"],
  ["Sewers", "city sewers, running water, rats squeaking and dripping"],
  ["Rural Village", "a quiet rural village, chickens, a dog barking and villagers chatting"],
  ["Tavern", "a busy medieval tavern, chatter, laughter and clinking mugs"],
  ["Busy City", "a busy medieval city street, crowds, carts and merchants calling"],
  ["Market", "a medieval market square, haggling merchants and livestock"],
  ["Docks", "a harbour dock, seagulls, creaking ropes and lapping water"],
  ["Ship at Sea", "a wooden sailing ship at sea, creaking hull, flapping sails and waves"],
  ["Ocean Shore", "waves breaking gently on a beach with seagulls"],
  ["River", "a flowing river over rocks"],
  ["Waterfall", "a roaring waterfall"],
  ["Wizard Tower", "a wizard's tower study, bubbling alembics, a crackling hearth and soft magical humming"],
  ["Library", "a quiet old library, page turns, a quill scratching and a clock ticking"],
  ["Haunted House", "a haunted old manor at night, creaking floorboards and ghostly wind"],
  ["Mine", "a dwarven mine, distant pickaxes, creaking timbers and a far-off mine cart"],
  ["Feast Hall", "a great feast hall, a roaring fire, laughter and clinking goblets"],
  ["Mountain Wind", "strong wind howling across a mountain peak"],
  ["Desert", "hot desert wind blowing sand"],
  ["Rain", "steady rain falling on a forest"],
  ["Thunderstorm", "a heavy thunderstorm with rolling thunder"],
  ["Snow", "a quiet snowy landscape, soft wind and crunching snow"],
  ["Blizzard", "a fierce blizzard, howling icy wind"],
  ["Campfire", "a crackling campfire at night with crickets"],
  ["Blacksmith", "a blacksmith's forge, hammering metal and bellows"],
  ["Temple", "a quiet stone temple, soft chanting and echoes"],
  ["Throne Room", "a grand throne room, quiet murmuring courtiers and echoes"],
  ["Battlefield", "a distant battle, clashing swords, shouts and war cries"],
];

// Music (ElevenLabs Music, if the account has it): [folder, what it sounds like].
const MUSIC = [
  ["Exploration", "calm orchestral fantasy exploration music, strings and harp, peaceful adventure"],
  ["Tavern", "lively medieval tavern music with lute, fiddle and drum"],
  ["Battle", "epic orchestral fantasy battle music, drums and brass, intense"],
  ["Boss Battle", "dark epic boss battle music, choir and heavy percussion"],
  ["Dungeon", "tense dark ambient dungeon music, low drones and sparse percussion"],
  ["Mystery", "mysterious magical fantasy music, celesta and soft strings"],
  ["Sad", "a sad emotional fantasy piano and strings theme"],
  ["Victory", "a triumphant fantasy victory fanfare with brass"],
];

const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// Everything to make: { group, prompt, seconds, loop, variants, music? }.
function catalog() {
  const out = [];
  for (const [folder, , what] of WEAPONS) {
    const sound = ENERGY.has(folder) ? ENERGY_SOUND : RANGED.has(folder) ? RANGED_SOUND : WEAPON_SOUND;
    for (const result of RESULTS) out.push({ group: `sfx/Weapons/${folder}/${result}`, prompt: sound[result](what), seconds: result === "Crit" ? 3 : 2, variants: 2 });
  }
  out.push({ group: "sfx/Weapons/Shield/Block", prompt: "a sword striking a raised wooden and steel shield, a heavy block, fantasy combat sound effect", seconds: 2, variants: 2 });
  for (const [folder, prompt] of IMPACTS) out.push({ group: `sfx/Impacts/${folder}`, prompt: `${prompt}, ${NO_VOICE}, fantasy combat sound effect`, seconds: 1.5, variants: 5 });
  out.push({ group: "sfx/Weapons/Shield/Bash", prompt: "a shield bash slamming into an opponent, fantasy combat sound effect", seconds: 2, variants: 2 });
  for (const [folder, , what] of SPELLS) for (const result of ["Cast", "Hit", "Crit", "Fumble"]) out.push({ group: `sfx/Spells/${folder}/${result}`, prompt: SPELL_SOUND[result](what), seconds: result === "Cast" ? 3 : 2.5, variants: result === "Cast" || result === "Hit" ? 2 : 1 });
  for (const [folder, prompt] of BODY) out.push({ group: `sfx/Body/${folder}`, prompt: `${prompt}, fantasy sound effect`, seconds: 3, variants: folder === "Wounded" ? 1 : 2 });
  for (const [folder, , what] of ANIMALS) for (const result of Object.keys(CREATURE_SOUND)) out.push({ group: `sfx/Animals/${folder}/${result}`, prompt: CREATURE_SOUND[result](what), seconds: 2.5, variants: 2 });
  for (const [folder, , what] of MONSTERS) for (const result of Object.keys(CREATURE_SOUND)) out.push({ group: `sfx/Monsters/${folder}/${result}`, prompt: CREATURE_SOUND[result](what), seconds: 3, variants: 2 });
  for (const door of [PLAIN_DOOR, ...DOOR_KINDS]) for (const [which, word] of [["open", "Open"], ["close", "Close"]]) out.push({ group: `sfx/Doors/${door.folder}/${word}`, prompt: `${door.make[which]}, no voice, fantasy sound effect`, seconds: 2.5, variants: 3 });
  for (const item of Object.values(DOOR_LOCK_SOUNDS)) out.push({ group: item.folder, prompt: `${item.prompt}, no voice, fantasy sound effect`, seconds: item.seconds, variants: 3 });
  for (const win of [PLAIN_WINDOW, ...WINDOW_KINDS]) for (const [which, word] of [["open", "Open"], ["close", "Close"]]) out.push({ group: `sfx/Windows/${win.folder}/${word}`, prompt: `${win.make[which]}, no voice, fantasy sound effect`, seconds: 2.2, variants: 3 });
  for (const item of Object.values(WINDOW_LOCK_SOUNDS)) out.push({ group: item.folder, prompt: `${item.prompt}, no voice, fantasy sound effect`, seconds: item.seconds, variants: 3 });
  for (const [folder, prompt] of EFFECTS) out.push({ group: `sfx/Effects/${folder}`, prompt: `${prompt}, fantasy sound effect`, seconds: 3, variants: 1 });
  for (const [who, voice, lines] of VOICES) for (const line of lines) out.push({ group: `oneshots/${who}`, say: line, voice, file: slug(line).slice(0, 40), seconds: 2, variants: 1 });
  for (const [folder, prompt] of AMBIENCE) out.push({ group: `ambience/${folder}`, prompt: `${prompt}, seamless loop, ambient background sound`, seconds: 22, loop: true, variants: 1 });
  for (const [folder, prompt] of MUSIC) out.push({ group: `music/${folder}`, prompt, seconds: 90, music: true, variants: 1 });
  return out.map((item) => ({ ...item, file: item.file ?? slug(item.group.split("/").slice(1).join(" ")) }));
}

// The chat's triggers, in order (the first that fits and has sounds plays):
// { id, name, on: attack | save | cast | heal | damage | init | text, match
// (words, a regular expression, "" for any), result: any | hit | miss | crit |
// fumble | success | failure, sound (a folder), enabled }. As Syrinscape's in
// FG: a crit or fumble first, then the weapon's swing on the attack and its
// hit on the damage; spells by their element; wounds, initiative and saves.
// Goes up when the defaults change shape (folders renamed), so a campaign
// saved with older triggers gets the new ones.
const TRIGGERS_VERSION = 3;

function defaultTriggers() {
  const out = [];
  const add = (name, on, match, result, sound) => out.push({ id: slug(`${on} ${name} ${result}`), name, on, match, result, sound, enabled: true });
  const creature = (folder) => (MONSTERS.some(([name]) => name === folder) ? "Monsters" : "Animals");
  for (const [folder, keys] of WEAPONS) add(folder, "attack", keys, "crit", `sfx/Weapons/${folder}/Crit`);
  for (const [folder, keys] of WEAPONS) add(folder, "attack", keys, "fumble", `sfx/Weapons/${folder}/Fumble`);
  // A spell's natural 20 or 1 (after the weapons', so a "Light Crossbow" stays a crossbow): its element's Crit or Fumble.
  for (const spell of SPELLS) add(`${spell[0]} spell`, "attack", spellWords(spell), "crit", `sfx/Spells/${spell[0]}/Crit`);
  for (const spell of SPELLS) add(`${spell[0]} spell`, "attack", spellWords(spell), "fumble", `sfx/Spells/${spell[0]}/Fumble`);
  // Any other natural 20 or 1 (a spell's attack, a weapon with no folder): the table's own crit and fumble.
  add("Any critical hit", "attack", "", "crit", "sfx/Effects/Critical Hit");
  add("Any fumble", "attack", "", "fumble", "sfx/Effects/Fumble");
  for (const [folder, keys] of SPELLS.filter(([name]) => name !== "Arcane")) add(`${folder} spell`, "attack", keys, "any", `sfx/Spells/${folder}/Cast`);
  for (const [folder, keys] of WEAPONS) add(folder, "attack", keys, "any", `sfx/Weapons/${folder}/Attack`);
  for (const [folder, keys] of [...MONSTERS, ...ANIMALS]) add(`${folder} attacks`, "attack", keys, "any", `sfx/${creature(folder)}/${folder}/Attack`);
  add("Any melee attack", "attack", "\\(M\\)", "any", "sfx/Weapons/Sword/Attack");
  add("Any ranged attack", "attack", "\\(R\\)", "any", "sfx/Weapons/Bow/Attack");
  add("Any attack", "attack", "", "any", "sfx/Weapons/Sword/Attack");
  for (const [folder, keys] of SPELLS.filter(([name]) => name !== "Arcane")) add(`${folder} spell`, "damage", keys, "any", `sfx/Spells/${folder}/Hit`);
  add("Arcane spell", "damage", ARCANE_WORDS, "any", "sfx/Spells/Arcane/Hit");
  for (const [folder, keys] of WEAPONS) add(folder, "damage", keys, "any", `sfx/Weapons/${folder}/Hit`);
  for (const [folder, keys] of [...MONSTERS, ...ANIMALS]) add(`${folder} hurt`, "damage", keys, "any", `sfx/${creature(folder)}/${folder}/Hurt`);
  add("Any ranged damage", "damage", "\\(R\\)", "any", "sfx/Weapons/Bow/Hit");
  add("Any damage", "damage", "", "any", "sfx/Weapons/Sword/Hit");
  for (const [folder, keys] of SPELLS) add(folder, "cast", keys, "any", `sfx/Spells/${folder}/Cast`);
  add("Healing", "heal", "", "any", "sfx/Body/Heal");
  add("Initiative", "init", "", "any", "sfx/Effects/Roll Initiative");
  // AD&D 2E's surprise roll: "[SURPRISED 2 vs 4]" (not "[NOT SURPRISED ...]").
  add("Surprised", "text", "\\[SURPRISED\\b", "any", "sfx/Effects/Surprise");
  add("Saving throw", "save", "", "any", "sfx/Effects/Saving Throw");
  add("Critical hit", "text", "\\[(KRAKEN )?CRITICAL( HIT)?\\]", "any", "sfx/Effects/Critical Hit");
  add("Fumble", "text", "\\[(KRAKEN )?(CRITICAL )?FUMBLE\\]", "any", "sfx/Effects/Fumble");
  // FG's [STATUS: ...] lines, and Kraken's own wound lines ("-> Orc: 6 (Wounded)").
  add("Death", "text", "\\[STATUS: dead\\]|\\(Dead\\b|\\b(dies|is dead|has died|slain|is killed|falls dead)\\b", "any", "sfx/Body/Death");
  add("Dying", "text", "\\[STATUS: dying\\]|\\(Dying\\b|is dying|bleeding", "any", "sfx/Body/Dying");
  add("Unconscious", "text", "\\[STATUS: unconscious\\]|\\(Unconscious\\b|falls unconscious|falls down", "any", "sfx/Body/Unconscious");
  add("Badly wounded", "text", "\\[STATUS: (heavy|critical)\\]|\\(Heavy\\b", "any", "sfx/Body/Badly Wounded");
  add("Wounded", "text", "\\[STATUS: (wounded|light|moderate)\\]|\\(Wounded\\b", "any", "sfx/Body/Wounded");
  add("Stabilised", "text", "stabili[sz]", "any", "sfx/Body/Stabilised");
  add("Potion", "text", "potion|drinks|quaff", "any", "sfx/Body/Potion");
  add("Bandage", "text", "bandage|binds? (his|her|their) wounds|first aid", "any", "sfx/Body/Bandage");
  add("Resurrection", "text", "resurrect|raise dead|revive|brought back", "any", "sfx/Body/Resurrect");
  add("Level up", "text", "\\[LEVEL UP\\]", "any", "sfx/Effects/Level Up");
  // Sci-Fi & Starship Tactical SSD cues (Apeira Astra, Traveller): silent unless a sci-fi sound pack provides the folder.
  add("Hull breach alarm", "text", "HULL BREACH", "any", "sfx/Effects/Sci-Fi/Alarms/Hull Breach");
  add("Ship emergency alert", "text", "SHIELDS DOWN!|OXYGEN DEPLETED|BINGO FUEL|OVERHEAT", "any", "sfx/Effects/Sci-Fi/Alarms/Emergency");
  add("Ship alarm (any)", "text", "HULL BREACH|SHIELDS DOWN!|OXYGEN DEPLETED|BINGO FUEL", "any", "sfx/Effects/Sci-Fi/Alarms");
  add("Bulkhead blast door", "text", "\\[BULKHEAD\\].*(SEALED|UNSEALED)", "any", "sfx/Effects/Sci-Fi/Blast Doors");
  add("Ship hull impact", "text", "\\[SSD IMPACT\\]|\\[SSD HIT\\]|\\[SHIP DAMAGE\\]", "any", "sfx/Effects/Sci-Fi/Ship Combat");
  add("Jump drive activation", "text", "\\[FUEL\\].*(Jump|Skein)|jump drive", "any", "sfx/Effects/Sci-Fi/Jump Drive");
  add("Docking clamps", "text", "\\bdocking clamps?\\b", "any", "sfx/Effects/Sci-Fi/Docking");
  add("Airlock opening", "text", "\\bairlock\\b.*\\b(open|cycl)", "any", "sfx/Effects/Sci-Fi/Airlock/Open");
  add("Airlock closing", "text", "\\bairlock\\b.*\\bclos", "any", "sfx/Effects/Sci-Fi/Airlock/Close");
  // Doors on the map, opened and closed: each door's own kind (sfx/Doors/<Kind>/<Open|Close>), switched off here like any trigger.
  add("Doors open and close", "door", "", "any", "sfx/Doors");
  return out;
}

// A campaign's triggers from before the greatsword, hand axe and hobgoblin
// fix (MVT-20261128-147), mended once without resetting the GM's own edits:
// an axe or goblin trigger whose words are still the old default's takes the
// new words, and a greatsword trigger moves just before its sword one while
// that sword trigger's words are still the default (so "sword" no longer
// catches the greatsword first). Any trigger the GM changed is left as it is.
const OLD_MATCH = { Axe: "axe|hatchet|tomahawk", Goblin: "goblin|kobold" };
function mendTriggers(triggers) {
  const out = [...triggers];
  const keys = (folder) => [...WEAPONS, ...MONSTERS].find(([name]) => name === folder)?.[1];
  const sword = keys("Sword");
  for (let i = 0; i < out.length; i += 1) {
    const item = out[i];
    for (const [folder, old] of Object.entries(OLD_MATCH)) if (item.match === old && String(item.sound ?? "").includes(`/${folder}/`)) out[i] = { ...item, match: keys(folder) };
  }
  for (const item of [...out]) {
    if (item.match !== keys("Greatsword") || !String(item.sound ?? "").includes("/Greatsword/")) continue;
    const at = out.indexOf(item);
    const first = out.findIndex((other) => other.on === item.on && other.result === item.result && other.match === sword && String(other.sound ?? "").includes("/Sword/"));
    if (first >= 0 && first < at) {
      out.splice(at, 1);
      out.splice(first, 0, item);
    }
  }
  return out;
}

// The default triggers for weapon folders added since a campaign was saved (Blaster and Laser), each put where the
// defaults have it: just before the next default trigger the campaign still has (else at the end). A trigger the
// campaign already has (by id) is left as it is.
// Blasters and lasers for a campaign saved before them: the Thunder spell's words as they were ("blast" caught a
// "Blaster") take its new ones, then the energy weapons' triggers are added (once: tableServer soundTriggersEnergy).
function energyTriggers(triggers) {
  const thunder = SPELLS.find(([name]) => name === "Thunder")[1];
  return addTriggersFor(triggers.map((item) => (item.match === "thunder|sonic|shatter|boom|blast" ? { ...item, match: thunder } : item)), ["Blaster", "Laser"]);
}

function addTriggersFor(triggers, folders) {
  return addDefaults(triggers, (item) => folders.some((folder) => item.sound === `sfx/Weapons/${folder}/${item.sound.split("/").pop()}`));
}

// The spells' Crit and Fumble triggers and Arcane's Hit, for a campaign saved before them (once: tableServer
// soundTriggersSpells), each in its default place; the GM's own triggers are left as they are.
function spellTriggers(triggers) {
  return addDefaults(triggers, (item) => /^sfx\/Spells\/[^/]+\/(Crit|Fumble)$/.test(item.sound) || item.sound === "sfx/Spells/Arcane/Hit");
}

// The default triggers wanted(item) picks that a campaign's list lacks (by id), each put just before the next default
// trigger the list has (else at the end).
function addDefaults(triggers, wanted) {
  const out = [...triggers];
  const defaults = defaultTriggers();
  const has = new Set(out.map((item) => item.id));
  defaults.forEach((item, at) => {
    if (has.has(item.id) || !wanted(item)) return;
    const next = defaults.slice(at + 1).find((later) => has.has(later.id));
    const where = next ? out.findIndex((other) => other.id === next.id) : -1;
    out.splice(where >= 0 ? where : out.length, 0, item);
    has.add(item.id);
  });
  return out;
}

// What opens, closes, rattles locked, or unlocks a sfx/Doors/... door on the map.
function doorPlays(group) {
  const [, , folder, word] = group.split("/");
  if (folder === "Locked") return "a locked door tried by a player on the map";
  if (folder === "Unlock") return "a locked door unlocked on the map";
  const door = DOOR_KINDS.find((item) => item.folder === folder);
  return `${door ? `a ${door.label.toLowerCase()} door` : "a door with no kind (and any kind with no sounds of its own)"} ${word === "Close" ? "closed" : "opened"} on the map`;
}

// What opens, closes, rattles locked, or unlocks a sfx/Windows/... window on the map.
function windowPlays(group) {
  const [, , folder, word] = group.split("/");
  if (folder === "Locked") return "a locked window tried by a player on the map";
  if (folder === "Unlock") return "a locked window unlocked on the map";
  const win = WINDOW_KINDS.find((item) => item.folder === folder);
  return `${win ? `${win.label.toLowerCase()}` : "a window with no style (and any window style with no sounds of its own)"} ${word === "Close" ? "closed" : "opened"} on the map`;
}

// Every folder Maelstrom listens for, for a sound pack's maker (docs/sound-folders.md, kraken_sound folders):
// { folder, what (what goes in it), core (shipped with the app), plays (what sets it off), wanted (how many to make) }.
function soundFolders() {
  const out = new Map();
  const plays = new Map();
  for (const trigger of defaultTriggers()) if (!plays.has(trigger.sound)) plays.set(trigger.sound, `${trigger.on}${trigger.result === "any" ? "" : ` (${trigger.result})`}: ${trigger.name}`);
  for (const item of catalog()) {
    const loop = item.loop || item.music;
    out.set(item.group, { folder: item.group, what: item.say ? `a voice: "${item.say}"` : String(item.prompt ?? "").replace(/, (fantasy|creature)[^,]*sound effect$|, seamless loop, ambient background sound$/, "").replace(/, impact sound only.*$/, ""), core: CORE.includes(item.group), plays: plays.get(item.group) ?? (loop ? "the GM (ambience, music, a map's sound)" : item.group.startsWith("sfx/Impacts/") ? "a weapon's blow landing on that armour" : item.group.startsWith("sfx/Effects/Traps/") ? "a trap or pit sprung on the map" : item.group.startsWith("sfx/Doors/") ? doorPlays(item.group) : item.group.startsWith("sfx/Windows/") ? windowPlays(item.group) : "the GM, or a quick slot"), wanted: loop ? 3 : 5 });
  }
  out.set("sfx/Effects/Turn", { folder: "sfx/Effects/Turn", what: "a soft chime when your turn comes (turn-chime; turn-console in science fiction games)", core: true, plays: "your turn", wanted: 2 });
  // (A trigger's folder above listed ones, the doors' sfx/Doors, is no folder of its own.)
  for (const [sound, why] of plays) if (!out.has(sound) && ![...out.keys()].some((folder) => folder.startsWith(`${sound}/`))) out.set(sound, { folder: sound, what: "", core: CORE.includes(sound), plays: why, wanted: 5 });
  return [...out.values()].sort((a, b) => Number(b.core) - Number(a.core) || a.folder.localeCompare(b.folder));
}

module.exports = { catalog, defaultTriggers, mendTriggers, addTriggersFor, energyTriggers, spellTriggers, soundFolders, TRIGGERS_VERSION, ENERGY, WEAPONS, SPELLS, ANIMALS, MONSTERS, VOICES, IMPACTS, CORE };
