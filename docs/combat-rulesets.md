# Combat rulesets

The tracker in `electron/combat.cjs` owns the table's entries, turns, targets, effect durations, undo history, visibility filters and damage cards. Game mechanics belong to the host ruleset. Keep game names, tracker identifiers, game imports and game-specific tests out of the tracker.

## Adding a game

For a book-defined game, start with the existing pack profiles. Its data goes through `electron/packGame.cjs` and `electron/combat/oldSchool.cjs`. A pack never supplies executable JavaScript.

For a built-in game, register its existing host module in `electron/rulesetHooks.cjs`. Its `hooks.combat` supplies a factory. This example reuses the Basic Fantasy combat profile.

```js
combat: {
  create: (services) => require("./combat/oldSchool.cjs").create(services),
  thresholds: () => ({ dying: 0, dead: 0 }),
  readsSpellText: (actions) => actions?.spells === "text",
}
```

If a game needs different mechanics, implement its factory in `electron/combat/`. Reuse compatible handlers and supply the others there. The factory runs on first use for each table and campaign ruleset. Store mutable state inside the factory. Read current records through the supplied functions. Factories must finish construction before calling anything that dispatches back into the active ruleset.

## Choosing hooks

| Responsibility | Hooks and conventions |
| --- | --- |
| Joining the tracker | `setup(source)` returns NPC hp, ac and init. `rollHp`, `initialBonus` and `initialize` support other defaults. |
| Initiative and turns | `initiative(pick, seat, extra)` updates each initresult. Use the manifest for sort direction. A game without initiative can set `noInitiative` to an explanation. `refresh`, `beforeEffects`, `onTurn`, `onRound` and `reset` cover timing. |
| Rolls | `weapon(who, key, seat)` verifies ownership or GM authority and returns the attack plan. `attack`, `damage`, `save` and `cast` resolve actions. Use the shared spending helper when applicable. Only enable `attackVsAC` for a game that supports dropping that kind of roll. |
| Health | Use `thresholds`, `status` and `skips` for state changes. Customize HP via `vitals`, `absorbDamage`, `adjustWounds`, `writeWounds` and `onDamage`. For a different model, supply `health` and `applyWounds` together. |
| Visibility | `view(entry, record, { seat, isChar, numbers })` supplies public or seat-filtered fields. `npcView(entry, record)` is called only for the GM and only on NPC entries. Never expose private fields through the public hook. |
| Saves | An optional static `restoreEntry(raw, helpers)` restores explicitly validated game fields. It runs before the active game is known. Keep fields unique, bounded and independent of a live table. |

The dispatcher accepts a handler's own return value, including undefined. The legacy C&C campaign adapter supplies the original default for campaigns outside the host registry. Sheet power records share the interpreter in `electron/combat/powers.cjs`.

## Verification

Run `npm run combat` and `npm run coverage` plus the affected games' tests. `scripts/check-combat-rulesets.mjs` exercises an independent game, changing games, GM and player views, and two simultaneous tables. Test new mechanics through both the tracker and the agent action, including a save and reload if new data is persisted.
