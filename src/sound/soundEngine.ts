import type { ChatLine } from "../session/useSession";
import { rolling } from "../dice/diceStore";

// This seat's sound: what the GM plays for the table (one-shots and
// effects), what the chat's triggers set off (played as the line's result
// shows, after its dice land), the ambience loops (seamless, from Web Audio)
// and the music. Each kind has its own volume, under a master, set by each
// player for themselves and kept in this browser.

export type SoundKind = "oneshots" | "sfx" | "ambience" | "music";
export type Volumes = { master: number; oneshots: number; sfx: number; ambience: number; music: number; muted: boolean };
// music: startedAt on the host's clock; elapsed, how far into the track it was when the host sent it (a seat joins in time).
export type Soundscape = {
  ambience: { id: string; volume: number }[];
  ambiencePaused?: boolean;
  music: {
    id: string;
    volume: number;
    loop: boolean;
    group: string | null;
    startedAt?: number;
    elapsed?: number;
    order?: "order" | "shuffle";
    repeat?: boolean;
    paused?: boolean;
    pausedAt?: number;
  } | null;
  lastMusic?: { id: string; group: string | null } | null;
};

const DEFAULTS: Volumes = { master: 0.8, oneshots: 0.9, sfx: 0.8, ambience: 0.5, music: 0.45, muted: false };
export const KINDS: { id: SoundKind; name: string }[] = [
  { id: "oneshots", name: "Voices" },
  { id: "sfx", name: "Sound effects" },
  { id: "ambience", name: "Ambience" },
  { id: "music", name: "Music" },
];

function load(): Volumes {
  try {
    const saved = JSON.parse(window.localStorage.getItem("kraken-sound") ?? "null");
    if (saved && typeof saved === "object") return { ...DEFAULTS, ...saved };
  } catch {
    /* defaults */
  }
  return DEFAULTS;
}

let volumes: Volumes = typeof window === "undefined" ? DEFAULTS : load();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

let context: AudioContext | null = null;
let master: GainNode | null = null;
const buses = new Map<SoundKind, GainNode>();
let urlOf: (id: string) => string = () => "";
let cacheVersion = 0;
function versionedUrl(id: string) {
  const base = urlOf(id);
  if (!base || !cacheVersion) return base;
  return `${base}${base.includes("?") ? "&" : "?"}v=${cacheVersion}`;
}
// Bounded LRU cache for decoded Web Audio PCM buffers (Opt #10).
// Protects active/looping/placed voices and in-flight decodes from eviction.
type BufferEntry = { promise: Promise<AudioBuffer>; bytes: number; ready: boolean };
const DEFAULT_BUFFER_CACHE_BYTES = 128 * 1024 * 1024;
let maxBufferCacheBytes = DEFAULT_BUFFER_CACHE_BYTES;
let cachedBufferBytes = 0;
let bufferEvictions = 0;
const buffers = new Map<string, BufferEntry>();
const audioBufferBytes = (decoded: AudioBuffer) => Math.max(0, decoded.length * Math.max(1, decoded.numberOfChannels) * 4);
const touchBuffer = (id: string, entry: BufferEntry) => {
  buffers.delete(id);
  buffers.set(id, entry);
};
const dropBuffer = (id: string) => {
  const existing = buffers.get(id);
  if (!existing) return;
  if (existing.ready) cachedBufferBytes = Math.max(0, cachedBufferBytes - existing.bytes);
  buffers.delete(id);
};
const clearBuffers = () => {
  buffers.clear();
  cachedBufferBytes = 0;
};
const isProtectedBuffer = (id: string) => {
  if (ambience.has(id) || wantedAmbience.has(id) || ambienceLoading.has(id)) return true;
  for (const activeId of playing.values()) if (activeId === id) return true;
  for (const item of placed.values()) if (item.sound === id) return true;
  for (const item of placedWanted.values()) if (item.sound === id) return true;
  for (const pending of pendingPlays) if (!pending.cancelled && pending.id === id) return true;
  return false;
};
const evictBuffers = () => {
  if (cachedBufferBytes <= maxBufferCacheBytes) return;
  for (const [id, entry] of [...buffers.entries()]) {
    if (cachedBufferBytes <= maxBufferCacheBytes) break;
    if (!entry.ready || isProtectedBuffer(id)) continue;
    dropBuffer(id);
    bufferEvictions += 1;
  }
};
const storeBuffer = (id: string, promise: Promise<AudioBuffer>) => {
  dropBuffer(id);
  const entry: BufferEntry = { promise, bytes: 0, ready: false };
  buffers.set(id, entry);
  promise.then(
    (decoded) => {
      if (buffers.get(id) !== entry) return;
      entry.bytes = audioBufferBytes(decoded);
      entry.ready = true;
      cachedBufferBytes += entry.bytes;
      evictBuffers();
    },
    () => {
      if (buffers.get(id) === entry) dropBuffer(id);
    },
  );
  return promise;
};
const ambience = new Map<string, { source: AudioBufferSourceNode | MediaElementAudioSourceNode; element?: HTMLAudioElement; gain: GainNode }>();
let wantedAmbience = new Map<string, number>();
const ambienceLoading = new Set<string>();
let music: { id: string; startedAt: number; paused: boolean; asked: boolean; element: HTMLAudioElement; source: MediaElementAudioSourceNode; gain: GainNode } | null = null;
let ambiencePausedState = false;
// Where the track is meant to be now (seconds), from how far in the host said it was and when that arrived.
function seekTo(element: HTMLAudioElement, elapsedMs: number, received: number, frozen = false) {
  const go = () => {
    const seconds = (elapsedMs + (frozen ? 0 : performance.now() - received)) / 1000;
    const length = element.duration;
    if (!Number.isFinite(length) || length <= 0) return;
    // Non-looping playlist tracks past their end stay near the end instead of looping out of sync.
    if (!element.loop && seconds >= length) {
      element.currentTime = Math.max(0, length - 0.25);
      return;
    }
    // A second or two late is in time enough; a loop (or a host that restarted) goes round.
    if (frozen || seconds > 1.5) element.currentTime = seconds % length;
  };
  if (element.readyState >= 1) go();
  else element.addEventListener("loadedmetadata", go, { once: true });
}
let musicDone: (() => void) | null = null;
// A track faded out: stopped, let go of its file, and taken off the music bus.
function retire(old: NonNullable<typeof music>) {
  old.element.pause();
  old.source.disconnect();
  old.gain.disconnect();
  old.element.removeAttribute("src");
  old.element.load();
}
// How long a playlist's tracks overlap as one gives way to the next.
const CROSSFADE_SECONDS = 4;
// The one-shots, effects and local previews playing here, by the sound's id.
const playing = new Map<AudioBufferSourceNode, string>();
let nowPlaying: ReadonlySet<string> = new Set();
let localIds: readonly string[] = [];
const playingChanged = () => {
  localIds = [...new Set(playing.values())];
  nowPlaying = new Set([...localIds, ...ambience.keys(), ...(music && !music.paused ? [music.id] : [])]);
  changed();
};

const pendingFades = new Map<number, () => void>();
const scheduleFadeCleanup = (fn: () => void, ms: number) => {
  const id = window.setTimeout(() => {
    pendingFades.delete(id);
    fn();
  }, ms);
  pendingFades.set(id, fn);
};
const cancelAllFades = () => {
  for (const [id, fn] of pendingFades) {
    window.clearTimeout(id);
    try {
      fn();
    } catch {
      /* already retired */
    }
  }
  pendingFades.clear();
};

function graph() {
  if (context) return context;
  const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Context) return null;
  context = new Context();
  master = context.createGain();
  // A meter on what leaves this screen, for checks (window.maelstromSoundPeak: the loudest sample just now).
  const meter = context.createAnalyser();
  meter.fftSize = 2048;
  master.connect(meter);
  meter.connect(context.destination);
  const samples = new Float32Array(meter.fftSize);
  (window as unknown as { maelstromSoundPeak?: () => number }).maelstromSoundPeak = () => {
    meter.getFloatTimeDomainData(samples);
    let peak = 0;
    for (const value of samples) peak = Math.max(peak, Math.abs(value));
    return peak;
  };
  for (const { id } of KINDS) {
    const bus = context.createGain();
    bus.connect(master);
    buses.set(id, bus);
  }
  applyVolumes();
  return context;
}

// Automatic voice/cue ducking: smoothly ducks music & ambience when voice one-shots play.
const activeDuckers = new Set<AudioBufferSourceNode>();
const DUCK_FACTOR = 0.38;
function applyDucking() {
  if (!context) return;
  const ducked = activeDuckers.size > 0;
  const scale = ducked ? DUCK_FACTOR : 1;
  const tc = ducked ? 0.12 : 0.45;
  for (const busKind of ["music", "ambience"] as const) {
    const bus = buses.get(busKind);
    if (bus) bus.gain.setTargetAtTime(heard(volumes[busKind]) * scale, context.currentTime, tc);
  }
}

// A slider's place as loudness, as the ear hears it: the level squared, so halfway sounds about
// half as loud and "way down" is quiet (a straight line left a loud set loud until nearly 0).
const heard = (slider: number) => Math.max(0, Math.min(1, slider)) ** 2;
function applyVolumes() {
  if (!context || !master) return;
  master.gain.setTargetAtTime(volumes.muted ? 0 : heard(volumes.master), context.currentTime, 0.05);
  const scale = activeDuckers.size > 0 ? DUCK_FACTOR : 1;
  for (const { id } of KINDS) {
    const mult = id === "music" || id === "ambience" ? scale : 1;
    buses.get(id)?.gain.setTargetAtTime(heard(volumes[id]) * mult, context.currentTime, 0.05);
  }
}

// Browsers let a page play sound only after a click or key: resume a suspended
// AudioContext on interaction without eagerly allocating one before sound is used.
if (typeof window !== "undefined") {
  const wake = () => {
    if (context && context.state === "suspended") void context.resume().catch(() => undefined);
    // Late joiners whose browser autoplay policy blocked music.element.play() on async WS `ok`:
    // retry playback on the very first click or keypress so music starts seamlessly.
    if (music && !music.paused && music.element.paused) {
      void music.element.play().catch(() => undefined);
    }
  };
  window.addEventListener("pointerdown", wake, true);
  window.addEventListener("keydown", wake, true);
}

const folderIds = new Set<string>();
const looksLikeFile = (id: string) => /\.[a-z0-9]{2,5}$/i.test(id);

function buffer(id: string) {
  // Folder IDs resolve to a random variant on the server per play: never cache them under the folder ID.
  if (!looksLikeFile(id) || folderIds.has(id)) {
    const ctx = graph();
    if (!ctx) return Promise.reject(new Error("No sound here."));
    return fetch(versionedUrl(id), { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error("Sound not found.");
        const resolved = response.headers.get("x-sound-id");
        if (resolved && resolved !== id) {
          folderIds.add(id);
          const cached = buffers.get(resolved);
          if (cached) {
            touchBuffer(resolved, cached);
            return cached.promise;
          }
          const decoded = response.arrayBuffer().then((bytes) => ctx.decodeAudioData(bytes));
          return storeBuffer(resolved, decoded);
        }
        return response.arrayBuffer().then((bytes) => ctx.decodeAudioData(bytes));
      });
  }
  const existing = buffers.get(id);
  if (existing) {
    touchBuffer(id, existing);
    return existing.promise;
  }
  const ctx = graph();
  if (!ctx) return Promise.reject(new Error("No sound here."));
  const pending = fetch(versionedUrl(id), { cache: "no-store" })
    .then((response) => {
      if (!response.ok) throw new Error("Sound not found.");
      const resolved = response.headers.get("x-sound-id");
      if (resolved && resolved !== id) folderIds.add(id);
      return response.arrayBuffer();
    })
    .then((bytes) => ctx.decodeAudioData(bytes));
  return storeBuffer(id, pending);
}

// Sounds placed on the map (the host says which this seat hears and how loud):
// each loops on the ambience bus, its gain eased as tokens move, a low-pass
// filter closing when walls stand between (muffled).
const placed = new Map<string, { sound: string; source: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode }>();
let placedWanted = new Map<string, { sound: string; gain: number; muffled: boolean }>();
async function startPlaced(id: string) {
  const ctx = graph();
  const want = placedWanted.get(id);
  if (!ctx || !want || placed.has(id)) return;
  const gen = leaveGen;
  try {
    const data = await buffer(want.sound);
    const now = placedWanted.get(id);
    // Changed to another sound (or left the table) while this one loaded.
    if (gen !== leaveGen || context !== ctx || !now || now.sound !== want.sound || placed.has(id)) return;
    const source = ctx.createBufferSource();
    source.buffer = data;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = now.muffled ? 700 : 20000;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(buses.get("ambience")!);
    source.start();
    gain.gain.setTargetAtTime(now.gain, ctx.currentTime, 0.5);
    placed.set(id, { sound: now.sound, source, gain, filter });
  } catch {
    /* a missing sound is quiet */
  }
}

// When each triggered sound's folder last played (a burst plays once).
const recentlyPlayed = new Map<string, number>();
const impactTimers = new Set<number>();

let scapeGen = 0;
let leaveGen = 0;
const pendingPlays = new Set<{ id: string; cancelled: boolean }>();
export const sound = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  volumes: () => volumes,
  setVolumes(patch: Partial<Volumes>) {
    volumes = { ...volumes, ...patch };
    try {
      window.localStorage.setItem("kraken-sound", JSON.stringify(volumes));
    } catch {
      /* this screen only */
    }
    applyVolumes();
    changed();
  },
  // Where this seat fetches a sound (the host serves them).
  setSource(fn: (id: string) => string) {
    urlOf = fn;
  },
  // Drop decoded audio buffers and bust browser HTTP caches after a sound pack or folder refresh.
  refresh(version = Date.now()) {
    cacheVersion = version;
    clearBuffers();
    folderIds.clear();
  },
  cacheStats() {
    return { entries: buffers.size, bytes: cachedBufferBytes, maxBytes: maxBufferCacheBytes, evictions: bufferEvictions };
  },
  setCacheLimit(bytes: number) {
    maxBufferCacheBytes = Math.max(0, Math.floor(bytes));
    evictBuffers();
  },
  // Play a sound on this screen: ambience and music loop continuously;
  // oneshots (voices), sfx, and chat triggers always play once and never loop.
  async play(id: string, kind: SoundKind = "sfx", level = 1) {
    const ctx = graph();
    if (!ctx || !id) return;
    const gen = leaveGen;
    const token = { id, cancelled: false };
    pendingPlays.add(token);
    void ctx.resume().catch(() => undefined);
    const shouldLoop = kind === "ambience" || kind === "music" || id.startsWith("ambience/") || id.startsWith("music/");
    try {
      const data = await buffer(id);
      if (token.cancelled || gen !== leaveGen || context !== ctx) return;
      const source = ctx.createBufferSource();
      source.buffer = data;
      source.loop = shouldLoop;
      const gain = ctx.createGain();
      gain.gain.value = level;
      source.connect(gain).connect(buses.get(kind) ?? master!);
      playing.set(source, id);
      const ducks = !shouldLoop && (kind === "oneshots" || id.startsWith("oneshots/"));
      if (ducks) {
        activeDuckers.add(source);
        applyDucking();
      }
      source.onended = () => {
        playing.delete(source);
        if (activeDuckers.delete(source)) applyDucking();
        evictBuffers();
        playingChanged();
      };
      source.start();
      playingChanged();
    } catch {
      /* a missing sound is quiet */
    } finally {
      pendingPlays.delete(token);
    }
  },
  // What is playing on this screen now: effects, loops and the music, by id.
  playingNow: () => nowPlaying,
  // Local previews / one-shots playing on this screen only (not the table soundscape).
  localNow: () => localIds,
  // Is this sound, or any sound in this folder, playing here?
  isPlaying(idOrFolder: string) {
    for (const id of nowPlaying) if (id === idOrFolder || id.startsWith(`${idOrFolder}/`)) return true;
    return false;
  },
  isPlayingLocal(idOrFolder: string) {
    for (const id of localIds) if (id === idOrFolder || id.startsWith(`${idOrFolder}/`)) return true;
    return false;
  },
  isPlayingTable(idOrFolder: string) {
    for (const id of ambience.keys()) if (id === idOrFolder || id.startsWith(`${idOrFolder}/`)) return true;
    if (music && !music.paused && (music.id === idOrFolder || music.id.startsWith(`${idOrFolder}/`))) return true;
    return false;
  },
  // Stop one sound, or every sound in a folder, playing here (including any still decoding).
  stop(idOrFolder: string) {
    for (const pending of pendingPlays) {
      if (pending.id === idOrFolder || pending.id.startsWith(`${idOrFolder}/`)) pending.cancelled = true;
    }
    for (const [source, id] of playing) {
      if (id !== idOrFolder && !id.startsWith(`${idOrFolder}/`)) continue;
      try {
        source.stop();
      } catch {
        /* already stopped */
      }
      playing.delete(source);
      if (activeDuckers.delete(source)) applyDucking();
    }
    evictBuffers();
    playingChanged();
  },
  // The table left: immediately and synchronously stop every music track, ambience loop, placed loop, and
  // one-shot, and tear down the AudioContext so nothing can ever bleed into the start screen or the next campaign.
  leaveTable() {
    leaveGen += 1;
    cancelAllFades();
    for (const timer of impactTimers) window.clearTimeout(timer);
    impactTimers.clear();
    recentlyPlayed.clear();
    urlOf = () => "";
    scapeGen += 1;
    for (const pending of pendingPlays) pending.cancelled = true;
    pendingPlays.clear();
    wantedAmbience.clear();
    ambienceLoading.clear();
    clearBuffers();
    folderIds.clear();
    placedWanted.clear();
    ambiencePausedState = false;
    for (const loop of ambience.values()) {
      try {
        if (loop.element) {
          loop.element.pause();
          loop.element.removeAttribute("src");
          loop.element.load();
        } else if ("stop" in loop.source) {
          loop.source.stop();
        }
      } catch {
        /* already stopped */
      }
      try {
        loop.source.disconnect();
        loop.gain.disconnect();
      } catch {
        /* gone */
      }
    }
    ambience.clear();
    if (music) {
      try {
        retire(music);
      } catch {
        /* gone */
      }
      music = null;
    }
    for (const loop of placed.values()) {
      try {
        loop.source.stop();
        loop.source.disconnect();
        loop.filter.disconnect();
        loop.gain.disconnect();
      } catch {
        /* gone */
      }
    }
    placed.clear();
    sound.stopAll();
    if (context) {
      const old = context;
      context = null;
      master = null;
      buses.clear();
      delete (window as unknown as { maelstromSoundPeak?: () => number }).maelstromSoundPeak;
      void old.close().catch(() => undefined);
    }
    playingChanged();
  },
  stopAll() {
    for (const pending of pendingPlays) pending.cancelled = true;
    for (const source of playing.keys()) {
      try {
        source.stop();
      } catch {
        /* already stopped */
      }
    }
    playing.clear();
    if (activeDuckers.size > 0) {
      activeDuckers.clear();
      applyDucking();
    }
    evictBuffers();
    playingChanged();
  },
  // What the GM has playing under the game: loops fade in and out, music changes track.
  async setScape(scape: Soundscape) {
    const ctx = graph();
    if (!ctx) return;
    void ctx.resume().catch(() => undefined);
    // Keep ambience loading independent from music/volume updates so tweaking volume
    // or starting music never cancels an ambience loop that is still decoding.
    const gen = ++scapeGen;
    const sessionGen = leaveGen;
    ambiencePausedState = Boolean(scape.ambiencePaused);
    const nextWanted = ambiencePausedState ? new Map<string, number>() : new Map(scape.ambience.map((item) => [item.id, item.volume]));
    wantedAmbience = nextWanted;

    const retireAmbience = (loop: { source: AudioBufferSourceNode | MediaElementAudioSourceNode; element?: HTMLAudioElement; gain: GainNode }) => {
      try {
        if (loop.element) {
          loop.element.pause();
          loop.element.removeAttribute("src");
          loop.element.load();
        } else if ("stop" in loop.source) {
          loop.source.stop();
        }
      } catch {
        /* gone */
      }
      try {
        loop.source.disconnect();
        loop.gain.disconnect();
      } catch {
        /* gone */
      }
    };

    for (const [id, loop] of ambience) {
      if (nextWanted.has(id)) {
        loop.gain.gain.setTargetAtTime(nextWanted.get(id)!, ctx.currentTime, 0.3);
        continue;
      }
      loop.gain.gain.setTargetAtTime(0, ctx.currentTime, ambiencePausedState ? 0.15 : 0.4);
      scheduleFadeCleanup(() => {
        retireAmbience(loop);
        evictBuffers();
      }, ambiencePausedState ? 700 : 2000);
      ambience.delete(id);
      playingChanged();
    }

    const startAmbienceLoop = async (id: string) => {
      if (ambience.has(id) || ambienceLoading.has(id)) return;
      ambienceLoading.add(id);
      try {
        const data = await buffer(id);
        const level = wantedAmbience.get(id);
        if (sessionGen !== leaveGen || context !== ctx || level === undefined || ambience.has(id)) return;
        const source = ctx.createBufferSource();
        source.buffer = data;
        source.loop = true;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        source.connect(gain).connect(buses.get("ambience")!);
        void ctx.resume().catch(() => undefined);
        source.start();
        gain.gain.setTargetAtTime(level, ctx.currentTime, 0.6);
        ambience.set(id, { source, gain });
        playingChanged();
      } catch {
        // Fallback to a looping HTMLAudioElement if Web Audio decode fails on a large/streaming file.
        const level = wantedAmbience.get(id);
        if (sessionGen !== leaveGen || context !== ctx || level === undefined || ambience.has(id)) return;
        try {
          const element = new Audio(versionedUrl(id));
          element.crossOrigin = "anonymous";
          element.loop = true;
          element.addEventListener("ended", () => {
            if (ambience.get(id)?.element === element) {
              element.currentTime = 0;
              void element.play().catch(() => undefined);
            }
          });
          const source = ctx.createMediaElementSource(element);
          const gain = ctx.createGain();
          gain.gain.value = 0;
          source.connect(gain).connect(buses.get("ambience")!);
          ambience.set(id, { source, element, gain });
          playingChanged();
          void element.play().catch(() => undefined);
          gain.gain.setTargetAtTime(level, ctx.currentTime, 0.6);
        } catch {
          /* a missing loop is quiet */
        }
      } finally {
        ambienceLoading.delete(id);
      }
    };

    for (const id of nextWanted.keys()) void startAmbienceLoop(id);

    // Handle music immediately (never blocked while ambience buffers decode).
    if (gen !== scapeGen) return;
    const track = scape.music;
    if (!track) {
      if (music) {
        const old = music;
        old.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.5);
        scheduleFadeCleanup(() => retire(old), 2500);
        music = null;
        playingChanged();
      }
      return;
    }
    const received = performance.now();
    const paused = Boolean(track.paused);
    if (music?.id === track.id) {
      const restarted = !paused && music.startedAt !== (track.startedAt ?? music.startedAt);
      music.startedAt = track.startedAt ?? music.startedAt;
      music.element.loop = track.loop;
      if (paused) {
        music.paused = true;
        music.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
        const target = music;
        setTimeout(() => {
          if (music === target && music.paused) target.element.pause();
        }, 350);
        playingChanged();
        return;
      }
      const wasPaused = music.paused;
      music.paused = false;
      if (restarted && !wasPaused) {
        music.asked = false;
        music.element.currentTime = 0;
        seekTo(music.element, track.elapsed ?? 0, received);
      } else if (wasPaused && track.elapsed != null) {
        music.asked = false;
        seekTo(music.element, track.elapsed, received, true);
      } else if (music.element.ended) {
        music.asked = false;
        music.element.currentTime = 0;
      }
      music.gain.gain.setTargetAtTime(track.volume, ctx.currentTime, wasPaused ? 0.2 : 0.3);
      void music.element.play().catch(() => undefined);
      playingChanged();
      return;
    }
    if (music) {
      const old = music;
      old.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.8);
      scheduleFadeCleanup(() => retire(old), 3000);
    }
    const element = new Audio(versionedUrl(track.id));
    element.crossOrigin = "anonymous";
    element.loop = track.loop;
    const source = ctx.createMediaElementSource(element);
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(gain).connect(buses.get("music")!);
    const entry = { id: track.id, startedAt: track.startedAt ?? 0, paused, asked: false, element, source, gain };
    // A playlist's next track is asked for a few seconds before this one ends, so the two cross-fade (the old fades
    // out as the new fades in, below); "ended" stays for a track too short to have been caught.
    const next = () => {
      // A track fading out or paused asks for nothing.
      if (music !== entry || entry.paused) return;
      if (element.loop) {
        // Belt-and-suspenders loop restart if a looped stream still fires ended.
        element.currentTime = 0;
        void element.play().catch(() => undefined);
        return;
      }
      if (entry.asked) return;
      entry.asked = true;
      musicDone?.();
    };
    element.addEventListener("timeupdate", () => {
      if (!element.loop && !element.paused && !entry.asked && Number.isFinite(element.duration) && element.duration > CROSSFADE_SECONDS * 2 && element.duration - element.currentTime <= CROSSFADE_SECONDS) next();
    });
    element.addEventListener("ended", next);
    music = entry;
    playingChanged();
    // Joined after the track began (a late seat, a reload): in at the same bar as everyone else.
    seekTo(element, track.elapsed ?? 0, received, paused);
    if (!paused) {
      void element.play().catch(() => undefined);
      gain.gain.setTargetAtTime(track.volume, ctx.currentTime, 0.8);
    }
  },
  // The map's placed sounds this seat hears now ({id, sound, gain, muffled}); the rest fade out.
  setPlaced(list: { id: string; sound: string; gain: number; muffled?: boolean }[]) {
    placedWanted = new Map(list.filter((item) => item && typeof item.id === "string" && typeof item.sound === "string").map((item) => [item.id, { sound: item.sound, gain: Math.min(1, Math.max(0, Number(item.gain) || 0)), muffled: Boolean(item.muffled) }]));
    const ctx = context;
    for (const [id, loop] of placed) {
      const want = placedWanted.get(id);
      if (want && want.sound === loop.sound) {
        if (ctx) {
          loop.gain.gain.setTargetAtTime(want.gain, ctx.currentTime, 0.4);
          loop.filter.frequency.setTargetAtTime(want.muffled ? 700 : 20000, ctx.currentTime, 0.3);
        }
        continue;
      }
      if (ctx) loop.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.5);
      placed.delete(id);
      scheduleFadeCleanup(() => {
        try {
          loop.source.stop();
        } catch {
          /* gone */
        }
        try {
          loop.source.disconnect();
          loop.filter.disconnect();
          loop.gain.disconnect();
        } catch {
          /* gone */
        }
        evictBuffers();
      }, 2500);
    }
    for (const id of placedWanted.keys()) if (!placed.has(id)) void startPlaced(id);
  },
  placedNow: () => [...placed.keys()],
  // When a folder's track ends (the GM's screen asks the host for the next).
  onMusicEnded(fn: (() => void) | null) {
    musicDone = fn;
  },
  // A chat line's triggered sound: as soon as its result shows.
  lineArrived(line: ChatLine) {
    const { sound: id, impact } = line as { sound?: string; impact?: string };
    if (!id && !impact) return;
    // A burst of lines with the same sound (Roll all: a line of initiative for
    // each creature) is heard once, not once a line.
    const playOnce = (which: string) => {
      const folder = which.slice(0, which.lastIndexOf("/"));
      const now = Date.now();
      if (now - (recentlyPlayed.get(folder) ?? 0) < 1500) return;
      recentlyPlayed.set(folder, now);
      void sound.play(which, which.startsWith("oneshots/") ? "oneshots" : "sfx");
    };
    // A weapon's blow: its own sound, then what it lands on (plate's clang, chain's jangle) a beat after. The impact
    // rides the wound line, which comes while the damage dice are still in the air: it waits for them to land (and
    // their hit to sound) first.
    const strike = () => {
      const timer = window.setTimeout(() => {
        impactTimers.delete(timer);
        playOnce(impact!);
      }, id ? 90 : 120);
      impactTimers.add(timer);
    };
    const once = () => {
      if (id) playOnce(id);
      if (!impact) return;
      rolling.whenSettled(strike);
    };
    rolling.whenLineLanded(line, once);
  },
  // Your turn has come (the combat tracker), on this screen only: a gentle
  // bell chime, or a sci-fi console alert in science-fiction games / Starship HUD.
  yourTurn(ruleset = "") {
    const activeTheme = typeof document !== "undefined" ? document.documentElement.dataset.theme ?? "" : "";
    const scifi = activeTheme === "iron" || /traveller|astra|starforged|star wars|stars without number|sci-fi|scifi|mothership|alien|cyberpunk/i.test(ruleset);
    void sound.play(`sfx/Effects/Turn/${scifi ? "turn-console" : "turn-chime"}.mp3`, "sfx");
  },
  // For tests and the Sound window: what is playing here.
  // For tests and the agent's eyes: the music's track length, and a jump to near its end (to hear the crossfade).
  musicLength: () => (music && Number.isFinite(music.element.duration) ? music.element.duration : null),
  musicSeek: (seconds: number) => {
    if (music) music.element.currentTime = Math.max(0, seconds);
  },
  // musicAt: where the music is in its track (seconds), to see a seat joined in time.
  playingHere: () => ({ ambience: [...ambience.keys()], ambiencePaused: ambiencePausedState, music: music?.id ?? null, musicPaused: Boolean(music?.paused), musicAt: music ? music.element.currentTime : null, effects: playing.size, running: context?.state === "running" }),
};

// Tests and the agent's eyes (kraken_ui_eval) can see what plays on this screen.
if (typeof window !== "undefined") (window as unknown as { __krakenSound?: typeof sound }).__krakenSound = sound;
