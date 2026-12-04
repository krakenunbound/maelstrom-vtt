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
| v1.0-phase0-start | anything for 1.0 (the token ring, 2a33131e, is the last commit) |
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
