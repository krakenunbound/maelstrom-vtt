# Ruleset feature owners

Each row gives a starting point for a change. A declared ID appears in at least one built-in campaign after applying variants. Some IDs gate a window or sheet part directly. Others describe a capability selected through a manifest layout or a host hook. A declaration alone does not install a mechanic. Follow the game's manifest and combat hooks to check the rest of the behavior.

| Feature | Built-in use | Source and export | Responsibility |
|---|---|---|---|
| `deathSaves` | Declared | `src/rulesets/dnd5e.tsx#Dnd5eDeathSaves` | 5E success and failure marks. The combat hook resolves the roll. |
| `dying.save` | Declared | `shared/cairn/rules.mjs#statusOf` | Cairn critical damage status. AD&D 2E shares the ID but defines its own stabilization and wound thresholds. |
| `dying.bleed` | Declared | `src/rulesets/dnd5e.tsx#Dnd5eDying` | Descending Darkness replaces the 5E death save display. |
| `morale` | Declared | `shared/cairn/rules.mjs#moraleDue` | Cairn group morale timing. Basic Fantasy uses the separate old-school combat hook. |
| `turnUndead` | Declared | `shared/adnd2e/rules.mjs#turnAgainst` | Turning table lookup. Basic Fantasy has its own table and sheet button. |
| `multiAttack` | Declared | `src/combat/CombatRow.tsx#CombatRow` | The tracker row offers the attack sequence. Host hooks resolve the selected attacks. |
| `dread` | Declared | `src/rulesets/dnd5e.tsx#Dnd5eDread` | Descending Darkness track on the shared sheet. |
| `clocks` | Declared | `src/notes/ClocksWindow.tsx#ClocksWindow` | Forged offers clocks by default. Existing campaign clocks also make this window available. |
| `crew` | Declared | `src/party/CrewSheet.tsx#CrewSheet` | Forged crew tab inside the party sheet. |
| `scorePanel` | Declared | `src/combat/ScorePanel.tsx#ScorePanel` | Forged replacement for the standard tracker. |
| `downtime` | Declared | `src/rulesets/forged.tsx#ForgedDowntime` | Forged character downtime actions. |
| `fatePoints` | Declared | `src/rulesets/fate.tsx#FateLastRoll` | Players spend points on invokes and rerolls. The GM pool lives in the scene strip. |
| `sceneAspects` | Declared | `src/ui/FateStrip.tsx#FateStrip` | Shared scene aspects and free invokes. |
| `stressConsequences` | Declared | `src/rulesets/fate.tsx#FateHarm` | Fate harm tracks and consequence fields. |
| `oracles` | Declared | `src/ironsworn/IronswornWindows.tsx#OraclesWindow` | Ironsworn and Starforged oracle lookups. |
| `delve` | Declared | `src/ironsworn/IronswornWindows.tsx#DelveWindow` | Ironsworn site window. Starforged omits this ID. |
| `progressTracks` | Declared | `src/rulesets/ironsworn.tsx#IronProgress` | Progress rows and rolls. |
| `momentum` | Declared | `shared/ironsworn/rules.mjs#momentumReset` | Momentum reset after a burn, including debilities and impacts. |
| `assetsCards` | Declared | `src/rulesets/ironsworn.tsx#IronAssets` | Ironsworn and Starforged character assets. Keep the existing spelling. |
| `starships` | Declared | `src/ships/ShipsWindow.tsx#ShipsWindow` | Ship window shared by Traveller and Apeira Astra. |
| `careers` | Declared | `src/rulesets/mgt2.tsx#mgt2Careers` | Traveller career summary on the sheet. |
| `slots` | Declared | `shared/cairn/rules.mjs#itemSlots` | Slots used by an item stack. |
| `fatigue` | Declared | `shared/cairn/rules.mjs#derive` | Fatigue contributes to occupied slots alongside items and coins. |
| `scars` | Declared | `shared/cairn/rules.mjs#SCAR_STEPS` | Cairn scar outcomes and growth. |
| `spellbooks` | Declared | `src/core/parts/SpellCasts.tsx#SpellCasts` | Shared casting controls where a manifest requests them. Games can supply their own spells part or inventory item. |
| `thiefSkills` | Declared | `src/core/parts/Skills.tsx#Skills` | Generic skill rows with thief skill paths and roll definitions supplied by each manifest. |
| `encumbrance` | Declared | `shared/bfrpg/rules.mjs#loadsFor` | Basic Fantasy load thresholds. Castles & Crusades displays its own load through CncLoad. |
| `abilityCards` | Reserved | `src/cards/CardsWindow.tsx#CardsWindow` | No built-in game declares this ID. The existing Cards window uses a seat preference. Ironsworn uses assetsCards. |
| `approaches` | Declared | `src/characters/WizardFate.tsx#WizardFate` | Fate Accelerated selects approaches in the shared wizard. |

Run `node scripts/check-manifests.mjs` after changing the registry, type union, variants or an owner above. It checks unique coverage, built-in use and named exports. Behavior still needs game and desktop tests. Keep a shared part together when games only supply data. Give independent behavior its own module when it has its own state, lifecycle or tests.
