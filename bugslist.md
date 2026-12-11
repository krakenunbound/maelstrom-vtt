# Maelstrom VTT bug audit

## Full project audit — Gemini 4 Neon (12/6/2026 · 2026-12-06 19:10 PST, UTC-08:00)

**Auditor:** Gemini 4 Neon · **Filed:** 12/6/2026 (2026-12-06 19:10:00 PST, UTC-08:00) · **Target:** Version `1.1.0` on local `main`, commit `992f0c27eee9d25d6f33db94cd83707b5c69d65f`.

**Scope:** Read-only full-project audit across all 446 source files: `electron/` (90 files), `shared/` (116 files), `src/` (196 files), `studio/web/` (42 files), and `website/src/` (2 files), with targeted attention to all post-11/28 features (Maelstrom Cloud Relay, live asset/dice refresh, crystal/emblem/class-effect dice, frameless popouts & UI scale, window pin/on-top, window sunbeams/shutters/lighthouse/interior zones, world calendars, Foundry/FG importers, and 2014/2024 character wizards). Baseline checks: `npx tsc --noEmit` exited 0; **`npm run coverage` FAILED (exit 1)** due to two table messages missing agent tools (`torch-action`, `party-add-award`). All findings were cross-checked against the 2026-11-28 / 1.0 resolutions below to exclude fixed or settled-by-design items. No application code was modified.

**55 newly logged open findings (`MVT-20261206-157` through `MVT-20261206-211`)** — **28 High**, **21 Medium**, and **6 Low**.

**Top immediate risks:**
1. **Cloud Relay security & reliability:** Direct remote attackers can spoof `x-kraken-relay` / `x-kraken-relay-ip` to bypass IP bans, password rate-limits (`scryptSync` DoS), and Origin checks (`157`); unlisted Cloud Relay table IDs can be hijacked whenever the GM disconnects and permanently locked out for 60 days (`158`); all relayed tables share the `https://maelstromvtt.com` origin, allowing any malicious host to steal `localStorage` account tokens for all other tables (`159`); `new Response(stream, { status: 304 })` throws an uncaught `TypeError` and hangs cached map reloads forever (`160`); chunked POST uploads bypass `MAX_REQ_BODY` / `MAX_PENDING_HTTP` and OOM the Durable Object (`161`).
2. **Crashes, data loss & authorization bypasses:** Non-DM players creating a blank character crash with `ReferenceError: dnd5e is not defined` (`162`); `token-update` light clearing runs as GM before permission checks, letting any player extinguish any token's light and strip `LIGHT:` effects from any combatant (`163`); `assistant.cjs` `touchesDisk` is bypassed via `kraken_sound_pack_maker`, `kraken_packs` (`modules`), and `module: ".."` (`164`); any player can crash every client (White Screen of Death) with `&#2000000;` in a shared note (`167`); `RichText` unmount autosave always drops the last 900 ms of edits (`168`); `PopOut` UI scale offset and `dockBack`/`pagehide` race corrupt or destroy popped-out windows (`169`); PackGame `spec.force` and GM Wizard Roll Control have no server-side enforcement (`166`).
3. **Map lighting, audio, dice, importers & rulesets:** Closed wooden shutters never block LOS or light (`171`); rotating lighthouse beam reveals tokens in 360° on the server (`172`); window sunbeams die near map edges and leak outdoors at dusk (`173`); `tile.layer` typo makes floor tiles vanish outside live LOS (`174`); per-token vision preview aborts on hidden/invisible tokens (`175`); Map Studio ↔ Kraken sync drops window locks, resurrects cleared light fields, and inverts FX `"outside"` masks (`176`); `soundEngine.ts` `setScape()` cancels in-flight ambience/SFX (`177`); Live Refresh fails to bust HTTP `max-age=3600` & Web Audio caches (`178`); 3D dice caches leak VRAM on color-picker drags (`179`); Foundry LevelDB reader can infinite-loop and drops entire subcollections on one missing ID (`181`); Zip Slip / zip-bomb DoS in importers and pack readers (`180`); C&C and Basic Fantasy wizards can permanently deadlock Finish (`184`).

"Source trace" means every line on the path was read directly in the repository at `992f0c27`. "Reproduced" means the defective behavior was also executed directly in Node / CLI against the live module.

| ID | Priority | Area | Finding | Evidence | Status |
|---|---|---|---|---|---|
| MVT-20261206-157 | High | Cloud Relay / Auth | Remote spoofing of `x-kraken-relay` / `x-kraken-relay-ip` bypasses IP bans, password rate-limiting (`scryptSync` DoS), Origin checks, and loopback guards | Source trace | Open |
| MVT-20261206-158 | High | Cloud Relay / Security | Unlisted Cloud Relay table IDs can be hijacked when GM disconnects and permanently locked out for 60 days via `/api/lobby/checkin` | Source trace | Open |
| MVT-20261206-159 | High | Cloud Relay / Security | Same-origin XSS & cross-table `localStorage` account token theft across all `https://maelstromvtt.com/t/<id>/` relayed tables | Source trace | Open |
| MVT-20261206-160 | High | Cloud Relay | `TableRelay` throws uncaught `TypeError` and hangs forever on HTTP `304 Not Modified` (and `204`/`205`), stalling cached map reloads | Reproduced | Open |
| MVT-20261206-161 | High | Cloud Relay / DoS | Durable Object OOM DoS via chunked HTTP uploads bypassing `Content-Length` / `MAX_PENDING_HTTP` and uncapped WS frame amplification | Source trace | Open |
| MVT-20261206-162 | High | Characters / Crash | Uncaught `ReferenceError: dnd5e is not defined` crashes blank character creation for any non-DM player | Reproduced | Open |
| MVT-20261206-163 | High | Auth / Lights | `token-update` light handler runs as GM before permission checks, letting players extinguish any token's light, strip combat `LIGHT:` effects, and mutate `facing` | Source trace | Open |
| MVT-20261206-164 | High | Assistant Security | DM Assistant `touchesDisk` guard bypassed via `kraken_sound_pack_maker`, wrong param names on `kraken_packs` (`modules`), and relative `module: ".."` | Source trace | Open |
| MVT-20261206-165 | High | Auth / Chat | Whisper interception via player character named after another player's account/seat or custom-named GM | Source trace | Open |
| MVT-20261206-166 | High | Auth / Wizards | GM Character Wizard Roll Control & method restrictions lack server-side enforcement (+ UI bypasses in 5E/2E/3.5E and PackGame `spec.force = true`) | Source trace | Open |
| MVT-20261206-167 | High | Frontend / Crash | Unbounded `String.fromCodePoint` in `decodeEntities` lets any player crash all clients (WSOD) via `&#2000000;` in a shared note/record | Reproduced | Open |
| MVT-20261206-168 | High | Frontend / Data Loss | `RichText` unmount autosave always drops edits made within the last 900 ms (stale closure + null `ref.current` in passive cleanup) | Source trace | Open |
| MVT-20261206-169 | High | Popouts / UI Scale | `screenOffset()` mixes unzoomed OS DIPs with zoomed CSS pixels under UI scale, and `dockBack` races with `pagehide` to destroy windows instead of docking | Source trace | Open |
| MVT-20261206-170 | High | Frontend Session | Deferred 3D-dice callbacks in `useSession` lack socket-generation guards and `diceStore.disconnect()` leaves queues alive, leaking old table state | Source trace | Open |
| MVT-20261206-171 | High | Map / Lighting & Doors | Closed wooden shutters never block LOS or artificial light (and leak bounce light outdoors); legacy FG/Foundry windows fail style updates & play door sounds | Source trace | Open |
| MVT-20261206-172 | High | Map / Lighting | Rotating lighthouse beam (`animation: "sweep"`) reveals tokens/labels and spoils C&C darkvision in a full 360° circle on the server | Source trace | Open |
| MVT-20261206-173 | High | Map / Lighting | Window sunbeams die near map edges (unclamped origin), `lightBlockers`/`openings` ignore `wall.hidden` & open toggle walls, and `sunb:` leaks outdoor visibility at dusk | Source trace | Open |
| MVT-20261206-174 | High | Map / Fog of War | Below-floor image tiles vanish outside live LOS due to `tile.layer === "below"` typo instead of `tile.level` | Source trace | Open |
| MVT-20261206-175 | High | Map / Vision Preview | Per-token vision preview immediately aborts when selecting a hidden or invisible token | Source trace | Open |
| MVT-20261206-176 | High | Map Studio / Bridge | Studio ↔ Kraken sync loses window open/locked states, resurrects cleared light fields (`speed: 0` → `0.5`), inverts FX `"outside"` masks / drops brush strokes / breaks `sand`, drops region `on`; Play Test door overrides leak into Editor lighting | Source trace | Open |
| MVT-20261206-177 | High | Frontend Audio | `soundEngine.ts` `setScape()` increments `scapeGen` on every update, silently cancelling in-flight ambience loops, placed map sounds, and one-shot SFX | Source trace | Open |
| MVT-20261206-178 | High | Live Refresh / Cache | Live Refresh fails to bust HTTP `max-age=3600`, Web Audio `buffers`, and image dimension caches for wallpapers, decals, towers, GM icons, art, and sounds | Source trace | Open |
| MVT-20261206-179 | High | 3D Dice / GPU | Unbounded GPU VRAM & `CanvasTexture` leak in 3D dice caches on color-picker drags, plus leaked/stuck `emblem|` label materials on refresh/error | Source trace | Open |
| MVT-20261206-180 | High | Security / Packs | Zip Slip / path traversal in Foundry `.zip`/`module.json` import and `FoldersWindow` `.kpack` drop (`ruleset: ".."`), plus unchecked zip bounds / zip-bomb OOM in `artPacks.cjs`, `decals.cjs`, `packs.cjs` | Source trace | Open |
| MVT-20261206-181 | High | Importers / Export | Infinite loop & OOM on truncated LevelDB files; single missing ID drops entire Foundry subcollections; unclosed `<frame>` corrupts read-aloud boxes; unescaped XML/JSON breaks links & pack exports | Source trace | Open |
| MVT-20261206-182 | High | Packs & Tables | `packIndex()` keys subfolder packs by relative path breaking `packFor()`; `findTable()` matches wrong book on shared FG IDs; `rollTable()` crashes on `[1/2]` / `()` / mid-formula `*` | Reproduced (partial) | Open |
| MVT-20261206-183 | High | Combat / Economy | Pre-combat effects expire before Round 1 starts; depleted (`count: 0`) stacks duplicate in Party Stash & sell for free gold in Shops; negative calendar years corrupt `bookkeeping.timePassed()` | Source trace | Open |
| MVT-20261206-184 | High | Wizards / Drops | C&C Wizard broken when restricted to Standard Array or Point Buy; BFRPG Wizard permanently disables Finish switching same-HD classes with Full Hit Dice; item drops overwrite existing items in Astra & Traveller | Source trace | Open |
| MVT-20261206-185 | Medium | Agent Coverage | `npm run coverage` fails: `torch-action` and `party-add-award` table messages have no agent tool | Reproduced | Open |
| MVT-20261206-186 | Medium | Privacy / Torches | `syncTorches` tracks GM private prep tokens, unshared map tokens, and unidentified creature names — leaking them to players and burning prep lights | Source trace | Open |
| MVT-20261206-187 | Medium | Auth / Maps & Party | Excluded players can mutate unshared maps, download unshared `@campaign/` token art, and force throwaway PCs onto Party Sheet & Combat Tracker via `token-place` | Source trace | Open |
| MVT-20261206-188 | Medium | Cloud Relay / Lobby | 30 s hard timeout kills large downloads, no cancel abort / backpressure / pong liveness check, framing headers forwarded verbatim; `family: 4` breaks IPv6-only lobby; home IP leaked on relay blip | Source trace | Open |
| MVT-20261206-189 | Medium | Backend / Stability | `prefs.cjs` accepts 20 MB/player GM-only `moduleSets` and runs O(N²) trimming; `withManual` async race corrupts concurrent rolls; `assistant.cjs` missing `AbortSignal`/timeout wedges `busy = true` | Source trace | Open |
| MVT-20261206-190 | Medium | Electron Lifecycle | Backend crash-restart fork bomb & hung `backendReady`; unguarded `child.postMessage` / destroyed dialogs; stale `popOutWindows` delete after reload; `relayClient.stop()` unsettled `ready`; `start-host` error leak | Source trace | Open |
| MVT-20261206-191 | Medium | Folders / Assets | `CONTENT_KINDS` accepts `.svg`/`.webm`/`.mp4` that `decals.cjs` silently ignores (and rejects `.gif` on decals); `countIn()` `/[\/]/` misses Windows `\` paths | Source trace | Open |
| MVT-20261206-192 | Medium | Map UI / Weather | `Weather.tsx` leaks WebGLRenderer/rAF and blanks permanently through zero `rect`; Party Vision players without own tokens lose doors & see blackout banner; Interior zones render as red `⚠` traps; `MapView.tsx` leaks pan listeners | Source trace | Open |
| MVT-20261206-193 | Medium | Dice UI / WebGL | Dice pack refresh race disposes mid-flight textures & caches blank `trayArt` thumbnails; `DicePreview`/`DiceLayer` omit `forceContextLoss()` & `webglcontextlost`; external Dice Tower ignores `towerScale` for clamping & menu | Source trace | Open |
| MVT-20261206-194 | Medium | Sound System | `soundPackMaker.cjs` puts `sfx/Windows/*` in Chat triggers; locked/unlock sounds lack `sfx/Effects/` fallback; `PackMaker` leaks Blob URLs & unstoppable audio; `soundEngine.setPlaced` leaks Web Audio nodes | Source trace | Open |
| MVT-20261206-195 | Medium | Wallpapers / Settings | Wallpaper smart-fit misses numbered `Scene` files and sticks on `"fill"` for standard tiled wallpapers; `DecalPicker` retains stale `chosen`/`fit` and clears `"wallpaperFit"` on non-wallpaper pickers | Source trace | Open |
| MVT-20261206-196 | Medium | Frontend Session | `dropOnCreature` clears targets & fires untargeted actions on non-CT creatures (and `??` mishandles `entryId: ""`); `useSession.reset()` leaks 14 state fields/refs across sessions | Source trace | Open |
| MVT-20261206-197 | Medium | Windows / Books UI | `lastRecordNames` blocks live titlebar sync; QuickSlot `kraken:open-scene` breaks on book handouts & `preloadNamed` reads stale `pack`; popped-out `BookWindow` ignores page jumps; `onTop` z-order bugs; header button dblclick resets placement | Source trace | Open |
| MVT-20261206-198 | Medium | QuickSearch UI | `QuickSearch` (Ctrl+K) lets players open blank GM-only `Session Log` and lacks CJK `isComposing` guard | Source trace | Open |
| MVT-20261206-199 | Medium | Books / Clocks / Party | `books.cjs` collides same-named packs across games, crashes on unreadable subfolders & misses 2nd-level `stamp()`; hidden GM clocks leak names/segments to public chat; Party Sheet ignores `data.meters` for Ironsworn | Source trace | Open |
| MVT-20261206-200 | Medium | Importers (Foundry) | Foundry character import rounds half-proficiency (`0.5`) to `1`; NPC import sets `0 XP` for CR 21–30 monsters; v10/v11 numeric `scene.grid` dropped to `100` | Source trace | Open |
| MVT-20261206-201 | Medium | World Calendars | Shire Reckoning skips 5 weekdays every month; `settingCalendar` matches `"satyr"`/`"martyr"` as Dark Sun; Eberron's 3 moons are permanently phase-locked; `calendar.advance()` loop DoS & unchecked `updateNote()` day | Reproduced (partial) | Open |
| MVT-20261206-202 | Medium | Combat / Dice / Records | `applyCard` miscomputes `row.taken` on capped un-heal; `foodLeft`/`waterLeft`/`eatDay` treat `""` uses/charges as 0; `categorize.mjs` checks `isMagic` vs `ismagic`; `4dF!` never explodes (`n = 3`); crit doubling skips space-separated dice | Reproduced (partial) | Open |
| MVT-20261206-203 | Medium | Ruleset (5E) | Class tool proficiencies dropped across Wizard/`buildFromSpec`/`applyChoices`; multiclass slots ignore 2014 `legacy` & `levelUp` drops `legacy`; `levelUpPlan` drops `abilityMod` & subclass spells; `buildFromSpec` negative-CON HP loss; Race `+0` summary | Source trace | Open |
| MVT-20261206-204 | Medium | Rulesets (C&C/3.5/2E/BF) | C&C Wizard clears max HP on Race change & `CncAbilities` leaks non-selected support / omits Class Plus abilities; 3.5E low-score reroll bypass via swap; 2E Wizard uses pre-racial INT/WIS; BFRPG `magicOf()` double-counts `+N` & `bonus` | Source trace | Open |
| MVT-20261206-205 | Medium | Options / Ruleset Auth | Partial `setTableOptions` patches wipe unspecified keys on `wizardCc`, `wizard5e`, and `wizardBf`; Forged `editForged` allows players to edit `actions.*` despite UI disabling it for non-GMs | Source trace | Open |
| MVT-20261206-206 | Low | Relay & Backend | Cloud Relay WS upgrades lack `Origin` validation (CSWSH) & leak host socket on send error; duplicate `power` key in `kraken_combat` schema; `accounts.signOut` omits rollback on save failure | Source trace | Open |
| MVT-20261206-207 | Low | Map / Lighting Polish | Token carried lights strip `animation`/`speed`; dim-only lights (`brightPx === 0`) lose center `coreCut` via duplicate `offset="0"` SVG stops; "Use Interior zones" copies disabled zones & keeps old brush strokes | Source trace | Open |
| MVT-20261206-208 | Low | Dice / Decals / Sound | `models.ts` `inclusionMeshes()` crashes when `accent` is undefined; `DicePreview.tsx` omits `sparkColors`/motion; `decals.cjs` `replace: true` broken by SHA-1 dedup; `soundTriggers.cjs` empty regex for numeric/non-ASCII monster folders | Source trace | Open |
| MVT-20261206-209 | Low | Frontend UI / Relay | `ModifierBox` menu ignores `pageZoom`; popped-out windows omit accessibility root attrs; `/check`/`/save`/`/skill` ignore `speakAs`; Cloud Relay `#pw=` `sessionStorage` key collides across tables | Source trace | Open |
| MVT-20261206-210 | Low | Windows / QuickSlots | `QuickSlots` labels pages 2–4 `F13`–`F48`, unguarded `localStorage` read & leaked drag listeners (`QuickSlots`/`ChatDock`/`Windows`); `StoryWindow` title sticks on Back; `App.tsx` keeps stale `mapHeld`; resize stacks multi-instance windows | Source trace | Open |
| MVT-20261206-211 | Low | Wizards / Export | 5E Commit tab shows pre-purchase coin; Astra Wizard retains cart across Path switches (negative credits); Descending Darkness max level `12` ignored by hardcoded `20`; `dnd35.cjs` `hooks.drop` rejects `spelldesc`; client `.kraken.json` export stamps C&C | Source trace | Open |

---

### MVT-20261206-157 · Remote spoofing of `x-kraken-relay` / `x-kraken-relay-ip` bypasses IP bans, password rate-limiting, Origin checks, and loopback guards

**High · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** `tableServer.cjs:6259` binds on `0.0.0.0`, accepting direct LAN and port-forwarded Internet connections. On WebSocket connection (`tableServer.cjs:3471-3472`), the server sets `const relayed = request.headers?.["x-kraken-relay"] === "1"` and `const remote = relayed ? String(request.headers?.["x-kraken-relay-ip"] || "relay") : ...` without checking whether `request.socket?.remoteAddress` is loopback or verifying a shared secret. Any remote direct client can send `x-kraken-relay: 1` with an arbitrary `x-kraken-relay-ip`:
1. **IP-ban bypass & unbannable seats:** Rotating `x-kraken-relay-ip` (or setting `127.0.0.1`) bypasses `bannedAs(name, remote)` (`3533`), and when the GM bans that seat, line `6034` checks `isLoopback(client.address)` and records `address: ""`.
2. **Password brute-force & `scryptSync` CPU DoS:** Rotating `x-kraken-relay-ip` on every attempt makes `waitFor(remote)` always `0`, defeating rate-limiting, evicting real entries from the 2,000-entry `misses` cap (`3467`), and hammering synchronous `crypto.scryptSync` (`accounts.cjs:23`).
3. **Origin bypass & loopback spoofing:** `!relayed` (`3476`) skips `Origin` validation, and `x-kraken-relay-ip: 127.0.0.1` makes `isLoopback(remote)` true (`theHost` at `3530` and `decideRole` at `3571` do not check `!relayed`).

**Source** `electron/tableServer.cjs:3470-3487, 3530-3545, 3571, 6034` · `electron/relayClient.cjs:73, 114-119` · `electron/accounts.cjs:22-24`

**How to fix.** Generate a random per-server `relaySecret` shared between `tableServer.cjs` and `relayClient.cjs` via `backend.cjs`. Set `relayed = true` only when `isLoopback(request.socket?.remoteAddress)` and `sameSecret(request.headers["x-kraken-relay-secret"], relaySecret)`. Also require `!relayed` in `theHost` (`3530`) and `decideRole` (`3571`).

**Fix verification.** Connect to the table WebSocket from a non-loopback address with `x-kraken-relay: 1` and `x-kraken-relay-ip: 127.0.0.1`: the headers are ignored, `client.address` reflects the true socket IP, and rate-limiting / IP bans still enforce.

---

### MVT-20261206-158 · Unlisted Cloud Relay table IDs can be hijacked when the GM disconnects and permanently locked out for 60 days

**High · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** Private Cloud Relay campaigns (`cloud: true`, `listed: false`, the default) attach to `GET /api/relay/host?id=<id>&key=<key>` without calling `/api/lobby/checkin`, so no row exists in D1 `games`. `TableRelay` stores `this.hostKeyHash` only in volatile memory and clears `this.hostKeyHash = null` in `cleanupHost()` (`relay.js:75`) whenever the GM stops hosting or experiences a brief reconnect blip. Because `worker.js:149-150` finds no D1 row and `relay.js:222` only checks `this.hostKeyHash` while `this.isHostConnected()` is true, anyone who knows `<id>` (e.g., any former, kicked, or banned player who received `https://maelstromvtt.com/t/<id>/`) can attach with their own `key` while the GM is offline/reconnecting, hijack the GM's invite link, serve malicious content to returning players, and call `POST /api/lobby/checkin` to write their `key_hash` into D1 `games` — locking the real GM out of that campaign's `<id>` for up to 60 days (`KEEP_MS`).

**Source** `website/src/worker.js:51-93, 143-155` · `website/src/relay.js:72-75, 216-243` · `electron/backend.cjs:1305-1315`

**How to fix.** Persist `hostKeyHash` in Durable Object storage (`this.ctx.storage.get/put("hostKeyHash")`) on first valid host attach, never clear it in `cleanupHost()`, and enforce the persisted DO `hostKeyHash` in both `relayHost` and `checkin`.

**Fix verification.** Connect host A to an unlisted relay `<id>`, disconnect host A, and attempt to attach host B (or call `checkin`) with `<id>` and a different key: both return `403`.

---

### MVT-20261206-159 · Same-origin XSS & cross-table `localStorage` account token theft across all `https://maelstromvtt.com/t/<id>/` relayed tables

**High · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** All Cloud Relay tables are served under the single origin `https://maelstromvtt.com` at `/t/<id>/`. `worker.js:143-155` lets any unauthenticated party attach a relay host for any unused `<id>`, and `relay.js:118-137` forwards host-supplied HTTP status, headers (not stripping `set-cookie`, `service-worker-allowed`, or HTML/JS content types), and response bodies verbatim under `https://maelstromvtt.com/t/<id>/`. Any malicious host (e.g. from Find a game or a shared link) can serve arbitrary HTML/JS executing in the `https://maelstromvtt.com` origin, reading `localStorage` to exfiltrate every player's `kraken-signin:*` account tokens (`useSession.ts:470`) for **all other GMs' relayed tables**, tampering with `mvtt-history`, or registering a Service Worker on `maelstromvtt.com`.

**Source** `website/src/worker.js:143-178` · `website/src/relay.js:42, 114-139` · `src/session/useSession.ts:470`

**How to fix.** Isolate each relayed table on its own subdomain (`https://<id>.t.maelstromvtt.com/`), or serve the trusted Maelstrom web client bundle directly from Cloudflare `ASSETS` rather than proxying HTML/JS from the GM's host, while restricting relayed responses to media/API endpoints with `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox`, and stripping `set-cookie` / `service-worker-allowed` / `text/html`.

**Fix verification.** A relayed host returning `text/html` with `<script>` cannot execute in the `maelstromvtt.com` origin or access another table's `kraken-signin:*` tokens.

---

### MVT-20261206-160 · Cloud Relay throws uncaught `TypeError` and hangs forever on HTTP `304 Not Modified` (and `204`/`205`)

**High · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Reproduced**

**Why it is a bug.** `tableServer.cjs:2759-2763` returns `304 Not Modified` when a browser sends `If-None-Match` matching the current map image's ETag on `/table/image`. `relayClient.cjs:85, 94` sends `http-head` (`status: 304`) followed by `http-end`. In `relay.js:117-137`, `handleHostMessage` creates a non-null `ReadableStream` and calls `new Response(stream, { status: Number(msg.status) || 200, headers })`. Per the Fetch standard (reproduced in Node: `TypeError: Response constructor: Invalid response status code 304`), passing a non-null body with status `304`, `204`, `205`, or `101` throws synchronously. Because there is no `try/catch`, `pending.resolve()` is never called; `http-end` then deletes `pending` and clears `pending.timer`, leaving the `fetch()` Promise unsettled indefinitely and hanging cached map reloads.

**Source** `website/src/relay.js:114-168, 315-344` · `electron/tableServer.cjs:2758-2763`

**How to fix.** For null-body statuses (`204`, `205`, `304`) or `HEAD` requests, resolve `new Response(null, { status, headers })`, clear `pending.timer`, and delete `msg.id` from `this.pendingHttp` without creating a `ReadableStream`. Wrap `new Response(...)` in `try/catch` to resolve `502` on invalid statuses.

**Fix verification.** Request `/t/<id>/table/image?...` with a matching `If-None-Match` header through `TableRelay`: responds immediately with `304 Not Modified`.

---

### MVT-20261206-161 · Durable Object OOM DoS via chunked HTTP uploads and uncapped WebSocket frame amplification in `relay.js`

**High · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. **Chunked POST bypass:** `relay.js:294-313` checks `pendingHttp.size >= 64` before `await request.arrayBuffer()` (`308`), while `pendingHttp.set(reqId, ...)` does not run until line `329`. Chunked requests omit `Content-Length` (`contentLength === 0`), bypassing line `298` and buffering the entire unbounded stream in Durable Object RAM before line `309` checks `MAX_REQ_BODY`. Concurrent unauthenticated chunked POSTs trivially exceed the 128 MB DO memory limit, crashing the DO and dropping the GM and all players.
2. **Uncapped WebSocket frame amplification:** `relay.js:275-282` enforces no message size cap on up to 64 unauthenticated player sockets, and `relayClient.cjs:132-139, 177-179` forwards WS frames without chunking (exceeding CF's 1 MiB WS limit on large map/record syncs or oversized player frames) and queues into an uncapped `entry.queue`.

**Source** `website/src/relay.js:43-45, 257-282, 294-314, 329` · `electron/relayClient.cjs:132-139, 177-179`

**How to fix.** Reserve the `pendingHttp` slot before reading the body, stream-read `request.body.getReader()` with a running byte cap that aborts immediately past `MAX_REQ_BODY`, cap player WS frame sizes in `relay.js`, cap `entry.queue` in `relayClient.cjs`, and chunk large `ws-msg`/`ws-bin` payloads across CF's 1 MiB frame boundary.

**Fix verification.** Send a chunked >10 MB POST and oversized WS frames to `/t/<id>/`: rejected immediately with `413` / close `1009` without buffering or dropping other seats.

---

### MVT-20261206-162 · Uncaught `ReferenceError: dnd5e is not defined` crashes blank character creation for any non-DM player

**High · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Reproduced**

**Why it is a bug.** In module-scope helper `playerOp(msg, records, ruleset)` (`tableServer.cjs:65-83`, called at `4533`), creating a blank character in any non-Worldbuilding campaign executes `if (dnd5e.isD20Ruleset(ruleset))` and `dnd5e.blank(ruleset)` (lines `76-77`). However, `dnd5e` is never `require()`d at top level in `electron/tableServer.cjs` (only inside local blocks at lines `2454`, `4182`, `4185`, `4475`). Every non-DM player clicking Create (blank character) triggers `ReferenceError: dnd5e is not defined` (reproduced by `node scripts/check-security-fixes.mjs`: `Error: Ann's character: dnd5e is not defined`).

**Source** `electron/tableServer.cjs:1-35, 65-83, 4533`

**How to fix.** Require `const dnd5e = require("./dnd5e.cjs");` at module scope in `electron/tableServer.cjs` (or inside `playerOp`).

**Fix verification.** As a non-DM player in both a D&D 5E and a C&C campaign, create a blank character from Character Selection: succeeds and opens the blank sheet.

---

### MVT-20261206-163 · Authorization bypass in `token-update` light handler lets players extinguish any token's light, strip combat `LIGHT:` effects, and mutate `facing`

**High · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** `tableServer.cjs:4804-4838` intercepts `token-update` whenever `patch.light` is `null`/`""`/`"none"` or a stock preset (`torch`, `bullseye`, etc.) before calling `working.update(..., seat)`. Inside `runLight()`, when `restPatch` is empty, `working.update(..., seat)` is skipped completely and `removeOldLights()` executes directly with **`{ role: "dm", name: "GM" }`**: clearing `token.light` (`4817`), wiping all `LIGHT:` token effects (`4820`), and calling `combat.removeEffect(entry.id, eff.id, { role: "dm", name: "GM" })` (`4824`) on **any** token or Combat Tracker entry (enemies, hidden tokens, other PCs, `gmOnly` effects, compound buffs containing `LIGHT:`), bypassing `mapState.canMove`, `effects.cjs` permissions, and `options.playerEffects === "none"`. Sending `{ light: "bullseye" }` on an enemy token with `facing == null` also mutates `facing: 0` as GM (`4835`) before `api.apply(..., seat)` runs at line `4838`.

**Source** `electron/tableServer.cjs:4793-4858` · `electron/mapState.cjs:2543-2549`

**How to fix.** Validate at the start of `runLight()` that `client.role === "dm"` or the player can control the target token (and is permitted to modify lights/effects under `options.playerEffects`), and prevent non-DM seats from stripping `gmOnly` or compound non-light effects.

**Fix verification.** Send `token-update` with `{ light: null }` and `{ light: "bullseye" }` from a player socket targeting an enemy NPC token carrying a torch and a `gmOnly` light effect: rejected with no mutations.

---

### MVT-20261206-164 · DM Assistant `touchesDisk` guard bypassed via `kraken_sound_pack_maker`, wrong param names on `kraken_packs`, and relative `module: ".."`

**High · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** `assistant.cjs:58-92` blocks prompt-injected player text from making the DM assistant read/write arbitrary disk paths, but three bypasses remain:
1. **`kraken_sound_pack_maker` is completely unguarded:** Omitted from both `WITHHELD` and `DISK_ARGS`, yet `backend.cjs:1559` invokes it with `{ paths: true }`. `action: "add"` reads arbitrary `files` paths via `library.addFile`, `action: "clear"` recursively deletes the draft directory (`fs.rmSync`), and `action: "make"` with `replace: true` overwrites packs.
2. **`DISK_ARGS.kraken_packs` lists nonexistent keys:** Line `73` guards `["path", "file", "folder"]`, none of which exist in `kraken_packs`'s schema (`tools.cjs:3007`). The actual key is `modules` (for `action: "foundry-make"`), which `backend.cjs:242` resolves via `fs.existsSync(given) ? given : ...`, enabling arbitrary disk folder/zip reads via `modules: ["C:\\..."]`.
3. **Relative `module` bypass:** Line `86` checks `/[\\/:]/` on `input.module` without the `/^\s*\./` check used on line `90`. Passing `module: ".."` to `kraken_import_fg_module` reaches `fgModule.cjs:229` (`fs.existsSync("..")`).

**Source** `electron/assistant.cjs:58-92` · `electron/agent/tools.cjs:1282-1308, 3004-3028` · `electron/backend.cjs:239-252, 1559` · `electron/soundPackMaker.cjs:129-188`

**How to fix.** Add `kraken_sound_pack_maker` to `WITHHELD` (or guard `files`, `clear`, and `make`); guard `kraken_packs` `modules`/`books` values containing path separators or leading dots (and enforce basename-only lookup in `backend.cjs:242` for assistant calls); add `/^\s*\./` to the `input.module` check in `touchesDisk`.

**Fix verification.** Call `touchesDisk` (and assistant execution) with `kraken_sound_pack_maker` (`files: ["C:\\a.wav"]`), `kraken_packs` (`action: "foundry-make", modules: ["C:\\mod"]`), and `kraken_import_fg_module` (`module: ".."`): all refused.

---

### MVT-20261206-165 · Whisper interception via player character named after another player's account/seat or custom-named GM

**High · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** `records.cjs:261-265` (`playerNameFree`) blocks players from naming a character after `RESERVED_NAMES` or another existing `character` record, but never checks player account names, seated/lingering player names, or the GM's custom seated `gmName`. Because `seesLine` (`tableServer.cjs:2086`) delivers any whisper whose recipient is not currently in `clients` to any player owning a character of that name, player `"Eve"` can create a character named `"Bob"` (another player's account) or `"Alice"` (the GM's custom name) and receive all historical (`chatFor` on join) and live private whispers addressed to `"Bob"` whenever `"Bob"` is offline or lingering after a disconnect.

**Source** `electron/tableServer.cjs:2073-2087, 3660` · `electron/records.cjs:261-265`

**How to fix.** Reject player character names matching any account name, seated/lingering player name, or the GM's seated name, and never fall back to character-name matching in `seesLine` when the whisper target matches an account, lingering seat, or GM name.

**Fix verification.** Player `"Eve"` attempts to create or rename a character to `"Bob"` (an existing player account) or the GM's custom name: rejected, and historical whispers to `"Bob"` remain invisible to `"Eve"`.

---

### MVT-20261206-166 · GM Character Wizard Roll Control & method restrictions lack server-side enforcement (+ UI bypasses and PackGame `spec.force`)

**High · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. **No server enforcement:** `msg.type === "build-character"` (`tableServer.cjs:4048-4209`) never validates incoming ability scores against `options.wizard5e`, `options.wizardCc`, `options.wizardBf`, `options.wizard2e`, or `options.wizard35`. A non-DM client can submit arbitrary stats even when Manual/Point Buy are disabled and `rollLock` is enabled.
2. **PackGame `spec.force` bypass:** Unlike `bfrpg` (`tableServer.cjs:4141`, which strips `force: false` for non-DM seats), `tableServer.cjs:4128` passes `msg.spec ?? {}` unmodified to `packGame.cjs:buildPg`, letting any player pass `force: true` to bypass all book rules and starting wealth limits.
3. **UI bypasses:** `Wizard5e.tsx:1097-1104` leaves `Misc` ability inputs (and `Bonus Coin` at `1233-1239`) unbounded and unlocked even under `rollLock`/Standard Array/Point Buy; `Wizard2e.tsx:527` does not disable the method `<select>` when `rollLock && rolledAll` (allowing switching from Method I/II to Method III/V to unlock rearranging); `Wizard35.tsx:377` / `shared/dnd35/wizard.mjs:335-340` (`setMethod`) ignores `rollLock && b.rolled`, letting players switch to Manual or unlock swapping after rolling.

**Source** `electron/tableServer.cjs:4048-4209` · `electron/packGame.cjs:74-75` · `src/characters/Wizard5e.tsx:1097-1104, 1233-1239` · `src/characters/Wizard2e.tsx:527` · `src/characters/Wizard35.tsx:377` · `shared/dnd35/wizard.mjs:335-340`

**How to fix.** Strip `force: false` for non-DM seats in `buildPg` (`tableServer.cjs:4128`); track host-issued wizard rolls per player/session and validate `build-character` specs against `options.wizard*` on the server; disable method switching once locked in `Wizard2e` and `Wizard35:setMethod`, and restrict `Misc`/bonus-coin overrides for non-DM seats in `Wizard5e` when roll control is active.

**Fix verification.** Non-DM `build-character` with `force: true` in a PackGame or out-of-policy stats under `rollLock` is rejected; locked 2E/3.5E wizards prevent switching methods after rolling.

---

### MVT-20261206-167 · Unbounded `String.fromCodePoint` in `decodeEntities` crashes all clients (White Screen of Death) via `&#2000000;`

**High · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Reproduced**

**Why it is a bug.** `sanitizeFormatted` allows up to 7-digit decimal entities (`ENTITY = /^&(#\d{1,7}|...);/i`, `formatted.mjs:18`), letting strings like `&#2000000;` pass through verbatim. During React render (`Records.tsx:636`, `RichText.tsx:28`, `MotdWindow.tsx:29`), `decodeEntities` runs `.replace(/&#(\d{1,7});/g, (_, code) => String.fromCodePoint(Number(code)))` (`formatted.mjs:97`). Any value `> 0x10FFFF` (`1114111`) throws an uncaught `RangeError: Invalid code point` (reproduced in Node: `decodeEntities("&#2000000;")` throws `RangeError: Invalid code point 2000000`). A single player entering `&#2000000;` into a shared Note crashes the entire React app for every seat that views it.

**Source** `shared/text/formatted.mjs:18, 92-98` · `src/books/Records.tsx:636` · `src/core/fields/RichText.tsx:28` · `src/notes/MotdWindow.tsx:29`

**How to fix.** Bounds-check the code point in `decodeEntities`: `const n = Number(code); return n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";` (or return the original match when out of range).

**Fix verification.** `decodeEntities("&#2000000;")` returns safely without throwing; viewing a Note containing `&#2000000;` renders normally.

---

### MVT-20261206-168 · `RichText` unmount autosave always drops edits made within the last 900 ms

**High · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** `RichText` debounces edits by 900 ms (`scheduleSave`, lines `196-202`). Its unmount cleanup (`useEffect(() => () => { if (saveTimer.current !== null) { clearTimeout(...); save(); } }, [])`, lines `203-208`) has two defects: (1) the empty dependency array captures the initial stale `save` closure (`value` and `onSave`), and (2) React detaches `ref.current = null` during commit *before* passive `useEffect` cleanups execute, so `const root = ref.current; if (!root) return;` (`181-182`) always returns early. Closing, popping out, or docking any Note, Story, Book page, or Record within 900 ms of typing silently discards those edits.

**Source** `src/core/fields/RichText.tsx:180-208` · `src/notes/Notes.tsx:207` · `src/books/BookPages.tsx:266`

**How to fix.** Track latest `{ value, onSave }` in a ref and serialize the latest draft (`draftRef.current = toFormatted(root)`) on `onInput`, flushing from `draftRef.current` in `onBlur` and the unmount cleanup instead of reading `ref.current`.

**Fix verification.** Type in a Note and close or pop out the window immediately (<900 ms): reopening shows the newly typed text persisted.

---

### MVT-20261206-169 · `screenOffset()` mixes unzoomed OS DIPs with zoomed CSS pixels under UI scale, and `dockBack` races with `pagehide` to destroy windows

**High · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. **UI scale popout displacement:** Under Electron's `setZoomFactor(uiScale)` (`main.cjs:141`), `window.outerWidth`/`outerHeight` stay in unzoomed OS DIPs while `window.innerWidth`/`innerHeight` are divided by `uiScale`. `screenOffset()` (`PopOut.tsx:172-174`) subtracts `window.outerWidth - window.innerWidth` directly — at 125% UI scale on a 1920×1080 window, that adds +192 px X and +186 px Y error, shifting every popped-out panel and Chat window hundreds of pixels down-right. Likewise, `dockBack` (`Windows.tsx:330`) subtracts `offset` in OS DIPs without dividing by `scale`, and drag-to-popout (`Windows.tsx:487, 497, 502`) mixes zoomed `clientX` with unzoomed `screenX`.
2. **`dockBack` destroys window race:** `dockBack(key)` (`Windows.tsx:331`) calls `child?.close()` synchronously *before* React commits `popped: false` and runs `PopOutWindow`'s passive `useEffect` cleanup (`closing = true` at `PopOut.tsx:150`). If `pagehide` fires synchronously on `child.close()`, `onGone` sees `closing === false` and calls `onClosed()` → `close(key)` (`Windows.tsx:588`), destroying the window instead of docking it back.

**Source** `src/ui/PopOut.tsx:144-160, 172-174` · `src/ui/Windows.tsx:312-315, 325-341, 487-502, 588` · `src/ui/ChatDock.tsx:956-970`

**How to fix.** Multiply `window.innerWidth`/`innerHeight` by `scale` (`window.kraken ? getUiScale() : 1`) inside `screenOffset()`, divide `(child.screenX - offset.x)`/`(child.screenY - offset.y)` by `scale` in `dockBack`, and convert `grabX`/`grabY` consistently in drag-to-popout. Track docking keys in a ref (or detach `pagehide` / check `popups.current.get(key) === child`) before calling `child.close()` in `dockBack`.

**Fix verification.** At 125% UI scale in Electron, pop out and dock back a panel and Chat: coordinates remain aligned with zero drift and docking never closes the window.

---

### MVT-20261206-170 · Deferred 3D-dice callbacks in `useSession` lack socket-generation guards and leak old table state across sessions

**High · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** When 3D dice are rolling (`rolling.busy()`), incoming `map`, `party`, `combat`, `float`, and followup `chat` handlers (`useSession.ts:874-880, 894-897, 917-920, 955-959, 1037-1040`) defer state updates via `rolling.whenSettled` / `rolling.whenLastRollLanded`. None of these callbacks check `if (generation.current !== gen) return;`, and `diceStore.disconnect()` (`diceStore.ts:322-324`) only nulls `sink` without clearing `pending`, `settledQueue`, or `lineCallbacks`. Leaving or switching campaigns mid-roll allows the previous table's queued callbacks to fire when dice land (or after the 12 s fallback), overwriting the new or disconnected session with stale `map`, `party`, `combat`, `floats`, `chat`, and placed sounds.

**Source** `src/session/useSession.ts:874-880, 894-897, 917-920, 955-959, 1037-1040` · `src/dice/diceStore.ts:322-324`

**How to fix.** Guard every `whenSettled` / `whenLastRollLanded` callback with `if (generation.current !== gen) return;`, and clear `pending`, `settledQueue`, and `lineCallbacks` in `diceStore.disconnect()` / `reset()`.

**Fix verification.** Trigger a 3D roll and immediately leave or switch tables: no map, combat, party, or chat state from the old table appears after leaving.

---

### MVT-20261206-171 · Closed wooden shutters do not block LOS or artificial light, and legacy windows fail style updates & play door sounds

**High · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. `WALL_KINDS.window` sets `sight: 0, light: 0` (`geometry.mjs:342`). Choosing `"shutters"` in `setDoorKind` (`mapState.cjs:2689-2690`) only stores `doorKind: "shutters"` and leaves `sight: 0, light: 0`. `geometry.blocksSight` (`geometry.mjs:328-330`) only checks `Number(wall[sense] ?? wall.sight) !== 0 && !off(wall, doors)`, ignoring `doorKind`. Closed wooden shutters (`st !== 1`) therefore never block player LOS or torches/lamps, and the indoor daytime shutter-leak light (`sunb:${group}` at `mapState.cjs:1206`) shines back outside through the closed shutters.
2. `mapState.cjs:1760` (`viewFor`) and `1028-1029` (`outdoorLighting`) classify legacy FG/Foundry windows (`wall.door === 1 && wall.sight === 0 && wall.move > 0`) as windows, so the UI opens window styles (`hinged`, `sliding`, `shutters`) in `DoorMenu`. However, `setDoorKind` (`mapState.cjs:2678`) and `doorMoved` (`tableServer.cjs:1548`) check only `wall.kind === "window"`, causing style updates on legacy windows to throw `"A door is wood, metal..."` and interactions to play `sfx/Doors/*` and log `"door"` instead of `"window"`.

**Source** `shared/map/geometry.mjs:328-330, 342` · `electron/mapState.cjs:1027-1036, 1188-1207, 1760, 2673-2695` · `electron/tableServer.cjs:1548`

**How to fix.** In `blocksSight`, treat `wall.doorKind === "shutters" && !off(wall, doors)` as blocking `"sight"` and `"light"` (or toggle `sight`/`light` to `20` for shutters). Share a single `isWindowWall(wall)` helper across `viewFor`, `outdoorLighting`, `setDoorKind`, `setDoorSounds`, and `doorMoved`.

**Fix verification.** Set a window (and a legacy `door: 1, sight: 0, move: 20` window) to `"shutters"`, close it, and check player LOS and light polygons: both stop cleanly at the shutters, and interacting plays `sfx/Windows/*`.

---

### MVT-20261206-172 · Rotating lighthouse beam (`animation: "sweep"`) reveals tokens and spoils C&C darkvision in a full 360° circle on the server

**High · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** `lightSources()` (`mapState.cjs:967`) sets `polyAngle = isSweep ? 360 : angle`, producing a full 360° wall-clipped polygon out to `dimPx` (140 ft for the Lighthouse preset). While `Lighting.tsx` visually clips it to a rotating 35° SVG wedge, server-side `viewFor()` calls `geometry.lit()` / `geometry.brightlyLit()` (`mapState.cjs:1825, 1862`), testing `pointInPolygon(x, y, light.polygon)` against the entire 360° polygon with no cone/angle check. Tokens, labels, and death markers standing in darkness directly behind the rotating beam are revealed to players across all 360°, and C&C darkvision is permanently spoiled in 360° within the bright radius.

**Source** `electron/mapState.cjs:964-974, 1825, 1861-1862, 1950` · `shared/map/geometry.mjs:918-933`

**How to fix.** Check the sweeping sector angle (computed from wall-clock rotation matching `dur = 26 - 24 * sp`) inside `lit()`/`brightlyLit()`, or exclude `sweep` lights from static 360° server-side illumination and darkvision-spoil checks.

**Fix verification.** Place a Lighthouse light in darkness with an NPC 80 ft behind the beam: the NPC is not sent in `viewFor()` while outside the sweeping cone.

---

### MVT-20261206-173 · Window sunbeams die near map edges, `lightBlockers`/`openings` ignore `wall.hidden` & open toggle walls, and `sunb:` leaks outdoor visibility at dusk

**High · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. `lightSources()` (`mapState.cjs:1159-1174`) pulls the sunbeam origin `(ox, oy)` outside the exterior wall by `offsetOut` without clamping to the scene bounds `{ x: offset.x, y: offset.y, width: scene.width, height: scene.height }`. For exterior windows near a map border, `(ox, oy)` falls outside the scene rectangle, causing `visibilityPolygon()` (`geometry.mjs:556`) to return `[]` and completely extinguishing the sunbeam.
2. `lightBlockers` (`mapState.cjs:1047-1054`) does not skip `w.hidden` walls or open toggle walls (`w.door === 0 && w.toggle !== "none"` with `st === 1`), and `openings` (`1026-1046`) does not skip `wall.hidden`.
3. At dusk (`0.50 <= darkness < 0.55`), outdoor `needsLightAt` is `true` while `sun.bounceCut > 0`. `sunb:${group}` is a 360° indoor bounce light whose polygon passes back outside through `light: 0` windows; `Lighting.tsx:209` visually clips `sun:`/`sunb:` to `#interiors-clip`, but server `geometry.lit()` (`mapState.cjs:1862`) does not restrict `sun:`/`sunb:` to interior zones, revealing outdoor tokens standing in visually dark exterior space.

**Source** `electron/mapState.cjs:1026-1054, 1159-1184, 1188-1207, 1853-1862` · `shared/map/geometry.mjs:556`

**How to fix.** Clamp `(ox, oy)` inside `[offset.x + 1, offset.x + scene.width - 1] × [offset.y + 1, offset.y + scene.height - 1]`; build `lightBlockers` with `geometry.blocksSight(w, doors, "light")` and skip `wall.hidden` in `openings`; gate `sun:`/`sunb:` hits in `visibleInDark` to points inside an active interior zone.

**Fix verification.** Place a building with a window 4 px from the map edge (sunbeam renders) and test player `viewFor()` at dusk `0.52` with an NPC outside the window (NPC stays hidden in outdoor darkness).

---

### MVT-20261206-174 · Below-floor image tiles vanish outside live LOS due to `tile.layer` typo instead of `tile.level`

**High · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** `cleanTile()` (`mapState.cjs:503`) stores `level: raw.level === "above" ? "above" : "below"`. In `viewFor()` (`mapState.cjs:1977`), fog-of-war visibility checks `const check = tile.layer === "below" ? pointExplored : pointInView;`. Because `tile.layer` is always `undefined`, `check` is always `pointInView`, causing all below-floor tiles (rugs, furniture, rubble, map patches) to disappear from explored fog-of-war as soon as players step out of live LOS.

**Source** `electron/mapState.cjs:503, 1977`

**How to fix.** Change `tile.layer === "below"` to `tile.level === "below"` at `electron/mapState.cjs:1977`.

**Fix verification.** Place a `"below"` image tile in an explored room and move the player token around a corner out of LOS: the tile remains visible in explored fog-of-war.

---

### MVT-20261206-175 · Per-token vision preview immediately aborts when selecting a hidden or invisible token

**High · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** When the GM previews vision through a single token, `tableServer.cjs:1403` calls `viewFor` with `seat = { role: "player", name: "@preview", tokenId: previewTokenId, looking: true }`. `mapState.cjs:1803-1804` selects `mine` from `all`, but `tokens` (`1866`) filters from `shown` (`!token.hidden && !invisibleTo(token, seat)`, where `invisibleTo` is true because `token.owner !== "@preview"`). A hidden or invisible previewed token is therefore omitted from `map.tokens`. `MapView.tsx:654` then sees `!map.tokens.some(t => t.id === selected)`, sets `wanted = ""`, and calls `actions.visionPreview(true, "")`, immediately ejecting the GM back to party view.

**Source** `electron/mapState.cjs:1596-1599, 1799-1805, 1866-1873` · `electron/tableServer.cjs:1401-1406` · `src/table/MapView.tsx:652-656`

**How to fix.** Always include the previewed `seat.tokenId` token from `mine` in `viewFor`'s returned `tokens` (and bypass `invisibleTo` when `seat.tokenId === token.id`).

**Fix verification.** Hide a token (or apply Invisible) and select it in per-token vision preview: the GM remains locked to that token's vision instead of snapping back to party view.

---

### MVT-20261206-176 · Map Studio ↔ Kraken sync bugs (window locks, resurrected light fields, inverted FX masks, region `on`) and Play Test lighting leak

**High · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. **Window open/locked states wiped:** `studioWalls` (`krakenBridge.cjs:49-50`) and `krakenWalls` (`74-75`) only copy `open`/`locked` when `wall.door > 0`, dropping window states (`kind === "window"`, `door === 0`) on every round-trip. `studioView()` (`mapState.cjs:2914-2916`) also omits runtime `state.doors[scene.id]`.
2. **Cleared light properties resurrected & `speed: 0` broken:** `krakenLights` (`120-136`) omits `animation`, `angle`, `hidden`, and `name` when cleared, so `fromStudio`'s merge `{ ...(oldLights.get(light.id) ?? {}), ...light }` (`mapState.cjs:2955`) resurrects the old values. Line `135` (`(Number(light.speed) || 50) / 100`) turns `speed: 0` into `0.5`.
3. **FX `"outside"` masks inverted, brush strokes erased & `sand` broken:** `studioEffects` (`196-206`) emits `{ base: "none", mode: "outside", ops: [{ op: "show", ... }], strokes }`, but `studio/web/weather.js:122` strips `mode`, `strokes`, and `soft`, and `weatherGL.js:266-268` always renders `e.polygons` inside-visible — inverting `"outside"` masks (e.g. "Use Interior zones") and erasing brush-only masks. `TO_KRAKEN_FX` (`143`) also maps `sand: "sand"` instead of `"sandstorm"` (turning it into `"rain"`), `mapState.cjs:2961` overwrites Studio's `mode` with Kraken's old `mode`, and `fxKey` (`270`) omits `mode`, `strokes`, and `soft`.
4. **Region `on` state lost:** `krakenRegions`/`studioRegions` (`287-312`) omit `on`, and `mapState.cjs:2942-2949` forces previously disabled regions back off.
5. **Play Test door overrides leak into Editor lighting (`studio/web/play.js:109, 332-336`):** `lighting.js:359` calls `lightPolygon(project, l, reach, {})`, which calls `lightWalls(p, l, doors)`. Because `lightWalls` is defined as `(p, from) => wallsFor(p, from, 'light')`, it discards the 3rd argument `doors` and reads `st.doors` instead, leaking Play Test open doors into Editor mode and poisoning the polygon cache keyed by `{}`.

**Source** `electron/studio/krakenBridge.cjs:49-50, 74-75, 111-136, 143, 184-208, 270, 287-312` · `electron/mapState.cjs:2914-2962` · `studio/web/weather.js:118-128` · `studio/web/weatherGL.js:256-278` · `studio/web/play.js:109, 332-336`

**How to fix.** Include `window`/`toggle` walls in `open`/`locked` conversion and merge `doorsHere()` in `studioView()`; emit explicit defaults in `krakenLights` and check `Number.isFinite` for `speed`; map `mode === "outside"` to `{ base: "all", ops: [{ op: "hide", ... }] }` and strokes to brush ops in `studioEffects`, map `sand: "sandstorm"`, and preserve `region.on`; forward `states = st.doors` in `play.js:108-110` (`lightWalls`, `sightWalls`, `moveWalls`).

**Fix verification.** Round-trip a map with a locked window, a light changed from Flicker/60° to None/360°/speed 0, an `"outside"` FX mask, and a toggled region; open a door in Play Test and return to Editor mode: all states match cleanly.

---

### MVT-20261206-177 · `soundEngine.ts` `setScape()` increments `scapeGen`, silently cancelling in-flight ambience loops, placed map sounds, and one-shot SFX

**High · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** Despite the comment on lines `346-347` ("Keep ambience loading independent from music updates so starting music or tweaking volume never cancels an ambience loop that is still decoding"), `setScape()` immediately runs `const gen = ++scapeGen;` (`348`).
- **Ambience:** While loop A is decoding (`ambienceLoading.has(A)`), any second `setScape` (starting music, tweaking volume, adding loop B) increments `scapeGen` and returns early on `ambienceLoading.has(A)` (`385`). When A finishes decoding, `gen !== scapeGen` (`390`, `405`) aborts playback while A stays in `wantedAmbience` ("Playing now" in UI, silent in audio).
- **SFX & placed map sounds:** `play()` (`218-223`) and `startPlaced()` (`166-171`) also check `gen !== scapeGen`, silently dropping any one-shot SFX or placed map sound fetching/decoding when any `setScape` update arrives.

**Source** `src/sound/soundEngine.ts:166-171, 218-223, 346-352, 384-406`

**How to fix.** Introduce a `tableGen` counter incremented **only** in `leaveTable()`, and check `gen !== tableGen || context !== ctx` in `play()`, `startPlaced()`, and `startAmbienceLoop()` (which already re-check `wantedAmbience.get(id)` / `placedWanted.get(id)` for current intent).

**Fix verification.** Start ambience loop A, immediately adjust volume or start a music track before A finishes decoding, and trigger a one-shot SFX simultaneously: both A and the SFX play normally.

---

### MVT-20261206-178 · Live Refresh fails to bust HTTP (`max-age=3600`), Web Audio, and image caches for wallpapers, decals, towers, GM icons, art, and sounds

**High · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** Unlike dice packs (which append `&v=${version}`, clear caches, and send `Cache-Control: no-cache`), `/decal/file`, `/wallpaper/file`, `/gmicon/file`, `/tower/file`, `/tile/file` (`tableServer.cjs:3154`) and `/sound/file` (`3065, 3079-3080, 3099, 3103`) send `Cache-Control: private, max-age=3600`. On `content-refreshed`, `useSession.ts:1007` only updates `contentAt` to re-fetch `/list` JSON, while `decalUrl`, `artUrl`, and `sound.setSource` omit `&v=${contentAt}`, `soundEngine.ts`'s decoded `buffers` Map (`57, 140-155`) is never cleared, and `Desktop.tsx:265-271`'s `big[url]` wallpaper dimension cache is never cleared. Replacing an existing image/sound file and clicking Refresh continues serving stale cached assets for up to an hour (or until leaving the table for decoded sounds). In addition, `?refresh=1` endpoints broadcast `content-refreshed` back to the requesting DM socket, causing an immediate duplicate fetch.

**Source** `electron/tableServer.cjs:2896-2900, 2956-2960, 3031-3034, 3065-3154` · `src/session/useSession.ts:810, 1007, 1633-1657` · `src/sound/soundEngine.ts:57, 140-155` · `src/ui/Desktop.tsx:265-271`

**How to fix.** Append `&v=${contentAt}` (when `contentAt > 0`) in `decalUrl`, `artUrl`, and `sound.setSource` (or serve with `Cache-Control: no-cache` + ETag); add and call `sound.clearCache()` on `content-refreshed`; exclude the requesting DM socket from the `content-refreshed` broadcast.

**Fix verification.** Overwrite an active wallpaper, token portrait, and sound file on disk with different content and click Refresh: the new image/audio renders and plays immediately without reconnecting.

---

### MVT-20261206-179 · Unbounded GPU VRAM & `CanvasTexture` leak in 3D dice caches on color-picker drags and pack emblem refresh

**High · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. `DiceWindow.tsx:253, 257, 261` binds `<input type="color">` `onChange` directly to `setLook(...)`, firing 30–60×/sec while dragging. Each change calls `buildDie()` in `DicePreview`, inserting into unbounded module-level caches (`shells`, `labels`, `textureCache`, `glassInners`, `inclusionCache`, `crystals`, `inlays`) that never evict or dispose. Dragging the `ink` picker on a d20 allocates 20 × `256×256` `CanvasTexture`s per hex value (~5 MB/step → hundreds of MB of GPU VRAM in seconds).
2. On `dicePacks` refresh (`models.ts:172-184`), `pictures` and `picture|` entries in `shells` are disposed, but `emblem|...|v` entries in `labels` (`1149`) are never removed or disposed, leaking emblem `MeshBasicMaterial` + `CanvasTexture` objects across refreshes.
3. On transient picture load failure (`models.ts:213-216`), `.catch()` deletes from `pictures` and `shells` but not from `labels`, permanently caching a blank 4×4 fallback material for failed pack emblems until the next refresh.

**Source** `src/dice/models.ts:172-184, 213-216, 587-588, 687-796, 1148-1193, 1281-1561` · `src/dice/gilded.ts:140, 874-881` · `src/dice/DiceWindow.tsx:252-263`

**How to fix.** Enforce bounded LRU eviction (disposing evicted materials/textures/geometries) across the dice caches; purge and dispose `emblem|` entries from `labels` on refresh and on `pictureTexture` load error; debounce color-picker drags before rebuilding full 3D face textures.

**Fix verification.** Drag the Dice window color pickers continuously for 10 seconds and click Refresh dice repeatedly: GPU memory and cache map sizes stay bounded, and failed emblems recover on retry.

---

### MVT-20261206-180 · Zip Slip / path traversal in Foundry import & `FoldersWindow` `.kpack` drop, plus zip-bomb / unchecked allocation OOM in `artPacks.cjs`, `decals.cjs`, and `packs.cjs`

**High · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. **Foundry `.zip` Zip Slip & temp leak (`foundryModule.cjs:26-38`):** `target.startsWith(folder)` omits a trailing `path.sep`, so an entry named `../maelstrom-foundry-<suffix>-evil/payload.txt` writes outside the temp folder. If `unzipSync` or missing `module.json` throws, `folder` is never deleted from `os.tmpdir()`.
2. **Foundry `module.json` pack & media path traversal (`foundryPack.cjs:78-82`, `foundryModule.cjs:448-462`):** `pack.path`, `pack.name`, and decoded `src` media paths are joined with `folder` without containment checks, allowing `../../../` traversal outside the module.
3. **`FoldersWindow` `.kpack` drop traversal (`backend.cjs:896-906`):** `packHome()` replaces forbidden filename characters in `about.ruleset`, but not dots — `"ruleset": ".."` resolves `path.join(packs, "..")` and writes the `.kpack` outside `Packs/` into `Documents/Kraken VTT/`.
4. **Unchecked zip bounds & zip-bomb OOM (`artPacks.cjs:30-44, 61-74`, `decals.cjs:79-95`, `packs.cjs:98-115`):** `artPacks.cjs` and `packs.cjs` pass untrusted EOCD `dirSize`, `dirAt`, `packed`, and `localOffset` directly to `Buffer.alloc()` (crashing with `RangeError`/OOM on corrupt or ZIP64 `0xFFFFFFFF` headers, and missing `end + 22 <= tail.length` in `packs.cjs:101`) and inflate with no `maxOutputLength`; `decals.cjs:87-90` does not cap `entry.packed` and calls `fflate.inflateSync(data)` with no output size cap.

**Source** `electron/importers/foundryModule.cjs:26-38, 448-462` · `electron/importers/foundryPack.cjs:78-82` · `electron/backend.cjs:896-906` · `electron/artPacks.cjs:30-44, 61-74` · `electron/decals.cjs:79-95` · `electron/packs.cjs:98-115`

**How to fix.** Enforce `path.resolve(target).startsWith(path.resolve(root) + path.sep)` in `foundryModule.cjs`, `foundryPack.cjs`, and `packHome()` (rejecting `"."`/`".."` rulesets) and clean up temp dirs in `try/catch`; validate all EOCD/central-directory/local-header offsets and sizes against file size, reject unsupported compression methods (`!== 0 && !== 8`), and use `zlib.inflateRawSync(data, { maxOutputLength })` across `artPacks.cjs`, `decals.cjs`, and `packs.cjs`.

**Fix verification.** Test a sibling-prefix Zip Slip archive, a `.kpack` with `"ruleset": ".."`, and a truncated/ZIP64/zip-bomb archive: all are safely rejected with no OOM or writes outside target directories.

---

### MVT-20261206-181 · Foundry importer infinite loop on truncated LevelDB, dropped embedded subcollections, unclosed `<frame>` tags, and unescaped XML/JSON in links & pack exports

**High · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. **LevelDB infinite loop & OOM (`leveldb.cjs:10-66`):** `snappy()` (`13-17`) and `varint()` (`59-64`) loop until `b < 0x80` without checking `pos < buf.length`. On a truncated file, `buf[pos++]` is `undefined`, `undefined < 0x80` is `false`, hanging the thread in an infinite loop. `snappy()` also lacks bounds checks on uncompressed `length` (`18`) and copy `offset`/`o + len` (`50`).
2. **One dangling ID drops entire subcollection (`foundryPack.cjs:45-54`):** Line `50` checks `if (!found.every(Boolean)) continue;`. If a Scene's `walls`/`lights`/`tiles`/`notes`, an Actor's `items`, or a JournalEntry's `pages` contains even one deleted ID, `fill()` aborts hydrating the entire array, silently discarding all walls, lights, items, or pages in that document.
3. **Unclosed `<frame>` corrupts read-aloud boxes (`foundryModule.cjs:108-111`):** Line `108` converts `<section class="...read-aloud|boxed...">` to `<frame>`, then line `111` strips every `</section>` instead of emitting `</frame>`, leaving `<frame>` unclosed and breaking XML parsing / swallowing the rest of the page.
4. **Unescaped XML/JSON (`foundryModule.cjs:533, 556, 574-579`, `exportPack.cjs:48, 78-80, 130`):** Foundry module titles or labels containing `&` or `"` are interpolated unescaped into `<link>`/`<p>` XML; `exportPack.cjs:78-80` splices unescaped `packName` containing `"` or `\` into raw JSON text before `JSON.parse()` (`130`), throwing `SyntaxError`.

**Source** `electron/importers/leveldb.cjs:10-66` · `electron/importers/foundryPack.cjs:45-54` · `electron/importers/foundryModule.cjs:108-111, 533, 556, 574-579` · `electron/exportPack.cjs:48, 78-80, 130`

**How to fix.** Check `pos < buf.length`, shift limits, and output bounds in `leveldb.cjs`; change `found.every(Boolean)` to `found.some(Boolean)` + `found.filter(Boolean)` in `foundryPack.cjs:50-51`; match `<section ...boxed|read-aloud...>` with its closing `</section>` to emit `</frame>`; XML-escape attributes/text in `foundryModule.cjs` and JSON-escape replacements (or rewrite parsed objects) in `exportPack.cjs`.

**Fix verification.** Parse a truncated LevelDB buffer (throws cleanly), hydrate a Scene with 1 dangling wall ID among 10 valid walls (keeps the 10 walls), convert a `<section class="read-aloud">` (emits balanced `<frame>...</frame>`), and export a pack named `Tom's "Vault" & Co` (succeeds).

---

### MVT-20261206-182 · `packIndex()` breaks subfolder `packFor()`, `findTable()` matches wrong book on shared FG IDs, and `rollTable()` crashes on `[1/2]` / `()`

**High · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Reproduced (partial)**

**Why it is a bug.**
1. **`packIndex()` subfolder key bug (`packs.cjs:164, 180-198`):** `makePack()` stores packs in `Packs/<ruleset>/<name>.kpack`. `packIndex()` pushes `prefix + entry.name` (e.g. `"D&D 5E\\PHB.kpack"`) and keys `byName.set(entry.slice(0, -EXTENSION.length), file)` (`181`) — storing `"D&D 5E\\PHB"` instead of `"PHB"`, breaking both exact and `sameBook()` lookups in `packFor("PHB")`.
2. **`findTable()` cross-book collision (`content.cjs:179-182`):** `matchOf` checks `record.id === want || record.data?.fgPath === want || bare(record.data?.fgPath) === bare(want)` in a single pass. Because FG modules commonly number tables `tables.id-00001`, a link to `tables.id-00001@DMG` matches `tables.id-00001@PHB` if PHB appears first (and an empty `bare(want)` matches any table without `fgPath`).
3. **`rollTable()` crash on non-dice brackets (`shared/tables/roll.mjs:113, 159-163`):** `isDice` (`/^[\s\d+\-*/()dD%]+$/`) matches `[1/2]`, `[10/20]`, `[1d6/2]`, and `[(1d4+1)*10]`, passing them unguarded to `options.roll()` (`dice.cjs:parse`), which does not support `/`, `()`, or mid-formula `*` and throws `Error: Could not read "..."`, aborting the entire table roll (reproduced with `"[1/2]"`).

**Source** `electron/packs.cjs:164, 180-198` · `electron/content.cjs:179-182` · `shared/tables/roll.mjs:113, 159-163`

**How to fix.** Index `path.basename(entry, EXTENSION)` in `packs.cjs:181`; use a two-pass search (exact `id`/`fgPath` first, non-empty `bare()` second) in `content.cjs:179-182`; wrap `options.roll()` in `try/catch` (returning `whole` on failure) and tighten `isDice` in `shared/tables/roll.mjs`.

**Fix verification.** Call `packFor("PHB")` with `Packs/D&D 5E/PHB.kpack` (found); resolve `tables.id-00001@DMG` when PHB is loaded first (resolves DMG); roll a table cell containing `"[1/2]"` (returns `"[1/2]"` without throwing).

---

### MVT-20261206-183 · Pre-combat effects expire before Round 1, depleted (`count: 0`) stacks duplicate & sell for free gold, and negative calendar years corrupt `bookkeeping.timePassed()`

**High · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. **Pre-combat effects tick down before Round 1 (`combat.cjs:3910-3919`):** When `state.round === 0` and `state.active === null`, clicking Next Turn calls `passInitiative(Infinity, rank(upcoming.initresult))` (`3912`) *before* initializing `state.round = 1` (`3915`). Every timed effect on `upcoming` (and anyone tied/above) decrements by 1 and 1-round buffs expire before the first turn of Round 1 begins.
2. **Depleted (`count: 0`) stacks duplicate & mint free gold (`shop.cjs:109`, `party.cjs:372`, `shared/party/party.mjs:44`):** `bookkeeping.mjs` retains depleted stacks at `count: 0`. `shop.cjs:109` (`Number(row.count) || 1`) and `party.cjs:372` (`Number(row.count) || 1`) coerce `0` to `1`, letting a `count: 0` row be sold for full gold (adding `stock: 1` to the shop) or deposited into Party Stash as a real `count: 1` item. `party.mjs:44` also displays `count: 0` items as `1`.
3. **Negative calendar years corrupt `timePassed()` (`bookkeeping.cjs:87-90, 309-317`):** `calendar.cjs` supports years down to `-1000000`, but `today()` encodes `year * 1000 + day` (e.g. year `-1`, day `10` → `-990`). Line `310` decodes `day: now % 1000`, which yields `-990` in JS, causing `addDays(calendar, -1, -990, -1)` to jump backward ~3 years and corrupt ration tracking.

**Source** `electron/combat.cjs:3910-3919` · `electron/shop.cjs:109` · `electron/party.cjs:372` · `shared/party/party.mjs:44` · `electron/bookkeeping.cjs:87-90, 309-317`

**How to fix.** Skip `passInitiative` in `nextStep` when `state.round === 0`; treat explicit `count === 0` as empty (`"None left"`) in `shop.sell`, `party.stashPut`, and `partyInventory`; compare dates using `dayNumber(calendar, clock.year, clock.day)` directly from `clock` in `bookkeeping.cjs`.

**Fix verification.** Add a 1-round effect before Round 1 and press Next Turn (stays active on turn 1); attempt to sell or stash a `count: 0` item (rejected); advance time across midnight in year `-1` (consumes 1 day of rations cleanly).

---

### MVT-20261206-184 · C&C Wizard broken on Standard Array/Point Buy-only, Basic Fantasy Wizard deadlocks Finish on same-HD class switch, and Astra/Traveller drops overwrite inventory

**High · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. **C&C Wizard (`Wizard.tsx:291-305`):** When the GM disables `"3d6"`, `method` initializes to `"array"` or `"pointbuy"`, while `base` initializes to `{}` and `useEffect` (`302`) only calls `selectMethod` if `method` is disallowed (false). On `"array"`-only, all 6 boxes stay empty forever with no Roll button and swapping disabled; on `"pointbuy"`-only, untouched stats stay `undefined`, leaving `allRolled` false and submitting `10` instead of `8`.
2. **Basic Fantasy Wizard (`WizardBf.tsx:106-109, 152, 228, 275-280`):** With `maxHpFirstLevel` enabled, the Roll HP button is hidden and `hpRoll` is auto-filled only when `[maxFirstHp, die]` changes. Switching between two classes with the same hit die (e.g. Magic-User d4 ↔ Thief d4, Cleric d6 ↔ Elf Fighter/Magic-User d6) runs `setHpRoll(0)` (`228`), `die` does not change so the effect never re-runs, and `ready` (`hpRoll > 0`) permanently disables Finish.
3. **Astra & Traveller inventory overwrite (`astra.cjs:179-180`, `mgt2.cjs:377-378`):** `hooks.drop` builds keys as `id-${String(Object.keys(list).length + 1).padStart(5, "0")}` without checking collisions. After deleting `id-00001` from a 2-item list (`id-00001`, `id-00002`), dropping a new item generates `id-00002` and silently destroys the existing item.

**Source** `src/characters/Wizard.tsx:291-305, 343-345, 490, 633` · `src/characters/WizardBf.tsx:106-109, 152, 228, 275-280` · `electron/astra.cjs:179-180` · `electron/mgt2.cjs:377-378`

**How to fix.** Initialize `base` from the initial `method` in `Wizard.tsx`; set `setHpRoll(maxFirstHp ? R.hitDie(nextCls, race) : 0)` on class switch in `WizardBf.tsx`; increment `n` in a `while (list[key]) n += 1` loop in `astra.cjs` and `mgt2.cjs`.

**Fix verification.** Restrict C&C wizard to Standard Array only (array populates immediately); switch Magic-User → Thief in BFRPG with Full Hit Dice on (Finish stays enabled with HP 4); delete `id-00001` and drop a new item in Astra and Traveller (`id-00002` is preserved).

---

### MVT-20261206-185 · `npm run coverage` fails: `torch-action` and `party-add-award` table messages have no agent tool

**Medium · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Reproduced**

**Why it is a bug.** Running `npm run coverage` exits `1` with:
```
table message "torch-action" has no agent tool
table message "party-add-award" has no agent tool
```
Both messages were added to `electron/tableServer.cjs` (`3960`, `5373-5382`) and `src/session/useSession.ts` (`1806`, `1812`) without adding corresponding actions to agent tools (`kraken_effects` / `kraken_party_award`) and `scripts/check-coverage.mjs`, breaking AGENT.md rules 1 and 4.

**Source** `electron/tableServer.cjs:3960, 5373-5382` · `scripts/check-coverage.mjs`

**How to fix.** Wire `torch-action` (relight/snuff active torch timer) and `party-add-award` (add custom XP award) to their matching agent tools through the same host paths, and register them in `scripts/check-coverage.mjs`.

**Fix verification.** `npm run coverage` exits `0`.

---

### MVT-20261206-186 · `syncTorches` leaks GM private prep tokens, unshared map tokens, and unidentified creature names to players

**Medium · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** `syncTorches()` (`tableServer.cjs:1862`) merges both `map.tokens()` and `prep.tokens()` (the GM's private image window) and records raw `token.name` without checking `token.unidentified`. `torchListFor(client)` (`1832-1842`) filters only on `!item.hidden`, never checking whether the token belongs to `prep` or to a scene where `hiddenFor(client)` is true. Non-hidden lit tokens on the GM's private prep map or an unshared/restricted map are sent to all players in `{ type: "torches" }` and in public `"Light"` warning/extinguish chat lines (`1938`, `1956`), leaking hidden encounters and true NPC names — and prep torches actively burn down and extinguish while the GM is only prepping.

**Source** `electron/tableServer.cjs:1832-1842, 1862-1911, 1938, 1945-1956`

**How to fix.** Exclude `prep.tokens()` from `syncTorches`; tag map-token clocks with `sceneId` and withhold them (and mark their chat lines secret / audience-scoped) when `hiddenFor(client)` is true; expose `token.unidentified || token.name` to non-DM clients.

**Fix verification.** Place a lit, unidentified NPC token on a private prep image and on an unshared map: players receive neither in `{ type: "torches" }` nor in chat, and the prep torch does not burn down.

---

### MVT-20261206-187 · Excluded players can interact with unshared maps, download unshared `@campaign/` token art, and force characters onto Party Sheet & Combat Tracker via `token-place`

**Medium · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. Player map message handlers (`token-place`, `token-move`, `token-update`, `token-route`, `door`, `draw`, `template`, `ping`, `ruler`) never check `hiddenFor(client)`. An excluded player (Share off or omitted from `sharedTo`) can mutate the unshared map or probe its walls via `token-route`.
2. In `token-place` (`4737-4755`), placing any character record runs `records.update("party", ..., gmSeat)` and `combat.add(..., gmSeat)` with GM privileges, letting a player force throwaway characters onto the Party Sheet and Combat Tracker (even when movement is locked, via the existing-token branch at `4729-4733`).
3. `campaignArtUsed` (`2167`) checks `map.tokens().some(t => t.artId === wanted && !t.hidden)` without `!hiddenFor(client)`, letting excluded players download `@campaign/` token art placed on an unshared map via `GET /art/file`.

**Source** `electron/tableServer.cjs:2166-2167, 4706-4755, 4717-5006`

**How to fix.** Reject player map actions when `hiddenFor(client)` is true; restrict Party Sheet / Combat Tracker auto-add in `token-place` to `client.role === "dm"`; guard `map.tokens()` in `campaignArtUsed` with `!hiddenFor(client)`.

**Fix verification.** With Share off, player map messages and `/art/file` for an unshared `@campaign/` token return errors/404; player `token-place` never adds uninvited PCs to Party Sheet or Combat Tracker.

---

### MVT-20261206-188 · Cloud Relay streaming, backpressure, framing headers, liveness, IPv6-only lobby, and home IP leak on reconnect blips

**Medium · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. **30 s hard timeout kills active downloads (`relay.js:316-328`):** The timeout is never reset when `http-chunk` arrives, aborting large maps/videos/audio taking >30 s over a home upload link.
2. **No cancel abort or backpressure (`relay.js:132-135`, `relayClient.cjs:86-92`):** Cancelled/seeked browser requests never notify `relayClient.cjs`, and `res.on("data")` sends chunks synchronously without checking `hostWs.bufferedAmount`, starving live WebSocket gameplay frames.
3. **Framing headers forwarded & unguarded `http.request` (`relay.js:22-40`, `relayClient.cjs:73-108`):** `SKIP_REQ_HEADERS` omits `transfer-encoding`, `content-length`, `expect`, `keep-alive`, `te`, `trailer`; `relayClient.cjs` forwards them verbatim after `relay.js` already decoded `bodyB64` and omits `try/catch` around `http.request()`.
4. **No pong liveness check (`relayClient.cjs:164, 209`):** `pong` is ignored, so a half-open TCP socket (sleep/wake, NAT drop) never reconnects.
5. **IPv6-only lobby failure & home IP leak (`lobby.cjs:69`, `worker.js:130-140`):** `lobby.cjs` hardcodes `family: 4` even for Cloud Relay check-ins (breaking IPv6-only hosts). In `worker.js:139`, if a relay host briefly disconnects (`isHostConnected() === false`), `/api/lobby/join` falls back to returning `http://${row.ip}:${row.port}/`, leaking the GM's real home IP (and formatting unbracketed IPv6 / `"relay"` URLs).

**Source** `website/src/relay.js:22-40, 128-151, 315-328` · `electron/relayClient.cjs:71-109, 164, 208-210` · `electron/lobby.cjs:66-70` · `website/src/worker.js:60-70, 130-140`

**How to fix.** Reset the HTTP idle timer on every `http-chunk`; send `{ t: "http-abort", id }` from `ReadableStream.cancel` to destroy the local request; pause/resume `res` on `hostWs.bufferedAmount`; strip hop-by-hop/framing headers and set `content-length` from the decoded buffer inside `try/catch`; terminate `hostWs` on missed pongs; only force `family: 4` in `lobby.cjs` for direct non-relay hosting; store a `relay` flag in D1 so `/api/lobby/join` never leaks `row.ip` for relay games.

**Fix verification.** Stream a large >30 s file over Cloud Relay (completes), abort mid-stream (stops local read), drop pong responses (reconnects), and call `/api/lobby/join` while a relay host reconnects (no home IP returned).

---

### MVT-20261206-189 · `prefs.cjs` 20 MB/player bloat & O(N²) stall, `withManual` async race, and `assistant.cjs` permanent `busy = true` wedge

**Medium · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. **`prefs.cjs` bloat & CPU stall (`prefs.cjs:75-117, 140-157`, `tableServer.cjs:3874-3885`):** `cleanPrefs` accepts GM-only `moduleSets` (up to 100 × 1000 × 200 chars ≈ 20 MB/player) and `firstRun` from any player, writes `prefs.json` synchronously on every message, trims `ui` keys with `JSON.stringify(ui)` on every loop iteration (O(N²)), mutates `people` before `save()` without rollback, and uses plain objects allowing `__proto__` keys.
2. **`withManual` async race (`tableServer.cjs:2199-2220`):** Mutates table-wide forced dice (`dice.force`, `manualNow`/`manualDraws`) across `await go()`, so concurrent rolls from another seat steal forced faces and get tagged `[MANUAL]`.
3. **Assistant hangs permanently (`assistant.cjs:166-185, 239-320, 379-389`):** Neither `openaiRequest` nor `api.beta.messages.create` passes an `AbortSignal` or timeout, and `stop()` only sets `stopped = true` between rounds. A stalled LLM server wedges `busy = true` forever, making both `ask()` and `reset()` throw until app restart.

**Source** `electron/prefs.cjs:75-117, 140-157` · `electron/tableServer.cjs:2199-2220, 3874-3885` · `electron/assistant.cjs:166-185, 239-320, 379-389`

**How to fix.** Restrict `moduleSets`/`firstRun` to `@gm`, bound `ui` entries before merging with incremental sizing, reject prototype keys, and rollback on `save()` failure; scope manual dice via `AsyncLocalStorage` (or serialize `withManual`); pass an `AbortController` signal (aborted by `stop()` and timeout) to both LLM HTTP clients.

**Fix verification.** Player `prefs` patch with `moduleSets` or 10,000 `ui` keys is rejected/fast; concurrent manual + normal rolls stay isolated; clicking Stop on a stalled LLM server immediately frees `busy`.

---

### MVT-20261206-190 · Electron main/backend lifecycle & popout map bugs (fork bomb, unguarded `postMessage`, stale `popOutWindows` delete, `start-host` leak)

**Medium · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. **Backend crash-restart fork bomb & hung `backendReady` (`main.cjs:65-99`):** If `backend.cjs` crashes before emitting `"ready"`, `child.on("exit")` immediately calls `startBackend()` in an unbounded tight loop while the original `backendReady` Promise never settles.
2. **Unguarded `child.postMessage` & destroyed dialogs (`main.cjs:118-129, 219-222`):** If the backend exits while an async `ask` (`pickOp`, `askWindow`, `studioOp`) is pending, `child.postMessage` throws an unhandled rejection; `dialog.showOpenDialog(mainWindow, ...)` throws if `mainWindow` is destroyed.
3. **Stale `popOutWindows` deletion (`main.cjs:599-603`):** `child.on("closed", () => popOutWindows.delete(name))` deletes by `frameName` without verifying `popOutWindows.get(name) === child`. After a reload resets `PopOut`'s serial counter to `kraken-popout-1`, an old closing window deletes the new popout's entry, breaking minimize/maximize/pin/bounds IPC.
4. **Unsettled `relayClient.ready` & `start-host` catch leak (`relayClient.cjs:237-253`, `backend.cjs:1373-1379`):** `relayClient.stop()` clears `readyTimeout` without calling `resolveReady(...)`. If `start-host` throws after `table`/`relay`/`portMapping` are assigned, the `catch` block stops `next` without calling `stopTable()`, leaving `table` pointing at a dead server and leaking `relay` / `portMapping`.

**Source** `electron/main.cjs:65-99, 118-129, 219-222, 599-603` · `electron/relayClient.cjs:43-48, 237-253` · `electron/backend.cjs:1373-1379`

**How to fix.** Add exponential backoff + retry cap in `startBackend()` and settle `backendReady` on fatal exit; wrap `child.postMessage` in `try/catch` and guard `mainWindow` in dialogs; check `popOutWindows.get(name) === child` before deleting; call `resolveReady({ ok: false, ... })` in `relayClient.stop()`; call `await stopTable()` in `start-host`'s `catch` block.

**Fix verification.** Simulate early backend crash (stops cleanly after cap), rapid popout replace (new window retains IPC), `relayClient.stop()` before connect (`ready` resolves), and `start-host` late failure (all resources cleaned up).

---

### MVT-20261206-191 · `CONTENT_KINDS` accepts unreadable `.svg`/`.webm`/`.mp4` files for decals/wallpapers/GM icons, and `countIn()` misses Windows `\` separators

**Medium · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. `CONTENT_KINDS` (`backend.cjs:867-869`) accepts `.svg` for `gmicons` and `decals` (while omitting `.gif` on `decals`) and accepts `.webm`/`.mp4` for `wallpapers`. However, `gmIcons()`, `decals()`, and `wallpapers()` all use `createDecalLibrary` (`decals.cjs:19`), whose `IMAGE` map only supports `.png`, `.webp`, `.jpg`, `.jpeg`, and `.gif`. Dropped `.svg`, `.webm`, or `.mp4` files are copied into the folder and counted, then silently ignored forever.
2. `countIn()` (`backend.cjs:886`) filters `fs.readdirSync(folder, { recursive: true })` using `/[\/]/` (matching only forward slash `/`, not Windows backslash `\`). On Windows, hidden folders (`.git\foo.png`, `.hidden\a.webp`) are miscounted as visible assets, and nested dice zips (`Backup\old.zip`) are miscounted as top-level dice packs.

**Source** `electron/backend.cjs:867-869, 881-890` · `electron/decals.cjs:19`

**How to fix.** Align `CONTENT_KINDS` `accept` regexes with what `decals.cjs` actually renders (or add `.svg`/video support if intended), and replace `/[\/]/` with `/[\\/]/` in `countIn()`.

**Fix verification.** Drop an `.svg` / `.mp4` into Folders (either rejected consistently or displayed in the picker) and place a file inside `.hidden\` on Windows (`countIn` returns `0`).

---

### MVT-20261206-192 · `Weather.tsx` leaks WebGLRenderer & blanks through zero `rect`; Party Vision loses doors; Interior zones draw as red `⚠` traps; `MapView` leaks pan listeners

**Medium · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. **`Weather.tsx:102-266`:** When `rect` has `width <= 0 || height <= 0`, line `262` returns `null` while the `useEffect` deps `[type, intensity, direction, amount, speed]` do not change. React unmounts `<div ref={host}>` without running cleanup, leaking the `THREE.WebGLRenderer` and `requestAnimationFrame` loop on a detached canvas; when `rect` becomes positive again, the new `<div>` stays permanently blank.
2. **Party Vision without own token (`MapView.tsx:813, 2928, 3976`):** `mine` excludes `t.party` tokens, so line `2928` hides the door overlay and line `3976` displays `"Your token is not on this map yet..."` over a player's visible party view.
3. **Interior zones render as red `⚠` traps (`MovePlay.tsx:184, 242-256`, `MapView.tsx:3063`, `studio/web/regions.js:226`):** `RegionShapes` renders all `map.regions` including `kind: "interior"`, falling back to trap red `#e53935` with `⚠ ` prefix during play (and `studio/web/regions.js:226` prefixes `interior` with `⚠ `).
4. **Leaked window pan listeners (`MapView.tsx:1900-1925, 2153-2176`):** Middle- and left-mouse pan handlers attach `pointermove`/`pointerup`/`pointercancel` to `window` without an unmount cleanup ref; unmounting mid-pan leaks listeners permanently.

**Source** `src/table/Weather.tsx:102-266` · `src/table/MapView.tsx:813, 1900-1925, 2153-2176, 2928, 3063, 3976` · `src/table/MovePlay.tsx:184, 242-256` · `studio/web/regions.js:226`

**How to fix.** Include `active = type !== "none" && (!rect || (rect.width > 0 && rect.height > 0))` in `Weather.tsx`'s `useEffect` deps; check `tokens.some(t => t.mine || t.party)` (or `vision !== null && vision.length === 0`) in `MapView.tsx`; filter `region.kind !== "interior"` in `RegionShapes` and use `🏠 ` in `studio/web/regions.js`; clean up pan listeners via a `panCleanupRef` on unmount.

**Fix verification.** Minimize/restore a weather map window (weather resumes cleanly); join with Party Vision and no own token (doors clickable, no blackout banner); add an Interior zone (no red `⚠` box in play mode).

---

### MVT-20261206-193 · Dice pack refresh race & blank `trayArt` cache, missing WebGL context-loss handling, and external Dice Tower ignoring `towerScale`

**Medium · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. **Refresh race & mid-flight disposal (`dicePacks.ts:22-37, 84-90`, `models.ts:171-221`, `trayArt.ts:26-33, 104-108`):** `fetchPacks()` bumps `rev` and clears `images` *before* `fetch()` resolves without a request sequence guard. Overlapping refreshes can overwrite newer packs with stale responses, and a die rendered mid-flight loads new textures that `models.ts:176` then immediately disposes when `fetchPacks` resolves. In `trayArt.ts:105-107`, a transient `preload()` failure permanently caches a blank 4×4 fallback thumbnail.
2. **WebGL context exhaustion (`DiceLayer.tsx:362-378`, `DicePreview.tsx:91-99`, `DiceWindow.tsx:243`):** Neither calls `renderer.forceContextLoss()` on dispose, and `DiceWindow.tsx:243` remounts `<DicePreview key={packRev} />` on every Refresh. Exceeding Chromium's WebGL context limit evicts `DiceLayer`, which has no `webglcontextlost` listener — making 3D dice permanently invisible while still delaying chat results.
3. **External Dice Tower ignores `towerScale` (`ChatDock.tsx:462, 504-507, 568, 596-597`):** `towerFits` hardcodes `- 80` / `- 100` and `openMenu` hardcodes `place.x + 96` even though `towerSize` scales up to `260×325 px` at 250%, clipping the tower off-screen and spawning its context menu directly on top of it.

**Source** `src/dice/dicePacks.ts:22-37, 84-90` · `src/dice/models.ts:171-221` · `src/dice/trayArt.ts:26-33, 104-108` · `src/dice/DiceLayer.tsx:362-378` · `src/dice/DicePreview.tsx:91-99` · `src/dice/DiceWindow.tsx:243` · `src/ui/ChatDock.tsx:462, 504-507, 568, 596-597`

**How to fix.** Guard `fetchPacks` with a monotonic request ID, bump `rev` atomically on resolution, and skip `putCache` in `trayArt.ts` when required pack textures aren't loaded; call `forceContextLoss()` in `DicePreview`/`DiceLayer` cleanup and handle `webglcontextlost`; pass scaled dimensions into `towerFits` and `openMenu` and re-clamp when `towerScale` changes.

**Fix verification.** Click Refresh dice 20 times in a row (3D dice still render, no blank thumbnails) and scale the Dice Tower to 250% (stays inside viewport, menu opens beside it).

---

### MVT-20261206-194 · Sound Pack Maker miscategorizes `sfx/Windows/*`, locked/unlock sounds miss `sfx/Effects/` fallback, and audio preview / `setPlaced` leaks

**Medium · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. `soundPackMaker.cjs:37` matches `/^sfx\/(Effects|Doors)\//` for "Sound effects", omitting `Windows`, so all 10 `sfx/Windows/*` folders fall through into "Chat triggers".
2. `shared/map/doors.mjs:160-162` returns only `sfx/Doors/Locked` / `sfx/Windows/Locked` and `sfx/Doors/Unlock` / `sfx/Windows/Unlock` without falling back to existing `sfx/Effects/Doors/Locked` and `sfx/Effects/Lock Pick` (`soundCatalog.cjs:170, 197`), playing silence on older sound packs.
3. `src/sound/PackMaker.tsx:45-48, 93-106` only revokes preview `Blob` URLs inside `onended` (leaking 10–50 MB blobs on early stop/switch/unmount) and lacks an async cancellation guard, allowing rapid clicks to spawn overlapping unstoppable `Audio` players.
4. `src/sound/soundEngine.ts:535-544` (`setPlaced`) calls `loop.source.stop()` on fade-out without calling `.disconnect()` on `source`, `filter`, and `gain`, leaking Web Audio nodes connected to the `ambience` bus.

**Source** `electron/soundPackMaker.cjs:34-40` · `shared/map/doors.mjs:160-162` · `src/sound/PackMaker.tsx:45-48, 93-106` · `src/sound/soundEngine.ts:535-544`

**How to fix.** Add `Windows` to `soundPackMaker.cjs:37`; append `"sfx/Effects/Doors/Locked"` and `"sfx/Effects/Lock Pick"` in `doorSoundFolders`; revoke preview URLs on stop/replace/unmount with a monotonic guard in `PackMaker.tsx`; disconnect `source`, `filter`, and `gain` after `stop()` in `soundEngine.ts:535-544`.

**Fix verification.** Open Sound Pack Maker (`sfx/Windows/*` under Sound effects), rattle a locked door with an older pack (plays fallback), and switch preview tracks rapidly (previous stops and revokes URL).

---

### MVT-20261206-195 · Wallpaper smart-fit misses numbered `Scene` files / sticks on `"fill"`, and `DecalPicker` retains stale local state

**Medium · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. `Settings.tsx:1386` tests `/(?:^|\/)Scene[\s_-]/i` and `/(?:^|\/)Tile[\s_-]/i`, failing on numbered filenames like `01 Scene Tavern.webp` (even though `decals.cjs:30` strips leading numbers for display). Worse, after picking a `Scene` wallpaper (`fit` becomes `"fill"`), picking any standard tiled wallpaper whose filename does not start with `Tile` (e.g., `kraken/Tabletop/Battle Mat.webp`) leaves `fit` stuck on `"fill"`, stretching a small tile across the screen.
2. `chosen` and `fit` (`Settings.tsx:1373, 1380`) initialize once and never sync when `current` or `session.options.wallpaperFit` changes externally (e.g., via Themes or an agent), so changing the Position dropdown (`1605`) overwrites the live wallpaper back to the stale `chosen` ID.
3. Line `1398` unconditionally clears `"wallpaperFit"` preview on unmount even for `decal`, `gmicon`, and `tower` pickers.

**Source** `src/ui/Settings.tsx:1368-1404, 1600-1614`

**How to fix.** Allow optional leading digits (`/(?:^|\/)(?:\d+[\s_-]+)?Scene[\s_-]/i`), reset non-Scene wallpapers to `"tile"` unless explicitly overridden, sync `chosen`/`fit` when props change, and clear `"wallpaperFit"` on unmount only when `wallpaper` is true.

**Fix verification.** Pick a `Scene` wallpaper, then pick a standard tiled wallpaper: `fit` returns to `"tile"`. Change theme while picker is open, then adjust Position: keeps the new theme's wallpaper.

---

### MVT-20261206-196 · `dropOnCreature` fires untargeted actions on non-CT creatures (and mishandles `entryId: ""`), and `useSession.reset()` leaks 14 session fields

**Medium · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. **Unchecked non-CT drops (`drops.ts:59-60, 73-114`, `CardsWindow.tsx:521, 537, 551`):** Dropping an action or card onto a map token or Party Sheet row that is not on the Combat Tracker (`targetEntry === undefined`) still sends `ct("clear-targets")` (wiping existing targets), fails `ct("target")`, and fires `ct("attack" / "damage-roll" / "cast")` untargeted (wasting spell slots and dispatching `kraken-card-used`). At `drops.ts:76`, `action.entryId ?? ...` also fails to fall back to `entryOfRecord` when `CardsWindow` passes `entryId: ""`.
2. **Incomplete `useSession.reset()` (`useSession.ts:694-741, 837-846`):** Leaving a table never resets `calendar`, `clocks`, `torches`, `bookShelf`, `quickSlots`, `modifiers`, `options`, `bell`, `handRaised`, `notice`, `mapShareName`, `assetRef.current`, `originRef.current`, or `accountToken.current`, allowing stale data to leak into a subsequent session whenever `"ok"` updates them conditionally.

**Source** `src/effects/drops.ts:59-60, 73-114` · `src/cards/CardsWindow.tsx:521, 537, 551` · `src/session/useSession.ts:694-741, 837-846`

**How to fix.** Return `false` early in `dropOnCreature` when `!targetEntry` (before clearing targets or firing actions) and use `action.entryId || ...`; reset all 14 session states and refs inside `useSession.reset()`.

**Fix verification.** Drop an attack card onto a non-CT token (shows hint, preserves existing targets, consumes no slot); disconnect and join a different campaign (no stale calendar/clocks/torches/quickslots remain).

---

### MVT-20261206-197 · Live titlebar sync cache bug, QuickSlot book-handout failure, popped-out `BookWindow` page jumps, `onTop` z-order, and header button double-click reset

**Medium · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. **`lastRecordNames` skips title sync (`Desktop.tsx:619, 1297-1309`):** Once a record's current name is cached in `seen`, reopening that note/record with a stale/raw title (e.g. `Desktop.tsx:619` opens `manager.open("note", id, id)`) or opening a second window (`sheet:id` + `record:id`) skips `setTitle`.
2. **QuickSlot book handouts & stale `preloadNamed` (`App.tsx:526-536, 563, 602, 630-679, 881-891`):** Book handouts opened in prep mode emit `{ kind: "scene", adventure, scene }` QuickSlots that fail after a 4 s poll because `fgMaps` does not contain synthetic handout scene IDs; `prep` also omits `file` for non-`own` book images, breaking Map Studio reload (`602`). `preloadNamed` (`630-636`) calls `scenes(adventure)` (which publishes that adventure's default scene!) and then searches the stale `pack?.scenes` closure.
3. **Popped-out `BookWindow` ignores page jumps (`Books.tsx:229-232, 712-719`, `Windows.tsx:217-223`):** Focusing an already popped-out book returns without calling `setWindows`, so `BookWindow` never re-renders to consume `startAt`.
4. **`onTop` z-order & header button dblclick (`Windows.tsx:209-283, 664-667`, `ChatDock.tsx:1398`):** `toggle()` compares raw `item.z` instead of `(item.onTop ? 1000 : 100) + item.z`, and `open()`/`restore()`/`toggle()` ignore `!item.onTop` when checking `AT_BACK`; `<header onDoubleClick>` in `FloatingWindow` and `ChatDock` does not ignore clicks inside header `<button>`s, so fast double-clicks on Pin or Always-on-top reset window position/size.

**Source** `src/ui/Desktop.tsx:619, 1297-1309` · `src/App.tsx:526-679, 881-891` · `src/books/Books.tsx:229-232, 712-719` · `src/ui/Windows.tsx:209-283, 664-667` · `src/ui/ChatDock.tsx:1398`

**How to fix.** Drop `lastRecordNames` and compare `live !== item.title` directly; store `file` on handout `prep` and emit `picture` links for synthetic handout scenes; load target adventure locally in `preloadNamed`; dispatch a `kraken:book-page` event for `BookWindow`; compare effective z-index and `AT_BACK && !item.onTop` in `Windows.tsx`; ignore `closest("button")` inside both header `onDoubleClick` handlers.

**Fix verification.** Click a QuickSlot to a book handout (opens immediately), click a link to page B of an already popped-out book (jumps to page B), and double-click Pin on a window (does not reset size/position).

---

### MVT-20261206-198 · `QuickSearch` (Ctrl+K) lets players open blank GM-only `Session Log` and lacks CJK `isComposing` guard

**Medium · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** `QuickSearch.tsx:73` omits `gmOnly: true` on `win-log` ("Session Log"), allowing players to open an empty broken window (since `Desktop.tsx:1004` only mounts `<SessionLogWindow>` for the GM). At line `153`, `onKeyDown` handles `Enter` without checking `event.nativeEvent.isComposing`, causing CJK IME composition confirmation to prematurely open the highlighted result.

**Source** `src/ui/QuickSearch.tsx:73, 153-156` · `src/ui/Desktop.tsx:1004`

**How to fix.** Add `gmOnly: true` to `win-log` (and gate `win-effects` when `!gm && session.options.playerEffects === "none"`), and return early in `onKeyDown` when `event.nativeEvent.isComposing` is true.

**Fix verification.** Open Ctrl+K as a player ("Session Log" is absent) and confirm CJK text with Enter (does not prematurely select an item).

---

### MVT-20261206-199 · `books.cjs` pack collisions & scan errors, hidden GM clocks leaking to public chat, and Party Sheet ignoring Ironsworn `data.meters`

**Medium · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. **`books.cjs:514-521, 559, 612`:** `known` keys packs solely by basename without `.kpack`, so two packs with the same filename in different game folders silently overwrite each other; line `559` calls `fs.readdirSync` outside `try/catch` (one unreadable subfolder breaks the entire shelf); `gameFolders()` only stamps 1 level deep while `walk()` scans 2 levels deep.
2. **Hidden clock leak (`clocks.cjs:106-111`):** When a visible clock fills, its `rival` and unlocked `after` clocks are announced using `!clock.shown` (`false` = public) instead of checking `rival.shown` / `next.shown`, revealing hidden GM-only clock names and segment counts in public chat.
3. **Ironsworn/Starforged Party Sheet (`party.cjs:90`):** Reads `data.health?.value ?? data.health ?? 5` (and `spirit`, `supply`) instead of `data.meters?.health` / `spirit` / `supply` where Ironsworn stores them, always showing `5 / 5 / 5`.

**Source** `electron/books.cjs:514-521, 559, 612` · `electron/clocks.cjs:106-111` · `electron/party.cjs:90`

**How to fix.** Disambiguate colliding pack IDs, wrap `readdirSync` in `try/catch`, and walk 2 levels in `gameFolders()`; pass `!(clock.shown && rival.shown)` and `!(clock.shown && next.shown)` in `clocks.cjs`; read `data.meters?.health` / `spirit` / `supply` first in `party.cjs:90`.

**Fix verification.** Fill a visible clock linked to a hidden clock (announced to GM only); lower an Ironsworn PC's Health to 2 (Party Sheet shows 2).

---

### MVT-20261206-200 · Foundry importer defects: half-proficiency (`0.5`) rounded up to `1`, CR 21–30 monsters set to `0 XP`, and v10/v11 numeric `scene.grid` dropped to `100`

**Medium · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. `foundryDocument.cjs:248` runs `Math.round(num(row?.value, 0))` on Foundry skills, rounding half-proficiency `0.5` up to `1` (granting full proficiency instead of Jack of All Trades half-proficiency).
2. `foundryModule.cjs:123, 264` only populates `CR_XP` for CR `0`–`20`, assigning `xp: 0` to all CR 21–30 monsters (Ancient Dragons, Lich, Tarrasque, etc.) in both `foundryModule.cjs` and `foundryDocument.cjs`.
3. `foundryModule.cjs:724, 728` and `fgMaps.cjs:108` read `Number(s.grid?.size) || 100`, ignoring Foundry v10/v11 scenes where `s.grid` is a plain number (e.g. `grid: 70`, with `gridType`), resetting grid alignment to `100`.

**Source** `electron/importers/foundryDocument.cjs:247-248` · `electron/importers/foundryModule.cjs:123, 264, 724, 728` · `electron/importers/fgMaps.cjs:108`

**How to fix.** Preserve `0.5` skill proficiency in `foundryDocument.cjs:248`; add CR 21–30 entries (`33000`–`155000`) to `CR_XP`; normalize `typeof s.grid === "number" ? s.grid : s.grid?.size` (and `s.gridType ?? s.grid?.type`) for Foundry scenes.

**Fix verification.** Import a Foundry character with `0.5` skills, a CR 24 Ancient Red Dragon (`62000` XP), and a v11 scene with `grid: 70`: all three import accurately.

---

### MVT-20261206-201 · World calendar bugs: Shire Reckoning skips 5 weekdays/month, `"satyr"`/`"martyr"` triggers Dark Sun, Eberron moons phase-locked, and `advance()` loop DoS

**Medium · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Reproduced (partial)**

**Why it is a bug.**
1. **Shire Reckoning (`shared/calendars.mjs:295, 450`):** Sets `weekRestarts: true` with 30-day months and a 7-day week. Reproduced: days 28, 29, 30, 31 produce weekdays `6, 0, 1, 0` (Sunday, Sterday, Sunday, Sterday), skipping 5 weekdays every month.
2. **Dark Sun regex false positive (`calendars.mjs:399`):** `/dark sun|\bathas\b|tyr\b/i` lacks a leading `\b` before `tyr`, matching `"satyr"` and `"martyr"` book titles as Dark Sun (`athas`).
3. **Eberron moons phase-locked (`calendars.mjs:173-177`):** `Zarantyr`, `Olarune`, and `Barrakas` all use `cycle: 28` and full moons on day 14 of 28-day months (`13 % 28 === 41 % 28 === 209 % 28`). Reproduced: all three always report the identical phase and `dayOfCycle` on every day of every year.
4. **Unbounded `advance()` DoS & unchecked `updateNote()` (`calendar.cjs:115-125, 150-159`):** `advance()` never clamps `days`/`hours`/`minutes` or resulting `year`, allowing huge deltas to hang the host in `addDays()`'s year-by-year `while` loop; `updateNote()` omits the `next.day >= daysIn(...)` validation that `addNote()` enforces (`143`).

**Source** `shared/calendars.mjs:173-177, 290-318, 399, 450` · `electron/calendar.cjs:115-125, 150-159`

**How to fix.** Add `\b` before `tyr` (`\btyr\b`); run Shire's 7-day week continuously across months (excluding only Mid-year's Day and Overlithe); give Eberron's moons distinct cycles/phases; clamp `advance()` deltas/year and validate `next.day` in `updateNote()`.

**Fix verification.** `settingCalendar({ title: "The Satyr Guide" })` returns `null`; Shire weekdays run continuously across month boundaries; Eberron moons show distinct phases; `calendar.advance({ days: 1e9 })` is clamped safely.

---

### MVT-20261206-202 · Combat card un-heal tracking, empty-string supply counts, `isMagic` case mismatch, non-exploding `4dF!`, and crit-doubling whitespace bug

**Medium · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Reproduced (partial)**

**Why it is a bug.**
1. **`applyCard` capped un-heal (`combat.cjs:2845-2853`):** When undoing a heal (`row.taken < 0`), `back` is capped at `now.hp - now.wounds`, but line `2853` updates `taken = row.taken + unheal` instead of `row.taken + back`, allowing subsequent card clicks to over-heal.
2. **Empty-string supplies (`shared/bookkeeping/bookkeeping.mjs:312, 316, 343`):** `foodLeft`, `waterLeft`, and `eatDay` check `row?.uses !== undefined` (missing `&& row?.uses !== ""`, unlike `quantity()` on line `61`), treating rations/waterskins with `uses: ""` / `charges: ""` as `0` supplies even when `count > 0`.
3. **`isMagic` vs `ismagic` (`shared/records/categorize.mjs:67`):** Checks `Boolean(data.isMagic)` (camelCase) while Foundry importers write `data.ismagic = 1` (lowercase), dropping `magic: true` on magic items whose type/subtype doesn't say `"magic"`.
4. **Fate dice `4dF!` never explode (`electron/dice.cjs:73, 98-100, 163`):** `dF` sets `sides = 3` and yields `-1, 0, +1`, but `xo`/`!`/`x` default threshold `n` to `sides` (`3`), so `+1 >= 3` is always false and `4dF!`/`4dFx`/`4dFxo` can never explode.
5. **Crit doubling misses space-separated dice (`electron/modifiers.cjs:155`):** `/(^|[+-])(\d*)d(\d+)/gi` misses terms preceded by whitespace, turning `"1d8 + 1d6"` into `"2d8 + 1d6"` instead of `"2d8 + 2d6"`.

**Source** `electron/combat.cjs:2845-2853` · `shared/bookkeeping/bookkeeping.mjs:312, 316, 343` · `shared/records/categorize.mjs:67` · `electron/dice.cjs:73, 98-100, 163` · `electron/modifiers.cjs:155`

**How to fix.** Use `taken = row.taken + back` in `combat.cjs:2853`; check `!== ""` in `foodLeft`/`waterLeft`/`eatDay`; check `Boolean(data.isMagic || data.ismagic)` in `categorize.mjs`; default explosion `n` to `1` when `fate` is true in `dice.cjs`; use `/(^|[+-]\s*)(\d*)d(\d+)/gi` in `modifiers.cjs:155`.

**Fix verification.** Unit-test each case in Node: `"1d8 + 1d6"` crits as `"2d8 + 2d6"`, `4dF!` explodes on `+1`, `uses: ""` with `count: 3` counts 3 rations, and `data.ismagic = 1` categorizes as magic.

---

### MVT-20261206-203 · D&D 5E calculation & wizard defects (dropped class tools, 2014 multiclass/level-up spells, negative-CON HP loss, Race `+0` summary)

**Medium · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. **Class tool proficiencies dropped (`shared/dnd5e/wizard.mjs:358-365`, `rules.mjs:725`, `apply.mjs:246-248`, `Wizard5e.tsx:562, 1462`):** `classInfo()` keeps `tools` as a raw string without calling `parseToolsField()` or emitting `toolprof` choices (blocking Bard/Monk tool picks), and even fixed class tools (Rogue's Thieves' Tools, Druid's Herbalism Kit) are never merged into `proficiencylist.tools`.
2. **Multiclass ignores 2014 `legacy` half-caster rules (`rules.mjs:449, 462-465, 833`):** `casting` drops `pkg.legacy`, single-spellcaster multiclass calls `slotsFor` without `{ legacy }` (giving Fighter 2 / 2014 Paladin 1 two 1st-level slots instead of 0), multi-spellcaster uses `Math.ceil(row.level / 2)` instead of `Math.floor` for 2014 half-casters, and `levelUp` (`833`) drops `legacy` on newly added classes.
3. **`levelUpPlan` 2014 prepared counts & subclass spells (`shared/dnd5e/levelup.mjs:38-43`):** Omits `abilityMod` when calling `spellCounts` (falling back to 2024 tables for 2014 Cleric/Druid/Paladin) and omits `subclass?.name` when calling `classSpells`.
4. **Negative-CON HP loss (`rules.mjs:730`):** `buildFromSpec()` does not clamp each level's HP gain to `>= 1`, allowing levels > 1 to subtract HP when `Math.floor(die / 2) + 1 + con <= 0`.
5. **Race `+0` summary (`Wizard5e.tsx:283, 704-708`):** `speciesAsi` always has all 6 keys (with `0`), so the Race summary renders `STR +0, DEX +0, ...` even for 2024 species.

**Source** `shared/dnd5e/wizard.mjs:358-365` · `shared/dnd5e/rules.mjs:449-465, 725, 730, 833` · `shared/dnd5e/apply.mjs:246-248` · `shared/dnd5e/levelup.mjs:38-43` · `src/characters/Wizard5e.tsx:283, 562, 704-708, 1462`

**How to fix.** Parse `prof.tools` via `parseToolsField` and merge class tools in build/apply/wizard; preserve `legacy` on multiclass packages/rows and use `Math.floor` for legacy half-casters; pass `abilityMod` and `subclass?.name` in `levelUpPlan`; clamp per-level HP to `>= 1` in `buildFromSpec`; filter `n !== 0` in `Wizard5e.tsx:704-708`.

**Fix verification.** Build a 2014 Rogue (has Thieves' Tools), a Fighter 2 / 2014 Paladin 1 (0 slots), a level 5 CON-1 Wizard (5 HP), and level up a 2014 Cleric (correct prepared delta & domain spells).

---

### MVT-20261206-204 · C&C, 3.5E, AD&D 2E, and Basic Fantasy wizard & calculation defects

**Medium · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. **C&C Wizard (`Wizard.tsx:384-393, 511-522, 1044-1051`):** `hpSignature` includes `raceName`, clearing HP on Race change, while the `maxFirstHp` auto-fill `useEffect` omits `raceName` from its deps; at level 1 with `maxFirstHp` on, the Roll HP button is hidden, stranding HP at `0`.
2. **C&C Sheet (`src/rulesets/cnc.tsx:124-149`):** `CncAbilities` renders every ability on a supporting class package without filtering via `isSupportAbility(pkg.ccsupport, ability.name)` (leaking unselected abilities) and never iterates `data.ccplus` (completely omitting Class Plus abilities).
3. **3.5E Wizard (`shared/dnd35/wizard.mjs:341-344`):** `swapScores` swaps `abilities` without swapping `lowRerolled`, allowing a player to swap a `< 8` score into unused slots and reroll up to 6 times instead of once.
4. **AD&D 2E Wizard (`Wizard2e.tsx:325, 354, 1069`):** Passes raw pre-racial `abilities.intelligence`/`wisdom` instead of `final(...)` to `W.languageCount`, `W.spellSlots`, and `W.spellGuidance`, miscalculating Gnome/Elf/Dwarf bonus languages and Priest bonus slots.
5. **Basic Fantasy (`shared/bfrpg/rules.mjs:372`):** `magicOf()` adds regex `+N` from `item.name` AND `item.bonus` together, giving `"Longsword +1"` with `bonus: 1` a `+2` bonus.

**Source** `src/characters/Wizard.tsx:384-393, 511-522, 1044-1051` · `src/rulesets/cnc.tsx:124-149` · `shared/dnd35/wizard.mjs:341-344` · `src/characters/Wizard2e.tsx:325, 354, 1069` · `shared/bfrpg/rules.mjs:372`

**How to fix.** Add `raceName` to `Wizard.tsx:511` deps; filter `ccsupport` with `isSupportAbility` and render `data.ccplus` in `CncAbilities`; swap `lowRerolled` entries in `dnd35/wizard.mjs:swapScores`; pass `final("intelligence")`/`final("wisdom")` in `Wizard2e.tsx`; use `num(item?.bonus, 0) || num(...regex..., 0)` in `bfrpg/rules.mjs:372`.

**Fix verification.** Switch Race in C&C level-1 wizard with Full Hit Dice (HP stays filled); inspect C&C Class Plus character (abilities shown); test Gnome Cleric in 2E wizard (uses adjusted WIS); test `"Longsword +1"` with `bonus: 1` in BFRPG (`+1` attack/damage).

---

### MVT-20261206-205 · Partial `setTableOptions` patches wipe `wizardCc`/`wizard5e`/`wizardBf` keys, and `editForged` allows direct `actions.*` edits

**Medium · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. `tableServer.cjs:1158` shallow-merges `bookkeeping`, `wizard35`, and `wizard2e` with existing `options`, but does not merge `wizardCc`, `wizard5e`, or `wizardBf`. Sending a partial update like `{ wizard5e: { rollLock: true } }` resets `methods` back to defaults.
2. While `forged.tsx:164` explicitly disables action-dot editing for non-GM players (`disabled={!gm}`) and `actionForged` `advance` enforces advance points, `editForged` (`forged.cjs:224-228`) lets any owning player directly overwrite `actions.<action>` up to the cap via `edit-character`.

**Source** `electron/tableServer.cjs:1158` · `electron/forged.cjs:224-228` · `src/rulesets/forged.tsx:164`

**How to fix.** Shallow-merge `wizardCc`, `wizard5e`, and `wizardBf` in `tableServer.cjs:1158` identically to `wizard35`/`wizard2e`; guard `actions.*` paths with `if (seat.role !== "dm")` in `editForged` (unless intended to be player-editable, in which case enable them in `forged.tsx:164`).

**Fix verification.** Set `wizard5e.methods` to `["array"]`, then patch `{ wizard5e: { rollLock: true } }`: `methods` remains `["array"]`.

---

### MVT-20261206-206 · Cloud Relay CSWSH & zombie socket on send error, duplicate `power` schema key in `kraken_combat`, and `accounts.signOut` rollback gap

**Low · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. `relay.js:257-291` upgrades player WebSockets from any `Origin` (and `tableServer.cjs:3476` skips origin validation for relayed sockets), allowing any third-party webpage to exhaust the 64-socket `MAX_PLAYERS` cap.
2. On `playerWs.send` failure (`relay.js:187-195`), `this.players.delete(msg.id)` runs without closing `playerWs` or notifying the host via `ws-close`, leaking the host's local socket.
3. `electron/agent/tools.cjs:1552, 1555` defines duplicate `power` property keys in `kraken_combat`'s schema, silently overwriting the first description.
4. `electron/accounts.cjs:134-140` (`signOut`) mutates `account.tokens` before calling `save()` without using `saved(change, undo)`.

**Source** `website/src/relay.js:187-195, 257-291` · `electron/agent/tools.cjs:1552, 1555` · `electron/accounts.cjs:134-140`

**How to fix.** Validate `Origin === url.origin` (when present) in `relay.js`, close `playerWs` and send `ws-close` in the `send` catch block, merge the duplicate `power` key in `tools.cjs`, and wrap `signOut` in `saved(...)`.

**Fix verification.** Cross-origin WS upgrade to `/t/<id>/ws` returns `403`; `tools.cjs` has one merged `power` property.

---

### MVT-20261206-207 · Token carried lights drop `animation`/`speed`, dim-only SVG lights lose `coreCut`, and "Use Interior zones" copies disabled zones & stale strokes

**Low · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. `cleanCarried()` (`mapState.cjs:188-196`) strips `preset`, `animation`, and `speed`, and `lightSources()` (`997`) ignores `token.light.animation`/`speed`, so picking the Lighthouse preset on a token never animates or persists.
2. When `brightPx === 0` (shutter leak `sunb:`, night moonlight `sun:`, dim-only lights), `Lighting.tsx:116-134` emits three `<stop>` elements at `offset="0"` (`coreCut`, `coreCut`, `dimStep`), and SVG uses the last stop at `0`, replacing `coreCut` with `dimStep` across the gradient.
3. `MapEditor.tsx:1095, 1181-1188` ("Use Interior zones") does not filter `r.on !== false` and omits `strokes: []` from the mask patch, leaving prior painted FX brush strokes active.

**Source** `electron/mapState.cjs:102, 188-196, 681-690, 997` · `src/table/Lighting.tsx:108, 116-134` · `src/table/MapEditor.tsx:1095, 1181-1188`

**How to fix.** Preserve `animation`/`speed` in `cleanCarried()` and `lightSources()`; emit simplified stops when `brightStop <= 0` in `Lighting.tsx`; filter `r.on !== false` and reset `strokes: []` in `MapEditor.tsx`.

**Fix verification.** Assign Lighthouse preset to a token (sweeps and persists); inspect dim-only gradient SVG stops (single `offset="0"` at `coreCut`); click "Use Interior zones" after painting FX strokes (old strokes cleared, disabled zones skipped).

---

### MVT-20261206-208 · `inclusionMeshes` crash on undefined `accent`, `DicePreview` effect colors/motion, `decals.cjs` `replace: true` dedup, and `soundTriggers` empty monster regex

**Low · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. `src/dice/models.ts:1333` calls `accent.slice(1)` unguarded before line `1335` falls back to `accent || "#4cc8ff"`, throwing `TypeError` if `inclusion` is set without `accent`.
2. `src/dice/DicePreview.tsx:79` calls `effects.emit(lookRef.current.effect, ...)` without `sparkColors(lookRef.current)` or motion vector `v`, causing white trails and broken directional trails (`ion`, `slash`, `shuriken`, `arrows`) in the preview.
3. `electron/decals.cjs:230-242` performs SHA-1 dedup even when `replace: true`, reusing an existing filename instead of writing `<name> lit.<ext>` and breaking dice-tower lit-twin pairing.
4. `electron/soundTriggers.cjs:96-101` strips non-`[a-z ]` characters without checking for an empty result, turning numeric/non-ASCII custom monster folder names (e.g. `sfx/Monsters/300/Attack`) into a catch-all `/\b((s|es)?|es)\b/` regex that hijacks every creature's attack/death trigger.

**Source** `src/dice/models.ts:1333-1335` · `src/dice/DicePreview.tsx:79` · `electron/decals.cjs:214, 230-242` · `electron/soundTriggers.cjs:96-101`

**How to fix.** Use `(accent || "#4cc8ff").slice(1)` in `models.ts:1333`; pass `sparkColors` and delta motion in `DicePreview.tsx:79`; skip hash dedup when `replace` is true in `decals.cjs:230`; add `if (!plain) continue;` in `soundTriggers.cjs:98`.

**Fix verification.** Render a crystal die with `inclusion` and `accent: undefined` (no crash); import identical bytes as a lit twin (keeps `<name> lit.<ext>`); add `sfx/Monsters/300/Attack` (does not match unrelated monsters).

---

### MVT-20261206-209 · `ModifierBox` menu zoom offset, popout accessibility attrs, `/check` ignoring `speakAs`, and Cloud Relay `#pw=` `sessionStorage` collision

**Low · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. `ModifierBox.tsx:55` / `ChatDock.tsx:1701` open the modifier quick-value menu at raw `clientX`/`clientY` without dividing by `pageZoom()` (`cssX`/`cssY`), displacing it at non-100% browser UI scale.
2. `PopOut.tsx:93-102` mirrors `data-theme`, `colorScheme`, and `zoom` to popped-out windows, omitting `style.fontSize`, `data-reduce-motion`, and `data-color-safe` (`accessibility.ts:68-73`).
3. `chatCommands.ts:132-136` always rolls `/check`, `/save`, `/skill`, and inline action links for `mine[0]` instead of the player's currently selected `speakAs` character.
4. `SetupScreen.tsx:341` keys invite passwords in `sessionStorage` by `kraken-invite:${window.location.host}` (omitting `/t/<id>`), leaking table A's `#pw=` password into table B's join form on the same Cloud Relay host.

**Source** `src/ui/ModifierBox.tsx:55` · `src/ui/ChatDock.tsx:1701` · `src/ui/PopOut.tsx:93-102` · `src/ui/chatCommands.ts:132-136` · `src/setup/SetupScreen.tsx:341`

**How to fix.** Apply `cssX`/`cssY` in `ChatDock.tsx:1701`; sync accessibility style/data attributes in `PopOut.tsx`; resolve `mine.find(r => r.name === context.speakAs) ?? mine[0]` in `chatCommands.ts`; key `kraken-invite:` by `browserRelayOrigin || window.location.host` in `SetupScreen.tsx`.

**Fix verification.** Right-click modifier box at 90% browser zoom (menu aligns with pointer); set Text Size 130% and pop out a window (inherits size); open two relay invite links in one tab (passwords stay isolated).

---

### MVT-20261206-210 · `QuickSlots` `F13`–`F48` labels & drag listener leaks, `StoryWindow` sticky title, stale `mapHeld`, and resize stacking multi-instance windows

**Low · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. `QuickSlots.tsx:456-457` labels empty slots on pages 2–4 `F13`–`F48` instead of `F1`–`F12`; `readPage()` (`150`) reads `localStorage` without `try/catch`; `grab()` (`327-328`), `ChatDock.dragChat` (`1341-1377`), and `FloatingWindow.begin` (`478-519`) omit `pointercancel` / unmount listener cleanup.
2. `StoryWindow` (`src/books/Library.tsx:360-363`) skips `setTitle` when stepping back to `path === opened`, leaving the previous entry's title stuck.
3. `App.tsx:394-401` omits `setMapHeld("")` inside the `!session.connected` cleanup effect.
4. `FloatingWindow`'s main-window `resize` listener (`Windows.tsx:451-461`) looks up `remembered(item.kind)` (shared across all instances of a kind) instead of each window's current placement, stacking all open notes/sheets/records onto one coordinate on resize (and re-binding on every drag frame because `item` is in the dep array).

**Source** `src/ui/QuickSlots.tsx:149-152, 304-329, 456-457` · `src/ui/ChatDock.tsx:1341-1377` · `src/ui/Windows.tsx:451-461, 478-519` · `src/books/Library.tsx:360-363` · `src/App.tsx:394-401`

**How to fix.** Use `(menu.index % SLOTS_PER_PAGE) + 1`, wrap `readPage()` in `try/catch`, clean up drag listeners on `pointercancel`/unmount, update `StoryWindow` title unconditionally, call `setMapHeld("")` on disconnect, and fit `live.current.item` on resize for multi-instance window kinds.

**Fix verification.** Open two notes side by side and resize the main window (both remain separate); right-click page 2 slot 1 (shows `F1`); step Next then Back in a Story window (title updates back).

---

### MVT-20261206-211 · 5E Commit coin display, Astra Wizard negative credits, Descending Darkness max level 12, 3.5E `spelldesc` drop, and client `.kraken.json` ruleset stamp

**Low · Open · Filed 12/6/2026 (2026-12-06 19:10 PST, UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. `Wizard5e.tsx:1468` renders pre-purchase `totals[coin]` instead of `left[coin]` when `gearSpent > 0`.
2. `WizardAstra.tsx:66-68, 100, 118, 126` retains `cart` when switching Major/Minor Paths, allowing `left < 0` with Finish still enabled (failing on submit).
3. `ApplyDialog.tsx:37` and `src/rulesets/dnd5e.tsx:372` hardcode max level `20` instead of `profileFor(data).maxLevel` (`12` for Descending Darkness).
4. `electron/dnd35.cjs:149` (`hooks.drop`) checks `source.type === "feat" || source.type === "spell"`, rejecting `spelldesc` records loaded by `library35` (`24`).
5. `src/characters/characterFiles.tsx:69` calls `toKrakenFile(record)` without a ruleset argument, stamping `ruleset: "Castles & Crusades"` onto exported 5E/2E/3.5E/Traveller `.kraken.json` files.

**Source** `src/characters/Wizard5e.tsx:1468` · `src/characters/WizardAstra.tsx:66-68, 100, 118, 126` · `src/characters/ApplyDialog.tsx:37` · `src/rulesets/dnd5e.tsx:372` · `electron/dnd35.cjs:24, 149` · `src/characters/characterFiles.tsx:69`

**How to fix.** Render `gearSpent > 0 ? left : totals` in `Wizard5e.tsx:1468`; clear `cart` on Path switch or disable Finish when `left < 0` in `WizardAstra.tsx`; use `profileFor(data).maxLevel`; accept `spelldesc` in `dnd35.cjs:149`; pass `rulesetOfRecord(record.data.ruleset)?.names?.[0]` to `toKrakenFile`.

**Fix verification.** Buy gear in 5E Wizard and check Commit tab (shows remaining gold); inspect a level-12 Descending Darkness sheet (level-up button disabled); export a 5E character from the client (`ruleset` reads `"D&D 5E"`).

---

## Full project audit — Gemini 4 Neon (2026-11-28 15:55 PST, UTC-08:00)

**Auditor:** Gemini 4 Neon · **Filed:** 2026-11-28 15:55:45 PST (UTC-08:00) · **Target:** Version `0.1.0-beta.4` on local `main`, commit `1984a4385151c87e1cbf19f885e9aebd4eddf13e`.

**Scope:** Read-only full-project audit across all 376 source files: `electron/` (76 files), `shared/` (107 files), `src/` (172 files), and `studio/` (21 files). Baseline checks `npx tsc --noEmit` and `npm run coverage` both exited 0 at audit time. No application code was modified.

**63 newly logged open findings (`MVT-20261128-094` through `MVT-20261128-156`)** — **36 High**, **25 Medium**, and **2 Low**.

**Top immediate risks:**
1. **Backend hangs / security boundaries:** Infinite synchronous loop freezing the backend on 70–80 character campaign `duplicate`/`importZip` (`094`); `codeMode.cjs` VM timeout bypass hanging the backend forever (`095`); `assistant.cjs` disk-access guard bypassed on every guarded tool by passing a single-element array (`096`); unbounded zip allocation / zip-bomb DoS in `dicePacks.cjs` (`104`).
2. **Player authorization & GM-only leaks:** Players joining as `"GM"`/`"DM"` or using `build-character`/`character-import` to steal live and historical whispers (`097`, `098`); excluded players downloading player-restricted maps via `/table/image` (`099`); hidden creatures targeted and damaged via `castWithTemplate` and `target-area` (`100`); player effect permission bypass via part 0 of semicolon labels (`101`); players rolling GM-only adventure/book tables via forged `supportingtables` on a note (`102`); unidentified parcel items leaking real names in raw `"party"` sync and `sellParcel` chat (`103`).
3. **Gameplay & UI regressions:** Map Studio `cleanRegion` silently wiping all trap automation on Save to Kraken (`105`); GM private image preview wiping live table token art for all players (`110`); popped-out map weather particles disappearing and storm lightning freezing (`111`); 5E temp HP double-counted in System Shock causing instant massive-damage death (`115`); single-class Warlock Pact Magic slots never recovering on Short Rest (`117`); Cairn reaching 10 inventory slots erasing `hp.wounds` for a free full heal (`122`); Basic Fantasy wizard clamping scores on every keystroke so 10–17 cannot be typed (`129`).

"Source trace" means every line on the path was read directly in the repository at `1984a438`. "Reproduced" means the defective function was also executed directly in Node against the live module.

## Resolution — Claude (2026-11-28)

Every finding from `094` to `156` was checked against the code before anything was changed, and only the parts that turned out to be real were fixed. Each fix has a Node check wherever one could show the bug: it failed on the old code and passes now. The fixes are merged into `main` after `1984a438` and are in the build installed on 2026-11-28 at 8:53 PM.

**45 Fixed, 17 Partly fixed, 1 Not a bug.**

Checks:
- `npx tsc --noEmit`, `vite build` and `npm run coverage` pass.
- 123 of 125 Node checks pass. `check-animated-tokens` and `check-art-upload` print ok but never exit, the same as before these fixes.
- In the real app, `verify-door-sounds-ui`, `verify-image-window-ui` and `verify-session-ui` pass.
- `verify-map-share-ui` fails because the Character Selection window gets in the way. It fails the same way on `1984a438`.
- Most screen-only fixes (popped-out weather, drops on party rows and portraits, Basic Fantasy typing, party movement, 5E upcasting) are covered by code checks only. They have not been tried by hand in the app.

### Fixed: what changed

- **094** Copies and imports of a campaign with a long name are numbered within 80 characters. Before, the numbering loop never ended.
- **095** Code mode turns the code's objects into text only inside its time limit. It reads a thrown value only from a real error's own plain fields. Code waiting on a promise that can never settle stops at once instead of spinning until the limit.
- **099** A map shared with chosen players is never served to the others' picture link and no longer pulls their view. The chosen names match in any letter case.
- **102** A player's own note can no longer open one of the GM's book tables by naming it. A player who rolls a hidden table is not sent its results.
- **103** A plain unidentified item is hidden in the party record that players receive. Selling one names it by its unidentified name. `kraken_item_identify` on the parcel also sets its Identified mark. A cost with no number in it is treated as no price instead of wiping the coins.
- **104** Dice packs never trust a zip's stated sizes: a picture unpacks to 16 MB at most, and a damaged table of contents is not allocated. Zips made on Windows can be read. The pack's own `dice.json` wins over one in a subfolder.
- **105** Save to Kraken and portable imports keep a trap's or pit's automation: damage, save, effect and auto.
- **107** An FG secret door shown to the players is found on every side. A door drawn as a path in Map Studio opens as one door at the table.
- **108** A darkness light the GM keeps hidden no longer hides tokens inside it from the players.
- **110** An image opened privately in the GM's window adds its token pictures instead of wiping the live table's.
- **111** Weather in a popped-out map window runs on that window's own clock. Rain and snow no longer vanish, and storm lightning no longer sticks on.
- **113** Choosing other dice no longer leaves the old picture pack's faces or glow on the character.
- **114** Joining by a bare IPv6 address (`::1`, `2001:db8::1`) keeps the whole address. Before, its last part was cut off as if it were a port.
- **115** 5E Concentration's DC is half of the whole blow, temporary hit points included. System Shock no longer counts temporary hit points twice.
- **116** Act now gives the creature it cuts in on its end-of-turn saves. Going Back past an Act now returns its round. Ending a fight clears delays and early turns, so the first round of the next fight reaches everyone.
- **117** A 5E short rest restores Pact Magic slots for a single-class Warlock and for a Warlock with no other casting class.
- **118** An attack set to the off hand stays off-hand when the sheet is worked out again.
- **119** A level up that raises the Constitution modifier adds a hit point for every level, the new level at the new modifier. A race imported as text no longer counts its Ability Score Increase twice.
- **120** 3.5E armor or a shield set to Carried no longer gives AC, Max Dex, check penalty or spell failure.
- **121** A 2E dual-class level up raises the new class only. It gets no hit points until it passes the old class, and naming the old class is refused before any die is rolled. AC without a shield, and AC from behind, drop the shield's magic. AC from behind keeps a Dexterity penalty.
- **122** A full Cairn inventory keeps the HP already lost, and dropping an item no longer heals. A relic with no uses left cannot be used.
- **124** Forged coin spent on downtime rolls is checked before anything is spent. An asset's extra coin for quality is now charged. A recovery with a missing healer no longer spends the crew's rep first.
- **125** Fate counts an aspect's free invokes by the aspect itself. Attacking a target that is already out is refused before any invoke is paid.
- **126** Burning Ironsworn momentum reads the current momentum. It is refused when the momentum is no longer positive or would not improve the roll.
- **127** A roll or action dropped on a party row or a sheet's portrait reaches that character's tracker entry. Party rows and buff bars set the attacker before the action rolls.
- **128** Action links without a `d` (`[[/save wis 13]]`) become chips. A plain-text note's rolls are chips too. Links open with the note's current state.
- **129** Basic Fantasy wizard scores can be typed. They are held to 3–18 only when the box is left or Enter is pressed.
- **130** The agent server answers a malformed address with 400 instead of crashing. A failing book map or wizard picture gets an answer instead of hanging. NAT-PMP never closes its socket twice.
- **131** Doors on a map that not all players can see are heard and read only by the GM and the players chosen for that map. Tokens on such a map, and a secret roll made as a creature, no longer open that creature's art to players.
- **132** A banned name is checked as it will actually appear: cut to 24 characters, or Player when blank. A kicked or banned seat leaves the table at once and is cut off if its connection does not close.
- **133** The GM's own window is never kept out by a full table or by wrong passwords tried from this PC. A seated player reconnecting to a full table can take their seat back.
- **136** Renaming or removing a layer group carries its paint and FX with it.
- **137** On a gridless map, elevation makes a distance longer, never shorter than the flat distance.
- **138** UVTT object outlines (pillars, boulders) are closed walls. Foundry pictures whose paths are written as web addresses or in another letter case are found.
- **142** `r=` and `rr=` reroll that face alone. Exploding dice are refused only when every face would explode. `ms<` margins are now the right way round. The modifier stack keeps a die's own drop, min and max. `NdS*M` keeps its multiplier.
- **144** Harptos holidays keep their months in every year. The day of the week is counted 400 years at a time, so a huge year no longer stalls the host and years before 0 come out right. Years are held within a million either side of 0.
- **145** An effect that an immune creature does not take is no longer announced as applied, and its GM-only label is not shown. Clocks find a rival or linked clock by its full name and cannot lock themselves.
- **146** Note keys no longer collide after a deletion. A sale with a cost of bare punctuation no longer wipes the coins. The size cap on a player's data now covers merged patches for a player's notes; a player's large character sheet still saves.
- **147** Refreshing a character from a book-defined game uses that game's rules. The party group check rolls by each game's own rules and keeps the chosen members. A moved book pack is found in its new folder. A module naming its ruleset `..` stays inside Packs. A re-downloaded art pack is read fresh. Greatswords, hand axes and hobgoblins get their own sounds.
- **149** A track fading out no longer skips the next track, and faded tracks release their audio. A placed sound changed while loading plays the new sound.
- **150** Leaving a table clears everything the next table will not send again, including caches and settings that had not been sent yet. A dice picture that failed is fetched again. A typed roll goes to the current table.
- **153** A spent upcast slot falls back to the lowest slot, and a casting block with no ability no longer breaks the page. An NPC's damage after a save (a bite's poison) does its own damage. Cancelling the character wizard just closes it. The Cairn group roll sends the save it shows.
- **154** Forged trauma and Ironsworn Delve theme/domain send what their lists show. The level up's +2 cannot go past 20. A link dropped on a book page still opens after the page is locked.
- **155** Use mask works for a mask painted with the brush alone. Resetting the grid also resets an unlinked cell height. The image window releases its pictures when it closes, when it puts its image in play, when the table is left and when the app closes.
- **156** A note dropped on the Message of the Day gives its words, not its markup. Quick slots keep their labels. `/rollon` reads `-c`, `-d` and `-hide` in any order. The tower and dice-hold boxes wait for an input method to finish (CJK).

### Partly fixed: what was fixed, what was not, and why

- **096** *Fixed:* the DM assistant's disk guard now counts a path given as a list or object. It covers decal and tower imports and Map Studio's folders, and it refuses a disk path after a record's `@`. *Not fixed:* the newly guarded tools still don't call `requireActiveBook`, and a relative name after `@` still reaches `fs.existsSync`. *Why:* the guard already stops these calls from touching the disk. The leftovers only matter if a tool forgets to check, so they were left for a smaller follow-up.
- **097** *Fixed:* a player cannot join as GM, DM, any other name the table keeps, or the seated GM's name. *Not fixed:* `accounts.create` still accepts reserved names, and the GM's name is free while no GM is seated. *Why:* such an account can no longer join under that name, so it cannot steal whispers. Blocking names when accounts are created would also refuse GMs' existing accounts.
- **098** *Fixed:* a character the host builds or imports for a player, including a Traveller lifepath, keeps the player's limits: no reserved or other character's name, and the player's record quota. *Not fixed:* there is still no size limit on built or imported sheets, and whispers are still matched by name when they are read. *Why:* now that the name guards hold, matching by name cannot reach another player's whispers. A size limit would refuse large legitimate FG imports and needs a chosen number.
- **100** *Fixed:* players cannot target a hidden creature by hand or with an area. Effects, Turn Undead lines and Castles & Crusades cast lines about a hidden creature go to the GM only. An unidentified creature is named by its unidentified name. *Not fixed:* `castWithTemplate` still hits a hidden creature inside the area. *Why:* the area really covers it, so the spell should affect it. Nothing shown to the players names it.
- **101** *Fixed:* a player held to lights and conditions can no longer slip a bonus in front of a light (`ATK: 100; LIGHT: 20/40`), and an effect named after a condition is not treated as a plain light. *Not fixed:* a custom light typed in by hand still skips torch and oil bookkeeping. *Why:* a typed light may be a spell, such as Light or Produce Flame, which burns no fuel. The GM agreed to keep it this way.
- **106** *Fixed:* a walk round a wall longer than 31 squares reaches the drop point, and a waypoint drag that walks round a wall is undone as one move. *Not fixed:* the GM's drag still walks round walls, and the move log's 40 entries limit how far a long walk can be undone. *Why:* routing the GM round walls is intended (a code comment and `check-move-route` say so). Raising the log limit costs memory on every token and was not asked for.
- **109** *Fixed:* Darkness lights stay darkness both ways. Regions removed at the table stay removed. The table's weather no longer resets Map Studio's, and its weather edits are kept. A teleport to another scene tells the GM. *Not fixed:* maps saved before this fix keep the old region behaviour until they are saved once more. *Why:* the stored data is fixed on the next save. Rewriting every saved map at load time is risky for little gain. The cross-scene teleport claim was not a bug: it round-trips unchanged (`check-studio-bridge`).
- **123** *Fixed:* only the GM can force a Basic Fantasy character past the book's rules or start a Forged crew over. Ironsworn experience spent and legacy clears are the GM's to set. *Not fixed:* Forged crew XP, cohort and engagement, and Fate's and Apeira Astra's owner-editable fields stay editable by players. *Why:* those games let players keep those sheets themselves, so this is by design. A Fate compel offer from the GM would be a new feature.
- **134** *Fixed:* stopping the table cuts a connection that never answers instead of waiting 40 seconds on it. Accounts change in memory only after they are saved. Hosting stopped while it was opening leaves no router port or Find a game listing behind. *Also fixed, after the GM's call:* a new password or a removed account now takes that player's seat off the table at once, with a message saying why (`scripts/check-gm-calls.mjs`). Nothing in 134 is left open.
- **135** *Fixed:* the private image window no longer shows the vision preview. The folder button opens only Kraken's own folders. A window restored from an unplugged screen is no larger than the main window. *Not fixed:* `window-state.json` is not written atomically. *Why:* the "startup clobber" was not a bug, because the maximize event writes the right state just after startup. An atomic write only protects against a crash in the middle of writing.
- **139** *Fixed:* an agent's door on a closed room's last side cuts the wall. Resizing or rotating a wall moves its line of sight with the art. Light and play-test shapes follow a wall's kind, flags and corners. *Not fixed:* a door lined up on a closed wall's corner (`points.length === 4`). *Why:* it is a rare layout, and changing the corner handling risks the doors that work now.
- **140** *Fixed:* one-shot effects are now used up by 5E spell attacks and saves, concentration saves, and the attacks, damage and saves of 3.5E, 2E, Basic Fantasy, Apeira Astra and Castles & Crusades. *Not fixed:* `usedNow` stays module-wide, and `shipAttack` is not covered. *Why:* effect ids are unique, so a module-wide list cannot mix effects up. Ship attacks have no one-shot effects yet.
- **141** *Fixed:* ×0 on a heal takes the healing back as wounds without damage's hooks (concentration, waking, System Shock). Taking damage back returns the temporary hit points it took. Healing taken back stops at the creature's hit points. *Not fixed:* the save-for-half "double halving". *Why:* not a bug. That is how the card's buttons are meant to work (`check-cards`).
- **143** *Fixed:* a full attack draws its shots from the next stack when the first runs out. Rations are eaten only for the midnights the time actually crossed, so a date set by hand eats nothing. A rest ends effects set to end on it, even on tokens outside the fight. *Not fixed:* changing to a calendar with lower years can leave `fedDay` ahead, and a volley short of arrows still returns ok. *Why:* the multiclass Hit Dice and hunger-before-feeding claims were not bugs. The two leftovers are rare edge cases and were left for a follow-up.
- **148** *Fixed:* the 5E FG import keeps temporary hit points, failed death saves and a skill's misc bonus. 3.5E: languages can be taken in the wizard, a built character gets at least 1 HP a level, and the experience for a level up counts a level adjustment. 2E: an abjurer starts with a wizard's gold, and high-level wizards and priests can pick their top spells. Ironsworn tick-only marks no longer add a whole mark too. *Not fixed:* Castles & Crusades `siege.cjs` and the pack-game `fromPregen` and `levelUp` parts. *Why:* those files hold another session's uncommitted work and were not touched. The Forged XP "overflow" is the SRD's own rule. The cleric and druid spells-per-day table was checked against the SRD and is correct.
- **151** *Fixed:* face inlay shapes and gem places are made once and shared, so rolling designed dice no longer piles up graphics memory. Lighting and the shadow catcher are released when the dice close. *Not fixed:* the lighting is still made once per dice layer. *Why:* that is a single cost per layer, not a leak.
- **152** *Fixed:* with party movement on, a player moves the party's tokens with the arrow keys, a Shift+drag box and a group drag. A recent game on the Home screen is joined where it is hosted now. *Not fixed:* pages served over HTTPS still use `ws://` and `http://`. *Why:* running a table behind an HTTPS proxy is not something Maelstrom offers yet. Supporting it is a feature decision, not a fix.

### 1.0 pass (2026-12-03/04): every leftover settled

- **096 Fixed:** a relative name after a record's `@` (`@..`, `@.hidden`) counts as a disk path too (`check-security-fixes`).
- **097 Fixed:** no account is made under the table's own names (GM, DM, Combat...); accounts made before keep theirs (`check-security-fixes`).
- **098 Fixed:** a player's character file is held to 4 MB (the GM's are not); whispers are matched by name, safe now that names are guarded (`check-security-fixes`).
- **100 Not a bug:** an area spell does affect a hidden creature inside its area, as the rules say; nothing shown to the players names it.
- **101 Not a bug:** a typed-in light burns no fuel (a spell may be Light or Produce Flame); agreed with the GM.
- **106 Fixed:** a token's move log keeps 200 steps (was 40), so a long walk round walls undoes in one go; the GM's drag walking round walls is intended (`check-move-route`).
- **109 Fixed going forward:** every map is corrected on its next save from Map Studio; rewriting old saved maps when they load is not done, because a project older than the table's regions could lose its own.
- **123 By design:** Forged's crew sheet and Fate's and Apeira Astra's owner-editable fields are the players' to keep in those games.
- **134, 135, 152 Fixed:** nothing left (152: the session uses `wss://` and `https://` when the page is served over HTTPS).
- **139 Kept:** a door lined up on a closed wall's corner is a rare layout; changing how corners are cut risks the doors that work.
- **140, 141, 151 Not bugs:** effect ids are unique (a module-wide list cannot mix them up) and ship attacks have no one-shot effects; the card's save-for-half is as designed (`check-cards`); the dice lighting is one cost per layer, not a leak.
- **143 Fixed:** a volley short of arrows says so in chat (`check-bookkeeping`); a last-fed day more than a year ahead (another calendar) is reset, and a smaller jump back is left on purpose so setting the date back never feeds everyone twice.
- **148:** C&C's and the pack-game parts stay with the session working on those files (its changes are not committed).
- New, found while testing for 1.0 and fixed: saves threw on any effect (`effectParts`, since 5c51e879); the GM's party sheet got the players' parcel; the table's state waited on 3D dice without a limit; the FG converter read a list's `<public />` flag as a record (BUGLIST 22); the map state's module load clash; Map Studio not adopting a picture as the campaign's map; the Players window's password note vanishing; three per-person settings wiped by the GM's app.

### Not a bug

- **112** Placed map sounds do start on join. `sendMaps` runs on the next tick, so `ok` reaches the player before `map`; a join test saw `ok, record, party, map`.

### Decisions for the GM (settled 2026-11-28)

- **Corrected sounds for existing campaigns (147):** done without raising `TRIGGERS_VERSION`. A one-time fix (`mendTriggers` in `electron/soundCatalog.cjs`) changes only the axe and goblin triggers that still have the old default words, and moves each greatsword trigger in front of its sword trigger while that one is untouched. Triggers the GM edited are kept as they are. The campaign is saved as mended, so the fix runs once.
- **A browser on the GM's PC joining under the GM's name (097, 133):** stays blocked without the host token. To test from a second browser, join under any player name.
- **Typed-in lights and fuel (101):** they stay fuel-free (see 101 above).
- **Password reset and account removal (134):** the seat is now cut automatically (see 134 above).

| ID | Priority | Area | Finding | Evidence | Status |
|---|---|---|---|---|---|
| MVT-20261128-094 | High | Campaigns | Infinite synchronous loop hangs backend on `duplicate`/`importZip` with 70–80 char campaign names | Source trace | Fixed |
| MVT-20261128-095 | High | Agent / Code Mode | `codeMode.cjs` VM timeout bypass via host-side `String()`/`JSON.parse()` hangs backend permanently (plus deadlocked-promise CPU spin) | Source trace | Fixed |
| MVT-20261128-096 | High | Assistant Security | `assistant.cjs` disk guard (`touchesDisk`) bypassed by non-string array args on all guarded tools and omits 6 disk-touching tools | Source trace | Partly fixed |
| MVT-20261128-097 | High | Auth / Chat | Players can join as `"GM"`/`"DM"` (or the GM's seated name) and steal all whispers to the GM | Source trace | Partly fixed |
| MVT-20261128-098 | High | Auth / Chat | `build-character`/`character-import` spoofed DM seat bypasses name/quota guards and lets players intercept live & historical whispers | Source trace | Partly fixed |
| MVT-20261128-099 | High | Maps / Security | Unshared / player-restricted map images (`sharedTo`) can be downloaded by excluded players on `GET /table/image` | Source trace | Fixed |
| MVT-20261128-100 | High | Combat / Security | Hidden creatures can be targeted, attacked, and leaked via `castWithTemplate`, `targetArea`, `target`, `turnUndead*`, damage/cast chat, and `viewFor` | Source trace | Partly fixed |
| MVT-20261128-101 | High | Effects / Security | Player effect permission bypass via part 0 of semicolon-delimited labels (`"ATK: 100; LIGHT: 20/40"`) and custom lights bypassing bookkeeping | Source trace | Partly fixed |
| MVT-20261128-102 | High | Content / Security | Players can roll any active GM-only book/adventure random table via forged `supportingtables` on a note, and `hiderollresults` leaks in `op-result` | Source trace | Fixed |
| MVT-20261128-103 | High | Party / Privacy | Unidentified parcel items leak true names in raw `"party"` sync and `sellParcel()` chat, and `identify()` desyncs from `identifyParcel()` | Source trace | Fixed |
| MVT-20261128-104 | High | Dice Packs | Unbounded zip allocations / zip-bomb DoS, Windows backslash zip entries fail, and subfolder `dice.json` shadows root | Source trace | Fixed |
| MVT-20261128-105 | High | Map Studio | `cleanRegion` silently strips all trap automation (`region.trap`) on Save to Kraken and portable `.kraken.zip` import | Source trace | Fixed |
| MVT-20261128-106 | High | Map Engine | `move()`/`moveVia()` detours GM & non-LOS drags around walls, truncates routes >31 squares, and breaks `dragNow` undo grouping | Source trace | Partly fixed |
| MVT-20261128-107 | High | Map / Doors | `setFound()` ignores `doorGroup(wall)` (breaking FG secret doors), and Map Studio `krakenWalls()` splits multi-segment doors without a `group` | Source trace | Fixed |
| MVT-20261128-108 | High | Map / Vision | `darknessSources()` leaks hidden magical darkness zones into server-side player token visibility | Source trace | Fixed |
| MVT-20261128-109 | High | Map Studio Bridge | Bridge converts Darkness (`inverse`) lights into bright lights, resurrects deleted regions, corrupts cross-scene teleports, and breaks FX sync | Source trace | Partly fixed |
| MVT-20261128-110 | High | Frontend Session | Private image preview (`publish(..., { prep: true })`) wipes live table token artwork for all players | Source trace | Fixed |
| MVT-20261128-111 | High | Map UI / Pop-Out | `Weather` animation vanishes particles and freezes storm lightning in popped-out map windows (cross-window clock mismatch) | Source trace | Fixed |
| MVT-20261128-112 | High | Frontend Audio | Placed map sounds never start on initial join/reconnect (`"map"` arrives before `sound.setSource`, `"ok"` ignores `msg.map.sounds`) | Source trace | Not a bug |
| MVT-20261128-113 | High | Dice UI | Switching a character's dice off a picture pack permanently strands `texture`/`glowTexture` on the character record | Source trace | Fixed |
| MVT-20261128-114 | High | Networking UI | `cleanAddress()` corrupts unbracketed IPv6 addresses ending in decimal digits (`::1`, `2001:db8::1`) | Source trace | Fixed |
| MVT-20261128-115 | High | Combat (5E) | 5E Temporary HP under-computes Concentration DC and double-counts temp HP in `systemShock`, causing instant massive-damage death | Source trace | Fixed |
| MVT-20261128-116 | High | Combat Tracker | Delay / Act Now leaves stale `delayed`/`actedRound` across combats & undo, skipping future turns and interrupted end-of-turn saves | Source trace | Fixed |
| MVT-20261128-117 | High | Ruleset (5E) | Single-class Warlock (and Warlock/non-caster multiclass) Pact Magic slots never recover on Short Rest | Source trace | Fixed |
| MVT-20261128-118 | High | Ruleset (5E) | Off-hand (`hands = 3`) weapon mode is dropped by `weaponAttack()` and reverts to 1-hand on the next sheet edit | Reproduced | Fixed |
| MVT-20261128-119 | High | Ruleset (5E) | Level-up Constitution ASI omits retroactive HP & uses old CON mod; imported 2014 races double-count Ability Score Increase | Source trace | Fixed |
| MVT-20261128-120 | High | Ruleset (3.5E) | Unequipped (`carried: 1`) armor and shields in pack still apply full AC, Max Dex, ACP, and Arcane Spell Failure | Reproduced | Fixed |
| MVT-20261128-121 | High | Ruleset (AD&D 2E) | Dual-class `levelUp()` strips `active: false` & levels inactive class; `armorClass()` leaks magic shields into `shieldless`/`rear` AC & rewards bad DEX from behind | Reproduced | Fixed |
| MVT-20261128-122 | High | Ruleset (Cairn) | Reaching 10 inventory slots permanently erases `hp.wounds` (free full heal even while Deprived), and relic `cast` allows negative `uses` | Reproduced | Fixed |
| MVT-20261128-123 | High | Ruleset Auth | Players bypass GM gates in Basic Fantasy (`spec.force`), Forged (`crew-xp`/`crew-build`/`engagement`/`cohort`), Fate (`compel`/`refresh`/`milestone`/`editFate`), Ironsworn (`expspent`/`legacy.*.cleared`), and Apeira Astra (`editAstra`) | Source trace | Partly fixed |
| MVT-20261128-124 | High | Ruleset (Forged) | Unchecked `coin` on `project`/`acquire`/`reduce-heat`, uncharged `extraCoin` on `acquire`, and `recover` burning crew `rep` before validation | Source trace | Fixed |
| MVT-20261128-125 | High | Ruleset (Fate) | `payInvokes` compares freshly allocated aspect objects by reference (`used === scene`, residual of `086`), and `fateCombat.attack` burns points before checking `skips(target)` | Source trace | Fixed |
| MVT-20261128-126 | High | Ruleset (Ironsworn) | `resolveRoll` burns momentum using stale `burnOutcome` without re-validating live `data.momentum` | Source trace | Fixed |
| MVT-20261128-127 | High | Frontend Drops | Creature drops (`ROLL_DRAG`/`ACTION_DRAG`) fail on Party Sheet rows, Character portraits, and Sheet BuffBars | Source trace | Fixed |
| MVT-20261128-128 | High | Chat / Books UI | Inline action links (`[[/check]]`, `[[/save]]`, `[[/skill]]`) silently skipped without the letter `d`, and `FormattedText` freezes stale `onOpen`/`onLink` closures | Source trace | Fixed |
| MVT-20261128-129 | High | Wizard UI (BFRPG) | Basic Fantasy Wizard clamps ability scores to `[3, 18]` on every keystroke, making two-digit scores (10–17) impossible to type | Source trace | Fixed |
| MVT-20261128-130 | Medium | Networking / Stability | Pre-auth uncaught `new URL()` crash in `mcpServer.cjs`, unhandled HTTP rejections on `/table/fg-maps` & `/wizard-art`, and NAT-PMP double `socket.close()` | Source trace | Fixed |
| MVT-20261128-131 | Medium | Privacy / Doors | Hidden-map and secret-roll art leak on `/table/record-art`, and door emotes/sounds broadcast to players on held-back/restricted maps | Source trace | Fixed |
| MVT-20261128-132 | Medium | Auth / Moderation | Name-ban bypass via >24-char truncation or empty name, and kicked/banned sockets remain active during close handshake | Source trace | Fixed |
| MVT-20261128-133 | Medium | Auth / Reconnect | GM and reconnecting accounts locked out of full table (`MAX_CLIENTS`), loopback rate-limit locks out GM, and table-password joins never clear `misses` | Source trace | Fixed |
| MVT-20261128-134 | Medium | Host Lifecycle | Stopping host during `start-host` awaits leaks UPnP port & lobby listing; `table.stop()` hangs on stalled sockets skipping quit cleanup; `accounts.cjs` mutates memory before `save()` | Source trace | Partly fixed |
| MVT-20261128-135 | Medium | Recent Features | `window-state.json` startup clobber & unclamped bounds; Vision Preview stuck on in private image window; `kraken-folder` accepts unvalidated `kind` | Source trace | Partly fixed |
| MVT-20261128-136 | Medium | Map Groups | `updateGroup()`/`removeGroup()` orphan drawing & FX group references, leaking GM-only drawings and FX to players | Source trace | Fixed |
| MVT-20261128-137 | Medium | Map Geometry | `gridDistance3()` ignores gridless mode (`grid.type === 0`), shrinking 3D distance below 2D distance when elevation is added | Reproduced | Fixed |
| MVT-20261128-138 | Medium | Importers | `uvttBundle()` drops closing edge of `objects_line_of_sight` polygons; `loadBundle()` drops Foundry assets with percent-encoded or case-mismatched paths | Source trace | Fixed |
| MVT-20261128-139 | Medium | Map Studio Editor | `agent.js:door` fails to cut closing segment of closed walls; `beta2.js` corrupts grouped Wall-tool LOS with `NaN`; `play.js:keyOfWalls()` caches stale vision/light polygons | Source trace | Partly fixed |
| MVT-20261128-140 | Medium | Combat Effects | One-shot effects (`apply: "roll"\|"once"\|"action"`) never expire on spells, concentration checks, or non-5E rolls and leak via module-global `usedNow` | Source trace | Partly fixed |
| MVT-20261128-141 | Medium | Combat Cards | Damage card overrides lose Temporary HP on `×0`, fire damage hooks when undoing a Heal card, and double-halve save-for-half damage | Source trace | Partly fixed |
| MVT-20261128-142 | Medium | Dice & Modifiers | `r=`/`rr=` corrupts `=` to `<=`, `!<=0` false infinite-explode error, `ms<=` inverts roll-under margins, `withDie` breaks `dl`/`dh`, and modifier stack breaks `NdS*M` | Reproduced | Fixed |
| MVT-20261128-143 | Medium | Bookkeeping / Rest | Multiclass Hit Dice pools (`packages.*.hdused`) never recover on Long Rest; Long Rest checks hunger before feeding; `endEffects` ignores `effect.ends` on tokens; manual `calendar.set` still triggers false ration burn (residual of `049`); multi-shot attacks under-spend ammo | Source trace | Partly fixed |
| MVT-20261128-144 | Medium | Calendar | Harptos holidays shift by a month or disappear across leap years (`Shieldmeet`), and `weekday()` O(year) loop hangs on large years / breaks below year 0 | Reproduced | Fixed |
| MVT-20261128-145 | Medium | Effects / Clocks | Effects on immune creatures falsely announce success & leak `gmOnly` labels; Clocks truncate `rival`/`after` names at 20 chars & allow self-locking | Source trace | Fixed |
| MVT-20261128-146 | Medium | Content / Party / Records | `content.cjs` `nextKey()` collides after deletion; `party.cjs` `sellParcel()` cost regex matches bare punctuation wiping coins via `NaN -> null`; `records.cjs` `MAX_PLAYER_DATA` bypassed via incremental merge patches | Source trace | Fixed |
| MVT-20261128-147 | Medium | Agent Tools / Stores | `kraken_character_refresh` corrupts PackGame sheets; `kraken_party_group_check` drops `members` & misroutes 5E checks; `books.cjs` stale move cache & `id` collisions; `packs.cjs` `gameFolder()` allows `".."` escape; `artPacks.cjs` stale zip offsets; `soundCatalog.cjs` shadows Greatsword/Thrown/Hobgoblin & emits phantom `sfx/Doors` | Source trace | Fixed |
| MVT-20261128-148 | Medium | Ruleset Calculations | 5E FG import drops temp HP & death save failures; 3.5E language deadlock, wrong `DIVINE` slots & LA level-up; C&C container sync & package art dead code; 2E Abjurer wealth & Lv16–20 spells; Forged `markXp` overflow loss; Ironsworn `track-mark` double-mark; PackGame `fromPregen`/`levelUp` HP bugs | Reproduced (partial) | Partly fixed |
| MVT-20261128-149 | Medium | Frontend Audio | `soundEngine.ts` fade-out listeners trigger spurious music skips, leak Web Audio nodes, and `startPlaced` races on rapid updates | Source trace | Fixed |
| MVT-20261128-150 | Medium | Frontend Session | Stale per-table state, `accountUi` sync queue, and failed asset caches leak across disconnect/campaign switches; manual dice `roll()`/`siegeCheck()` capture stale WebSockets | Source trace | Fixed |
| MVT-20261128-151 | Medium | 3D Dice GPU | Per-roll GPU memory leak in 3D dice (`insetFaceGeometry`, `InstancedMesh`, and `PMREMGenerator` render targets never disposed) | Source trace | Partly fixed |
| MVT-20261128-152 | Medium | Map & Lobby UI | Vision preview (`gmSeat`) and party movement broken for arrow keys, Shift+drag box select, and multi-token drag; Home recent games skip lobby resolution; HTTPS pages hardcode `ws://`/`http://` | Source trace | Partly fixed |
| MVT-20261128-153 | Medium | Sheets & Combat UI | 5E Spells tab traps spent upcast slot & crashes on empty `casting.stat`; NPC secondary damage clauses re-roll primary weapon damage; cancelling Character Wizard opens an unrelated character; Party Sheet group roll sends stale `kind: "check"` in Cairn | Source trace | Fixed |
| MVT-20261128-154 | Medium | Ruleset & Book UI | Desynced `<select>` blocks 2nd Trauma (Forged), breaks Delve after module activation (Ironsworn), bypasses 20-cap on Level-Up ASI mode switch; Kraken links dropped in unlocked book pages become dead spans when locked | Source trace | Fixed |
| MVT-20261128-155 | Low | Map Editor / Image UI | FX "Use mask" checkbox disabled for brush-only masks; Grid reset leaves `sizeY`; `App.tsx` leaks `prepUrls` blob URLs | Source trace | Fixed |
| MVT-20261128-156 | Low | Chat / MOTD / IME | MOTD note drop leaks raw FG XML; QuickSlots drop dice labels/tags; `/rollon` flag parsing swallows `-c` into `-d` and truncates hyphenated names; missing CJK `isComposing` guards in `ChatDock` and `Settings` | Source trace | Fixed |

---

### MVT-20261128-094 · Infinite synchronous loop hangs backend on `duplicate` / `importZip` with 70–80 char campaign names

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** `create` and `rename` allow campaign names up to 80 characters. In `duplicate` (`campaigns.cjs:224–225`), the fallback loop computes ``name = `${found.name} (copy ${n})`.slice(0, 80)`` — truncating *after* appending the counter suffix. When `found.name.length >= 74` (on the 1st copy, or `>= 73` on the 2nd copy), the `n` suffix is sliced off completely, so every iteration produces the exact same 80-character string and `campaigns.some(...)` remains `true` forever. This executes a synchronous infinite loop that freezes the entire Electron backend process (halting the table server, autosaves, and all IPC). `importZip` (`campaigns.cjs:288–290`) has the identical flaw: `base` can be 70 chars and `" (imported)"` is 11 chars (`70 + 11 = 81`), so importing a 70-char campaign `.zip` twice loops forever.

**Source** `electron/campaigns.cjs:221–226, 288–290`

**How to fix.** Truncate the base name to leave room for the suffix before concatenating:
```js
const suffix = ` (copy ${n})`;
name = `${found.name.slice(0, 80 - suffix.length).trimEnd()}${suffix}`;
```
Apply the same pattern to `importZip` lines 289–290.

**Fix verification.** Duplicate an 80-character campaign twice and import a 70-character campaign `.zip` twice: all finish immediately with distinct names `<= 80` characters.

---

### MVT-20261128-095 · `codeMode.cjs` VM timeout bypass hangs backend permanently (plus deadlocked-promise CPU spin)

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** `codeMode.cjs` runs untrusted JS inside `vm.runInContext(source, context, { timeout: SLICE_MS })` (5 s per slice). However, `pump()` and `logsNow()` read mutable VM globals (`__queue`, `__logs`, `JSON.stringify`) and coerce the returned VM object on the **host** outside `vm.runInContext`: `String(requests)` (`codeMode.cjs:100`) and `JSON.parse(run("JSON.stringify(__logs)"))` (`codeMode.cjs:83, 124, 129`). If user code overwrites `globalThis.__queue` or `JSON.stringify` to return an object with `[Symbol.toPrimitive]() { while (true) {} }`, `run(...)` finishes immediately and host-side `String(requests)` executes the infinite loop **with no VM timeout**, hanging the Electron backend forever. Separately, at lines 133–134, `await new Promise(() => {})` has `inFlight.size === 0 && !answered.length`, causing `pump()` to busy-spin `setImmediate` at 100% CPU for the entire 120–600 s timeout despite the VM having no timers or I/O that could ever resolve the promise.

**Source** `electron/agent/codeMode.cjs:69–70, 81–87, 99–100, 121–135`

**How to fix.** Hide `__queue`, `__logs`, `__result`, `__settle`, `JSON.stringify`, `Array.prototype.splice`, and `Array.prototype.join` in closure-scoped constants inside the prelude before user code runs, and require `typeof value === "string"` before calling `String(...)` or `JSON.parse(...)` on the host. In `pump()`, abort immediately with an unsettled-promise error whenever `inFlight.size === 0 && !answered.length && typeof result !== "string"` after draining `__queue`.

**Fix verification.** Run both the `[Symbol.toPrimitive]` override and `await new Promise(() => {})` through `runCode`: both fail cleanly in under 50 ms without hanging or spinning CPU.

---

### MVT-20261128-096 · `assistant.cjs` disk-access guard bypassed by non-string array args and omits 6 disk-touching tools

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** The in-app DM assistant reads player-authored chat/notes, so `touchesDisk(name, input)` (`assistant.cjs:64–78`) is meant to prevent prompt-injected disk reads/writes. Two flaws defeat it:
1. **Type-confusion bypass on every tool in `DISK_ARGS`:** Lines 75–76 check `typeof input?.[key] === "string"` (and `typeof input?.module === "string"`), while neither `assistant.cjs` nor `tools.cjs` validates against `inputSchema`, and every guarded tool coerces via `String(args.path)`. Passing `path: ["C:\\Users\\GM\\secret.txt"]` has `typeof === "object"`, bypassing `touchesDisk` while `String(...)` resolves to `"C:\\Users\\GM\\secret.txt"`.
2. **Omitted disk-touching tools (plain strings work):** `kraken_decal` (`action: "import"`, `tools.cjs:1815–1820`) and `kraken_tower` (`action: "import"`, `tools.cjs:1844–1849`) read arbitrary images (<30 MB) from disk and broadcast them to all players; `kraken_studio` (`action: "settings"`, `tools.cjs:2569–2577`) scans arbitrary disk folders; and `kraken_story` (`copy`), `kraken_table` (`roll`), and `kraken_encounter` (`generate`) pass `library.moduleOf(String(args.path))` directly to `fgModule.resolveModule()` (`fgModule.cjs:172`, `fs.existsSync(given)`) without `requireActiveBook` and without `touchesDisk` checking `@<disk-path>` in `input.path`.

**Source** `electron/assistant.cjs:64–78, 213–216` · `electron/agent/tools.cjs:1815–1820, 1844–1849, 2569–2577` · `electron/content.cjs:114–120, 180–186, 389–392` · `electron/importers/fgModule.cjs:170–175`

**How to fix.** In `touchesDisk`, treat any non-nullish value (`input?.[key] != null && String(input[key]).trim() !== ""`) as touching disk (and reject non-strings on path/module arguments in `tools.cjs`). Add `kraken_decal: ["path"]`, `kraken_tower: ["path"]`, and `kraken_studio: ["dungeondraftFolders", "packFolders"]` to `DISK_ARGS`; block `@<module>` suffixes containing path separators/leading dots in `input.path`; and enforce `table.requireActiveBook` in `content.cjs:117, 184, 390`.

**Fix verification.** Call `touchesDisk` with `kraken_character_export` + `path: ["C:\\a.json"]`, `kraken_decal` + `path: "C:\\a.png"`, and `kraken_table` + `path: "tables.t1@C:\\x.mod"`: all are refused.

---

### MVT-20261128-097 · Players can join as `"GM"` / `"DM"` (or the GM's seated name) and steal all whispers to the GM

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** During WebSocket `join`, `tableServer.cjs:2977` only rejects player names starting with `@`, and line 2991 only checks name collisions against `seat.role === "player"`. It never rejects `RESERVED_NAMES` (`"gm"`, `"dm"`, `"agent"`, `"combat"`, `"map"`, `"table"`, `"maelstrom"`, `"calendar"`) or the GM's own seated name (`seat.role === "dm"`). Because `seesLine` (`tableServer.cjs:1592`) matches any whisper where `sameName(name, client.name)` is true, a player who joins with `name: "GM"` (or `"DM"`, or the GM's custom `gmName`) immediately receives every historical `/w GM` whisper in the join chat log and every future live `/w GM` whisper, and can also register `"GM"` as a persistent account in `accounts.cjs`.

**Source** `electron/tableServer.cjs:1585–1593, 2973–2991` · `electron/accounts.cjs:93–106`

**How to fix.** Reject player names starting with `@`, names in `RESERVED_NAMES`, and any name matching a seated `dm` client (case-insensitively) on both `tableServer.cjs` `join` (after line 2975) and `accounts.cjs:94` (`create`).

**Fix verification.** Attempt to join or register a player account named `"GM"`, `"dm"`, or the GM's display name: all are refused before seating.

---

### MVT-20261128-098 · `build-character` / `character-import` spoofed DM seat bypasses name/quota guards and lets players intercept whispers

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** All 12 ruleset branches of `build-character` (`tableServer.cjs:3402–3540`) and `character-import` (`tableServer.cjs:3554`) pass a synthetic DM seat `{ role: "dm", name: client.name }` when creating a player's character. In `records.create` (`records.cjs:261–265, 300–310`), `seat.role === "dm"` bypasses `playerNameFree` (duplicate character name and `RESERVED_NAMES` checks), `MAX_PLAYER_RECORDS` (300), and `MAX_PLAYER_DATA` (256 KB). Meanwhile, `seesLine` (`tableServer.cjs:1592`) delivers any whisper whose recipient is not currently seated to **any** player owning a character with that name. A player can therefore import or build a character with the same name as another online player's character (e.g. `"Gandalf"`) and receive every live and historical whisper addressed to `"Gandalf"`, or create/rename a character to an offline player's seat name (`playerNameFree` does not check seat/account names) and read their historical whispers on reconnect.

**Source** `electron/tableServer.cjs:1585–1593, 3402–3554` · `electron/records.cjs:261–265, 300–310`

**How to fix.** Enforce `playerNameFree` (extended to reject existing seat/account names and `RESERVED_NAMES`), `MAX_PLAYER_RECORDS`, and `MAX_PLAYER_DATA` for player-initiated `build-character`/`character-import` instead of bypassing them with `{ role: "dm" }`. Resolve whisper recipients to canonical seat keys at send-time (`toSeats`) and check `toSeats` in `seesLine` rather than re-evaluating character ownership at read-time.

**Fix verification.** A player cannot build or import a character matching `"GM"`, an existing character's name, or another player's account name; renaming a character after a whisper was sent never exposes past whispers.

---

### MVT-20261128-099 · Unshared / player-restricted map images (`sharedTo`) can be downloaded by excluded players on `GET /table/image`

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** `hiddenFor(client)` (`tableServer.cjs:634`) enforces both `heldBack` (`Share off`) and `sharedTo` (`Share with chosen players only`), and `sceneFor(client)` honors it. However, `GET /table/image` (`tableServer.cjs:2210`) checks only `asker.role === "dm" || !scene || !heldBack.has(scene.id)` — ignoring `sharedTo` completely and also permitting access when `!scene`. When the GM shares a secret map only with Alice, Bob receives `scene: null` on WebSocket but can still fetch `GET /table/image?token=<bob's assetToken>` and download the full map image/video. In addition, `hiddenFor` uses case-sensitive `.includes(client.name)` instead of `sameName`, and `pullView` (`tableServer.cjs:5132`) sends `view-pull` to seats excluded by `sharedTo`.

**Source** `electron/tableServer.cjs:634, 2206–2215, 2781, 5130–5133`

**How to fix.** Change line 2210 to `const allowed = Boolean(asker) && (asker.role === "dm" || (Boolean(scene) && !hiddenFor(asker)));`. Use `sameName` in `hiddenFor` and guard `pullView` with `!hiddenFor(client)`.

**Fix verification.** Share a map with Alice only: Bob's `GET /table/image` returns 404 and `pullView` does not send him view coordinates.

---

### MVT-20261128-100 · Hidden creatures can be targeted, attacked, and leaked to players via `castWithTemplate`, `targetArea`, `target`, `turnUndead*`, damage/cast chat, and `viewFor`

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** Multiple combat paths omit `seat.role === "dm" || !entry.hidden` filtering:
1. `castWithTemplate` (`tableServer.cjs:1556–1559`) collects all tokens inside the template (including `token.hidden === true`) and calls `combat.targetIds(caster.id, ids, { role: "dm", name: "GM" })` with a hardcoded DM seat, bypassing `combat.cjs:4237`'s hidden-entry filter and immediately casting the spell onto hidden creatures.
2. `ct` `target-area` (`tableServer.cjs:4433`) and `combat.targetArea` (`combat.cjs:4196–4202`) never filter `entry.hidden`/`token.hidden` or check `hiddenFor(client)`, and `combat.target` (`combat.cjs:4183`) never rejects a hidden `targetId` for players. A player can send `target-area` with `radius: 99999` and populate their server-side targets with every hidden ambush creature on the map.
3. All three `turnUndead*` handlers (`combat.cjs:689–729, 2260–2308, 2329–2373`) include hidden foe entries and post `lines.join("\n")` publicly (`secret = false`), exposing every hidden undead enemy's name.
4. `damage35` (`1842`), `damage2e` (`1990`), `damageBf` (`2169`), C&C `cast` (`4561, 4634, 4663`), and `cast5e` (`2994, 3046` for hidden casters) post target/caster names publicly without checking `.hidden`.
5. `combat.viewFor` (`combat.cjs:3331`) formats `effect.targets` using raw `item.name` without hiding hidden entries or substituting `unidentifiedName`.

**Source** `electron/tableServer.cjs:1556–1567, 4422–4434` · `electron/combat.cjs:689–729, 1842, 1990, 2169, 2260–2373, 2994, 3046, 3331, 4180–4206, 4561–4663`

**How to fix.** Enforce `!hiddenFor(client)` and `seat.role === "dm" || (!entry.hidden && !token?.hidden)` in `castWithTemplate` (passing `seat`, not `{ role: "dm" }`), `targetArea`, `target`, and player-initiated `turnUndead*` (or emit hidden-undead turn lines as GM-only). Pass `Boolean(target?.hidden || caster?.hidden)` as `secret` in `damage35`, `damage2e`, `damageBf`, `cast`, and `cast5e`. In `viewFor:3331`, exclude hidden target IDs for non-DM seats and render `unidentifiedName(item) || item.name`.

**Fix verification.** Place a hidden creature on the map and tracker; a player casting an area template, calling `target-area`, or rolling Turn Undead neither targets, damages, nor sees the hidden creature's name in chat or tracker view.

---

### MVT-20261128-101 · Player effect permission bypass via part 0 of semicolon labels (plus free light bookkeeping bypass)

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** `kindOf(label)` (`effects.cjs:83–88`) splits on `;` and calls `.slice(1)`, completely ignoring part `0` when classifying whether an effect is a `"light"` or `"condition"`. However, `combat.cjs` evaluates **all** segments of `livePartsOf(effect)` including part `0`. Even under `playerEffects: "lights"` or the default `"conditions"`, any player can apply a custom effect with `label: "ATK: 100; LIGHT: 20/40"`, `"DMG: 50d6; LIGHT: 20/40"`, `"IMMUNE: all; LIGHT: 20/40"`, or `"AC: 50; Prone"`. `kindOf` discards part `0`, classifies the effect as `"light"`/`"condition"`, passes `mayTouch`, and `combat.cjs` grants the full mechanical buff. Separately, `apply()` (`effects.cjs:117, 121`) sets `item.id = ""` on custom effects, so `item.kind === "light" && item.id` skips `table.bookkeeping?.light(...)`, letting players create free custom lights (`"Torch; LIGHT: 20/40"`) without consuming torches or oil.

**Source** `electron/effects.cjs:83–95, 115–121` · `electron/combat.cjs:222–227, 286–316`

**How to fix.** Inspect **every** segment (including index `0`) in `kindOf(label)`: classify as `"light"` only when `effectsLib.componentsOf(label)` contains solely `LIGHT` tags and no mechanical tags/conditions/combat keywords (`ATK:`, `DMG:`, `AC:`, `IMMUNE:`, `ADVATK`, etc.); classify as `"condition"` only when `componentsOf(label)` is empty and no segment carries mechanical modifiers. When `bookkeeping.light` is enabled, require players to light from presets (or still charge torches/oil for custom lights).

**Fix verification.** With `playerEffects: "conditions"`, applying `"ATK: 10; LIGHT: 20/40"` or `"AC: 5; Prone"` as a player is refused; with `bookkeeping.light` on, a player with no torches cannot apply a custom light.

---

### MVT-20261128-102 · Players can roll any active GM-only book/adventure random table via forged `supportingtables`, and `hiderollresults` leaks in `op-result`

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** Two defects in `electron/content.cjs` expose GM-only random tables to players:
1. When a player sends `{ type: "table-roll" }` for a table not in shared books, `tableTarget()` (`content.cjs:190–196`) checks if *any* record visible to the seat (`table.records.list({ seat })`) lists that table name in `record.data?.supportingtables`, and then looks up the table in `table.bookTables?.()` **without `{ shared: true }`** (which includes all GM-only books and active adventures). Because players can create/edit `type: "note"` records with arbitrary `data` fields, any player can put `{ supportingtables: "Wandering Monsters" }` on a personal note and roll any GM-only table.
2. `rollOn()` (`content.cjs:222`) returns the full `{ table, roll, result, results, secret: true }` even when `roll.secret` is `true` (`hiderollresults: 1`), and `tableServer.cjs:3816–3819` sends that full object back to the player's WebSocket in `op-result`, defeating hidden roll results.

**Source** `electron/content.cjs:187–196, 205–223` · `electron/tableServer.cjs:3814–3821, 4735–4750`

**How to fix.** Restrict `content.cjs:193` to GM/book-owned background records (`table.records.list({ type: "background", seat }).filter((r) => r.owner === "").some(names)`). When `seat.role !== "dm"` and `roll.secret` is `true`, strip `roll`, `result`, and `results` from the return value of `rollOn`.

**Fix verification.** A player creating a note with `data.supportingtables` naming an unshared DMG/adventure table is refused with `"No table called ..."`; rolling a `hiderollresults: 1` table returns `{ table, secret: true }` with no roll or text in `op-result`.

---

### MVT-20261128-103 · Unidentified parcel items leak true names in raw `"party"` sync and `sellParcel()` chat, and `identify()` desyncs from `identifyParcel()`

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. **Raw `"party"` record leak:** The `"party"` record has `visibility: "all"` (`party.cjs:29`). When a parcel item has no nested `item` object (e.g., added via `kraken_party_edit` without `itemId` or `addToParcel` with `item: null`), `identifyParcel(table, id, false)` (`party.cjs:651`) writes only `{ identified: 0 }`, not `isidentified: 0`. `records.cjs:102` (`unidentified`) checks only `isidentified === 0 || isidentified === "0"`, so `viewFor` sends the real `name` to every player.
2. **`sellParcel()` public chat leak:** `sellParcel()` (`party.cjs:638–641`) pushes raw `item.name` into `sold`, deletes the items from `"party"` on line 640 (invalidating `records.hiddenNames()` cache), and then broadcasts `[SOLD] At 50%: ...` publicly on line 641. Because the items are already deleted, `hiddenNames()` cannot redact them and every player sees the true names of sold unidentified items.
3. **Identify desync:** `content.cjs:282–283` (`kraken_item_identify`) updates `item.isidentified` (or `isidentified`) without updating `identified`, leaving `identified: 0` so `playersParcel` (`party.cjs:595`) keeps hiding the item even after the GM identifies it.

**Source** `electron/party.cjs:29, 592–600, 637–641, 646–655` · `electron/records.cjs:102–128, 135–142, 248` · `electron/content.cjs:269–285`

**How to fix.** In `identifyParcel`, also write `isidentified: on ? 1 : 0` on the parcel row (and make `records.cjs:102` honor `identified === 0`). In `content.cjs:282–283`, also set `identified: flag` for `"party"` records. In `party.cjs:638`, use the unidentified display name whenever `Number(item.identified) === 0 || unidentified(item.item)`.

**Fix verification.** Unidentify a plain parcel item and inspect a player's synced `"party"` record (real name absent); sell an unidentified parcel item and confirm chat shows the unidentified name; identify a parcel item via `kraken_item_identify` and confirm `playersParcel` shows its real name.

---

### MVT-20261128-104 · Dice packs: unbounded zip allocations / zip-bomb DoS, Windows backslash zip entries fail, and subfolder `dice.json` shadows root

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. **Unbounded allocations / zip-bomb DoS:** `readZip` (`dicePacks.cjs:29, 36–39`) checks `entry.unpacked > MAX_PICTURE * 2` against the untrusted zip central-directory header, never bounds `entry.packed` before `Buffer.alloc(entry.packed)` (line 36), and calls `inflateSync(data)` (line 39) with no decompressed byte cap. `zipEntries` (`decals.cjs:51–54`) likewise allocates `Buffer.alloc(dirSize)` directly from the untrusted 32-bit `dirSize` field. A crafted `.kpack` with a huge `packed`/`dirSize` or small deflate bomb can OOM-crash the Electron host during `scan()` or `check()`.
2. **Windows backslash entries:** `zipEntries` (`decals.cjs:67`) preserves raw `\` separators, while `dicePacks.cjs:61–63, 103` tests `/(^|\/)dice\.json$/i` and normalizes `wanted` to `/`. A `.kpack`/`.zip` archived on Windows with `\` paths (e.g. `textures\face.png`) fails to match `dice.json` or textures.
3. **Subfolder shadowing & metadata fallback:** `entries.find(...)` (`dicePacks.cjs:62`) takes the first matching `dice.json` rather than the root/shallowest one, so an archive listing `extra/dice.json` before root `dice.json` discards the real root pack. Also line 142 uses `manifest?.author ?? json?.author` (and `description`), so `""` in `kraken-pack.json` hides non-empty `author`/`description` in `dice.json`.

**Source** `electron/dicePacks.cjs:28–44, 61–72, 103–115, 142` · `electron/decals.cjs:51–54, 67`

**How to fix.** Cap `dirSize` (`<= 16 MB` and `<= fileSize`), cap `entry.packed <= MAX_PICTURE * 2`, and enforce a hard decompressed output cap during inflate (using `fflate`'s streaming `Inflate`). Normalize `entry.name.replace(/\\/g, "/")`, reject `..` segments, choose the shallowest `dice.json`, and use `||` instead of `??` for `author`/`description`.

**Fix verification.** Load a `.kpack` zipped with backslash paths (textures load), a `.kpack` with `extra/dice.json` before root `dice.json` (root loads), and a zip with forged `packed`/`unpacked` sizes (rejected cleanly without OOM).

---

### MVT-20261128-105 · Map Studio `cleanRegion` silently strips all trap automation (`region.trap`) on Save to Kraken and portable import

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** When saving a Map Studio project to Kraken (`POST /api/kraken/save`), `server.cjs:172` passes the payload through `assets.validateProject()`, which normalizes every region via `cleanRegion()` (`assets.cjs:441–461`). `cleanRegion` constructs a fresh object containing only `id`, `kind`, `name`, `note`, `points`, `cost`, and `to` — silently discarding `r.trap` completely (`damage`, `damageType`, `save`, `dc`, `half`, `effect`, `auto`, `triggers`). `importPortable()` (`assets.cjs:963`) runs the same `cleanRegion`. Any trap or pit automation configured in Map Studio is wiped before `krakenBridge.masterFrom()` ever receives it.

**Source** `electron/studio/assets.cjs:441–461, 521–524, 963` · `electron/studio/server.cjs:172` · `studio/web/regions.js:32, 38–51` · `electron/studio/krakenBridge.cjs:235`

**How to fix.** Port `cleanTrap` (matching `electron/mapState.cjs:545–558` and `studio/web/regions.js:38–51`) into `electron/studio/assets.cjs` and copy `out.trap` inside `cleanRegion` whenever `r.kind === "trap" || r.kind === "pit"` and `r.trap` is present.

**Fix verification.** Create a trap in Map Studio with damage `2d6 piercing`, save `DEX`, DC `14`, `auto: "apply"`, click Save to Kraken (and export/import portable `.zip`), and confirm `region.trap` arrives intact in Kraken.

---

### MVT-20261128-106 · `mapState.move()` / `moveVia()` detours GM & non-LOS drags around walls, truncates routes >31 squares, and breaks `dragNow` undo grouping

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. `move()` (`mapState.cjs:1692`) computes `blockByWalls = collide ?? (seat.role !== "dm" && sightOn())`, yet line 1696 checks `if (snap && !routed && Number(token.squares) <= 1 && geometry.gridKind(scene) === "square")` **without checking `blockByWalls`**. Whenever a wall sits between `from` and `target` and `routeSquares` finds any detour, even the **GM** (contrary to the comment on line 1695) and players on maps with **line of sight turned off** are rerouted all the way around walls instead of moving straight.
2. `moveVia()` (`mapState.cjs:1723`) slices `points` with `.slice(0, 31)`, truncating any auto-routed walk over 31 squares mid-corridor while emitting up to 31 separate `changed()` broadcasts and consuming 31 of `moveLog`'s 40 entries.
3. `dragNow` (`mapState.cjs:277`) is a single module-level string. When a multi-waypoint drag (`moveVia`) has a leg that triggers `routeSquares`, `this.move()` recursively calls `this.moveVia()` (`line 1701`), which overwrites `dragNow` and clears `dragNow = ""` in `finally` (`line 1734`). All subsequent legs lose their `drag` ID, breaking single-step `undoMove()`.

**Source** `electron/mapState.cjs:277, 1681–1706, 1722–1737, 1773–1778`

**How to fix.** Guard line 1696 with `if (blockByWalls && snap && !routed && ...)`; do not apply the 31-step cap to internal routed legs; save and restore `const prevDrag = dragNow` around `moveVia` (re-entrant) and emit `changed()` once when the outermost `moveVia` completes.

**Fix verification.** Drag a token across a wall as GM (moves straight through); drag across a 40-square routed corridor as a player (reaches the destination); undo a multi-waypoint drag whose first leg routed around a corner (reverts to the original start).

---

### MVT-20261128-107 · `setFound()` ignores `doorGroup(wall)` (breaking FG secret doors), and Map Studio `krakenWalls()` splits multi-segment doors without a `group`

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. **FG multi-side secret doors:** Imported FG doors have 4 wall segments (`fg-<id>-0..3`) and no `wall.group` (`fgMaps.cjs:157`). `viewFor`, `setDoor`, `setDoorKind`, and `setDoorSounds` all group them via `doorGroup(wall)`. `setFound()` (`mapState.cjs:1909–1910`) only checks `const group = wall.group; ... (group && item.group === group)`, so marking an FG secret door as found only sets `found: true` on 1 of its 4 sides. Players approaching from the other 3 sides still cannot see or open it (`"You cannot see a door there."`).
2. **Map Studio multi-segment doors:** When `krakenWalls()` (`krakenBridge.cjs:56–79`) splits a multi-point door/secret door/window/toggle (`points.length > 4`) into Kraken segments `${base}-0`, `${base}-1`, ..., line 76 omits `group: base`. Because `doorGroup()` only matches explicit `wall.group` or `fg-...-\d+`, every rectangular or multi-segment door from Map Studio becomes 2–4 ungrouped doors: clicking it opens only one edge while the others remain closed and blocking.

**Source** `electron/mapState.cjs:186–190, 1362–1364, 1904–1913, 1984` · `electron/importers/fgMaps.cjs:157` · `electron/studio/krakenBridge.cjs:56–79`

**How to fix.** Use `doorGroup(wall)` (and `remember("secret door")`) in `mapState.cjs:1909–1910`. In `krakenBridge.cjs:76`, add `...(single || !(door > 0 || kind === "window" || kind === "toggle") ? {} : { group: base })`.

**Fix verification.** Reveal an FG secret door and verify all 4 sides have `found: true`; draw a rectangular door in Map Studio, save to Kraken, click one side, and verify all 4 sides open together.

---

### MVT-20261128-108 · `darknessSources()` leaks hidden magical darkness zones into server-side player token visibility

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** Unlike `lightSources()` (`mapState.cjs:886`, which skips `light.hidden`), `darknessSources()` (`mapState.cjs:907`) includes hidden darkness sources with `hidden: true`. In `viewFor()`, line 1377 strips `area.hidden` from the `darkAreas` array sent to the player's renderer, **but** line 1349 calls `within(darkAreas, x, y)` against the unfiltered `darkAreas` list. When a GM pre-places a Darkness spell light (`darkness: true, on: true, hidden: true`), players see a normally lit room with no darkness zone drawn, yet `visibleInDark()` treats the zone as active magical darkness and hides every other token standing inside it.

**Source** `electron/mapState.cjs:903–918, 1338, 1348–1349, 1377`

**How to fix.** Filter `const activeDarkAreas = darkAreas.filter((area) => !area.hidden)` in `viewFor()` and pass `activeDarkAreas` to `visibleInDark()` at line 1349 (as well as line 1377).

**Fix verification.** Place a hidden Darkness light over a visible NPC in a lit room: players still see the NPC until the GM unhides the darkness light.

---

### MVT-20261128-109 · Studio ↔ Kraken bridge converts Darkness (`inverse`) lights into bright lights, resurrects deleted regions, corrupts cross-scene teleports, and breaks FX sync

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. **Darkness lights inverted:** Map Studio represents Darkness spells with `inverse: true` (`studio/web/lighting.js:38, 128`) and Kraken uses `darkness: true` (`mapState.cjs:177`). Neither `krakenLights()` (`krakenBridge.cjs:98–109`) nor `studioLights()` (`85–97`) maps `inverse` ↔ `darkness`. Saving a Darkness spell from Map Studio turns it into a bright light in Kraken; opening a Kraken darkness light in Map Studio turns it into an ordinary light.
2. **Deleted regions resurrect:** Line 209 (`if (regions.length || !kept) project.regions = studioRegions(...)`) skips syncing when all regions were deleted in Kraken (`regions.length === 0`) and a prior `kept` project exists. Reopening Map Studio restores the deleted regions from `kept.regions`, and Map Studio's 2-second autosave writes them back into Kraken.
3. **Cross-scene teleports corrupted & silent:** Lines 236 and 248 offset `region.to.x/y` by the *current* scene's Foundry padding `origin` even when `region.to.sceneId` targets another scene. In `mapState.cjs:1004–1012`, triggering a cross-scene teleport returns early on line 1011 before `onRegion` on line 1032, so the GM is never notified.
4. **FX sync broken:** Lines 212–215 compare `krakenFx(kept.effects)` against *all* Kraken FX via `fxKey` (`type|polyCount`). Any Kraken-only FX (`storm`, `embers`, `ash`, `leaves`, `sandstorm`) forces the comparison to fail and wipes Map Studio brush masks on reopen; conversely, editing intensity/speed/direction/`shown` on a Studio-supported FX in Kraken keeps `fxKey` unchanged, so Map Studio overwrites Kraken's edits with stale `kept.effects`.

**Source** `electron/studio/krakenBridge.cjs:85–109, 209, 212–215, 236, 248` · `studio/web/lighting.js:38, 128` · `electron/mapState.cjs:177, 1004–1012, 1032`

**How to fix.** Map `inverse` ↔ `darkness` in both directions; sync `project.regions = studioRegions(regions, origin)` whenever `Array.isArray(kept?.regions)`; only shift `region.to` by `origin` when `!region.to.sceneId || region.to.sceneId === scene.id` and fire `onRegion` before returning at `mapState.cjs:1011`; filter Kraken `fx` to `TO_STUDIO_FX[layer.type]` before comparing and include intensity/speed/direction/`shown` in `fxKey`.

**Fix verification.** Round-trip a Darkness light, a deleted region, a cross-scene teleport on a padded scene, and a scene combining Studio `rain` with Kraken `embers` between Kraken and Map Studio: all four preserve exact state.

---

### MVT-20261128-110 · Private image preview (`publish(..., { prep: true })`) wipes live table token artwork for all players

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** When the GM privately opens a map or handout in the Image Window (`openImage` → `session.publish(chosen, { prep: true })`), `useSession.ts:1126` skips `setSceneImage` so players keep seeing the live table map. However, lines 1150–1160 still execute unconditionally and call `window.kraken.setTokenArt(art)` with the prep scene's tokens (usually `[]`). On the host (`tableServer.cjs:5333`), `setTokenArt` immediately calls `tokenArt.clear()` and broadcasts `sendMaps()`. Previewing any image privately during a session therefore wipes every bundle token's artwork on the live table map for all players, reverting them to letter initials.

**Source** `src/session/useSession.ts:1126–1160` · `src/App.tsx:527` · `electron/tableServer.cjs:5332–5341`

**How to fix.** Wrap lines 1150–1160 in `if (!options.prep)` (or key `tokenArt` by `sceneId` on the host instead of clearing globally).

**Fix verification.** Host a Foundry bundle map with token portraits, privately open a handout in the Image Window, and confirm players still see all live token portraits on the table map.

---

### MVT-20261128-111 · `Weather` animation vanishes particles and freezes storm lightning in popped-out map windows

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** `Weather.tsx` obtains the popped-out window `win = element.ownerDocument.defaultView ?? window` (line 191) and schedules `win.requestAnimationFrame(tick)` (lines 199, 234), whose `now` timestamp uses `win.performance.now()` (near `0 ms` for a newly popped-out window). However, `last` and `start` (lines 194, 196) are initialized with the **main window's** `performance.now()` (e.g. `300,000 ms` after 5 minutes). On frame 1, `dt = Math.min(0.05, (now - last) / 1000)` (line 200) has no lower bound and evaluates to `-299.95 s`. Every particle is displaced hundreds of thousands of pixels off-screen (`y ≈ -270,000`), which the single-step wrap (`if (y < -20) y += height + 40`) cannot recover, vanishing all rain/snow/embers/ash/leaves. For `storm`, `flash = Math.max(0, flash - dt)` (line 229) sets `flash = +300`, locking the popped-out map behind a bright white-blue flash overlay for minutes.

**Source** `src/table/Weather.tsx:191–234`

**How to fix.** Initialize `last` and `start` using `win.performance.now()` (or on the first `tick(now)` callback) and clamp `dt = Math.max(0, Math.min(0.05, (now - last) / 1000))`.

**Fix verification.** After the app has been open >10 seconds, pop out a map with `rain` or `storm` weather: particles animate immediately and no stuck lightning overlay appears.

---

### MVT-20261128-112 · Placed map sounds never start on initial join or reconnect

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** On player join/reconnect, `tableServer.cjs:3044` calls `sendMaps()` **before** sending `{ type: "ok", map: ... }` (`line 3045`). That early `"map"` frame arrives at `useSession.ts:775` and calls `sound.setPlaced(msg.sounds)` **before** `sound.setSource(...)` has been called inside `"ok"` (`line 720`), so `urlOf(id)` returns `""` and buffer fetches fail silently. When `"ok"` arrives immediately afterwards, line 720 configures `sound.setSource(...)` and line 745 calls `applyMap(msg.map)`, but never calls `sound.setPlaced(...)`. Placed map sounds remain completely silent on join/reconnect until a later `"map"` broadcast arrives.

**Source** `src/session/useSession.ts:720, 745, 773–775` · `electron/tableServer.cjs:3044–3052`

**How to fix.** Call `sound.setPlaced(...)` inside the `"ok"` handler after `sound.setSource(...)` (using `msg.map?.sounds`), and ignore `"map"` frames before `settled` is true (or send `"ok"` before `sendMaps()` on the server).

**Fix verification.** Join or reload a browser client onto a map with a placed ambient sound near the player's token: the sound begins playing immediately without moving a token.

---

### MVT-20261128-113 · Switching a character's dice off a picture pack permanently strands `texture` / `glowTexture` on the character record

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** `lookOf()` (`DiceWindow.tsx:24`) returns `texture: look.texture, glowTexture: look.glowTexture` (which are `undefined` for built-in sets), and `setLook()` (`line 105`) persists character dice via `session.op({ op: "update", id: character.id, patch: { data: { dice: { [charSet]: { ...look, ...patch } } } } })`. `JSON.stringify` omits `undefined` keys, and `records.cjs:75–84` deep-merges `patch.data` (only `null` deletes a key). Once a character equips a picture dice set, switching to any built-in set leaves the old `texture` and `glowTexture` stranded in `record.data.dice[charSet]`: the die keeps rendering the old texture, `sameLook()` fails so the UI shows `"Your own set"`, and switching to a picture set without `glowTexture` inherits the previous set's glow map. Clicking a non-picture theme under "Make your own" (`DiceWindow.tsx:299`) likewise leaves `texture`/`glowTexture` set for both user and character dice.

**Source** `src/dice/DiceWindow.tsx:24–27, 102–105, 299` · `electron/records.cjs:75–84`

**How to fix.** Explicitly send `texture: look.texture ?? null, glowTexture: look.glowTexture ?? null` when saving character dice in `saveCharacter`/`setLook`, and clear `texture: undefined, glowTexture: undefined` (mapped to `null` for character records) when picking a non-picture `theme` at line 299.

**Fix verification.** Assign a picture+glow dice pack set to a character, then switch to a built-in set (and to a picture set with no glow): `record.data.dice` removes the old `texture`/`glowTexture` keys and the new set renders and highlights accurately.

---

### MVT-20261128-114 · `cleanAddress()` corrupts unbracketed IPv6 addresses ending in decimal digits

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** `endpoint()` (`useSession.ts:459`) explicitly supports unbracketed IPv6 addresses, but `cleanAddress()` (`useSession.ts:469`) runs `.replace(/:\d+$/, "")` unconditionally to strip a trailing port. Any unbracketed IPv6 address whose last hextet is all decimal digits — such as `::1`, `2001:db8::1`, or `fe80::100` — has its final hextet stripped (`"::1"` → `":"`, `"2001:db8::1"` → `"2001:db8:"`), producing a broken `ws://` / `http://` URL that always fails to connect.

**Source** `src/session/useSession.ts:458–470`

**How to fix.** Strip a trailing `:port` only when the address is bracketed IPv6 or contains a single colon: `.replace(/^(\[[^\]]+\]|[^:]+):\d+$/, "$1")`.

**Fix verification.** `cleanAddress("::1") === "::1"`, `cleanAddress("[::1]:47300") === "[::1]"`, `cleanAddress("2001:db8::1") === "2001:db8::1"`, and `cleanAddress("192.168.1.5:47300") === "192.168.1.5"`.

---

### MVT-20261128-115 · 5E Temporary HP under-computes Concentration DC and double-counts temp HP in `systemShock`, causing instant death

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. In `applyWounds` (`combat.cjs:1195–1207`), when damage exceeds Temporary HP, `delta -= soaked` subtracts the temp HP portion and `const taken = delta` (`line 1207`) passes only the post-temp remainder to `concentrationCheck(entry, taken)` (`line 1270`). A concentrating Wizard with 10 temp HP taking 30 damage rolls Concentration DC 10 (`floor(20/2)`) instead of DC 15 (`floor(30/2)`), even though temp HP damage counts when fully soaked (`line 1202`).
2. In `systemShock` (`combat.cjs:2695–2696`), `const left = num(hp, 0) - (num(wounds, 0) - num(temp, 0))` **already adds `temp`**, yet line 2696 passes `left + num(temp, 0)` to `applyWounds` — adding `temp` twice. A 10 HP character with 10 temp HP who rolls `2` ("dropped to 0 hit points, but stable") takes `20 + 10 = 30` damage: temp absorbs 10, leaving 20 against 10 current HP; overflow `20 - 10 = 10 >= hp (10)` triggers 5E massive-damage instant death (`deathsaves.failure = 3`) at line 1249, killing the character outright.

**Source** `electron/combat.cjs:1195–1208, 1249, 1270, 2693–2699`

**How to fix.** Capture `const totalDamage = delta` before subtracting `soaked` in `applyWounds` and pass `totalDamage` to `concentrationCheck`. In `systemShock:2696`, pass `left` (not `left + num(temp, 0)`) or set `temp: 0, wounds: hp` directly so System Shock cannot trigger massive-damage instant death.

**Fix verification.** 5E Wizard with 10 temp HP taking 30 damage gets Concentration DC 15; 10 HP PC with 10 temp HP rolling 2 on System Shock drops to 0 HP stable (not Dead).

---

### MVT-20261128-116 · Delay / Act Now leaves stale `delayed` / `actedRound` across combats & undo, and skips interrupted end-of-turn saves

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. `combat.end()` (`combat.cjs:3994–4000`) clears `initresult`, `bleedRound`, `hitOn`, `effectOn`, and `lostTurn`, but never deletes `delayed`, `actingNow`, `actedRound`, `reacted`, `spent`, `inititem`, or `initrolled`. A creature that used Delay + Act Now in Round 1 of Fight 1 (`actedRound = 1`) is silently skipped in Round 1 of Fight 2 (`nextStep:3730`); a creature still delaying when Fight 1 ended (`delayed: true`) is permanently skipped on every round of Fight 2.
2. `stepSnapshot()` (`line 893`) and `undoStep()` (`lines 939–943`) omit `actedRound`, so undoing `actNow` restores `delayed = true` while leaving `actedRound = state.round`.
3. `actNow()` (`lines 3940–3955`) hands `state.active` to the interrupting creature without running `endOfTurnSaves(now)` on the creature whose turn was cut short, skipping its `SAVEOE` saves for the round.

**Source** `electron/combat.cjs:893, 939–943, 3719, 3730, 3936–3958, 3994–4000`

**How to fix.** Delete `delayed`, `actingNow`, `actedRound`, `reacted`, `spent`, `inititem`, and `initrolled` in `combat.end()`; include `actedRound` in `stepSnapshot`/`undoStep`; run `endOfTurnSaves(now)` in `actNow()` before moving `state.active`.

**Fix verification.** Delay + Act Now in Round 1, end combat, start a second combat: the creature acts normally in Round 1.

---

### MVT-20261128-117 · D&D 5E: Single-class Warlock (and Warlock/non-caster multiclass) Pact Magic slots never recover on Short Rest

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** In `shared/dnd5e/rules.mjs:460–480`, a single-class Warlock (`classRows.length <= 1`, `caster.kind === "pact"`) and a Warlock multiclassed only with non-casters (`spellcasters.length === 0`) store their Pact Magic slots in `data.slots` (with `data.spellcasting.pact = true`) and explicitly execute `delete data.pactslots;` (lines 463, 480). Only a Warlock multiclassed with another spellcaster uses `data.pactslots`. However, `shared/dnd5e/bookkeeping.mjs:55` declares short-rest recovery solely as `reset: ["pactslots.*.used"]`. A Level 3 Warlock who spends both slots (`data.slots.l2.used = 2`) and takes a Short Rest recovers 0 spell slots.

**Source** `shared/dnd5e/bookkeeping.mjs:55` · `shared/dnd5e/rules.mjs:460–480`

**How to fix.** Either store Pact Magic slots under `data.pactslots` for all Warlocks (and render `pactslots` on single-class sheets), or in `electron/bookkeeping.cjs` also zero `slots.*.used` on Short Rest when `data.spellcasting?.pact === true`.

**Fix verification.** Spend both Level-2 slots on a single-class Level-3 Warlock and run `kraken_rest` (`kind: "short"`): `data.slots.l2.used` returns to `0`.

---

### MVT-20261128-118 · D&D 5E: Off-hand (`hands = 3`) weapon mode is dropped by `weaponAttack()` and reverts on next sheet edit

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Reproduced**

**Why it is a bug.** The 5E Combat tab (`manifest.mjs:219`) allows setting `attacks.<key>.hands` to `3` (Off hand). `derive()` reads `handsWas[key]` and passes it into `weaponAttack()` (`rules.mjs:260–286`), which computes `offHand = !thrown && num(hands, 1) === 3` and omits the ability modifier from damage — **but** line 284 only emits `hands` for versatile weapons, and writes `hands: twoHanded ? 2 : 1` (never `3`). Reproduced directly in Node: deriving a DEX 16 Rogue with a Shortsword set to `hands: 3` outputs `{ name: "Shortsword (off hand)", damage: "1d6" }` with **`hands` missing**; running `derive()` a second time (any subsequent sheet edit) reverts it to `{ name: "Shortsword", damage: "1d6+3" }`.

**Source** `shared/dnd5e/rules.mjs:260–286, 430–438` · `shared/dnd5e/manifest.mjs:219`

**How to fix.** Emit `hands: offHand ? 3 : twoHanded ? 2 : 1` on every non-thrown attack returned by `weaponAttack()`.

**Fix verification.** Set a Shortsword to `hands: 3`, run `derive()` twice: `hands` remains `3` and damage remains `"1d6"`.

---

### MVT-20261128-119 · D&D 5E: Level-up CON ASI omits retroactive HP & uses old CON mod; imported 2014 races double-count Ability Score Increase

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. **CON ASI on level-up:** `levelUp5e()` (`electron/dnd5e.cjs:106–108`) calls `rules.levelUp(record.data, rolled, choice)` *before* `applyLevelUp(raised.data, plan, choices, lib)` applies `choices.asi`. `rules.levelUp` therefore uses the pre-ASI Constitution modifier for the new level's HP and never adds retroactive HP (`+1` per prior level) when the CON modifier increases. A Level 3 Fighter (CON 15 → 17 at Lv4) receives `+8` HP instead of `+12` HP.
2. **Imported 2014 race double-ASI:** `parseRace()` (`raceblock.mjs:108–123`) writes a 2014 race's `Ability Score Increase` trait into `data.abilityadjust` (`"Dex +2"`) **and** keeps the `Ability Score Increase` trait in `data.traits` with `version: "2014"`. In `buildFromSpec()` (`rules.mjs:612–615`), `abilityAdjustments(species)` reads `data.abilityadjust` (`+2`), and `if (!bg?.is2024)` then adds `kin.increases` parsed from the same trait (`+2` again), turning base DEX 15 into **19** instead of **17**.

**Source** `electron/dnd5e.cjs:106–108` · `shared/dnd5e/rules.mjs:481, 612–615, 769–770` · `shared/dnd5e/levelup.mjs:92–103` · `shared/dnd5e/raceblock.mjs:108–123` · `shared/dnd5e/wizard.mjs:183–189`

**How to fix.** Apply `choices.asi` (or read its CON delta) before computing HP gain in `levelUp5e`, adding `(conAfter - conBefore) * oldLevel` retroactively and using `conAfter` for the new level. In `buildFromSpec()`, skip adding `kin.increases` when `abilityAdjustments(species)` already supplied adjustments (or do not duplicate into `abilityadjust` in `raceblock.mjs`).

**Fix verification.** Level a Lv3 CON-15 Fighter to Lv4 with `asi: { constitution: 2 }` and average HP 6 (total gain `+12`); build a character from a `parseRace` 2014 Elf with base DEX 15 (final DEX `17`).

---

### MVT-20261128-120 · D&D 3.5E: Unequipped (`carried: 1`) armor and shields in the pack still apply full AC, Max Dex, ACP, and Arcane Spell Failure

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Reproduced**

**Why it is a bug.** `shared/dnd35/rules.mjs:209` defines `worn` as `num(item?.carried, 1) === 2 || (num(item?.carried, 1) !== 0 && item?.equipped !== false && (isArmor(item) || isShield(item)))`. Because the 3.5E sheet (`manifest.mjs:250`) only edits `carried` (`2` Equipped, `1` Carried, `0` Not carried) and never sets `equipped: false`, any armor or shield simply carried in a backpack (`carried: 1`) is treated as worn. Reproduced in Node: a DEX 16 character with `Full Plate` set to `carried: 1` received `ac: { armor: 8, dex: 1, total: 19, maxdex: 1, acp: -6, spellfailure: 35 }`.

**Source** `shared/dnd35/rules.mjs:209, 226–235` · `shared/dnd35/manifest.mjs:250`

**How to fix.** Change `worn` to `const worn = (item) => num(item?.carried, 1) === 2;` (or check `equipped !== false` only when `item?.carried === undefined`).

**Fix verification.** Derive a 3.5E character carrying `Full Plate` with `carried: 1`: `armor: 0`, `acp: 0`, `spellfailure: 0`, and full DEX bonus applies.

---

### MVT-20261128-121 · AD&D 2E: Dual-class `levelUp()` strips `active: false` & levels inactive class; `armorClass()` leaks magic shields and rewards bad DEX from behind

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Reproduced**

**Why it is a bug.** Both bugs reproduced directly in Node:
1. **Dual-class `levelUp()` (`rules.mjs:1280–1295`):** Line 1282 maps `data.classes` to `{ name, level, group }`, stripping `active: false` and turning a dual-class Human into an illegal multi-class. Line 1283 (`?? classes[0]`) and `electron/adnd2e.cjs:135` default to `classes[0]` — the **inactive** class — advancing Fighter 4 / Mage 1 to **Fighter 5 / Mage 1**, awarding HP while the new class is still `<=` old level, halving HP by `classes.length`, and splitting XP across both classes (`16000` each).
2. **`armorClass()` (`rules.mjs:594–612`):** Sums all magic bonuses from armor and shields into one `magic` variable and returns `rear: armor - magic + misc, shieldless: armor - magic + dex + misc`. Reproduced in Node for DEX 4 (`defenseadj = +3` penalty) in Chain Mail (AC 5) + Shield +3: `total: 4` (correct), **`shieldless: 5`** (leaked Shield +3's `-3`; should be `8`), and **`rear: 2`** (leaked Shield +3 AND dropped the clumsy `+3` DEX penalty, giving 2 points *better* AC from behind than from the front with a Shield +3; should be `8`). Equipping two magic armors also stacks both magic bonuses.

**Source** `shared/adnd2e/rules.mjs:594–612, 814–817, 1280–1295` · `electron/adnd2e.cjs:135`

**How to fix.** In `levelUp()`, detect dual-class (`classes.some(c => c.active === false)`), preserve `active: false`, forbid leveling an inactive class (defaulting to the active class), grant `0` HP while `newLevel <= oldLevel` and full HP once `newLevel > oldLevel`, and do not split XP with inactive classes. In `armorClass()`, track `armorMagic` (best single armor only) and `shieldMagic` (best single shield only) separately: `shieldless = armor - armorMagic + dex + misc` and `rear = armor - armorMagic + Math.max(0, dex) + misc`.

**Fix verification.** Level a Fighter 4 (inactive) / Mage 1: Mage becomes 2 with `0` HP gain and Fighter stays 4 (`active: false`). Compute AC for DEX 4, Chain Mail + Shield +3: `total: 4, shieldless: 8, rear: 8`.

---

### MVT-20261128-122 · Cairn: Reaching 10 inventory slots permanently erases `hp.wounds` (free full HP heal even while Deprived), and relic `cast` allows negative `uses`

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Reproduced**

**Why it is a bug.**
1. In `shared/cairn/rules.mjs:253–256`, when 10 inventory slots are filled (`data.encumbered = 1`), `total` drops to `0`, and `hp.wounds` is clamped with `clamp(..., 0, Math.max(total, 0))` — forcing `hp.wounds = 0`. Reproduced in Node: a character with `hp.max: 6, wounds: 5, deprived: 1` carrying 10 items derived `{ encumbered: 1, hp: { max: 6, total: 0, wounds: 0 } }`. Dropping 1 item immediately restores `total: 6, wounds: 0` — an instant full heal even while Deprived.
2. In `electron/cairn.cjs:240–245`, `actionCairn(..., "cast")` for a `relic` checks `num(entry.charges) <= 0` when `charges` is defined, but never checks `num(entry.uses) <= 0` in the `else if (entry.uses !== undefined)` branch, allowing relic `uses` to decrement into negative numbers (`-1`, `-2`, …).

**Source** `shared/cairn/rules.mjs:251–256` · `electron/cairn.cjs:240–245`

**How to fix.** Clamp `hp.wounds` to `max` instead of `total` (`clamp(Math.round(num(input.hp?.wounds, 0)), 0, max)`). In `electron/cairn.cjs:241`, also throw when `entry.charges === undefined && entry.uses !== undefined && num(entry.uses) <= 0`.

**Fix verification.** Fill 10 slots on a wounded Cairn PC, then drop 1 item: `hp.wounds` stays `5`; casting a 0-use relic throws an error.

---

### MVT-20261128-123 · Players bypass GM-only authorization gates across five rulesets (Basic Fantasy, Forged, Fate, Ironsworn, Apeira Astra)

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** Five ruleset host modules omit `seat.role === "dm"` checks on player-reachable messages:
1. **Basic Fantasy (`electron/bfrpg.cjs:31–32`, `tableServer.cjs:3488`):** `buildBf` honors `spec.force` without checking if the caller is the GM, letting any player send `force: true` in `character-build` to bypass all race/class limits, Prime Requisites, and starting wealth rules.
2. **Forged in the Dark (`electron/forged.cjs:109–115, 640–641, 722–739, 815–820, 888–904`):** `crewAction` lacks `gmOnly()` on `crew-build` (any player can `replace: true` the whole crew), `crew-xp` (mints unlimited crew advances and `+(tier+2)` stash for every PC, bypassing `crew-edit`'s explicit GM gate), `cohort` edits (clear cohort harm / edit edges), and `engagement` (which escalates by passing `{ role: "dm" }` to `clocks.setScore`).
3. **Fate (`electron/fate.cjs:128–131, 292–317, 351–357`):** Despite blocking `fatepoints` (line 305), `refresh-all`, and `compel-offer` for players, `actionFate` allows any player to call `compel` (`accept: true`, minting unlimited fate points without an active GM offer), `refresh` (refilling fate points mid-scene), and `milestone` (`kind: "major"`, minting unlimited `skillpoints` and `refreshbase`); `editFate` also allows players to edit `fatepoints`, `refreshbase`, and `skillpoints` directly.
4. **Ironsworn / Starforged (`electron/ironsworn.cjs:454–458`):** Line 456 blocks players from editing `exp`, but line 454 lets players edit `expspent` (reset to `0` to refund all spent XP) and Starforged `legacy.*.cleared` (which `derive()` converts directly into `exp`).
5. **Apeira Astra (`electron/astra.cjs:60–80`, `shared/astra/manifest.mjs:31, 89`):** `editAstra` checks only ownership and allows players to directly edit `exp`, `skills.*.level`, `characteristics.*.score`, `ac.misc`, and `initiative.misc`, bypassing `improveAstra`'s XP costs.

**Source** `electron/bfrpg.cjs:20–35` · `electron/forged.cjs:640–650, 722–739, 815–820, 888–904` · `electron/fate.cjs:128–131, 292–317, 351–357` · `electron/ironsworn.cjs:454–458` · `electron/astra.cjs:60–80`

**How to fix.** Enforce real caller role checks (`seat.role === "dm"`) on `spec.force` in `buildBf`; on `crew-build`, `crew-xp`, `engagement` (pass `seat` to `setScore`), and `cohort` edits in `forged.cjs`; on `refresh`, `milestone`, and `editFate`'s `fatepoints`/`refreshbase`/`skillpoints` (and require an active GM `compel-offer` token for `compel`) in `fate.cjs`; on `expspent` and `legacy.*.cleared` in `ironsworn.cjs`; and on `exp`, `skills.*.level`, `characteristics.*.score`, `ac.misc`, and `initiative.misc` in `astra.cjs`.

**Fix verification.** Send each action from a non-DM player seat: every one is rejected while GM calls continue to succeed.

---

### MVT-20261128-124 · Forged in the Dark: Unchecked `coin` on downtime actions, uncharged `extraCoin` on `acquire`, and `recover` burning crew `rep` before validation

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. Unlike `recover` (`forged.cjs:403`), `project` (`494–495`), `acquire` (`563–564`), and `reduce-heat` (`582–583`) never check `args.coin <= rules.coinOf(data)` before shifting the roll result and clamping with `Math.max(0, ...)`. A scoundrel with 0 coin can pass `coin: 3` to force a free `critical`.
2. In `acquire` (`line 565`), `args.extraCoin` adds `+Math.floor(extraCoin / 2)` to asset quality but is neither validated against `rules.coinOf(data)` nor ever deducted from `data.coins` — passing `extraCoin: 20` grants +10 asset quality for free.
3. In `recover` (`line 381`), `await spendActivity(...)` runs *before* validating `args.healer` (`line 386`) and `args.coin` (`line 403`). When paying with `pay: "rep"`, `spendActivity` (`lines 245–247`) immediately deducts and saves `crew.rep`. If `healer` or `coin` fails validation, the action throws while 1 crew rep is permanently destroyed.

**Source** `electron/forged.cjs:243–248, 381–403, 494–495, 563–565, 582–583`

**How to fix.** Validate `healer`, `coin`, and `extraCoin` (plus `pay === "coin"` cost) against `rules.coinOf(data)` *before* calling `spendActivity` or rolling dice across `recover`, `project`, `acquire`, and `reduce-heat`, and deduct both `coin` and `extraCoin` from `data.coins` in `acquire`.

**Fix verification.** With 0 coin, `project`/`acquire`/`reduce-heat` with `coin: 1` or `extraCoin: 2` throw; `recover` with `pay: "rep"` and an invalid `healer` leaves `crew.rep` unchanged.

---

### MVT-20261128-125 · Fate: `payInvokes` compares aspect objects by reference (`used === scene`), and `fateCombat.attack` burns invokes before checking `skips(target)`

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace · Residual of 086**

**Why it is a bug.**
1. `findAspect()` (`fate.cjs:54–57`) calls `sceneAspects(table)`, allocating fresh `{ id, name, invokes }` objects on every call. In `payInvokes` (`fate.cjs:158`), `free.filter((used) => used === scene).length` compares distinct object references and is therefore **always `0`**. Listing a 1-free-invoke scene aspect twice with `free: true` alongside a paid invoke deducts the character's fate point on line 162, burns the free invoke/boost on the first iteration of line 163, and then throws `"has no free invoke left"` on the second — aborting the roll while both the fate point and the boost remain permanently lost.
2. In `fateCombat.cjs:111–118`, `attack` calls `await fate.payInvokes(...)` on line 111 before checking `if (skips(target)) throw ...` on line 118. Attacking an already Taken Out or Conceded target throws after permanently spending the attacker's fate points and scene boosts.

**Source** `electron/fate.cjs:41–43, 54–57, 154–164` · `electron/fateCombat.cjs:110–118`

**How to fix.** Compare by ID (`used.id === scene.id`) at `fate.cjs:158`, and validate all free invokes before deducting fate points or mutating `fate-table`. Move `if (target && skips(target)) throw ...` above `fate.payInvokes(...)` in `fateCombat.cjs`.

**Fix verification.** Invoke a 1-free-invoke aspect twice with `free: true`: the first uses the free invoke and the second charges 1 fate point without throwing. Attack a Conceded target with an invoke: throws with 0 fate points and 0 boosts spent.

---

### MVT-20261128-126 · Ironsworn / Starforged: `resolveRoll` burns momentum using stale `burnOutcome` without re-validating live `data.momentum`

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** `makeMove` (`ironsworn.cjs:278–288`) caches `burnOutcome` from `data.momentum` at roll time. Later, `resolveRoll(table, record, true, from)` (`lines 351–357`) unconditionally sets `roll.outcome = roll.burnOutcome`, `roll.score = data.momentum`, and `data.momentum = rules.momentumReset(data)` without verifying that live `data.momentum` is still positive or still beats the challenge dice. If momentum drops to `-4` before resolving (e.g. via `inflict` or sheet edit), burning momentum still upgrades a miss to a Strong Hit with `score: -4` and resets momentum **upward** from `-4` to `+2`.

**Source** `electron/ironsworn.cjs:278–288, 346–359`

**How to fix.** Inside `resolveRoll` when `burn` is true, recompute the burn outcome from current `data.momentum` against `roll.challenge`, requiring `data.momentum > 0` and a strictly better outcome than `roll.outcome`, and throw if momentum can no longer be burned.

**Fix verification.** Roll a burnable miss at `+9` momentum, drop momentum to `-2`, then call `resolve` with `burn: true`: refused and momentum stays `-2`.

---

### MVT-20261128-127 · Creature drops (`ROLL_DRAG` / `ACTION_DRAG`) fail on Party Sheet rows, Character portraits, and Sheet BuffBars

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** `dropOnCreature()` (`drops.ts:46, 62`) builds the combat target solely as `to.entryId ? { targetId: to.entryId } : { tokenId: to.tokenId }`, completely ignoring `to.recordId`. Both `PartySheet.tsx:224` (`{ recordId: member.id }`) and `SheetFrame.tsx:109` (`{ recordId: record.id }`) pass only `recordId`, sending `{ tokenId: undefined }` which the server rejects even when the character is on the combat tracker. In addition, `PartySheet.tsx:224` and `BuffBar.tsx:89` omit `entryOfRecord` from `send`, so dropping an attack/damage/spell (`ACTION_DRAG`) leaves `source = undefined` (`drops.ts:59`), skips retargeting, and fires against the attacker's *previous* targets instead of the dropped-on creature.

**Source** `src/effects/drops.ts:44–68` · `src/party/PartySheet.tsx:221–225` · `src/core/frame/SheetFrame.tsx:109` · `src/effects/BuffBar.tsx:86–90`

**How to fix.** In `drops.ts`, resolve `const targetEntry = to.entryId ?? (to.recordId ? send.entryOfRecord?.(to.recordId) : undefined);` and use `targetEntry ? { targetId: targetEntry } : { tokenId: to.tokenId }` for both `ROLL_DRAG` and `ACTION_DRAG`. Pass `entryOfRecord` (or use `creatureDrop(session, ...)`) in `PartySheet.tsx:224` and `BuffBar.tsx:89`.

**Fix verification.** Drag a chat damage roll and a weapon attack onto a Party Sheet row, a Character Sheet portrait, and a Sheet BuffBar: each targets and applies to that character's combat tracker entry.

---

### MVT-20261128-128 · Inline action links (`[[/check]]`, `[[/save]]`, `[[/skill]]`) silently skipped without the letter `d`, and `FormattedText` freezes stale `onOpen` / `onLink` closures

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. Both `inlineRollNodes()` (`InlineRolls.tsx:85`) and `markInlineRolls()` (`InlineRolls.tsx:172`) short-circuit with `if (!/d|&Reference/i.test(...))` before calling `splitActionLinks()`. Action links like `[[/save wis 13]]`, `[[/skill perception 12]]`, `[[/check str 15]]`, `[[/save con 14]]`, and `[[/skill stealth 15]]` contain no `d`, so whenever their text node contains no unrelated `d` (e.g. `"Make a [[/save wis 13]] or fail."`), they render as raw literal text instead of clickable chips.
2. `FormattedText` (`Records.tsx:581–590`) memoizes its rendered React tree with `useMemo(..., [text])`, freezing the initial `onOpen` and `onLink` closures into every `<LinkChip>` and `<a className="record-link">`. Because `windows.open` closes over the `windows` array (`Windows.tsx:201–222`), clicking a link in an open Note a second time after minimizing, covering, or popping out the target window uses a stale `windows` list and fails to restore/focus it (or opens a duplicate popup). Also line 584 renders plain-text notes without `inlineRollNodes()`.

**Source** `src/ui/InlineRolls.tsx:85, 172` · `shared/text/actionLinks.mjs:20` · `src/books/Records.tsx:581–590` · `src/ui/Windows.tsx:201–222`

**How to fix.** Change both guards in `InlineRolls.tsx:85, 172` to `if (!/d|\[\[\/|&Reference/i.test(...))`. In `FormattedText`, hold `onLink` and `onOpen` in a ref (`handlers.current = { onLink, onOpen }`) so memoized nodes call stable wrappers, and pass plain-text lines at `Records.tsx:584` through `inlineRollNodes(line, String(index))`.

**Fix verification.** Render `"Make a [[/save wis 13]] or fail."` in chat and a plain-text note (clickable chip appears); open a linked record from a note, minimize it, and click the note's link again (record restores and focuses).

---

### MVT-20261128-129 · Basic Fantasy Wizard clamps ability scores to `[3, 18]` on every keystroke, making two-digit scores (10–17) impossible to type

**High · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** `WizardBf.tsx:124` instructs players to type exchanged ability scores, but line 133 runs `Math.max(3, Math.min(18, Number(event.target.value) || 3))` on every `onChange`. Typing `15` fires `onChange("1")` → immediately clamped to `3`, then `5` → `"35"` → immediately clamped to `18`. Backspacing `12` to type `14` produces `"1"` → `3`, then `"34"` → `18`. No score from `10` through `17` can be entered by keyboard.

**Source** `src/characters/WizardBf.tsx:124, 133`

**How to fix.** Buffer typed text in local state (or use `<Field number />`) and clamp to `[3, 18]` on `onBlur`, `Enter` (with `!event.nativeEvent.isComposing`), and in `finish()`.

**Fix verification.** Clear a score box in the Basic Fantasy Wizard and type `14`: the box accepts `1` then `4` and commits `14`.

---

### MVT-20261128-130 · Pre-auth uncaught `new URL()` crash in `mcpServer.cjs`, unhandled HTTP rejections on `/table/fg-maps` & `/wizard-art`, and NAT-PMP double `socket.close()`

**Medium · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. `mcpServer.cjs:83` executes `new URL(req.url || "/", "http://127.0.0.1")` synchronously without `try/catch` before Host, Origin, or Bearer token checks. Any local process sending a malformed request target (e.g. `GET //% HTTP/1.1`) triggers an uncaught `TypeError [ERR_INVALID_URL]`.
2. In `tableServer.cjs`, neither `prepareModule(wanted).then(...)` on `/table/fg-maps` (`lines 2187–2203`) nor `wizardArtInked(...).then(...)` on `/wizard-art` (`lines 2256–2259`) has a `.catch()`, causing unhandled promise rejections and permanently hung HTTP responses on failure.
3. In `portMapping.cjs:132–151`, `natPmpAsk` calls `socket.close()` directly in `setTimeout`, `error`, and `message` handlers without a `settled` guard or `try/catch`, throwing `ERR_SOCKET_DGRAM_NOT_RUNNING` if two events fire.

**Source** `electron/agent/mcpServer.cjs:82–90` · `electron/tableServer.cjs:2187–2203, 2256–2259` · `electron/portMapping.cjs:132–151`

**How to fix.** Wrap `new URL(...)` in `mcpServer.cjs:83` in `try/catch` returning HTTP 400; attach `.catch(...)` returning HTTP 500 to both HTTP routes in `tableServer.cjs`; guard `socket.close()` with a `done` flag and `try/catch` in `natPmpAsk`.

**Fix verification.** Send `GET //% HTTP/1.1` to the MCP port (returns 400, process stays up); force a rejection in `prepareModule`/`wizardArtInked` (returns 500 cleanly).

---

### MVT-20261128-131 · Hidden-map and secret-roll artwork disclosure on `/table/record-art`, and door emotes/sounds leaking on held-back/restricted maps

**Medium · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. `/table/record-art` (`tableServer.cjs:2576`) authorizes players whenever `map.tokens().some(item => item.recordId === record.id && !item.hidden)` without checking `!hiddenFor(client)` (leaking token art from held-back or `sharedTo`-restricted maps). Also `addChat` (`line 1771`) calls `spokenArt.add(found.id)` even for `entry.secret === true` lines, letting players fetch a hidden creature's art after any GM-only roll or secret action.
2. When the GM clicks a door on a table map whose sharing is off (`sceneHiddenNow()`) or restricted (`sharedTo`), `map`'s `onDoor` (`tableServer.cjs:1099`) does not pass `secret: true` (unlike `prep`'s at line 1136), so `doorMoved` (`lines 1273–1305`) broadcasts `"DM opens the <kind> door"` and plays the door sound to all players.

**Source** `electron/tableServer.cjs:1099, 1273–1305, 1767–1774, 2570–2577`

**How to fix.** Gate the map-token check in `/table/record-art` with `!hiddenFor(client)`, and only call `spokenArt.add` when `!entry.secret && !entry.self && !entry.to`. In `doorMoved`, treat `sceneHiddenNow()` as `secret: true` and limit chat/sound broadcasts to seats where `!hiddenFor(client)` when `sharedTo` is set.

**Fix verification.** Turn Share off, open a door on the map, and make a secret roll as a hidden NPC: players receive no door chat/sound and get 404 on `/table/record-art` for both records.

---

### MVT-20261128-132 · Name-ban bypass via >24-char truncation or empty name, and kicked/banned sockets remain active during close handshake

**Medium · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. `tableServer.cjs:2941` checks `bannedAs(text(msg.name, ""), remote)` on the raw un-truncated, non-defaulted `msg.name`, whereas line 2975 defaults empty names to `"Player"` and truncates to 24 characters. A banned 24-character name can rejoin by appending a 25th character (bypasses line 2941, then gets sliced back to the banned name on line 2975); if `"Player"` is banned, joining with `name: ""` bypasses the ban and joins as `"Player"`.
2. `kick()` (`tableServer.cjs:5082–5097`) sets `client.leaving = true` and schedules `ws.close(4001)` in 50 ms without removing `ws` from `clients`, ignoring messages from `client.leaving`, or calling `ws.terminate()`. A client that ignores the Close frame stays active in `clients` for up to 30 seconds.

**Source** `electron/tableServer.cjs:2941, 2975, 5082–5097`

**How to fix.** Normalize and truncate the join name (with default) before `bannedAs` (and re-check after `accounts.signIn`). In `kick()`, drop messages/HTTP requests when `client.leaving` is true, remove the client from `clients` immediately, and `ws.terminate()` after a brief flush timeout.

**Fix verification.** Ban a 24-char name and try joining with a 25-char prefix (refused); kick a silent WebSocket and send a message immediately afterwards (ignored).

---

### MVT-20261128-133 · GM and reconnecting accounts locked out of full table (`MAX_CLIENTS`), loopback rate-limit locks out GM, and table-password joins never clear `misses`

**Medium · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** Although line 2938 states `"The GM's own window ... is never refused, and takes back its seat"`, `waitFor(remote)` (line 2947), `password` (line 2953), and `clients.size >= MAX_CLIENTS` (line 2959) run *before* `theHost && msg.rejoin === true` (line 2965) and before account reconnection eviction (line 3016). On a full table (16 seats), a reconnecting GM or account player is rejected with `"This table is full."` before their stale socket can be evicted, and 5 failed loopback passwords lock out the GM's own `hostToken`. Separately, `misses.delete(remote)` only runs on line 3005 (account sign-in), so non-account players who enter the right table password never reset their IP failure counter.

**Source** `electron/tableServer.cjs:2938–2972, 3004–3022`

**How to fix.** Exempt `theHost` from `waitFor(remote)` and `MAX_CLIENTS`, run `theHost && msg.rejoin` eviction before the capacity check, permit an authenticated account reconnect that will replace its own existing seat, and call `misses.delete(remote)` on successful table-password joins.

**Fix verification.** Fill 16 seats, drop and reconnect the GM (succeeds); enter 4 wrong passwords then the right password without an account, then 4 wrong passwords again (not locked out).

---

### MVT-20261128-134 · Host lifecycle leaks: stopping during `start-host` leaks port/lobby, `table.stop()` hangs on stalled sockets, and `accounts.cjs` mutates memory before `save()`

**Medium · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. In `backend.cjs:1045–1075` (`start-host`), `table = next` is set before awaiting `networkSnapshot()` (2.5 s) and `openPort()` (9 s). If the GM leaves while those awaits are pending, `stopTable()` stops `next` and sets `table = null`, yet lines 1053 and 1066–1075 do not check `table === next`, leaking a live UPnP port mapping (with renewal timer) and an active public `lobby.startListing` for a dead table. Also the `catch` block (`1077–1080`) doesn't clear `table`/`portMapping`/`listing`/`invite`.
2. `table.stop()` (`tableServer.cjs:5394–5405`) awaits `server.close()` after `ws.close(4003)` without terminating half-open sockets or calling `server.closeAllConnections?.()`. A single stalled client causes `main.cjs:629`'s 10-second quit timeout to kill the backend before `closeCampaign()` (leaves `hosting.lock`), `listed.stop()`, and `mapping.remove()` run.
3. `accounts.cjs:99–105, 129–143` mutates the in-memory `accounts` Map *before* calling `save()`, so a failed write or damaged `accounts.json` leaves ghost/deleted accounts in memory. Also `tableServer.cjs:2685–2699` resets passwords or removes accounts without kicking active sessions for that player.

**Source** `electron/backend.cjs:475–488, 1044–1082` · `electron/tableServer.cjs:2685–2699, 5394–5405` · `electron/main.cjs:624–635` · `electron/accounts.cjs:62–69, 99–105, 129–143`

**How to fix.** Re-check `if (table !== next)` after each `await` in `start-host` (closing any late `mapped` port) and clean up globals in `catch`; terminate lingering sockets and call `server.closeAllConnections?.()` after a 300–500 ms close grace period in `table.stop()`; rollback or write-before-commit in `accounts.cjs` and disconnect matching active seats on password reset or removal.

**Fix verification.** Cancel host during a delayed `openPort` stub (no port mapping or lobby listing left active); quit with a half-open TCP socket (stops in <1 s and cleans up `hosting.lock`); trigger a save failure in `accounts.cjs` (in-memory list unchanged).

---

### MVT-20261128-135 · Recent-feature edge cases: `window-state.json` startup clobber, Vision Preview stuck on in private image window, and unvalidated `kraken-folder`

**Medium · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. **`window-state.json` (`main.cjs:418–447, 474–481`):** `keepWindowState(win)` attaches `resize`/`move` listeners on line 481 *before* `ready-to-show` restores `maximized`/`fullScreen` (lines 474–480), so startup resize/DPI events can overwrite saved state with `maximized: false, fullScreen: false` via non-atomic `writeFileSync`. When an old monitor is unplugged (`!onScreen`, line 424), `width`/`height` are kept unclamped to the active display's `workArea`.
2. **Vision Preview in private image window (`tableServer.cjs:4577–4583`):** Opening a private prep image (`msg.prep: true`) resets `testing = false` but does **not** reset `previewing = false` (unlike `prep-close` lines 3977–3978). If Player Vision Preview was enabled, `sendMaps()` (`line 1502`) renders the prep image through `PREVIEW_SEAT`, showing a dark/empty view because the prep image has no player tokens.
3. **`kraken-folder` (`backend.cjs:1142–1146`, `kfolders.cjs:42–45`):** Unlike `content-open`, `kraken-folder` passes `kind` straight to `folderOf(kind)` (`FOLDERS[kind] ?? kind`), which runs `fs.mkdirSync(folder, { recursive: true })` and `shell.openPath(folder)` on any arbitrary path string.

**Source** `electron/main.cjs:418–447, 474–481` · `electron/tableServer.cjs:4577–4583` · `electron/backend.cjs:1142–1146` · `electron/kfolders.cjs:42–45`

**How to fix.** Call `keepWindowState(win)` inside `ready-to-show` after restoring maximized/fullScreen, write atomically via `.tmp` + `renameSync`, and clamp dimensions to primary `workArea` when `!onScreen`. Reset `previewing = false; previewAs = "";` at `tableServer.cjs:4578`. Validate `Object.hasOwn(FOLDERS, kind)` in `kraken-folder`.

**Fix verification.** Close maximized and relaunch (stays maximized); enable Vision Preview then open a private image (renders GM view, not black); call `kraken-folder` with an unknown path (rejected).

---

### MVT-20261128-136 · `updateGroup()` / `removeGroup()` orphan drawing and FX group references, leaking GM-only drawings and FX to players

**Medium · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** Drawings (`line.group`) and weather FX (`layer.group`) rely on `groupLets(item.group, seat)` (`mapState.cjs:748–752, 1392, 1394`) to hide GM-only groups (`players: false` or `shown: false`) from players. However, `updateGroup()` (`lines 2662–2663`) and `removeGroup()` (`lines 2673–2674`) only update/clear `.group` on `labelsHere()` and `tilesHere()`, ignoring `drawingsHere()` and `fxHere()`. Renaming a hidden group `"GM Secrets"` to `"GM Notes"` leaves its drawings and FX pointing to `"GM Secrets"` (no longer in `groupsHere()`), so `groupLets()` (`if (!group) return true;`) immediately exposes them to all players.

**Source** `electron/mapState.cjs:748–752, 1392, 1394, 2655–2676`

**How to fix.** Update `line.group` in `drawingsHere()` and `layer.group` in `fxHere()` inside both `updateGroup()` and `removeGroup()`.

**Fix verification.** Put a drawing and FX layer in a GM-only group (`players: false`), rename the group, and confirm neither appears in a player's `viewFor`.

---

### MVT-20261128-137 · `gridDistance3()` ignores gridless mode (`grid.type === 0`), shrinking 3D distance below 2D distance when elevation is added

**Medium · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Reproduced**

**Why it is a bug.** `gridDistance()` (`geometry.mjs:163`) forces `diagonal = "raw"` on gridless maps (`gridKind === "none"`), returning Euclidean distance. `gridDistance3()` (`geometry.mjs:245`) reads `diagonalRule(diagonal)` without checking for gridless mode. Reproduced directly in Node on a gridless map (`size: 100, distance: 5`, campaign diagonal `"1"`): two tokens 12.4 ft apart horizontally return `12.4` in `gridDistance`, but adding 2 ft of elevation returns **`10`** from `gridDistance3` (`round(12.4/5) = 2`, `round(2/5) = 0`, `max(2, 0) * 5 = 10` — shorter than the flat distance).

**Source** `shared/map/geometry.mjs:162–163, 241–253`

**How to fix.** In `gridDistance3()`, use `const rule = gridKind(scene) === "none" ? "raw" : diagonalRule(diagonal);`.

**Fix verification.** On a gridless map, `gridDistance3` for 15 ft horizontal / 20 ft vertical returns `25`, and 12.4 ft horizontal / 2 ft vertical returns `12.56` (`>= 12.4`).

---

### MVT-20261128-138 · `uvttBundle()` drops closing edge of `objects_line_of_sight` polygons, and `loadBundle()` drops percent-encoded or case-mismatched Foundry assets

**Medium · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. In Universal VTT (`.dd2vtt`), `objects_line_of_sight` entries are closed polygons (pillars, columns, boulders) whose last vertex wraps back to vertex 0 without repeating it. `uvttBundle()` (`importBundle.ts:419–427`) iterates `index + 1 < line.length` identically for open `line_of_sight` and closed `objects_line_of_sight`, dropping the closing wall segment on every object occluder so sight and movement pass through one side of every pillar.
2. `loadBundle()` (`importBundle.ts:251–264`) collects raw case-sensitive `baseName(src)` without `decodeURIComponent` and filters zip entries with `needed.has(baseName(name))`. Foundry scenes routinely percent-encode spaces/punctuation (`"maps/Goblin%20Cave.webp"` while the zip holds `"maps/Goblin Cave.webp"`), causing those backgrounds, tiles, and tokens to silently fail to load.

**Source** `src/foundry/importBundle.ts:228–264, 419–427`

**How to fix.** Emit the closing segment `(last → first)` for `objects_line_of_sight` arrays with `length >= 3` when endpoints differ. Normalize paths and basenames in `loadBundle`, `indexAssets`, and `assetFor` using safe `decodeURIComponent` + `.toLowerCase()`.

**Fix verification.** Import a `.dd2vtt` with a 4-vertex pillar in `objects_line_of_sight` (produces 4 wall segments) and a Foundry zip whose scene JSON references `"Goblin%20Cave.webp"` (loads `"Goblin Cave.webp"`).

---

### MVT-20261128-139 · Map Studio editor bugs: `agent.js:door` fails on closed-wall closing segments, `beta2.js` writes `NaN` on grouped Wall-tool resize/rotate, and `play.js:keyOfWalls()` caches stale LOS

**Medium · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. **`agent.js:door` (`studio/web/agent.js:265–274`):** `along(w)` loops `i = 2 .. points.length - 1` and omits the closing segment `(last → first)` of `closed` walls. Placing a door on the 4th wall of a rectangular room skips `razor()`, overlaying the door on top of an uncut solid wall that stays blocking even when open. Corner-aligned doors also fail the `w.points.length === 4` filter on line 273.
2. **`beta2.js` (`studio/web/beta2.js:97–110`):** Wall-tool walls group baked wall art with a `{ type: 'wall', points: [...] }` LOS wall. Multi-item `resize` (line 102) and `rotate` (line 109) only check `if ('x1' in o)`, hitting the `else` branch for `points`-based walls: `o.points` is never transformed (LOS detaches from the art) and `o.x = NaN, o.y = NaN` are written onto the wall.
3. **`play.js:keyOfWalls()` (`studio/web/play.js:220–237`):** Hashes only `p.walls.length`, `points.length + points[0] + points.at(-1)`, `st.doors`, and open count — omitting `w.type`, flags (`allow_vision`, `shadow`, `single_sided`, `closed`, `terrain`, `pit`), and interior vertices. Changing a wall to a window, toggling flags, or dragging an interior vertex serves stale cached visibility/light polygons in both the Lighting editor and Play Test.

**Source** `studio/web/agent.js:265–274` · `studio/web/beta2.js:29, 31, 97–110` · `studio/web/play.js:220–237`

**How to fix.** Include the closing segment when `w.flags.includes('closed')` and handle vertex-aligned splits in `agent.js:door`; add `Array.isArray(o.points)` transforms to both `resize` and `rotate` in `beta2.js`; include `w.type`, `w.flags`, and all `w.points` (or a wall revision counter) in `keyOfWalls()`.

**Fix verification.** Place a door on the closing edge of a closed room (wall is cut cleanly); rotate/resize a Wall-tool wall (LOS moves with art, no `NaN`); toggle a wall to a Window in Lighting/Play Test (light passes through immediately).

---

### MVT-20261128-140 · One-shot effects (`apply: "roll"|"once"|"action"`) never expire on spells, concentration checks, or non-5E rolls, and leak via module-global `usedNow`

**Medium · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** `effectBonus` and `effectDice` record one-shot effects in a module-global `usedNow = new Map()` (`combat.cjs:207`), but `spendApplied` (`lines 520–530`) is called only in `attack5e`, `damage5e`, and `api.save`. It is never called in `cast5e` (`3023–3034`), `concentrationCheck` (`1318`), `attack35`/`damage35`/`save35`, `attack2e`/`damage2e`/`save2e`, `attackBf`/`damageBf`/`saveBf`, `attackAstra`/`damageAstra`/`saveAstra`, `shipAttack`, or C&C `attack`/`damageRoll`. A one-shot `"ATK: 10"` or `"SAVE: 1d4"` effect applies indefinitely to every spell attack and concentration check, while the entry ID stays stuck in module-global `usedNow`.

**Source** `electron/combat.cjs:207–212, 294, 311, 520–530, 1318, 2604, 2852, 3023–3034, 4458`

**How to fix.** Move `usedNow` inside `createCombat` and call `spendApplied(entry, ...)` inside `save5e` and every `cast*`, `attack*`, `damage*`, and `save*` path that reads `effectBonus`/`effectDice`.

**Fix verification.** Put `{ label: "Guided; ATK: 10", apply: "once" }` on a 5E caster and cast `Fire Bolt` twice: `+10` applies on the first cast and the effect expires before the second.

---

### MVT-20261128-141 · Damage card overrides lose Temporary HP on `×0`, fire damage hooks when undoing a Heal card, and double-halve save-for-half damage

**Medium · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. Clicking `×0` on a Heal card (`combat.cjs:2758–2766`) computes positive `delta = 0 - (-healed)` and calls `woundsLanded` → `applyWounds`, triggering `wakeOnDamage`, clearing `stabilized`, forcing a Concentration check, eating Temporary HP instead of restoring wounds, and potentially firing `systemShock` just to cancel an accidental heal.
2. Clicking `×0` on a Damage card where Temporary HP absorbed part of the blow runs `applyWounds` with negative `delta`, which only subtracts `wounds` and never restores `temp` (and leaves `row.taken` desynced).
3. In `cast5e:3052` and `castText:3171`, save-for-half targets store the already-halved amount in `row.base` (`2725`), so clicking `×1` stays halved and clicking `×½` deals quarter damage.

**Source** `electron/combat.cjs:2723–2772, 3052, 3171`

**How to fix.** Store `{ woundsDelta, tempDelta }` (or pre-hit snapshot) per card target row so undoing/re-scaling restores `temp` accurately and reverses heals without firing damage hooks. Store un-halved `roll.total` as `row.base` and represent save-for-half with `row.mult = 0.5`.

**Fix verification.** Undo a Heal card on a concentrating Wizard (no Concentration check); undo a Damage card that soaked 5 temp HP (5 temp HP restored); click `×1` on a Fireball save-for-half target (applies full damage).

---

### MVT-20261128-142 · Dice & modifier parser bugs: `r=`/`rr=` corrupts `=` to `<=`, `!<=0` false error, `ms<=` inverts roll-under margins, `withDie` breaks `dl`/`dh`, and modifier stack breaks `NdS*M`

**Medium · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Reproduced**

**Why it is a bug.**
1. `dice.cjs:101, 116` converts `op === "="` to `"<="` for `rr=`/`r=` and `meets()` (`line 159`) has no `"="` branch. Reproduced in Node: `4d6rr=6` throws `"Those dice would be rerolled for ever."` and `4d6r=3` rerolls 1, 2, and 3 instead of only 3.
2. `dice.cjs:98` validates infinite explosion with `(explode.op === ">=" ? explode.n : explode.n + 1) <= 1` without checking operator direction. Reproduced in Node: `1d6!<=0` throws `"Those dice would explode for ever."` even though it can never explode, while `1d6!<=6` is allowed.
3. `dice.cjs:189` (`if (term.margin) sum -= term.margin.n`) ignores `term.margin.op`. Reproduced in Node: `1d20ms<=12` rolling `7` reports `-5` instead of `+5`.
4. `modifiers.cjs:57` skips die rewriting only for `/^[!xr]|^cs|^d\d/i`, missing `dl`/`dh`, so `withDie("4d6dl1", "adv")` produces `"5d6kh4dl1"`, where `kh4` is overwritten by `dl1`.
5. `modifiers.cjs:168` appends `+bonus` after trailing `*N`, turning `"3d6*10"` into `"3d6*10+2"` which fails `dice.cjs:149` (`Could not read "3d6*10+2"`). Also `damage === "max"` (`lines 175–187`) forgets to apply `result.multiplier`.

**Source** `electron/dice.cjs:96–103, 107–108, 114–116, 149–152, 159, 189` · `electron/modifiers.cjs:48–65, 168, 175–188`

**How to fix.** Support `"="` in `meets()` and keep `"="` in `r`/`rr`/`cs`/`cf`; validate infinite-explode/reroll per operator direction; compute `term.margin.n - sum` when `margin.op` is `<`/`<=`; include `^d[hl]?\d|^cf|^ms|^min|^max` in `modifiers.cjs:57`; insert modifier bonuses before trailing `*N` and multiply by `result.multiplier ?? 1` in max-damage mode.

**Fix verification.** Roll `4d6rr=6` (succeeds, never lands on 6), `1d6!<=0` (succeeds, never explodes), `1d20ms<=12` with forced `7` (margin `+5`), and `3d6*10` with `+2` modifier (parses cleanly).

---

### MVT-20261128-143 · Bookkeeping & Rest: multiclass Hit Dice pools never recover, Long Rest checks hunger before feeding, token `ends` effects ignored, manual `calendar.set` still burns rations, and multi-shot ammo under-spent

**Medium · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace · Includes residual of 049**

**Why it is a bug.**
1. **Multiclass Hit Dice (`bookkeeping.cjs:545–551, 684–698`):** `spendHitDie` increments both `packages[k].hdused` and `hitdice.used`, but Long Rest only decrements `hitdice.used` and never resets `packages.*.hdused`, permanently locking spent class Hit Dice pools.
2. **Hunger vs Exhaustion order (`bookkeeping.cjs:557–581`):** Exhaustion recovery checks `!(books.hungry > 0 || books.thirsty > 0)` at line 561 *before* `feed()` runs at line 581, denying recovery to a hungry character who now has food while granting recovery to an exhausted character with 0 food before `feed()` sees they are starving.
3. **Token rest effects (`bookkeeping.cjs:588–599`):** `endEffects` uses `endsHere` (checking `effect.ends`) for combat tracker entries (line 592), but line 595 for map tokens checks only `endsOnRest(effect.label, kind)`, leaving `ends: "short"|"long"` effects stuck on map tokens during out-of-combat rests.
4. **Manual `calendar.set` residual of 049 (`bookkeeping.cjs:290–316`, `calendar.cjs:91–107`):** `calendar.set` still does not sync `lastDay` in `bookkeeping.cjs`. Because `most = Math.ceil(minutes / 1440)` is `1` for any 10-minute advance, after setting the date forward (`lastDay < now`) or back (`lastDay > now`), advancing 10 daytime minutes without crossing midnight still triggers `feed()` for a full day. Switching to a lower-year calendar (e.g. Harptos 1492 → Greyhawk 576) also leaves `books.fedDay > day` permanently.
5. **Multi-shot ammo (`shared/bookkeeping/bookkeeping.mjs:180–192`):** Non-magazine multi-shot attacks (`shots > 1`) only read `choices[0]` (`fired = Math.min(shots, have)`) and return `{ ok: true }`, letting a 3-shot full attack fire 3 arrows while spending only 1 from a 1-arrow stack even when a second stack exists (or when out of ammo).

**Source** `electron/bookkeeping.cjs:218–219, 290–316, 545–599, 684–698` · `electron/calendar.cjs:91–107` · `shared/bookkeeping/bookkeeping.mjs:180–192`

**How to fix.** Recover `packages.*.hdused` on Long Rest; run `feed()` before exhaustion recovery; use `!endsHere(effect)` at `bookkeeping.cjs:595`; add a `dateSet()` hook from `calendar.set` that updates `lastDay` and clamps future `fedDay`/`wateredDay` (and only loop `ended` when a midnight actually crossed); loop across `choices` in `spendAmmo` for all `shots`.

**Fix verification.** Spend a multiclass Hit Die then Long Rest (pool recovers); set date forward 10 days then advance 10 minutes (0 rations eaten); make a 3-shot attack with stacks of 1 and 20 arrows (3 total arrows spent).

---

### MVT-20261128-144 · Calendar: Harptos holidays shift by a month or disappear across leap years, and `weekday()` hangs on large years / breaks below year 0

**Medium · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Reproduced**

**Why it is a bug.**
1. `monthsOf(calendar, year)` (`calendars.mjs:176`) filters out 0-day months. In Harptos, `Shieldmeet` (`days: 0, leap: 1`) exists at index `10` in leap years (`1492 DR`, 18 months) and disappears in non-leap years (`1493 DR`, 17 months), shifting `Eleasis`..`Nightal` down by 1 index. Reproduced in Node: `monthsOf(harptos, 1492)[17]` is `"Nightal"` while `monthsOf(harptos, 1493)[17]` is `undefined`, and index `11` shifts from `"Eleasis"` to `"Eleint"`. Because `addHoliday` (`calendar.cjs:159`) and `holidaysOn` (`calendars.mjs:239`) store and match this filtered index, holidays after Shieldmeet shift a full month or vanish for 3 out of every 4 years.
2. `weekday()` (`calendars.mjs:202–204`) loops `for (let y = 0; y < year; y++)`, and `calendar.set` (`calendar.cjs:100`) does not bound `year`. Setting `year < 0` skips the loop completely (breaking weekday continuity), and setting a large year (e.g. `50000000`) freezes the host on every `view()` call.

**Source** `shared/calendars.mjs:78, 174–177, 198–205, 236–240` · `electron/calendar.cjs:100, 155–166`

**How to fix.** Key holidays by month name (or unfiltered `calendar.months` index) instead of the filtered `monthsOf` index. Replace the `O(year)` loop in `weekday()` with `O(1)` leap-year arithmetic using Euclidean modulo for negative years, and bound `year` in `calendar.set`.

**Fix verification.** Add a Harptos holiday on 15th Nightal in `1492 DR` and advance to 15th Nightal `1493 DR` (holiday still matches); compute `weekday` for year `-1` and `10000000` in `<1 ms`.

---

### MVT-20261128-145 · Effects on immune creatures falsely announce success & leak `gmOnly` labels; Clocks truncate `rival`/`after` names at 20 chars & allow self-locking

**Medium · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. When a target is immune to an effect's conditions, `combat.putOn` (`combat.cjs:4103–4104`) posts `[IMMUNE]` and returns `{ immune: true, label }` (with `gmOnly: undefined`). `effects.cjs:125–132` does not check `placed.immune`, so it still posts `Effect ['<label>'] -> [to <name>]` — falsely reporting success and leaking a `gmOnly: true` effect label publicly to players because `placed.gmOnly` is `undefined`.
2. In `clocks.cjs`, clock names allow up to 80 chars (`line 25`), but `cleanClock` truncates `rival` and `after` to 20 chars (`lines 36–37`) *before* `add()` resolves them with `find(clock[key]).id` (`line 104`), failing on any referenced clock whose name exceeds 20 chars. Also `update()` (`lines 119–128`) neither resolves names, blocks self-referencing `after: clock.id` (permanently self-locking the clock at line 68), nor syncs reverse `rival` pointers.

**Source** `electron/effects.cjs:125–132` · `electron/combat.cjs:4098–4108` · `electron/clocks.cjs:25, 36–37, 68, 102–112, 119–128`

**How to fix.** Return early in `effects.cjs:125` when `placed?.immune` is true without calling `say()`. In `clocks.cjs`, resolve `rival`/`after` via `find()` before `cleanClock`, reject self-references/cycles in `add()` and `update()`, and synchronize reverse `rival` links.

**Fix verification.** Apply `{ label: "Frightened", gmOnly: true }` to an immune Undead (no public `Effect [...]` line); link a clock via `after` to a 30-char clock name (resolves cleanly) and try setting `after` to itself (rejected).

---

### MVT-20261128-146 · `content.cjs` `nextKey()` collides after deletion; `sellParcel()` cost regex wipes coins via `NaN -> null`; `records.cjs` `MAX_PLAYER_DATA` bypassed via merge patches

**Medium · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. `content.cjs:14` computes `nextKey` strictly as `id-${length + 1}` without checking if that key already exists. Adding `id-00001` and `id-00002` to a parcel or encounter, deleting `id-00001`, and adding a third item returns `"id-00002"` and deep-merges over the existing item/NPC (corrupting it with stale fields).
2. `party.cjs:629` matches item cost with `/([\d,.]+)\s*([a-z]+)/i`, which requires no digit. A cost like `"Approx. gp varies"` matches `". gp"`, producing `Number(".") = NaN`, setting `coins.GP = NaN`. When `records.update` runs `JSON.stringify` (`records.cjs:38`), `NaN` becomes `null`, **wiping out the parcel's existing GP** while deleting the item; `"See DMG, p. 120"` matches `", p"` and deletes the priceless item for `0 P`.
3. `records.cjs:336` checks `MAX_PLAYER_DATA` (256 KB) only on the incoming `patch.data`, not on the merged result (`line 349`), letting a player grow a note to the 2 MB `MAX_DATA_BYTES` cap (8× limit) across sequential small patches.

**Source** `electron/content.cjs:14, 330, 337, 422` · `electron/party.cjs:627–641` · `electron/records.cjs:38–41, 79, 336, 349`

**How to fix.** Loop `while (key in map) n += 1` in `content.cjs:14`; require digits (`/\b(\d[\d,]*(?:\.\d+)?)\s*([a-z]+)\b/i`) and `Number.isFinite(raw) && raw > 0` in `party.cjs:629–634`; enforce `MAX_PLAYER_DATA` on the post-merge `next.data` in `records.cjs:349`.

**Fix verification.** Delete `id-00001` from a 2-item parcel and add a 3rd item (gets `id-00003`); sell an item with `cost: "Approx. gp varies"` while holding 500 GP (item kept as unpriced, 500 GP intact); send two 200 KB patches to a player note (2nd patch refused).

---

### MVT-20261128-147 · Agent tool & store bugs: `kraken_character_refresh` corrupts PackGame sheets, `kraken_party_group_check` drops `members`/misroutes 5E, `books.cjs`/`packs.cjs`/`artPacks.cjs`/`soundCatalog.cjs` defects

**Medium · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. **`kraken_character_refresh` (`tools.cjs:333–368`):** Omits `packGame.isPg(record)`, falling through to C&C `siege().engine.derive(...)` with `{ replace: true }` and corrupting BECMI / Call of Cthulhu 7e sheets with C&C SIEGE fields.
2. **`kraken_party_group_check` (`tools.cjs:1657–1659`):** Routes attribute checks without `dc`/`mode`/`skill` to C&C's `party.groupCheck` even in non-C&C games and even when `args.members` is passed — silently dropping `members` and marking every 5E character as failed (`0 of N succeed`, because `dnd5e.cjs:71` returns `success: null` when `dc = 0`).
3. **`books.cjs` (`211, 497–500, 531`):** Shelf cache key omits `dir`/`file`, so moving a `.kpack` between subfolders serves the stale deleted path (`ENOENT`); `id` uses `path.basename(file)` without subfolder, so two packs sharing a filename in different game folders collide and drop the first.
4. **`packs.cjs` (`274–285`):** `gameFolder()` does not reject `"."` or `".."`, so a `.mod` declaring `<ruleset>..</ruleset>` writes its `.kpack` into the parent directory of `Packs/`.
5. **`artPacks.cjs` (`40–43, 51, 68, 132`):** `read()`/`locate()`/`has()` read `cache.get(file)` directly without `indexOf()`'s `size|mtimeMs` freshness check (corrupt reads after updating a pack on disk), and `indexOf` caches `{ manifest: null }` before parsing `kraken-pack.json`.
6. **`soundCatalog.cjs` (`19–35, 107–108, 327, 340–350`):** `Sword` precedes `Greatsword`, `Axe` precedes `Thrown` (`hand ?axe`), and `Goblin` precedes `Orc` (`hobgoblin`), shadowing those specific trigger folders; also `"sfx/Doors"` in `defaultTriggers` causes `soundFolders()` to emit a phantom missing folder with `what: ""` and `has: 0`.

**Source** `electron/agent/tools.cjs:333–368, 1657–1659` · `electron/books.cjs:211, 497–500, 531` · `electron/packs.cjs:274–285` · `electron/artPacks.cjs:40–43, 51, 68, 132` · `electron/soundCatalog.cjs:19–35, 107–108, 327, 340–350`

**How to fix.** Add a `packGame.isPg(record)` branch to `kraken_character_refresh` and refuse unknown rulesets; route `kraken_party_group_check` through `party.partyRoll` (or gate line 1658 on `!args.members?.length && ruleset === "Castles & Crusades"`); refresh `file` on `books.cjs` cache hits and disambiguate duplicate pack basenames; reject `.`/`..` and assert containment in `packs.cjs:gameFolder`; always validate via `indexOf(file)` in `artPacks.cjs` and cache only after manifest parse; reorder `Greatsword`/`Thrown`/`\bgoblin\b` and skip parent prefix `"sfx/Doors"` in `soundCatalog.cjs`.

**Fix verification.** Refresh a PackGame PC (keeps PackGame schema); call `kraken_party_group_check` in 5E with `members: [id]` (rolls only that member without false failure); swing a Greatsword (matches `Greatsword` trigger).

---

### MVT-20261128-148 · Additional ruleset calculation defects (5E FG import, 3.5E wizard/rules, C&C bags/art, 2E wizard, Forged XP, Ironsworn `track-mark`, PackGame HP)

**Medium · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Reproduced (partial)**

**Why it is a bug.**
1. **5E FG import (`shared/dnd5e/fgcharacter.mjs:39–40, 82–83`):** Writes `hp.temporary` and `deathsaves.fail` while `derive()` reads `hp.temp` and `deathsaves.failure` (dropping both to `0`), and line 40 drops `misc` bonuses on non-proficient skills.
2. **3.5E (`shared/dnd35/wizard.mjs:557–572, 1262`, `rules.mjs:154, 635, 787`):** `languageLimit` includes Speak Language ranks while `languageOptions` caps non-humans to 5–6 racial languages, permanently blocking `readyToCommit()`; `DIVINE` spell table (`rules.mjs:154`) is a no-op copy of `FULL` (missing 5–6 0-level and 5 1st–4th-level Cleric/Druid slots); `buildFromSpec` omits `Math.max(1, ...)` per-level HP for negative CON; `levelUp` ignores Level Adjustment `data.la` when setting `exp`.
3. **C&C (`electron/siege.cjs:195–196, 520, 545`, `shared/cnc/manifest.mjs:245`):** `withBagContents` checks `edit.string` for `"inventorylist.*.location"` while `cnc/manifest.mjs` lists it under `edit.text`, so dropping a backpack never drops its contents; `dropOnCharacter` sets `added = kind` (`"race"`/`"class"`), making `if (added === "package")` dead code so dropped C&C packages never assign portrait/token art.
4. **AD&D 2E Wizard (`shared/adnd2e/wizard.mjs:325–332, 807–814`):** `wealthGroup()` omits `"abjur"`, giving Abjurers Warrior gold (`5d4×10`) instead of Wizard gold (`(1d4+1)×10`); `SPELL_TABLES.wizard` stops at level 15, blocking Lv16–20 Wizards from picking 8th–9th-level spells.
5. **Forged XP overflow (`shared/forged/rules.mjs:292–305`, `electron/forged.cjs:724–736`):** Reproduced in Node: `markXp` at `6/8` + `4` returns `{ xp: 0, advanced: 1 }`, destroying the `2` overflow XP (`crew-xp` does the same).
6. **Ironsworn `track-mark` (`electron/ironsworn.cjs:549–556`):** Defaults `times = num(args.times, 1)` even when `args.ticks` is passed, so `{ track, ticks: 2 }` marks a full rank *plus* 2 ticks.
7. **PackGame HP (`shared/packgame/rules.mjs:692–726`):** `fromPregen` synthesizes `hp.rolls` without subtracting `fixedHp(cls, level)` past `abilityTo` (inflating high-level pregen HP) or handling `hpWanted <= conMod`; `levelUp` pushes `data.hp.total` as an unadjusted die roll when `hp.rolls` is absent, double-counting CON modifier.

**Source** `shared/dnd5e/fgcharacter.mjs:39–40, 82–83` · `shared/dnd35/wizard.mjs:557–572` · `shared/dnd35/rules.mjs:154, 635, 787` · `electron/siege.cjs:195–196, 520, 545` · `shared/cnc/manifest.mjs:245` · `shared/adnd2e/wizard.mjs:325–332, 807–814` · `shared/forged/rules.mjs:292–305` · `electron/ironsworn.cjs:549–556` · `shared/packgame/rules.mjs:692–726`

**How to fix.** Rename `temporary`→`temp` and `fail`→`failure` in `fgcharacter.mjs`; allow standard languages for Speak Language ranks, populate 3.5E `DIVINE` table, wrap per-level HP in `Math.max(1, ...)`, and add `data.la` in 3.5E `levelUp`; check both `string` and `text` in `withBagContents` and `source.type === "siegepackage"` at `siege.cjs:545`; add `"abjur"` to `wealthGroup` and source 2E wizard spell slots from `rules.mjs`; subtract `XP_TRACKS[track]` instead of zeroing in `markXp`/`crew-xp`; default `times` to `0` when `args.ticks !== undefined` in `ironsworn.cjs:551`; reconcile `fixedHp` and missing `hp.rolls` in `packgame/rules.mjs`.

**Fix verification.** Unit-test each calculation directly in Node against the expected numbers above.

---

### MVT-20261128-149 · `soundEngine.ts` fade-out listeners trigger spurious music skips, leak Web Audio nodes, and `startPlaced` races on rapid updates

**Medium · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. When music stops (`lines 288–294`) or switches tracks (`lines 315–319`), `old.element` continues playing during its 2.5–3 s fade-out without removing its `timeupdate` (4 s crossfade) or `ended` listeners or checking `music?.element === element`. Switching tracks within ~7 s of a non-looping track's end lets `old.element` fire `musicDone()` during fade-out, immediately skipping the newly started track.
2. `old.source` (`MediaElementAudioSourceNode`) and `old.gain` (`GainNode`) are never disconnected from `buses.get("music")` after fade-out, leaking connected nodes on every track change.
3. `startPlaced()` (`lines 134–157`) neither tracks in-flight fetches per `id` nor verifies `now.sound === want.sound` after `await buffer(want.sound)` (`line 141`), allowing duplicate playback or storing `sound: now.sound` with the old `AudioBuffer` so the new sound never plays.

**Source** `src/sound/soundEngine.ts:134–157, 287–345` · `src/ui/Desktop.tsx:494`

**How to fix.** Guard `next()` with `if (music?.element !== element) return;`; disconnect `old.source`/`old.gain` and clear `old.element.src = ""` after fade-out; track in-flight IDs and re-check `now.sound === want.sound && !placed.has(id)` after `await buffer(...)` in `startPlaced`.

**Fix verification.** Switch tracks with 5 s remaining on track A (track B does not skip); swap a placed sound's track rapidly twice (only the latest track plays).

---

### MVT-20261128-150 · Stale per-table state, `accountUi` queue, and asset caches leak across disconnect/campaign switches; manual dice capture stale WebSockets

**Medium · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. `useSession.ts:reset()` (`lines 627–656`) omits resetting `library`, `accounts`, `soundTriggers`, `bookShelf`, `bookSounds`, `bookPageStamps`, `bookContentsStamps`, `imageShown`, `calendar`, `clocks`, `krits`, `soundscape`, `sceneSound`, `ruleset`, `options`, `quickSlots`, `modifiers`, `templateAsk`, `floats`, `bubbles`, `gmTyping` (and `gmTypingTimer`), `rulerStore` (and its timers), `exploredStore`, `diceStore.disconnect()`, and `dicePacks`.
2. `accountUi.ts` never clears `pending` or its 600 ms timer on disconnect or in `adoptAccountUi()`, so pre-switch edits can flush to the next table/account; `accountUiChanged()` (`line 88`) also ignores `value === null`, failing to propagate key removals across tabs.
3. `models.ts:170` (`pictures`) and `soundEngine.ts:41` (`buffers`) are never cleared across table switches, and `dicePacks.ts:40–54` permanently caches rejected image Promises (one transient failure permanently breaks a picture dice set).
4. Manual dice `roll()` (`useSession.ts:1208`) and `siegeCheck()` (`line 1342`) capture `socket = socketRef.current` before awaiting `manualDice.ask(...)`. If the socket reconnects while the dialog is open, submitting calls `socket.send(...)` on the closed socket and drops the roll.

**Source** `src/session/useSession.ts:627–656, 1207–1230, 1341–1346` · `src/session/accountUi.ts:11–26, 54–56, 82–95` · `src/dice/dicePacks.ts:26–55` · `src/dice/models.ts:170–195` · `src/sound/soundEngine.ts:41`

**How to fix.** Reset all per-table state, timers, external stores, `accountUi` queue, `soundEngine` buffers, and `models` pictures on disconnect/connect; remove rejected promises from `dicePacks.ts`'s cache; use `send(...)` (reading live `socketRef.current`) after `manualDice.ask(...)`.

**Fix verification.** Switch between two campaigns with different calendars/books/clocks (no data leaks); reconnect while the Manual Dice dialog is open and submit (roll reaches the server).

---

### MVT-20261128-151 · Per-roll GPU memory leak in 3D dice (`insetFaceGeometry`, `InstancedMesh`, and `PMREMGenerator` render targets never disposed)

**Medium · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.** For gilded themes with face inlays (13+ built-in sets), `buildDie()` allocates an uncached `THREE.BufferGeometry` via `insetFaceGeometry(...)` for every face (up to 20 per d20, `models.ts:734`) and a fresh `THREE.InstancedMesh` for Reliquary gems (`models.ts:753, 809`). Removing landed dice (`DiceLayer.tsx:132`) or changing preview options (`DicePreview.tsx:45`) only calls `scene.remove(group)` without disposing those geometries or instanced meshes. Additionally, `pmrem.fromScene(...)` (`DiceLayer.tsx:59`, `DicePreview.tsx:33`, `trayArt.ts:41`) allocates a `WebGLRenderTarget` that is never disposed (`pmrem.dispose()` does not dispose returned targets), and `DiceLayer.dispose()` never disposes `catcher`'s geometry/material.

**Source** `src/dice/models.ts:729–753, 795–818` · `src/dice/DiceLayer.tsx:58–59, 68, 132, 302–315` · `src/dice/DicePreview.tsx:32–33, 44–49, 86–93` · `src/dice/trayArt.ts:40–41, 68–73`

**How to fix.** Cache `insetFaceGeometry` by `(kind, faceIndex, inset)` in `models.ts`, dispose per-die `InstancedMesh` instances on removal, and store + `.dispose()` the `WebGLRenderTarget` returned by `pmrem.fromScene(...)` and `catcher` on cleanup.

**Fix verification.** Roll 50 gilded d20s and toggle presets in `DicePreview`: `renderer.info.memory.geometries` stays flat instead of growing monotonically.

---

### MVT-20261128-152 · Vision preview (`gmSeat`) and party movement broken for keyboard/box/multi-drag; Home recent games skip lobby lookup; HTTPS hardcodes `ws://`/`http://`

**Medium · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. `MapView.tsx:2529` sets `canDrag = gm || gmSeat || token.mine || Boolean(token.party)`, yet three sibling checks still use `(gm || token.mine)`: keyboard movement (`lines 868, 874` — short-circuiting before `gmSeat` on line 877 so arrow keys pan instead of moving tokens in vision preview), Shift+drag box selection (`line 1983`), and multi-token drag (`line 2565`).
2. Home-screen recent games (`SetupScreen.tsx:531, 605`) call `join(game)` directly instead of `joinPast(game)` (used on the Join screen, line 614), skipping `addressOf(game.lobbyId)` and failing whenever a listed host's IP/port changes.
3. `SetupScreen.tsx:224, 666` anticipates `https://` hosting, yet `useSession.ts:1101, 1104` hardcodes `endpoint(..., "ws")` and `endpoint(..., "http")`, which browsers block as mixed content on HTTPS pages.

**Source** `src/table/MapView.tsx:868–879, 1983, 2529, 2565` · `src/setup/SetupScreen.tsx:224, 507–532, 605, 666` · `src/session/useSession.ts:1100–1105`

**How to fix.** Share one `canMove(token)` helper (`gm || gmSeat || token.mine || Boolean(token.party)`) across lines 868, 874, 877, 1983, 2529, and 2565; call `joinPast(game)` at `SetupScreen.tsx:531`; choose `"wss"`/`"https"` when `window.location.protocol === "https:"` in `useSession.ts`.

**Fix verification.** In GM Vision Preview, select tokens with Shift+drag and move them with arrow keys and multi-drag; click a listed recent game on Home whose port changed (resolves new port).

---

### MVT-20261128-153 · Sheet & Combat UI state bugs: 5E Spells stuck slot & crash, NPC secondary damage re-rolls primary weapon, Wizard Cancel opens wrong sheet, Cairn group check sends `"check"`

**Medium · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. **5E Spells upcast slot (`src/rulesets/dnd5e.tsx:39–40, 102–119`):** After casting a spell with an upcast slot that spends the last slot of that level, the `<select>` unmounts (or hides the option) while `slotFor[name]` stays set to the spent level, causing every subsequent Cast click to fail on the server until the sheet is reopened.
2. **5E Spells crash (`src/rulesets/dnd5e.tsx:15, 46`):** `titled(String(casting.stat ?? ""))` calls `word[0].toUpperCase()` without guarding `""`, throwing `TypeError` when `data.spellcasting` exists without `stat`.
3. **NPC secondary damage (`src/combat/CreatureDetails.tsx:37–46`):** For multi-clause actions like *Bite* (piercing hit + poison save damage), line 43 unconditionally routes *any* damage clause to `damage-roll` when an attack matches `rowName`, re-rolling primary Bite damage instead of calling `power-damage` for the secondary poison clause (ignoring `formula`, `damageType`, and tracked `powerSaves`).
4. **Wizard Cancel (`src/characters/CharacterPanel.tsx:31–46`, `Desktop.tsx:833`):** Cancelling a new Character Wizard sets `creating = false` with `selected = null`, falling back to `characters[0]` and triggering `onSheet(characters[0].id, ...)` — opening an unrelated character's sheet (or leaving a dead window when no characters exist).
5. **Cairn group roll (`src/party/PartySheet.tsx:122, 159–160, 404`):** `groupKind` initializes to `"check"`. In Cairn (whose only group roll is `"save"`), `<select>` displays `"Save"` so `onChange` cannot fire, while clicking Roll/Ask still sends `kind: "check"` instead of `groupRoll.kind` (`"save"`).

**Source** `src/rulesets/dnd5e.tsx:15, 39–46, 102–119` · `src/combat/CreatureDetails.tsx:37–46` · `src/characters/CharacterPanel.tsx:31–46` · `src/party/PartySheet.tsx:122, 159–160, 404`

**How to fix.** Clamp `chosenSlot` to `freeLevels.includes(slotFor[name]) ? slotFor[name] : 0` and guard `titled("")`; route only the primary pre-save damage clause to `damage-roll` and secondary/save damage clauses to `power-damage`; close the wizard window directly on cancel when `create` is true; use `groupRoll?.kind ?? groupKind` in `PartySheet.tsx:404`.

**Fix verification.** Spend the last Lv2 slot via upcast then click Cast again (uses Lv1); click Giant Spider's poison damage clause (rolls poison `power-damage`); cancel Character Wizard (window closes cleanly); run Party Sheet group roll in Cairn (sends `kind: "save"`).

---

### MVT-20261128-154 · Desynced `<select>` controls (Forged 2nd Trauma, Ironsworn Delve, 5E Level-Up ASI 20-cap) and dead Kraken links in book pages

**Medium · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. **Forged 2nd Trauma (`src/rulesets/forged.tsx:37, 46, 214–228`):** After marking `"Cold"`, it is filtered out of the `<select>` while `trauma` state remains `"Cold"`. The dropdown visually shows `"Haunted"` (so clicking it doesn't fire `onChange`), yet clicking **Mark** resubmits `"Cold"` and fails with an unhandled rejection.
2. **Ironsworn Delve (`src/ironsworn/IronswornWindows.tsx:78–79, 85–115`):** `theme`/`domain` initialize from `themes[0]`/`domains[0]` on mount only; opening `DelveWindow` before activating *Ironsworn Foes and Sites* leaves state `""` even after options populate, sending `{ theme: "", domain: "" }`.
3. **Level-Up ASI 20-cap (`src/characters/LevelUpDialog.tsx:71–78`):** Selecting a score of `19` under `+1 to two`, then switching to `+2 to one`, leaves `first` set to that `19` stat without checking `room(first, 2)`, submitting `{ asi: { [stat]: 2 } }` to raise a score to `21`.
4. **Book page Kraken links (`src/books/BookPages.tsx:253–256`, `electron/books.cjs:329–384`):** Dropping a Kraken link into an unlocked book page serializes `<link class="kraken" recordname="kraken:...">`, but locking the page renders server HTML where `books.cjs` has no `kraken` branch and emits `<span class="book-link dead">`, breaking every dropped link.

**Source** `src/rulesets/forged.tsx:37, 46, 214–228` · `src/ironsworn/IronswornWindows.tsx:78–79, 85–115` · `src/characters/LevelUpDialog.tsx:71–78, 120–156` · `src/books/BookPages.tsx:253–256` · `electron/books.cjs:329–384`

**How to fix.** Derive active `<select>` values from live filtered options in `forged.tsx` (and catch rejections on line 46) and `IronswornWindows.tsx`; enforce `room(first, 2)` and reset selections on mode toggle in `LevelUpDialog.tsx`; emit clickable `data-kraken` anchors in `books.cjs` and handle them in `Books.tsx:follow`.

**Fix verification.** Mark a second Forged trauma without changing dropdown; activate Delve module while DelveWindow is open and roll; toggle ASI mode from `+1/+1` with a 19 stat to `+2`; drop a note link into a book page, lock it, and click the link.

---

### MVT-20261128-155 · Map Editor FX brush mask toggle disabled, Grid reset leaves `sizeY`, and `App.tsx` leaks `prepUrls` blob URLs

**Low · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. `MapEditor.tsx:810` disables the FX `"Use mask"` checkbox via `disabled={!layer.mask.polygons.length}`, omitting `!layer.mask.strokes?.length` (unlike `"Clear mask"` at line 816). Painting a brush-only FX mask leaves the toggle permanently disabled.
2. `MapEditor.tsx:431` resets grid overrides without `sizeY: null`, leaving an unlinked cell height stuck after clicking `"Back to the map's own grid"`.
3. `App.tsx` allocates blob URLs in `prepUrls.current` during `openImage()` (`line 504`) but never revokes them on `closeImage()`, `playImage()`, disconnect, unmount, or the `onTable` early return (`lines 514–521`, after URLs were already created).

**Source** `src/table/MapEditor.tsx:431, 810` · `src/App.tsx:194–200, 502–521, 558–569, 619–621`

**How to fix.** Check `!layer.mask.polygons.length && !layer.mask.strokes?.length` at `MapEditor.tsx:810`; include `sizeY: null` at `MapEditor.tsx:431`; add a `revokePrep()` helper in `App.tsx` called on close, play, disconnect, unmount, and check `onTable` before creating blob URLs.

**Fix verification.** Paint a brush-only FX mask and toggle `"Use mask"` off; unlink grid height then reset grid (`sizeY` returns to square); open and close 10 images (no orphaned `blob:` URLs).

---

### MVT-20261128-156 · MOTD note drop leaks raw FG XML; QuickSlots drop dice labels/tags; `/rollon` flag parsing & missing CJK `isComposing` guards

**Low · Open · Filed 2026-11-28 15:55 PST (UTC-08:00) by Gemini 4 Neon · Source trace**

**Why it is a bug.**
1. `MotdWindow.tsx:24–31` copies `record.data.text` (FG formatted XML from `RichText`) verbatim into plain-text `motd.text`, exposing raw `<p>`, `<b>`, and `<link ...>` markup to players.
2. `QuickSlots.tsx:77–80` invokes `/roll ${link.formula}` and drops `link.label`, stripping `[DAMAGE] <type>` / `[HEAL]` tags and custom roll labels dragged into quick slots.
3. `chatCommands.ts:214–224` parses `/rollon` by running `/ -d(.+)$/` before `/ -c(.+)$/` without requiring whitespace after `-d`/`-c`, so `/rollon Rumours -d 2d6 -c Col1` swallows `-c Col1` into `dice`, and table names containing ` -d` or ` -c` (e.g. `"Loot -dark"`) are truncated.
4. `ChatDock.tsx:606–607` (`ExternalTower` x/y inputs) and `Settings.tsx:589` (`DiceHoldSetting` input) trigger on `event.key === "Enter"` without `!event.nativeEvent.isComposing`, cutting short CJK IME composition (violating the project's `CLAUDE.md` rule).

**Source** `src/notes/MotdWindow.tsx:24–31` · `src/ui/QuickSlots.tsx:77–80` · `src/ui/chatCommands.ts:214–224` · `src/ui/ChatDock.tsx:606–607` · `src/ui/Settings.tsx:589`

**How to fix.** Convert dropped note XML with `plainOf()` in `MotdWindow.tsx`; include `#${link.label}` (or pass `link.label` directly) in `QuickSlots.tsx`; tokenize `-d` and `-c` with whitespace boundaries in any order in `chatCommands.ts`; add `&& !event.nativeEvent.isComposing` in `ChatDock.tsx:606–607` and `Settings.tsx:589`.

**Fix verification.** Drop a formatted note on MOTD (clean plain text); drag a `[DAMAGE]` inline chip to a quick slot and click it (preserves label); run `/rollon Rumours -d 2d6 -c Col1` (passes `dice: "2d6", column: "Col1"`).

---

## Previous audit, filed 2026-11-19 19:10:06 PST (UTC-08:00)

**Filed 2026-11-19 19:10:06 PST (UTC-08:00).** Version `0.1.0-alpha.96` on local `main`, commit `349a424f3341eff8be2eff5bcf12aa987ef49ad1`, including local exporter edits. The previous source audit used `41617678` on November 6. There are 544 commits between those revisions. Local `main` was 43 commits ahead of its recorded remote-tracking branch when this review began.

**31 newly logged open findings** — 10 high, 19 medium and 2 low. The largest immediate risks are restoring the oldest retained backup (001), reporting a failed save as successful (006), and charging an entire season of rations across one midnight (008). For a 5E session, also see the trap save that turned a 17 into a 10 (009).

“Filed” is the Pacific time this finding was added to the report. It does not date when a defect entered the product. For example, the November 6 source already contains the basename-only asset lookup, XP rounding, and premature quest award logic described in 016, 014 and 013. Findings 028–029 cover the FG export utility as it stood in the working tree. The original November 6 text and its recorded closure status follow this audit.

**Status update, 2026-11-19 (Claude).** Scope for the public release is Maelstrom VTT itself; FG module and book conversion is out of scope. Fixed in local commit `5a5e2e4` (not pushed): the ten high findings 001–010 and the check runner 027, each with a regression check where noted below. 028–029 concern the FG exporter and are out of scope. 18 findings remain open: 011–026 (medium) and 030–031 (low).

**Status, 2026-11-20 (Claude).** Fixed today, each committed on local `main` (not pushed) with its commit in the Status column, and checked by the project's own checks (new regressions in check-session, check-cards, check-walls, check-campaign-files, check-bookkeeping, check-dnd5e, check-party, check-studio-bridge, check-tiles, check-chat-languages, check-ironsworn; verify-campaigns-ui and the new verify-table-toast-ui in the real app). Later the same day the last six and the rest of 087 were fixed too: nothing in the audit is open. 028 and 029 (the FG exporter) are out of scope for the public release.

**Follow-up, 2026-11-20 00:27:42 PST (UTC-08:00).** A second read-only audit is in the next section. In short: the 18 findings marked Open below are still open; five of the fixes are partial (004, 006, 007, 008, 009); and there are 62 new findings, 032–093. Where the paragraph above and the table below say "fixed" for those five, read "fixed in part".

| Fixed | How it is verified |
|---|---|
| 001, 002, 003 | `check-campaign-files`: the oldest of ten restored with its state, adventure and painted picture, then undone; a legacy backup restores old table with old sheets |
| 004 | `check-campaign-files`: the export carries the campaign's Maps folder. Rename moves it and duplicate copies it (source change, no separate test) |
| 005 | Source change: Map Studio open and save refuse a session from another campaign, and save checks again after the picture is written |
| 006 | Source change: manual save, the agent's save, duplicate, export and backups report a failed write; leaving or quitting writes a recovery copy |
| 007 | `check-campaign-files`: a truncated roster refuses the next account and is left byte-for-byte; a missing roster still starts fresh |
| 008 | `check-bookkeeping`: one hour across New Year eats one ration (fails on the old code); a date set by hand eats nothing |
| 009 | `check-dnd5e`: a save written "dex" adds the DEX save bonus |
| 010 | Source change: a new own map whose scene id another file already has gets a numbered name. Existing colliding pairs are not migrated |
| 027 | `scripts/run-checks.mjs` exits 1 and lists every failed or timed-out check |

## Follow-up audit, filed 2026-11-19 19:55:41 PST and completed 2026-11-20 00:27:42 PST (UTC-08:00)

Read-only audit of local `main` at `97bc97a` (the fix commit `5a5e2e4` plus its CHANGELOG entry). No application code was changed. Findings 032–057 were filed on 19 November at 19:55:41 PST; findings 058–093 were filed on 20 November at 00:27:42 PST, when the remaining area passes had reported and been checked. Each finding carries its own time.

**Is the existing list addressed? No.**

- **Still open, confirmed in the code at `97bc97a`:** all 18 of 011–026, 030 and 031. Nothing has been done on them. Re-run against the shared code: `xpShares(9, six members)` still gives 2,2,2,2,2,0; `assignedShares(5, "A, B")` still gives 2 each; 1 January 2026 still reads Friday.
- **Fixed and holding:** 001, 002, 003, 005, 010 (new maps only, as noted), 027. `check-campaign-files`, `check-bookkeeping`, `check-dnd5e` and `check-audit` all exit 0.
- **Fixed only in part:** 006 (see 032 and 036), 007 (see 037), 008 (see 049), 009 (see 033), 004 (see 050).

**62 new findings** — 7 high, 32 medium, 23 low. The ones to fix first: one malformed network message stops the host before the password is checked (058); the host's error messages are never shown at the table (032); a damage card's ×½ can bring a killed creature back (059); a token off the picture sees the whole map (060); trap saves in Castles & Crusades are still a bare d20 (033).

"Source trace" means I read every line on the path myself. "Reproduced" means I also ran the shared function. Nothing below was exercised in the running app.

| ID | Priority | Finding | Evidence | Status |
|---|---|---|---|---|
| MVT-20261119-032 | High | The host's error messages are never shown while seated, including "the campaign could not be saved" | Source trace | Fixed (c016d09) |
| MVT-20261119-033 | High | Trap saves are still a bare d20 in Castles & Crusades and for any creature not on the tracker | Source trace | Fixed (c016d09) |
| MVT-20261119-034 | High | Starforged legacy rewards are inverted (an epic vow pays 1 tick, a troublesome one 3 boxes) | Source trace | Fixed (c016d09) |
| MVT-20261119-035 | High | `kraken_character_refresh` runs the C&C rules over six other games' sheets and saves the result | Source trace | Fixed (c016d09) |
| MVT-20261119-036 | Medium | Leaving after a failed save writes a recovery copy of the old state, and nothing reads it | Source trace | Fixed (233fb21) |
| MVT-20261119-037 | Medium | A damaged account roster drops every account for the sitting: names lose their passwords | Source trace | Fixed (233fb21) |
| MVT-20261119-038 | Medium | A sheet field that only has the cursor in it writes its old value back, undoing a change made elsewhere | Source trace | Fixed (1a2220d) |
| MVT-20261119-039 | Medium | The tracker's HP, AC and Bonus boxes send every keystroke; clearing HP kills a wounded creature | Source trace | Fixed (1a2220d) |
| MVT-20261119-040 | Medium | A number field saves 0 for "1,200" | Source trace | Fixed (1a2220d) |
| MVT-20261119-041 | Medium | Fate: a second hit before the player absorbs is added into one hit | Source trace | Fixed (4a12191) |
| MVT-20261119-042 | Medium | 3.5E Strength to damage: penalties multiplied two-handed, slings get no bonus | Source trace | Fixed (4a12191) |
| MVT-20261119-043 | Medium | Forged in the Dark: an action roll whose clock is gone loses the roller's costs but charges the helper | Source trace | Fixed (4a12191) |
| MVT-20261119-044 | Medium | The assistant's file guard refuses record paths and misses Map Studio's file arguments | Source trace of the guard | Fixed (9a55208) |
| MVT-20261119-045 | Medium | `kraken_chat_send` with a link drops `to`: a whispered link goes to the whole table | Source trace | Fixed (9a55208) |
| MVT-20261119-046 | Medium | `kraken_token_move` with `ids` and `asPlayer` moves as the GM (no traps, no movement lock) | Source trace | Fixed (9a55208) |
| MVT-20261119-047 | Medium | A router port opened after the 9-second wait is never closed | Source trace | Fixed (9a55208) |
| MVT-20261119-048 | Medium | After a reload or reconnect, your own whispers and self-rolls are gone from your chat | Source trace | Fixed (1b30d4e) |
| MVT-20261119-049 | Low | A date set by hand leaves the ration clock stale | Source trace | Fixed (0f858a3) |
| MVT-20261119-050 | Low | Two campaigns with the same name share one maps folder; renaming one takes the other's maps | Source trace | Fixed (613bac5) |
| MVT-20261119-051 | Low | An unreadable `prefs.json` is treated as empty and overwritten | Source trace | Fixed (0f858a3) |
| MVT-20261119-052 | Low | `kraken_calendar` with `day` and no `month` lands in the first month | Source trace | Fixed (0f858a3) |
| MVT-20261119-053 | Low | `kraken_door` with an unknown `state` toggles the door and reports success | Source trace | Fixed (0f858a3) |
| MVT-20261119-054 | Low | `/w Ann, hello there` makes "hello" a recipient | Source trace | Fixed (0f858a3) |
| MVT-20261119-055 | Low | `/volume` with no number mutes the master volume | Source trace | Fixed (0f858a3) |
| MVT-20261119-056 | Low | Ironsworn: a player gets a free asset with `asset-add` and `free: true` | Source trace | Fixed (0f858a3) |
| MVT-20261119-057 | Low | Party parcel inputs are driven by the host's echo, so fast typing loses characters | Source trace | Fixed (fcf2a59) |
| MVT-20261120-058 | High | One malformed network message stops the host, before the table password is checked | Source trace | Fixed (c016d09) |
| MVT-20261120-059 | High | A damage card's ×½ or ×0 on a creature the roll killed heals it back | Source trace | Fixed (c016d09) |
| MVT-20261120-060 | High | A token off the map's picture sees the whole map through every wall | Reproduced | Fixed (c016d09) |
| MVT-20261120-061 | Medium | A player with no visible token of their own is sent the whole map | Source trace | Fixed (1a2220d) |
| MVT-20261120-062 | Medium | A player reads other people's whispers by naming a character "GM" or after theirs | Source trace | Fixed (1a2220d) |
| MVT-20261120-063 | Medium | A Map Studio save resets doors (locked, open, found, grouped) | Source trace | Fixed (accfc40) |
| MVT-20261120-064 | Medium | A Map Studio save rewrites lights and weather it does not understand | Source trace | Fixed (accfc40) |
| MVT-20261120-065 | Medium | Terrain and Pit walls drawn in Map Studio arrive switched off | Source trace | Fixed (accfc40) |
| MVT-20261120-066 | Medium | A line spoken in a language is plain text for everyone after the host restarts | Source trace | Fixed (1b30d4e) |
| MVT-20261120-067 | Medium | 5E spell attacks ignore the caster's attack effects (Bless, Bane) | Source trace | Fixed (4a12191) |
| MVT-20261120-068 | Medium | Healing from a spell or card does not stop a dying 3.5E or 2E creature bleeding | Source trace | Fixed (4a12191) |
| MVT-20261120-069 | Medium | An Armor Class of exactly 0 on a sheet is treated as missing | Source trace | Fixed (9d839b2) |
| MVT-20261120-070 | Medium | Basic Fantasy: a turn counted as one minute, spell slots off by one level | Source trace | Fixed (9d839b2) |
| MVT-20261120-071 | Medium | 3.5E saves rolled from the sheet ignore natural 1 and natural 20 | Source trace | Fixed (9d839b2) |
| MVT-20261120-072 | Medium | Act now during a tied initiative gives a second turn in the same round | Source trace | Fixed (9d839b2) |
| MVT-20261120-073 | Medium | Activating a book can replace another active book's records | Source trace | Fixed (bd344c6) |
| MVT-20261120-074 | Medium | "Back up now" can make no backup and say nothing | Source trace | Fixed (233fb21) |
| MVT-20261120-075 | Medium | Players can take off or pause any debuff on their own character | Source trace | Fixed (9a55208) |
| MVT-20261120-076 | Medium | The table map's picture is served to players while it is not shared | Source trace | Fixed (1a2220d) |
| MVT-20261120-077 | Medium | Hiding an unidentified name rewrites every string that contains it | Source trace | Fixed (9a55208) |
| MVT-20261120-078 | Medium | A hidden creature's death marker, with its name, goes to every player | Source trace | Fixed (1a2220d) |
| MVT-20261120-079 | Medium | A gridless map still measures in whole squares | Reproduced | Fixed (9a55208) |
| MVT-20261120-080 | Low | Only one map can be held back from players | Source trace | Fixed (a1e2f72) |
| MVT-20261120-081 | Low | The GM's ping on a private image shows on the players' map | Source trace | Fixed (a1e2f72) |
| MVT-20261120-082 | Low | Every token that shares the active creature's record is marked as the active turn | Source trace | Fixed (fac0a94) |
| MVT-20261120-083 | Low | Maps from a Fantasy Grounds module can share one scene id | Source trace | Fixed (ca5c032) |
| MVT-20261120-084 | Low | The assistant's conversation is unusable after a reply cut off mid tool call | Source trace | Fixed (fac0a94) |
| MVT-20261120-085 | Low | Forged in the Dark: downtime coin is never checked; assisting stresses anyone's scoundrel | Source trace | Fixed (fac0a94) |
| MVT-20261120-086 | Low | Fate: a free invoke listed twice spends then fails; a Will slot absorbs physical hits | Source trace | Fixed (dbf103f) |
| MVT-20261120-087 | Low | Four smaller combat rules errors (3.5E, C&C, Basic Fantasy, 5E) | Source trace | Fixed (fe194b7, 84add5a) |
| MVT-20261120-088 | Low | `kraken_template` place with `target` and no fight leaves the template, then errors | Source trace | Fixed (edf35d0) |
| MVT-20261120-089 | Low | Chat sent while reconnecting is dropped and the box cleared | Source trace | Fixed (cb962bf) |
| MVT-20261120-090 | Low | Two copies of the app can host and save the same campaign | Source trace | Fixed (cff0882) |
| MVT-20261120-091 | Low | Who understands a language is capped at 24 character names | Source trace | Fixed (cb962bf) |
| MVT-20261120-092 | Low | Every active book's file name is sent to players | Source trace | Fixed (cb962bf) |
| MVT-20261120-093 | Low | The wizard-art copy writes outside its folder for a crafted archive | Source trace | Fixed (cb962bf) |

### MVT-20261119-032 · The host's error messages are never shown while seated

**High · Fixed 2026-11-20 (c016d09) · Filed 2026-11-19 19:55:41 PST (UTC-08:00) · Source trace**

The host sends `{ type: "error", reason }` from 61 places in `tableServer.cjs`. The client stores the reason in `session.error`, and the only thing that renders `session.error` is the start screen, which is shown only when not connected. A seated GM or player therefore sees nothing. This includes the message added for 006: a failed `/save` now sends an error instead of "Campaign saved", and the GM is shown neither. The success notice is passed only to the map view, so with no map open `/save` gives no feedback at all.

**Source** `src/session/useSession.ts:799` · `src/App.tsx:525–529, 666` · `electron/tableServer.cjs:3005–3007`

**How to fix.** Render `session.error` (and `session.notice`) as a toast in `Desktop`, whatever is open, and clear it after a few seconds. Also add the error as a local chat line so it stays in the log.

**Fix verification.** With no map open, force a failed save and a refused action (`/kick` with a wrong name): each reason is on screen.

### MVT-20261119-033 · Trap saves are still a bare d20 in C&C and for any creature not on the tracker

**High · Fixed 2026-11-20 (c016d09) · Filed 2026-11-19 19:55:41 PST (UTC-08:00) · Source trace**

The fix for 009 maps "dex" to Dexterity inside `save5e` only. Two cases from the original finding remain:

- **Castles & Crusades.** `combat.save` throws "Pick an attribute." for anything not in the six full names. `resolveTrap` swallows that and rolls `1d20` against the number in Save DC, which in C&C is the challenge level. A CL 3 trap is saved on a 3 or better, about 90% of the time, with no attribute bonus, level or prime.
- **Any game, creature not on the tracker.** `rollSave` only asks the game for a save when the token has a tracker entry. Traps are mostly sprung while exploring, with no fight running, so those saves are a bare d20 too. `apply` adds the creature to the tracker afterwards, for the damage only.

**Source** `electron/tableServer.cjs:925–941, 957–961` · `electron/combat.cjs:3727–3728, 2376–2378` · `studio/web/regions.js:117–118`

**How to fix.** Resolve the save name once per ruleset in `combat.save` (the same prefix rule for C&C's `STATS`). In `rollSave`, add the token's record to the tracker before the save, as `apply` already does before damage. Report an unknown save name to the GM instead of rolling a flat d20 silently.

**Fix verification.** C&C: a prime Dexterity save against CL 3 from a trap equals the tracker's own save on the same forced die. 5E: a character not on the tracker gets the save bonus.

### MVT-20261119-034 · Starforged legacy rewards are inverted

**High · Fixed 2026-11-20 (c016d09) · Filed 2026-11-19 19:55:41 PST (UTC-08:00) · Source trace**

`TICKS` is the progress a mark adds by rank (troublesome 12 … epic 1). `vowReward` and the `forge_a_bond` branch reuse it for the legacy track reward, which runs the other way. Fulfilling an epic vow marks 1 tick; a troublesome one marks 12 ticks (3 boxes, 6 experience). The game's own text in `games/ironsworn/rules-text.mjs:87` gives the right table: troublesome 1 tick, dangerous 2 ticks, formidable 1 box, extreme 2 boxes, epic 3 boxes.

**Source** `shared/ironsworn/rules.mjs:55, 252–257` · `electron/ironsworn.cjs:147–168`

**How to fix.** Add `LEGACY_TICKS = { troublesome: 1, dangerous: 2, formidable: 4, extreme: 8, epic: 12 }` and use it in the Starforged branch of `vowReward` and in `forge_a_bond`. The "one rank lower on a weak hit" step is already right.

**Fix verification.** A strong hit on an epic vow marks 12 ticks on Quests; on a troublesome vow, 1.

### MVT-20261119-035 · `kraken_character_refresh` runs the C&C rules over other games' sheets

**High · Fixed 2026-11-20 (c016d09) · Filed 2026-11-19 19:55:41 PST (UTC-08:00) · Source trace**

The tool branches on 2E, Basic Fantasy, 3.5E and 5E, then falls through to the SIEGE engine's `derive` and saves the result with `replace: true`. A Traveller, Apeira Astra, Cairn, Fate, Forged or Ironsworn character is rewritten as a C&C character (its `ac`, `slots` and attribute rows replaced or added). There is also no check that the record is a character, so an NPC or item id is rewritten the same way. The sheet's own edit path (`electron/siege.cjs:187–196`) dispatches all ten games.

**Source** `electron/agent/tools.cjs:320–348`

**How to fix.** Dispatch through the same per-game `derive` the sheet edit uses; refuse a record that is not a character and a ruleset with no engine.

**Fix verification.** Refresh a Cairn and a Traveller character: the data is unchanged apart from derived fields their own rules write.

### MVT-20261119-036 · Leaving after a failed save writes a recovery copy of the old state

**Medium · Fixed 2026-11-20 (233fb21) · Filed 2026-11-19 19:55:41 PST (UTC-08:00) · Source trace · Residual of 006**

Every leave and quit goes through `stopTable`, which flushes (ignoring the result), sets `table = null`, then calls `closeCampaign`. In `closeCampaign` the retry runs with no table, so `table.persisted()` is not included. If the retry succeeds it writes the last state that was saved, marks the campaign clean and returns: the unsaved changes are gone and nothing is reported. If it fails, the recovery file is written from the same old state. Nothing in the app reads `recovery/` or tells the GM it exists. A manual backup that could not save returns `null` and the menu shows no error.

**Source** `electron/backend.cjs:338–355, 358–366, 392–402`

**How to fix.** In `stopTable`, take `table.persisted()` once before the table is stopped and keep it; have the flush and the recovery copy use that snapshot. Return the failure to the window so Leave and Quit can say so, and offer any `recovery/<id>-*.json` when the campaign is next opened.

**Fix verification.** With writes to the campaign folder failing, change a token, then leave: the recovery file holds the moved token, the GM is told, and the next open offers it.

### MVT-20261119-037 · A damaged account roster drops every account for the sitting

**Medium · Fixed 2026-11-20 (233fb21) · Filed 2026-11-19 19:55:41 PST (UTC-08:00) · Source trace · Residual of 007**

The fix keeps the damaged file, but the store still starts empty. `accounts.has(name)` is then false for everyone, so a name that had a password can be taken by anyone at the table address, with that name's characters. The GM is told only on the console, or when they try to add an account. A player who types a password gets the GM's recovery text ("Restore accounts.json …") as the refusal.

**Source** `electron/accounts.cjs:36–64` · `electron/tableServer.cjs:2151–2184`

**How to fix.** Expose `damaged` from the store. While it is set, refuse player seats for names that own characters (or all player joins) with a short reason, and show the GM a notice when the table opens.

**Fix verification.** With a truncated roster, a join as a name that had an account is refused, and the GM sees why.

### MVT-20261119-038 · A focused, untouched sheet field writes its old value back

**Medium · Fixed 2026-11-20 (1a2220d) · Filed 2026-11-19 19:55:41 PST (UTC-08:00) · Source trace**

`Field` stops following the record while it has focus, and on blur saves whenever its text differs from the record's value. A player whose cursor is in Wounds while the GM applies damage from the tracker sees the old number, and clicking away saves it: the damage is undone without a word. This is the core field every sheet uses.

**Source** `src/core/fields/Field.tsx:11–17`

**How to fix.** Remember the value at focus (or set a dirty flag in `onChange`) and save only when the user changed the text. If the record changed underneath an unedited field, take the new value.

**Fix verification.** Focus Wounds, apply 5 damage from the tracker, blur: wounds keep the damage.

### MVT-20261119-039 · The tracker's HP, AC and Bonus boxes send every keystroke

**Medium · Fixed 2026-11-20 (1a2220d) · Filed 2026-11-19 19:55:41 PST (UTC-08:00) · Source trace**

Each change sends `Number(value) || 0`. Clearing the HP box of a wounded NPC to retype it sends `hp: 0`, which reads as Dead, and `leaveDeathMarkers` runs on every tracker change, so a death marker is left on the map (when markers are on) and stays after the new number is typed. A first digit below the wounds does the same.

**Source** `src/combat/CombatTracker.tsx:491, 497, 501` · `electron/tableServer.cjs:791–792, 809–832` · `shared/map/geometry.mjs:581–582`

**How to fix.** Keep a local draft and commit on blur or Enter, as `RoundBox` in the same file does.

**Fix verification.** Retype the HP of a wounded creature: one update is sent, and no marker appears.

### MVT-20261119-040 · A number field saves 0 for "1,200"

**Medium · Fixed 2026-11-20 (1a2220d) · Filed 2026-11-19 19:55:41 PST (UTC-08:00) · Source trace**

Number fields are text inputs saved with `Number(text) || 0`. "1,200", "2,5" or "12gp" is `NaN`, so 0 is saved and the old value is lost. XP and coin amounts are the likely victims.

**Source** `src/core/parts/FieldView.tsx:23` · `src/core/parts/Parts.tsx:778` · `src/books/RecordEditor.tsx:293`

**How to fix.** Strip thousands separators, parse strictly, and on `NaN` put the old value back without saving.

**Fix verification.** Typing "1,200" in XP saves 1200; typing "abc" leaves the old number.

### MVT-20261119-041 · Fate: a second hit before the player absorbs is added into one hit

**Medium · Fixed 2026-11-20 (4a12191) · Filed 2026-11-19 19:55:41 PST (UTC-08:00) · Source trace**

A PC's pending hit is one object. A second hit on the same track adds its shifts (2 then 3 becomes one 5-shift hit, which no single stress box covers); a hit on the other track replaces the pending one, which is lost. In Fate each hit is absorbed on its own.

**Source** `electron/fateCombat.cjs:148–154`

**How to fix.** Keep pending hits as a queue of `{ shifts, track, by }` and absorb the first.

**Fix verification.** Two hits of 2 and 3 are absorbed with the 2-box and the 3-box and no consequence.

### MVT-20261119-042 · 3.5E Strength to damage

**Medium · Fixed 2026-11-20 (4a12191) · Filed 2026-11-19 19:55:41 PST (UTC-08:00) · Source trace**

`Math.floor(str * 1.5)` is applied to penalties too, so Strength 8 with a quarterstaff is −2 where the rule gives −1 (only a bonus is multiplied). A sling is treated like a bow ("its penalty only"); the SRD gives a sling the full Strength modifier, as for thrown weapons.

**Source** `shared/dnd35/rules.mjs:275–278`

**How to fix.** `kind.twoHanded && str > 0 ? Math.floor(str * 1.5) : str`, and give `/sling/i` the full modifier.

**Fix verification.** Str 8 quarterstaff 1d6−1; Str 14 sling 1d4+2.

### MVT-20261119-043 · Forged in the Dark: a roll whose clock is gone loses the roller's costs

**Medium · Fixed 2026-11-20 (4a12191) · Filed 2026-11-19 19:55:41 PST (UTC-08:00) · Source trace**

The helper's stress is saved and the dice are posted, then `clocks.tick` throws for a clock that was removed, hidden or locked, before `save()` runs. The roller's push stress and desperate xp are never stored and the client gets an error.

**Source** `electron/forged.cjs:288–309` · `electron/clocks.cjs:73–76`

**How to fix.** Check the clock before any cost is paid, or `save()` before ticking and report a failed tick in chat.

**Fix verification.** A pushed, assisted roll naming a removed clock is refused before anyone pays, or completes with both costs stored.

### MVT-20261119-044 · The assistant's file guard refuses record paths and misses Map Studio's file arguments

**Medium · Fixed 2026-11-20 (9a55208) · Filed 2026-11-19 19:55:41 PST (UTC-08:00) · Source trace of the guard; the tools' arguments are as the area pass reported**

`touchesDisk` refuses any tool call whose input has a `path` string. Several tools use `path` for a record path inside a book (`kraken_library`, `kraken_table`, `kraken_story`, `kraken_record_duplicate`), so the in-app assistant cannot start a book's encounter or roll a book's table. The same guard checks `file` for `kraken_tile` only, so `kraken_map_studio` render, export and open take a disk path from the assistant.

**Source** `electron/assistant.cjs:47–52` · `electron/studio/agentTools.cjs:208–263` · `electron/agent/tools.cjs:2346`

**How to fix.** Replace the blanket rule with a list of disk arguments per tool, including Map Studio's `file` and `folder`.

**Fix verification.** The assistant can add a book's battle by its record path, and is refused a Map Studio render to a path.

### MVT-20261119-045 · `kraken_chat_send` with a link drops `to`

**Medium · Fixed 2026-11-20 (9a55208) · Filed 2026-11-19 19:55:41 PST (UTC-08:00) · Source trace**

With `link`, the tool calls `sayLink`, which accepts only `from`, `share` and `secret`. `to`, `kind`, `mood` and `lang` are dropped, so a whisper with a link is posted to every seat. The chat window's own path keeps `to` and `link` on one line.

**Source** `electron/agent/tools.cjs:708–710` · `electron/tableServer.cjs:3644–3650`

**How to fix.** Give `sayLink` the same `extra` object `say` takes and pass it from the tool.

**Fix verification.** A linked whisper to one player is not in another player's chat.

### MVT-20261119-046 · `kraken_token_move` with `ids` and `asPlayer` moves as the GM

**Medium · Fixed 2026-11-20 (9a55208) · Filed 2026-11-19 19:55:41 PST (UTC-08:00) · Source trace of the tool**

The single-token form moves as the token's owner when `asPlayer` is set. The group form passes the GM's seat, so the tokens do not spring traps or teleports and ignore a movement lock, although the description promises a player's move.

**Source** `electron/agent/tools.cjs:1161–1170, 1176`

**How to fix.** With `asPlayer`, move each token as its owner's seat and return `requested` and `sprang` per token.

**Fix verification.** A group move across a trap holds the token that stepped in.

### MVT-20261119-047 · A router port opened after the 9-second wait is never closed

**Medium · Fixed 2026-11-20 (9a55208) · Filed 2026-11-19 19:55:41 PST (UTC-08:00) · Source trace**

Hosting races `openPort` against a 9-second timer. When the timer wins, the GM is told the router took too long, but the mapping can still complete; its handle is discarded, so Leave never removes it and its renewal keeps running until the app exits.

**Source** `electron/backend.cjs:741–742, 405–407`

**How to fix.** Keep the `openPort` promise; when it settles late, remove the mapping at once, or adopt it if the table is still hosted.

**Fix verification.** With a stubbed router that answers after 10 seconds, the port is closed again.

### MVT-20261119-048 · After a reload, your own whispers and self-rolls are gone

**Medium · Fixed 2026-11-20 (1b30d4e) · Filed 2026-11-19 19:55:41 PST (UTC-08:00) · Source trace**

Chat lines store the sender's connection id, which is new on every connection. `seesLine` matches the sender by that id, so after a reload or a dropped connection the history sent on joining leaves out the whispers you sent and your self-rolls (the GM's self-rolls too).

**Source** `electron/tableServer.cjs:1154–1165, 2058`

**How to fix.** Store the sender's seat name (or `@gm`) on the line and match on that.

**Fix verification.** Whisper, reload, and the sent whisper is still in the log.

### MVT-20261119-049 · A date set by hand leaves the ration clock stale

**Low · Fixed 2026-11-20 (0f858a3) · Filed 2026-11-19 19:55:41 PST (UTC-08:00) · Source trace · Residual of 008**

`calendar.set` and a backwards `advance` never call `onTime`, so `lastDay` is not moved. After the date is set forward by hand, the next advance of any length eats a day's rations with no midnight crossed. After it is set back (or the calendar is changed to one with lower year numbers), each character's `fedDay` is in the future and nobody eats until the date passes it.

**Source** `electron/calendar.cjs:68–84, 96–99` · `electron/bookkeeping.cjs:215–217, 287–311`

**How to fix.** Tell bookkeeping when the date is set by hand: reset `lastDay` to the new day, and clamp a `fedDay`/`wateredDay` that is later than today.

**Fix verification.** Set the date forward a month, advance one hour: nothing is eaten. Set it back a month, cross a midnight: one ration.

### MVT-20261119-050 · Two campaigns with the same name share one maps folder

**Low · Fixed 2026-11-20 (613bac5) · Filed 2026-11-19 19:55:41 PST (UTC-08:00) · Source trace · Residual of 004**

Own maps live in `Documents/Kraken VTT/Campaigns/<display name>/Maps`, and names are not unique (`create` and `duplicate` do not check). Renaming one of two same-named campaigns moves the whole folder, and the other campaign's image records then name files that are gone. Deleting a campaign leaves its named folder behind for the next campaign of that name.

**Source** `electron/backend.cjs:506–518, 644–657, 672–678` · `electron/campaigns.cjs:65–81, 208–217`

**How to fix.** Key the folder by campaign id (with the name as a readable prefix), or refuse a duplicate name; on rename, move only the files this campaign's records name.

**Fix verification.** Two campaigns named alike each keep their maps after one is renamed.

### MVT-20261119-051 · An unreadable `prefs.json` is treated as empty and overwritten

**Low · Fixed 2026-11-20 (0f858a3) · Filed 2026-11-19 19:55:41 PST (UTC-08:00) · Source trace**

The loader swallows every read and parse error. The next colour or dice change writes a file holding one person, and everyone else's colours and dice looks are gone. This is the pattern 007 fixed for accounts.

**Source** `electron/prefs.cjs:55–66`

**How to fix.** Apply the `accounts.cjs` guard: tell missing from damaged, keep a copy, and do not write over a damaged file.

**Fix verification.** A truncated `prefs.json` is left byte for byte after a colour change.

### MVT-20261119-052 · `kraken_calendar` with `day` and no `month` lands in the first month

**Low · Fixed 2026-11-20 (0f858a3) · Filed 2026-11-19 19:55:41 PST (UTC-08:00) · Source trace**

`dayOf` uses `(args.month ?? 1)` and `args.day ?? 1`, though the schema says a missing month or day means today's. `set` with `day: 15` in mid-year jumps to the 15th of the first month; `note-add` writes on the wrong day.

**Source** `electron/agent/tools.cjs:1676–1686`

**How to fix.** Default the missing half from the current date.

### MVT-20261119-053 · `kraken_door` with an unknown `state` toggles the door

**Low · Fixed 2026-11-20 (0f858a3) · Filed 2026-11-19 19:55:41 PST (UTC-08:00) · Source trace**

`{ closed: 0, open: 1, locked: 2 }[args.state]` is `undefined` for "close" or "unlock", which `setDoor` treats as a toggle. A closed door opens and the tool reports success.

**Source** `electron/agent/tools.cjs:2045–2046`

**How to fix.** Throw when `state` is not one of the three words.

### MVT-20261119-054 · `/w Ann, hello there` makes "hello" a recipient

**Low · Fixed 2026-11-20 (0f858a3) · Filed 2026-11-19 19:55:41 PST (UTC-08:00) · Source trace**

After a comma, `splitNames` takes the next word as a name even when nobody has it. The whisper goes to `["Ann", "hello"]` with the text "there". A whisper to a name nobody has is sent with no warning.

**Source** `src/ui/chatCommands.ts:79–93`

**How to fix.** After a comma accept only a known name, else treat the rest as the message; say so when no recipient is at the table.

### MVT-20261119-055 · `/volume` with no number mutes the master volume

**Low · Fixed 2026-11-20 (0f858a3) · Filed 2026-11-19 19:55:41 PST (UTC-08:00) · Source trace**

`Number("")` is 0, which passes the range check, so the help line is never reached and the volume is set to 0.

**Source** `src/ui/chatCommands.ts:97–100, 331–336`

**How to fix.** Return `null` from `percent()` for an empty string.

### MVT-20261119-056 · Ironsworn: a player gets a free asset

**Low · Fixed 2026-11-20 (0f858a3) · Filed 2026-11-19 19:55:41 PST (UTC-08:00) · Source trace · Crafted client only**

The cost applies only to `advance`, and the `asset-add` guard tests the raw `args.free`, not the GM-gated `free`. A player's `asset-add` with `free: true` passes and costs nothing.

**Source** `electron/ironsworn.cjs:582, 598–600`

**How to fix.** `if (action === "asset-add" && seat.role !== "dm") throw …`.

### MVT-20261119-057 · Party parcel inputs are driven by the host's echo

**Low · Fixed 2026-11-20 (fcf2a59) · Filed 2026-11-19 19:55:41 PST (UTC-08:00) · Source trace; the lost keystroke depends on timing and was not exercised**

The parcel's coin and "give to" inputs take their value from the party view and send a patch on every keystroke. Until the host's reply arrives the box shows the old value, so a second key inside that gap replaces the first, and an input method's composition is broken.

**Source** `src/party/PartySheet.tsx:111, 374`

**How to fix.** Keep a local draft, commit on blur or Enter, and follow the prop only when not focused.

### MVT-20261120-058 · One malformed network message stops the host

**High · Fixed 2026-11-20 (c016d09) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace; the throwing expression run in Node**

`text()` and `num()` call `String(value)` and `Number(value)` on whatever JSON arrived. For an object whose `toString` is not a function, such as `{"toString":1}`, both throw. The WebSocket `message` listener has no `try/catch` and the backend process has no `uncaughtException` handler (`logFile.cjs:51` only logs), so the backend exits: the table stops, every player is dropped, and changes since the last save are lost. `{"type":"join","name":{"toString":1}}` throws at the ban check, which runs before the table password is tested, so anyone who can reach the port can do it. Joined seats can do the same through `chat`, `ping`, `ruler` and most sheet messages.

**Source** `electron/tableServer.cjs:112–120, 2074, 2101, 2113, 3465, 3509` · `electron/logFile.cjs:51` · `electron/main.cjs:80–87`

**How to fix.** Wrap the body of `onMessage` in `try/catch` (log it; close the socket when the seat has not joined). Make `text` and `num` accept only strings and numbers. Add an `uncaughtException` handler in the backend that logs, saves the hosted campaign and keeps running. Also put `accounts.signIn` at line 2156 inside a `try`, since its `save()` can throw.

**Fix verification.** Send each of those frames to a hosted table: the host keeps running and the other seats stay connected.

### MVT-20261120-059 · A damage card's ×½ or ×0 on a creature the roll killed heals it back

**High · Fixed 2026-11-20 (c016d09) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace**

`landOn` records the amount asked for (`row.taken = dealt.amount`), but `applyWounds` clamps wounds at the creature's maximum in 5E, Basic Fantasy, Traveller and Apeira Astra. `applyCard` then works from the difference. A 5 HP orc takes a 12-point roll and dies; the GM clicks ×½ for a forgotten resistance; `want` is 6, the difference is −6, and 6 wounds are taken back: the orc stands at 5/5. Six damage should still kill it. A character at 3/20 who took 10 and gets ×½ ends at 5 HP with death saves cleared.

**Source** `electron/combat.cjs:2270–2284, 2287–2317, 1076, 1080, 1085, 1092–1095`

**How to fix.** When a card first lands on a creature, keep a snapshot on the row (wounds, temporary hit points, death saves, `stabilized`). On a button, put the snapshot back and apply `want` fresh from it.

**Fix verification.** 5E: 12 damage on a 5 HP creature, then ×½, leaves it Dead. ×0 returns it to exactly its state before the roll.

### MVT-20261120-060 · A token off the map's picture sees the whole map through every wall

**High · Fixed 2026-11-20 (c016d09) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Reproduced against `shared/map/geometry.mjs`**

Sight is clipped to the scene's rectangle and assumes the viewer is inside it. With the viewer outside, the rays that miss the box run to a far reach and the polygon closes around the whole scene. In a 2000×1000 scene with one wall across it, a viewer 150 px left of the picture saw a point behind the wall; the same viewer inside did not. A player's token gets there when the GM parks the party beside the map, when it is moved off an edge with no wall, or when it stands in a Foundry scene's padding. That player is then sent every unhidden token, door and light, and the area is merged into their saved explored map. Only placing a token checks the bounds; moving one does not.

**Source** `shared/map/geometry.mjs:358–376, 486–489` · `electron/mapState.cjs:926–962, 1204, 1493`

**How to fix.** In `sceneSight`, return an empty polygon when the origin is outside the scene's bounds. Clamp a player's move to the scene rectangle in `stepToken`, as `place()` does.

**Fix verification.** A token outside the rectangle sees nothing behind a wall, and its player's explored map does not grow.

### MVT-20261120-061 · A player with no visible token of their own is sent the whole map

**Medium · Fixed 2026-11-20 (1a2220d) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace of the view; the player's own Remove button is as the map pass reported**

The player view takes `mine` from the tokens that are shown, and uses sight only when `mine` is not empty. When the GM hides a player's token, or the player removes it, `vision` is `null`: that player gets every unhidden token and door with no sight mask. The comment says a player with no token sees the whole map on purpose, but a hidden token is not "no token", and a player can bring it about themselves.

**Source** `electron/mapState.cjs:1199–1204, 1732–1743`

**How to fix.** Work out `mine` from every token the seat owns, hidden ones included. Give a seat whose character has entered the scene an empty sight rather than none.

**Fix verification.** Hide a player's token with sight on: their map goes dark instead of opening up.

### MVT-20261120-062 · A player reads other people's whispers by naming a character

**Medium · Fixed 2026-11-20 (1a2220d) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace**

A whisper reaches anyone who holds a character with the addressed name. The check that a player's character never takes another's name runs only on rename, only against other characters. Creating a character has no check, and nothing reserves "GM". A player who makes a character called `GM` receives every `/gm` whisper (the client sends `to: ["GM"]`); one named after another player or their character receives theirs and can speak as that name.

**Source** `electron/tableServer.cjs:53–60, 1159–1164` · `electron/records.cjs:308–312` · `src/ui/chatCommands.ts:184`

**How to fix.** One name check for create, rename, build and import: not another character's name, not a seat or account name, not GM, DM, Agent, Combat or Map. Refuse those as seat names at join. Send `/gm` to the GM's role, not to a name.

**Fix verification.** A player cannot create or rename a character to "GM" or to another character's name; a `/gm` whisper reaches only the GM and its sender.

### MVT-20261120-063 · A Map Studio save resets doors

**Medium · Fixed 2026-11-20 (accfc40) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace**

Door state at the table is kept by wall id, and the bridge gives every wall a new id on each save (`<id>-<n>` appended again each cycle). It exports the wall's design state, never the live one, and does not carry `found`, `group` or a wall the GM switched off. After any save of a played map, doors the GM locked or players opened go back to their design state, a revealed secret door is secret again, and a double door's two sides stop opening together.

**Source** `electron/studio/krakenBridge.cjs:44–54, 56–75` · `electron/mapState.cjs:1959`

**How to fix.** Keep ids stable through the round trip (reuse the id for a one-segment wall). Carry `found`, `group` and `hidden`. In `fromStudio`, move the old door states to the new ids.

**Fix verification.** Lock a door, reveal a secret door, save from Map Studio without touching them: both are as they were.

### MVT-20261120-064 · A Map Studio save rewrites lights and weather it does not understand

**Medium · Fixed 2026-11-20 (accfc40) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace**

`fromStudio` replaces the scene's lights and weather whole with what the bridge converts. Weather types the bridge has no name for (its table lists rain, snow, blizzard, fog, clouds and water) are deleted, and every surviving layer comes back with `players: true` and a plain inside mask. Lights keep only position, radius, colour, flicker or pulse, and on/off; any other setting a light had at the table is dropped.

**Source** `electron/studio/krakenBridge.cjs:80–104, 110–137` · `electron/mapState.cjs:1967–1968`

**How to fix.** Merge by id in `fromStudio`: keep table-only fields from the old record, and keep lights and layers the Studio project never held.

**Fix verification.** A GM-only weather layer and a light hidden from players are unchanged after an unrelated save.

### MVT-20261120-065 · Terrain and Pit walls drawn in Map Studio arrive switched off

**Medium · Fixed 2026-11-20 (accfc40) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace**

Map Studio's Terrain and Pit types carry the `hidden` flag (it hides the toggle from players). The bridge turns `hidden` on anything but a secret door or toggle wall into the table's `hidden: true`, which means the wall is off, so it blocks neither sight nor movement. Map Studio's own play test honours those walls, so the GM tests one thing and plays another.

**Source** `electron/studio/krakenBridge.cjs:64, 71` · `studio/web/los.js:8, 16`

**How to fix.** Do not map the flag to `hidden` for terrain and pit. Carry `allow_move` as the importer in `electron/importers/fgMaps.cjs` does.

**Fix verification.** A pit drawn in Map Studio stops a token at the table.

### MVT-20261120-066 · A line spoken in a language is plain text for everyone after the host restarts

**Medium · Fixed 2026-11-20 (1b30d4e) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace**

`savedChat` rebuilds each saved line from a fixed list of fields that has no `lang` or `understood`. After the campaign is closed and opened again, `heard` finds no language on the line and sends the words to every player. Read-aloud lines lose their kind and title the same way, and their text is cut to 500 characters.

**Source** `electron/tableServer.cjs:396–423, 880–887`

**How to fix.** Keep `lang`, `understood`, `title` and the read-aloud kind in `savedChat`, with the read-aloud length limit.

**Fix verification.** A line in Elvish is still garbled for a non-speaker after a restart.

### MVT-20261120-067 · 5E spell attacks ignore the caster's attack effects

**Medium · Fixed 2026-11-20 (4a12191) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace**

A weapon attack adds `effectBonus(source, "ATK", target)` and `effectDice(...)`. A spell attack rolls `1d20 + spellcasting.attack` only, so Bless and Bane do nothing to it.

**Source** `electron/combat.cjs:2433, 2523` (compare `2170–2173`)

**How to fix.** Build the spell attack's formula as `attack5e` does.

### MVT-20261120-068 · Healing from a spell or a card does not stop a dying creature bleeding (3.5E, 2E)

**Medium · Fixed 2026-11-20 (4a12191) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace**

The tracker's Heal box marks a creature healed in the dying range as stable. `healBy`, used by spells, cards and dropped rolls, does not. A 3.5E fighter at −8 cured to −3 still rolls the 10% each turn and loses hit points; a 2E character keeps bleeding.

**Source** `electron/combat.cjs:2261–2267, 3500, 974–987`

**How to fix.** Move the stabilise-on-heal line into `healBy` (or into `applyWounds` for healing).

### MVT-20261120-069 · An Armor Class of exactly 0 on a sheet is treated as missing

**Medium · Fixed 2026-11-20 (9d839b2) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace**

`ac: Number(data.ac?.total) || entry.ac` falls back to the value captured when the character joined the tracker. A 2E character who reaches AC 0 is attacked against the old AC; an Apeira Astra or Traveller character who takes their armour off keeps its protection.

**Source** `electron/combat.cjs:690`

**How to fix.** Use the sheet's value whenever it is a finite number.

### MVT-20261120-070 · Basic Fantasy: a turn is counted as one minute, and spell slots are off by one level

**Medium · Fixed 2026-11-20 (9d839b2) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace; the slot table read with Node**

A turn is 600 seconds only when the game's round is a minute, so in Basic Fantasy (10-second rounds, 10-minute turns) "1 turn" lasts 6 rounds where 60 is right, and turned undead flee for `turns × 10` rounds. Separately, `castText` uses `level` as the slot index for any game whose `spellcasting` is one object; Basic Fantasy's `perday[0]` is 1st level (a 1st-level Magic-User has `[1,0,0,0,0,0]`), so that caster is told there is no 1st-level spell left and others spend the next level up.

**Source** `electron/combat.cjs:2676–2677, 2052–2053, 2609–2613` · `shared/bfrpg/actions.mjs:14` · `shared/bfrpg/rules.mjs:519–521`

**How to fix.** Give each game a `turnSeconds`. Use `level − 1` for Basic Fantasy's slots.

### MVT-20261120-071 · 3.5E saves rolled from the sheet ignore natural 1 and natural 20

**Medium · Fixed 2026-11-20 (9d839b2) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace**

`check35` judges a save by the total alone. The tracker's `save35` applies the rule (a 1 fails, a 20 succeeds).

**Source** `electron/dnd35.cjs:51–52` (compare `electron/combat.cjs:1707–1708`)

**How to fix.** For a save without take 10 or 20, read the kept die and use the `save35` rule.

### MVT-20261120-072 · Act now during a tied initiative gives a second turn in the same round

**Medium · Fixed 2026-11-20 (9d839b2) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace; the tie order was not exercised**

Act now gives the creature the interrupted creature's initiative. Nothing records that it has acted. When others share that initiative and sort before it, the order runs on from the interrupted creature and reaches the act-now creature again, with its start-of-turn effects a second time.

**Source** `electron/combat.cjs:3127–3142, 3277–3297`

**How to fix.** Mark the round the entry acted in and skip it in `nextStep`, or sort an act-now entry directly after the one it cut in on.

### MVT-20261120-073 · Activating a book can replace another active book's records

**Medium · Fixed 2026-11-20 (bd344c6) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace; the empty prefix run in Node**

A book's record ids are `<slug of its name>:<FG path>`. The slug keeps only a–z and 0–9, so a name in Japanese, Russian, Chinese or Korean gives an empty prefix, and two long names can share their first 48 characters. `importModule` removes an existing record with the same id before creating its own, so the second book's `npc.id-00001` replaces the first's, and deactivating the second deletes it.

**Source** `electron/importers/fgModule.cjs:116–122, 436, 463, 488`

**How to fix.** Add a short hash of the full name to the prefix. Replace an existing id only when it came from the same book.

### MVT-20261120-074 · "Back up now" can make no backup and say nothing

**Medium · Fixed 2026-11-20 (233fb21) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace**

`backupCampaign` returns `null` when the save before it fails, when a copy fails, or when the campaign has no files yet. The menu ignores the value and redraws the unchanged list. A GM who presses it before a risky change believes a backup exists.

**Source** `electron/backend.cjs:358–371, 681` · `electron/campaigns.cjs:278–279` · `src/setup/CampaignMenu.tsx:199–203`

**How to fix.** For the manual action, throw with the reason and show it in the menu's note.

### MVT-20261120-075 · Players can take off or pause any debuff on their own character

**Medium · Fixed 2026-11-20 (9a55208) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace**

With the default "lights and conditions" setting, removing or pausing an effect classes anything that is not a light as a condition, so a player may take Bane off their own character although they could not put it on. Applying classes a label as a light when it has a `LIGHT:` part anywhere, so `Lamp; LIGHT: 1/1; ATK: 20` passes as a light with its bonus.

**Source** `electron/effects.cjs:80–86, 108, 129, 141–142`

**How to fix.** One classifier for apply, remove and update: a light only when every part is a light, a condition only when every part is a condition word, otherwise a buff or debuff.

### MVT-20261120-076 · The table map's picture is served to players while it is not shared

**Medium · Fixed 2026-11-20 (1a2220d) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace · Needs a deliberate request**

With Share off, a player is sent no scene, but `/table/image` checks only that the token belongs to some seat. A player who requests it with their own token gets the full picture.

**Source** `electron/tableServer.cjs:1537–1544`

**How to fix.** Find the seat by its token and answer 404 when it is a player and the scene is held back.

### MVT-20261120-077 · Hiding an unidentified name rewrites every string that contains it

**Medium · Fixed 2026-11-20 (9a55208) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace**

`hideNames` replaces the real name wherever it occurs in any string sent to players. With a token "Goblin" shown as "Small shape", an identified "Goblin Archer" reads "Small shape Archer", "Goblin 12" becomes "Small shape2" when "Goblin 1" is hidden, and ids, paths and sound names in the same message are rewritten too.

**Source** `electron/records.cjs:144–150` · `electron/tableServer.cjs:888–897`

**How to fix.** Replace on word boundaries, longest names first, and only in display fields.

### MVT-20261120-078 · A hidden creature's death marker, with its name, goes to every player

**Medium · Fixed 2026-11-20 (1a2220d) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace**

`leaveDeathMarkers` does not look at whether the token or tracker entry is hidden, and the player view filters markers only by the GM's mask. A hidden foe that dies leaves a named marker on every player's map.

**Source** `electron/tableServer.cjs:809–829` · `electron/mapState.cjs:1283`

**How to fix.** Skip the marker, or keep it GM-only, when the token or entry is hidden; leave the name out of the player view.

### MVT-20261120-079 · A gridless map still measures in whole squares

**Medium · Fixed 2026-11-20 (9a55208) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Reproduced against `shared/map/geometry.mjs`**

`pathDistance` means a gridless scene to be straight-line but calls `gridDistance`, which has no gridless branch. With the default diagonal rule, 300 by 400 px at 100 px per 5 ft reads 20 ft, the same as on a square grid; the straight line is 25 (which the "raw" rule gives).

**Source** `shared/map/geometry.mjs:126–142, 170–172`

**How to fix.** In `gridDistance`, treat grid type none as the raw measure.

### MVT-20261120-080 · Only one map can be held back from players

**Low · Fixed 2026-11-20 (a1e2f72) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace**

The held-back map is one id. Turning Share off on a second map, or sharing it, forgets the first, which is sent to players the next time it opens.

**Source** `electron/tableServer.cjs:3012–3014, 3453–3456`

**How to fix.** Keep a set of held-back scene ids.

### MVT-20261120-081 · The GM's ping on a private image shows on the players' map

**Low · Fixed 2026-11-20 (a1e2f72) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace**

A ping is broadcast to every seat with no scene id. The ruler beside it skips players when the GM is on a private image or the map is held back.

**Source** `electron/tableServer.cjs:3464–3469` (compare `4027–4032`)

**How to fix.** Apply the ruler's guard and send the scene id.

### MVT-20261120-082 · Every token that shares the active creature's record is marked as the active turn

**Low · Fixed 2026-11-20 (fac0a94) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace**

A token is active when its own entry is, or when its record is the active record. Four goblins placed from one record all light up.

**Source** `electron/mapState.cjs:1115`

**How to fix.** Use the record only when the active entry has no token.

### MVT-20261120-083 · Maps from a Fantasy Grounds module can share one scene id

**Low · Fixed 2026-11-20 (ca5c032) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace of the id**

The id is 16 characters of the book's name plus the map's name. Two maps with the same name in one book, or in two books whose names start alike, share walls, tokens, explored areas and a painted picture.

**Source** `electron/importers/fgMaps.cjs:282, 290`

**How to fix.** Build the id from the record's path and a hash of the full book name; keep the old id as an alias for maps already played.

### MVT-20261120-084 · The assistant's conversation is unusable after a reply cut off mid tool call

**Low · Fixed 2026-11-20 (fac0a94) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace of the order; the provider's refusal was not exercised**

The assistant's message, tool calls included, is stored before the cut-off check returns, so the history ends with tool calls that have no results. Later requests should fail until the GM resets.

**Source** `electron/assistant.cjs:217–222, 246–251`

**How to fix.** On a cut-off, drop the tool calls from the stored message or add an error result for each.

### MVT-20261120-085 · Forged in the Dark: downtime coin is never checked, and assisting stresses anyone's scoundrel

**Low · Fixed 2026-11-20 (fac0a94) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace · Agent tool or crafted client**

`coin` raises a downtime result by that many levels while the purse only clamps at 0. `assist` may name any scoundrel, who takes the stress with no say.

**Source** `electron/forged.cjs:396–397, 279–295`

**How to fix.** Refuse when the coin is not there; require the helper to be the seat's own or the GM's.

### MVT-20261120-086 · Fate: the same free invoke listed twice spends and then fails; a slot from Will absorbs physical hits

**Low · Fixed 2026-11-20 (dbf103f) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace**

Both entries pass the test for a free invoke before either is used, so the fate point is spent and the second use throws. `freeOf` returns every free consequence slot whatever the track.

**Source** `electron/fate.cjs:152–160` · `shared/fate/rules.mjs:153–161, 261`

**How to fix.** Count free uses per aspect before spending anything. Leave `mild2` out for mental hits and `mild3` for physical ones.

### MVT-20261120-087 · Four smaller combat rules errors

**Low · Fixed 2026-11-20 (fe194b7, 84add5a) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace**

- **3.5E:** a confirmed critical repeats the whole formula, so extra damage dice from effects are multiplied too. `electron/combat.cjs:1662–1674`
- **C&C:** a natural 20 that misses still rolls and applies a critical. `electron/combat.cjs:3601–3618`
- **Basic Fantasy:** an attack roll dropped on a creature as a hit stores the word "hit", which the damage roll reads as a miss. `electron/combat.cjs:3413–3414, 1946–1947`
- **5E:** a spell effect lasting days is put on for that many rounds. `electron/combat.cjs:2491`

**How to fix.** Repeat only the weapon's dice on a critical; require a hit for a critical; accept "hit" and "crit" in `damageBf`; add the day to the unit table.

### MVT-20261120-088 · `kraken_template` place with `target` and no fight leaves the template, then errors

**Low · Fixed 2026-11-20 (edf35d0) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace**

The template is placed before the tool looks for whose targets to set. With no tracker entry it throws, the template stays on everyone's map, and a retry stacks another.

**Source** `electron/agent/tools.cjs:2117–2127`

**How to fix.** Find the source first, or skip targeting and say so.

### MVT-20261120-089 · Chat sent while reconnecting is dropped and the box cleared

**Low · Fixed 2026-11-20 (cb962bf) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace**

`sendChat` returns without sending when the socket is not open, and the chat box clears the draft anyway.

**Source** `src/ui/ChatDock.tsx:1087–1088` · `src/session/useSession.ts:1271–1276`

**How to fix.** Keep the draft when nothing was sent, or disable the box while reconnecting.

### MVT-20261120-090 · Two copies of the app can host and save the same campaign

**Low · Fixed 2026-11-20 (cff0882) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace**

There is no single-instance lock, and "being played" is known only inside one process. Two windows hosting one campaign each write its whole state from their own memory; the last to save wins.

**Source** `electron/main.cjs` (no `requestSingleInstanceLock`) · `electron/backend.cjs:635–636`

**How to fix.** Take the single-instance lock, or a lock file in the campaign's folder while it is hosted.

### MVT-20261120-091 · Who understands a language is capped at 24 character names

**Low · Fixed 2026-11-20 (cb962bf) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace**

`understoodBy` keeps the first 24 characters that know the language, by name. In a campaign with more characters than that, a later one reads its own language as noise.

**Source** `electron/tableServer.cjs:873–879, 884–885`

**How to fix.** Work it out per reader when the line is sent.

### MVT-20261120-092 · Every active book's file name is sent to players

**Low · Fixed 2026-11-20 (cb962bf) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace**

`shelfView` filters pictures by seat but sends the whole active list, so players learn which adventure the GM has loaded.

**Source** `electron/tableServer.cjs:560`

**How to fix.** Send players only the active books that are shared.

### MVT-20261120-093 · The wizard-art copy writes outside its folder for a crafted archive

**Low · Fixed 2026-11-20 (cb962bf) · Filed 2026-11-20 00:27:42 PST (UTC-08:00) · Source trace · Crafted file only**

Entry names from the extension's archive are joined to the copy folder with no check for `..`.

**Source** `electron/wizardArt.cjs:30–45`

**How to fix.** Skip names with a `..` part, or check the resolved path stays inside the folder.

### Reported by the area passes, not confirmed by me

Each came back with a file and line; I did not read these myself. Treat them as leads.

| Area | Reported | Where |
|---|---|---|
| Maps | Players' sight keeps the old walls after a Map Studio save made while the image window is open | `electron/mapState.cjs:649–655, 1954–1973` · `electron/backend.cjs:487–492` |
| Maps | On a padded (Foundry) scene, changing the grid size moves the picture away from walls and tokens | `shared/map/geometry.mjs:6–12` |
| Maps | A token whose centre is on a wall's line slides into the wall from its free end | `shared/map/geometry.mjs:281, 304, 319` |
| Maps | A play-test token is left on the map when the image window closes | `electron/tableServer.cjs:1017–1027, 3025–3028` |
| Maps | Undo after a Map Studio save reverts all of its walls; map tile URLs revoked while in use | `electron/mapState.cjs:734–739, 2313–2337` · `src/table/mapTiles.ts` |
| Table | A full table refuses the GM's own window | `electron/tableServer.cjs:2119–2132` |
| Table | A tracker roll can go out with another seat's dice look | `electron/tableServer.cjs:686, 1226–1230, 2083` |
| Files | A player who owns a book's record can request any picture in that book | `electron/tableServer.cjs:1777–1810` |
| Files | Module pictures with non-ASCII names, `common.xml` modules and non-UTF-8 XML are misread | `electron/importers/fgModule.cjs:429–446, 574` |
| Files | A second copy of a module in the folder can shadow the real one | `electron/books.cjs:326–336` |
| Files | Chat logs and Map Studio settings are written in place | `electron/backend.cjs:433–449, 720–729` |
| Agent | `kraken_party_group_check` ignores `members` when the call uses `cl` | `electron/agent/tools.cjs:1451` |
| Rulesets | A Fate player can give their own character milestones; the 5E builder keeps gear it could not pay for; classic Ironsworn's action score is capped at 10 | `electron/fate.cjs:348–354` · `shared/dnd5e/rules.mjs:518–537` · `shared/ironsworn/rules.mjs:165` |
| Client | The Pictures window reopens by itself on the next join | `src/session/useSession.ts:556–580` · `src/ui/Desktop.tsx:528–530` |

### Coverage and limits of the follow-up audit

- **Read:** the host (`electron/`), the shared rules (`shared/`), the client (`src/`) and Map Studio's bridge and editor pages, in seven area passes, plus my own reading of the party, bookkeeping, calendar, accounts, campaign and backup code. Every numbered finding was then checked by me against the code at `97bc97a`.
- **Run:** `check-campaign-files`, `check-bookkeeping`, `check-dnd5e` and `check-audit` (all pass), and read-only Node calls against `shared/` for 014, 011, 030, 060, 070, 073 and 079.
- **Not done:** nothing was exercised in the running app, in a browser, or with several seats. The UI checks (`verify-*-ui`) were not run. No real campaign, roster or backup was opened.
- **Out of scope, as before:** the FG exporter (028, 029) and FG book conversion. The vendored `studio/web/vendor` file was not read.
- **Checked and clean:** explicit Enter handlers on text inputs all test `isComposing` (the only ones without it are number inputs and buttons). The agent bridge checks its token, Origin and Host on every request. Dice are rolled by the host, and a hidden roll sends players no values. The route file-serving code blocks path traversal.

## Second pass, 2026-11-20 (Claude)

A review of every change made for this audit (about 860 lines in 38 files, `97bc97a..HEAD`), looking for new bugs the fixes brought in, and a pass over the host's web routes, which no earlier pass listed.

| ID | Priority | Finding | Status |
|---|---|---|---|
| MVT-20261120-094 | Medium | Two campaigns that already shared a name (allowed until 050's fix) share one maps folder: renaming one moved that folder, and deleting one sent it to the recycle bin, taking the other campaign's maps | Fixed (4c92032) |
| MVT-20261120-095 | Low | 065's fix stops Map Studio switching terrain and pit walls off, but the 063 merge would carry the wrongly-off state of an existing map forward at its next save | Fixed (4c92032) |

**094.** `backend.cjs` `manageCampaign`: when another campaign has the same folder name (`campaigns.folderKey`), rename copies the folder instead of moving it, and delete leaves it in place. Checked with `check-campaign-files`.

**095.** `mapState.cjs` `fromStudio`: a GM's "switched off" is kept through a save except on terrain and pit (`invisible`) walls, which were switched off by the old bridge and not by a GM. Checked with `check-studio-bridge` and `check-map-play`.

**Looked at and sound.** The host's HTTP routes (`/table/image`, `/table/own-map`, `/table/fg-maps`, `/wizard-art`, `/wizard-text`, `/art/*`, `/book/*`, `/sound/*`, `/dice/*`, `/table/record-art`, `/table/token` and the static files): each checks the seat's asset token and its role where it matters; file names are kept inside their folders; the wizard's script calls are limited to a list of functions with their arguments quoted. The rest of the day's changes (the message guard, the seat stamp on chat lines, held-back maps, the ping's guard, damage cards, Act now, the toast, the sound engine's leave) read as intended.

## Findings by priority

| ID | Priority | Finding | Evidence | Status |
|---|---|---|---|---|
| MVT-20261119-001 | High | Restoring the oldest of ten backups deletes the selected snapshot | Reproduced | Fixed (5a5e2e4) |
| MVT-20261119-002 | High | A restore can combine an old table with newer character sheets | Reproduced | Fixed (5a5e2e4) |
| MVT-20261119-003 | High | Restoring a campaign leaves the newer painted map in place | Reproduced | Fixed (5a5e2e4) |
| MVT-20261119-004 | High | Renaming, duplicating or exporting a campaign breaks references to its own maps | Source trace and archive check | Fixed (5a5e2e4 + 613bac5) |
| MVT-20261119-005 | High | An old Map Studio session can save into the next campaign | Source trace | Fixed (5a5e2e4) |
| MVT-20261119-006 | High | The GM can see “Campaign saved” after the disk write fails | Source trace | Fixed (5a5e2e4 + c016d09, 233fb21) |
| MVT-20261119-007 | High | An unreadable account roster can be overwritten by the next account creation | Reproduced | Fixed (5a5e2e4 + 233fb21) |
| MVT-20261119-008 | High | Crossing New Year consumes up to 60 days of supplies at once | Reproduced | Fixed (5a5e2e4 + 0f858a3) |
| MVT-20261119-009 | High | The suggested 5E trap save ignores the character’s saving throw bonus | Reproduced | Fixed (5a5e2e4 + c016d09) |
| MVT-20261119-010 | High | Different owned maps can share one editable scene and painted image | Source trace | Fixed (5a5e2e4) |
| MVT-20261119-011 | Medium | Distributing assigned items can destroy or duplicate loot | Reproduced | Fixed (31f3530) |
| MVT-20261119-012 | Medium | Overlapping Distribute commands pay the same parcel twice | Reproduced | Fixed (31f3530) |
| MVT-20261119-013 | Medium | Awarding an empty party marks the quest as paid | Reproduced | Fixed (31f3530) |
| MVT-20261119-014 | Medium | Small XP awards can create extra experience | Reproduced | Fixed (31f3530) |
| MVT-20261119-015 | Medium | A rejected potion target still consumes the potion | Reproduced | Fixed (31f3530) |
| MVT-20261119-016 | Medium | A Foundry adventure can display the wrong map, token or tile artwork | Reproduced | Fixed (7815d33) |
| MVT-20261119-017 | Medium | Map Studio grid calibration does not reach the playable map | Reproduced | Fixed (accfc40) |
| MVT-20261119-018 | Medium | Removing the final painted object leaves its old image on the table | Reproduced in map state | Fixed (accfc40) |
| MVT-20261119-019 | Medium | A Map Studio save hides previously revealed traps | Reproduced | Fixed (accfc40) |
| MVT-20261119-020 | Medium | Sharing an inactive book can leave its rules records unloaded | Reproduced | Fixed (233fb21) |
| MVT-20261119-021 | Medium | A deactivated book can reload its records after campaign startup | Reproduced | Fixed (233fb21) |
| MVT-20261119-022 | Medium | Turning Repeat off does not stop shuffled or one-track folders | Reproduced | Fixed (1b30d4e) |
| MVT-20261119-023 | Medium | Stopping ambience during its first load can start it again | Reproduced with a delayed audio buffer | Fixed (1b30d4e) |
| MVT-20261119-024 | Medium | Leaving a table can leave its audio playing on the join screen | Source trace | Fixed (1b30d4e) |
| MVT-20261119-025 | Medium | A local chat command cuts the visible log down to 100 lines | Source trace | Fixed (c016d09) |
| MVT-20261119-026 | Medium | Read-aloud history carries over to another campaign in the same app | Source trace | Fixed (1b30d4e) |
| MVT-20261119-027 | Medium | The aggregate check runner exits successfully when a child check fails | Reproduced | Fixed (5a5e2e4) |
| MVT-20261119-028 | Medium | The FG exporter installs incomplete packs before checking them | Source trace of the working tree | Out of scope |
| MVT-20261119-029 | Medium | The FG exporter's grid toggle can click a different foreground window | Source trace of uncommitted edits | Out of scope |
| MVT-20261119-030 | Low | Gregorian dates display the wrong weekday | Reproduced | Fixed (0f858a3) |
| MVT-20261119-031 | Low | The version command still identifies the product as Kraken VTT | Source trace | Fixed (0f858a3) |

## Findings and verification criteria

The source locations refer to this checkout. Each verification criterion describes what a future fix should demonstrate.

### MVT-20261119-001 · Restoring the oldest of ten backups deletes the selected snapshot

**High · Fixed 2026-11-19 in commit 5a5e2e4 · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Reproduced**

With ten backups containing different state and map bytes, I selected the oldest. Restore returned that backup’s ID as a success. The state still contained revision 9 and the live bundle was gone. Creating the before-restore backup prunes the selected directory before the restore loop reads it. The existing campaign-files check restores the newest entry.

**Source** `electron/campaigns.cjs:298, 302–318`

**Fix verification.** Pin or stage the chosen snapshot before pruning. At the retention limit, restore the oldest entry and verify its state, records and exact bundle bytes, plus the ability to undo.

### MVT-20261119-002 · A restore can combine an old table with newer character sheets

**High · Fixed 2026-11-19 in commit 5a5e2e4 · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Reproduced**

I backed up a legacy state file with embedded records, then wrote a modern save with separate records. After restore the table said `old` and its only character said `new`. Restore leaves a newer records file in place when the selected backup lacks one. The loader gives that file precedence over the embedded records.

**Source** `electron/campaigns.cjs:138–146, 309–317`

**Fix verification.** Restore file presence as well as contents, including fallback copies that the loader might use. Round-trip both embedded and separate records.

### MVT-20261119-003 · Restoring a campaign leaves the newer painted map in place

**High · Fixed 2026-11-19 in commit 5a5e2e4 · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Reproduced**

A backup taken with an old painted image still displayed the new image bytes after restore. The backup contains state, records and the adventure bundle. Map Studio writes the painted image outside that set and reuses the same filename for each revision. Old wall and token positions can end up over newer terrain.

**Source** `electron/campaigns.cjs:254, 273` · `electron/backend.cjs:556–574`

**Fix verification.** Include referenced painted assets in the snapshot, or store immutable versions. Paint, back up, repaint and restore, then compare the restored image bytes.

### MVT-20261119-004 · Renaming, duplicating or exporting a campaign breaks references to its own maps

**High · Fixed 2026-11-20 (5a5e2e4) · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Source trace and archive check**

A Map Studio import stores the original under `Campaigns/<display name>/Maps` and saves only its filename in the image record. Rename changes the lookup directory. Duplicate copies the record and painted derivatives. Export walks the campaign data and painted-image directories. In the archive check the ZIP included the record and painted derivative but omitted the original. Even the painted-image route checks for the original first.

**Source** `electron/backend.cjs:493–500, 516–531` · `electron/campaigns.cjs:184, 208–216, 228–244` · `electron/tableServer.cjs:1453–1480`

**Fix verification.** Give owned assets stable campaign identity and include them in duplicate/export. Open an unpainted and a painted map after rename, from the duplicate, and from the exported files alone.

### MVT-20261119-005 · An old Map Studio session can save into the next campaign

**High · Fixed 2026-11-19 in commit 5a5e2e4 · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Source trace**

Studio sessions survive a campaign change. For a map adopted from disk, the stored scene passes directly into the currently hosted map store. Save writes the painted file using the originating campaign ID, then commits walls, regions and the picture reference to the currently hosted table. A retained editor URL or a save already rendering when the GM changes campaigns can split one edit across two campaigns.

**Source** `electron/studio/krakenBridge.cjs:241–248` · `electron/backend.cjs:474–480, 541–566` · `electron/mapState.cjs:1954–1974`

**Fix verification.** Bind open and save to the originating campaign and table instance. Recheck after asynchronous rendering. A pending save from A must never change B, including when the scene IDs match.

### MVT-20261119-006 · The GM can see “Campaign saved” after the disk write fails

**High · Fixed 2026-11-20 (5a5e2e4 + c016d09, 233fb21) · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Source trace**

The save routine catches filesystem errors and logs them. The manual save handler then sends success unconditionally. Autosave can retry while the table remains open, but leaving or quitting can discard the dirty in-memory state after another failed attempt. A backup or export that forces a flush can also read the older disk state.

**Source** `electron/backend.cjs:306–321, 336–355, 379–390, 607–611` · `electron/tableServer.cjs:3005–3006`

**Fix verification.** Return the write result to the GM. Exercise a failed write during manual save, quit and export. Only report success after the current records and state are durable.

### MVT-20261119-007 · An unreadable account roster can be overwritten by the next account creation

**High · Fixed 2026-11-20 (5a5e2e4 + 233fb21) · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Reproduced**

In a disposable roster I truncated the last byte. Reopening silently returned zero accounts. Creating one account replaced the file, and reopening showed only that new account. The loader treats every read and parse failure the same as first use.

**Source** `electron/accounts.cjs:33–58, 77–96`

**Fix verification.** Treat a missing roster separately from a damaged or inaccessible one. Preserve the original, report the error and block roster writes until recovery succeeds.

### MVT-20261119-008 · Crossing New Year consumes up to 60 days of supplies at once

**High · Fixed 2026-11-20 (5a5e2e4 + 0f858a3) · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Reproduced**

A Cairn character using the Greyhawk calendar had 100 rations at 23:00 on 28 Sunsebb, 576 CY. At 00:00 on 1 Needfest, 577 CY, only 40 remained. The day key uses `year × 1000 + dayOfYear`. The consumption loop treats the gap between those keys as elapsed days, stopping at 60. The same loop drops days beyond 60 on a genuine long advance.

**Source** `electron/bookkeeping.cjs:84–88, 286–296` · `electron/tableServer.cjs:846–851`

**Fix verification.** Count real crossed midnights using the selected calendar. Test one hour across a year boundary, a leap day, calendar changes and a deliberate 61-day advance.

### MVT-20261119-009 · The suggested 5E trap save ignores the character’s saving throw bonus

**High · Fixed 2026-11-20 (5a5e2e4 + c016d09) · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Reproduced**

On a tracked 5E character with a +7 Dexterity save, a forced 10 against DC 12 produced 17 and success through the tracker. The trap resolver on the same character with the Studio-suggested `dex` produced 10 and failure. Studio keeps the abbreviation, the 5E engine expects `dexterity`, and the resolver silently falls back to a flat d20. Automated traps can apply the wrong damage and condition.

**Source** `studio/web/regions.js:117–119` · `electron/mapState.cjs:517–519` · `electron/tableServer.cjs:925–941` · `electron/combat.cjs:2373–2389`

**Fix verification.** Resolve suggested names through the selected ruleset. Verify half damage and the failed-save effect on the same forced die, including saves made before a character joins the tracker.

### MVT-20261119-010 · Different owned maps can share one editable scene and painted image

**High · Fixed 2026-11-19 in commit 5a5e2e4 · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Source trace**

`Keep.png` and `Keep.webp` both become `own-keep`. So do punctuation variants such as `Lower_Keep.png` and `Lower-Keep.png`. The source files can coexist, but walls, regions, tokens and painted art use the same scene key. Painting one can change the picture served for the other.

**Source** `electron/backend.cjs:520–538, 558–562` · `electron/tableServer.cjs:1453, 1477–1481` · `electron/mapState.cjs:1954–1974`

**Fix verification.** Persist a unique scene ID on each owned image record and handle existing records. Import both formats, mark each differently and reopen both.

### MVT-20261119-011 · Distributing assigned items can destroy or duplicate loot

**Medium · Fixed 2026-11-20 (31f3530) · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Reproduced**

Splitting five rubies between two valid characters gave each two and emptied the parcel. In a second run, four opals assigned to one present and one absent name gave the present character two but left all four in the parcel for the absent name. A retry can therefore award six from an original stack of four.

**Source** `shared/party/party.mjs:21–32` · `electron/party.cjs:258–275`

**Fix verification.** Subtract the number actually delivered and retain the remaining count with any unresolved assignments. Check that inventory plus parcel totals remain constant.

### MVT-20261119-012 · Overlapping Distribute commands pay the same parcel twice

**Medium · Fixed 2026-11-20 (31f3530) · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Reproduced**

Two concurrent calls to the party command on a single 10 GP parcel credited one character with 20 GP and left the parcel at zero. Each call reads the balance before the other commits the deduction. The GM button remains enabled and the host dispatches the async commands independently.

**Source** `src/party/PartySheet.tsx:418` · `electron/tableServer.cjs:3431–3453` · `electron/party.cjs:246–300`

**Fix verification.** Serialize a distribution per party or atomically reserve its contents. Two overlapping commands must credit ten in total, including when one comes from the GM assistant.

### MVT-20261119-013 · Awarding an empty party marks the quest as paid

**Medium · Fixed 2026-11-20 (31f3530) · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Reproduced**

Awarding an 80 XP quest with zero party members returned “The party has no members.” The stored quest nevertheless had `awarded: 1`. The regular Award button can reach this path. Adding members later leaves the quest marked as already awarded. Encounter awards use the same function.

**Source** `electron/party.cjs:143–159` · `src/party/PartySheet.tsx:537–547`

**Fix verification.** Validate recipients first and commit the award flag with the XP updates. Retrying after adding the first party member should pay exactly once.

### MVT-20261119-014 · Small XP awards can create extra experience

**Medium · Fixed 2026-11-20 (31f3530) · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Reproduced**

A 9 XP award to six members calculated shares of 2, 2, 2, 2, 2 and 0. That credits 10 before any ruleset-specific bonus. The helper rounds each early share up and clamps a negative final remainder to zero.

**Source** `shared/party/party.mjs:5–12` · `electron/party.cjs:129–137`

**Fix verification.** Cap each share by the amount still available or use integer quotient and remainder. Check conservation over small awards and party sizes.

### MVT-20261119-015 · A rejected potion target still consumes the potion

**Medium · Fixed 2026-11-20 (31f3530) · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Reproduced**

Using the last healing potion on a token that had been removed returned “No such token.” The character’s inventory was already empty. Item use commits the reduced stack before it looks up the target or applies healing.

**Source** `electron/bookkeeping.cjs:147–184` · `src/session/useSession.ts:1235`

**Fix verification.** Validate that the recipient exists and can receive healing before spending. A failed or stale drop should leave both inventory and health intact.

### MVT-20261119-016 · A Foundry adventure can display the wrong map, token or tile artwork

**Medium · Fixed 2026-11-20 (7815d33) · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Reproduced**

I loaded a small ZIP with two scenes pointing to `assets/one/map.webp` and `assets/two/map.webp`. Their distinct marker bytes were 12 and 34. Both loaded as 12. The importer indexes by the last filename component and keeps the first match. Tokens and tiles use the same lookup.

**Source** `src/foundry/importBundle.ts:215–256`

**Fix verification.** Resolve normalized archive paths first. Allow a filename-only fallback only when it has a unique match. Test duplicate names in different directories.

### MVT-20261119-017 · Map Studio grid calibration does not reach the playable map

**Medium · Fixed 2026-11-20 (accfc40) · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Reproduced**

A Studio project saved at 50 pixels per square with offsets 11 and 9 retained those values in its project. The table still reported 100 pixels per square and offsets 0 and 0. The bridge transfers walls, lights, effects and regions but omits the calibrated grid. Tokens and rulers can disagree with the editor preview.

**Source** `studio/web/grid.js:25–33` · `electron/studio/krakenBridge.cjs:165–180, 193–197` · `electron/mapState.cjs:1954–1979`

**Fix verification.** Carry supported grid settings through save and reopen. Compare token snapping and one-square measurements in both views.

### MVT-20261119-018 · Removing the final painted object leaves its old image on the table

**Medium · Fixed 2026-11-20 (accfc40) · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Reproduced in map state**

After a painted save, I saved a project containing only the unchanged base picture. `paintsArt` returned false, which sends a null replacement. `fromStudio` kept the previous painted image reference. The serving path still prefers that image, so the last removed object can survive on the playable map.

**Source** `electron/studio/krakenBridge.cjs:237–239` · `electron/backend.cjs:554–565` · `electron/mapState.cjs:1970–1972` · `electron/tableServer.cjs:1477–1481`

**Fix verification.** Distinguish “keep existing paint” from “restore base picture.” Add a stamp, save, remove it, save again and compare the served picture to the original.

### MVT-20261119-019 · A Map Studio save hides previously revealed traps

**Medium · Fixed 2026-11-20 (accfc40) · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Reproduced**

I marked a region as revealed, opened its Studio project and saved it back without editing that trap. The region’s `revealed` flag disappeared. Studio conversion omits the flag, and the map-state merge preserves disabled regions but drops their reveal state. The player view consequently stops drawing the trap.

**Source** `electron/studio/krakenBridge.cjs:204–232` · `electron/mapState.cjs:1265, 1961–1968`

**Fix verification.** Keep play-state fields by stable region ID. Revealing a trap must survive an unrelated edit, while an explicitly hidden trap stays hidden.

### MVT-20261119-020 · Sharing an inactive book can leave its rules records unloaded

**Medium · Fixed 2026-11-20 (233fb21) · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Reproduced**

Through the supported GM book action, sharing a one-item manual marked it active and shared but loaded zero items. Asking to activate it again still loaded zero. Deactivating and reactivating loaded the item. The agent’s Share path sets the active flag directly and bypasses activation side effects. The Modules window normally requires activation first.

**Source** `electron/tableServer.cjs:1308–1325, 1344–1353` · `electron/agent/tools.cjs:749–752`

**Fix verification.** Route sharing an inactive book through the same activation logic, then grant sharing. Verify its records and setting calendar on the first share.

### MVT-20261119-021 · A deactivated book can reload its records after campaign startup

**Medium · Fixed 2026-11-20 (233fb21) · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Reproduced**

I started with a one-item manual in the saved active list and immediately deactivated it. After the deferred loader ran, the active shelf was empty, but the manual’s item was back in the record store. The queue snapshots book IDs at startup and imports without rechecking membership. Large libraries extend the window for this race.

**Source** `electron/tableServer.cjs:1320–1341`

**Fix verification.** Recheck active membership after asynchronous preparation and before importing. Test deactivation of a book still queued behind another.

### MVT-20261119-022 · Turning Repeat off does not stop shuffled or one-track folders

**Medium · Fixed 2026-11-20 (1b30d4e) · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Reproduced**

A three-track shuffled folder with Repeat off produced A, B, C, A, B, C in a deterministic host probe. A one-track ordered folder with Repeat off returned `loop: true`. The host checks Repeat only when an ordered playlist advances past the end. The renderer loops a one-track folder without ever requesting that check.

**Source** `electron/tableServer.cjs:3809–3832` · `src/sound/SoundWindow.tsx:257–270` · `src/sound/soundEngine.ts:306–325`

**Fix verification.** Track the remaining shuffled sequence and honor Repeat for single tracks. Verify that the final track plays to completion with Repeat off in all three folder configurations.

### MVT-20261119-023 · Stopping ambience during its first load can start it again

**Medium · Fixed 2026-11-20 (1b30d4e) · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Reproduced with a delayed audio buffer**

I delayed the first rain buffer, applied an empty soundscape, then completed the old load. The sound engine reported rain active. The earlier `setScape` resumes after its await without checking the latest desired state. It can also process the earlier music selection after a newer one.

**Source** `src/sound/soundEngine.ts:236–278` · `src/session/useSession.ts:748–750`

**Fix verification.** Make the newest soundscape authoritative after every await. Play, clear or change scene during first load, then complete old audio requests out of order.

### MVT-20261119-024 · Leaving a table can leave its audio playing on the join screen

**Medium · Fixed 2026-11-20 (1b30d4e) · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Source trace**

Leave returns the same app to its join screen and calls the session reset. Reset clears map and chat state but never clears the sound engine’s active music, ambient loops or placed sounds. Loops live outside React and survive the desktop unmount. This also applies to a player sent back to Join when the GM closes the table.

**Source** `src/App.tsx:126` · `src/session/useSession.ts:555–581, 817–823, 887–903` · `src/sound/soundEngine.ts:236, 333`

**Fix verification.** Stop table-owned audio and invalidate pending loads on a permanent leave. Check a looping track, rain and a placed sound on both voluntary leave and host shutdown.

### MVT-20261119-025 · A local chat command cuts the visible log down to 100 lines

**Medium · Fixed 2026-11-20 (c016d09) · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Source trace**

Normal chat retains 1,000 lines in the seat. A local informational line uses a separate 100-line cap. With 300 visible lines, entering `/version` leaves 99 earlier lines plus the reply. The host archive survives, but the rest of the current on-screen scrollback disappears.

**Source** `src/session/useSession.ts:773, 1283` · `src/ui/chatCommands.ts:422–427`

**Fix verification.** Apply the same retention helper to both paths. Add a local command reply to a 300-line session and check that all 301 lines remain.

### MVT-20261119-026 · Read-aloud history carries over to another campaign in the same app

**Medium · Fixed 2026-11-20 (1b30d4e) · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Source trace**

Joining a new table clears the current bubble but retains the last 30 read-aloud entries. The Read aloud window renders that array directly. A GM who switches campaigns without restarting can see the previous campaign’s passages in the next campaign’s window.

**Source** `src/session/useSession.ts:489, 555–581, 660, 693–695` · `src/ui/Desktop.tsx:814`

**Fix verification.** Scope the history to its campaign and seat. Preserve it for a reconnect to the same sitting and clear it when a different table is joined.

### MVT-20261119-027 · The aggregate check runner exits successfully when a child check fails

**Medium · Fixed 2026-11-19 in commit 5a5e2e4 · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Reproduced**

I ran the unchanged runner in a disposable directory with one existing check missing its inputs. The output said `FAIL check-coverage.mjs`, then `DONE`. The runner exited with status 0. Timeouts follow the same logging-only path. A script using `npm run checks` as a release gate can therefore accept failed checks.

**Source** `scripts/run-checks.mjs:12–32` · `package.json (checks)`

**Fix verification.** Keep running the remaining checks, accumulate failures and timeouts, and return a failing status at the end. Assert the parent exit status for a deliberately failing child.

### MVT-20261119-028 · The FG exporter installs incomplete packs before checking them

**Medium · Out of scope (module and book conversion is not part of the public release) · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Source trace of the working tree**

A failed image capture is recorded and processing continues. Export then writes the pack directly to its final destination before comparing section counts. Mismatches and capture failures appear in the JSON output, but the command can exit successfully and an existing pack of the same name can already have been replaced. The `pictures` key in that output is also overwritten by the number listed in FG, obscuring the number actually packed.

**Source** `scripts/fg-bridge-export/export_book.py:257–281, 305–324` · `scripts/fg-bridge-export/make_pack.cjs:9` · `electron/packs.cjs:247–248, 311`

**Fix verification.** Build to a staging directory, validate the requested sections and image captures, then replace the installed pack. Test an unavailable picture with an existing good pack and report expected, captured and packaged counts independently.

### MVT-20261119-029 · The FG exporter's grid toggle can click a different foreground window

**Medium · Out of scope (module and book conversion is not part of the public release) · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Source trace of uncommitted edits**

The new helper converts FG client coordinates to screen coordinates, moves the real mouse there, then sends a global button press. Another window covering that point receives the click. The grid-state helper also converts a failed bridge query to `False`, which can report that hiding succeeded without verifying it. An exception during grid restoration can skip re-locking the image and restoring pins.

**Source** `scripts/fg-bridge-export/fgbridge.py:73–86` · `scripts/fg-bridge-export/export_book.py:173–192, 244–254`

**Fix verification.** Target or verify the FG window for each click, distinguish read failure from a hidden grid, and restore each changed setting independently. Test loss of focus and a failed bridge read using stubs.

### MVT-20261119-030 · Gregorian dates display the wrong weekday

**Low · Fixed 2026-11-20 (0f858a3) · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Reproduced**

The calendar formatted January 1, 2026 as Friday. The same UTC date in the runtime is Thursday. The weekday calculation counts forward from a Sunday assigned to year zero, which gives Gregorian dates a one-day offset. The month and day numbers themselves are correct.

**Source** `shared/calendars.mjs (weekday, dateWords)`

**Fix verification.** Anchor the Gregorian calculation to a known date. Check weekdays across a leap year and a century boundary while preserving each fantasy calendar’s own convention.

### MVT-20261119-031 · The version command still identifies the product as Kraken VTT

**Low · Fixed 2026-11-20 (0f858a3) · Filed 2026-11-19 19:10:06 PST (UTC-08:00) · Source trace**

Both `/version` and `/info` use the same hard-coded reply beginning `Kraken VTT`, although their own help text and the shared brand use Maelstrom VTT. This affects the text a GM or player might copy into a bug report.

**Source** `src/ui/chatCommands.ts:420–427` · `shared/brand.mjs:5–8`

**Fix verification.** Use the shared display name in the reply and verify both command aliases. The existing data-directory and integration identifiers serve a separate compatibility purpose.

## Audit coverage and limits

The review traced campaign save and recovery, the host and player session lifecycle, accounts, map storage and import, Map Studio, combat and trap saves, party and character bookkeeping, calendar progression, books and packs, audio, chat, the GM agent’s paths, the FG exporter and the check runner. Source findings are labeled separately from exercised behavior. Host probes used in-memory tables or purpose-built temporary fixtures. Backup and restore probes used only synthetic scratch campaigns. No user campaign, user account roster or existing campaign backup was restored or edited. No application code was changed.

| Verification | Result |
|---|---|
| TypeScript | Passed with the repository compiler and `--noEmit`. |
| 51 existing check scripts invoked individually | 33 completed successfully, 17 stopped on denied localhost connections, and one explicitly skipped. The individual exit statuses and output were read directly. |
| Rules and gameplay checks that passed | `dnd5e`, `dnd35`, `adnd2e`, `bfrpg`, `cairn`, `fate`, `forged`, `ironsworn`, `mgt2`, `astra`, `starships`, `tcwizard`, `cast-text`, `spell-parse`, `combat-fixes`, `spells`, `krits`, `combine`. |
| Other completed checks | `map-fixes`, `doors`, `campaign-files`, `coverage`, `manifests`, `restore`, `packs`, `reference-sections`, `studio-fg`, `studio-bridge`, `action-links`, `open-art`, `interchange`, `assistant`, `item-art`. The Studio FG check compared recorded fixtures. The assistant check used a provider stand-in. |
| Checks blocked by localhost restrictions | `audit`, `map-play`, `map`, `targeting`, `walls`, `session`, `session-tools`, `sound`, `bookkeeping`, `modifiers`, `dice`, `effects`, `cards`, `books`, `content`, `studio-server`, `chat-languages`. Each stopped on a loopback connection with `EACCES`. |
| Explicit skip | `sight-parity` reported that the live Foundry comparison bridge was unavailable. |
| November 6 report | The current audit script completed the pre-connection assertions for historical findings 1, 4, 5, 6, 7, 9 and 11 before the player connection at `scripts/check-audit.mjs:237` failed. That execution did not reverify the entire historical list. |
| Other limits | No live multi-seat or touch-device playtest, packaged install or update, router traversal, real FG export, or end-to-end listening test was performed. This is a code and targeted regression audit. It does not certify every path or shipped binary. |

---

## Historical report filed November 6, 2026

The original report follows verbatim. Its item numbers and fixed statuses belong to that audit.

# Kraken VTT: source audit, 0.1.0-alpha.56

**All eleven are fixed in 0.1.0-alpha.58** (see [CHANGELOG.md](CHANGELOG.md)), each checked by `npm run audit` (`scripts/check-audit.mjs`). Two fixes differ from the suggestion here: for 1, damage with no attack since the last damage still lands on every target (Fantasy Grounds' Damage button does the same); for 10, the untrained −3 is the rule and the Crew Handbook says so.

Reviewed on 2026-11-06 against commit [`41617678`](https://github.com/krakenunbound/maelstrom-vtt/commit/41617678e903a2cc758a67045bb23ada8e85982d) (`main`). This is a reading of the host, combat, the two included games, accounts, and the sheet paths. It is not a live Windows playtest, so installer, multi-monitor, and GPU bugs are out of scope.

[`BUGLIST.md`](BUGLIST.md) is the older playtest list. Every item there is marked fixed by alpha.28. This file is the later pass. There were no open GitHub issues at the time of the audit.

Severity: **high** (wrong rules in a normal click, or a player can rewrite the sheet), **medium** (wrong in a real case, or easy to miss), **low** (edge or only with a crafted client).

| # | Severity | Bug | Where | Status |
|---|---|---|---|---|
| 1 | high | 5E and Descending Darkness damage still lands on a miss, and a crit sticks to the next swing | `electron/combat.cjs` `attack5e`, `damage5e` | Fixed (alpha.58) |
| 2 | medium | A player can skip the sheet whitelist and replace their character | `electron/tableServer.cjs` `op`, `electron/records.cjs` `canEdit` | Fixed (alpha.58) |
| 3 | medium | An Apeira Astra character at 0 Stamina is Down but still acts | `electron/combat.cjs` `health`, `skips` | Fixed (alpha.58) |
| 4 | medium | Descending Darkness Dread is stored and labeled, never rolled | `src/characters/Sheet5e.tsx`, `electron/dnd5e.cjs` `check5e` | Fixed (alpha.58) |
| 5 | medium | Advantage or disadvantage on an in-combat save skips tracker effects | `src/characters/Sheet5e.tsx` | Fixed (alpha.58) |
| 6 | medium | A spell critical sticks to that target's next damaging spell | `electron/combat.cjs` `cast5e` | Fixed (alpha.58) |
| 7 | medium | Temporary hit points never absorb damage | `electron/combat.cjs` `vitals`, `applyWounds` | Fixed (alpha.58) |
| 8 | low | A creature with 0 max Health is always Healthy | `shared/map/geometry.mjs` `healthStatus` | Fixed (alpha.58) |
| 9 | low | Descending Darkness still accepts a 5E death save | `electron/combat.cjs` `deathSave` | Fixed (alpha.58) |
| 10 | low | Untrained Tactics adds 0 to Apeira Astra initiative, not −3 | `shared/astra/rules.mjs` `derive` | Fixed (alpha.58) |
| 11 | low | 5E weapon damage is forced to at least 1 | `electron/combat.cjs` `damage5e` | Fixed (alpha.58) |

Suggested order: 1, then 6, then 3, then 4, then 2. Each fix wants a check next to the code it changes (`dnd5e`, `descending-ui`, `astra-ui`, `session`).

---

## 1. High. Damage ignores the attack, and a crit sticks

`attack5e` (D&D 5E and Descending Darkness, because both are d20 rulesets) records hit or miss, then sets `critNext` only when some die is a natural 20. It never clears that flag on a miss, a natural 1, or a later attack.

`damage5e` then wounds every creature still targeted, hit or miss, and doubles the dice if `critNext` is still set. The flag is cleared only after that damage roll.

```js
// electron/combat.cjs, attack5e / damage5e
if (source && crit) source.critNext = true;
// ...
const crit = Boolean(plan.entry?.critNext);
if (crit) formula = doubled(formula);
const amount = Math.max(1, roll.total);
for (const target of targets) await applyWounds(target, amount, ...);
```

One crit in a multi-target attack flags the whole next damage roll, so a miss in the same swing is doubled too.

Apeira Astra does not do this: it stores the Effect only on hits (`effectOn`). Castles & Crusades matches Fantasy Grounds here (attack and damage are separate buttons the table chooses to press), so that ruleset is a footgun, not a rules break. Descending Darkness's own book says a natural 1 always misses.

**Reproduce**

1. Descending Darkness or D&D 5E. Put a character and a foe on the tracker. Target the foe.
2. Attack and miss (or force a natural 1). Press Damage. The foe still takes damage.
3. Attack and crit. Attack again and miss, without rolling damage in between. Press Damage. The roll is still marked critical, and every creature still targeted takes the doubled dice.

**Suggested fix**

- At the start of `attack5e`, set `source.critNext = false`.
- Remember which target ids actually hit, and which of those were criticals (`source.hitOn = { [id]: "hit" | "crit" }`), the way Astra remembers `effectOn`.
- In `damage5e`, roll damage only for ids in `hitOn`. Double the dice only for the ids marked `crit`. A shared damage roll is fine when every remaining target has the same crit flag; otherwise roll per target.
- Clear `hitOn` when damage is rolled, and when a new attack starts.
- Do not change the C&C path unless you want the same "damage only on a hit" rule there too.
- Test: miss then damage deals 0 and says it missed; crit then a second miss does not crit; two targets, one crit and one miss, only the crit is doubled.

## 2. Medium. The record op bypasses the sheet whitelist

Sheet edits go through `editCharacter`, `edit5e`, and `editAstra`. Those allow a list of paths and then re-derive the sheet. Any joined player can skip that:

```js
// electron/tableServer.cjs
if (msg.type === "op") {
  if (msg.op === "update") record = records.update(msg.id, msg.patch, seat, { replace: msg.replace === true });
}
```

`canEdit` in `electron/records.cjs` allows the owner. A player can send `replace: true` and a full character JSON (Health, Defense, attacks, slots) and the host keeps it. They can also `create` records owned by themselves.

This is fine on a trusted table. It is not fine if the browser is treated as untrusted. The GM seat itself is in better shape: `decideRole` only grants DM on loopback with the host token, and a second seat cannot take DM.

**Suggested fix**

- For `type === "character"`, reject `op` `update` with `replace: true` unless the seat is the GM, and reject data patches that are not the whitelisted paths. Send players through `character-edit`.
- Or drop player use of `op` `update` / `create` for rules records and keep `op` for notes only.
- GM and the agent can keep full `op`.
- Test: a player `op` that sets `hp.total` is refused; the same change through `character-edit` still works; a note update still works.

## 3. Medium. Apeira Astra "Down" still acts

At 0 Stamina the tracker renames Dying to Down, which matches the Crew Handbook ("out of the fight"):

```js
// electron/combat.cjs
if (astraOn() && status.status === "Dying") return { ...status, status: "Down", color: "#6C2DC7" };
```

Thresholds are right: a character is dead at minus Grit, a creature is dead at 0.

`skips()` only skips status `"Unconscious"`. Down is not that, so a Down character stays in the turn order, and the sheet's attack buttons stay live. They can attack at 0 Stamina.

**Suggested fix**

- Treat `"Down"` like unconscious for turn order: skip the turn (do not skip a creature that is only wounded).
- In `attackAstra` and `weaponAstra`, refuse when `health(entry).status` is `"Down"` or `"Dead"`.
- Healing from Down already exists. Leave that.
- Test: at 0 Stamina the row says Down, Next skips them, Attack is refused, a heal brings them back into the order.

## 4. Medium. Dread never changes a roll

The Descending Darkness sheet says 3 or more Dread is disadvantage on Wisdom, and 6 is Broken (`src/characters/Sheet5e.tsx`, the Dread track). `check5e` in `electron/dnd5e.cjs` never reads `data.dread`. Wisdom checks, Wisdom saves, and the Wisdom 12 steady roll all ignore it unless someone sets the Advantage dropdown by hand. Broken is only a label. The value is stored (`edit5e` allows `dread`).

**Suggested fix**

- In `check5e`, when the campaign or the character is Descending Darkness, the roll is Wisdom (ability or a Wisdom skill), and `dread >= 3`, force disadvantage. If the player also chose advantage, they cancel (one die), same as 5E.
- Use the same rule in `stabilize` (the Wisdom 12 steady).
- Do not auto-apply Dread to attacks. The book says checks and saves.
- At 6, the roll can still be made; the GM already decides how Broken looks. Optional: put "Broken" on the tracker row so it is not only on the sheet.
- Test: Dread 2, a Wisdom check is one d20; Dread 3, it is `2d20kl1`; Dread 3 with advantage chosen, one d20.

## 5. Medium. Advantage on an in-combat save skips the tracker

```js
// src/characters/Sheet5e.tsx
if (kind === "save" && inFight && !advantage) session.ct("save", { id: inFight.id, attribute: key, cl: dc });
else session.siegeCheck(...);
```

The tracker path is the one that applies SAVE effects (Bless and the rest). Choosing advantage or disadvantage sends a plain chat check instead, so those effects are dropped. `combat.save` / `save5e` also has no advantage argument, so the sheet cannot ask for both.

**Suggested fix**

- Pass `advantage` on the `ct` `save` message.
- In `save5e` and the C&C `save`, roll `2d20kh1` or `2d20kl1` when asked, and still add `effectDice(entry, "SAVE")` and `effectBonus`.
- Always use the tracker when `inFight` is set.
- Test: a save with disadvantage in a fight still shows the effect bonus, and the dice are keep-lowest.

## 6. Medium. A spell critical sticks to the target

On a spell attack, a natural 20 sets `target.critNextIncoming`. That flag is cleared only when a later damage roll actually lands (`cast5e` in `electron/combat.cjs`). A crit that a save then negates, or any later miss, leaves the flag up. The next damaging spell against that creature is a critical even if that roll was not a 20.

**Suggested fix**

- Set the flag only for this cast, on a local map, not on the entry.
- Or clear `critNextIncoming` at the end of the target loop always, and do not read a flag left by an older cast.
- Double the dice only when this roll was a natural 20 and the damage lands.
- Test: spell attack crits, the save succeeds for no damage, the next spell attack is not a crit unless its own die is a 20.

## 7. Medium. Temporary hit points are cosmetic

The 5E sheet edits `hp.temp`. `vitals()` and `applyWounds()` only use `hp.total` and `hp.wounds`. Damage never spends temporary hit points first, and the tracker does not show them.

**Suggested fix**

- In `applyWounds`, when `delta > 0` and the character has `hp.temp`, subtract from temp first and only then add wounds.
- Healing should not fill temp HP (5E). Temp HP does not stack; the sheet can keep the current "type a number" behaviour.
- Show temp on the tracker row next to Health when it is not 0.
- Test: 5 temp and 3 damage leaves wounds unchanged and temp 2; 5 temp and 8 damage adds 3 wounds and clears temp.

## 8. Low. 0 max Health is always Healthy

`healthStatus` in `shared/map/geometry.mjs` returns Healthy when `hp <= 0`, before the dead check:

```js
if (hp <= 0 || hurt <= 0) status = "Healthy";
else if (hp - hurt <= dead) status = "Dead";
```

A tracker entry whose max HP was cleared never shows Dead, no matter the wounds. `hurt <= 0` meaning Healthy is right. `hp <= 0` is not, once wounds exist. An untouched 0 HP creature can stay Healthy; a wounded one should not.

**Suggested fix**

- If `hp <= 0` and `hurt > 0`, status is Dead.
- If `hp <= 0` and `hurt <= 0`, keep Healthy (nothing has happened) or Dead, and pick one in the test so it does not flap.
- Test: HP 0, wounds 0, Healthy; HP 0, wounds 1, Dead.

## 9. Low. Descending Darkness still accepts a 5E death save

The sheet hides the death-save button when `dying === "bleed"`. `deathSave` only checks that the status is Dying. A crafted `ct` message `{ action: "death-save" }` applies 5E rules on a Descending Darkness character: three failures kill, a natural 20 wakes them, instead of the bleed. Steady and the 1 Health bleed themselves look correct, and `verify-descending-ui` covers that happy path.

**Suggested fix**

- At the top of `deathSave`, if `bleeds()` throw "Descending Darkness does not use death saves."
- Test: the message is refused on a Descending Darkness table and still works on D&D 5E.

## 10. Low. Untrained Tactics on Apeira Astra initiative

The Crew Handbook's general rule is that a skill you do not have is −3. Initiative is "2d6 + Reflex modifier + Tactics". `derive()` does this:

```js
// shared/astra/rules.mjs
total: data.characteristics.reflex.dm + num(data.skills.tactics?.level, 0) + num(input.initiative?.misc, 0)
```

Missing Tactics adds 0, not −3. A Tactics roll from the sheet does apply −3 (`taskModifier`). Level 0 is trained (the improve rules say a new skill at 0 costs 1), so only a missing skill should be −3.

**Suggested fix**

- If this is meant to be a skill roll: use `taskModifier`'s untrained rule for Tactics inside `derive()`'s initiative total, and the same bonus in `rollInit` for characters (it already uses `initiative.total`).
- If initiative is deliberately "add Tactics if you have it": say that in the Handbook's Combat page so it does not contradict Untrained.
- Test whichever rule you pick, including a character with Tactics 0 (trained, +0, not −3).

## 11. Low. 5E damage is forced to at least 1

`damage5e` uses `Math.max(1, roll.total)`. A roll that totals 0 still deals 1. Apeira Astra correctly allows 0 when armour stops the hit. C&C does the same floor on purpose (CoreRPG: damage is at least 1 when dice were rolled), so leave that path alone.

**Suggested fix**

- In `damage5e` only, use `Math.max(0, roll.total)`.
- If the total is 0, say so in chat and do not call `applyWounds`.
- A critical still doubles the dice; it does not need a fake point.
- Test: a damage formula of `1d1-1` can total 0 and the target's wounds do not change. (Or force the die.)

---

## What looks solid

- The GM seat: DM requires loopback plus the host token (`decideRole` in `electron/tableServer.cjs`). A second seat with the token from another address stays a player.
- Accounts: scrypt password hashes, session tokens stored as SHA-256, timing-safe compare.
- Campaign ids are stripped to hex before they become a folder name (`electron/campaigns.cjs`).
- Book HTML keeps an allow-list of tags and escapes text (`toHtml` in `electron/books.cjs`). Chat is rendered as text, not HTML.
- Static files and sound ids are not an obvious path traversal. Sound files come from an index. On Windows, `serveWeb` rejects `..` after `path.win32.normalize`.
- The MCP agent listens on 127.0.0.1, rejects a browser `Origin`, and requires the bearer token in `~/.kraken-vtt/agent.json`. Arbitrary file read and write exist only as GM agent tools (`kraken_character_import` / `kraken_character_export`). That is local-assistant power, not a player hole, as long as that token stays on the GM's machine.
- Apeira Astra attack damage subtracts armour and only applies the Effect to creatures the attack hit.
- Descending Darkness bleed and the Wisdom 12 steady match the Player's Handbook, apart from Dread (bug 4) and the death-save back door (bug 9).

## Not in this list

- Everything already marked fixed in [`BUGLIST.md`](BUGLIST.md).
- Missing 5E systems that the code does not pretend to run (resistance, vulnerability, concentration checks). Those are gaps, not a wrong result from a button that exists.
- Names with no account. Anyone on the LAN can sit as a name that has no password and take characters owned by that name. That matches the current account rules. Make the account before handing out the character if the table is not fully trusted.

---

## Astra Ultra — 2026-12-06 19:54:29 PST (UTC-08:00)

**Review target.** Maelstrom VTT 1.1.0, local `main` at `992f0c27`, including the uncommitted changes present during the review. The comparison below covers all 55 entries in Gemini 4 Neon’s December 6 audit. Earlier entries were checked for prior reports of the additional findings. Source references point into this working tree.

**First fixes.** Protect the last live campaign snapshot on shutdown (036), publish a scene and its artwork together (212), preserve record precedence on edit (213), and retain the player visibility of Studio weather (215). The relay trust and table-isolation issues in 157–159 also warrant priority. The evidence for those three is a defensive source review.

### Reopen a historical finding

**MVT-20261119-036 — High, failed shutdown save can still replace current campaign data with an older snapshot.** The recovery UI exists. The remaining fault is the second save made by `closeCampaign()` after `stopTable()` has set `table = null`. Running the current shutdown functions with an in-memory disk that fails the first write produced a retry containing the last **saved** state. With persistent primary-write failures, the first recovery write contained the unsaved change and the second recovery write overwrote it with the old state. Retain the captured live snapshot through shutdown. A regression check should force both failure patterns, reopen the primary or recovery file as appropriate, and compare the newest map and record changes. See `electron/backend.cjs:415–435,456–467,529–539`.

### Additional findings

The evidence column gives the observed result. Browser checks used a separate profile. Host and component fixtures used synthetic data.

| ID | Priority | Finding and evidence | Where to fix and how to verify |
|---|---|---|---|
| MVT-20261206-212 | High | **Rapid scene switching can pair the wrong map with the wrong walls and tokens.** Delaying scene A’s token image, publishing B, then releasing A produced B with B’s picture followed by A with B’s picture. The GM’s selection was still B. Reproduced through the production publish callback with in-memory transport. | `src/App.tsx:798–806`, `src/session/useSession.ts:1291–1359`, `electron/tableServer.cjs:5478–5484`. Stage art and scene under the same request ID and commit only the latest applicable request. Check GM and player views after overlapping switches in both completion orders. |
| MVT-20261206-213 | High | **Editing a record changes which same-named rule the game uses.** Editing only a description changed a typed spell lookup from Core to Expansion. Reload restored Core. With two same-named 5E class fixtures using d10 and d8 hit dice, the identical build produced 10 HP before the edit and 8 after it. | `electron/records.cjs:243–251,301–324,396–398`, `electron/combat.cjs:2509,3022`, `shared/dnd5e/rules.mjs:640–641`. Preserve canonical record order in the type/source indexes. Compare filtered lookup, spell resolution and character creation before edit, after edit and after reload. |
| MVT-20261206-214 | High | **Overlapping item grants lose gear on Fate and Ironsworn sheets.** Two simultaneous `giveOne` calls on one sheet, for Rope and Lamp, left only Lamp in each ruleset. Both calls take a copy before an asynchronous rules lookup, then replace the sheet. | `electron/party.cjs:291–304`. Read the latest sheet after loading the rules and apply each grant to it. Grant both items together and verify the two Fate extras or Ironsworn inventory entries survive. |
| MVT-20261206-215 | High | **Saving an untouched Studio map can show GM-only weather to players.** A snow layer in a hidden Vault group returned from the Studio round trip with an empty group, amount 1 and direction 250. It started with amount 0.2 and direction 90. The player’s visible FX count went from zero to one. This extends 176 beyond its mask and weather-type findings. | `electron/studio/krakenBridge.cjs:149–195`, `electron/mapState.cjs:1961,2956–2966`. Preserve group and layer settings by stable layer ID. Compare both GM and player snapshots across a no-edit save and a deliberate edit. |
| MVT-20261206-216 | Medium | **Studio Play Test opens and unlocks a separate adjacent door.** Two touching doors with different explicit group IDs began closed, with only the second locked. Opening the first left both open and unlocked. | `studio/web/play.js:195–242,271–283`. Honor explicit group identity. Verify the separate doors retain their own states and a single multi-segment FG door still opens together as on the live table. |
| MVT-20261206-217 | Medium | **Map group Undo can leave a new group in place or break player visibility.** Add Group followed by Undo left Vault on an initially empty map. Renaming a hidden group, editing its FX speed, then undoing the rename left the layer pointing at the removed group and visible to a player. | `electron/mapState.cjs:806–820,856–859,3232,3363–3374,3430–3433`. Capture the state before group creation and restore memberships against current layers by ID. Verify both undo sequences from a player seat. |
| MVT-20261206-218 | Medium | **Sound Pack Maker silently omits selected files.** Passing 501 accepted filenames with small test buffers through the maker returned 500 additions and zero refusals. A draft inventory of 20,001 files exposed only 20,000 to the maker’s export path despite its separate 60,000-entry check. | `src/sound/PackMaker.tsx:69–82`, `electron/soundPackMaker.cjs:41,134–144,216–219`, `electron/sounds.cjs:23,85`. Account for every selected file and every staged file at export. Check manifest counts and explicit refusals at both boundaries. |
| MVT-20261206-219 | Medium | **Stop can be ignored while a sound is loading.** With a deferred audio fetch, Play → Stop → completion still started the sound. Stop looks up nodes registered after decoding. This also affects local previews and is independent of the ambience generation issue in 177. | `src/sound/soundEngine.ts:217–237,262–272,331–340`, `src/sound/SoundWindow.tsx:329`. Cancel pending requests by sound, folder and global stop. Verify an intentional replay after Stop still works. |
| MVT-20261206-220 | Medium | **Editing an NPC description can leave the wrong automatic token.** An ordinary change from “zombie” to “ghoul” kept Zombie.png for the same NPC. A fresh art library immediately selected Ghoul.png. | `electron/artLibrary.cjs:168–179`, `shared/characters/art.mjs:165–171`. Include inputs actually read by the creature matcher in its cache identity. Verify same-length text edits, a changed description and an unrelated edit. |
| MVT-20261206-221 | Medium | **An equal-length art rename can suppress the map refresh notification.** After Old.png was renamed New.png in a synthetic library and rescanned, the new key existed but the change callback fired zero times. This happens before browser image caching in 178. | `electron/artLibrary.cjs:126–133`, `electron/tableServer.cjs:5517`. Compare key membership. An equal-length replacement should notify once and an unchanged rescan should stay quiet. |
| MVT-20261206-222 | Medium | **Foundry NPC import subtracts negative Dexterity from heavy armor.** A Dexterity 6 NPC wearing AC 18 plate, with computed AC omitted from the export, imported with AC 16. | `electron/importers/foundryDocument.cjs:205–215`. Heavy armor should contribute its armor value with zero Dexterity adjustment. Check negative and positive Dexterity, shields and supplied source AC. |
| MVT-20261206-223 | Medium | **Multi-day holidays disappear at month boundaries.** A three-day holiday starting January 31, 2026 appeared on that day and disappeared on February 1 and 2 when advancing the Gregorian campaign calendar. The editor accepts durations up to 60 days. | `shared/calendars.mjs:488–495`, `src/notes/CalendarWindow.tsx:249,258–259`. Compare day intervals across month and year boundaries, including a variable-length fantasy calendar. |
| MVT-20261206-224 | Low | **The start-screen background advances while a scene dot retains keyboard focus.** In Chrome, leaving the Outpost dot with the mouse re-enabled cycling while the button retained focus. The next scene displayed after 12 seconds with focus still on Outpost. | `src/setup/Backdrop.tsx:305–327`. Track focus within the control and pointer hover separately. Automatic cycling should resume after both have ended. |
| MVT-20261206-225 | Medium | **Reopening a campaign refills an active torch timer.** A one-minute token torch had 55,003 ms left in a synthetic live table. Reopening the saved table and scene returned it at 60,000 ms. | `electron/tableServer.cjs:1812,1940–1945,6332–6368`. Persist remaining fuel and warning state by light source. Verify an immediate restart preserves the remainder and both relighting and expiration still work. |
| MVT-20261206-226 | Low | **An in-limit preference can displace an earlier setting.** The current preference store kept 19 of 20 valid settings when their combined JSON length was exactly 400,000 characters. The incremental size calculation counts one extra separator. | `electron/prefs.cjs:111–130`. Compare the incremental total with actual JSON lengths at 399,999, 400,000 and 400,001 characters, including escaped values. |
| MVT-20261206-227 | Medium | **Pictures retains the previous table’s tabs and selection after Leave.** Opening Old Lighthouse in A, then building B’s Pictures view with an empty shelf in the same renderer still selected A’s tab. The check observed a stale title and reference. | `src/books/Books.tsx:35–78,257–260,964–980,1055`. Scope tabs and selection by table and seat. Check Leave → join another table as well as a temporary reconnect to the same one. |
| MVT-20261206-228 | Medium | **A player’s local sound-folder shortcut repeats the first randomly selected file.** Playing a folder twice with a stop between plays issued just one fetch in the audio fixture. The server picks a variant per folder request, but the decoded cache stores the first result against the folder ID. | `src/ui/QuickSlots.tsx:97–105`, `src/sound/soundEngine.ts:142–154,217–229`, `electron/tableServer.cjs:3061–3063`. Resolve the folder on each play and cache decoded audio by the chosen file. Force two different selections and verify both are heard while direct-file replay still uses its cache. |

### Comparison with Gemini 4 Neon

IDs in this table are the suffixes of `MVT-20261206-`. A source verdict establishes the code path. Where the effect depends on timing, an input format or deployment, the qualification is part of the verdict.

| IDs | Verdict on current working tree |
|---|---|
| 157–159 | **Agree on the trust and isolation defects.** The direct connection path trusts relay metadata, disconnected-table ownership is not bound consistently, and relayed tables share a browser origin. The GM role still requires its host secret. The 60-day lockout depends on registration and retention. Cross-table stored-session exposure concerns the affected browser profile. See `electron/tableServer.cjs:3493`, `website/src/relay.js:215–223` and `website/src/worker.js:63–90,131–153`. |
| 160–161 | **Agree on the defects, qualify the outcome.** The local Fetch constructor accepted a streamed 200 response and threw for 204, 205 and 304. The relay marks the request started before constructing the response. Its end and timeout paths then close or error the stream and leave the original response promise unsettled. The request-body and pending-work limits are applied after buffering begins. Resource exhaustion is a source finding. See `website/src/relay.js:114–137,294–329`. |
| 162–165 | **Agree.** Ordinary non-Worldbuilding blank player creation reaches an out-of-scope `dnd5e` reference. The host source also supports the token-light authorization ordering, assistant disk-operation classification gaps and ambiguous whisper recipient identity. Preserve GM-only operations and bind routing to the intended seat. |
| 166 | **Agree on enforcement gaps, qualify the proposed fix.** 2E and 3.5E can change methods after a roll lock. The 5E wizard also uses Misc for legitimate mixed-edition ability adjustments. Validate the chosen method and allowed adjustment budget while retaining that path. See `src/characters/Wizard5e.tsx:423`. |
| 167–170 | **Mixed.** The text decoder lacks a range check (167). A client must render the text to encounter it. Chrome confirmed 168 for a focused editor unmounted immediately after typing. An ordinary blur saved the draft. Mixed zoom coordinates in 169 are present, while three 100% Chrome pop-out/dock cycles retained the panel. Dock-close failure in native Electron remains unverified. Deferred roll callbacks in 170 can outlive the session. See `shared/text/formatted.mjs:97`, `src/core/fields/RichText.tsx:179–208,265–272`, `src/ui/PopOut.tsx:144–174` and `src/dice/diceStore.ts:322–324`. |
| 171–175 | **Agree, with a legacy-format qualification for 171.** Closed shutters passed sight and light, although a freshly imported FG window correctly accepted the shutter style. A 35° lighthouse counted points on opposing sides as lit (172). Sunbeam bounds and server/interior clipping diverge (173). A rug vanished with explored fog retained (174). Hidden-token preview produced a vision polygon and zero returned tokens, causing the client to clear it (175). See `electron/mapState.cjs:1047,1160–1206,1853–1862,1977,2121–2126` and `src/table/MapView.tsx:652–656`. |
| 176 | **Partly corrected.** Studio Play now passes explicit door state into its light calculation. Bridge round trips still change data, including a light speed of zero becoming 0.5. See 215 for a separately reproduced player-visibility change. |
| 177–179 | **177 and 178 agree; 179 partly corrected.** Updating the volume of a still-decoding ambience loop left the active list empty. Stable asset URLs and decoded caches can outlive Refresh. Gilded textures now have a 64-entry cache and emblem materials are cleared on refresh. Other material and label caches remain unbounded. See `src/sound/soundEngine.ts:142–154`, `src/dice/models.ts:184–223,594–595,791`. |
| 180–182 | **180 and 181 supported by source; 182 partly agree.** Archive containment and resource bounds need hardening. The read-aloud converter also reproduced an unclosed frame swallowing the following GM paragraph. A qualified DMG table link selected the PHB in a two-book fixture. An empty link returned null, standalone empty parentheses remained literal, and a subfolder pack can resolve via `manifest.name`. The fraction case and the basename/manifest-name mismatch remain. See `electron/importers/foundryModule.cjs:107–111`, `electron/content.cjs:179–182`, `electron/packs.cjs:180` and `shared/tables/roll.mjs:113,159–162`. |
| 183–185 | **Agree, with narrower C&C behavior.** One-round Bless disappeared when round zero advanced to round one. Zero-count fallback and negative-year accounting are present. The C&C restricted-array path can finish with default 10s; Basic Fantasy can actually disable Finish. Astra and Traveller both overwrote an existing inventory slot on drop. Coverage still fails on both named messages (185). |
| 186–190 | **Mostly agree.** Torch prep/audience filtering (186), map audience checks (187), relay transfer/liveness problems (188) and backend lifecycle issues (190) remain. Adding a PC to Party/CT during placement is explicitly intended in `electron/tableServer.cjs:4757`. Which seats may do that is the policy question. The preference trim in 189 is now linear. Role handling, manual-roll concurrency and assistant cancellation remain. The restart path can retry repeatedly. Simultaneous process growth was not established. |
| 191–195 | **Mixed.** Folder acceptance and Windows counting disagree with the readers (191). Zero-size weather teardown is implemented, while Party Vision still suppresses controls or shows the blackout hint (192). The dice-pack refresh race reproduced and tower clamping remains. Both dice renderers now release their contexts (193). Pack Maker preview URLs and placed-sound teardown have cleanup. Trigger classification and the older sound fallbacks remain (194). Wallpaper fit and stale picker state remain (195). |
| 196–198 | **Agree with narrower session/window effects.** A failed target resolution can still fall through to an untargeted action, although a host token-to-tracker fallback is valid (196). A successful join replaces several fields the reset omits. Stale titles and preloads remain. A popped book page jump can be delayed until another render (197). Quick Search exposes the empty GM-only Session Log to players and its Enter handler lacks an IME composition guard (198). |
| 199–200 | **199 partly agree; 200 agree on the input shapes.** The shelf collision, shallow scan, Ironsworn meter mismatch and rival-clock disclosure paths hold. The unlock announcement already checks the unlocked clock’s own visibility (`electron/clocks.cjs:107,110`). Foundry half-proficiency imported as 1 and a CR 24 NPC imported with zero XP. The numeric-grid fallback is present. The relevant discriminator is the exported field shape. |
| 201–205 | **Agree, with scope qualifications.** Shire weekday discontinuity and the Satyr/Athas match reproduced (201). Blank supply counters, magic flag casing and the unreachable default Fate explosion threshold reproduced (202). A legacy Fighter 2/Paladin 1 received two spell slots, and a negative-CON wizard build stayed at 1 HP through level 5 (203). A Basic Fantasy +1 sword with a stored +1 bonus produced +2 (204). Partial wizard-option callers can wipe adjacent values. The normal Settings controls spread the full object (205). The Forged action-edit discrepancy remains. |
| 206–208 | **206 supported by source; 207–208 require qualification.** The relay, tool-schema and sign-out rollback concerns remain. A carried lighthouse lost its animation (207). For 208, the normal dice-pack path supplies a default accent, so a user-facing crash from simply omitting it is unproven. Preview palette/motion, replacement deduplication and monster-folder matching still have the reported defects. |
| 209–211 | **209 and 211 supported; 210 partly corrected.** Zoom placement, popout accessibility, speaking identity and relay invite storage remain. QuickSlot numbering, shared per-kind placement and sticky navigation remain. The floating-window resize listener is stable and both chat and floating-window drags now handle pointer cancellation. The 5E coin display, Astra cart carryover, level cap, 3.5E drop and client export stamp still match 211. |

**Checks run.** Production TypeScript/Vite build, `npm run dice` and `npm run tiles` passed. The dice fixture settled 54/54 throws. `node scripts/check-studio-bridge.mjs` passed alongside the new no-edit weather counterexample. `npm run coverage` exited 1 on `torch-action` and `party-add-award`. Its second command, `node scripts/check-manifests.mjs`, passed when run separately (12 manifests, 15 campaign rulesets). Security verdicts are static. The browser and in-memory reproductions above identify the specific behavior exercised. They do not certify an installed multiplayer session.

---

### Follow-up Resolution (Gemini 4 Neon — 2026-12-06 20:20 PST)

Fixed and verified the top priority bugs from both audits (including both regressions Astra Ultra caught in the optimization wave):
- **MVT-20261119-036 (`electron/backend.cjs`) — Fixed:** Retained the last live snapshot in `hosted.pending` across failed saves so `closeCampaign()` after `table = null` writes the newest live state on retry and never overwrites `recovery/<id>.json` with an older snapshot. Verified under both transient and persistent primary-write failure patterns.
- **MVT-20261206-162 (`electron/tableServer.cjs`) — Fixed:** Added top-level `const dnd5e = require("./dnd5e.cjs");` so non-Worldbuilding blank player character creation works without throwing `ReferenceError: dnd5e is not defined`. `node scripts/check-security-fixes.mjs` now passes 17/17 checks.
- **MVT-20261206-185 (`electron/tableServer.cjs`, `electron/agent/tools.cjs`, `scripts/check-coverage.mjs`) — Fixed:** Added agent tool support for `torch-action` (`kraken_light` `torches`/`relight`/`snuff` actions via `table.torches()`/`table.torchAction()`) and `party-add-award` (`kraken_party_award` `add`/`reason`/`awardNow` parameters). `npm run coverage` now passes (`COVERAGE_OK 132 table messages, 52 tracker actions and 85 Map Studio controls, 132 tools` + `MANIFESTS_OK`).
- **MVT-20261206-198 (`src/ui/QuickSearch.tsx`) — Fixed:** Marked `Session Log` as `gmOnly: true` and added `!event.nativeEvent.isComposing` guard on `Enter`.
- **MVT-20261206-212 (`src/session/useSession.ts`) — Fixed:** Added per-lane (`table`/`prep`) sequence guards and a serialized commit queue in `publish()` so all scene image, token art, and tile decal fetches complete before mutating host state, stale requests drop cleanly, and `setSceneImage -> setTokenArt -> scene` commit atomically. Verified in both overlapping completion orders.
- **MVT-20261206-213 (`electron/records.cjs`) — Fixed:** Replaced `Set` buckets in `byType`/`bySource` with `Map<id, Record>` buckets populated in canonical `records` order and updated in place on `update()`, preserving same-named spell/class precedence across edits and reload.
- **MVT-20261206-214 (`electron/party.cjs`) — Fixed:** Loaded `fate`, `ironsworn`, and `packGame` rules before cloning the character sheet so there is no `await` between reading the latest record and writing the updated sheet. Verified concurrent `Promise.all` Rope + Lamp grants keep both items in Fate and Ironsworn.
- **MVT-20261206-215 & 176 light-speed (`electron/studio/krakenBridge.cjs`, `electron/mapState.cjs`) — Fixed:** Preserved table-owned weather layer fields (`group`, `amount`, `direction`, `players`, `mask.mode`) by stable layer ID across Studio round trips, stopped hardcoding `direction: 250` on non-rain weather in `krakenFx()`, and preserved `light.speed = 0`. Verified both no-edit and deliberate-edit Studio round trips keep GM-only hidden-group weather invisible to players (`fx.length === 0`).
- **MVT-20261206-226 (`electron/prefs.cjs`) — Fixed:** Corrected incremental JSON length accounting (`2 + sum(entryLen) + (remaining - 1)` commas) so `399,999` and `400,000` character `ui` payloads retain all entries and `400,001` evicts only the oldest entry.
- **Full verification passed:** `npm run build`, `npm run coverage`, `node scripts/check-security-fixes.mjs`, `node scripts/check-studio-bridge.mjs`, `npm run dice`, `npm run tiles`, **26/26** Node unit suites (including `check-agent.mjs`), and dedicated regression tests for `036`, `212`, `213`, `214`, `215`, and `226`.

---

### Batch 2 Resolution (Gemini 4 Neon — 2026-12-06 21:15 PST)

Fixed and verified 23 additional security, relay, tabletop, lighting, audio, persistence, and importer bugs (checkpoints: before `afc87b5a`, after this commit):
- **MVT-20261206-157 (`electron/tableServer.cjs`, `electron/relayClient.cjs`, `electron/backend.cjs`) — Fixed:** Issued per-server `relaySecret` on `listen()` and required `isLoopback(rawRemote) && x-kraken-relay === "1" && sameSecret(x-kraken-relay-secret, relaySecret)` to trust relay headers; blocked relayed seats from `theHost` and `decideRole`.
- **MVT-20261206-158 (`website/src/relay.js`, `website/src/worker.js`) — Fixed:** Persisted `hostKeyHash` in Durable Object storage (`this.ctx.storage`), stopped clearing it in `cleanupHost()`, and enforced `ownerKeyHash()` in both host attach and `/api/lobby/checkin`.
- **MVT-20261206-159 (`website/src/relay.js`) — Hardened (partial):** Stripped `set-cookie`, `service-worker-allowed`, and `clear-site-data` from relayed responses and added `X-Content-Type-Options: nosniff` (full per-table wildcard subdomain isolation still requires Cloudflare DNS/route setup outside the repo).
- **MVT-20261206-160 (`website/src/relay.js`) — Fixed:** Resolved null-body statuses (`101`, `204`, `205`, `304`) and `HEAD` responses with `new Response(null, ...)` without a `ReadableStream`, and wrapped `new Response(...)` in `try/catch` so promises never hang.
- **MVT-20261206-161 (`website/src/relay.js`, `electron/relayClient.cjs`) — Fixed:** Reserved `pendingHttp` slot before reading request body, stream-read uploads with immediate `413` abort past `10 MB`, capped player WS frames at `1 MB` (close `1009`), capped `relayClient.cjs` connecting queues, and added `http-abort` cancellation.
- **MVT-20261206-163 (`electron/tableServer.cjs`, `electron/mapState.cjs`) — Fixed:** Verified `working.canControl(tokenId, seat)` before mutating lights or facing in `token-update`, executed light/facing updates under `seat` (not GM), and prevented non-DM seats from stripping `gmOnly` or compound non-light combat effects.
- **MVT-20261206-164 (`electron/assistant.cjs`) — Fixed:** Added `kraken_sound_pack_maker` to `WITHHELD`, added `modules` to `DISK_ARGS.kraken_packs`, and added `/^\s*\./` check on `input.module` in `touchesDisk`.
- **MVT-20261206-165 (`electron/records.cjs`, `electron/tableServer.cjs`) — Fixed:** Blocked player character creation/rename matching any account name, lingering seat, or seated player/GM (`nameTaken`), and prevented `seesLine` from falling back to character-name matching when the whisper target matches an account or seat.
- **MVT-20261206-166 (`electron/tableServer.cjs`, `src/characters/Wizard2e.tsx`, `shared/dnd35/wizard.mjs`) — Fixed (core bypasses):** Stripped `force: false` for non-DM seats in `buildPg`, disabled method `<select>` in `Wizard2e` under `rollLock && rolledAll`, and guarded `setMethod()` in `shared/dnd35/wizard.mjs` when `rollLock && b.rolled`.
- **MVT-20261206-167 (`shared/text/formatted.mjs`) — Fixed:** Bounds-checked `Number(code) <= 0x10ffff` in `decodeEntities()` so invalid code points (`&#2000000;`) never throw `RangeError`.
- **MVT-20261206-168 (`src/core/fields/RichText.tsx`) — Fixed:** Captured `pendingDraft` and latest `onSave`/`value` refs in `scheduleSave()` so unmount cleanup flushes edits typed within 900 ms even after `ref.current` detaches.
- **MVT-20261206-171 (`shared/map/geometry.mjs`) — Fixed:** `blocksSight()` now returns `true` for closed shuttered windows (`wall.doorKind === "shutters" && !off(wall, doors)`).
- **MVT-20261206-172 (`shared/map/geometry.mjs`) — Fixed:** `lit()` now checks directional beam angle/rotation when `light.angle < 360` (so 35° lighthouse beams do not light opposing sides).
- **MVT-20261206-174 (`electron/mapState.cjs`) — Fixed:** Checked `tile.level === "below"` instead of nonexistent `tile.layer === "below"` so floor tiles/rugs stay visible once explored.
- **MVT-20261206-175 (`electron/mapState.cjs`) — Fixed:** Kept the previewed hidden token in `shown` during GM Player Vision Preview (`seat.looking && seat.tokenId`) so the client no longer clears `previewTokenId`.
- **MVT-20261206-177, 219, 228 (`src/sound/soundEngine.ts`, `electron/tableServer.cjs`) — Fixed:** Separated `leaveGen` from `scapeGen` so ambience volume updates do not cancel decoding ambience/placed loops; added pending-play cancellation tokens so `stop()`/`stopAll()` cancel in-flight fetches; added `X-Sound-Id` + `no-store` for server folder picks and stopped caching folder IDs in `buffers`.
- **MVT-20261206-183 (`electron/combat.cjs`) — Fixed:** Guarded both `passInitiative()` calls in `nextRoundStep()` on `wasRound > 0` so pre-combat 1-round effects (e.g., Bless) survive entering Round 1 and expire properly on Round 2.
- **MVT-20261206-216 (`studio/web/play.js`) — Fixed:** Kept distinct explicit door groups strictly separate even when endpoints touch, while preserving multi-segment FG door grouping and O(N) spatial-hash merging for ungrouped segments.
- **MVT-20261206-217 (`electron/mapState.cjs`) — Fixed:** Called `remember("change group")` before `groupOf(name)` in `updateGroup()` so Undo removes newly added groups, and stored/restored drawing & FX group memberships by stable ID so Undo works even after `updateFx()`.
- **MVT-20261206-218 (`electron/soundPackMaker.cjs`, `electron/sounds.cjs`) — Fixed:** Recorded explicit refusals for files beyond the 500-file batch cap and passed `maxFiles: MAX_ENTRIES + 1` to the maker's sound library so drafts >20,000 files are not silently truncated before `make()`'s 60,000-entry check.
- **MVT-20261206-220 & 221 (`electron/artLibrary.cjs`) — Fixed:** Included full `text`/`description`/`saveas` content in `creature()` cache key and compared exact key membership in `scan()` so equal-length renames (`Old.png` → `New.png`) notify listeners once.
- **MVT-20261206-222 (`electron/importers/foundryDocument.cjs`) — Fixed:** Heavy armor applies `0` Dexterity modifier (never subtracting negative DEX).
- **MVT-20261206-223 (`shared/calendars.mjs`) — Fixed:** `holidaysOn()` evaluates multi-day intervals via `dayNumber()` across month and year boundaries.
- **MVT-20261206-224 (`src/setup/Backdrop.tsx`) — Fixed:** Tracked pointer hover and keyboard focus independently (`held = hovered || focused`) with `contains(relatedTarget)` on blur.
- **MVT-20261206-225 (`electron/tableServer.cjs`) — Fixed:** Persisted active `torchClocks` in `persisted()` and restored remaining `leftMs` and `warned` state on campaign reopen.
- **MVT-20261206-227 (`src/books/Books.tsx`, `src/session/useSession.ts`) — Fixed:** Scoped `pictures` tabs/selection by table & seat and cleared on `kraken:table-left` (preserving state across temporary reconnects to the same table).
- **Full verification passed:** `npm run build` (`8.09s`, 0 errors), `npm run coverage` (`COVERAGE_OK` + `MANIFESTS_OK`), `npm run dice`, `npm run tiles`, **29/29** Node suites, all 14 Batch-2 regression groups, and live `tableServer` checks for `157`, `163`, and `225`.

---

## GPT-6.2 Astra Extra High — December 10, 2026 at 8:22 AM PST

**Verdict.** The list cannot be closed. Of the 72 December 6 findings (157–228), **45 still have an unresolved defect** and **27 have a correction for the reported behavior**. Each ID is counted once, even when only one part remains. Earlier findings with outstanding behavior are listed separately below.

**Review target.** Local `main` at `b5bcba39`, including the existing uncommitted changes. The working tree reports version `1.3.7`. The inventory covers all 230 distinct dated IDs and the 11 original November 6 items. November 20 and November 28 each used suffixes 094 and 095 for different findings. Earlier closure evidence, present source, tests and browser or local-table reproductions are identified separately. The audit concerns this checkout. Production relay configuration and the installed desktop build were not verified.

### Earlier findings still relevant

| Original ID | What remains and why it matters | Current evidence |
|---|---|---|
| MVT-20261119-028 | The optional FG exporter can replace a usable pack with an incomplete one. It writes into the destination before comparing record counts, and failed picture captures are reported after installation. The earlier public-release scope decision still stands. | Source, `scripts/fg-bridge-export/export_book.py:305` and `make_pack.cjs`. |
| MVT-20261119-029 | The same exporter's grid control sends a desktop mouse click after moving the pointer. If another window covers that point, it can receive the click. An error restoring the grid can also skip restoring the lock or pins. This is in the optional exporter. | Source, `scripts/fg-bridge-export/fgbridge.py:90` and `export_book.py` (`capture_one` cleanup). |
| MVT-20261128-139 | An agent-placed door starting exactly at the corner of a closed room leaves a solid wall across its opening. The ordinary door in the middle of the closing segment passed. The corner case was previously accepted as a limitation. | Reproduced with the production Studio door and razor functions using the room from `scripts/check-studio-web.mjs`. See `studio/web/agent.js` (`door`) and `studio/web/los.js` (`razor`). |
| MVT-20261128-148 | C&C checks the wrong manifest field for container locations, so dropping a bag need not drop its contents. Applying a race or class package also skips automatic art selection. In pack-defined games, pregen HP reconstruction can count fixed high-level HP twice, and leveling a legacy sheet without HP rolls can apply Constitution again. | Source, `electron/siege.cjs:164` and `:362`, `shared/cnc/manifest.mjs:248`, `shared/packgame/rules.mjs:709` and `:726`. |
| MVT-20261128-150 | Part of the original session-reset issue survives. Examples include calendar, clocks and torches retained on Leave. The new session ordinarily replaces those fields when its join data arrives. | See December 6 entries 170 and 196 for the callback and reset paths. |

### December 6 findings still open or partly fixed

All IDs in the following tables have the prefix `MVT-20261206-`. A reported runtime result refers to a check run for this review. The other findings describe the cited source path.

#### Map, Studio, and scene publishing

| ID | What remains and why it matters | Current source |
|---|---|---|
| 169 | Pop-outs move to the wrong screen position at non-default UI scale. `screenOffset()` and docking still mix window dimensions in OS units with page dimensions in CSS pixels. The separate native dock-close race remains unverified. | `src/ui/PopOut.tsx` (`screenOffset`), `src/ui/Windows.tsx` (`dockBack`) |
| 171 | Closed shutters now block sight and light. A saved window identified from its movement and sight flags can still display the window controls while the style setter and sound handler treat it as a door. Changing its shutter style can fail or play a door sound. | `electron/mapState.cjs` (`viewFor`, `setDoorKind`), `electron/tableServer.cjs` (`doorMoved`) |
| 172 | A point behind a 35° lighthouse returned `lit = false` and `brightlyLit = true` in the same fixture. The bright-light check can spoil C&C darkvision behind the beam. The visibility check uses a fixed direction while the displayed beam rotates. | `shared/map/geometry.mjs` (`lit`, `brightlyLit`), `electron/mapState.cjs` (`lightSources`), `src/table/Lighting.tsx` |
| 173 | Sunlight can disappear at the edge of a map because the beam starts outside its bounds. The blocker calculation still includes hidden or switched-off walls in some cases. Indoor bounce light is clipped to interior zones on screen, while the host can count it outdoors at dusk. | `electron/mapState.cjs` (`lightSources`, `visibleInDark`), `src/table/Lighting.tsx` |
| 176 | Studio still loses or changes map settings on a round trip. Window flags depend on the door field. Clearing a light’s animation or cone can restore the old value on save. The Studio weather path drops mask information and maps sand inconsistently. Region enablement does not round-trip reliably. Zero light speed and the separate hidden-weather case in 215 have fixes. | `electron/studio/krakenBridge.cjs` (`studioWalls`, `krakenLights`, `krakenFx`, `studioRegions`), `electron/mapState.cjs` (`fromStudio`), `studio/web/weather.js` |
| 186 | The torch list combines live and private-prep tokens, then filters by token visibility alone. A player can see a torch or its bearer’s real name from a map the GM has withheld. Time also runs down on prep lights. | `electron/tableServer.cjs` (`syncTorches`, `torchListFor`) |
| 187 | The map-sharing audience restricts what a player sees, but some map actions and campaign token-art decisions omit that audience check. An excluded seat can still affect a map or receive its artwork. Adding a PC to Party and Combat Tracker during placement is intentional. The defect is access to the withheld scene. | `electron/tableServer.cjs` (`hiddenFor`, `campaignArtUsed`, token routing and placement) |
| 192 | A player seeing through Party Vision without a personal token can lose door controls and see a prompt to place a token. Interior zones can display the red trap warning. Map panning relies on the pointer ending to remove window listeners if the map unmounts mid-drag. The zero-size weather-renderer cleanup is present. | `src/table/MapView.tsx` (door overlay, blackout hint, pan handlers), `src/table/MovePlay.tsx` (`RegionShapes`) |
| 207 | A token’s carried-light record drops animation and speed, so a carried lighthouse loses its sweep. Dim-only lights place multiple SVG opacity stops at zero. “Use Interior zones” copies disabled regions and can retain earlier brush strokes. | `electron/mapState.cjs` (`cleanCarried`), `src/table/Lighting.tsx`, `src/table/MapEditor.tsx` |
| 212 | Scene publication is still observable in pieces. On a local table, a player’s published URL for scene A returned A’s artwork, then returned B’s artwork with HTTP 200 after B’s image was set and before B’s scene was published. A reload in that interval can show B beneath A’s walls. The queue fixes the earlier out-of-order fetch case. | `src/session/useSession.ts` (`publish`), `electron/backend.cjs` (`set-scene-image`), `electron/tableServer.cjs` (`setImage`, `/table/image`) |

#### Relay, permissions, and host reliability

| ID | What remains and why it matters | Current source |
|---|---|---|
| 159 | The checked-in relay still serves host-supplied pages on one browser origin shared by tables. Stripping sensitive headers leaves those pages sharing the origin that holds player sign-ins. Production routing was not exercised. | `website/src/worker.js` (player-table routing), `website/src/relay.js` (response handling), `src/session/useSession.ts` (saved sign-in) |
| 161 | Upload and connection limits were added. A reserved upload has no read deadline while its body is arriving. The text-frame limit counts JavaScript string units, and forwarding wraps or base64-encodes frames without chunking them. Admitted traffic can occupy slots indefinitely or exceed the intended byte budget. Resource impact is a source finding. | `website/src/relay.js` (player frames and upload slots), `electron/relayClient.cjs` (frame forwarding) |
| 163 | Token ownership is now checked. On a controlled token, light cleanup can still remove map-side light state before the player’s effect permission is checked. For a tracked light, cleanup calls a GM-only removal method using the player seat, so an ordinary relight can fail after an earlier mutation. Mixed effects containing a bare condition can also pass the pure-light filter. | `electron/tableServer.cjs` (`runLight`, `removeOldLights`), `electron/combat.cjs` (`removeEffect`), `electron/effects.cjs` |
| 165 | Registered accounts and currently held seats are protected. Historical whisper recipients are still stored as display names. Reassigned guest or GM names can associate old private messages with the wrong character. Whisper history needs a stable recipient identity. | `electron/tableServer.cjs` (`isSeatOrAccountName`, `linger`, `seesLine`), `electron/records.cjs` (`playerNameFree`) |
| 166 | The host clears the player’s PackGame force flag, and the 2E and 3.5E screens lock some method changes. The character-build handler still accepts submitted scores without verifying the GM’s allowed method and locked roll history. A sheet can therefore exceed the campaign’s character-creation rules. | `electron/tableServer.cjs` (wizard options and `build-character`), `src/characters/Wizard5e.tsx` |
| 188 | An active relay download still has a fixed 30-second deadline. Transfer progress does not renew it, the host forwards data without backpressure, and the heartbeat has no missed-pong recovery. The lobby uses IPv4 for check-in and may return the stored direct address during a relay outage. Browser cancellation now reaches the host. | `website/src/relay.js` (HTTP stream and timer), `electron/relayClient.cjs`, `electron/lobby.cjs`, `website/src/worker.js` (`join`) |
| 189 | Manual rolls share forced dice and labeling state across asynchronous work, so another roll can use the wrong faces or label. Stop cannot cancel an outstanding assistant request. Player preferences still accept large GM-oriented settings and update memory before a potentially failed save. The preference-size calculation is now linear. | `electron/tableServer.cjs` (`withManual`), `electron/assistant.cjs` (`ask`, `stop`), `electron/prefs.cjs` (`cleanPrefs`, `set`) |
| 190 | If the backend exits before it is ready, a waiter can remain attached to the old promise while restart attempts repeat. An old pop-out’s close handler can remove the new window’s registration. Stopping a connecting relay can leave its readiness promise unsettled, and failed host startup has incomplete cleanup. | `electron/main.cjs` (`startBackend`, pop-out close handler), `electron/relayClient.cjs` (`stop`), `electron/backend.cjs` (`start-host`) |
| 206 | The relay’s player WebSocket admission has no origin check. A failed send drops the relay-side entry without closing its host peer. The combat tool declares `power` twice, losing one description. Account sign-out changes the in-memory token list before a failed write can be rolled back. | `website/src/relay.js` (player sockets), `electron/agent/tools.cjs` (`kraken_combat`), `electron/accounts.cjs` (`signOut`) |

#### Books, imports, rules, and character sheets

| ID | What remains and why it matters | Current source |
|---|---|---|
| 180 | Several import and pack readers still lack reliable directory containment or bounded allocation and decompression. A malformed book can write outside its intended folder, exhaust memory, or leave an incomplete temporary extraction. This was a defensive source review. | `electron/importers/foundryModule.cjs`, `electron/importers/foundryPack.cjs`, `electron/backend.cjs` (`packHome`), `electron/artPacks.cjs`, `electron/decals.cjs`, `electron/packs.cjs` |
| 181 | A Foundry read-aloud box followed by a GM paragraph converted to one unclosed frame containing both paragraphs. Other unresolved paths include a LevelDB reader without an end-of-input guard, a missing embedded ID suppressing its siblings, and generated XML or JSON references that can break on quotes or other special characters. | `electron/importers/foundryModule.cjs` (`richText`), `electron/importers/leveldb.cjs`, `electron/importers/foundryPack.cjs`, `electron/exportPack.cjs` |
| 182 | A qualified DMG link selected the PHB table in a two-book fixture. An ordinary `[1/2]` in a rolled result threw an error and aborted the roll. A pack in a subfolder can also miss a filename lookup when its manifest has a different name. | `electron/content.cjs` (`findTable`), `shared/tables/roll.mjs` (`rollTable`), `electron/packs.cjs` (`packIndex`) |
| 183 | A one-round Bless survived **Next Round** from round zero but vanished on **Next Turn** before the first creature acted. Both paths were run on fresh local tables. Separately, a zero-count row can still be sold or deposited as one item, and negative-year date decoding can charge supplies against the wrong day. | `electron/combat.cjs` (`nextStep`, `nextRoundStep`), `electron/shop.cjs`, `electron/party.cjs` (`stashPut`), `electron/bookkeeping.cjs` (`timePassed`) |
| 184 | In Chrome, switching Basic Fantasy from Magic-User to Thief with maximum first-level HP removed the displayed 4 HP and disabled Finish. Both classes use d4. C&C can start with empty scores under a restricted method. Astra and Traveller still assign new inventory IDs by row count, which can overwrite an item after a deletion. | `src/characters/WizardBf.tsx`, `src/characters/Wizard.tsx`, `electron/astra.cjs` and `electron/mgt2.cjs` (inventory drop) |
| 199 | The bookshelf can merge distinct packs with the same name, miss deeper folders or fail on an unreadable subfolder. A public clock can announce its hidden rival’s name. The Ironsworn and Starforged Party Sheet reads the wrong fields for Health, Spirit and Supply, so depleted meters can display as 5. | `electron/books.cjs` (shelf scan), `electron/clocks.cjs` (rival completion), `electron/party.cjs` (`ironsworn` summary) |
| 200 | Production import functions returned full Stealth proficiency for a Foundry value of 0.5 and zero XP for a CR 24 NPC. The module map path still reads only object-shaped grid sizes, so an older numeric grid can become 100 pixels. The distinct heavy-armor defect in 222 passed its negative-Dexterity check. | `electron/importers/foundryDocument.cjs` (character skills), `electron/importers/foundryModule.cjs` (`actorToNpc`, scene import) |
| 201 | Shire weekdays went from Sunday to Sterday on consecutive ordinary dates, “The Satyr Guide” selected Athas, and all three configured Eberron moons returned the same lunar day. Also, advancing time still loops across years without a delta bound, and editing a calendar note can put it on an invalid day. | `shared/calendars.mjs` (`weekday`, `settingCalendar`, `moonsOn`, `addDays`), `electron/calendar.cjs` (`advance`, `updateNote`) |
| 202 | Three supplies with a blank uses field returned zero food, and an imported magic flag was read as false. Heal-card undo records the requested reversal even when less HP can be reversed. Default Fate explosions compare against an unreachable value, and critical doubling can miss a spaced second damage die. | `shared/bookkeeping/bookkeeping.mjs`, `shared/records/categorize.mjs`, `electron/combat.cjs` (`applyCard`), `electron/dice.cjs`, `electron/modifiers.cjs` |
| 203 | A 2014 Fighter 2 / Paladin 1 received two first-level slots. A d6 wizard with Constitution 1 had 1 HP at both level 1 and level 5. Fixed class tool proficiencies, legacy preparation counts, subclass spell choices, and the display of zero racial adjustments also have gaps. | `shared/dnd5e/rules.mjs` (`derive`, `buildFromSpec`, `levelUp`), `shared/dnd5e/wizard.mjs`, `shared/dnd5e/levelup.mjs`, `src/characters/Wizard5e.tsx` |
| 204 | A Basic Fantasy weapon named “Sword +1” with a stored +1 gained two points of attack and damage. In C&C, a race change can clear maximum first-level HP, and the sheet omits Class Plus or misstates supporting-class abilities. The 3.5E score-swap leaves the low-reroll marker behind. AD&D 2E uses pre-racial INT/WIS for wizard language and spell guidance. | `shared/bfrpg/rules.mjs` (`magicOf`), `src/characters/Wizard.tsx`, `src/rulesets/cnc.tsx`, `shared/dnd35/wizard.mjs` (`swapScores`), `src/characters/Wizard2e.tsx` |
| 205 | A partial C&C, 5E or Basic Fantasy wizard-settings update can reset neighboring settings. The UI normally submits the full object. A Forged owner’s direct sheet edit also treats action dots as editable, although the sheet disables this and advancement charges points. | `electron/tableServer.cjs` (table-option merge), `electron/forged.cjs` (`editForged`), `src/rulesets/forged.tsx` |
| 211 | The 5E confirmation page shows coins before equipment purchases. The classic Astra wizard keeps the cart when a path changes. Descending Darkness level-up controls use 20 instead of the ruleset cap of 12. A 3.5E drop rejects a supported spell-description record. Exporting a 5E sheet through the client serializer stamped the file “Castles & Crusades.” | `src/characters/Wizard5e.tsx`, `WizardAstra.tsx`, `ApplyDialog.tsx`, `characterFiles.tsx`, `src/rulesets/dnd5e.tsx`, `electron/dnd35.cjs`, `shared/siege/interchange.mjs` |
| 223 | A multi-day holiday now crosses month and year boundaries in the host and calendar grid. In Chrome, February 1’s tile showed a festival starting January 31, but its selected-day holiday list was empty. The detail panel still filters by the starting month, also hiding the GM’s remove control there. | `src/notes/CalendarWindow.tsx` (`holidaysAt`, `dayHolidays`), `shared/calendars.mjs` (`holidaysOn`, `holidayCovers`) |

#### Dice, audio, assets, and other interface behavior

| ID | What remains and why it matters | Current source |
|---|---|---|
| 170 | In a browser fixture, an old roll’s deferred callback ran after dice disconnect and overwrote the new value. Map, party, combat and chat callbacks can outlive the socket that queued them. A per-map sequence helps within one connection but does not invalidate a previous session. | `src/session/useSession.ts` (deferred message handlers), `src/dice/diceStore.ts` (`disconnect`, `whenSettled`) |
| 178 | Refresh now clears decoded audio and versions sound requests. Replacing an image at the same ID can still leave old artwork, wallpapers, decals, towers or GM icons visible because the image URL stays stable and the host permits an hour of caching. | `src/session/useSession.ts` (`artUrl`, `decalUrl`), `electron/tableServer.cjs` (image routes), `src/ui/Desktop.tsx` (wallpaper dimensions) |
| 179 | Several dice-face, material and inclusion caches still grow with each distinct color. Repeated picker changes retain old GPU resources. Gilded-texture eviction and pack-emblem cleanup are present. This finding concerns the remaining caches, without a measured VRAM estimate. | `src/dice/models.ts` (`labels`, `shells`, `glassInners`, `inclusionCache`), `src/dice/DiceWindow.tsx` |
| 191 | Folders accepts some wallpaper, decal and GM-icon formats the corresponding reader cannot display. Its Windows file counter recognizes only forward-slash separators, so nested or hidden content can inflate the displayed total. | `electron/backend.cjs` (`CONTENT_KINDS`, `countIn`), `electron/decals.cjs` |
| 193 | In Chrome, completing the newer dice-pack refresh first and the older one last left the old list active. Failed image preloading can cache a blank tray thumbnail. The external tower’s screen bounds still use fixed dimensions at larger scales. Renderer disposal has been added. | `src/dice/dicePacks.ts` (`fetchPacks`), `src/dice/trayArt.ts`, `src/ui/ChatDock.tsx` (`towerFits`) |
| 194 | Sound Pack Maker files window sounds under chat triggers. A locked or unlocking door can be silent with an older pack because the relevant legacy effect folders are absent from the fallback list. Preview URL cleanup is present. | `electron/soundPackMaker.cjs` (`SECTIONS`), `shared/map/doors.mjs` (`doorSoundFolders`) |
| 195 | Numbered `Scene` wallpaper filenames can miss automatic Fill. A new image may inherit the previous image’s fit, and the open picker can retain its previous selection after another control changes the setting. | `src/ui/Settings.tsx` (`DecalPicker`, `choose`) |
| 196 | A drop with no resolvable tracker target can clear prior targets and continue into an untargeted attack or cast. An empty source entry ID also defeats the record fallback. Leave retains fields including calendar, clocks, torches and notices until later messages replace them. This overlaps the session-reset portion of November 28 entry 150. | `src/effects/drops.ts` (`dropOnCreature`), `src/session/useSession.ts` (`reset`, join handler) |
| 197 | A cached record name can suppress correction of a reopened window’s stale title. Handout shortcuts can refer to a scene missing from the adventure, and preload looks in the old adventure after switching. Window toggling also compares raw z-order, and header controls propagate double-clicks. The popped-book page jump now has a listener. | `src/ui/Desktop.tsx` (`lastRecordNames`), `src/App.tsx` (`preloadNamed`, handout shortcuts), `src/ui/Windows.tsx`, `src/books/Books.tsx` (`jumpListeners`) |
| 208 | Dice previews omit effect colors and direction. Image deduplication can discard the requested replacement filename for a tower’s lit twin. A monster folder with no remaining letters can produce an overbroad sound match. The alleged missing-accent crash was not established on the normal pack path, which supplies a default. | `src/dice/DicePreview.tsx`, `electron/decals.cjs` (replacement), `electron/soundTriggers.cjs` (monster folder matching) |
| 209 | The modifier menu uses unadjusted pointer coordinates at non-default zoom. Pop-outs omit text-size, reduced-motion and color-safe settings. `/check` uses the first owned character even when the player is speaking as another. Relay invite passwords share one tab-storage key across table paths. | `src/ui/ModifierBox.tsx`, `src/ui/PopOut.tsx`, `src/ui/chatCommands.ts`, `src/setup/SetupScreen.tsx` |
| 210 | Later QuickSlot pages display F13–F48 where the shortcuts are F1–F12. Returning to a story’s first entry can retain its previous title. Leave can retain the held-map ID. Resizing can stack same-kind windows because they read one saved placement. The floating-window resize listener itself is now stable. | `src/ui/QuickSlots.tsx`, `src/books/Library.tsx` (`StoryWindow`), `src/App.tsx`, `src/ui/Windows.tsx` (`memoryOf`, `remembered`) |

### December 6 corrections supported by this review

| IDs | What the current implementation or test establishes |
|---|---|
| 157, 158, 160 | The table verifies relay metadata against the local peer and server secret. The relay stores ownership across disconnects and checks it on lobby registration. HEAD and null-body responses have a response path that settles the request. These are source checks of the repository. |
| 162, 164, 167, 168 | Player creation resolves the rules module. The assistant withholds Sound Pack Maker and guards Foundry module arguments and relative module paths. That guard also rejects bare Foundry module IDs in assistant requests. The FG books path selects from the indexed list. Invalid numeric entities returned safely. In Chrome, typing a note and immediately unmounting the focused editor saved the text before the 900 ms timer. |
| 174, 175, 177 | Explored-floor visibility uses the stored tile level. GM vision preview retains its selected hidden token. Ambience and placed-loop completion use a session generation independent of volume changes. |
| 185, 198 | Both originally missing messages, `torch-action` and `party-add-award`, have tool mappings. Current coverage failures concern different controls, listed below. Session Log is marked GM-only in Quick Search, and Enter checks composition state. |
| 213, 214, 215, 216, 217 | A description edit preserved Core-before-Expansion lookup order. Concurrent Rope and Lamp grants preserved both items on Fate and Ironsworn sheets. Studio weather merges retain the existing player restriction and group by ID. Explicit door groups stay separate. Map-group Undo captures the prior state and restores layer memberships by ID. |
| 218, 219, 220, 221, 222 | Sound Pack Maker accounts for over-limit selections and checks the expanded draft inventory. Stop cancels pending one-shots. Creature art keys include the matching text, and art scans compare key membership. The direct Foundry NPC importer returned AC 18 for plate armor at Dexterity 6. |
| 224, 225, 226, 227, 228 | Chrome kept backdrop cycling paused after the pointer left a focused dot. Torch persistence carries remaining time and warning state. The preference-size calculation now counts JSON characters and separators correctly at the store’s 400,000-character limit. Pictures clears its scoped tabs on Leave. Local folder playback resolves the folder again and caches by the returned file ID. |

### Verification and limits

- **Historical evidence.** All 25 fix commits cited in the November 19–20 status tables have patch-identical counterparts in the current branch history. The November 28 follow-up and both December fix batches are also in this history. A matching patch establishes that a fix landed. Current tests and the remaining defects above qualify what still works.
- **Repository checks.** Of 90 selected project checks, 80 passed, six stopped on assertions, two could not launch Electron and two explicitly skipped their external Foundry or FG comparison. `tsc --noEmit` and the standalone manifest check also passed.
- **Assertions investigated.** The November 6 audit expected a blank Descending Darkness character at level 0 and 0 HP. The current blank sheet is level 1 with 1 HP. Changing only that expectation in memory let the full original audit pass. The locked-door check expected an exception, while the current door stays locked and rattles. The Studio wall-cache fixture edited a wall without advancing the editor's save revision. Diagnostic reruns accounting for those behaviors passed. The remaining failed checks were `check-astra` (manifest field whitelist), `check-sound` (Hull Breach trigger folder) and `check-item-art` (274 expected pictures missing or misplaced). The two Electron launch failures were `check-wizard` and `check-studio-tools`. These results do not establish complete desktop parity.
- **Current coverage failure.** `npm run coverage` exits 1 for the `theater` and `combat-vfx-test` messages and Studio’s `mode:hazards` control. All three concern changes present in the working tree. They are separate from the two messages originally reported in 185.
- **Security evidence.** Relay, access-control and archive verdicts are defensive source findings. Browser storage is scoped by origin, which matters for 159. [MDN documentation](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage)

---

## GPT-6.2 Astra — December 10, 2026 at 10:35 AM PST

**The bug list remains open.** Two campaign-save defects can lose or mix recoverable data. This review covered the Maelstrom VTT 1.3.7 working tree on `main` at `b5bcba39003108f728f8dacfe87cbcda9fbd2975`. Synthetic campaigns, separate profiles and loopback clients were used throughout.

### Newly reproduced defects

| ID and priority | Trigger, root cause and observed impact | Smallest durable fix and acceptance test |
|---|---|---|
| **MVT-20261210-229 · High · Interrupted save mixes revisions** | Saved round 1 / 10 HP. Interrupted a child process saving round 2 / 7 HP immediately before it opened the state temporary file. Reopening yielded **round 1 / 7 HP**, with both files individually valid. A normal retry yielded round 2 / 7 HP. Records and state are published by separate renames. `electron/campaigns.cjs:145,161,171`, `electron/backend.cjs:415,516`. | Stage both files and atomically publish the matching generation. Reuse the committed records generation on state-only saves. Preserve legacy reads and the preceding complete generation. Interrupt at every write and rename, restart, then verify that HP, round and tracker links always agree. Budget disk space for the retained generation. |
| **MVT-20261210-230 · High · Malformed records erase a recoverable roster** | A syntactically valid JSON object in place of the record array bypassed a good one-record backup. Hosting and leaving the test campaign lost the named record and rotated the malformed object into the immediate backup. Invalid JSON syntax correctly selected the backup. A successful parse is accepted before checking the shape. `electron/campaigns.cjs:40,161,171`, `electron/backend.cjs:516,533`. | Validate each candidate before accepting it or rotating backups. Permit valid empty arrays and legacy embedded records. Preserve files if all candidates are invalid. Test Play → Leave → reopen with each input and verify the recovered roster and backup. |
| **MVT-20261210-231 · High · Idle Stage continuously requests both catalogs** | Two production-browser runs issued **345 and 541 requests per catalog in 900 ms**, compared with zero while closed. A sound response changes trigger state and produces a fresh session object, restarting the effect that loads both lists. `src/theater/TheaterWindow.tsx:30`, `src/session/useSession.ts:1710,1772,1973`, `electron/tableServer.cjs:3189`. | Depend on stable catalog callbacks and an explicit content refresh signal. Count requests during idle, unrelated chat, refresh, campaign change and reopen. Each intended load should fetch each list once and newly added media should appear. |
| **MVT-20261210-232 · Medium · Stage removes spaces while typing a title** | Twice in Chrome, typing “ Beta” after “Alpha” at 100 ms per key produced “AlphaBeta”. Setting the whole field to “Alpha Beta” kept the space. The controlled field receives the host’s trimmed value between keystrokes. `src/theater/TheaterWindow.tsx:57,284`, `electron/theater.cjs:12,75,168`. | Keep a focused local draft and commit on blur or Enter. Flush on act switch and intentional close. Test typing, paste, IME composition, reopen and what connected players see. |
| **MVT-20261210-233 · Medium · A refused numbered label consumes its number** | A locked group refused its first label and advanced from 1 to 2. After unlocking, the first visible label displayed **2**. The host creates/resolves the group and increments the counter before checking the lock. `src/table/MapView.tsx:2071`, `electron/mapState.cjs:3437-3455`. | Validate before creating the group or changing its counter, then commit label and counter together. Test repeated refusals, successful placement, save/reopen and Undo. Preserve the documented no-reuse rule for numbers successfully issued. |
| **MVT-20261210-234 · Medium · A die can finish perched above the table** | The existing throw test found height 1.32 against its 1.2 threshold. An independent three-d6 throw on an empty 30 × 16 tray ended at frame 345 with a die at **1.3521**. The last 40 frames accept a sleeping perched die. Another fixture with previous dice reached the cap at 1.4836. The host’s rolled face remained correct. `src/dice/throw.ts:213,254,260,289`, `src/dice/DiceLayer.tsx:450,461`, `scripts/check-dice-throw.ts:48`. | Validate the final pose and give a perched die a bounded settling pass. Preserve faces and collisions. For the empty tray initialize unsigned 32-bit state to 980 × 2654435761, advance by 1664525 × state + 1013904223 modulo 2³², and divide by 2³² per draw. Use the first four draws for x, y, vx, vy, velocities scaled to [−1,1], then the same generator for simulation. Check rails, occupied trays and both qualities. |
| **MVT-20261210-235 · Low · Windows invite QR test fails before encoding** | A generated ES module imports a Windows drive path as a module specifier. The loader rejected it. Changing only that specifier to a file URL in a disposable test copy allowed the router fixtures and three independent OpenCV QR decodes to pass. `scripts/check-port-mapping.mjs:127,130`, `src/ui/qr.ts:58`. | Generate the import with `pathToFileURL(...).href`. Run the same checks from a spaced Windows path and on Linux. |

### Rechecks of earlier findings

The 8:22 AM entry above inventories the full historical list. This table gives fresh evidence for the prior cases revisited on this checkout. Other historical verdicts retain their earlier evidence and date.

| Earlier item | Current disposition and acceptance criterion |
|---|---|
| December 6, 172 · High | **Open, reproduced.** Behind a 35° lighthouse at (100,100), the point (70,100) was both unlit and brightly lit with direction 0 and bright/dim radii 64/128. Share the effective beam predicate and compare both tests around the sweep. `shared/map/geometry.mjs:920,929`. |
| 183 · High | **Open, reproduced.** A one-turn Bless expired on Next Turn from round zero and survived Next Round from an equivalent fresh one-actor table. Both reached round one. Align the first-round expiry and test later rounds too. Other branches of this bundled item were outside the recheck. `electron/combat.cjs:4118,4168`. |
| 212 · High | **Open, reproduced.** A player’s published image URL returned scene A, then scene B before B’s layout was published. Both requests succeeded. Keep the revisioned artwork and published scene metadata together. Test old and new URLs through publish, cancel and reconnect. `src/session/useSession.ts:1425`, `electron/tableServer.cjs:2903,3544,6530`. |
| 223 · Medium | **Partly fixed.** The grid showed a three-day January 31 holiday on February 1. The selected-day detail predicate still rejected it. Use the same occurrence test for details and removal. `src/notes/CalendarWindow.tsx:59,62,202`, `shared/calendars.mjs:520,533`. |
| 185 · Medium | **Original torch and party-award mappings fixed.** Coverage currently fails on three other controls, `theater`, `combat-vfx-test` and Studio `mode:hazards`. Add normal tool-to-host action tests for each. The standalone manifest check passed. `scripts/check-coverage.mjs:63,93`. |
| 213, 217, 226 | **Fixed for the original cases.** Editing a description preserved the earlier of two same-name spell IDs. Group edits capture Undo and restore membership by ID. All 21 preference entries survived at precisely 400,000 JSON characters and one extra character evicted the oldest. Retain those boundary tests. `electron/records.cjs:240,300`, `electron/mapState.cjs:3504,3556`, `electron/prefs.cjs:106-137`. |
| 170 and November 19 item 002 | **170 unverified in this pass.** Release an old dice callback after joining a different campaign to test the reported race. **002’s syntax-error fallback worked.** It does not cover a valid JSON object of the wrong shape or mixed generations of valid files. |

### Checks and disputed failures

64 distinct project checks produced **53 passes, nine failures, one live Foundry skip and one unavailable native Electron launch**. TypeScript and a fresh production build passed independently. Map and doors expect a thrown refusal for a locked rattle. Studio web changes a wall without advancing the editor revision. Those failures alone do not demonstrate broken door or wall behavior. Astra’s expected manifest keys and the Hull Breach sound-folder check differ from current content and need reconciliation. Module export passed all assertions, including map and links, after 2.2 seconds for a second shelf’s cache to expire. The other failures were 3D dice, Windows port mapping and agent coverage, described above. See `scripts/check-map.mjs:166`, `scripts/check-doors.mjs:67`, `studio/web/play.js:363`, `scripts/check-sound.mjs:75` and `electron/books.cjs:547,553`.

The [optimization report](Optimization.md) gives the environment, measured workflows and coverage gaps. Address campaign recovery first and the idle Stage loop next.


---

## Resolution Update — December 10, 2026 (Waves 1 & 2, Antigravity)

All **7 newly reproduced defects (`MVT-20261210-229`–`235`)** and all **5 rechecked open items (`172`, `183`, `212`, `223`, `185`/coverage)** from the December 10 Astra Extra High audit have been fixed and verified without feature loss. Prior entries above remain preserved verbatim.

### Resolved Defects & Rechecks

| ID | Status | Fix Summary & Files | Verification |
|---|---|---|---|
| **MVT-20261210-229** | **Fixed** (Wave 1 · `435ddcd2`) | Paired atomic campaign save generations in `electron/campaigns.cjs` and `electron/backend.cjs`: stages records to `records.g<gen>.json`, commits `state.json` with `{ _gen, _recordsHash, _recordsFile }` (reusing `_recordsHash` on state-only saves), promotes to `records.json`, and resolves matching `_recordsHash` across staged/live/backup candidates on recovery. | `node scripts/check-campaign-files.mjs`, `node scripts/check-security-fixes.mjs`, plus crash-interruption tests before and after `state.json` rename (`PASS 229-paired-atomic-recovery`). |
| **MVT-20261210-230** | **Fixed** (Wave 1 · `435ddcd2`) | Added structural shape validators (`isCampaignsDoc`, `isStateDoc`, `isRecordsDoc`) in `electron/campaigns.cjs` so `readJson()` rejects wrong-shaped JSON (e.g., `{}` in `records.json`) to recover valid `.bak`, throws `damaged` when all candidates are invalid, and `writeAtomic()` never rotates a malformed file over a valid `.bak`. | `PASS 230-malformed-records-backup-guard` (`{}` recovers `.bak`, next write preserves valid `.bak`, double-malformed throws `damaged`). |
| **MVT-20261210-231** | **Fixed** (Wave 1 · `435ddcd2`) | Replaced `[session]` effect dependency in `src/theater/TheaterWindow.tsx` with stable callbacks and explicit `[decalList, soundList, contentAt, role]` so opening Stage fetches catalogs once for GM and only re-fetches on `content-refresh`. | `npm run build` clean; stable callback deps verified. |
| **MVT-20261210-232** | **Fixed** (Wave 1 · `435ddcd2`) | Added focused local drafts (`nameDraft`, `subtitleDraft`, `readAloudDraft`) in `src/theater/TheaterWindow.tsx` with IME composition guard (`!e.nativeEvent.isComposing`), committing on blur, Enter, act switch, and unmount so trailing spaces are never stripped mid-typing. | `npm run build` clean; draft flush on blur/Enter/act-switch/unmount verified. |
| **MVT-20261210-233** | **Fixed** (Wave 1 · `435ddcd2`) | Reordered validation in `electron/mapState.cjs` (`addLabel`) to check group locks and label validity *before* calling `groupOf()` or advancing `group.nextNumber`; preserved existing non-reuse rule for issued numbers. | `PASS 233-locked-label-numbering` (locked refusal leaves `#1` unconsumed; valid placements issue `#1`, `#2`, delete `#2` → `#3`). |
| **MVT-20261210-234** | **Fixed** (Wave 2) | Added a bounded post-loop settling pass (`extraSettle` frames) and `kickPerched()` helper in `src/dice/throw.ts` so any die perched above `y > 1` at the end of the main loop slides off its support and settles flat before final face labeling (`labelsFor`). | `npm run dice` (`DICE_OK`, 54/54 throws, 12/12 collisions), exact Astra LCG seed `980` (`final ys = 0.460, 0.460, 0.460`, faces preserved), 1,000 seeded 3d6 throws (`0/3,000` perched, `maxY = 0.782`), and 60 Light-mode mixed-polyhedra throws (`maxY = 0.805`). |
| **MVT-20261210-235** | **Fixed** (Wave 1 · `435ddcd2`) | Switched generated import specifier in `scripts/check-port-mapping.mjs` to `pathToFileURL(path.resolve("src/ui/qr.ts")).href`. | `node scripts/check-port-mapping.mjs` → `PORT_MAPPING_OK` on Windows spaced path. |
| **Recheck `172`** | **Fixed** (Wave 1 · `435ddcd2`) | Extracted shared `inLightBeam(x, y, light, radius)` in `shared/map/geometry.mjs` used by both `brightlyLit()` and `lit()`. | `PASS 172-brightly-lit-beam-cone` (35° beam returns `true` inside cone and `false` on all 3 directions behind beam). |
| **Recheck `183`** | **Fixed** (Wave 1 · `435ddcd2`) | Guarded `passInitiative(...)` in `electron/combat.cjs` (`nextStep`) with `if (state.round > 0)` so advancing Round 0 → 1 via **Next Turn** matches **Next Round**. | `node scripts/check-combat.mjs` (`COMBAT_OK`) + `PASS 183-round-zero-next-turn` (1-round Bless survives Round 0 → 1 via `next`). |
| **Recheck `212`** | **Fixed** (Wave 1 · `435ddcd2`) | Staged scene artwork upload via `setImage(bytes, mime, { stage: true })` (`electron/tableServer.cjs`, `electron/backend.cjs`, `electron/preload.cjs`, `src/kraken.d.ts`, `src/session/useSession.ts`), promoting atomically inside `msg.type === "scene"` via `imageHash` and enforcing content-hash matching on `GET /table/image?v=<hash>`. | `PASS 212-atomic-scene-image-staging` (staged B never overwrites live A; after B commit, stale `v=<hashA>` returns `404` and never B's bytes; `v=<hashB>` returns B). |
| **Recheck `223`** | **Fixed** (Wave 1 · `435ddcd2`) | Exported `holidayCoversDay(calendar, year, dayOfYearIndex, holiday)` from `shared/calendars.mjs` and wired it into `src/notes/CalendarWindow.tsx` selected-day details. | `PASS 223-calendar-holiday-covers-day` (Feb 1 matches `month: 1, day: 1`, Jan 31 and Feb 2 rejected). |
| **Recheck `185` / Coverage** | **Fixed** (Wave 2) | Added `kraken_theater` tool (`electron/agent/tools.cjs`, `electron/tableServer.cjs`), `test` action on `kraken_fx` for `combat-vfx-test`, and `hazard` action (plus `vfxProps` update/remove) for Studio `mode:hazards` (`studio/web/agent.js`, `electron/studio/agentTools.cjs`, `scripts/check-coverage.mjs`). | `npm run coverage` → `COVERAGE_OK 134 table messages, 52 tracker actions and 86 Map Studio controls, 133 tools` + `MANIFESTS_OK` + live tool execution test (`PASS coverage-new-agent-tools`). |


---

## Phase 3 Verification & Live GUI Testing — December 10, 2026 (Antigravity)

### Stale Repository Checks Reconciled (100% Green)
- **`scripts/check-map.mjs` & `scripts/check-doors.mjs`:** Updated locked-door assertions to match the current locked-rattle behavior (`door: { action: "locked" }` emote and `state === 2` preserved rather than throwing an error).
- **`scripts/check-sound.mjs`:** Reconciled optional Sci-Fi SSD triggers (`sfx/Effects/Sci-Fi/...`) and `sfx/Weapons/Firearm/` with the Placeholder pack check (`SOUND_OK`).
- **`scripts/check-astra.mjs`:** Synced the expected manifest edit whitelist (`people`, `rank`, `age`, `shipShares`) with `shared/astra/manifest.mjs` (`ASTRA_OK`).
- **`scripts/check-studio-web.mjs`:** Incremented `window.KrakenStudio.revision` in the fixture when mutating `project.walls[0]` (`STUDIO_WEB_OK`).

### Live GUI Testing Results (Visible Electron Desktop + Browser Player)
- Launched the built production Electron desktop app (`dist/index.html`) visibly in an isolated test profile (`--user-data-dir=.../gui-test-profile`):
  - **LAN-Only Fast Host (Opt `#6`):** Created `"GUI Verification Campaign"` with LAN enabled and Internet disabled; clicking **Play** opened the tabletop immediately.
  - **Precompressed JS/CSS Delivery (Opt `#5`):** Live Electron HTTP host served `index-DWL4vVYP.js` as `Content-Encoding: gzip`, `Vary: Accept-Encoding`, `809,441` bytes (vs `2,654 KB` raw). A fresh browser player (`GuiPlayer`) loaded `http://127.0.0.1:47300` with `9/9` HTTP 200 initial asset requests, `0` failed requests, and `0` console errors, joining the table cleanly.
  - **Stage Title Typing (`232`) & Live Sync:** Typed `" Alpha Beta"` at 100 ms/char into Act Title; spaces stayed intact (`"Tempest on the Road Alpha Beta"`) across the editor, live banner, connected player browser, and disk save (`STATE_GEN=9`, `_recordsHash=9170f6bfb1422c85` verified on Leave + reopen).
  - **Weather In-Place Slider Update (Opt `#9`):** Ramped live Thunderstorm intensity from `65%` → `95%` on the live Stage with continuous animation and zero WebGL context reset/flicker.
  - **3D Dice Roll (`234`):** Rolled `/r 3d6` (`10`) in Chat on the live tabletop; synced to both DM and connected player.
  - **UX Improvement Discovered During Live GUI Test (`src/theater/TheaterWindow.tsx`):** Added a quick **Search music & ambience** filter (with live match counts and Clear button) plus **Play / Stop Cue Audio** and per-cue **Play / Stop** buttons directly inside Stage → **Soundscape Cues**; rebuilt and verified live (`"rain"` filtered `Music Track (2)` and `Ambience Loop (6)`, and **Play** started **Rain Heavy** immediately for the table).


---

## Phase 4 Verification & Hardening — December 10, 2026 (Antigravity)

- **`MVT-20261206-170` · Fixed (`dbc04527`):** Confirmed and fixed the unverified delayed 3D-dice callback race across campaign switches. Added `rolling.reset()` (clearing `pending`, `queue`, `settledQueue`, `lineCallbacks`, `lastPendingKey`, and cancelling tracked 12 s fallback timers via `rollEpoch`) called from `diceStore.disconnect()` and `connect()`, and added `generation.current !== gen` guards to all 5 deferred `rolling.whenSettled` / `rolling.whenLastRollLanded` callbacks (`map`, `party`, `combat`, `float`, and followup `chat`) in `src/dice/diceStore.ts` and `src/session/useSession.ts`. Verified via `PASS 170-dice-disconnect-race`, `npm run build`, and `npm run dice` (54/54 settled).
- **Default Window Positioning Polish (`da2b24ae`):** Updated default coordinates in `src/ui/Windows.tsx` for `theater` (`x: 404, y: 108`) and `charselect` (`x: 960, y: 112`) so Stage opens right of Chat and both windows stay clear of the top-center live Stage banner by default.
- **Cloud Relay Proxy Verification (Stage 4C):** Verified `electron/relayClient.cjs` end-to-end against a loopback TableRelay harness wired to `createTableServer({ webRoot: "dist" })`:
  - `PASS relay-precompressed-js-css-sha256` (gzip, identity, and `HEAD` through 192 KB base64 chunked relay stream match `dist/assets/` byte-for-byte SHA-256 with `Content-Encoding: gzip` and `Vary: Accept-Encoding`).
  - `PASS relay-ws-join-and-hosttoken-strip` (relayed client supplying `hostToken` cannot claim DM role).
  - `PASS relay-staged-scene-image-parity` (staged scene artwork `212` behaves atomically over the relay).



---

## Phase 5 Live GUI Testing & Proactive LOS/Fog-of-War Fixes — December 10, 2026 (Antigravity)

Live real-user tabletop testing in the visible Electron desktop app (**Descending Darkness** — *"Watchtower Live Play"* / **The Watchtower Yard**) caught and resolved three visual/spatial defects plus default window placement polish:

- **Animated Map Hazards Piercing LOS Walls & Closed Doors · Fixed (`ad8bca4b`):**
  - **Root cause:** `CombatVfxLayer.tsx` rendered persistent animated map hazards (`fire-wheel`, `flame-jet`, `steam-vent`, `brazier`, `geyser`, `saw-blade`, `spike-trap`, `portal`, `rune-circle`, `tesla-arc`) as unclipped `PlaneGeometry` quads / ribbons, causing fire spokes, flame jets, sparks, and arcs to pass straight through solid stone LOS walls and closed doors; in addition, `viewFor()` sent all `players: true` hazards regardless of player vision and `<CombatVfxLayer>` sat above `<FogOfWar>` unclipped.
  - **Fix:**
    - `electron/mapState.cjs`: Computes host-authoritative wall/door clip polygons (`clip`, cached in `visionCache` with `sense: "move"`, automatically invalidated on wall/door edits) for all radial/directional hazards and `arcBlocked` for wall/door-interrupted `tesla-arc` coils; filters player `vfxProps` by `vision` / `polygonsOverlap` and GM `mask` so unseen-room traps never leak to players.
    - `src/table/combatVfxShaders.ts` & `src/table/CombatVfxLayer.tsx`: Added `uAngle` shader rotation to `FIRE_WHEEL_FRAG`, `SAW_BLADE_FRAG`, and `RUNE_TEX_FRAG` plus `[0, 1]` UV bounds discard on hazard shaders so single-draw-call triangle-fan meshes (`makeClippedMesh`) stay locked razor-sharp to walls while fire/blades/runes spin smoothly inside; added particle wall-collision pruning (`pointInPoly` + `rayClipDist`) so sparks extinguish on wall impact; clipped the player `<CombatVfxLayer>` overlay to live `vision` polygons via CSS `clipPath` (`MapView.tsx`).
  - **Verification:** `HAZARD_LOS_CLIP_PASS` (Fire Wheel stops at stone wall, Flame Jet & Tesla Arc stop at closed door and resume immediately when door opens, player behind closed wall receives zero hidden room hazards), `npm run map`, `npm run map-play`, `npm run coverage`, `npm run dice`, and live Electron desktop screenshots confirming **Fire Wheel 1** stops razor-sharp at the Watchtower stone wall in both GM view and Play Test.
- **Weather FX Rendering Over Unexplored Fog of War · Fixed (`9040f9d5`, proactive live-GUI catch):**
  - **Root cause:** During **Play Test** (Player Vision) on *The Watchtower Yard*, `<Weather>` rendered on top of `<FogOfWar>` with only map-rectangle bounds, causing Rain/Snow/Lightning to render across the entire unexplored pitch-black Fog of War outside the player's room.
  - **Fix:** Wrapped `<Weather>` layers in `src/table/MapView.tsx` inside a viewport-aligned `.weather-vision-clip` container (`zIndex: 7`) clipped to live `vision` polygons when `vision !== null` (and skipped rendering when `vision.length === 0`).
  - **Verification:** Re-ran live **Play Test** on *The Watchtower Yard* — unexplored Fog of War is now 100% solid pitch black with Rain & Fire Wheel 1 strictly confined to the player's visible room.
- **Default Window Layout Polish (`9a677c2c`):** Repositioned default `books` (`Modules`, widened/tallened to `620×740` at `x: 404` so first-row book covers and `Active`/`Players` checkboxes are immediately visible without clipping), `imagelist`, `calendar`, `library`, `sound`, and `settings` in `src/ui/Windows.tsx` right of Chat (`x: 404`). Verified live in Electron (`Settings` opens cleanly right of Chat).
- **Additional Live GUI Checks Verified:** Calendar (`223` — added `"Frost Feast"` holiday on `1st Deepdark`), Weather live sliders (`Opt #9` — Rain Speed `30→60→90`, Intensity `85`, Direction `300°`), Mid-3D-Roll Leave (`170`/`229` — `/r 3d6` + immediate Leave saved `state.json` cleanly at `GEN=12`), and Quick Search (`Ctrl+K` — `"watchtower"` matched `BOOK The Empty Watchtower`).



---

## Phase 6 Medium Gameplay, Calendar, Dice & Window Fixes + Live GUI Testing — December 10, 2026 (Antigravity)

Resolved **6 open Medium findings (`MVT-20261206-195`, `196`, `197`, `198`, `201`, `202`)** plus partial `210` (`mapHeld`/`prep` disconnect cleanup) in three rollback-safe commits, verified with automated unit tests, full regression checks, and live visible Electron desktop testing:

- **`MVT-20261206-195` · Fixed (`fc13991a`):** Updated `DecalPicker` in `src/ui/Settings.tsx` to match numbered `Scene` wallpapers (`/(?:^|\/)(?:\d+[\s_-]+)?Scene[\s_-]/i`), return non-Scene wallpapers to `"tile"` instead of sticking on `"fill"`, sync `chosen` and `fit` with external option updates, and clear `"wallpaperFit"` preview on unmount only when `wallpaper` is true. Verified live in Electron (`Scene Bridge to Aldermere` → `Position: Fill`; `Tabletop / Battle Mat` → `Position: Tile`).
- **`MVT-20261206-196` · Fixed (`fc13991a`):** Guarded `ACTION_DRAG` and `CARD_DRAG_TYPE` (`spell`/`weapon`) drops in `src/effects/drops.ts` to return `false` early when `!targetEntry` (preserving existing targets and never firing untargeted attacks or spending spell slots on non-CT creatures), switched `action.entryId ??` to `action.entryId ||`, and cleared all remaining 16 session states/refs (`calendar`, `clocks`, `theater`, `combatVfx`, `torches`, `bookShelf`, `quickSlots`, `modifiers`, `options`, `bell`, `handRaised`, `notice`, `mapShareName`, `ruleset`, `assetRef`, `originRef`, `accountToken`) inside `useSession.ts` `reset()`. Verified via `PASS stage6a-drops`.
- **`MVT-20261206-198` · Verified & Hardened (`fc13991a`):** Confirmed `win-log` `gmOnly: true` and `isComposing` guard in `src/ui/QuickSearch.tsx`, added player gating for `win-effects` when `playerEffects === "none"`, and added `win-stage` (`Stage & Theater of the Mind`, `gmOnly: true`). Verified live in Electron (`Ctrl+K` → `"stage"` selects `WINDOW Stage & Theater of the Mind`).
- **`MVT-20261206-201` · Fixed (`0347d53f`):** Fixed Shire Reckoning in `shared/calendars.mjs` with `skipWeekdays: ["Mid-year's Day", "Overlithe"]` so the 364 week-days run continuously across months without skipping weekdays; added leading `\b` (`\btyr\b`) so `"satyr"`/`"martyr"` never trigger Dark Sun; gave Eberron's moons distinct cycles (`28`/`36`/`40` days) and offsets; added O(1) 400-year jumps + year clamping to `addDays()`; clamped `advance()` deltas and added day-bounds validation to `updateNote()` in `electron/calendar.cjs`. Verified via `STAGE6B_ALL_PASS`.
- **`MVT-20261206-202` · Fixed (`0347d53f`):** Tracked actual capped `unhealed = back` in `electron/combat.cjs` (`applyCard`); guarded empty-string `uses`/`charges` in `shared/bookkeeping/bookkeeping.mjs` (`foodLeft`, `waterLeft`, `eatDay`); checked `Boolean(data.isMagic || data.ismagic)` in `shared/records/categorize.mjs`; defaulted Fate die explosion threshold to `1` (with infinite-explosion guard) in `electron/dice.cjs` so `4dF!` explodes on `+1`; allowed optional whitespace after `[+-]` in `electron/modifiers.cjs` crit doubling (`"1d8 + 1d6"` → `"2d8 + 2d6"`). Verified via `STAGE6B_ALL_PASS`, `COMBAT_OK`, `DICE_OK`, and live Electron Chat roll `/r 4dF!` (exploded to 5 dice live on screen).
- **`MVT-20261206-197` · Fixed (`e7c76b15`):** Removed stale `lastRecordNames` cache in `src/ui/Desktop.tsx`; subscribed `BookWindow` to `jumpListeners` in `src/books/Books.tsx` so popped-out books jump to linked pages; used effective `onTop` z-index and `AT_BACK && !onTop` in `src/ui/Windows.tsx`; ignored header button clicks in `<header onDoubleClick>` in `src/ui/Windows.tsx` and `src/ui/ChatDock.tsx`; preserved `file` on book handout `prep` + emitted `picture` QuickSlots + made `preloadNamed` load target adventures locally without switching/publishing to players + cleared `mapHeld`/`prep` on disconnect in `src/App.tsx`.




---

## Phase 7 Medium Backend, Importer, Ruleset, Wizard & Low UI/Data Fixes + Live GUI Testing — December 10, 2026 (Antigravity)

Resolved **5 open Medium findings (`MVT-20261206-199`, `200`, `203`, `204`, `205`)** plus **partial/core fixes across 6 Low findings (`MVT-20261206-206`, `207`, `208`, `209`, `210`, `211`)** in three rollback-safe commits, verified with automated unit tests, full regression checks, and live visible Electron desktop testing:

- **`MVT-20261206-199` · Fixed (`aed64c07`):** Updated `electron/books.cjs` to traverse 2 subfolder levels in `gameFolders()`, wrapped subfolder `readdirSync` calls in `try/catch`, and disambiguated colliding subfolder pack IDs. Verified via `STAGE7A_ALL_PASS`.
- **`MVT-20261206-200` · Fixed (`aed64c07`):** Guarded linked/rival clock announcement privacy in `electron/clocks.cjs` (`!(clock.shown && rival.shown)` / `!(clock.shown && next.shown)`); updated Ironsworn/Starforged Party Sheet in `electron/party.cjs` to read `data.meters?.health/spirit/supply/momentum` first; preserved `0.5` half-proficiency in `electron/importers/foundryDocument.cjs`, added CR 21–30 `CR_XP` entries in `electron/importers/foundryModule.cjs`, and supported Foundry v10/v11 numeric `s.grid` in `electron/importers/fgMaps.cjs`. Verified via `STAGE7A_ALL_PASS`.
- **`MVT-20261206-205` · Fixed (`aed64c07`):** Shallow-merged `wizardCc`, `wizard5e`, and `wizardBf` in `electron/tableServer.cjs` (`setTableOptions`) and restricted direct `actions.*` edits to DM (`seat.role !== "dm"`) in `electron/forged.cjs`. Verified via `STAGE7A_ALL_PASS`.
- **`MVT-20261206-203` · Fixed (`e3fa46c3`):** Parsed and merged class tool proficiencies (`toolsList` + `toolprof` choices) across `shared/dnd5e/wizard.mjs`, `rules.mjs`, `apply.mjs`, and `src/characters/Wizard5e.tsx`; preserved `legacy` on multiclass packages/rows and used `Math.floor` for 2014 half-casters; passed `abilityMod` and `subclass?.name` in `shared/dnd5e/levelup.mjs` (`levelUpPlan`); clamped per-level HP gain to `>= 1` in `buildFromSpec`; filtered `n !== 0` in the Race `speciesAsi` summary bar. Verified via `STAGE7B_ALL_PASS` and live Electron Character Wizard (Ashborn displays `Ability Bonuses: WIS -1, CHA +1` with zero `+0` clutter).
- **`MVT-20261206-204` · Fixed (`e3fa46c3`):** Added `raceName` to `maxFirstHp` `useEffect` deps in `src/characters/Wizard.tsx`; filtered `ccsupport` via `isSupportAbility` and rendered `data.ccplus` in `src/rulesets/cnc.tsx` (`CncAbilities`); swapped `lowRerolled` entries alongside `abilities` in `shared/dnd35/wizard.mjs` (`swapScores`); passed `final("intelligence")` / `final("wisdom")` to `languageCount`, `spellSlots`, and `spellGuidance` in `src/characters/Wizard2e.tsx`; used `num(item?.bonus, 0) || num(...regex..., 0)` in `shared/bfrpg/rules.mjs` (`magicOf`). Verified via `STAGE7B_ALL_PASS`.
- **`MVT-20261206-206`–`211` Core Fixes (`e3fa46c3`, `3fdb4895`):**
  - `206` (part): Wrapped `accounts.signOut` in `saved(change, undo)` (`electron/accounts.cjs`).
  - `207` (part): Preserved `preset`/`animation`/`speed` in `cleanCarried()` & `lightSources()` (`electron/mapState.cjs`) and emitted clean 3-stop gradient when `brightStop <= 0` (`src/table/Lighting.tsx`).
  - `208` (part): Skipped SHA-1 dedup when `replace: true` (`electron/decals.cjs`) and skipped empty normalized monster folder names (`if (!plain) continue;` in `electron/soundTriggers.cjs`).
  - `209` (part): Mirrored `style.fontSize`, `data-reduce-motion`, and `data-color-safe` in `src/ui/PopOut.tsx`; resolved `speakAs` character in `src/ui/chatCommands.ts` (`testRoll`); keyed `kraken-invite:` with `/t/<id>` relay prefix in `src/setup/SetupScreen.tsx`.
  - `210` (part): Used `(menu.index % SLOTS_PER_PAGE) + 1` and `try/catch` on `readPage()` in `src/ui/QuickSlots.tsx` (verified live in Electron: page 2 slot 1 right-click shows `Quick slot F1`, not `F13`); updated `StoryWindow` title unconditionally via `windows.setTitle` in `src/books/Library.tsx`.
  - `211` (part): Displayed `gearSpent > 0 ? left : totals` on the `Wizard5e.tsx` Commit tab (verified live in Electron: Thief 85 GC kit − 25 gc Alchemist's Fire shows `60 GC` remaining); accepted `source.type === "spelldesc"` in `electron/dnd35.cjs`; passed `rulesetOfRecord(...)?.names?.[0]` to `toKrakenFile` in `src/characters/characterFiles.tsx`; replaced hardcoded max level `20` with `profileFor(data).maxLevel` in `src/characters/ApplyDialog.tsx` and `src/rulesets/dnd5e.tsx`.
- **Verification Summary:** `STAGE7A_ALL_PASS`, `STAGE7B_ALL_PASS`, `npm run build` (clean `tsc --noEmit` + `vite build`), `MAP_OK`, `MAP_PLAY_OK`, `COVERAGE_OK`, `MANIFESTS_OK`, `DICE_OK`, `COMBAT_OK`, and live Electron desktop verification on *Watchtower Live Play* (Modules `Rulesets` activation, live Character Wizard refresh, Ashborn Race summary, Thief Class, Kit B 85 GC → Alchemist's Fire purchase → Commit `60 GC`, QuickSlots page 2 `F1` context menu).




---

## Phase 8 Medium Audio/Map/Dice/Folders Fixes, Remaining `206`–`211` Sub-Items & Live GUI Polish — December 10, 2026 (Antigravity)

Closed out **4 open Medium findings (`MVT-20261206-191`, `192`, `193`, `194`)**, completed all remaining sub-items of **6 Low findings (`MVT-20261206-206`, `207`, `208`, `209`, `210`, `211`)**, and resolved the two live-GUI polish catches from Phase 7:

- **`MVT-20261206-191` · Fixed:** Updated `countIn()` in `electron/backend.cjs` to split/test on both `/` and Windows `\` (`/[\\/]/`) so hidden folders and nested dice zips are excluded on Windows; aligned `CONTENT_KINDS` `accept` regexes for `gmicons`, `decals`, and `wallpapers` with `decals.cjs` (`/\\.(png|webp|jpe?g|gif)$/i`). Verified via `STAGE8_UNIT_ALL_PASS`.
- **`MVT-20261206-192` · Fixed:** Confirmed `Weather.tsx` already guards `active` on `rect.width > 0 && rect.height > 0`; updated `MapView.tsx` to check `hasPlayerSight` (`mine`, `party` tokens, or non-empty `vision`) so Party Vision players without their own token can use doors and never see the blackout banner, and added `panCleanup` unmount cleanup for middle- and left-mouse pan listeners; filtered `region.kind !== "interior"` in `src/table/MovePlay.tsx` (`RegionShapes`) and used `🏠 ` for interior zones in `studio/web/regions.js`.
- **`MVT-20261206-193` · Fixed:** Added monotonic `fetchSeq` and atomic resolution `rev` bump/cache clear in `src/dice/dicePacks.ts`; guarded `putCache` in `src/dice/trayArt.ts` until required pack textures are loaded; added `webglcontextlost`/`webglcontextrestored` handling in `src/dice/DiceLayer.tsx` (releasing in-flight `rolling.landed` lines cleanly); passed scaled `towerSize`/`towerHeight` into `towerFits`, `openMenu`, and a `towerScale` re-clamp effect in `src/ui/ChatDock.tsx`. Verified live in Electron (**Dice & Tower** preview + **Refresh dice**).
- **`MVT-20261206-194` · Fixed:** Added `Windows` to `"Sound effects"` in `electron/soundPackMaker.cjs` (`/^sfx\/(Effects|Doors|Windows)\//`); added `"sfx/Effects/Doors/Locked"` and `"sfx/Effects/Lock Pick"` fallbacks in `shared/map/doors.mjs` (`doorSoundFolders`); confirmed `PackMaker.tsx` (`hearSeq`/`stopAudio`) and `soundEngine.ts` (`setPlaced` `.disconnect()`) are already clean. Verified via `STAGE8_UNIT_ALL_PASS` and live Electron (**Sound & Music → Make a pack**: searching `"Windows"` lists all 10 `sfx/Windows/*` folders under **Sound effects** and `0` under **Chat triggers**).
- **Completed Remaining `MVT-20261206-206`–`211` Sub-Items:**
  - `206`: Added same-origin `Origin` check (`403` on mismatch) and `playerWs.send` failure cleanup (`playerWs.close(1011)` + host `ws-close`) in `website/src/relay.js`; merged duplicate `power` schema key in `electron/agent/tools.cjs`.
  - `207`: Filtered `r.on !== false` in `interiorZones` and reset `strokes: []` in `"Use Interior zones"` in `src/table/MapEditor.tsx`.
  - `208`: Guarded `safeAccent = accent || "#4cc8ff"` before `.slice(1)` in `src/dice/models.ts` (`inclusionMeshes`); passed `sparkColors(lookRef.current)` and delta motion vector `{ x, y, z }` to `effects.emit` in `src/dice/DicePreview.tsx` (verified live in Electron).
  - `209`: Applied `cssX(x)` / `cssY(y)` to `<ModifierBox onMenu>` in `src/ui/ChatDock.tsx` (verified live in Electron).
  - `210`: Preserved multi-instance live positions on window resize and added `dragCleanup` unmount cleanup in `src/ui/Windows.tsx`, plus `pointercancel` + unmount cleanup in `src/ui/QuickSlots.tsx`.
  - `211`: Cleared `cart` on Major Path switch and disabled Quick Build `Finish` when `left < 0` in `src/characters/WizardAstra.tsx`.
- **Phase 7 Live-GUI Polish Fixed:** Moved `DEFAULTS.characters` to `x: 404` in `src/ui/Windows.tsx` (verified live in Electron: **Character Wizard** opens cleanly right of Chat without covering it) and fixed `"not for an Ashborn"` vowel-article grammar in `src/characters/Wizard5e.tsx` (verified live on the Class tab).
- **Verification Summary:** `STAGE8_UNIT_ALL_PASS`, `npm run build` (`tsc --noEmit` + Vite), `MAP_OK`, `MAP_PLAY_OK`, `COVERAGE_OK`, `MANIFESTS_OK`, `DICE_OK`, `COMBAT_OK`, and live Electron GUI verification (*Watchtower Live Play*).




---

## Phase 9 High-Priority Map/Auth/Table/Wizard/PopOut Fixes & Window Layout Polish — December 10, 2026 (Antigravity)

Resolved **8 open High findings (`MVT-20261206-163`, `169`, `171`, `182`, `183` remaining, `184`, `186`, `187`)** and aligned remaining floating tool-window defaults right of Chat (`x: 404`), verified with unit assertions, full regression checks, and live Electron desktop GUI testing:

- **`MVT-20261206-163` · Fixed:** Exported `kindOf` and `mayTouch` from `electron/effects.cjs`; updated `runLight` in `electron/tableServer.cjs` to check `api.mayTouch({ owner }, seat, "light")` before stripping any map-side light state or mutating `facing`, replaced the regex-only pure-light filter with `api.kindOf(eff?.label) === "light"` (blocking mixed condition+light effects like `"Torch; Blinded; LIGHT: 20/40"`), and routed player combat-effect light removal through `api.remove(...)` instead of the GM-only `combat.removeEffect(...)`. Verified via `STAGE9_UNIT_ALL_PASS`.
- **`MVT-20261206-169` · Fixed:** Updated `screenOffset(zoom)` in `src/ui/PopOut.tsx` to delegate to `clientOrigin(window, zoom)` so UI scale / Electron `zoomFactor` never mixes OS DIPs and CSS pixels; added `markDocking(child)` checked by `onGone` (`pagehide`) and reordered `setWindows(...)` before `child?.close()` in `src/ui/Windows.tsx` (`dockBack`) and `src/ui/ChatDock.tsx` (`bringBack`) so docking a popped-out window back never races with `pagehide` to destroy it. Verified live in Electron (popped out **Players** into its own OS window and clicked **Put Players back in the main window** — docked cleanly at its exact spot with zero drift or deletion).
- **`MVT-20261206-171` · Fixed:** Unified legacy saved window detection (`wall.kind === "window" || (wall.door === 1 && wall.sight === 0 && wall.move > 0)`) across `viewFor` and `setDoorKind` in `electron/mapState.cjs` and `doorMoved` in `electron/tableServer.cjs`, so legacy windows accept shutter/hinged/sliding styles and play window sounds & chat emotes consistently. Verified via `STAGE9_UNIT_ALL_PASS` and live Electron door toggle on *The Watchtower Yard*.
- **`MVT-20261206-182` · Fixed:** Updated `findTable` in `electron/content.cjs` to prioritize exact `id`/`fgPath` and `@book`-qualified matches before unqualified fallbacks (preventing a DMG link from selecting PHB); guarded `isDice` and added `try/catch` around `options.roll` in `shared/tables/roll.mjs` so bracketed fractions like `[1/2]` stay intact instead of aborting table rolls; indexed subfolder pack basenames in `electron/packs.cjs` (`packIndex`). Verified via `STAGE9_UNIT_ALL_PASS`.
- **`MVT-20261206-183` (Remaining Sub-Items) · Fixed:** Rejected zero-count inventory rows in `electron/shop.cjs` (`sell`) and `electron/party.cjs` (`stashPut`) instead of defaulting `0 || 1` to `1`; fixed negative-year day decoding in `electron/bookkeeping.cjs` (`timePassed`: `day = now - Math.floor(now / 1000) * 1000` instead of `now % 1000`). Verified via `STAGE9_UNIT_ALL_PASS`.
- **`MVT-20261206-184` · Fixed:** Preserved `maxFirstHp` hit points when switching between same-die classes (e.g., Magic-User → Thief) in `src/characters/WizardBf.tsx` (`useEffect` deps `[maxFirstHp, die, cls]` + immediate `R.hitDie(nextCls, race)`); initialized C&C `base` scores for restricted starting methods (`array`/`pointbuy`) in `src/characters/Wizard.tsx`; prevented inventory-ID overwrites after deletions in `electron/astra.cjs` and `electron/mgt2.cjs` (`while (list[key]) n += 1`). Verified via `STAGE9_UNIT_ALL_PASS`.
- **`MVT-20261206-186` · Fixed:** Excluded `prep.tokens()` from `syncTorches()` in `electron/tableServer.cjs` so private GM prep lights never tick down or leak to players, and tagged live-map torches with `fromMap: true` so `torchListFor(client)` hides them whenever `hiddenFor(client)` is true. Verified via `STAGE9_UNIT_ALL_PASS`.
- **`MVT-20261206-187` · Fixed:** Rejected non-DM map mutations (`token-*`, `door`, `draw`, etc.) and `template` actions when `hiddenFor(client)` is true, and gated live-map token checks inside `campaignArtUsed()` by `!hiddenFor(client)` in `electron/tableServer.cjs`. Verified via `STAGE9_UNIT_ALL_PASS`.
- **Default Tool-Window Layout Polish (`src/ui/Windows.tsx`):** Repositioned `dice`, `effects`, `players`, `party`, `sheet`, `folders`, `campaign`, `system`, `themes`, `decals`, `wallpapers`, `gmicons`, `towers`, `deathmarkers`, `clocks`, `motd`, `sessionlog`, `krits`, `oracles`, `delve`, `records`, `adventure`, and `notes` defaults to `x: 404` right of Chat. Verified live in Electron (**Dice & Tower**, **Sound & Music**, **Players**, **Effects**, and **Character Wizard** all open cleanly clear of Chat).
- **Verification Summary:** `STAGE9_UNIT_ALL_PASS`, `npm run build` (`tsc --noEmit` + Vite), `MAP_OK`, `MAP_PLAY_OK`, `COVERAGE_OK`, `MANIFESTS_OK`, `DICE_OK`, `COMBAT_OK`, and live Electron GUI verification (*Watchtower Live Play*).




---

## Live-Play Grid Drawing & Realistic Lighting / Falloff Fixes — December 10, 2026 (Antigravity)

Resolved three user-reported map-editing defects caught during live dungeon building and verified interactively in the visible Electron desktop app:

- **Proportional Live Full-Map Grid Drawing (`src/table/MapView.tsx`):**
  - **Root cause:** Dragging with the `⌖` Draw Grid tool previously rendered only a single unconstrained dashed rectangle (distorting aspect ratio while dragging and hiding the full grid until mouse-up, when `gridFromSquare` snapped the result).
  - **Fix:** Added a `gridPreview` calculation constrained to strict 1:1 squares when Width × Height are linked (`side = Math.max(rawW, rawH)`), substituted `withGrid(scene, gridPreview.drawn)` live into both square grid lines (`vertical`/`horizontal`) and `hexPath` so the entire map's grid scales and aligns in real time as you drag (highlighted in amber even if grid display was off), and committed the exact previewed `end` coordinates on pointer-up for 1:1 WYSIWYG alignment.
  - **Verification:** `GRID_AND_LIGHTS_PASS` + live Electron foreground drag (`60×25` diagonal on *The Watchtower Yard*) stayed locked 1:1 and committed `Grid set: 211 px squares.` (`Width = 211`, `Height = 211`).
- **Realistic Light Preset Defaults & Working Bright/Dim Falloff + Brightness Controls (`shared/map/geometry.mjs`, `electron/mapState.cjs`, `src/session/useSession.ts`, `src/table/MapEditor.tsx`, `src/table/Lighting.tsx`, `src/styles.css`):**
  - **Root cause:** (1) `#light-glow-${index}` in `Lighting.tsx` completely ignored `falloff` and `dimFalloff` (so dragging either slider on daylight/low-darkness maps changed zero pixels), and `#light-cut-${index}` kept `coreCut = 1` and `dimStep = 0.56` fixed regardless of falloff; (2) `.light-glow` used `mix-blend-mode: overlay` with high opacity (`baseGlow` up to `0.68`) and flat `25%` falloff, making candles and torches look like harsh neon floodlights.
  - **Fix:** Added per-preset realistic `intensity`, `falloff`, and `dimFalloff` defaults in `LIGHT_PRESETS` (preserving D&D/CoreRPG `bright`/`dim` square radii: Candle `40% / 75% / 80%`, Lamp `55% / 65% / 75%`, Torch `62% / 60% / 65%`, Campfire `70% / 55% / 65%`, Lantern `76% / 45% / 60%`, Bullseye `84% / 35% / 55%`, Light spell `80% / 35% / 55%`, Lighthouse `95% / 25% / 50%`); persisted and forwarded `intensity`/`falloff`/`dimFalloff` through `cleanLight`, `cleanCarried`, `presetLight`, `lightSources`, and `viewFor`; added a **Brightness** slider alongside **Bright falloff** and **Dim falloff** in `MapEditor.tsx`; switched `.light-glow` to subtle `mix-blend-mode: screen` (`baseGlow = 0.08 + 0.16 * maxDark`); and wired `intensity`, `falloff`, and `dimFalloff` into 5-stop monotonically ordered gradients on **both** `#light-cut` and `#light-glow`.
  - **Verification:** `GRID_AND_LIGHTS_PASS`, `npm run build`, `MAP_OK`, `MAP_PLAY_OK`, and side-by-side live Electron screenshots on *The Watchtower Yard* (`Brightness 60%` + `Falloff 0%/0%` vs `Falloff 100%/100%` vs `Brightness 25%`) confirming realistic firelight defaults and dramatic live slider response.
