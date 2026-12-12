# Maelstrom VTT development log

December 12, 2026 · Windows desktop and web project · 1.3.8 source

## Where the work is recorded

The working tree is `F:\Kraken VTT Web`. The local checkpoint history is `F:\workspace\mvtt-gui-dec11\source.git`. This history shares the working tree with the original repository, whose HEAD is `d6ed26b1`. The primary repository will therefore show changes already committed to the checkpoint history. No installer was published. No real campaign was used as a write target.

The save changes are in `0817e764`. The branch `mvtt-saving-start-6cccb06b` points to the state just before them. Checkpoint an active campaign with **Save now**, leave normally and keep a backup before testing any older code. A version from before this change cannot replay the journal.

### History by area

| Commit | Change |
|---|---|
| `be4fc083` | Baseline checkpoint for the GUI, rules and map work |
| `be847948` | Manual character sheets, shared ruleset handlers and per-seat map streaming |
| `69161235`, `dd88eebc` | Independent PDF conversion procedure and automatic definition of unlisted games |
| `3cf5e086`, `b6130359`, `68beb83f` | Local extraction, terminology, layout and numerical cross-checks, book job management and play evidence |
| `3928e70f`, `e68c5550` | Pack defaults, repeated dice and optional character creation, with examples and help |
| `f2c84275`, `1e1643f5` | Separate host services, agent tools, Map Studio operations, and map data validation |
| `66ddb64e` | Player sight performance with reference comparisons |
| `1e5d58a6`, `e6d0945c`, `9d0efce5` | Combined regression runner, packaged example, two character creation paths and re-audit |
| `2ff843c0`, `cc6b6488` | Desktop layout, small settings windows and combat previews |
| `3edefc78`, `257b18b2` | Module boundaries for tabletop, desktop, session, wizards, book windows and records |
| `6cccb06b` | Dice bounce at all four window edges, projection, resizing and overlapping rolls |
| `0817e764` | Campaign priorities, durable incremental writes, replay, settings, backups, help and tests |
| `b24dfe9b` | Item confirmation after a disconnect, targeted healing, two-player tests and player help |

Use these read-only commands in PowerShell to inspect any change or get the full list of affected files.

```powershell
$history = 'F:\workspace\mvtt-gui-dec11\source.git'
$project = 'F:\Kraken VTT Web'
git --git-dir=$history --work-tree=$project log --oneline d6ed26b1..main
git --git-dir=$history --work-tree=$project diff --stat d6ed26b1..main
git --git-dir=$history --work-tree=$project show 0817e764
```

## Saving and recovery

The host owns the schedule. **Settings > Campaign > Saving & Recovery** exposes six per-campaign controls. The same controls are available through `kraken_campaigns`. Immediate protection for permanent edits, normal-exit saving, the failure warning and last-save display are always enabled. The default time for story and book editing is five seconds after typing stops, with a 30-second maximum for continuous edits.

| Change or operation | Default |
|---|---|
| Character and inventory changes, creation, deletion, applied settings | End of the synchronous host action |
| Combat tracker and linked combat changes | 2 minutes |
| Editing a map | 2 minutes |
| Ordinary table activity, tokens, doors, rolls and chat | 10 minutes |
| Merge the journal into the paired snapshot | 60 minutes after activity begins, or earlier for a large journal, explicit save or normal exit |
| Starting and scheduled backups | At Play and every 60 minutes after changes |
| Automatic backup count | 10, manual copies preserved |

An update writes the changed record as one complete row. It does not rewrite the whole catalog for every field. Mutations in the same synchronous action can be committed together. A multi-step workflow separated by network requests can have multiple commits. An earlier checkpoint can include related outstanding changes. Transactions are checksummed and synced to disk. Replay ignores an unfinished final line, rejects damaged complete lines and skips a journal already incorporated into a newer generation. Map and table files remain subject to their configured delay. A disk error keeps pending state in memory, warns the GM and schedules a retry. If the primary save fails on exit the host attempts a separate recovery copy, which also needs writable disk space.

## Before and after

A disposable copy of the Castle Zagyg campaign data contained 3,344 records. The workload used the existing 54,495-byte character row. The original save scheduler and writer came from `6cccb06b`. Both versions received 120 table changes, 40 combat updates and 30 character edits over ten simulated minutes with a five-second gap between steps. Each run ended with an explicit full save and a readback of the edited character and table. Three runs per version used the same starting files. Times below are medians across the three runs.

| Measurement | Before | After |
|---|---:|---:|
| Campaign bytes written before the final save | 400,419,941 | 1,794,016 |
| Campaign bytes including the final save | 412,799,840 | 14,174,001 |
| File writes and syncs including the final save | 153 each | 37 each |
| Process CPU time including the final save | 3,093 ms | 109 ms |
| Slowest active workload step per run, median | 101.1 ms | 1.8 ms |
| Final forced save, median | 94.2 ms | 97.9 ms |

This workload reduced campaign file bytes by **99.55% during play** and **96.57% including the final save**. The final save still writes a complete snapshot. The initial small test character gave a smaller journal than the actual sheet. The comparison counts application file payloads and sync calls on an accelerated clock. It excludes physical drive wear, operating system caching, the initial backup, Electron rendering, unrelated files and hourly backup costs. Host timing is not a frame-rate measurement.

## Verification and remaining limits

- The combined build and test run passed 80 of 80 entries. The two saving checks are part of that run. Campaign files, the saving test and the Electron walkthrough passed again after the retention adjustment.
- The forced-termination test stops a disposable Node host after an inventory transaction, then checks character and shop changes and deletion. The tests also cover torn and corrupt entries, stale generations, duplication, restore, deadlines, idle operation, failed writes, retry and normal exit.
- In Electron, the GM changed intervals, reset defaults, triggered a blocked journal write, saw an alert, restored access, saved, left and hosted again. The reopened record and the first backup both included the recovered edit. No physical power interruption was performed.
- The wiki, offline guide and both in-app help packs were rebuilt. Checks passed on 31 wiki pages and both guides. Generated site and pack outputs are ignored by Git and can be regenerated from the tracked sources.
- The desktop tests used isolated profiles, Electron 40.10.2, software rendering and sandboxing disabled for the test processes. The pinned 45.2.1 runtime and installer upgrade still need a normal Windows release check. Physical laptop tests remain deferred.
- A project check should be run with access to the local C&C book used by the existing character fixtures. Run the GUI checks one at a time.

```powershell
node scripts/check-saving.mjs
node scripts/check-campaign-files.mjs
npm run check:project -- --desktop
npm run docs:build
npm run docs:check
```

## Multiplayer checks on December 12

The checkpoint before this work is `d2f8f56b`, also named `mvtt-before-item-reconnect-d2f8f56b`. Commit `b24dfe9b` contains the implementation, automated checks, player wiki and GM guide. The earlier save archive predates this work.

Cards, Supplies and drag actions now share one pending use per character and inventory row. The card flashes only after the host confirms the action. Dragging a healing item to a map token now sends that token as the target. The host still applies the active game’s rules. The reconnecting client waits for seat acceptance before sending table actions.

If a connection drops, the open tab checks the interrupted uses when the GM’s table accepts the seat again. Each check refers to a random request ID. The host keeps up to 512 recent IDs as seat-specific hashes in memory and checks up to 32 per rejoin. No additional campaign writes are needed. A successful check produces a private confirmation. If the outcome is unknown, the player gets a warning to check Supplies and chat. The browser never replays the action automatically.

| Short test | Observed result |
|---|---|
| Reply held after the inventory changed | The player could not spend the same stack again while waiting. The success animation waited for the reply. |
| Connection lost before delivery | Five potions remained. A warning appeared on rejoin. |
| Reply lost after the host applied the action | Four remained. Only the returning player got the confirmation. |
| GM disabled consumables | The player saw the refusal. Four remained. |
| Rowan dropped a potion on Mira’s token | Mira healed, Rowan’s wounds stayed unchanged and three potions remained. |
| GM transferred ownership, stopped sharing the map and advanced the turn during a disconnect | The other player stayed connected. The returning player saw the new turn and lost the private sheet and map. Sharing the map and returning the character restored the correct token controls. |
| Supplies request deliberately delivered twice | The host refused the duplicate. Two potions remained. The card and Supplies controls both unlocked after confirmation. |

The combined build and test run passed **82 of 82** checks. The new desktop test ran in about 16 seconds on a disposable D&D 5E campaign with one Electron GM and two Chrome browser contexts. The source build ran with Electron 40.10.2, software rendering and the Electron sandbox disabled only for the test processes. Windows denied the pinned 45.2.1 runtime access to its installation directory. No Windows permissions were changed. Documentation checks passed for 31 wiki pages, the offline guide and both in-app help packs.

The confirmation cache is temporary. Rehosting, reloading the browser or aging out of the cache can prevent confirmation. The tests cover live reconnects on this computer. The physical laptop checks remain deferred. **Leave the three-hour session simulation for the last test.**

To repeat the short checks from the project directory, run these commands in order. The desktop test needs Chrome.

```powershell
npm run build
npm run session:items
npm run session:items-ui
```

## Files in the saving change

Paths are relative to `F:\Kraken VTT Web`.

| Change | File |
|---|---|
| Updated | `AGENT.md` |
| Updated | `docs/gm-guide.md` |
| Updated | `docs/wiki/campaigns-and-backups.md` |
| Updated | `docs/wiki/settings.md` |
| Updated | `electron/agent/campaignTools.cjs` |
| Updated | `electron/backend.cjs` |
| Updated | `electron/campaigns.cjs` |
| Updated | `electron/mapState.cjs` |
| Updated | `electron/preload.cjs` |
| Updated | `electron/records.cjs` |
| Added | `electron/saving/journal.cjs` |
| Added | `electron/saving/saver.cjs` |
| Updated | `electron/table/bookPages.cjs` |
| Updated | `electron/tableServer.cjs` |
| Updated | `scripts/check-project.mjs` |
| Added | `scripts/check-saving-ui.mjs` |
| Added | `scripts/check-saving.mjs` |
| Added | `shared/save-policy.mjs` |
| Updated | `src/desktop.css` |
| Updated | `src/kraken.d.ts` |
| Updated | `src/setup/CampaignMenu.tsx` |
| Updated | `src/ui/CampaignWindow.tsx` |
| Updated | `src/ui/Desktop.tsx` |
| Updated | `src/ui/Settings.tsx` |
| Added | `src/ui/settings/SavingSettings.tsx` |
| Updated | `src/ui/settings/settingsSearch.ts` |
