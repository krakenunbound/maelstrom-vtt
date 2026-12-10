// Theater of the Mind / Scene Stage state store (persisted per campaign).
// Holds reusable pre-built Acts (backdrop, weather, soundscape cues, cast
// spotlight portraits, optional read-aloud, private GM notes, and linked battle
// map) plus the optional Campaign Landing Scene setting (OFF by default).

const crypto = require("crypto");

const MOODS = new Set(["tavern", "forest", "storm", "dungeon", "road", "astral", "throne", "mist"]);
const WEATHER = new Set(["none", "rain", "storm", "snow", "blizzard", "fog", "clouds", "sandstorm", "embers", "ash", "leaves", "water"]);
const BACKDROP_KINDS = new Set(["mood", "wallpaper", "image", "picture"]);

const str = (v, max = 160) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
const longStr = (v, max = 6000) => String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").slice(0, max);
const clamp = (v, lo, hi, fb) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fb;
};

function cleanCastMember(raw, index = 0) {
  if (!raw || typeof raw !== "object") return null;
  const name = str(raw.name, 80);
  if (!name) return null;
  return {
    id: str(raw.id, 60) || `cast-${index}-${crypto.randomBytes(3).toString("hex")}`,
    recordId: str(raw.recordId, 120) || "",
    name,
    title: str(raw.title, 80),
    art: str(raw.art, 400),
    visible: raw.visible !== false,
    speaking: Boolean(raw.speaking),
  };
}

function cleanAmbience(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list.slice(0, 12)) {
    if (!item || typeof item !== "object") continue;
    const id = str(item.id, 300);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, volume: clamp(item.volume, 0, 1, 0.7) });
  }
  return out;
}

function cleanMusic(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = str(raw.id, 300);
  const group = str(raw.group, 300);
  if (!id && !group) return null;
  return {
    id,
    group,
    volume: clamp(raw.volume, 0, 1, 0.55),
    order: raw.order === "shuffle" ? "shuffle" : "list",
    repeat: ["one", "all", "off"].includes(raw.repeat) ? raw.repeat : "all",
  };
}

function cleanLinkedMap(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = str(raw.id, 200);
  const name = str(raw.name, 140);
  if (!id && !name) return null;
  return {
    id,
    name: name || id,
    book: str(raw.book, 120),
    file: str(raw.file, 260),
  };
}

function cleanAct(raw, index = 0) {
  if (!raw || typeof raw !== "object") return null;
  const id = str(raw.id, 60) || `act-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`;
  const name = str(raw.name, 100) || `Scene ${index + 1}`;
  const backdropKind = BACKDROP_KINDS.has(raw.backdropKind) ? raw.backdropKind : "mood";
  const backdropMood = MOODS.has(raw.backdropMood) ? raw.backdropMood : "tavern";
  const weatherRaw = raw.weather && typeof raw.weather === "object" ? raw.weather : {};
  const weather = {
    type: WEATHER.has(weatherRaw.type) ? weatherRaw.type : "none",
    intensity: clamp(weatherRaw.intensity, 0.1, 1, 0.5),
    direction: clamp(weatherRaw.direction, 0, 360, 180),
  };
  const spotlight = Array.isArray(raw.spotlight)
    ? raw.spotlight.map((item, i) => cleanCastMember(item, i)).filter(Boolean).slice(0, 16)
    : [];
  return {
    id,
    name,
    subtitle: str(raw.subtitle, 160),
    backdropKind,
    backdropId: str(raw.backdropId, 400),
    backdropMood,
    backdropFit: raw.backdropFit === "contain" ? "contain" : "cover",
    kenBurns: raw.kenBurns !== false,
    dim: Math.round(clamp(raw.dim, 0, 0.85, 0.32) * 100) / 100,
    vignette: Math.round(clamp(raw.vignette, 0, 1, 0.55) * 100) / 100,
    weather,
    keepAudio: Boolean(raw.keepAudio),
    music: cleanMusic(raw.music),
    ambience: cleanAmbience(raw.ambience),
    titleCard: raw.titleCard !== false,
    spotlight,
    linkedMap: cleanLinkedMap(raw.linkedMap),
    readAloud: longStr(raw.readAloud, 4000),
    notes: longStr(raw.notes, 6000),
  };
}

function createTheaterStore(saved) {
  const src = saved && typeof saved === "object" ? saved : {};
  let acts = Array.isArray(src.acts) ? src.acts.map((item, i) => cleanAct(item, i)).filter(Boolean).slice(0, 120) : [];
  let activeActId = typeof src.activeActId === "string" && acts.some((a) => a.id === src.activeActId) ? src.activeActId : null;
  let landingActId = typeof src.landingActId === "string" && acts.some((a) => a.id === src.landingActId) ? src.landingActId : null;
  let landingEnabled = Boolean(src.landingEnabled);
  let autoMinimizeMap = src.autoMinimizeMap !== false;
  let showCast = src.showCast !== false;
  let liveAt = Number(src.liveAt) || 0;

  const findAct = (id) => acts.find((item) => item.id === id) ?? null;

  function publicAct(act) {
    if (!act) return null;
    const { notes: _notes, ...rest } = act;
    return {
      ...rest,
      spotlight: (act.spotlight ?? []).filter((member) => member.visible),
    };
  }

  function viewFor(seat) {
    const gm = seat?.role === "dm";
    if (gm) {
      return {
        activeActId,
        landingActId,
        landingEnabled,
        autoMinimizeMap,
        showCast,
        liveAt,
        acts: acts.map((act) => ({ ...act, spotlight: act.spotlight.map((m) => ({ ...m })) })),
      };
    }
    // Players only receive the live Act (and, if Landing Scene is enabled, the Landing Act).
    // Private GM acts, GM notes, and hidden cast members are never leaked.
    const visibleActs = [];
    const active = activeActId ? findAct(activeActId) : null;
    if (active) visibleActs.push(publicAct(active));
    const landing = landingEnabled && landingActId && landingActId !== activeActId ? findAct(landingActId) : null;
    if (landing) visibleActs.push(publicAct(landing));
    return {
      activeActId,
      landingActId: landingEnabled ? landingActId : null,
      landingEnabled,
      autoMinimizeMap,
      showCast,
      liveAt,
      acts: visibleActs,
    };
  }

  function create(raw) {
    if (acts.length >= 120) throw new Error("Maximum of 120 Stage Acts reached.");
    const next = cleanAct({ ...(raw && typeof raw === "object" ? raw : {}), id: "" }, acts.length);
    acts.push(next);
    return next;
  }

  function update(id, patch) {
    const idx = acts.findIndex((item) => item.id === id);
    if (idx < 0) throw new Error(`No stage act "${id}".`);
    const current = acts[idx];
    const merged = cleanAct({ ...current, ...(patch && typeof patch === "object" ? patch : {}), id: current.id }, idx);
    acts[idx] = merged;
    return merged;
  }

  function remove(id) {
    const before = acts.length;
    acts = acts.filter((item) => item.id !== id);
    if (acts.length === before) return false;
    if (activeActId === id) activeActId = null;
    if (landingActId === id) landingActId = null;
    return true;
  }

  function duplicate(id) {
    const source = findAct(id);
    if (!source) throw new Error(`No stage act "${id}".`);
    if (acts.length >= 120) throw new Error("Maximum of 120 Stage Acts reached.");
    const copy = cleanAct({ ...source, id: "", name: `${source.name} (Copy)` }, acts.length);
    acts.push(copy);
    return copy;
  }

  function setLive(id) {
    if (!id) {
      activeActId = null;
      return null;
    }
    const found = findAct(id);
    if (!found) throw new Error(`No stage act "${id}".`);
    activeActId = found.id;
    liveAt = Date.now();
    return found;
  }

  function toggleCast(actId, castId, visible) {
    const act = findAct(actId);
    if (!act) throw new Error(`No stage act "${actId}".`);
    const member = act.spotlight.find((m) => m.id === castId);
    if (!member) throw new Error(`No cast member "${castId}".`);
    member.visible = typeof visible === "boolean" ? visible : !member.visible;
    if (!member.visible) member.speaking = false;
    return act;
  }

  function speakCast(actId, castId) {
    const act = findAct(actId);
    if (!act) throw new Error(`No stage act "${actId}".`);
    for (const member of act.spotlight) {
      if (member.id === castId) {
        member.speaking = !member.speaking;
        if (member.speaking) member.visible = true;
      } else {
        member.speaking = false;
      }
    }
    return act;
  }

  function updateSettings(patch) {
    if (!patch || typeof patch !== "object") return;
    if (typeof patch.landingEnabled === "boolean") landingEnabled = patch.landingEnabled;
    if (patch.landingActId === null || patch.landingActId === "") landingActId = null;
    else if (typeof patch.landingActId === "string" && findAct(patch.landingActId)) landingActId = patch.landingActId;
    if (typeof patch.autoMinimizeMap === "boolean") autoMinimizeMap = patch.autoMinimizeMap;
    if (typeof patch.showCast === "boolean") showCast = patch.showCast;
  }

  function persisted() {
    return {
      acts,
      activeActId,
      landingActId,
      landingEnabled,
      autoMinimizeMap,
      showCast,
      liveAt,
    };
  }

  return {
    viewFor,
    findAct,
    activeAct: () => (activeActId ? findAct(activeActId) : null),
    create,
    update,
    remove,
    duplicate,
    setLive,
    toggleCast,
    speakCast,
    updateSettings,
    persisted,
  };
}

module.exports = { createTheaterStore, cleanAct, MOODS: [...MOODS] };
