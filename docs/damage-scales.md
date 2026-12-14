# Damage scales in a book-defined game

## Expected results written before the host test

Echo Steps is a fictional test game. A dot and a ring are different units. One ring equals ten dots. A single hit in dots against a ring target costs one ring per complete ten dots. Discard the remainder immediately. A Bridge action counts in the target's own units for that action alone. There is no armor in these examples. Each target starts with 200 points. The entries below are additional wounds, in the target's own units.

| Action | Rolled | Target | Expected | Reason |
|---|---:|---|---:|---|
| Dot | 7 | Dot | 7 | Same units |
| Ring | 4 | Ring | 4 | Same units |
| Ring | 3 | Dot | 30 | Convert down |
| Dot | 6, then 6 | Ring | 0, then 0 | Separate hits never combine |
| Dot | 9 | Ring | 0 | Ordinary hit below threshold |
| Dot | 10 | Ring | 1 | Exact threshold in one hit |
| Dot | 19 | Ring | 1 | Round down |
| Dot | 20 | Ring | 2 | Two complete units |
| Bridge | 3 | Ring | 3 | One action ignores the scale difference |
| Dot | 3 | Ring | 0 | No continuing exception |

A Dot roll of 12 against each of two different targets must add 12 dot wounds and 1 ring wound. A miss must add nothing. A manual adjustment of 3 ring wounds must stay 3. Verify the recorded wounds, the result in each seat and the saved campaign after reopening. A different game might instead halve an odd amount and round up against a ward. Neither the ratio nor the rounding convention belongs in the host.

## First mismatch on December 12, 2026

At source checkpoint `b39bd324`, the version 2 custom pack passed `kpack:check` with a missing-cover warning. Dot 7 into dots and Ring 4 into rings both passed. Ring 3 into dots was the first disagreement. The agent returned 3 and Ripple's wounds increased by 3. On a fresh desktop campaign with only that hit, the host returned 3, both the GM and Chrome player sheets showed 3, and a clean leave and rehost restored 3. Expected 30 throughout.

The published `combat.damage.bonus` expression runs before rolling. It has the attacker, action and margin, but no rolled amount or target unit. A fixed minimum and armor subtraction cannot convert both ways or discard a remainder on each hit. A pool cascade changes which pool loses points. The missing operation is a per-target calculation on the resolved amount. The two seats and persistence reproduced the host result correctly. This was a limitation of the published format, independent of any book extraction.

## Result on the updated source

The [test pack](../scripts/lib/echo-steps.mjs) supplies two formulas in `combat.damage`. The host reads `targetScale` against the defender's fields. It evaluates `resolve` once per hit and target after the normal roll, bonuses and armor or minimum. The [creator reference](wiki/ruleset-reference.md#damage-scales-and-exceptions-on-a-single-hit) gives the JSON and evaluation order. No game names, unit values or rounding conventions were added to the tracker.

| Check | Observed |
|---|---|
| All 11 Echo Steps hits | The host and both seats matched each expected change. The raw die kept its original value. |
| GM card controls on the first 30 wounds | Half gave 15, undo gave 0 and restore gave 30 on both seats. |
| End of the 11 hits | Ripple had 37 dot wounds. Chorus had 11 ring wounds. The host record, tracker, GM and player agreed. |
| Leave and host the same campaign again | The saved bands and wounds survived. Both sheets showed 37 and 11 after the browser rejoined. |
| Edited target after reopening | The same 19-dot roll gave 1 ring wound, then 19 dot wounds after changing the band. Existing wounds were left alone. Chorus finished at 31. |
| Mixed targets, NPCs and direct adjustments | The two rolls of 12 added 12 and 1. The miss added nothing. Direct damage and healing changed the ring count by 3 each. NPCs worked as actor and defender. |
| Apply a card later | A roll of 19 applied as 19 or 1 according to the defender. Repeating the same multiplier added nothing. A new target received its own conversion. |
| Ward Glass | The roll of 8 plus 1, less 2 armor, left 7. Halving and rounding up gave 4. The first pool fell from 2 to 0 and the second from 20 to 18. |
| Orbits Trial | A different action path and numeric units of 1, 3 and 10 passed all 180 combinations of source, defender and d20 face. A separate loop counted complete groups by subtraction and checked cumulative wounds after each hit. |
| Invalid formulas | Invalid syntax was rejected when reading the game. A nonscalar target and a fractional result were rejected at play time with no wounds on the affected target. |

### Repeat the checks

Run from the project root. The host checks include the existing custom games. The desktop suite rebuilds the renderer, launches an isolated campaign, drives the player's actual sheet in Chrome, checks the GM's buttons and reads the save before rehosting.

```powershell
npm run universal-ruleset
npm run check:project -- --desktop
```

For a focused repeat on a current build, run `node scripts/check-damage-scales.mjs` and `node scripts/check-damage-scales-ui.mjs`. The tests print the generated pack and profile paths. The desktop test saves GM and player screenshots before and after reopening.

## December 13, 2026 — Native Electron 45.2.1 & Packaged Release Verification

Following the December 12 source checks (which ran on Electron `40.10.2` with software rendering and `--no-sandbox`), the damage-scale checks were repeated natively on the pinned **Electron `45.2.1`** runtime (`sandboxed: true`, hardware GPU acceleration enabled) and directly against the packaged Windows release candidate (`release/candidate-p6/win-unpacked/Maelstrom VTT.exe`) paired with Chrome `158`.

| Check | Runtime & Environment | Observed |
|---|---|---|
| Host & pack formula suite (`npm run universal-ruleset`, `check-damage-scales.mjs`) | Node 22 + source checkout (`fde9d706`) | All Echo Steps, Ward Glass, and 180-combination three-unit Orbits Trial cases passed (`0` failures). |
| Full desktop project suite (`npm run check:project -- --desktop`) | Pinned **Electron `45.2.1`** (`sandboxed: true`, hardware GPU) | **94 / 94 passed** (`3m 59s`), including both `damage-scales` and `damage-scales-ui`. |
| Packaged release candidate UI (`KRAKEN_APP=.../Maelstrom VTT.exe node scripts/check-damage-scales-ui.mjs`) | Packaged **Electron `45.2.1`** `.exe` (`sandboxed: true`, hardware GPU) + Chrome `158` | **Passed.** All 11 Echo Steps hits, GM card `Half` (`15`), `Undo` (`0`), and `Restore` (`30`) buttons, final `37` dot / `11` ring wounds, disk save verification, Leave → Rehost → Rejoin, and live target band editing (`19`-dot roll adding `1` ring wound then `19` dot wounds) matched on both GM and browser player seats. |

**What we found:** Running `check-damage-scales-ui.mjs` against a real visible, hardware-accelerated Electron `45.2.1` window alongside Chrome exposed a z-order focus quirk in the test harness itself (`fde9d706`): the test had to bring the GM window forward before clicking Echo Steps card controls when the Chrome player window was open. No ruleset engine, tracker, or persistence defects were found on Electron `45.2.1` or in the packaged build.

These tests cover custom attack damage rolls and live cards on both source and packaged Electron `45.2.1` builds. Manual adjustments and healing keep their existing units. They do not establish the rules of a published game, exact book conversion, or support for every possible damage system. An older host (such as released `1.3.8` prior to `d9b9fe72`) may ignore the new fields.
