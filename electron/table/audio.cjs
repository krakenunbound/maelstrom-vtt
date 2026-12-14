// One soundscape per hosted table. The active scene can change between commands.
// Saved data keeps host timestamps. Seat updates include elapsed playback time.
function createTableAudio({ saved, sounds, currentScene, broadcast, sendToGM, onChange }) {
  const cleanScape = (value) => {
    const scape = value && typeof value === "object" ? value : {};
    const level = (item) => Math.min(1, Math.max(0, Number(item?.volume ?? 1)));
    return {
      ambience: (Array.isArray(scape.ambience) ? scape.ambience : []).filter((item) => typeof item?.id === "string").slice(0, 8).map((item) => ({ id: item.id.slice(0, 300), volume: level(item) })),
      ...(scape.ambiencePaused ? { ambiencePaused: true } : {}),
      // When the track started (the host's clock), so every seat hears the same bar; a folder's playlist plays in
      // order or shuffled, and repeats or stops at its end (docs/feature-parity.md S9).
      music: scape.music && typeof scape.music.id === "string"
        ? {
            id: scape.music.id.slice(0, 300),
            volume: level(scape.music),
            loop: scape.music.loop !== false,
            group: typeof scape.music.group === "string" ? scape.music.group.slice(0, 300) : null,
            startedAt: Number.isFinite(Number(scape.music.startedAt)) ? Number(scape.music.startedAt) : Date.now(),
            order: scape.music.order === "order" ? "order" : "shuffle",
            repeat: scape.music.repeat !== false,
            played: Array.isArray(scape.music.played) ? scape.music.played.filter((id) => typeof id === "string").slice(-500) : [],
            ...(scape.music.paused ? { paused: true, pausedAt: Number.isFinite(Number(scape.music.pausedAt)) ? Math.max(0, Number(scape.music.pausedAt)) : 0 } : {}),
          }
        : null,
    };
  };
  let soundscape = cleanScape(saved.sound);
  // Last played music track/folder, so the GM's media player Play button can restart it after Stop.
  let lastMusic = soundscape.music ? { id: soundscape.music.id, group: soundscape.music.group, volume: soundscape.music.volume, order: soundscape.music.order, repeat: soundscape.music.repeat } : null;
  // A scene's own sound (Syrinscape's moods in FG, per map): the ambience and
  // music the GM kept for it, started when the scene is opened.
  const sceneSounds = new Map(
    Object.entries(saved.sceneSounds && typeof saved.sceneSounds === "object" ? saved.sceneSounds : {})
      .slice(0, 500)
      .map(([id, value]) => [id.slice(0, 80), cleanScape(value)]),
  );
  function sceneSoundView() {
    const scene = currentScene();
    return scene ? { sceneId: scene.id, kept: sceneSounds.get(scene.id) ?? null } : { sceneId: null, kept: null };
  }
  function sendSceneSound() {
    sendToGM({ type: "scene-sound", ...sceneSoundView() });
  }
  // keep: what plays now becomes the scene's; clear: the scene has none of its own; view.
  function sceneSound(action) {
    if (action === "view") return sceneSoundView();
    const scene = currentScene();
    if (!scene) throw new Error("No scene is open.");
    if (action === "keep") sceneSounds.set(scene.id, cleanScape(soundscape));
    else if (action === "clear") sceneSounds.delete(scene.id);
    else if (action === "play") {
      const kept = sceneSounds.get(scene.id);
      if (kept) setSoundscape(freshScape(kept));
    } else throw new Error("Keep, clear, play or view the scene's sound.");
    onChange("table");
    sendSceneSound();
    return sceneSoundView();
  }

  function openScene(id) {
    const kept = sceneSounds.get(id);
    if (kept) setSoundscape(freshScape(kept));
    sendSceneSound();
  }

  function playAct(act) {
    if (!act || act.keepAudio) return;
    // Omitted fields (undefined) preserve current audio; explicit [] or null silences prior Act audio with zero bleed.
    if (act.music === undefined && act.ambience === undefined) return;
    const nextScape = {
      ambience: Array.isArray(act.ambience) ? act.ambience.map((a) => ({ id: a.id, volume: a.volume })) : soundscape.ambience,
      ambiencePaused: false,
      music:
        act.music === undefined
          ? soundscape.music
          : act.music
            ? {
                id: act.music.id,
                group: act.music.group || null,
                volume: act.music.volume,
                loop: true,
                startedAt: Date.now(),
                order: act.music.order === "shuffle" ? "shuffle" : "order",
                repeat: act.music.repeat !== "off",
                played: [],
              }
            : null,
    };
    setSoundscape(nextScape);
  }

  // What is sent: the music with how far into its track it is now (no seat's clock needed to join in time).
  const scapeOut = () => ({
    ...soundscape,
    ...(soundscape.music
      ? { music: { ...soundscape.music, elapsed: soundscape.music.paused ? (soundscape.music.pausedAt ?? 0) : Math.max(0, Date.now() - soundscape.music.startedAt) } }
      : {}),
    ...(lastMusic ? { lastMusic: { id: lastMusic.id, group: lastMusic.group } } : {}),
  });
  // A kept soundscape (a scene's own) played again: its music from the top, now.
  const freshScape = (kept) => (kept?.music ? { ...kept, ambiencePaused: false, music: { ...kept.music, paused: false, pausedAt: 0, startedAt: Date.now() } } : kept);
  function setSoundscape(next) {
    soundscape = cleanScape(next);
    if (soundscape.music) lastMusic = { id: soundscape.music.id, group: soundscape.music.group, volume: soundscape.music.volume, order: soundscape.music.order, repeat: soundscape.music.repeat };
    broadcast({ type: "soundscape", soundscape: scapeOut() });
    onChange("table");
    return soundscape;
  }

  function playSound(idOrGroup, volume) {
    const picked = sounds?.pick(idOrGroup);
    if (!picked) throw new Error(`No sound "${idOrGroup}".`);
    // Ambience and music always run through the looping soundscape; only sfx and oneshots (voices) play once.
    if (picked.kind === "ambience") {
      ambience("add", picked.id, volume);
      return picked;
    }
    if (picked.kind === "music") {
      music("play", idOrGroup, { volume });
      return picked;
    }
    broadcast({ type: "sound", id: picked.id, kind: picked.kind, volume: Math.min(1, Math.max(0, Number(volume ?? 1))) });
    return picked;
  }
  // Ambience: loops playing together (add, remove, volume, pause, resume, toggle, clear).
  function ambience(action, idOrGroup, volume) {
    const list = soundscape.ambience.slice();
    if (action === "clear") return setSoundscape({ ...soundscape, ambience: [], ambiencePaused: false });
    if (action === "pause") return list.length ? setSoundscape({ ...soundscape, ambiencePaused: true }) : soundscape;
    if (action === "resume") return setSoundscape({ ...soundscape, ambiencePaused: false });
    if (action === "toggle") return list.length ? setSoundscape({ ...soundscape, ambiencePaused: !soundscape.ambiencePaused }) : soundscape;
    if (action === "remove") {
      const next = list.filter((item) => item.id !== idOrGroup);
      return setSoundscape({ ...soundscape, ambience: next, ambiencePaused: next.length ? Boolean(soundscape.ambiencePaused) : false });
    }
    if (action === "volume") return setSoundscape({ ...soundscape, ambience: list.map((item) => (item.id === idOrGroup ? { ...item, volume } : item)) });
    const picked = sounds?.pick(idOrGroup);
    if (!picked) throw new Error(`No ambience "${idOrGroup}".`);
    if (list.some((item) => item.id === picked.id)) return soundscape.ambiencePaused ? setSoundscape({ ...soundscape, ambiencePaused: false }) : soundscape;
    return setSoundscape({ ...soundscape, ambience: [...list, { id: picked.id, volume: volume ?? 0.8 }], ambiencePaused: false });
  }
  // Music: one track, looped; or a folder, a track at a time from it, never
  // the same one twice running, and round again (a folder of one track loops it).
  // Supports pause, resume, toggle, next, stop, volume and playlist changes.
  function music(action, idOrGroup, extra = {}) {
    const current = soundscape.music;
    if (action === "stop") return setSoundscape({ ...soundscape, music: null });
    if (action === "pause") {
      if (!current || current.paused) return soundscape;
      return setSoundscape({ ...soundscape, music: { ...current, paused: true, pausedAt: Math.max(0, Date.now() - current.startedAt) } });
    }
    if (action === "resume") {
      if (!current) return lastMusic ? music("play", lastMusic.group ?? lastMusic.id, { volume: lastMusic.volume, order: lastMusic.order, repeat: lastMusic.repeat }) : soundscape;
      if (!current.paused) return soundscape;
      return setSoundscape({ ...soundscape, music: { ...current, paused: false, pausedAt: 0, startedAt: Date.now() - (current.pausedAt ?? 0) } });
    }
    if (action === "toggle") {
      if (current) return music(current.paused ? "resume" : "pause");
      return lastMusic ? music("play", lastMusic.group ?? lastMusic.id, { volume: lastMusic.volume, order: lastMusic.order, repeat: lastMusic.repeat }) : soundscape;
    }
    if (action === "play" && !idOrGroup) {
      if (current?.paused) return music("resume");
      if (!current && lastMusic) return music("play", lastMusic.group ?? lastMusic.id, { volume: lastMusic.volume, order: lastMusic.order, repeat: lastMusic.repeat });
      if (current) return soundscape;
    }
    if (action === "volume" && current) return setSoundscape({ ...soundscape, music: { ...current, volume: extra.volume } });
    // The playlist's order and repeat: as asked, else as it was.
    if (action === "playlist" && current) {
      const next = { ...current, ...(extra.order ? { order: extra.order } : {}), ...(typeof extra.repeat === "boolean" ? { repeat: extra.repeat } : {}) };
      // A folder of one track loops with Repeat, and plays out without it.
      if (current.group && typeof extra.repeat === "boolean") {
        const count = sounds?.list("music").filter((item) => `music/${item.group}` === current.group || `music/${item.group}`.startsWith(`${current.group}/`)).length ?? 0;
        if (count <= 1) next.loop = extra.repeat;
      }
      return setSoundscape({ ...soundscape, music: next });
    }
    const order = extra.order === "order" || extra.order === "shuffle" ? extra.order : (action === "next" ? (current?.order ?? "shuffle") : "shuffle");
    const repeat = typeof extra.repeat === "boolean" ? extra.repeat : (action === "next" ? (current?.repeat ?? true) : true);
    const wanted = String((action === "next" ? current?.group : idOrGroup) ?? idOrGroup ?? "");
    const fromFolder = sounds?.has(wanted) ? null : wanted;
    const inFolder = fromFolder ? sounds.list("music").filter((item) => `music/${item.group}` === fromFolder || `music/${item.group}`.startsWith(`${fromFolder}/`)).sort((a, b) => a.id.localeCompare(b.id)) : [];
    let picked;
    // The tracks of this pass through the folder already played (shuffled: each once before any again).
    let played = action === "next" && current?.id ? [...(current.played ?? []), current.id] : [];
    if (fromFolder && order === "order" && inFolder.length) {
      // In order: the first track, or the one after the current; past the last, from the top again or stop.
      const at = action === "next" ? inFolder.findIndex((item) => item.id === current?.id) + 1 : 0;
      if (at >= inFolder.length && !repeat) return setSoundscape({ ...soundscape, music: null });
      picked = inFolder[at % inFolder.length];
    } else if (fromFolder && inFolder.length) {
      let left = inFolder.filter((item) => !played.includes(item.id));
      if (left.length === 0) {
        // The whole folder played: round again (not the same track twice running), or stop.
        if (!repeat) return setSoundscape({ ...soundscape, music: null });
        played = [];
        left = inFolder.length > 1 ? inFolder.filter((item) => item.id !== current?.id) : inFolder;
      }
      picked = left[Math.floor(Math.random() * left.length)];
    } else picked = sounds?.pick(wanted);
    if (!picked) throw new Error(`No music "${wanted}".`);
    // A track on its own loops; a folder of one loops only with Repeat on (else it plays once and stops).
    const loop = extra.loop !== false && (!fromFolder || (inFolder.length <= 1 && repeat));
    return setSoundscape({ ...soundscape, music: { id: picked.id, volume: extra.volume ?? current?.volume ?? 0.7, loop, group: fromFolder, startedAt: Date.now(), order, repeat, played, paused: false, pausedAt: 0 } });
  }

  return {
    playSound, ambience, music, playAct, openScene, sceneSound, sceneSoundView,
    soundscape: scapeOut,
    save: () => ({ sound: soundscape, sceneSounds: Object.fromEntries(sceneSounds) }),
  };
}

module.exports = { createTableAudio };
