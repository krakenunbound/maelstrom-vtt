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
