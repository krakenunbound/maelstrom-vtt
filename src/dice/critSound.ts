// A natural 20 and a natural 1, heard.
// A natural 1 plays the Web Audio sad trombone (wah wah wah-waaah).
// A natural 20 plays a random custom crowd cheer/applause clip for player rolls
// ("player") or a random monster cheer clip for monster/enemy rolls ("monster").
// Plain DM rolls stay silent on natural 20.

export type Note = { at: number; length: number; freq: number; slideTo?: number; wobble?: number; wah?: boolean; loud?: number };
export type NaturalCheer = "player" | "monster";

const PLAYER_NAT20_CLIPS = [
  "sounds/nat20/nat20-player-1.mp3",
  "sounds/nat20/nat20-player-2.mp3",
  "sounds/nat20/nat20-player-3.mp3",
  "sounds/nat20/nat20-player-4.mp3",
];

const MONSTER_NAT20_CLIPS = [
  "sounds/nat20/nat20-monster-1.mp3",
  "sounds/nat20/nat20-monster-2.mp3",
  "sounds/nat20/nat20-monster-3.mp3",
  "sounds/nat20/nat20-monster-4.mp3",
];

// The tunes, as notes (seconds, hertz): what the synthesized trombone (and fallback) plays.
export function naturalTune(kind: "high" | "low"): Note[] {
  if (kind === "low") {
    // G3, F#3, F3, then E3 held, sagging a little, with a sorry vibrato.
    return [
      { at: 0, length: 0.38, freq: 196, slideTo: 192, wah: true },
      { at: 0.42, length: 0.38, freq: 185, slideTo: 181, wah: true },
      { at: 0.84, length: 0.38, freq: 174.6, slideTo: 171, wah: true },
      { at: 1.26, length: 1.5, freq: 164.8, slideTo: 150, wobble: 6, wah: true, loud: 1.1 },
    ];
  }
  const g4 = 392;
  const c5 = 523.25;
  const e5 = 659.25;
  const g5 = 783.99;
  return [
    { at: 0, length: 0.13, freq: g4 },
    { at: 0.15, length: 0.13, freq: c5 },
    { at: 0.3, length: 0.13, freq: e5 },
    { at: 0.45, length: 0.32, freq: g5, loud: 1.05 },
    { at: 0.8, length: 0.13, freq: e5 },
    { at: 0.95, length: 0.9, freq: g5, wobble: 5, loud: 1.15 },
  ];
}

let context: AudioContext | null = null;
let lastAt = 0;
const lastClipIndex: Record<NaturalCheer, number> = { player: -1, monster: -1 };
const bufferCache = new Map<string, Promise<AudioBuffer | null>>();

function audio() {
  if (!context) {
    const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context) return null;
    context = new Context();
  }
  if (context.state === "suspended") void context.resume();
  return context;
}

function clipUrl(relPath: string): string {
  try {
    return new URL(relPath, window.location.href).href;
  } catch {
    return relPath;
  }
}

function pickClip(cheer: NaturalCheer): string {
  const pool = cheer === "monster" ? MONSTER_NAT20_CLIPS : PLAYER_NAT20_CLIPS;
  if (pool.length <= 1) return pool[0];
  let idx = Math.floor(Math.random() * pool.length);
  if (idx === lastClipIndex[cheer]) idx = (idx + 1) % pool.length;
  lastClipIndex[cheer] = idx;
  return pool[idx];
}

function loadBuffer(ctx: AudioContext, url: string): Promise<AudioBuffer | null> {
  const cached = bufferCache.get(url);
  if (cached) return cached;
  const pending = fetch(url)
    .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error(`HTTP ${res.status}`))))
    .then((bytes) => ctx.decodeAudioData(bytes))
    .catch(() => {
      bufferCache.delete(url);
      return null;
    });
  bufferCache.set(url, pending);
  return pending;
}

function playViaElement(ctx: AudioContext, master: GainNode, url: string, kind: "high" | "low" | "monster") {
  const el = new Audio(url);
  el.preload = "auto";
  try {
    const source = ctx.createMediaElementSource(el);
    source.connect(master);
    heard(ctx, master, kind);
    el.addEventListener(
      "ended",
      () => {
        try {
          source.disconnect();
        } catch {
          // ignore
        }
      },
      { once: true },
    );
  } catch {
    el.volume = Math.min(1, master.gain.value);
  }
  void el.play().catch(() => {});
}

function playClip(ctx: AudioContext, volume: number, cheer: NaturalCheer) {
  const rel = pickClip(cheer);
  const url = clipUrl(rel);
  const tag = cheer === "monster" ? "monster" : "high";
  const master = ctx.createGain();
  master.gain.value = Math.min(1, volume);
  master.connect(ctx.destination);

  // Electron's local renderer runs on file:// where fetch() is blocked by Chromium; use HTMLAudioElement there.
  if (window.location.protocol === "file:") {
    playViaElement(ctx, master, url, tag);
    return;
  }

  void loadBuffer(ctx, url).then((buf) => {
    if (buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(master);
      src.start();
      heard(ctx, master, tag);
    } else {
      playViaElement(ctx, master, url, tag);
    }
  });
}

// One brass note: two detuned saws and a square, through a lowpass that opens
// with the note (the blare), or opens and closes (the plunger's wah).
function brass(ctx: AudioContext, out: AudioNode, start: number, note: Note, bright: number) {
  const end = start + note.length;
  const level = 0.18 * (note.loud ?? 1);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(level, start + 0.035);
  gain.gain.setValueAtTime(level * 0.85, Math.max(start + 0.05, end - 0.08));
  gain.gain.exponentialRampToValueAtTime(0.0008, end + 0.06);
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.Q.value = note.wah ? 7 : 2;
  if (note.wah) {
    filter.frequency.setValueAtTime(300, start);
    filter.frequency.linearRampToValueAtTime(1500, start + Math.min(0.14, note.length * 0.4));
    filter.frequency.linearRampToValueAtTime(520, end);
  } else {
    filter.frequency.setValueAtTime(bright * 0.5, start);
    filter.frequency.linearRampToValueAtTime(bright, start + 0.05);
  }
  filter.connect(gain).connect(out);
  const voices: [OscillatorType, number, number][] = [
    ["sawtooth", -6, 1],
    ["sawtooth", 6, 1],
    ["square", 0, 0.35],
  ];
  for (const [type, cents, mix] of voices) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.detune.value = cents;
    osc.frequency.setValueAtTime(note.freq, start);
    if (note.slideTo) osc.frequency.linearRampToValueAtTime(note.slideTo, end);
    if (note.wobble) {
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = note.wobble;
      depth.gain.setValueAtTime(0, start);
      depth.gain.linearRampToValueAtTime(note.freq * 0.025, end);
      lfo.connect(depth).connect(osc.frequency);
      lfo.start(start);
      lfo.stop(end + 0.1);
    }
    const voice = ctx.createGain();
    voice.gain.value = mix;
    osc.connect(voice).connect(filter);
    osc.start(start);
    osc.stop(end + 0.1);
  }
}

// Play a natural 20 ("high" with cheer: "player" | "monster") or natural 1 ("low") at this volume (0 to 1).
export function playNatural(kind: "high" | "low", volume: number, cheer?: NaturalCheer) {
  if (volume <= 0) return;
  if (kind === "high" && !cheer) return;
  const now = performance.now();
  if (now - lastAt < 600) return;
  lastAt = now;
  const ctx = audio();
  if (!ctx) return;

  if (kind === "high" && cheer) {
    playClip(ctx, volume, cheer);
    return;
  }

  const master = ctx.createGain();
  master.gain.value = Math.min(1, volume) * 0.9;
  const echo = ctx.createDelay(0.5);
  const echoGain = ctx.createGain();
  echo.delayTime.value = 0.16;
  echoGain.gain.value = 0.22;
  master.connect(ctx.destination);
  master.connect(echo).connect(echoGain).connect(ctx.destination);
  const start = ctx.currentTime + 0.05;
  for (const note of naturalTune("low")) brass(ctx, master, start + note.at, note, 1200);
  heard(ctx, master, "low");
}

// Play a monster cheer when enemies win (e.g., dropping the last standing hero in combat).
export function playEnemyVictory(volume: number) {
  playNatural("high", volume, "monster");
}

// What this screen played, as it played: the loudest sample a meter on the
// sound read (0 when the browser kept audio shut), on the page for the checks
// (data-natural-sound = "high|low|monster:running|suspended:peak:count").
let played = 0;
function heard(ctx: AudioContext, master: AudioNode, kind: "high" | "low" | "monster") {
  played += 1;
  const count = played;
  const meter = ctx.createAnalyser();
  meter.fftSize = 2048;
  master.connect(meter);
  const samples = new Float32Array(meter.fftSize);
  let peak = 0;
  const started = performance.now();
  const read = () => {
    meter.getFloatTimeDomainData(samples);
    for (const value of samples) peak = Math.max(peak, Math.abs(value));
    if (performance.now() - started < 900) window.setTimeout(read, 60);
    else {
      document.documentElement.dataset.naturalSound = `${kind}:${ctx.state}:${peak.toFixed(3)}:${count}`;
      meter.disconnect();
    }
  };
  window.setTimeout(read, 60);
}
