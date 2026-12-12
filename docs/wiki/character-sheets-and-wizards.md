# Character sheets and wizards

The GM and players can make characters from **Characters**. The game determines which creation options appear. If it offers both, use whichever you prefer. Both open the same kind of sheet.

![A Descending Darkness character sheet](../screenshots/sheet-descending.jpg)

## Character Selection

The sidebar's **Characters** opens Character Selection, for the GM and every player, as in Fantasy Grounds. Every character shows as a card (for the GM, all of them).

- **A card** opens its sheet. A character the GM has **released** opens for a player to look over (nothing is theirs yet); its **Take** button makes it theirs. Characters the GM keeps are marked *The GM's* and cannot be taken.
- **Blank sheet** lets you build by hand. Name the character, enter scores and fill in the remaining fields. Drag records from active books where the game supports it. A custom pack can set starting values and calculate totals for you. Check which choices, rolls and starting gear you still need to enter.
- **Character Wizard** guides you through the steps supplied by the game. You can skip it by choosing **Blank sheet** instead.
- **New character** appears when there is only one route. It opens a blank sheet in a game without a wizard, or starts the wizard in a game that only offers guided creation.
- **Import** brings a character in from a file.
- **Edit mode** (the pencil) shows each card's **Export**, and the GM's **Delete**.

The portrait bar along the top of the screen shows the characters at the table.

### Who holds a character (the GM's)

Right-click a character's portrait (or its card in Character Selection):

- **Give to (a player at the table):** they hold it, and its tokens on every map become theirs. Steve can't come tonight, so Brenda plays Zifnab; next week, give him back to Steve.
- **Release to the players:** no one holds it, and players may open it to look it over, then take it. Use it for pregens when a player's character dies.
- **Keep as the GM's:** no player holds or sees it.

A character stays with its player's account: it is theirs every time they sign in, from the app or any browser.

![The GM's right-click menu on a portrait: give it to a player or keep it](../screenshots/ownership-menu.jpg)

![Character Selection in Chrome: a released character with its Take button](../screenshots/player-take.jpg)

### Your portrait

The portrait and token picker (click the portrait on a sheet) lists the game's portraits and tokens, and has **From my computer…**: a picture (PNG, WebP, JPEG, GIF) or a WebM video portrait of your own. The host keeps it with the campaign and everyone at the table sees it. The picker opens over everything; move it by its handle, or with the arrow keys.

Right-click another character's portrait along the top and choose **Whisper** to start a private message to its player (`/w Name`); only the two of you and the GM read it.

## The character wizards

The host rolls the wizard's dice and shows the results in chat. Some games grant an extra roll for a high starting score. When a pack uses that rule, compare the initial roll and the bonus in chat with the final score on the sheet. Hand-entered scores should include any applicable bonus already.

| Game | What the wizard does |
|---|---|
| Descending Darkness | Kin, class, background and abilities (standard array 17, 14, 14, 13, 12, 8). |
| Apeira Astra | Origin, a major and a minor Path, skills and gear. |
| D&D 5E | Race, class, background, scores, skills, gear (class and background kits, as Fantasy Grounds does) and spells. Follows FG's 5E wizard. |
| D&D 3.5E | Race, class, level and scores. |
| AD&D 2E | Race, class or multi-class, level, scores and 18/xx, or one of your books' pregenerated characters as it is. |
| Castles & Crusades | Follows your Fantasy Grounds C&C wizard extension. |
| Traveller | The lifepath, term by term with the table's dice: characteristics, background skills, education, careers, events, mishaps, promotions, aging, benefits. Only the GM may re-roll characteristics. |
| Basic Fantasy | 3d6 in order, race and class limits, the hit die, 3d6 x 10 gp and the shop, a Magic-User's first spell. |
| Cairn | A background with its names, gear and two tables, attributes, HP, traits, a Bond, the age, the Omen, and 3d6 gold at the Marketplace. |
| Fate Core / Fate Accelerated | High concept, trouble, the phase trio, the skill pyramid or approaches, and stunts; or a pregenerated character. |
| Forged in the Dark | A scoundrel from a playbook; the crew has its own wizard. |

A custom game's core book can supply a wizard in its own `game.json`. Players connecting through a browser get the same steps from the GM. No separate wizard download is needed for that kind of pack.

## The sheet

- Click a skill, save, attack or anything else that can be rolled to roll it. Rolls go to the table's 3D dice and to chat.
- **Drag** races, classes, spells and items from a list or a book onto a sheet, as in Fantasy Grounds. A class arrives at 1st level with its hit points; a race replaces the old one; a spell is bound to its class; an item goes into the gear.
- **The tab rail** along the sheet's right edge switches pages.
- **The buff bar** shows the effects on the character.
- **Supplies** (on the Inventory tab) counts ammunition, potions, rations, torches and the load; see [Bookkeeping and rest](bookkeeping-and-rest.md).
- **D&D 5E** has an **Inspiration** box players may tick.

Each game's sheet adds its own parts: Dread in Descending Darkness, Marks and tricks in Apeira Astra, Moves and progress tracks in Ironsworn, aspects and stress in Fate, harm and load in Forged in the Dark, the Growth tab in Cairn. See [Games](games.md).

![An Apeira Astra crew sheet](../screenshots/sheet-astra.jpg)

## Levelling up

Experience and levelling follow each game's rules. The sheet's level up rolls or adds hit points by the game. Some games grow differently:

- **Apeira Astra:** no levels. Experience buys skills and characteristics with **Improve**; the GM awards **Marks** (Main page, **Award a Mark**, at most six), and the player learns a trick with each.
- **Cairn:** no levels or experience; the **Growth** tab.
- **Fate:** milestones.
- **Forged in the Dark:** xp per attribute and playbook, and advances.

## The party sheet

The party sheet (sidebar, **Player > Party**) holds the party's members, coin and items.

![The party sheet, named The Lantern Company, and its banner token on the map](../screenshots/party-token.jpg)

- **XP:** award XP, and drop quests and encounters on its XP tab. `/award 50` in chat awards XP too.
- **Hand out** coin and items to the characters.
- **The group roll:** a check, save or skill for everyone, rolled for them or asked of the players.
- **Rest the party:** a short or long rest for everyone.
- **The party's name and token:** name the party and press **Change token**: banners and flags, fantasy groups, a caravan, investigators and monster hunters, a sci-fi crew, a squad, or any token. Drag the token onto a big map (a city, a region) to mark where the party is. There is one a map, and dropping it again moves it.
- **Containers:** drag an item onto a backpack (or a sack, a bag of holding...), or pick it from **Put in…** beside the item. Drop the backpack and everything in it is dropped with it; Pick it up and it all comes back.
- **The stash (Inventory tab), for trading:** drag an item from your inventory onto the stash to put it in; another player drags it onto their inventory, or presses **Take**. Chat says who put and took what.
- **Party from who's here** fills the party with the characters at the table, the GM's own included.
- Some games add a tab: Cairn's **Growth**, Fate's **Milestones**, Forged in the Dark's **Crew**.

## Parcels and treasure

**Campaign > Parcels:** drop items in, add coins in the game's money, then **To the party sheet** or **Give** to a character. A random table can roll straight into a parcel. Items can be unidentified; see [Records, books and packs](records-books-and-packs.md#identifying-items).

## Starships

In *Traveller* and *Apeira Astra*, **Starships** (sidebar) holds the campaign's ships. Make one from a design, let the crew take stations with their characters, and put the ships on the tracker; gunners fire from the ship's sheet (target, range, Fire). **On the map** puts a ship's token on the open map (the range is then read from the map), and **Deck plans** opens its decks as maps with walls and doors.

## Ability cards

Players can show their spells and weapons as painted cards: turn on **Ability cards** in Settings. See [Joining a table](players-joining.md#ability-cards).

![Ability cards: the GM's window](../screenshots/cards-gm.jpg)
