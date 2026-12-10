import type { WeatherType } from "../table/weatherTypes";

export type BackdropMood = "tavern" | "forest" | "storm" | "dungeon" | "road" | "astral" | "throne" | "mist";

export type TheaterCastMember = {
  id: string;
  recordId?: string;
  name: string;
  title?: string;
  art?: string;
  visible: boolean;
  speaking?: boolean;
};

export type TheaterMusicCue = {
  id: string;
  group: string;
  volume: number;
  order: "list" | "shuffle";
  repeat: "one" | "all" | "off";
};

export type TheaterAmbienceCue = {
  id: string;
  volume: number;
};

export type TheaterLinkedMap = {
  id: string;
  name: string;
  book?: string;
  file?: string;
};

export type TheaterAct = {
  id: string;
  name: string;
  subtitle: string;
  backdropKind: "mood" | "wallpaper" | "image" | "picture";
  backdropId: string;
  backdropMood: BackdropMood;
  backdropFit: "cover" | "contain";
  kenBurns: boolean;
  dim: number;
  vignette: number;
  weather: { type: WeatherType; intensity: number; direction: number };
  keepAudio: boolean;
  music: TheaterMusicCue | null;
  ambience: TheaterAmbienceCue[];
  titleCard: boolean;
  spotlight: TheaterCastMember[];
  linkedMap: TheaterLinkedMap | null;
  readAloud: string;
  notes?: string;
};

export type TheaterState = {
  activeActId: string | null;
  landingActId: string | null;
  landingEnabled: boolean;
  autoMinimizeMap: boolean;
  showCast: boolean;
  liveAt: number;
  acts: TheaterAct[];
};

export const EMPTY_THEATER: TheaterState = {
  activeActId: null,
  landingActId: null,
  landingEnabled: false,
  autoMinimizeMap: true,
  showCast: true,
  liveAt: 0,
  acts: [],
};

// Eight atmospheric layered gradients so a GM can stage a rich scene in 2 seconds
// without needing to hunt for an image first.
export const BACKDROP_MOODS: { id: BackdropMood; label: string; css: string; accent: string }[] = [
  {
    id: "tavern",
    label: "Tavern Hearth",
    accent: "#e8a54b",
    css: "radial-gradient(ellipse at 28% 72%, rgba(214, 112, 34, 0.52) 0%, rgba(92, 41, 14, 0.25) 42%, transparent 72%), radial-gradient(ellipse at 78% 28%, rgba(164, 96, 42, 0.28) 0%, transparent 60%), linear-gradient(160deg, #1b110c 0%, #2b180f 45%, #120b08 100%)",
  },
  {
    id: "forest",
    label: "Moonlit Forest",
    accent: "#72b896",
    css: "radial-gradient(ellipse at 65% 22%, rgba(152, 206, 224, 0.34) 0%, rgba(45, 92, 82, 0.22) 45%, transparent 74%), radial-gradient(ellipse at 22% 84%, rgba(28, 72, 54, 0.45) 0%, transparent 62%), linear-gradient(175deg, #0b171b 0%, #102420 52%, #07100e 100%)",
  },
  {
    id: "storm",
    label: "Stormy Coast",
    accent: "#88b4e6",
    css: "radial-gradient(ellipse at 52% 18%, rgba(130, 168, 214, 0.35) 0%, rgba(42, 62, 92, 0.28) 46%, transparent 76%), radial-gradient(ellipse at 20% 80%, rgba(18, 44, 68, 0.5) 0%, transparent 60%), linear-gradient(180deg, #0c131d 0%, #162233 55%, #090e16 100%)",
  },
  {
    id: "dungeon",
    label: "Ancient Vault",
    accent: "#c98b54",
    css: "radial-gradient(ellipse at 50% 42%, rgba(186, 116, 48, 0.28) 0%, rgba(62, 42, 30, 0.24) 44%, transparent 72%), linear-gradient(180deg, #121114 0%, #1d1a1c 48%, #0a090b 100%)",
  },
  {
    id: "road",
    label: "Sunlit High Road",
    accent: "#e6c373",
    css: "radial-gradient(ellipse at 72% 24%, rgba(246, 198, 114, 0.44) 0%, rgba(158, 108, 52, 0.22) 48%, transparent 75%), radial-gradient(ellipse at 25% 86%, rgba(74, 96, 56, 0.36) 0%, transparent 64%), linear-gradient(170deg, #24211b 0%, #31291e 50%, #15140f 100%)",
  },
  {
    id: "astral",
    label: "Astral Void",
    accent: "#b58cff",
    css: "radial-gradient(ellipse at 32% 30%, rgba(138, 86, 224, 0.42) 0%, transparent 58%), radial-gradient(ellipse at 72% 68%, rgba(56, 148, 214, 0.35) 0%, transparent 60%), linear-gradient(160deg, #090814 0%, #15112a 50%, #07060f 100%)",
  },
  {
    id: "throne",
    label: "Crimson Court",
    accent: "#d96b6b",
    css: "radial-gradient(ellipse at 50% 24%, rgba(212, 162, 76, 0.32) 0%, transparent 56%), radial-gradient(ellipse at 50% 82%, rgba(136, 28, 36, 0.48) 0%, transparent 64%), linear-gradient(180deg, #180c0f 0%, #2a1217 50%, #10080a 100%)",
  },
  {
    id: "mist",
    label: "Misty Moor",
    accent: "#9bb5bd",
    css: "radial-gradient(ellipse at 45% 65%, rgba(156, 184, 192, 0.28) 0%, transparent 66%), radial-gradient(ellipse at 78% 28%, rgba(92, 118, 132, 0.26) 0%, transparent 58%), linear-gradient(175deg, #12181c 0%, #1d262b 52%, #0c1114 100%)",
  },
];

export function moodStyleOf(mood: BackdropMood | string): { css: string; accent: string } {
  return BACKDROP_MOODS.find((m) => m.id === mood) ?? BACKDROP_MOODS[0];
}

// One-click starter Act presets for GMs.
export const STARTER_ACTS: { label: string; act: Partial<TheaterAct> }[] = [
  {
    label: "Tavern Evening",
    act: {
      name: "The Hearth & Tankard",
      subtitle: "Warm firelight, murmured rumours and cold rain outside",
      backdropKind: "mood",
      backdropMood: "tavern",
      weather: { type: "embers", intensity: 0.45, direction: 180 },
      dim: 0.28,
      vignette: 0.58,
      titleCard: true,
    },
  },
  {
    label: "Wilderness Camp",
    act: {
      name: "Moonlit Road Camp",
      subtitle: "Tall pines sway under a silver moon",
      backdropKind: "mood",
      backdropMood: "forest",
      weather: { type: "fog", intensity: 0.4, direction: 180 },
      dim: 0.26,
      vignette: 0.55,
      titleCard: true,
    },
  },
  {
    label: "Stormy Crossing",
    act: {
      name: "Tempest on the Road",
      subtitle: "Driving rain and distant thunder",
      backdropKind: "mood",
      backdropMood: "storm",
      weather: { type: "storm", intensity: 0.65, direction: 165 },
      dim: 0.3,
      vignette: 0.6,
      titleCard: true,
    },
  },
  {
    label: "Royal Audience",
    act: {
      name: "The Audience Chamber",
      subtitle: "Crimson banners, polished stone and watchful guards",
      backdropKind: "mood",
      backdropMood: "throne",
      weather: { type: "none", intensity: 0.5, direction: 180 },
      dim: 0.3,
      vignette: 0.62,
      titleCard: true,
    },
  },
  {
    label: "Campaign Landing",
    act: {
      name: "Campaign Welcome",
      subtitle: "Gather your party — check your sheets, notes and gear",
      backdropKind: "mood",
      backdropMood: "mist",
      weather: { type: "clouds", intensity: 0.35, direction: 180 },
      dim: 0.34,
      vignette: 0.52,
      titleCard: false,
    },
  },
];
