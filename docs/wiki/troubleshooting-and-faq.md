# Troubleshooting and FAQ

Answers to the questions GMs and players ask most, and what to do when something goes wrong. If your problem is not here, please report it (see the end of this page).

## Players can't connect

- **Same network?** Choose **LAN** and give them the LAN address from *Addresses to give your players*.
- **Over the internet?** Choose **Internet** and leave *Open the port on my router by itself (UPnP)* ticked. The Players window says whether the router opened the port. If it didn't, forward the port (47300 by default, TCP) to your PC in the router's settings.
- **Firewall:** the Windows installer adds the rule. Running from source, Windows asks once, the first time you host. On Linux, allow the port yourself: `sudo ufw allow 47300/tcp`.
- **Address:** it is written as `http://address:port`. Make sure the player typed the port.
- **Password:** an invite link carries the table password. With a plain address, the player types it.

## A player's connection dropped

They see *Reconnecting…* and sit back down in the same seat by themselves. If they closed the tab, they open the address again and come back to the same seat.

## A player forgot their password

In the Players window, set a new password for their account, or remove the account so they can choose again.

## Which browsers work?

Chrome, Edge, Brave or Firefox on a desktop or laptop computer (Safari is untested), or Maelstrom itself on a Windows or Linux PC. Phones are not supported yet.

## Windows says the installer is unsafe

Maelstrom is not code-signed. When Windows SmartScreen stops it, choose **More info**, then **Run anyway**.

## Where is my update?

Maelstrom looks for updates once at startup, and offers them only on the start screen, never during a game. Leave the table and restart Maelstrom to see one. See [Installing and updates](installing-and-updates.md).

## A book, picture or map won't open

A book that is not active is off limits: its pages, pictures, maps and records open only once it is. Make it active in **Modules**.

## Importing or reading unencrypted Fantasy Grounds modules (optional)

Maelstrom VTT does **not** require Fantasy Grounds — it runs completely standalone using its built-in games and `.kpack` books. If you are coming from Fantasy Grounds and want Maelstrom to read your existing **unencrypted** `.mod` files (such as custom or unencrypted campaign modules):

- Maelstrom can optionally read unencrypted `.mod` files straight from your Fantasy Grounds data folder's `modules` folder. **Settings > Table & Tools > Other programs' data folders** shows which folder it found (if any); point it at your folder there if Fantasy Grounds stores its data elsewhere. Encrypted/vault `.dat` store files cannot be read by Maelstrom.
- A campaign's game decides which books fit it. A 5E module shows in a D&D 5E campaign, not in a Cairn one.
- To convert any unencrypted `.mod`, unpacked Fantasy Grounds module/campaign folder, Foundry VTT module/world, or Universal VTT map into a standalone Maelstrom `.kpack`, open **Modules > Import** (Smart Folder Importer) or **My Campaigns > Migrate from FG / Foundry…** (see [Records, books and packs](records-books-and-packs.md#maelstrom-packs)). Each finished conversion displays a color-coded **Clean / Review / Failed** card showing exact record counts, media counts, any unresolved upstream links, and external book dependencies, and appends a full timestamped entry to `<userData>/logs/conversions.log` (reachable via the **Conversion Log** button).

## I changed a module and Maelstrom shows the old one

Maelstrom reads the pack in place of the module unless the module is newer. Choose **Make again** on the Packs tab.

## A player sees too much, or too little

- Use the **eye** (player vision preview) or **View as** to see what they see.
- Use **Play test** to look for gaps in the walls.
- Health and names follow **Settings > Tokens and measuring**.
- Records follow their share setting (the eye on the record: Everyone, a player, or GM only).

## I deleted a campaign by mistake

**Delete** sends it to the recycle bin, where you can get it back.

## I want an earlier version of my campaign

The campaign card's **Backups and restore** lists the last ten backups. **Restore** puts one back, and what was there is kept as a backup too.

## Can I play without a GM?

Yes, in *Ironsworn* and *Starforged*: the host can play a character too.

## Can I play a game Maelstrom has no rules for?

Yes. Choose **Worldbuilding**: maps, tokens, chat and dice for any game. It also reads those games' books.

## Is there a Mac version?

Not yet — Maelstrom currently builds for Windows and Linux (x64). **The Kraken** does not own a Mac and therefore cannot develop or test a macOS build directly. Because the full source code is open on [GitHub](https://github.com/krakenunbound/maelstrom-vtt), anyone with a Mac is welcome to clone the repository and get it running on macOS — and if you do, we'd love for you to share a fork or pull request on GitHub so we can fold Mac support into the main repository for everyone. (Mac players can already join any hosted table from Safari, Chrome, or Firefox with nothing to install.)

## Reporting problems & getting help

- **For the fastest help**, join the [Maelstrom VTT Discord](https://discord.gg/8jj4v8UdXr) — it's the best place to ask questions, troubleshoot live, or share screenshots.
- **To file a bug report**, open an issue on [GitHub](https://github.com/krakenunbound/maelstrom-vtt/issues) with:
  - what you did, what you expected, and what happened;
  - a screenshot if you can;
  - for a problem a player sees, which browser they used;
  - Maelstrom's logs (**Settings > Open logs**, or **Conversion Log** on `Modules > Import` for `conversions.log`).

## My game, dice or character options look wrong

| Symptom | First thing to check |
|---|---|
| A supplement is installed but the game is missing | Install the matching core rules pack and refresh or restart. Check the edition and the game chosen for the campaign. |
| Traveller shows one d6 or a full set | In **Settings > Dice > Table & Display Rules**, choose **Match Traveller**. A custom selection includes each type once. |
| I want to fill in my character by hand | Choose **Characters > Blank sheet** when available. With only **New character**, the game decides which route opens. |
| A physical roll never asks for a result | Check the GM's **Allow players to enter manual dice** and your own **Type in my own dice**. The game decides which checks support it. |
| A table stopped rolling | Check **Active** and **Players** for its source in **Modules**. Reopen the table from the correct book. |
