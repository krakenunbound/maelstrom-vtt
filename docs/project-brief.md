# Maelstrom VTT project brief

**Windows desktop and browser project · Source version 1.3.8 · Reviewed December 12, 2026**

**Goal.** A GM can buy a book, bring it into Maelstrom, prepare a session and run it from a familiar desktop. A player can join from the app or a modern browser, make a character by hand or with guidance, and play on an older laptop. The table should combine the ease of use people value in Fantasy Grounds with the maps, sound, lighting and effects they enjoy in Foundry VTT.

**Next decision.** Can another person reproduce a complete, playable book conversion from the written instructions? For Priority 5, reconcile the source pages, records, tables, links and dependencies. Test the core and supplements together, reopen the campaign and keep a list of discrepancies.

Use this brief for priorities and design decisions. The [development log](development-log-2026-12-12.md) records the changes, checkpoints and test results. The [earlier re-audit](reaudit-2026-12-11.md) explains how the outstanding work was identified.

## Why the project uses a desktop host and a browser

The GM needs local books, saved campaigns, backups and room to spread the map, notes and tracker across monitors. Electron provides that desktop workspace. A separate host process manages the campaign and decides what each player may see or change. That keeps hidden information on the GM's machine and lets players join without installing the desktop application.

The GM and players share a React and TypeScript interface. A shared sheet or map control can be improved in one place. The same choice means new effects must work within the browser and memory limits of the least powerful machine at the table. The design goal is to spend less time loading, transmitting and redrawing unchanged material while keeping the visual features.

Agent tools use the same host actions as the interface so automation respects player permissions and produces the same table results. A tool test can check the game state. A GUI test is still needed to catch a button that cannot be reached, a broken drag or a player who sees the wrong result.

## What success looks like at the table

Imagine the GM buys a rulebook for a game Maelstrom has never encountered. A local conversion tool takes the PDF, title and book type. An agent checks uncertain readings, corrects the conversion and produces a playable `.kpack`. The GM installs it, chooses the new game and activates the book. The player joins, sees the right dice, creates a character, drags a skill onto the sheet and rolls it. The GM changes the rating, the next roll uses the new value, and both sheets reopen correctly after the session.

That single example tests two pieces of the project.

1. **The book supplies the rules.** A core pack can define the game in `game.json`. Supplements refer to that game. The book supplies records, sheet fields, available dice, roll formulas, starting values, optional creation steps and references back to the source. Two d6 tray slots and a rule for how to read the two faces are separate decisions.
2. **The engine applies the rules.** The host checks permissions, resolves actions and saves the result. The desktop, browser and agent tools should use the same host behavior. Shared code provides capabilities that different games can use. Existing built-in games also have ruleset-specific modules. Moving toward a common foundation is ongoing work.

**What we have proved.** In a clean test profile, installing the Rifts core pilot made the game selectable. A GM and browser player edited separate sheets and reopened them. A second pilot exercised a pack-defined dice tray and optional character wizard while keeping manual creation available. A fixed roll of 48 failed against 45 and succeeded after the rating changed to 50. That test matters because it shows the engine read the edited value.

**What remains unproved.** The three Rifts PDFs total 430 pages. The review index still says unverified. Those pilots establish specific behaviors. They give no assurance that every page, table, record, link, exception or supplement is correct. A finished conversion should be reproducible by another agent using the documented process, without private instructions from the GM.

## Where to fix a failure

During PDF adaptation, keep MVTT source fixed. Start with one failing action, the source page, the expected result, the exported data and what the GM and player actually saw. Change one thing and repeat the same action.

| First point of disagreement | Where the correction belongs |
|---|---|
| A column is out of order, a number is wrong or the tool changed an unfamiliar game term | Correct the extraction or reviewed data. Preserve unusual spellings until the printed page establishes an error. Rebuild the pack. |
| The reviewed source is correct but the pack lacks a field, formula, link or dependency | Correct the pack builder or its input. If the instructions allowed two interpretations, clarify them and have a fresh agent repeat the step. |
| The pack agrees with the documented format but the result is wrong | Reproduce it with the smallest invented game using that same field. If that also fails, log a shared engine defect with the example and expected result. Address it separately from conversion. |
| The format cannot express the rule at all | Record the missing capability and a second use case if known. Design a reusable addition, test existing games and update the creator guide, wiki and both in-app help books. |

For example, a skill exported as a fixed 45 when the sheet says 50 is a conversion error. A correctly exported reference to the live field that the host still treats as 45 warrants an engine test. This distinction keeps new book conversions from turning into a series of game-name checks in the shared engine.

## Why the recent work mattered

| Decision | Problem it addresses | Evidence and trade-off |
|---|---|---|
| Keep one host in charge of the table | A browser player, desktop GM and agent can act on the same records. Each must see only what their seat permits. | The host filters map updates and checks actions. A two-player reconnect test confirmed that a repeated request spent an item once. The confirmation history is temporary. |
| Keep shared controls and separate responsibilities | A small edit to one giant component could change unrelated windows, rules or networking. | Table services, map validation, desktop windows and ruleset handlers now have clearer owners. Large orchestration files remain. Size alone does not establish a defect. |
| Save according to how costly a change is to lose | A player expects sheet edits to survive a crash. Writing the whole campaign on every token movement would be expensive. | The host journals character and inventory changes at the end of the action. Combat and map edits default to two minutes, ordinary table activity to ten. A crash can lose recent movement. The test workload wrote 99.55% fewer campaign bytes during play. Physical drive wear was not measured. |
| Release resources when a scene or window closes | Reopening tables repeatedly consumed more memory. Older machines have less headroom for artwork and effects. | Reusing images, releasing canvas storage and cleaning up workers reduced measured renderer growth by about 75% over 200 visits. An independent visible run held near 114 MiB at visits 50 and 200. A continuous evening of play remains a different test. |
| Measure performance with the same visuals and rules | Cutting effects or sending players the wrong visibility data would undermine the point of the optimization. | The sight calculation matched the earlier results at 48,675 test points. The five-seat streaming comparison sent about 39 KB instead of 3.25 MB for 100 updates on its fixture. Physical laptop performance remains unmeasured. |

**Windows launch decision.** Claude independently launched the source with Electron 45.2.1 and the installed MVTT 1.3.8 on the same PC with normal sandbox settings. The startup failure was observed in the restricted Codex runner. Keep the existing Electron version, application sandbox and Windows permissions. Repeat the launch investigation if a normal desktop run reproduces the failure.

**Startup decision.** Load the tabletop as the GM chooses a campaign or the player enters the join form. Download the editor, optional windows and individual character wizards when opened. At a simulated 10 Mbps, the player saw the login form in 422 ms instead of 945 ms and the first map in 2.64 seconds instead of 3.29. On unrestricted loopback, the first map took about 2.38 seconds in both builds. Keep measuring the full path and first use when changing what loads. The [development log](development-log-2026-12-12.md#startup-and-resource-loading) records the slower individual steps too.

**Organization decision.** Keep related code together when different games use the same control. Split work with its own state or tests, such as starting a connection, editing a tracker row or restoring saved audio. The [feature index](feature-owners.md) now identifies a source export for every ID. The [development log](development-log-2026-12-12.md#component-ownership-and-dependencies) records what moved, what stayed together and how we checked it.

**Ruleset decision.** Let a book define how each hit converts to a defender's units. The original host applied 3 wounds where the fictional rules called for 30. The host now offers an optional calculation after the roll. The book supplies the units, ratio, rounding and exceptions. The [damage scale checks](damage-scales.md) cover two and three units, the GM and player views, and saved wounds. Check each real book's rules separately.

## What is left and why

**Priority 5 is next.** The numbers below preserve the original audit order. The wider feature backlog lives in `todo.md`. The physical laptop check is deferred, and the three-hour simulation stays last among the tests.

| Priority and work | Status and rationale | Evidence or next check |
|---|---|---|
| **1. Windows launch — verified on the development PC** | The normal source and installed launches succeeded outside the restricted runner. | Claude reported that both stayed open and the source loaded the map page. Broader runtime coverage belongs with release verification in item 6. |
| **2. Startup and loading — completed on the source build** | Login JavaScript fell from 836,749 to 250,624 compressed bytes. The launcher and basic tabletop together also transfer about 21% less script data. | [28 measured visits](startup-2026-12-12.csv), window checks and interrupted downloads. Repeat on the release runtime under Priority 6 and older hardware under Priority 7. |
| **3. Component organization - completed on the source build** | Separated responsibilities in all 13 renderer files that exceeded 900 lines. The host now isolates table audio and map restoration. Shared features have checked owners. | 91 of 91 project checks passed. Static cycle checks cover 382 renderer modules. See the [module guide](desktop-modules.md) for the boundaries and large host files retained. |
| **4. Ruleset independence - verified for the tested mechanics on the source build** | Custom packs can define same-scale and cross-scale damage, immunity below a threshold, exceptions for one hit and rounding. | Both seats recovered 37 dot wounds and 11 ring wounds. A separate three-scale pack passed 180 combinations. See [verification and limits](development-log-2026-12-12.md#ruleset-independence-and-damage-scales). |
| **5. Complete book conversion** | Extraction and a working sample leave the rest of the book unchecked. A table cell or edition mismatch can change play even when the pack opens. | Reconcile the source inventory, pages, tables, records and links. Have a fresh agent build from the written instructions. Activate the core and supplements in an isolated profile, test both seats and reopen the saved campaign. Keep unresolved issues visible. |
| **6. Installation and upgrades** | The existing installation launches. Clean installation, upgrades and recovery still need separate checks. The desktop suite used the isolated Electron 40.10.2 test runtime. | On copies, test installation, upgrade, campaign reopening, saves, backup and rollback from a compatible snapshot. On Electron 45.2.1 with normal sandbox settings, verify acceleration, startup, browser join, regression checks and memory behavior. |
| **7. Older hardware — deferred** | Desktop timings cannot establish how a laptop handles the same scene or whether its controls fit the screen. | Record hardware and browser details. Measure startup, memory, responsiveness, map movement and effects on a representative laptop. Check smaller screens and window layouts. |
| **8. Three-hour simulation — final test** | Repeatedly opening and closing a table misses resources that accumulate while one session stays open. This test also occupies the workstation for an evening. | Keep a GM and players connected through map changes, rolls, edits, sound, reconnects and quiet periods. Track memory by process, active resources, response times and save activity. Reopen and compare the final campaign with the expected state. |
| **9. Re-audit** | A passed test count cannot establish the original ten ratings. Some categories still rely on partial evidence. | Revisit technology, architecture, visual presentation, browser access, feature ambition, low-end hardware, maintainability, ruleset independence, testing and data reliability. Explain each score change and identify anything still untested. |

## How to keep this brief useful

When a priority changes, record what prompted the change. When work closes, move its result into the decisions section and link to the development log entry or test evidence. Keep the original audit as a dated comparison. Record a deferral with the reason and the condition for revisiting it.

The original vision is in `PLAN.md`. Build instructions are in `docs/development.md`. For implementation details see `docs/desktop-modules.md`, `docs/pack-games.md` and [combat rulesets](combat-rulesets.md). The [memory measurements](renderer-memory-2026-12-12.csv) accompany the December 12 log.
