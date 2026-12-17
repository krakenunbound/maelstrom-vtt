# Campaigns and backups

A campaign is one game you run: its ruleset, its characters, its maps, notes and story. This page covers making campaigns, choosing a game, the campaign menu, and the backups Maelstrom makes for you. Campaigns are saved as you play, in Maelstrom's data folder (`%APPDATA%\kraken-vtt` on Windows, `~/.config/kraken-vtt` on Linux).

![The start screen](../screenshots/start-keep.jpg)

## Making a campaign

On the start screen choose **My Campaigns**, then **New campaign**:

- **Name:** whatever you like.
- **Game (ruleset):** the game decides the character sheets, the rules the combat tracker uses, and which books fit the campaign. The rulesets fill as many columns as the window holds, and the chosen one's full description is shown below them. See [Games](games.md).

A campaign made with one of Maelstrom's included games sees that game's own books. A campaign for Castles & Crusades, D&D 3.5E, AD&D 2E or Traveller uses your own books for its content (see [Records, books and packs](records-books-and-packs.md)). **Worldbuilding** has no rules at all: maps, tokens, chat and dice for any game.

## Migrating a campaign from another VTT

Moving an active campaign over takes a few clicks from **My Campaigns > Migrate from FG / Foundry…**:

- **Fantasy Grounds (`campaigns/<name>`):** Imports your PCs (normalized and wired straight into the Party Sheet), homebrew NPCs, Story entries (with read-aloud frames), Notes, Items, Spells, Tables, campaign Maps with line-of-sight walls/doors/grids, copied images/tokens/portraits, and matches your active `modulestate.xml` books.
- **Foundry VTT (`worlds/<id>`):** Reads both v11+ LevelDB and v10 NeDB worlds read-only (never touches your Foundry data), importing Actors/PCs, Items, Journal stories, RollTables, and Scenes with walls, doors, lights, and grids.
- **Roll20 / VTTES (`.json`):** Imports characters, handouts, rollable tables, and pages with dynamic lighting walls.

Every migrated campaign starts with an automatic verified backup so you can restore or inspect it anytime.

### Campaign Health Check

Open **Settings > Campaign > Saving & Recovery** (or the campaign menu) to run a **Campaign Health Check & Repair** before game night — it scans for missing assets, broken record links, and backup integrity, with one-click repair options.

### Your own ruleset pictures

Each ruleset shows Maelstrom's own emblem on the picker. To show a picture of your own instead (a logo from your books, say), put it in `%APPDATA%\kraken-vtt\assets\rulesets` (on Linux, `~/.config/kraken-vtt/assets/rulesets`), named after the ruleset: `D&D 3.5E.png`, `Castles & Crusades.webp`. It shows on your computer only. Maelstrom never ships a game's official logo.

## The campaign menu

Click the **⋯** on a campaign's card, or right-click the card:

| Item | What it does |
|---|---|
| **Rename** | Gives the campaign a new name. |
| **Duplicate** | Makes a copy, with its records, adventure and Map Studio pictures. |
| **Export .zip** | One file of the whole campaign, to keep or to move. |
| **Backups and restore** | The campaign's backups by date (see below). |
| **Open folder** | Opens the campaign's folder. |
| **Delete** | After you confirm, sends it to the recycle bin, where you can get it back. |

The menu does not work on the campaign you are playing: leave the table first.

## Saving and recovery

Open **Settings > Campaign > Saving & Recovery** as the GM. The schedule belongs to this campaign. Changes reach the other players during play even when their next disk save is still pending.

| Change | Default saving time |
|---|---|
| Character edits, inventory transfers, creating or deleting records, campaign settings | As the host finishes the action |
| Editing an existing story, note or book page | After 2.5 seconds without typing, or after 12 seconds of continuous edits |
| Combat tracker, damage and spells applied through the tracker | Within 1 minute |
| Editing walls, lights, labels or map artwork | Within 1 minute |
| Moving tokens, doors, chat and roll history | Within 2 minutes |
| Animations and pointer movement | No campaign save |

These intervals are upper targets while saving works. Related changes can save together earlier. Changing a sheet by hand, for example, can also save pending combat damage. A crash can take you back to the last successful save in each category.

**System > Save & Backups** shows the last successful write and whether changes are pending. Use **Save now** or enter `/save` before an important scene. Leaving normally also saves outstanding changes. If the GM sees a save warning, check disk space and folder access, then use **Save now**. Keep the table open until saving succeeds.

The host writes small updates to a journal in the campaign folder. When you host again, Maelstrom reads complete transactions and ignores an unfinished final write. It normally merges changes into the main files after 15 minutes of activity, at a manual save or on exit. Keep the entire campaign folder together when moving it. **Export .zip** is the easiest way to make a portable copy.

## Backups

Maelstrom takes a backup when you press **Play**. By default it also takes one every 15 minutes if the campaign has changed. An idle table needs no repeated campaign saves or backups.

**Settings > Campaign** controls the intervals and the number of automatic backups kept. The default is 15. **Backups and restore** lists them by date.

- **Restore** keeps the current campaign as a backup before putting the selected one back.
- **Back up now** makes a manual backup. Automatic cleanup leaves manual backups alone.

For extra safety, also keep a copy of your `Documents/Maelstrom VTT` folder, which holds your packs, dice and pictures (see [Settings](settings.md#your-maelstrom-vtt-folder)).

## Logs

When something goes wrong, **Settings > Open logs** opens the folder of Maelstrom's logs (the table server's and the window's). Attach them to a bug report. See [Troubleshooting and FAQ](troubleshooting-and-faq.md).
