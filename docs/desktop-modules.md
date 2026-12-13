# Desktop module guide

Import the smallest module that owns the work. A record that asks to speak as a character uses `ui/chat/voice.ts`. Pulling in `ChatDock` there would load the record window from inside its own dependency chain. The [ruleset feature index](feature-owners.md) lists the entry point for each manifest capability.

Paths in the table are relative to `src/`.

| Entry point | What lives here | Where to make changes |
| --- | --- | --- |
| `table/MapView.tsx` | Memoized viewport, event wiring and layer order | `table/map/` contains the model, input handlers, layers, overlays, menus and toolbars. `MapWorld.tsx` orders the layers that follow world coordinates. |
| `table/MapEditor.tsx` | Tab navigation, common controls and options that survive a tab change | `table/editor/` holds the tab components, tool button and editor types. `map/MapEditorPanel.tsx` connects the editor to the viewport. |
| `table/CombatVfxLayer.tsx` | WebGL lifetime, animation loop, subscriptions and cleanup | `table/vfx/` owns the particle pools, geometry, scene helpers, projectiles, event effects and persistent hazards. Keep the renderer lazy in `map/MapEffects.tsx`. |
| `App.tsx` | Session, active adventure and map display | `foundry/tableAdventure.ts` prepares imported scenes and releases image URLs. `table/combatTargets.ts` indexes visible targets. `dice/applyDiceSettings.ts` applies agent preferences. |
| `setup/SetupScreen.tsx` | Campaign selection and login forms | `setup/recentGames.ts` stores the join history. `CopyAddress.tsx` builds and copies invites. `HelpLinks.tsx` owns the launcher links. |
| `ui/Desktop.tsx` | Which windows and docks to show | `ui/useSidebarEntries.ts` builds role and game choices. `useWindowCommands.ts` registers the window tool and reads the current seat. `useReopenWindows.ts` restores windows. |
| `ui/Windows.tsx` | Shared window manager, drag events and pop-outs | `ui/windowPlacement.ts` owns default positions, per-kind storage, screen bounds and resizing. |
| `ui/Settings.tsx` | Settings navigation and tab composition | `ui/settings/` holds search, personal controls, dice, system panels, game options, themes and decals. |
| `ui/ChatDock.tsx` | Chat entry, history, commands, voice choice and tray composition | `ui/chat/` holds message rendering, roll cards, voice state, tray art, the separate tower, hand gestures and dock placement. |
| `session/useSession.ts` | Socket lifecycle, reconnect, incoming messages and the public session API | `session/useConnectionActions.ts` validates requests and starts or joins the table. `connection.ts` holds shared form types and sign-in helpers. `requests.ts` matches replies. `useScenePublisher.ts` publishes scenes. |
| `party/PartySheet.tsx` | Shared party tabs and GM controls | `party/OrderTab.tsx`, `PartyStash.tsx` and `PartyToken.tsx` own formation, trading and the party marker. Wire types live in `partyTypes.ts`. |
| `core/parts/Parts.tsx` | Dispatch by sheet part | `core/parts/` holds stats, record links, skills, derived boxes, rolls, lists, the advancement strip and coins. Use `inventoryDrag.ts` for stash and inventory payloads. |
| `combat/CombatTracker.tsx` | Initiative order, round controls and alternative panels | `combat/CombatRow.tsx` renders one entry. `TrackerControls.tsx` handles numeric edits and confirmation. Resolve mechanics in the [host hooks](combat-rulesets.md). |
| `characters/Wizard35.tsx`, `WizardAstra.tsx` | Character drafts, navigation and submission | `characters/wizard35/Choices.tsx` renders instructions and record choices. `useAstraLifepath.ts` keeps career state through build mode changes. Shared roll handling lives in `characters/hostRolls.ts`. |
| `table/map/useMapModel.ts` | Shared state and the model consumed by the layers | `useMapNavigation` owns the camera, `useMapKeyboard` owns shortcuts, `useMapTargeting` owns targets and `useMapLinks` opens linked content. |
| `characters/Wizard.tsx`, `Wizard5e.tsx` and `Wizard2e.tsx` | Step navigation and the page currently on screen | `characters/siegeWizard/`, `characters/wizard5e/` and `characters/wizard2e/` hold the corresponding state hooks and individual step components. |
| `books/Books.tsx` | The book window and its navigation | `books/reader/` contains the shelf, reader, popouts and supporting controls. |
| `books/Records.tsx` | Record selection and window coordination | `books/records/` holds the catalog, details, formatted text, imports and item forge. |
| `books/RecordEditor.tsx` | Record editor entry point | `books/editor/` contains the individual forms, shared fields, drops, sharing and undo logic. |
| `ui/QuickSlots.tsx` | Quick slot display and interaction | Use `ui/linkDrag.ts` for the shared payload and `ui/useOpenLink.ts` to open a link. Neither needs the bar itself. |
| `dice/models.ts` | Assembly, shared materials and cache lifetime | `dice/dieGeometry.ts` builds shapes and colliders. `classEmblem.ts`, `themeMaps.ts`, `gildedPaint.ts` and `inclusions.ts` draw the different finishes. Combat sprites and ribbons live separately in `table/vfx/`. |
| `dice/DiceLayer.tsx` | Window sizing, animation and the lifetime of WebGL resources | `dice/throw.ts` records the roll. `dice/rails.ts` handles fast impacts, camera projection and window resizes for public and hidden rolls. |

## Host boundaries

`electron/table/audio.cjs` creates one audio controller per table. It gets the current scene at command time, sends saved scene details to the GM and sends elapsed playback time to seats. `electron/map/savedMap.cjs` restores scene data through the map validators. The live wall cleaner is passed in so opening and editing a wall use the same geometry rules.

Keep authorization, connection ordering and broadcasts coordinated in `electron/tableServer.cjs`. Keep live map mutations, visibility and undo coordinated in `electron/mapState.cjs`. Both are still large. Extract a service when its inputs, outputs and tests can be defined independently. The same principle keeps one wizard draft across tabs and one graphics cache across throws.

## State and event lifetimes

- Simulate rolls against the full window. The projected corners must stay visible at every frame, including during a bounce. Rescale recorded positions when the viewport changes so later dice collide with earlier dice where they appear. Keep the host's result and the landing orientation unchanged.
- Each mounted map owns one `useMapModel`. The same render supplies its input handlers and layers. Import `MapModel` as a type. Keep draft selections and grid previews in `useMapEditorState` and `useMapGrid` so closing a panel does not erase an unfinished gesture.
- A drag can begin on one layer and end on another. Follow `pointerDown.ts`, `pointerMotion.ts` and `selection.tsx` for pointer capture, movement and picking. `touch.ts` handles touch and `dropHandlers.ts` handles external drops. Label and image rendering lives in `MapArtwork.tsx`.
- Keep the visual order in `MapWorld` when moving a layer. Lit labels sit below darkness and unlit labels above it. A player can see only the labels and tiles the host sends. For visibility tests, place an owned token on each side of an obstruction.
- Keep character choices in the wizard state hook mounted above the active page. Pass the fields and actions each step needs as props. Moving back to a previous step must preserve the draft.
- Keep the play update handler in `session/playUpdates.ts` scoped to one connection. Preserve sequence checks when applying map updates or delaying combat changes until dice settle. Outbound operations live in `useMapActions`, `useRecordOperations` and `useTableActions`. `useSessionAssets` owns asset handling.
- Each session owns one request queue. Send acknowledged operations through `requests`. Use `id`, `action` or `done` for the standard responses and `request` for a custom payload. A closed connection rejects its pending operations. Request numbers continue across reconnects.
- Scene publication tracks the newest fetch separately for the GM preview and the shared table. Both destinations use one commit queue, keeping map images paired with the correct scene data.

## Verification

Run from the project root. The combined run rebuilds the renderer and exercises the desktop. The standalone GUI checks use that build. Run them in sequence because some fixtures share a port.

```powershell
npm run check:project -- --desktop
node scripts/check-fg-data-folder.mjs
node scripts/check-map-links.mjs
npm run dice
node --import tsx scripts/check-dice-rails.ts
node scripts/check-shadow-dice.mjs
node scripts/verify-dice-borders-ui.mjs
node scripts/verify-map-play-ui.mjs
node scripts/verify-mapedit-ui.mjs
node scripts/verify-settings-ui.mjs
node scripts/verify-dicechat-ui.mjs
node scripts/verify-session-ui.mjs
node scripts/verify-order-ui.mjs
node scripts/verify-quickslots-ui.mjs
node scripts/verify-dnd35-ui.mjs
node scripts/verify-bfrpg-sheet-ui.mjs
node scripts/verify-book-edit-ui.mjs
node scripts/verify-records-ui.mjs
```

The records walkthrough needs local SRD content. The standalone `verify-dice-borders-ui.mjs` checks the rendered dice in a Chrome player window. It samples the WebGL canvas on all four rebounds and through a resize.

The combined run includes dice boundaries, wizard navigation, session requests, sound playback and a save and reopen test for scene audio. `check-desktop-modules.mjs` checks every renderer TypeScript module for cycles through static imports and re-exports. It also checks startup paths and shared link helpers. It skips type-only imports, dynamic edges and third-party packages. `check-startup-ui.mjs` exercises deferred panels, the party token and stash, and interrupted downloads.

For a visual effects check, open a shared map with two tokens and try the nine previews under Settings → Combat. Check the canvas for visible output, the console for shader errors and the idle map for lingering effects.
