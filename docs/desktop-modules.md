# Desktop module guide

The entry points below keep their existing exports. Import the smallest module that owns the work when adding an internal caller. For example, a record that asks to speak as a character uses `ui/chat/voice.ts`. Pulling in `ChatDock` there would load the record window from inside its own dependency chain.

Paths in the table are relative to `src/`.

| Entry point | What lives here | Where to make changes |
| --- | --- | --- |
| `table/MapView.tsx` | Memoized viewport, event wiring and layer order | `table/map/` contains the model, input handlers, layers, overlays, menus and toolbars. `MapWorld.tsx` orders the layers that follow world coordinates. |
| `table/MapEditor.tsx` | Tab navigation, common controls and options that survive a tab change | `table/editor/` holds the tab components, tool button and editor types. `map/MapEditorPanel.tsx` connects the editor to the viewport. |
| `table/CombatVfxLayer.tsx` | WebGL lifetime, animation loop, subscriptions and cleanup | `table/vfx/` owns the particle pools, geometry, scene helpers, projectiles, event effects and persistent hazards. Keep the renderer lazy in `map/MapEffects.tsx`. |
| `ui/Desktop.tsx` | Which windows and docks to show | `ui/PlayersWindow.tsx`, `CombatList.tsx`, `TableNotifications.tsx`, `useWallpaperStyle.ts` and `useReopenWindows.ts` handle the individual jobs. |
| `ui/Settings.tsx` | Settings navigation and tab composition | `ui/settings/` holds search, personal controls, dice, system panels, game options, themes and decals. |
| `ui/ChatDock.tsx` | Chat entry, history, commands, voice choice and tray composition | `ui/chat/` holds message rendering, roll cards, voice state, tray art, the separate tower, hand gestures and dock placement. |
| `session/useSession.ts` | Join, reconnect, incoming messages and the public session API | `session/connection.ts` handles sign-in helpers. `requests.ts` matches replies. `useScenePublisher.ts` publishes scenes. `bookTypes.ts`, `chatTypes.ts` and `mapState.ts` define the data consumed by the UI. |
| `table/map/useMapModel.ts` | Shared state and the model consumed by the layers | `useMapNavigation` owns the camera, `useMapKeyboard` owns shortcuts, `useMapTargeting` owns targets and `useMapLinks` opens linked content. |
| `characters/Wizard.tsx`, `Wizard5e.tsx` and `Wizard2e.tsx` | Step navigation and the page currently on screen | `characters/siegeWizard/`, `characters/wizard5e/` and `characters/wizard2e/` hold the corresponding state hooks and individual step components. |
| `books/Books.tsx` | The book window and its navigation | `books/reader/` contains the shelf, reader, popouts and supporting controls. |
| `books/Records.tsx` | Record selection and window coordination | `books/records/` holds the catalog, details, formatted text, imports and item forge. |
| `books/RecordEditor.tsx` | Record editor entry point | `books/editor/` contains the individual forms, shared fields, drops, sharing and undo logic. |
| `ui/QuickSlots.tsx` | Quick slot display and interaction | Use `ui/linkDrag.ts` for the shared drag payload so a link source can load without the entire quick slot UI. |
| `dice/DiceLayer.tsx` | Window sizing, animation and the lifetime of WebGL resources | `dice/throw.ts` records the roll. `dice/rails.ts` handles fast impacts, camera projection and window resizes for public and hidden rolls. |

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
node scripts/verify-book-edit-ui.mjs
node scripts/verify-records-ui.mjs
```

The records walkthrough needs local SRD content. The standalone `verify-dice-borders-ui.mjs` checks the rendered dice in a Chrome player window. It samples the WebGL canvas on all four rebounds and through a resize.

The combined run includes `check-dice-rails.ts` for projected corners and overlapping throws, `check-wizard-pages.mjs` for character choices across tab changes, `check-play-updates.mjs` for message ordering and `check-session-requests.mjs` for out-of-order replies, stale messages, failed sends and reconnects. `check-desktop-modules.mjs` follows local static TypeScript imports and re-exports through the renderer. It rejects cycles involving the listed features, skipping type-only references and lazy imports. It does not inspect dynamic loading or third-party packages.

For a visual effects check, open a shared map with two tokens and try the nine previews under Settings → Combat. Check the canvas for visible output, the console for shader errors and the idle map for lingering effects.
