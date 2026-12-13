# Maelstrom VTT — 3-Hour Simulated Game Night Report

**December 13, 2026 · Packaged Electron `45.2.1` (`sandboxed: true`, hardware GPU) · 6 Simultaneous Live Seats**

- **Result:** **PASS** (`180.73 min`, `1,662` gameplay cycles, `6` seats, `1,246 / 1,246` deliberate disconnects recovered, `0` page errors, `0` sync failures, full Save → Leave → Disk → Rehost → Rejoin state verification passed).
- **Harness:** `scripts/check-game-night.mjs`
- **Raw telemetry:** [telemetry.csv](game-night-2026-12-13/telemetry.csv), [telemetry.jsonl](game-night-2026-12-13/telemetry.jsonl), [summary.json](game-night-2026-12-13/summary.json)

## Test Configuration

- **GM Host:** Packaged Electron `45.2.1` (`release/candidate-p6/win-unpacked/Maelstrom VTT.exe`, normal sandbox `sandboxed: true`, GPU `compositing: enabled`, `webgl: enabled`, `raster: enabled`).
- **4 Independent Browser Players:** 4 isolated Chrome `158` `BrowserContext`s (`Aria`, `Bram`, `Corin`, `Dara`) with independent WebSockets and Playwright WS interruption hooks.
- **1 Independent Electron Player:** Separate packaged Electron `45.2.1` process & profile (`Eryn`) joining via the desktop **Join a Table** form and interrupted periodically via CDP offline/online network emulation.
- **Workload (Castles & Crusades disposable campaign):**
  - 3 distinct tiled `2304 × 2048` maps (`Night Keep Hall`, `Night Tavern Cellar`, `Night Sunken Crypt`) with walls, doors, torches, and Line of Sight enabled.
  - 5 PCs + 4 NPC foes on the Combat Tracker (`331` rounds completed, `11,634` token moves, `553` map transitions, `3,324` real 3D dice rolls from Chrome & Electron seats, `1,662` journaled inventory/gold edits, `394,644` WebSocket frames / `428.7 MiB` WS / `503.9 MiB` HTTP).
  - Deliberate connection interruptions: Chrome WS `4002` cut every 2nd cycle + Electron player 2.5s offline/online drop every 4th cycle (`1,246` total disconnects, `1,246` automatic recoveries).
  - **8 quiet cooldown windows** (2 minutes idle every 20 minutes) to observe memory settling.

## Bug Caught & Fixed Before the Clean 3-Hour Run

During the initial 3-hour attempt, the run ran cleanly for **72 minutes** (`663` cycles, `496 / 496` reconnects, `0` errors) and then caught a real map-tiling stall on `Dara` (Chrome player #4) at Cycle 664:

- **Root cause (`src/table/mapTiles.ts`):** After emitting Levels 0 and 1, the tile worker stalled before finishing Level 2 (`data-ready="false"`) with no stall watchdog/fallback. `OffscreenCanvas` also lacked `{ willReadFrequently: true }` for its alpha probe and was not zeroed in `finally`, and `watchTiles()` missed two edge cases (cached `done` small maps with `levels.length === 0`, and attaching to a `retired` job).
- **Fix:** Added a 20-second stall watchdog (reset on each level, falling back cleanly to the direct `<img>` element), added `{ willReadFrequently: true }` and `canvas.width = canvas.height = 0` cleanup in `finally`, skipped `retired` jobs on lookup, and notified cached `done` small-map listeners immediately.
- **Verification:** Rebuilt `release/candidate-p6` with the fix and re-ran the full 3-hour marathon — all **553** tiled map transitions across all 6 seats succeeded without a single stall.

## 3-Hour Telemetry Summary

| Elapsed (min) | Cycle | GM Browser (MiB) | GM Tab (MiB) | GM GPU (MiB) | EP Tab (MiB) | EP GPU (MiB) | GM Heap (MiB) | EP Heap (MiB) | Chrome Max Heap (MiB) | GM Nodes | Blobs (G/E/C) | Workers | Journal (KB) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|---:|
| 0.2 | 0 | 100.0 | 195.1 | 437.3 | 108.5 | 548.2 | 14.7 | 13.1 | 14.5 | 1,476 | 10 / 9 / 36 | 0 | 7 |
| 5.1 | 54 | 88.8 | 311.7 | 547.8 | 323.3 | 790.2 | 22.1 | 23.6 | 24.3 | 7,316 | 10 / 27 / 144 | 0 | 146 |
| 15.1 | 157 | 89.8 | 404.6 | 574.3 | 426.9 | 991.5 | 25.6 | 27.7 | 25.6 | 13,303 | 10 / 27 / 144 | 0 | 653 |
| 30.1 | 289 | 92.4 | 475.0 | 597.6 | 497.2 | 929.4 | 25.8 | 27.7 | 27.2 | 13,387 | 10 / 27 / 144 | 0 | 1,392 |
| 45.0 | 421 | 92.4 | 514.6 | 586.9 | 543.0 | 1,011.0 | 25.8 | 27.9 | 29.4 | 13,455 | 10 / 27 / 144 | 0 | 2,650 |
| 60.0 | 574 | 92.2 | 619.2 | 568.7 | 651.7 | 821.4 | 28.2 | 28.1 | 31.3 | 13,605 | 10 / 27 / 144 | 0 | 3,446 |
| 90.1 | 838 | 91.1 | 672.8 | 587.8 | 736.0 | 843.1 | 25.9 | 28.2 | 35.0 | 13,828 | 10 / 27 / 144 | 0 | 1,504 |
| 120.0 | 1,115 | 91.9 | 658.4 | 619.5 | 746.0 | 1,030.6 | 25.9 | 28.0 | 39.0 | 13,975 | 10 / 27 / 144 | 0 | 3,534 |
| 150.1 | 1,379 | 91.2 | 699.8 | 595.4 | 793.0 | 949.3 | 26.0 | 28.0 | 42.7 | 14,175 | 10 / 27 / 144 | 0 | 1,510 |
| 180.0 | 1,662 | 93.6 | 766.3 | 565.4 | 857.2 | 856.6 | 26.1 | 28.2 | 46.2 | 14,189 | 10 / 27 / 144 | 0 | 3,559 |

### Key Observations

- **Host, GPU, JS heaps, blobs, workers & compaction all held steady:**
  - GM main/Browser process stayed flat (`100.0 → 93.6 MiB`).
  - GM GPU process stayed bounded (`547–619 MiB` active; settled to `496–528 MiB` during every quiet cooldown).
  - GM and Electron Player JS heaps plateaued after minute 15 (`+0.50 MiB` and `+0.49 MiB` over the remaining 2h 45m).
  - Live map blobs (`10` GM, `27` EP, `144` total across 4 Chrome players) and active map workers (`0`) stayed completely constant from minute 5 through minute 180.
  - Automatic 60-minute journal compaction fired cleanly on schedule at **60.06 min** (`3,446 KB → 1 KB`) and **120.20 min** (`3,534 KB → 1 KB`).
- **Response times across all 1,662 cycles:**
  - Token move sync across 6 seats: **median `104 ms`**, p95 `142 ms`, max `397 ms`.
  - 3D dice roll sync across 6 seats: **median `400 ms`**, p95 `490 ms`, max `774 ms`.
  - Full `2304 × 2048` map switch across 6 seats (`n = 553`): **median `333 ms`**, p95 `455 ms`, max `688 ms`.
- **End-of-session persistence:** After `Save now`, disconnecting all 5 players, leaving to `My Campaigns`, reading `campaigns.json` from disk, rehosting, and rejoining both a Chrome player (`Aria`) and the Electron player (`Eryn`), all 5 PCs' final wounds (`16, 18, 18, 16, 16`), potions (`18, 18, 17, 17, 18`), gold (`1760–1765`), combat round (`331`), and active scene (`Night Tavern Cellar`) matched identically.
- **Remaining watch items for Priority 7 (low-end / older hardware):**
  1. Native renderer Tab private memory still climbed gradually under 10×-normal continuous load (`GM Tab` `404 → 766 MiB`, `EP Tab` `426 → 857 MiB`, decelerating from `+104 MiB` in min 20–60 to `+54 MiB` in min 120–160) even while JS heap and DOM counts stayed flat — worth profiling on a 4–8 GB laptop.
  2. Chrome player JS heap edged up slowly (`25.6 → 46.2 MiB`, `+0.12 MiB/min`) across `935` Playwright WS-cut reconnects while GM and Electron Player heaps stayed flat; still modest at `46 MiB` after 3 hours, worth keeping on the radar during physical laptop tests.
