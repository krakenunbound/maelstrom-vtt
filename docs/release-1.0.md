# Road to 1.0

Started 2026-12-03 from 0.1.0-beta.8. The goal: work through
[todo.md](../todo.md), [BUGLIST.md](../BUGLIST.md) and [bugslist.md](../bugslist.md)
and ship 1.0.

## Backups

Each phase starts with a git tag pushed to GitHub. To undo a phase and
everything after it, reset to the tag:

```powershell
git reset --hard v1.0-phase0-start
```

To undo only one phase, revert its commits (list them with `git log <tag before>..<tag after>`).

| Tag | Before |
|---|---|
| v1.0-phase6-start | the investigator profile (another session's work, finished and committed) and the 13 SRD pictures |
| v1.0-phase0-start | anything for 1.0 (the token ring, 2a33131e, is the last commit) |
| v1.0-phase5-lists-done | every todo.md item and bugslist leftover settled (art, dice, the last fixes), before 1.0.1 |
| v1.0-phase3-tests-done | the whole suite passing (17 end-to-end games, every Node check, every UI test), before the version and the release |
| v1.0-phase2-features-done | every todo item built (Worldbuilding's sheet, shops, Foundry import, 5E drops, token shapes, Map Studio sounds, Getting started, loads and ammunition, Basic Fantasy spells...), before the final test round and the release |
| v1.0-phase1-done | after the known bugs, the test fixes and the first features (moons, book search, accessibility, preload, handouts, turn timer, nested containers, darkness and item lights, encounter spots and Quick Map, campaign assets, game options, damage cards, 3.5E SR) |

## Decisions taken without the GM

Some items in todo.md waited on the GM's answer. To keep going, the proposal
written in todo.md was taken. Each can be changed later.

- **Worldbuilding's sheet:** todo.md's proposal taken: a system-free sheet with fields the table makes up; its New character makes it (no wizard); older characters move onto it when the campaign opens, their C&C-shaped data kept under `legacyCnc`.
- **Mobile and tablet players:** left out of 1.0, as PLAN.md says (desktop browsers; touch pan and pinch zoom work).
- **The stand-alone Map Studio:** a separate project, not in this repository.
- **5E long rest Hit Dice:** the campaign's 5E rules option decides (2024: all back; 2014: half), as built.
- **Ctrl+wheel over a token sizes it:** kept.
- **A waterskin's Exhaustion on long travel:** kept, it is the rule.
- **Not in 1.0:** an add-on API (Maelstrom bakes features in, each with the GM's on/off switch, rather than taking add-ons), voice and video (the table uses Discord or the like), translations (English only for now), an Assistant GM role (a player with GM powers needs its own permission design).
- **Art waits on the GM:** reviewing the Map Studio candidate maps and the H3 portraits are the GM's picks; new map art, creature portraits for the bundled adventures and more party tokens are made with the GM (image generation runs on the GM's GPU only when asked). The GM's own art goes in Documents/Kraken VTT/Tokens and Portraits, or Assets > This campaign.
- **The 2E One-Shot Pregens' kit and damage text:** the GM's own FG module's data, left as written; only the converter's stray record was a bug.

## Phases

### Phase 1: bugs, tests, first features (2026-12-03)

- Bugs found and fixed while testing: saves threw on any effect (a missing helper since 1 December); the GM's party sheet got the players' parcel (items never handed out); the table's state waited on 3D dice without a limit; the FG converter read a list's `<public />` flag as a record.
- Tests brought up to date with the app: verify-table-play-ui, e2e-ruleset (the portrait picker is a `<dialog>`, folded fields, the party window's tabs, the parcel's list), check-chat-options, check-books.
- Features: see CHANGELOG.md, Next. Each came with its agent tool and a Node check; UI pieces built by agents in worktrees were merged after tsc, coverage, the build and their checks passed.
- Work in electron/combat.cjs was committed hunk by hunk: the file holds another session's uncommitted work (an investigator profile), which is left as it is.

### Phase 2: the rest of todo.md (2026-12-03)

- Built by agents in worktrees, merged one by one after tsc, coverage, the build and their checks: Worldbuilding's own sheet, shops, Foundry JSON import, 5E drops with choices, token shapes and random art, Map Studio sounds, Getting started, loads and ammunition (Traveller, Forged, Apeira Astra), Basic Fantasy spells, FG 5E character XML, campaign assets.
- By hand: AD&D 2E encumbrance by the PHB's Table 47, the C&C load switch, the GM's Tokens and Portraits folders, the session timer, quiet test windows, a volley short of arrows, backups of the campaign's own folders.
- Found and fixed on the way: three per-person settings wiped by the GM's app (token effects, dice in chat, the tower's look).

### Phase 3: the whole suite (2026-12-04)

- All 17 end-to-end game runs pass (`scripts/e2e-ruleset.mjs all`).
- `npm run checks`: every Node check and every UI test pass. 40 UI tests had gone stale, mostly since the 1 December Settings redesign; they drive today's interface now.
- Real bugs found by the suite and fixed: the map state loading the rulesets while combat.cjs loaded them ("not yet fully loaded"); Map Studio not adopting a picture as the campaign's map (from the handouts refactor); the Players window's "Done: password" note vanishing; the token ring not showing a fighting token's effects; an address in its dark box unreadable on light themes.
- Seven Apeira Astra reload items use existing pictures (the cartridges, the charge block) until their own are painted.

### Phase 4: the release

- Version 1.0.0; CHANGELOG.md and the wiki's release notes; README, the wiki and the website say 1.0.
- Windows installer built with `npm run exe`, Linux packages in WSL (`npm run linux`), published as the GitHub release v1.0.0 with the updater's files.
- Published 2026-12-04: https://github.com/krakenunbound/maelstrom-vtt/releases/tag/v1.0.0 (Windows installer, AppImage, .deb, latest.yml, latest-linux.yml, the blockmap; not a prerelease). Installed copies are offered it on their start screen. maelstromvtt.com redeployed (1.0).
- Built from a clean checkout of the v1.0.0 tag (Windows) and a clean archive in WSL (Linux): the other session's uncommitted work in this folder is not in it.

### Phase 5: the last of the lists, and 1.0.1 (2026-12-04)

- With the GM's go-ahead: the art made on the GM's GPU (22 new Map Studio pieces, 7 repainted, the Apeira Astra reload items), the map and portrait reviews chosen for the GM (docs/art-review-1.0.md), and the dice tuned (a landed die turns its number upright).
- The bug-list leftovers that needed code: no account under the table's own names, a player's character file held to 4 MB, a 200-step move log; the rest settled with reasons in bugslist.md.
- Found on the way and fixed: the Texture brush's solid band (the "dry grass pills"), Basic Fantasy's Water elementals' text.
- todo.md has no open item. Published as 1.0.1: https://github.com/krakenunbound/maelstrom-vtt/releases/tag/v1.0.1 (built from clean checkouts of the tag).

### Phase 6: after 1.0.1 (2026-12-04)

- The investigator profile another session left uncommitted: checked and committed.
- The 13 SRD H3 pictures the review flagged (wrong creature or a frame) back to their pre-H3 paintings (b1725822), portraits and tokens; books rebuilt.
- The agent guides in `skills/` (skills/README.md), every one checked against the code; the gaps they found are in todo.md ("Open after 1.0.1") and BUGLIST.md (24 to 34).

## What is left

- The open work after 1.0.1 is todo.md's first section and BUGLIST.md's "Found writing the guides". The 13 SRD pictures the review flagged went back to their earlier paintings (phase 6).
- The investigator profile, left uncommitted by another session, was checked (tsc, coverage, the build, check-pack-game, the combat, siege and wizard checks) and committed after 1.0.1 (phase 6).
