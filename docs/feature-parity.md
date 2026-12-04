# Feature parity: Kraken VTT against Fantasy Grounds and Foundry

Kraken must not be second to any VTT. This is the standing checklist: every
feature Fantasy Grounds (CoreRPG and its rulesets) or Foundry VTT (v14 core,
dnd5e) has, whether Kraken has it, and the best way to build what is missing
(the better of the two, done more intuitively). Audited 2026-11-15 from FG's
CoreRPG/5E source, Foundry's core source and Kraken's code; IDs below are used
in commits and PLAN.md. Keep it current: when a gap closes, mark it Done with
the release.

Status of the work (2026-11-20, 0.1.0-beta.1):

| Area | Done | Open |
|---|---|---|
| Targeting, attacks, damage, effects, conditions, token effect visuals, light-source effects, area templates | Done (alpha.91): the targeting work (docs/targeting-actions-design.md) | |
| Session and platform | S1 reconnect, S2 hosting/invites, S4 pause, S5 player controls, S6 pull view, S8 campaign management (alpha.91) | S3 and S7 partly; S9, S10 |
| Maps and tokens | M1-M10 (alpha.91) | M11 partly; M12, M13 |
| Records and content | R1-R7 (alpha.91; R4 = S3) | R8 (= S8), R9, R10 partly |
| Resource tracking (GM's ask) | Done (alpha.91): bookkeeping (ammunition, consumables, rations and water, light from the pack, encumbrance and bag space, each with a GM switch) and D5 rest | |
| Dice, chat and combat | D1-D10 (alpha.91) | the smaller items still open |

## Foundry side by side, played (2026-12-03)

The same small 5E fight run in both: Foundry 14.369 with dnd5e 6.1.2 and no
automation modules (the Kraken Audit 5E world), and Maelstrom on a fresh
profile with the SRD 5.2.1 books. A fighter, a wizard and a cleric against two
goblin warriors: an attack, its damage, Bless on two allies, the cleric hit
while concentrating, and a Fireball on both goblins. Then the character sheet,
the token's right-click menu and a new GM's first run.

**The fight: Maelstrom does more on its own.**

| Step | Foundry (dnd5e, no modules) | Maelstrom |
|---|---|---|
| Attack against AC | Hit or miss marked on the card, with the target's AC | Same: HIT 19 vs 15 on the card |
| Damage | A tray on the card: the GM presses Apply, with -1, 0, 1/4, 1/2, x1, x2 per target | Put on the target by itself (Settings: autoApply), and the card keeps 1/2 and x2 buttons to correct it |
| Bless | The card has an Effects tray: the GM presses Apply; +1d4 then joins attacks and saves | Lands on both targets when cast, 10 rounds, +1d4 on attacks and saves |
| Concentration | The caster gets a Concentrating: Bless status; damage posts a DC 10 button to roll | Damage rolls the save by itself; a failure ends Bless on every ally. **Nothing on the caster shows it is concentrating** |
| Fireball | The area is placed by hand, targets picked by hand, each rolls from a Save button, then Apply | Targets everyone in the 20 ft radius, rolls each save, applies full or half |
| Spell areas that stay | v14 areas are regions with behaviours (an effect on whoever enters, difficult terrain, antimagic) | One-time targeting only |

**What Foundry does better, ranked (what to build):**

1. **Character sheet presentation.** Foundry's 5E sheet: a banner of art behind
   the name, a level badge with an XP bar, ability scores as shield-shaped
   badges, the portrait framed with AC on a crest, HP and hit dice as coloured
   bars beneath it, a Favourites list with each item's icon and its to-hit,
   skills with proficiency dots, armour, weapon and language proficiencies as
   pill tags, and race, background and creature type as picture cards.
   Maelstrom's sheet reads as a form: labelled text boxes, one colour, a few
   small dice icons. Foundry also fits abilities, every skill, saves and the
   favourite attacks in one view; ours scrolls, with skills on their own tab. Build into the core sheet so every game gets it, our own
   art and icons (feedback: core UI, rulesets layer on).
   **Started 2026-12-03:** sheet styles, each person's own choice (Settings > Themes > Character
   sheets): Ledger (the standard sheet) and Herald (banner header, crested portrait, ability
   shields, a colour per section, round proficiency marks, bright HP bar), CSS over the same
   sheet in src/core/frame/herald.css. Still to do: favourites with item icons, everything in
   one view, banner art.
2. **The token's right-click menu.** Foundry: a ring of icon buttons round the
   token (elevation, visibility, a palette of 44 status icons, target, add to
   combat, movement kind, settings). Maelstrom: a text list beside the token
   (light, size, name, hide). Done (started): right-click is now a ring
   (src/table/TokenHud.tsx): elevation, light palette, hide, the gear (the whole
   old menu); combat, target, effects (its buff bar), sheet; in a fight a box
   under it takes -7 as damage and +7 as healing. `kraken_token_hud`;
   verify-token-hud-ui. Still to do: a grid of condition icons one click away
   (the effects button shows the buff bar and its +).
3. **Guided first run.** Foundry has eight tours in the app (welcome, user
   interface, sidebar, canvas controls...) and its first world opens with
   Getting Started and Inviting Your Players cards in chat. Maelstrom's start
   screen links the Quickstart and Tutorials pages of the wiki, but nothing
   in the app walks a new GM through it. Done (1.0): a Getting started checklist that ticks itself and a six-stop tour (src/ui/GettingStarted.tsx).
4. **Concentration shown on the caster.** Maelstrom tracks it correctly and
   ends it everywhere, but the caster's token and tracker row show nothing.
   Add a Concentrating effect (the concentration icon already exists in the
   effect icons).
5. **Rich chat cards.** Foundry's cards carry the item's icon, its
   description folded, and pills for level, school, components, range and
   area, with Save, Damage and Area buttons on the card. Maelstrom's are
   labelled text lines with tags.
6. **Spell areas that stay on the map** (Spirit Guardians, Cloud of Daggers,
   Web) with what happens on entering.

**Bugs found on the way:**

- Fixed: an enemy targeted was drawn in the attacker's colour (green for the
  party); now red (src/App.tsx).
- Open: an SRD 5.2.1 creature's conditional damage is added to every hit. The
  goblin warrior's scimitar reads "plus 2 (1d4) Slashing damage if the attack
  roll had Advantage", and the tracker rolls 1d6+2 + 1d4 every time
  (shared/dnd5e/rules.mjs npcAttacks keeps the "plus ... if" clause). Foundry
  keeps that 1d4 as its own button in the text.

## FG maps from a module or pack (2026-11-21, played with Ghosts of Saltmarsh)

| FG | Maelstrom | State |
|---|---|---|
| Walls, doors, secret doors, one-way walls | Walls with Foundry senses | Done |
| Terrain walls (see into, not through) | Limited walls, never doors | Done |
| A newer module's picture placed from its top left | Every layer read from the picture's place | Done |
| Pins (shortcuts) to story, maps, encounters | Map pins that open them, named for the entry | Done |
| Encounter spots on the map | Tokens where FG put them | Done |
| Lighting switch, ambient light and colour, ambient mask | Scene darkness, ambient tint, lit areas | Done |
| Default grid (on, no size) | 50 px | Done |
| Distance per square (`distancebaseunit`) | Uses the image's distance when the record has no explicit scale | Implemented locally; FG map and grid regression checks pass |
| Token lock, player drawing switch | Movement lock on first open; Players may draw on the map (Scene settings, `kraken_scene_settings playerDrawing`) | Done |
| Text and picture layers' own lighting switches | Lit labels under the darkness, unlit tiles above it | Done |
| Vision preview | The GM's player preview on first open | Done |
| Link scale (`linkscale`, 2 maps) | Unknown: FG keeps it in its engine, not its ruleset code | Open: meaning to confirm in FG |

## Live comparison baseline (2026-11-21, Pacific)

Maelstrom's target is Fantasy Grounds' discoverability and functional coverage with modern tabletop rendering. Keep the layout familiar to GMs and players and give Maelstrom its own visual design. Use **Race** in place of the 5E term for character origin across Maelstrom's ruleset UI. Keep other ruleset terminology, including Descending Darkness's **Kin**, and continue to read existing imported data keys.

| Workflow | Observed or verified | Work to do |
|---|---|---|
| Select and launch a ruleset | Fantasy Grounds' 5E campaign shows its ruleset, extensions, theme, and Play together. Maelstrom's Saltmarsh Playtest has a searchable ruleset picker, campaign settings, and Play. Its picker uses the fixed catalog in `shared/rulesets/registry.mjs`. | Prove a new Maelstrom ruleset can be placed in a folder, discovered at setup, and selected without rebuilding. Its package must provide the sheet, records, actions, and automation to the GM and player clients. Test 5E general initiative and AD&D 2E weapon or spell initiative against the same tracker. |
| Find 5E records | Fantasy Grounds groups Modules, Assets, Books, and Sound Sets under Library. Both tables expose these tools, the combat tracker, the party sheet, and the main record groups. The installed Maelstrom Beta 1 shows Species in the sidebar. The current source uses Races in the record index and Race on the 5E sheet and wizard. Fantasy Grounds shows Feats on its 5E sidebar. Maelstrom hides the Feats entry if its visible records contain no feats. The two live campaigns had different content active. | Verify the Race label in a build of the current checkout. Compare the same active books and the GM and player sidebar before deciding which lists should stay visible when empty. |
| Open an imported map | Maelstrom's live Saltmarsh test campaign opens Lizardfolk One Players from its pack and exposes pins, Share, line of sight, and a player preview. This run did not open the corresponding map in Fantasy Grounds. A regression fixture confirms an FG image's distance now reaches the Maelstrom scene grid. | Open the same adventure and map on both tables. Compare coordinates, grid and ruler, pin destinations, encounter tokens, lighting and layer order in both GM and player views. |
| Import complete content | Maelstrom already has `.kpack` and FG module readers, a Foundry Adventure Bundler reader, and Universal VTT map import. The live check exercised an already-installed Saltmarsh pack. | Verify module, full campaign or world, and asset-pack import independently for Fantasy Grounds and Foundry. Check preserved folders and links, content ownership and visibility, and repeat imports for duplication or lost GM edits. |
| Compare scene rendering | Foundry v14 documents a PixiJS/WebGL layered canvas. Maelstrom now shares one Three.js TSL fog shader across WebGPU and WebGL2. Chrome pixel checks cover visible, explored, and unexplored areas and GPU loss on both backends. Lighting and several other overlays still use SVG. | Measure the same layered, animated scene for loading, pan and zoom, lighting, fog, and frame times from both seats. Use a busy scene to check the cost of rebuilding and uploading fog masks before expanding GPU lighting. |

Foundry references: [Canvas API](https://foundryvtt.com/api/v14/classes/foundry.canvas.Canvas.html), [Adventure Documents](https://foundryvtt.com/article/adventure/), and [Adventure Bundler](https://foundryvtt.com/packages/adventure-bundler).

### Map renderer technology review

The map renderer draws and composites tiles, tokens, lighting, fog, and weather
for the GM and each player. The fog implementation uses
[Three.js WebGPURenderer and TSL](https://threejs.org/manual/pages/webgpurenderer)
to share the blur and blending passes between WebGPU and WebGL2. Compare a
shared map renderer against this pass and
[PixiJS](https://pixijs.com/8.x/guides/components/renderers) before expanding
it. Include visual fidelity, frame timing during movement, texture memory,
and behavior when the GPU backend is unavailable.

A Chrome capability probe found WebGPU available on localhost and an HTTPS
origin and unavailable on an HTTP private-IP origin. WebGL2 was available in
all three. Test the WebGPU path on secure origins and include the existing
plain-HTTP LAN join flow when evaluating a compatibility backend.

### Ruleset package acceptance test

The engine discovers Maelstrom-format rulesets from a folder and loads the selected package by its declared ID. A test package must appear in campaign setup after installation and provide its own sheet, record lists, and roll behavior to both the host and browser player. The same test must work with a package ID the engine has never seen before, without editing the registry or rebuilding the application. The common tabletop supplies the rendering, campaign, and action interfaces. Each package owns the game-specific choices and can reuse shared components.

## Asked by the GM (2026-11-15): Done (unreleased)
- Resource tracking, each with a GM option to turn it off ("fun mode", Settings > Bookkeeping, `kraken_table_options bookkeeping`):
  - ammunition spent per attack (arrows, bolts, bullets, sling stones, a firearm's magazine), refused when out, low warning, recovery after a fight per ruleset (5E half; Traveller none) offered on the sheet
  - consumables used: potions, scrolls, charges, kits; from the sheet or dragged onto a creature (healing lands on it)
  - rations and water per day on the calendar and per long rest (never twice for a day), the ruleset's penalty for going without (5E Exhaustion, 3.5E Con check or nonlethal, BF hit points, Cairn Deprived then Fatigue; 2E, C&C and Worldbuilding: a note to the GM)
  - light sources from the pack (a torch, a lantern's flask of oil, Cairn's uses) when lit; the existing light effects burn them down
  - encumbrance and bag space per ruleset (weight with coin weight, slots, the rules' own numbers), containers with capacity (bag of holding weightless), the penalty as an effect on the creature; BF's movement and Cairn's full inventory switch off with it
  - Applied on rolls: ATK and SAVE components (5E Exhaustion's -2 a level on the tracker's attacks and saves, proven in check-bookkeeping; 2E's and Traveller's -1 to hit). Not yet: the 5E variant's disadvantage (DISATK, DISCHK, DISSAV) is shown, not rolled: D2's ADV/DIS comes from the chat bar's chips, not from effects; SPEED, CHECK and SKILL components (speeds, 3.5E's check penalty, Exhaustion on checks and sheet rolls out of a fight) are shown, not read by any roll or move; C&C's load keeps SiegeCore's own on/off setting; Traveller's load (its gear has no masses) and Forged's load (chosen on its own sheet) are not counted; a lantern burnt out is lit again by hand (another flask). The C&C, Fate, Forged and Worldbuilding sheets (custom, core UI stage 5's) show no Supplies yet: the tools, rests, the party's and tracker's rest buttons work there now.

## Maps, scenes and tokens

Kraken already at or ahead: map windows with pop-out and Share, square and hex grids, zoom/pan/fit/find, GM mask (fog) reveal, walls with doors/secret/windows/terrain/one-way/proximity, line of sight per player (within 1% of Foundry), darkvision family, map lights with animation, scene darkness, shapes and drawings by players, notes and pins linked to story, layers and groups, image tiles, token facing, hidden tokens, snapping, wall blocking, scene switching with private prep, pings, FX weather, FG/Foundry map import, death markers.

| # | Gap | Kraken today | Best solution | Priority |
|---|---|---|---|---|
| M1 | Shared ruler, waypoints, diagonal rule | right-drag ruler local only; diagonal fixed at 1 (MapView.tsx:846) | ruler message to all in the measurer's colour, click for waypoints with leg and total labels, scene option 1 / 1.5 / raw | Done (alpha.91), High |
| M2 | Who sees names and health | dot only, health and real names sent to every seat (mapState.cjs:690-704) | FG's options (GM/NPC/PC: bar, bar on hover, dot, off; names off/hover/always) filtered in publicToken; per-token unidentified name | Done (alpha.91), High |
| M3 | Explored fog on the host | localStorage per browser | per scene per player in map state, saved, GM "Reset explored" | Done (alpha.91), High |
| M4 | Senses beyond darkvision | none | parse blindsight, tremorsense, truesight, devil's sight; apply in viewFor | Done (alpha.91), High |
| M5 | Undo a move, path this turn | none | per-token move list, Ctrl+Z own last move, GM any; faint path and sum | Done (alpha.91), High |
| M6 | Pull players' view | none | Shift+ping pulls (with session agent: S6) | Done (alpha.91), High |
| M7 | GM approval of locked moves | locked = refused | request with path, GM Accept/Cancel strip | Done (alpha.91), Medium |
| M8 | Elevation | none | elevation in feet, Alt+wheel, badge, 3D distance | Done (alpha.91), Medium |
| M9 | Map Studio regions at the table | bridge sends regions: [] | traps/pits pause and tell the GM, difficult terrain cost, teleport | Done (alpha.91), Medium |
| M10 | Map sound sources, animated (webm) maps | one sound per scene; img only | positional sounds muffled by walls (Web Audio); video background for .webm | Done (alpha.91), Medium |
| M11 | Drag path cost and speed colouring | straight line | path with cost, coloured by the sheet's speed (warn) | Partly: the drag measures a straight line, not a routed path; Medium |
| M12 | Token vision panel | dark-sight distance only | sight on/off, angle, mode | Done (unreleased): Gives sight on/off and a sight angle (a cone on its facing) in the GM's token menu and kraken_token_update; modes are the senses line (M4); `check-map-play` "ok token vision"; Medium |
| M13 | Preload scene, players on different maps, Universal VTT (.dd2vtt) import | none | Foundry preload; per-player map; UVTT reader | Partly: Universal VTT import done (unreleased: .dd2vtt, .df2vtt, .uvtt with walls, doors, lights and grid; `scripts/verify-uvtt-map-ui.mjs`); preloading and players on different maps still open; Medium |

Smaller: random token images, width/height/scale tokens, hex snapping for big tokens, act on several tokens at once, darkness lights, grid alignment tool, follow-token camera, scene levels.

## Records, library and content

Kraken already at or ahead: module activation and sharing with players, record lists for every type, reference manuals with cross-book links, share a record with everyone, player and GM notes, assigning and splitting loot, party sheet inventory/XP/coin, FG .mod and character import, calendar and time.

The big gap: beyond characters, notes and the party sheet, every record is read-only in the interface (New makes a blank record nobody can fill).

| # | Gap | Kraken today | Best solution | Priority |
|---|---|---|---|---|
| R1 | Edit, duplicate, delete records in the UI | RecordWindow displays only; New is dead | FG's lock pencil; fields from the manifest's record schema or a generic editor; Duplicate, Delete with undo, Copy to campaign for book records | Done (alpha.91), High |
| R2 | Campaign story and one rich text editor | module story read-only; notes are a textarea | story records with pages (text, image, book page); one contenteditable editor (headings, lists, tables, boxed read-aloud, image and link drop) saved in FG's tag set; used for notes too | Done (alpha.91), High |
| R3 | Random tables done properly | adventure tables only, one level | shared engine from FG: inline [2d6], [Nx], nested tables, columns, secret rolls, link results as cards; Roll on every table; editor and paste import | Done (alpha.91), High |
| R4 | Share with one or chosen players (= S3) | gm/owner/all; pictures to all | visibility = gm / all / list of names; eye menu; drop on a portrait; pictures and story too | Done (alpha.91), High |
| R5 | Item identification | fields hidden | Identified toggle; players get nonid name/notes, stripped on the host | Done (alpha.91), High |
| R6 | Encounter builder, placement, random encounters | module encounters only | campaign battle records (NPCs, counts, faction), XP/CR total, Place on this map, dice counts, End encounter awards XP | Done (alpha.91), High |
| R7 | Links everywhere (record text, chat) (= D3) | links dead in campaign records; no chat drop | follow links in every record; drop a link in chat posts a card | Done (alpha.91), High |
| R8 | Campaign backup, restore, export (= S8) | one .bak | dated snapshots, Restore, Export/Import .zip, export records as .kpack | Partly: no import of a campaign .zip, no records exported as .kpack; Medium |
| R9 | Parcels as records, quests, locations | typed parcel names; quests are XP rows | parcel records with full item links and coins; quest records dropped on the XP tab; locations as story with a map pin | Partly: locations have no map pin; Medium |
| R10 | Campaign options from manifests, session log | a few table options; 2000-line chat | Options tab from each manifest's option list; per-session chat archive with search | Done (unreleased): Settings > Game Options from shared/rulesets/gameOptions.mjs (5E's house rules, C&C's SiegeCore options kept in its Game Settings record; players read-only); session log done. 3.5E and 2E's own FG options (HRCC, HRFF, crit type, death's door) wait on their rules in combat.cjs; Medium |

Lower: full-text search across books, GM's own handout images (drop a file on Images), Foundry JSON import, shop, story templates, PDF pages, category editing.

## AD&D 2E against FG's 2E ruleset, control by control (2026-11-21)

Audited from FG's installed 2E.pak and CoreRPG.pak (every control of the six sheet tabs and both combat
trackers) and the running FG campaign; Maelstrom's side from shared/adnd2e and the tracker. Built through
the 2E ruleset's manifest and rules (the core only gains general abilities any ruleset can use); the layout
may follow FG, icons and art are Maelstrom's own.

| # | FG 2E | Maelstrom before | Status |
|---|---|---|---|
| E1 | INIT on each weapon row: d10 + its speed factor alone, [MOD: weapon], the entry's inititem | none | Done (unreleased) |
| E2 | Nonweapon proficiencies: a die and a value each (ability score + class, stat, racial, armor, skill, misc), a detail window (type incl. percent) | a text box | Done (unreleased): the ability (changeable) and a misc modifier on each row, its target beside its die |
| E3 | Sheet initiative roll (no weapon): d10 + initiative.total | tracker only | Done (unreleased) |
| E4 | Surprise: value (base 3 + mod + temp) and its roll, d10 + Dex reaction adj + SURPRISE effects, surprised at or under | none | Done (unreleased): the sheet, the tracker header, SURPRISE effects |
| E5 | Delay as a general button (sheet and tracker header) for the active creature: to the end of the round | tracker row only, on its turn | Done in the tracker header (unreleased) |
| E6 | Tracker header for players: Surprise, Init, Delay | GM header only; player row init | Done (unreleased): the manifest's tracker.ownActions |
| E7 | A player rolls initiative once a round (initrolled); the GM may reroll; a forced reroll is announced | rerolls freely | Done (unreleased): Shift-click forces |
| E8 | Spell initiative: casting time, and a Casting (C) effect broken by damage | none (spells are a text list) | Done (unreleased): an initiative button by each spell with a casting time |
| E9 | INIT effects add to initiative | no | Done (unreleased) |
| E10 | NPC initiative: its highest weapon speed factor (size/speed option, default on); PC vs NPC side option; Roll PC init; Clear all | d10 + init only | Done (unreleased): speed factor, one roll a side (Settings), Roll PC init, Clear init |
| E11 | The weapon an entry rolled with is announced at its turn | no | Done (unreleased) |
| E12 | Ability table rolls: Open Doors (and locked), Bend Bars, System Shock, Resurrection Survival, Learn Spell, Spell Failure | shown, not rolled | Done (unreleased) |
| E13 | THAC0 double-click: a basic attack roll | THAC0 shown | Done (unreleased): a click |
| E14 | Weapon proficiencies with to-hit and damage adjustments applied to chosen weapons (specialization) | names list; specialization in rules | Done (unreleased): rows with Hit and Dmg, on the weapons each covers (by name or group) |
| E15 | Features and traits lists (race, class, kit abilities) with links | notes | Done (unreleased): a row per feature (race traits, class features up to level) and links to the race, class and kit records |
| E16 | Spells as rows: memorize into slots, cast (attack, save, damage, heal, effect), initiative | slots a day; names list; Cast per spell (slots, saves, damage, effects) | Done (unreleased): Cast and initiative per spell; memorized copies per spell, cast from them, back on a long rest |
| E17 | Quick notes on the Actions tab; THAC0 matrix (AC -10..10) | none | Done (unreleased): the THAC0 matrix, a Quick notes box on the Combat tab |
| E18 | Ability and save details: base, base override, adjustment, temporary | misc only | Done (unreleased): rolled, Adj, Temp, Set for abilities; Temp and Set for saves |

## Dice, chat and combat flow

Kraken already at or ahead: seeded host dice engine, 3D dice, tray with right-click roll N, custom dice and dice packs, dice tower, whispers and reply, emote/OOC/mood/story/vote, ready check after a break (/readycheck, /rc, the party sheet), speak as, roll cards and drag a damage/heal line onto a creature, drag chat into notes, initiative (all/NPCs/own), sort/turns/rounds/undo, hide NPCs, turn chime and banner, add from list/map/encounter/party, damage/heal on rows, death markers, 5E death saves, XP awards.

| # | Gap | Kraken today | Best solution | Priority |
|---|---|---|---|---|
| D1 | Modifier stack every roll reads | one number in ChatDock local state; sheet and tracker rolls ignore it | per-seat host stack (6 labelled slots + total), applied to every roll the seat starts, listed in the card | Done (alpha.91), High |
| D2 | ADV / DIS / +2 / -2 and ruleset presets | 5E sheet select only | toggle chips beside the modifier box, each used once; presets per manifest (5E cover, crit, max, half) | Done (alpha.91), High |
| D3 | Links in chat | none | link {kind,id,name} on chat lines; drop any record or picture into chat; click opens, drag carries | Done (alpha.91), High |
| D4 | Speaker portraits in chat | GM icon only | stamp recordId when speaking as a character/NPC, draw its portrait, drag opens the sheet | Done (alpha.91), High |
| D5 | Rest per ruleset | Done (unreleased): `kraken_rest`, each game's `bookkeeping.mjs` rest (5E Hit Point Dice, HP, half the dice back, slots, death saves, Exhaustion, concentration, effects that end on a rest, a ration; 3.5E/2E/BF/C&C natural healing and spells; Traveller 1D + END; Cairn's rest and sleep), on the sheet, the party sheet, the tracker after End and the Cards window | short/long rest hooks per ruleset (hit dice, HP, slots, effects ending), on sheet, party sheet and tracker | Done (alpha.91), High |
| D6 | Party rolls with skills, ask the players | attributes only, host rolls | checks/saves/skills; "roll for them" or "ask the players" prompt cards; summary line | Done (alpha.91), High |
| D7 | Group initiative | each entry rolls | option each / by kind: one roll per NPC kind | Done (alpha.91), High |
| D8 | Roll tables to chat, /rollon | adventure tables, always GM-only | /rollon with visibility, nested tables, campaign and pack tables, roll button | Done (alpha.91), Medium |
| D9 | Inline rolls in text | none | [[1d20+3]] and NdS+M chips in books, story, notes, chat | Done (alpha.91), Medium |
| D10 | Combat options | hard-coded | NPC health to players (off/status/bar/numbers), skip the dead, NPC numbering, Delay/Act now | Done (alpha.91), Medium |
| D1 | Modifier stack every roll reads | one number in ChatDock local state; sheet and tracker rolls ignore it | per-seat host stack (6 labelled slots + total), applied to every roll the seat starts, listed in the card | High. Done: electron/modifiers.cjs, each seat's stack kept by the host (6 labelled slots and the total; a number, a chat roll or an effect dropped on the box, right-click takes one off, /mod), read by every roll the seat starts in one request (FG's lock: a full attack's rolls all read it), then cleared; the card lists it; kraken_modifiers; check-modifiers |
| D2 | ADV / DIS / +2 / -2 and ruleset presets | 5E sheet select only | toggle chips beside the modifier box, each used once; presets per manifest (5E cover, crit, max, half) | High. Done: the game's keys as chips under the tray (shared/rulesets/modifiers.mjs; a manifest's dice.modifiers lists them: 5E ADV, DIS, +2, -2, Opp, Cover, S. cover, Crit, Max, Half; Traveller and Apeira Astra Boon, Bane...), each used once by the next roll that reads it; ADV and DIS cancel; the 5E sheet's advantage select removed |
| D3 | Links in chat | none | link {kind,id,name} on chat lines; drop any record or picture into chat; click opens, drag carries | High. Done: link on chat lines (the quick slot link shape), dropped into the chat's entry; a chip that opens only what the seat may see, drags on; unidentified items by their unidentified name; the GM's Share posts the record's words as the players know it; kraken_chat_send link, share |
| D4 | Speaker portraits in chat | GM icon only | stamp recordId when speaking as a character/NPC, draw its portrait, drag opens the sheet | High. Done: the host stamps recordId on lines spoken or rolled as a character, or by the GM as a creature (/id, the tracker); its portrait drawn, a click opens it, a drag carries it |
| D6 | Party rolls with skills, ask the players | attributes only, host rolls | checks/saves/skills; "roll for them" or "ask the players" prompt cards; summary line | High. Done: the party sheet's group roll for every game (its manifest's checks, saves and skills), each member through their own sheet roll; Roll for them, or Ask the players: a card each owner rolls from (their own modifier box), the GM for anyone, the summary when all have rolled; kraken_party_group_check mode, prompt-roll |
| D7 | Group initiative | each entry rolls | option each / by kind: one roll per NPC kind | High. Done: the table option initGroup each / kind (one roll per kind, its copies sharing it), for every game's initiative branch |
| D8 | Roll tables to chat, /rollon | adventure tables, always GM-only | /rollon with visibility, nested tables, campaign and pack tables, roll button | Medium. Done: /rollon, nested tables, campaign and pack tables and the window's Roll were the records work; a player's table roll now follows their roll mode, and a result's links are chips on the card |
| D9 | Inline rolls in text | none | [[1d20+3]] and NdS+M chips in books, story, notes, chat | Medium. Done: shared/text/inlineRolls.mjs, src/ui/InlineRolls.tsx: [[1d20+3 #label]] and bare dice as chips in chat, books, adventures' stories, records, story pages and notes (kept as typed when saved); a click rolls as /roll would (the speaker, the modifier box) |
| D10 | Combat options | hard-coded | NPC health to players (off/status/bar/numbers), skip the dead, NPC numbering, Delay/Act now | Medium. Done: the token health option (off, dot, bar, numbers) also sets what the tracker shows players; skipDead (enemies, all, off); npcNumbering (append, random, off); Delay and Act now on tracker rows; Settings > Combat |

Smaller: formulas with spaces and #label (done); dice modifiers rr, xo, min, max, cf, ms (done); roll-mode selector in the chat bar (done: kept by the host per seat, every roll the seat makes); chat export and archive (done: the chat's export for every seat, the GM's Session Log with each sitting archived in the campaign folder); /gm alias, /help note that /r rolls (done); chat languages; quick-slot pages; turn timer (open).

## Added in 0.1.0-beta.1

| Feature | Fantasy Grounds | Foundry | Maelstrom |
|---|---|---|---|
| Who holds a character | the GM assigns a PC's owner | per-user ownership levels | right-click a portrait or card: Give to a player (tokens follow), Release (players look it over, then Take), Keep; held by the account; `kraken_characters` give, release, keep |
| Settings that follow the player | per machine | per browser (client settings) | kept by the host with the account: UI scale, window places, sidebar, chat size, map toolbar; the app or any browser |
| The party on a big map | party token from the party sheet | a party actor's token | the party sheet's name and token (14 pictures or any token), one a map, sized to show; `kraken_party_edit` |
| Party stash and trading | party sheet inventory | an item pile module | drag into the party sheet's stash, another player drags it out or Takes it; chat says who; `kraken_party_stash` |
| Size a token from the map | token scale with the wheel | the token's config | Ctrl+wheel over a token, a tenth a notch, a quarter square to 50 squares |
| Library filed for finding | module categories | compendium folders | Modules and Books by kind, then series, with covers; Assets by kind; lists by type or by book |
| Local AI for the assistant | none | modules | Ollama or LM Studio at an address, no key |

## Session, players and platform

Kraken already at or ahead: accounts with lockout, pop-outs and remembered window places on other monitors, per-player volumes by kind, chat sound triggers, quick slots with macros, votes, read-aloud, Message of the Day, updater, LAN/offline, large-map tiling, colours and speak-as.

| # | Gap | Kraken today | Best solution | Priority |
|---|---|---|---|---|
| S1 | Automatic reconnect | onclose resets to the join screen (useSession.ts:619) | retry with backoff, "Reconnecting..." banner, reuse the account token; 30-60 s grace on the host before "away" | Done (alpha.91), High |
| S2 | Internet hosting without router setup, invite links | addresses + forwarded port | UPnP/NAT-PMP option, invite link with password in the URL fragment, copy + QR; Find a game on maelstromvtt.com (listed games, players' history, maelstrom:// links), docs/find-a-game.md | Done (alpha.91; Find a game unreleased), High |
| S3 | Per-player sharing and permissions | visibility gm/owner/all; pictures to all only | {default, users:{name:level}}; "Share with..." menu; drop a window on a portrait to share with that player; showImage/map-share to chosen players | Partly: no per-player levels, and a shared map still goes to everyone; High |
| S4 | Pause the game | none | GM button and /pause: players' veil, host refuses moves/rolls | Done (alpha.91), High |
| S5 | Players-window controls | /kick only, no ban | right-click Kick, Ban (kept per campaign), Ring bell, Share, View as; /afk and idle dim | Done (alpha.91), Medium-High |
| S6 | Pull players to my view | sharing opens the window only | view-pull with centre/zoom, Shift-ping, scene-title card | Done (alpha.91), Medium |
| S7 | Settings for this screen | /scaleui only | UI scale and text size sliders, global reduced motion, colour-blind-safe palette with letter marks, rebindable shortcuts (Controls panel) | Partly: UI scale only (beta.1, and with every other setting on the screen it follows the player's account to the app or any browser), no text size, reduced motion, colour-blind palette or shortcuts; Medium |
| S8 | Campaign management, backups, logs | create/pick only; one .bak | rename, duplicate, export zip, delete to recycle bin, open folder; rolling backups + Restore; rotating log + Open logs | Done (alpha.91), Medium |
| S9 | Playlists and synced music | folder plays randomly, unsynced | playlist record (order/shuffle/repeat/crossfade), startedAt so late joiners hear the same bar, Now playing | Partly: a music folder plays in order or shuffled, repeats or stops (Sound window, kraken_sound order/repeat/playlist), and every seat joins a track at the same moment (the host sends how far in it is; `check-sound`, `verify-music-sync-ui`) (unreleased); a playlist's tracks cross-fade (the next asked for 4 s before the end, by the GM's screen whether or not the Sound window is open; `verify-music-sync-ui`); a playlist record of hand-picked tracks still open; Medium |
| S10 | Mobile and tablet players | no touch handling | pointer pan, pinch zoom, long-press menu, 44 px targets, narrow tabbed layout | Partly: one-finger pan, two-finger pinch zoom and 44 px targets on a touch screen (map tools, window buttons, token menu, sidebar, quick slots) done (unreleased; `verify-touch-ui`); the long press is the browser's own right-click (to try on the GM's touch laptop); a narrow tabbed layout for phones still open; Medium |

Later: first-run GM checklist and tour, View as player X, Assistant GM role, session timer, light/high-contrast themes, positional map sounds, i18n extraction, add-on API on the manifests, voice/video (needs HTTPS; Discord covers it).
