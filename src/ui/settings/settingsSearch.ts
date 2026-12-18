export type SettingsTab =
  | "you"
  | "themes"
  | "dice"
  | "decal"
  | "wallpaper"
  | "gmicon"
  | "combat"
  | "tokens"
  | "krits"
  | "deathmarkers"
  | "bookkeeping"
  | "campaign"
  | "party"
  | "chat"
  | "rules";

export type SettingsSearchItem = {
  id: string;
  tab: SettingsTab;
  tabLabel: string;
  label: string;
  hint: string;
  keywords?: string;
  setting?: string;
  gameOption?: string;
};

export const STATIC_SETTINGS_INDEX: Omit<SettingsSearchItem, "tabLabel">[] = [
  // You
  { id: "you-color", tab: "you", label: "Your colour", hint: "Rings your tokens and colours your pings and drawings.", keywords: "color ring ping drawing swatch", setting: "you" },
  { id: "ui-scale", tab: "you", label: "UI scale", hint: "How big everything is: windows, text and pictures.", keywords: "zoom size scaleui interface", setting: "ui-scale" },
  { id: "dice-in-chat-local", tab: "you", label: "3D dice on table (this screen)", hint: "Follow the table setting, or switch 3D dice off on a slower device.", keywords: "3d dice performance chat faster", setting: "dice-in-chat-local" },
  { id: "dice-trails", tab: "you", label: "Dice trails", hint: "Themed particle trails and bounce effects behind rolling 3D dice.", keywords: "particles bounce effects", setting: "dice-trails" },
  { id: "token-effects-local", tab: "you", label: "Token effects (this screen)", hint: "Follow the table setting, or reduce animated token effects on your screen.", keywords: "animations icons", setting: "token-effects-local" },
  { id: "combat-vfx-local", tab: "you", label: "Combat map VFX (this device)", hint: "Smart hardware auto-detection and personal overrides for spell and attack animations on the map.", keywords: "vfx spell attack projectile fireball laptop performance auto", setting: "combat-vfx-local" },
  { id: "stage-display-local", tab: "you", label: "Theater Stage (this screen)", hint: "Show, dim, or hide the Theater of the Mind backdrop on your own screen.", keywords: "theater stage totm backdrop landing scene", setting: "stage-display-local" },
  { id: "tower-external-local", tab: "you", label: "Dice tower (this screen)", hint: "Choose whether your dice tower sits in the chat or floats on the table.", keywords: "floating chat", setting: "tower-external-local" },
  { id: "turn-sound", tab: "you", label: "Chime on your turn", hint: "A soft chime when your turn comes round in combat.", keywords: "audio alert sound notification", setting: "turn-sound" },
  { id: "whisper-sound", tab: "you", label: "Chime on a whisper", hint: "A soft chime when someone whispers to you.", keywords: "audio pm message notification", setting: "whisper-sound" },
  { id: "manual-dice", tab: "you", label: "Type in my own dice", hint: "Roll your own physical dice at the table and type the faces.", keywords: "manual physical dice", setting: "manual-dice" },
  { id: "read-aloud-popup", tab: "you", label: "Read aloud on screen", hint: "The GM's read-aloud text also pops up over the map in a bubble.", keywords: "boxed text popup story", setting: "read-aloud-popup" },
  { id: "turn-banner", tab: "you", label: "Banner on your turn", hint: "Your name across the screen when it is your turn.", keywords: "combat alert", setting: "turn-banner" },
  { id: "turn-card", tab: "you", label: "Whose turn it is", hint: "The portrait of whoever acts next, and the round as it begins.", keywords: "turn portrait round", setting: "turn-card" },
  { id: "turn-focus", tab: "you", label: "At your turn, the map", hint: "Move the map to your token, select it, or stay where it is.", keywords: "center camera pan focus token", setting: "turn-focus" },
  { id: "token-floats", tab: "you", label: "Damage and healing over tokens", hint: "Floating numbers over tokens as they are hurt or healed.", keywords: "floating numbers hp", setting: "token-floats" },
  { id: "speech-bubbles", tab: "you", label: "Speech over tokens", hint: "Show what a character or creature says in a bubble over its token.", keywords: "chat talk bubble", setting: "speech-bubbles" },
  { id: "use-alt", tab: "you", label: "Use the Alt key", hint: "Drag tokens without grid snapping, Alt+Enter for OOC.", keywords: "hotkey shortcut snap", setting: "use-alt" },
  { id: "effects-short", tab: "you", label: "Short effect summary", hint: "Compact effect summaries on the combat tracker.", keywords: "conditions buffs tracker", setting: "effects-short" },
  { id: "reopen-windows", tab: "you", label: "Reopen my windows", hint: "Reopen windows you had open when you come back to this table.", keywords: "layout restore remember", setting: "reopen-windows" },
  { id: "toast-combat", tab: "you", label: "Combat toasts", hint: "Corner notification for attacks, damage and effects.", keywords: "notifications popup", setting: "toast-combat" },
  { id: "toast-interface", tab: "you", label: "Record toasts", hint: "Corner notification when a record is added or deleted.", keywords: "notifications popup", setting: "toast-interface" },
  { id: "combat-list", tab: "you", label: "Combat list", hint: "Upcoming creatures in turn order along the top of the table.", keywords: "initiative bar strip", setting: "combat-list" },
  { id: "speech-seconds", tab: "you", label: "Speech bubble time", hint: "How long a speech bubble stays over a token.", keywords: "duration chat", setting: "speech-seconds" },
  { id: "text-size", tab: "you", label: "Text size", hint: "Accessibility: makes words bigger or smaller without changing UI scale.", keywords: "font accessibility larger", setting: "text-size" },
  { id: "reduce-motion", tab: "you", label: "Reduce motion", hint: "Accessibility: stops looping animations and calms token effects.", keywords: "accessibility animation", setting: "reduce-motion" },
  { id: "color-safe", tab: "you", label: "Colour-blind-safe colours", hint: "Accessibility: colour-blind-safe palette for friends, foes and health.", keywords: "colorblind accessibility palette", setting: "color-safe" },
  { id: "cards", tab: "you", label: "Spells and weapons as cards", hint: "Show spells and weapons as painted ability cards on the sheet.", keywords: "ability cards deck", setting: "cards" },
  { id: "card-effects", tab: "you", label: "Card effects", hint: "Flips, foil and sparks on ability cards.", keywords: "ability cards", setting: "card-effects" },
  // Themes
  { id: "themes-pick", tab: "themes", label: "Tabletop theme", hint: "Window borders, wallpapers, fonts, decals, and light or dark mode.", keywords: "dark mode light mode skin parchment look", setting: "theme" },
  { id: "sheet-style", tab: "themes", label: "Character sheet style", hint: "Choose Ledger or Herald look for your character sheets.", keywords: "ledger herald theme look", setting: "theme" },
  // Dice
  { id: "dice-skins", tab: "dice", label: "3D dice skins, sets & colours", hint: "Pick your dice set, colours, presets and quality.", keywords: "dice color material metal glass", setting: "dice" },
  { id: "dice-tray", tab: "dice", label: "Dice shown on the tray", hint: "Match this game's dice automatically, show all standard dice, or pick custom dice for the table.", keywords: "dice tray d6 d20 d66 ruleset hide extra", setting: "dice-tray" },
  { id: "allow-player-manual-dice", tab: "dice", label: "Allow players to enter manual dice", hint: "Let players type in physical dice results.", keywords: "physical dice", setting: "allow-player-manual-dice" },
  { id: "dice-hold", tab: "dice", label: "Dice stay on the table", hint: "Seconds landed 3D dice stay before they fade.", keywords: "fade duration linger", setting: "dice-hold" },
  { id: "dice-in-chat", tab: "dice", label: "Dice roll in the chat only", hint: "No 3D dice across the table: every roll goes straight to chat.", keywords: "disable 3d dice", setting: "dice-in-chat" },
  { id: "typed-dice", tab: "dice", label: "Dice by type", hint: "Colour damage dice by damage type (fire, cold, necrotic) and creature type.", keywords: "fire cold damage color", setting: "typed-dice" },
  { id: "reveal-gm-rolls", tab: "dice", label: "Players see your rolls", hint: "Hide or show GM rolls and creature attacks, damage and saves.", keywords: "secret hidden gm dm rolls", setting: "reveal-gm-rolls" },
  { id: "results-to-players", tab: "dice", label: "Players see results", hint: "Whether hit/miss and save success are shown to players.", keywords: "hit miss save result", setting: "results-to-players" },
  // Decal, Wallpaper, GM Icon (Dice Tower is inside the Dice hub)
  { id: "decal-pick", tab: "decal", label: "Background decal", hint: "Choose the emblem or picture on the table's background.", keywords: "logo emblem center", setting: "decal" },
  { id: "wallpaper-pick", tab: "wallpaper", label: "Desktop wallpaper", hint: "Choose the tabletop background texture or artwork.", keywords: "background texture image", setting: "wallpaper" },
  { id: "gmicon-pick", tab: "gmicon", label: "GM icon", hint: "Choose the GM's portrait icon shown in chat.", keywords: "dm avatar chat icon", setting: "gmicon" },
  { id: "tower-external", tab: "dice", label: "Dice tower on the table", hint: "Float the dice tower on the tabletop or dock it in chat.", keywords: "secret hidden rolls float", setting: "tower-external" },
  { id: "tower-reveal", tab: "dice", label: "Players see their own tower rolls", hint: "Let players see what they rolled into the dice tower.", keywords: "secret hidden dice tower", setting: "tower-reveal" },
  { id: "tower-size", tab: "dice", label: "Dice tower size", hint: "Scale the tabletop dice tower larger or smaller (50%–250%).", keywords: "scale resize bigger smaller size dice tower", setting: "tower-size" },
  { id: "tower-look", tab: "dice", label: "Dice tower appearance", hint: "Pick the painted style or custom image for the dice tower.", keywords: "skin art image", setting: "tower-options" },
  // Combat
  { id: "clear-targets", tab: "combat", label: "Clear targets", hint: "When a creature's targets are cleared on the combat tracker.", keywords: "targeting attack turn", setting: "clear-targets" },
  { id: "remove-on-miss", tab: "combat", label: "Remove on miss", hint: "Remove missed targets after an attack.", keywords: "targeting attack", setting: "remove-on-miss" },
  { id: "init-group", tab: "combat", label: "Initiative", hint: "Roll initiative per creature, by creature kind, or by side.", keywords: "group side combat order", setting: "init-group" },
  { id: "npc-hp", tab: "combat", label: "Creatures' hit points", hint: "Use listed HP, rolled hit dice, or maximum HP when adding NPCs.", keywords: "monster hp roll max", setting: "npc-hp" },
  { id: "init-each-round", tab: "combat", label: "Roll initiative every round", hint: "Re-roll initiative at the start of each combat round.", keywords: "house rule reroll", setting: "init-each-round" },
  { id: "round-stop", tab: "combat", label: "Stop at the start of each round", hint: "Pause at the top of each new round before anyone acts.", keywords: "pause round", setting: "round-stop" },
  { id: "skip-dead", tab: "combat", label: "Skip turns", hint: "Skip dead and unconscious creatures or characters in turn order.", keywords: "dead unconscious", setting: "skip-dead" },
  { id: "npc-numbering", tab: "combat", label: "NPC numbering", hint: "Number duplicate creatures in order, randomly, or not at all.", keywords: "goblin 1 2 random", setting: "npc-numbering" },
  { id: "turnOrder", tab: "combat", label: "Players see the turn order", hint: "Show everyone's initiative, allies only, or none.", keywords: "initiative tracker", setting: "turnOrder" },
  { id: "ctHealthPc", tab: "combat", label: "Players see allies' health", hint: "Show hit points, status words, or nothing on the tracker.", keywords: "hp tracker", setting: "ctHealthPc" },
  { id: "ctHealthNpc", tab: "combat", label: "Players see enemies' health", hint: "Show hit points, status words, or nothing for enemies.", keywords: "monster hp tracker", setting: "ctHealthNpc" },
  { id: "woundCategories", tab: "combat", label: "Wound categories", hint: "Simple (Wounded/Heavy) or Detailed (Light/Moderate/Heavy/Critical).", keywords: "bloodied status", setting: "woundCategories" },
  { id: "healthColors", tab: "combat", label: "Health colours", hint: "Smooth gradient from green to red, or tiered wound colours.", keywords: "colors hp bar", setting: "healthColors" },
  { id: "turnEffects", tab: "combat", label: "Effects on the turn notice", hint: "Show all effects, conditions only, or none in turn chat notices.", keywords: "conditions chat", setting: "turnEffects" },
  { id: "skip-hidden", tab: "combat", label: "Skip hidden creatures", hint: "Hidden creatures do not get a turn in the tracker.", keywords: "invisible secret", setting: "skip-hidden" },
  { id: "turn-timer", tab: "combat", label: "Turn timer", hint: "Countdown timer for each turn in combat.", keywords: "clock seconds sandglass", setting: "turn-timer" },
  { id: "auto-apply", tab: "combat", label: "Apply damage", hint: "Apply damage and healing immediately or from the chat card button.", keywords: "healing hp chat card", setting: "auto-apply" },
  { id: "combat-vfx-mode", tab: "combat", label: "Combat & spell map VFX", hint: "Off by default. Enable all or specific attack, projectile, spell, healing, miss and crit map animations.", keywords: "vfx animations fireball arrow slash lightning spell attack", setting: "combat-vfx-mode" },
  // Tokens & Map
  { id: "theater-landing-enabled", tab: "tokens", label: "Campaign Landing Scene", hint: "Off by default. Show a Stage Act behind the desktop when no battle map is open.", keywords: "landing page scene stage theater welcome", setting: "theater-landing-enabled" },
  { id: "token-fog", tab: "tokens", label: "Fog of war", hint: "Remember explored areas dim on the map, or show only live sight.", keywords: "explored vision los map", setting: "token-fog" },
  { id: "token-effects", tab: "tokens", label: "Token effects", hint: "Animated effects on tokens (flames, frost, glow), icons only, or off.", keywords: "conditions fire frost aura", setting: "token-effects" },
  { id: "health-npc", tab: "tokens", label: "Creatures' health", hint: "Show bars, dots, numbers, or nothing on NPC tokens.", keywords: "hp bar dot monster", setting: "health-npc" },
  { id: "health-pc", tab: "tokens", label: "Characters' health", hint: "Show bars, dots, numbers, or nothing on player tokens.", keywords: "hp bar dot", setting: "health-pc" },
  { id: "health-gm", tab: "tokens", label: "Health you see", hint: "What the GM sees for health on tokens.", keywords: "hp bar dot dm", setting: "health-gm" },
  { id: "effectsNpc", tab: "tokens", label: "Creatures' effects", hint: "Effect icons on NPC tokens for players.", keywords: "conditions badges", setting: "effectsNpc" },
  { id: "effectsPc", tab: "tokens", label: "Characters' effects", hint: "Effect icons on PC tokens.", keywords: "conditions badges", setting: "effectsPc" },
  { id: "effectsGm", tab: "tokens", label: "Effects you see", hint: "How the GM sees effect icons on tokens.", keywords: "conditions badges dm", setting: "effectsGm" },
  { id: "token-fill", tab: "tokens", label: "Token size", hint: "Fill 80% or 100% of grid squares with token art.", keywords: "scale square fit", setting: "token-fill" },
  { id: "token-shape", tab: "tokens", label: "Token frame", hint: "Circle, square, hexagon, or frameless tokens.", keywords: "border shape ring", setting: "token-shape" },
  { id: "init-indicator", tab: "tokens", label: "Whose turn it is, on the map", hint: "Glow, turning ring, or nothing on the active token.", keywords: "active turn ring glow", setting: "init-indicator" },
  { id: "party-vision", tab: "tokens", label: "Party vision and movement", hint: "Share vision across all party tokens and let players move any of them.", keywords: "shared sight los", setting: "party-vision" },
  { id: "facing-indicator", tab: "tokens", label: "Facing arrows", hint: "Show direction arrow on token rims.", keywords: "rotation direction", setting: "facing-indicator" },
  { id: "token-names", tab: "tokens", label: "Token names", hint: "Show token nameplates on hover, always, or off.", keywords: "labels nameplate", setting: "token-names" },
  { id: "diagonal", tab: "tokens", label: "Diagonals", hint: "Diagonal distance rule: 1 square, 5-10-5, or straight line.", keywords: "ruler measuring grid distance", setting: "diagonal" },
  // Crits & Death Markers
  { id: "krits", tab: "krits", label: "Crits & Fumbles", hint: "Critical hits and fumbles on a natural 20 or 1.", keywords: "critical fumble nat 20 nat 1", setting: "krits" },
  { id: "death-markers-on", tab: "deathmarkers", label: "Leave death markers", hint: "Leave a bloodstain or marker on the map when a creature dies.", keywords: "corpse blood skull tomb", setting: "death-markers-on" },
  // Bookkeeping
  { id: "bookkeeping-ammo", tab: "bookkeeping", label: "Ammunition", hint: "Track arrows, bolts, bullets and recovery after fights.", keywords: "arrows bolts ammo", setting: "bookkeeping-ammo" },
  { id: "bookkeeping-consumables", tab: "bookkeeping", label: "Consumables", hint: "Spend potions, scrolls, wand charges and kit uses.", keywords: "potions scrolls charges", setting: "bookkeeping-consumables" },
  { id: "bookkeeping-rations", tab: "bookkeeping", label: "Rations and water", hint: "Consume rations and water on long rests and new days.", keywords: "food water exhaustion", setting: "bookkeeping-rations" },
  { id: "bookkeeping-light", tab: "bookkeeping", label: "Light from the pack", hint: "Require torches or lantern oil from inventory to light them.", keywords: "torch lantern oil", setting: "bookkeeping-light" },
  { id: "bookkeeping-encumbrance", tab: "bookkeeping", label: "Encumbrance and bag space", hint: "Carry weight, container capacity and load penalties.", keywords: "weight load carry", setting: "bookkeeping-encumbrance" },
  { id: "torch-timer", tab: "bookkeeping", label: "Torch burn timer", hint: "Count down burning torches, lanterns and candles in real time.", keywords: "light flame minutes", setting: "torch-timer" },
  { id: "bookkeeping-variant", tab: "bookkeeping", label: "Variant encumbrance", hint: "Stricter encumbered and heavily encumbered thresholds.", keywords: "weight load", setting: "bookkeeping-variant" },
  // Campaign
  { id: "module-playtest", tab: "campaign", label: "Module Playtest Mode", hint: "Unlock door starting-state fixes, Flag as Book Fix, and Promote Fixes to Book (.kpack write-back)", keywords: "playtest beta module book fix promote kpack door starting state", setting: "module-playtest" },
  { id: "saving", tab: "campaign", label: "Saving & Recovery", hint: "Combat, map editor, table and backup intervals", keywords: "autosave journal crash retention storage", setting: "saving" },
  { id: "party-details", tab: "party", label: "Players see the party's details", hint: "Show party members' abilities, HP, AC and senses on the Party Sheet.", keywords: "sheet stats hp ac", setting: "party-details" },
  { id: "party-carried", tab: "party", label: "Players see what the party carries", hint: "Show everyone's items and coins on the Party Sheet.", keywords: "inventory loot gold", setting: "party-carried" },
  { id: "party-by-initiative", tab: "party", label: "Party portraits in initiative order", hint: "Reorder top portraits into turn order during combat.", keywords: "top bar portraits", setting: "party-by-initiative" },
  { id: "party-shown", tab: "party", label: "Characters along the top", hint: "Show all characters or only players currently connected.", keywords: "portraits top bar", setting: "party-shown" },
  { id: "party-xp-mode", tab: "party", label: "Experience awards", hint: "Bank XP in the party sheet or award immediately.", keywords: "xp leveling", setting: "party-xp-mode" },
  { id: "currency-list", tab: "party", label: "Your coins (Currency)", hint: "Custom currency names, weights and coin values.", keywords: "gold silver copper money", setting: "currency-list" },
  // Chat
  { id: "gm-voice-active", tab: "chat", label: "Speak as the creature whose turn it is", hint: "Chat automatically speaks as the active NPC on its turn.", keywords: "voice speaker npc", setting: "gm-voice-active" },
  { id: "languages-list", tab: "chat", label: "Chat languages", hint: "Custom spoken languages for the chat language menu.", keywords: "elvish dwarvish fonts script", setting: "languages-list" },
  { id: "modifier-presets", tab: "chat", label: "Your modifiers", hint: "Custom quick modifier buttons beside the modifier box.", keywords: "bonus penalty cover bless", setting: "modifier-presets" },
];
