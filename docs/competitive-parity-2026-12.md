# Competitive Feature Parity Audit — Maelstrom VTT (1.3.9+, Dec 2026)

Code-verified feature-by-feature comparison of **Maelstrom VTT** against five leading virtual tabletops, conducted as part of **Priority 5 (Competitive Feature Parity)** on the Road to 100/100.

## Classification Key
- **Superior** — Maelstrom meaningfully exceeds the reference VTT out of the box (more automation, cleaner UX, or native support where the rival requires paid/community add-ons).
- **Equivalent** — Full functional parity for real-world play.
- **Inferior** — Implemented in Maelstrom, but with measurable friction, partial coverage, or missing polish compared to the rival.
- **Missing** — Not currently implemented in Maelstrom.
- **Intentionally excluded** — Deliberately omitted to preserve stability, security, zero-maintenance architecture, or low cognitive complexity.

---

## 1. Fantasy Grounds Unity — Automation & GM Workflow

| Feature | Classification (Pre-P5) | Maelstrom Implementation & Gap Notes | P5 Action |
|---|---|---|---|
| Combat Tracker (initiative, rounds, turn undo, delay, hidden foes, numbering, group init, Action Deck) | **Superior** | `electron/combat.cjs`, `src/combat/CombatTracker.tsx`. Full turn/round undo, 54-card deck, low-first 2E weapon/spell speed, auto-sync tokens, scrolling combat text, TurnTimer. | Preserve |
| Attack / Damage / Save / Area Template Auto-Resolution | **Superior** | `electron/combat.cjs`, `electron/combat/dnd5e.cjs`, `electron/combat/powers.cjs`. Auto-hit/crit, auto-save, half/full damage cards, area template auto-targeting, recharge 5–6. | Preserve |
| Ongoing Damage (`DMGO:`), Regeneration (`REGEN:`), Start-of-Turn Saves (`SAVES:`) | **Inferior** | `DMGO:` regex rejected typed damage (`DMGO: 1d6 fire`) and bypassed resistances; `REGEN:` and `SAVES:` were parsed as tags only without execution. | **Close in P5** |
| Damage Resistance / Immunity Qualifiers (nonmagical, silver, adamantine) | **Inferior** | `electron/combat/dnd5e.cjs` ignored qualifiers, so magical/silvered/adamantine attacks still suffered nonmagical resistance. | **Close in P5** |
| NPC Temp HP & NPC Concentration Tracking | **Inferior** | PCs had full Temp HP & auto-Concentration saves, but NPCs had `temp: 0` hardcoded and could not hold Concentration. Also caster concentration indicator was implicit. | **Close in P5** |
| Party Sheet (HP/AC/XP/loot/coins/marching & watch order/group checks/rests) | **Equivalent** *(Saves view Inferior)* | `electron/party.cjs`, `src/party/PartySheet.tsx`. Full XP banking, parcel splitting, stash trading, 7×7 formation grid, interactive Ask-Players group checks, ruleset rests. Missing Saving Throw totals & Passive Insight/Investigation columns. | **Close in P5** |
| Encounters, Treasure Parcels, Rollable Tables & Story Templates | **Superior** | `electron/content.cjs`, `shared/tables/roll.mjs`. Pre-placed encounter tokens, `$PC` scaling, nested sub-table chaining, inline `[[rolls]]`, boxed read-aloud bubbles. | Preserve |
| Calendars, Time Advancement & Torch Timers | **Equivalent** *(Sync Inferior)* | `electron/calendar.cjs`, `electron/table/torches.cjs`. Multi-calendar, moons, holidays, `clockLight` sync, live Torch HUD. Gap: advancing calendar `+10m`/`+1h` did not decrement wall-clock `torchClocks`. | **Close in P5** |
| Whispers, Chat Languages & Real Script Fonts | **Superior** | `shared/text/scripts.mjs`. Deterministic garbling + 11 real Noto Unicode script fonts with automatic speaker translation. | Preserve |
| Resource Bookkeeping (Ammo, Consumables, Rations, Oil, Encumbrance) | **Superior** | `electron/bookkeeping.cjs`. Ruleset-aware automated tracking with per-category GM toggles ("fun mode"). | Preserve |
| Quick Search (`Ctrl+K`) | **Inferior** | `src/ui/QuickSearch.tsx`. Searched windows, book titles, and campaign records, but missed Scenes, Stage Acts, Sound groups, and active Book records. | **Close in P5** |
| Story Pins on Maps | **Superior** | `src/table/MapPin.tsx`. 13 distinct color/glyph medallions with shared-eye indicators. | Preserve |
| Hotbar & Macros | **Inferior** | `src/ui/QuickSlots.tsx`. 4 pages × 12 F-key slots, but limited to single-line slash commands without `@selected`/`@target` variables. | **Close in P5** |

---

## 2. Foundry VTT — Extensibility, Lighting, Effects & Customization

| Feature | Classification (Pre-P5) | Maelstrom Implementation & Gap Notes | P5 Action |
|---|---|---|---|
| Walls, Doors, Secret Doors, Terrain, One-Way, Windows & Door Audio | **Superior** | `shared/map/geometry.mjs`, `shared/map/doors.mjs`, `electron/map/walls.cjs`. Full Foundry sense levels + 5 door materials, 3 window types, locked rattle/unlock audio & chat narration. | Preserve |
| Dynamic Lighting, 11 Light Animations, Magical Darkness & Sun/Moon Shafts | **Superior** | `electron/map/lighting.cjs`, `src/table/Lighting.tsx`. Flicker/torch/pulse/sweep/chroma + interior/roof shadow zones + exterior sunlight shafts + 24h calendar sync. | Preserve |
| WebGPU / WebGL2 GPU Fog of War & Senses (Darkvision, Blindsight, Truesight, Tremorsense) | **Superior** | `src/table/FogOfWar.tsx` (native WGSL + GLSL 2-pass blur), `electron/map/vision.cjs`. Pixel-verified soft fog + full sense family + GM single-token eyes preview. | Preserve |
| Overhead Tiles, Weather Shaders & 3D Hazard VFX with LOS Clipping | **Superior** | `src/table/Weather.tsx`, `src/table/CombatVfxLayer.tsx`, `src/table/map/MapArtwork.tsx`. Overhead auto-fade roofs, 11 weather shaders, 10 LOS-clipped 3D hazard VFX props, 16K tiled maps. | Preserve |
| Token Auras | **Missing** | No concentric aura rings on tokens (`electron/map/tokens.cjs`). | **Add in P5** |
| Token Bars, Rotation, Flip, Lock & Full-State Duplication | **Inferior** | Single HP bar only (no Bar 2 / temp HP bar); rotation required `Shift+Wheel` (inaccessible on trackpads/tablets); no token `flipX`/`flipY`, no per-token `locked`, and `Ctrl+C`/`Ctrl+V` dropped size/faction/light/elevation/artId. | **Close in P5** |
| Spell Templates & Grid Snapping | **Equivalent** *(Snap Inferior)* | `electron/map/templates.cjs`, `src/table/map/useMapTargeting.ts`. Wall-blocked coverage, auto-targeting, emanations, turn expiry. Gap: manual placement didn't snap origin to grid intersections/centers. | **Close in P5** |
| Alert Pings & Camera Pull | **Equivalent** *(Alert Missing)* | Normal ping + `Shift+Ping` camera pull exist; missing distinct Alert/Warning ping style. | **Close in P5** |
| Embedded Map Studio & Multi-VTT Importers (FG, Foundry, UVTT) | **Superior** | `electron/studio/`, `electron/importers/`. Built-in live Map Studio + `.mod`, Foundry JSON/zip, `.dd2vtt`/`.uvtt`, `.kpack` export. | Preserve |
| External Ruleset Packages & `.kpack` Ecosystem | **Equivalent** | `shared/packgame/`, `electron/packGame.cjs`, `docs/pack-games.md`. Zero-engine-edit external `.kpack` rulesets proven across 3 radically different game systems (Priority 2). | Preserve |
| Arbitrary Untrusted 3rd-Party JS Monkey-Patch Modules | **Intentionally excluded** | Foundry's monkey-patch module ecosystem causes severe version breakage on every update. Maelstrom uses declarative `.kpack` packages, ruleset manifests, custom themes, and multi-line macros instead. | Documented |

---

## 3. Roll20 — Browser Accessibility & Onboarding

| Feature | Classification (Pre-P5) | Maelstrom Implementation & Gap Notes | P5 Action |
|---|---|---|---|
| Zero-Install Browser Join (LAN + Zero-Port-Forward Cloud Relay + QR/Invite Link) | **Superior** | `electron/relayClient.cjs`, `src/ui/SessionTools.tsx`. Built-in Cloud Relay (`maelstromvtt.com/t/<id>/`), UPnP, invite link with `#pw=` fragment, QR code. | Preserve |
| 1-Click Guest Join (Name-Only Browser Entry) | **Inferior** | Backend (`electron/table/sessions.cjs:522`) already permits passwordless new seats, **but** `SetupScreen.tsx:554` enforced `required minLength={6}` on personal password, blocking name-only guest join. | **Fix in P5** |
| Instant Character Claim & Release | **Superior** | `src/characters/CharacterSelect.tsx`. Auto-opens for players without a character, with read-only preview + 1-click Take/Release. | Preserve |
| In-App Onboarding Checklist, Interactive Tour & Shortcuts Modal | **Equivalent** | `src/ui/GettingStarted.tsx`, `src/ui/ShortcutsModal.tsx`. Auto-ticking GM & Player checklists + guided tour. (Fix stale `pages 1–8` typo in `ShortcutsModal`.) | **Polish in P5** |
| Dice Roller, 3D Physics Dice, Modifier Stack & Chat Slash Commands | **Superior** | `src/dice/`, `electron/modifiers.cjs`, `src/ui/chatCommands.ts`. Full 3D dice + packs + towers + host modifier stack + ruleset ADV/DIS presets. | Preserve |
| Responsive Tablet & Phone Support | **Equivalent** *(Touch Tools Inferior)* | Pinch-zoom, touch pan, 44px touch targets, responsive mobile breakpoints (Priority 3). Adding toolbar `M` Measure tool & HUD Rotate unlocks touch measuring & rotating. | **Close in P5** |
| Built-in WebRTC Voice / Video Mesh | **Intentionally excluded** | Browser P2P video meshes degrade beyond 4–5 seats without expensive TURN relays, and most tables rely on Discord/dedicated voice. Keeps Maelstrom lean and zero-cost to self-host. | Documented |

---

## 4. Alchemy RPG — Cinematic Presentation & Theater of the Mind

| Feature | Classification (Pre-P5) | Maelstrom Implementation & Gap Notes | P5 Action |
|---|---|---|---|
| Theater of the Mind / Stage Acts, Painted Moods & Campaign Landing Scene | **Equivalent** | `electron/theater.cjs`, `src/theater/TheaterStage.tsx`, `src/theater/TheaterWindow.tsx`. Up to 120 reusable Acts, Ken Burns drift, dim/vignette, landing scene, non-destructive tactical map auto-tuck. | Preserve |
| Animated / Looping Video Backdrops & Smooth Crossfade Transitions on Stage | **Missing** | Maps supported `.webm`/`.mp4` (`MapVideo.tsx`), but Theater Stage only rendered static CSS `backgroundImage` with hard-cuts between Acts. | **Add in P5** |
| Multi-Layer Ambient Audio & Clean Act Switching | **Inferior** | Backend supported 12 ambience layers, but `TheaterWindow.tsx` only exposed 1 ambience slot and switching Acts could leave previous Act music/ambience playing when the new Act omitted them. | **Close in P5** |
| Automatic Web Audio Ducking (Voices / SFX / Read-Aloud over Music & Ambience) | **Missing** | `src/sound/soundEngine.ts` had independent volume buses with no automatic ducking envelope when voices or dramatic cues played. | **Add in P5** |
| Cast Spotlight Art Picker & Speaker `/id` Sync | **Inferior** | Custom non-record Stage speakers had hardcoded `art: ""` (initials only), and clicking "Speaking" did not sync the GM's chat `/id` speaker. | **Close in P5** |
| Cinematic Focus Mode (Hide Chrome on Stage) | **Missing** | No 1-click focus toggle to fade sidebar/non-essential UI chrome during Theater Stage scenes. | **Add in P5** |
| Synced Music Playlists, Spatial Wall-Muffled Map Audio & Sound Pack Maker | **Superior** | `electron/table/audio.cjs`, `src/sound/soundEngine.ts`. Late-joiner elapsed seek, 4s crossfades, wall-muffled positional audio, built-in `.kpack` sound pack maker. | Preserve |
| 3D Dice Aesthetics, Custom Inclusions, Damage-Tinted Dice & Dice Towers | **Superior** | `src/dice/`, `src/ui/TowerArt.tsx`. | Preserve |

---

## 5. Owlbear Rodeo — Simplicity & Speed

| Feature | Classification (Pre-P5) | Maelstrom Implementation & Gap Notes | P5 Action |
|---|---|---|---|
| 1-Click Blank Tactical Scratchpad / Grid Map | **Missing** | No instant "New Blank Grid Map" button for zero-prep improvised encounters. | **Add in P5** |
| Instant Image Drop onto Map (Open as Map / Drop as Token / Add as Tile) | **Inferior** | Dropping an image onto a map always replaced the scene (defaulting to gridless + LOS blackout, showing black to players until configured), never offering "Drop as Token" or "Add as Tile". | **Close in P5** |
| Single-Key Map Tool Shortcuts (`V`, `M`, `P`, `D`, `T`, `Q`/`E`, `Ctrl+D`) | **Inferior** | Missing quick tool keys and non-wheel rotation / duplicate shortcuts. | **Add in P5** |
| Direct Token HP Editing in `TokenHud` | **Inferior** | Worked only for GM on active Combat Tracker tokens; players couldn't adjust their own token's HP directly in `TokenHud`, nor could GMs adjust off-tracker tokens. | **Close in P5** |
| Ad-Hoc Zero-Prep Quick Combat Entry | **Inferior** | `CombatTracker.tsx` quick-add defaulted to `hp: 1, ac: 10` with no inline HP/AC parsing and ignored the `tokens` placement checkbox. | **Close in P5** |
| Fast Undo Move, Live Turn Movement Trail & Quick Fade Pointer | **Superior** | `electron/map/movement.cjs`, `src/table/map/MapToolbar.tsx`. | Preserve |

---

## Priority 5 Closure & Verification Results (Completed & Verified)

Every targeted deficiency from the 5-VTT audit has been implemented cleanly and locked behind two permanent automated verification gates wired into `scripts/check-project.mjs`:

1. **`scripts/check-feature-parity.mjs` (Host & Engine Gate — PASS):**
   - **Fantasy Grounds Unity:** Typed `DMGO: 10 fire` routed through `damageTaken()` (resisted to `5`, immune `0`), `REGEN: 10 fire, acid` with fire-damage suppression, `SAVES: DC 1 wisdom` start-of-turn repeated saves, nonmagical / `+1` magical / silvered / adamantine damage qualifiers, NPC Temp HP soaking (`8 -> 3`), NPC Concentration tracking (`concentrating` exposed in `combat.viewFor`), calendar-synced torch timers (advancing `65m` extinguishes a `60m` torch), and Party Sheet saving throw totals + Passive Perception / Insight / Investigation.
   - **Foundry VTT:** Token Auras with strict GM-only privacy isolation (players never receive `gmOnly` auras), `flipX` / `flipY`, per-token `locked` movement guard, secondary resource `bar2` (and automatic Temp HP bar), and multi-line Quick Slot macros (`<=1000` chars with `@selected`/`@target`).
   - **Roll20 & Alchemy RPG:** Passwordless browser Guest Join over WebSocket, and clean Theater Act audio switching (launching Act 2 with empty audio cleanly clears Act 1's music and ambience layers with zero bleed).

2. **`scripts/check-feature-parity-ui.mjs` (Live Electron 45.2.1 + Chrome UI Gate — PASS):**
   - **Roll20:** Real Chromium player joins a live table with name-only (personal password optional, no `required` attribute).
   - **Owlbear Rodeo:** 1-click **New Blank Grid Map** opens immediately with visible SVG pattern grid and open LOS; Smart Drop Pill (`Open as Map · Drop as Token · Add as Tile`); ad-hoc Combat Tracker `"Goblin 7hp 15ac"` with `tokens` checked parses HP/AC and places its map token automatically.
   - **Foundry VTT:** Single-key map tools (`V`, `M` touch/trackpad Measure tool, `P`, `D`, `T`), non-wheel token rotation (`Q`/`E` & HUD button), `TokenHud` Rotate / Flip / Aura / Lock / full-state Duplicate (`Ctrl+D`), Alert Ping (`Alt+Ping`), manual template grid-origin snapping, player self-HP in `TokenHud`, and `ShortcutsModal` (`pages 1–4`). Also fixed a real-world bug caught by the live UI test where the always-open 3D `DiceLayer` popover matched `:popover-open` in `useMapKeyboard.ts` and blocked map keyboard shortcuts.
   - **Alchemy RPG:** Theater Stage looping `.webm`/`.mp4` video backdrops + 800ms Act crossfade, multi-layer ambience UI (up to 12 layers with per-layer volume), automatic Web Audio ducking on voice one-shots, custom Cast portrait picker + `/id` speaker sync, 1-click **Cinematic Focus Mode**, and expanded `Ctrl+K` Quick Search (Blank Grid Map, Stage Acts, and live active Book search).

### Post-P5 Scorecard Impact
- **Zero remaining `Missing` core competitive features** across Fantasy Grounds Unity, Foundry VTT, Roll20, Alchemy RPG, and Owlbear Rodeo (the only two excluded items — arbitrary 3rd-party JS monkey-patch modules and built-in WebRTC video mesh — are documented as **Intentionally excluded** by design).
