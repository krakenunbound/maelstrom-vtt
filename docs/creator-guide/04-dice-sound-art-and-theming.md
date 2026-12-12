# Chapter 4: Dice Packs, Sound Packs, Art Assets, Theming & CLI Reference

Beyond rulesets and books, Maelstrom VTT supports drop-in cosmetic and audio packs across every part of the tabletop.

---

## 4.1 Dice Packs (`Documents/Maelstrom VTT/Dice/*.kpack`)

A dice pack controls appearance. A game's default dice, including duplicate slots, come from `dice.tray` in its core rules definition. Put the formula for a check in `rolls`. See [Pack dice and character creation](05-pack-dice-and-characters.md) to test each separately.

A dice pack is a single `.kpack` zip containing a manifest and PBR textures for Maelstrom's 3D Three.js dice renderer.

```text
Obsidian Gold.kpack
├── dice-pack.json     # Name, author, palette, roughness, metalness, font, per-die overrides
├── preview.webp       # Thumbnail shown in the Dice Set picker
└── textures/          # Optional albedo / normal / roughness / bump maps (.webp or .png)
```

- Built and validated with the dice pack builder (`skills/dice-set/SKILL.md` and its `dice_pack.py` helper).
- Supports per-die textures (d4, d6, d8, d10, d12, d20, d100, dF), custom ink colors, glow/emissive accents, and high-contrast numbers readable on both dark and light tabletops.

## 4.2 Dice Towers (`Documents/Maelstrom VTT/Dice Towers/`)

- Drop transparent `.png` or `.webp` artwork directly into `Dice Towers/`.
- Recommended size: 256×256 to 512×512 px with clean alpha transparency around the silhouette.
- Players drop dice onto the tower for secret GM-only rolls. See `skills/dice-tower/SKILL.md`.

## 4.3 Sound Packs (`Documents/Maelstrom VTT/Sound Packs/*.kpack`)

A sound pack bundles sound effects (sword clashes, laser fire, spells, doors), looping ambience (tavern, starship bridge, storm), and music tracks:

```text
Starship Audio.kpack
├── sound-pack.json    # Manifest: name, categories, tracks, default chat triggers
├── sfx/               # Short effects (.ogg / .mp3 / .wav)
├── ambience/          # Seamless looping background beds
└── music/             # Longer mood / combat tracks
```

- Tracks can be bound to **Chat Sound Triggers** (regex patterns matching chat text like `\[CRITICAL\]` or `Laser Carbine`) so combat rolls automatically fire matching audio across every connected seat! See `skills/sound-pack/SKILL.md`.

## 4.4 Art Packs, Tokens, Portraits & Battle Maps

| Asset Type | Folder | Recommended Format & Guidelines |
|---|---|---|
| **Tokens** | `Tokens/` | Square transparent `.png` or `.webp` (256×256 or 512×512). Circular border or top-down silhouette. |
| **Portraits** | `Portraits/` | Portrait `.webp` or `.jpg` (512×512 or 3:4 aspect). Automatically offered in Character Art picker. |
| **Art Packs** | `Art Packs/` | `.kpack` or subfolder of map tiles, furniture, props, and stamps for Map Studio. |
| **Background Decals** | `Background Decals/` | Transparent `.png`/`.webp` emblem centered on the tabletop desktop. |
| **Wallpapers** | `Wallpapers/` | Seamless tileable texture (512–1024 px) or full-bleed tabletop backdrop (1920×1080+ `.webp`/`.jpg`). |
| **GM Icons** | `GM Icons/` | Square transparent `.png`/`.webp` (128×128 to 256×256) shown next to GM chat messages. |

See `skills/art-pack/SKILL.md`, `skills/background-decals/SKILL.md`, `skills/wallpapers/SKILL.md`, `skills/gm-icons/SKILL.md`, and `skills/kraken-map-studio/SKILL.md`.

---

## 4.5 UI & Theme Compatibility Standards

Maelstrom ships both **Dark themes** (Maelstrom, Dungeon, Keep Night, Abyss, Station) and **Light themes** (Parchment, Modern Light, Great Hall). Every custom ruleset sheet automatically inherits Maelstrom's CSS theme variables when built on core parts:

- Always use core `sheet.className` presets (`"sheet-5e"` or `"sheet-mgt2"`) and part classes (`"five-ability"`, `"five-vitals"`, `"five-box"`, `"five-attacks"`, `"five-skills"`).
- Never hard-code raw black or raw white text colors in book HTML — let `<p>`, `<h>`, `<table>`, and `<frame>` inherit the active theme's foreground and surface tokens.
- Keep field labels concise (1–2 words) so sheets read cleanly at both 1280×800 laptops and 2560×1440 monitors.
- Label ancestry/lineage lists **"Races"** in UI labels (Maelstrom UI standard).

---

## 4.6 Complete CLI Commands & Verification Gates

Run these commands from the Maelstrom VTT repository root to package, verify, and test your content:

| Command | Purpose |
|---|---|
| `npm run kpack:make -- "<folder>" --out "<dir>"` | Package a ruleset or content folder into a `.kpack` and immediately run `kpack:check`. |
| `npm run kpack:check -- "<pack.kpack>"` | Check pack metadata, the game definition, records and image paths. Test the rule outcomes separately. |
| `npm run pack-lists -- "<pack.kpack>"` | Check lists and links. For converted modules, `--module-gaps` reports existing source gaps separately. |
| `npm run kpack:verify -- "<pack.kpack>" --pdf "<book.pdf>" --work "<work folder>"` | Verify a PDF conversion. The local book job also needs a passing playtest of the same file and `ready: true`. |
| `npm run universal-ruleset` | Test three custom game examples, repeated dice, stat bonuses, check targets, manual creation and table access. |
| `npm run pack-game` | Run the pack-defined game test suite (`old-school` & `investigator` profiles). |
| `npm run coverage` | Verify every manifest, Ref, edit whitelist, and agent tool (`kraken_*`). |
| `npm run build` | Run TypeScript type-checking (`tsc --noEmit`) and production Vite build. |

---

## 4.7 Checklist Before Sharing a Ruleset `.kpack`

- [ ] `kraken-pack.json` `"ruleset"` matches `game.json` `"name"` character-for-character.
- [ ] `npm run kpack:check` passes with **0 errors**.
- [ ] Every formula in `derive`, `rolls`, `combat`, `drop`, and `advancement` validates cleanly.
- [ ] Match the campaign tray to the game and verify the order and number of dice. Check both manual and guided creation when offered. Check a skill above and below its target.
- [ ] Character build, sheet edits, skill/ability checks, item drag-and-drop, and Combat Tracker attack/damage/initiative all tested on a campaign.
- [ ] Checked visually in both a **dark** theme (Maelstrom) and a **light** theme (Parchment / Modern Light).
- [ ] Any compatible adventure rulesets listed in `acceptFrom` (if applicable).
- [ ] Proper copyright & open-license attribution included inside the pack.
