import { useEffect, useMemo, useRef, useState } from "react";
import type { DecalItem, Session } from "../session/useSession";
import { WEATHER_TYPES, type WeatherType } from "../table/weatherTypes";
import { Icon } from "../ui/icons";
import { askConfirm } from "../ui/Ask";
import { askVoice } from "../ui/chat/voice";
import { BACKDROP_MOODS, STARTER_ACTS, type BackdropMood, type TheaterAct } from "./theaterData";
import { resolveActBackdrop } from "./TheaterStage";
import "./theater.css";

export function TheaterWindow({
  session,
  previewActId,
  onPreviewAct,
  onDropToBattleMap,
}: {
  session: Session;
  previewActId: string | null;
  onPreviewAct: (id: string | null) => void;
  onDropToBattleMap: (act: TheaterAct) => void;
}) {
  const theater = session.theater;
  const [selectedId, setSelectedId] = useState<string>(() => theater.activeActId ?? theater.acts[0]?.id ?? "");
  const [wallpapers, setWallpapers] = useState<DecalItem[]>([]);
  const [musicList, setMusicList] = useState<{ id: string; name: string; group: string }[]>([]);
  const [ambienceList, setAmbienceList] = useState<{ id: string; name: string; group: string }[]>([]);
  const [soundQuery, setSoundQuery] = useState("");
  const [castPick, setCastPick] = useState("");
  const [customCastName, setCustomCastName] = useState("");
  const [customCastTitle, setCustomCastTitle] = useState("");
  const [customCastArt, setCustomCastArt] = useState("");
  const [ambienceAddPick, setAmbienceAddPick] = useState("");

  const { decalList, soundList, contentAt, role } = session;
  useEffect(() => {
    if (role !== "dm") return;
    let live = true;
    decalList("wallpaper").then((list) => { if (live) setWallpapers(list); }).catch(() => undefined);
    soundList().then((lib) => {
      if (!live) return;
      setMusicList(lib.sounds.filter((s) => s.kind === "music").map((s) => ({ id: s.id, name: s.name, group: s.group })));
      setAmbienceList(lib.sounds.filter((s) => s.kind === "ambience").map((s) => ({ id: s.id, name: s.name, group: s.group })));
    }).catch(() => undefined);
    return () => { live = false; };
  }, [decalList, soundList, contentAt, role]);

  const filteredMusic = useMemo(() => {
    const q = soundQuery.trim().toLowerCase();
    const list = q
      ? musicList.filter((m) => m.name.toLowerCase().includes(q) || m.group.toLowerCase().includes(q) || m.id.toLowerCase().includes(q))
      : musicList;
    return list.slice(0, 300);
  }, [musicList, soundQuery]);

  const filteredAmbience = useMemo(() => {
    const q = soundQuery.trim().toLowerCase();
    const list = q
      ? ambienceList.filter((a) => a.name.toLowerCase().includes(q) || a.group.toLowerCase().includes(q) || a.id.toLowerCase().includes(q))
      : ambienceList;
    return list.slice(0, 300);
  }, [ambienceList, soundQuery]);

  useEffect(() => {
    if (selectedId && theater.acts.some((a) => a.id === selectedId)) return;
    setSelectedId(theater.activeActId ?? theater.acts[0]?.id ?? "");
  }, [selectedId, theater.acts, theater.activeActId]);

  const act = useMemo(() => theater.acts.find((a) => a.id === selectedId) ?? null, [theater.acts, selectedId]);

  // Focused local text drafts for Act Title, Subtitle, and Read-Aloud so host trimming
  // between keystrokes never deletes spaces or breaks IME composition.
  const [nameDraft, setNameDraft] = useState("");
  const [subtitleDraft, setSubtitleDraft] = useState("");
  const [readAloudDraft, setReadAloudDraft] = useState("");
  const focusedFieldRef = useRef<"name" | "subtitle" | "readAloud" | null>(null);
  const draftStateRef = useRef<{ actId: string; name: string; subtitle: string; readAloud: string; dirty: Set<string>; hostName: string; hostSubtitle: string; hostReadAloud: string }>({
    actId: "",
    name: "",
    subtitle: "",
    readAloud: "",
    dirty: new Set(),
    hostName: "",
    hostSubtitle: "",
    hostReadAloud: "",
  });
  const theaterCmdRef = useRef(session.theaterCommand);
  theaterCmdRef.current = session.theaterCommand;

  const flushDrafts = (targetActId?: string) => {
    const cur = draftStateRef.current;
    const id = targetActId ?? cur.actId;
    if (!id || cur.dirty.size === 0) return;
    const patch: Partial<TheaterAct> = {};
    if (cur.dirty.has("name") && cur.name.trim() !== cur.hostName) patch.name = cur.name;
    if (cur.dirty.has("subtitle") && cur.subtitle.trim() !== cur.hostSubtitle) patch.subtitle = cur.subtitle;
    if (cur.dirty.has("readAloud") && cur.readAloud.trim() !== cur.hostReadAloud) patch.readAloud = cur.readAloud;
    cur.dirty.clear();
    if (Object.keys(patch).length > 0) theaterCmdRef.current({ action: "update", id, patch });
  };

  useEffect(() => {
    const prevId = draftStateRef.current.actId;
    if (prevId && prevId !== (act?.id ?? "")) flushDrafts(prevId);
    const nextId = act?.id ?? "";
    const cur = draftStateRef.current;
    const switched = prevId !== nextId;
    cur.actId = nextId;
    cur.hostName = act?.name ?? "";
    cur.hostSubtitle = act?.subtitle ?? "";
    cur.hostReadAloud = act?.readAloud ?? "";
    if (switched) {
      cur.dirty.clear();
      cur.name = cur.hostName;
      cur.subtitle = cur.hostSubtitle;
      cur.readAloud = cur.hostReadAloud;
      setNameDraft(cur.hostName);
      setSubtitleDraft(cur.hostSubtitle);
      setReadAloudDraft(cur.hostReadAloud);
    } else {
      if (focusedFieldRef.current !== "name" && !cur.dirty.has("name")) {
        cur.name = cur.hostName;
        setNameDraft(cur.hostName);
      }
      if (focusedFieldRef.current !== "subtitle" && !cur.dirty.has("subtitle")) {
        cur.subtitle = cur.hostSubtitle;
        setSubtitleDraft(cur.hostSubtitle);
      }
      if (focusedFieldRef.current !== "readAloud" && !cur.dirty.has("readAloud")) {
        cur.readAloud = cur.hostReadAloud;
        setReadAloudDraft(cur.hostReadAloud);
      }
    }
  }, [act?.id, act?.name, act?.subtitle, act?.readAloud]);

  useEffect(() => () => flushDrafts(), []);

  const imageRecords = useMemo(
    () => Object.values(session.records).filter((r) => r.type === "image").sort((a, b) => a.name.localeCompare(b.name)),
    [session.records],
  );
  const castRecords = useMemo(
    () => Object.values(session.records).filter((r) => r.type === "npc" || r.type === "character").sort((a, b) => a.name.localeCompare(b.name)),
    [session.records],
  );

  const patchAct = (patch: Partial<TheaterAct>) => {
    if (!act) return;
    session.theaterCommand({ action: "update", id: act.id, patch });
  };

  const createAct = (template?: Partial<TheaterAct>) => {
    const count = theater.acts.length;
    session.theaterCommand({
      action: "create",
      act: template ?? {
        name: `Act ${count + 1}`,
        subtitle: "",
        backdropKind: "mood",
        backdropMood: "tavern",
      },
    });
  };

  const captureCurrentAudio = () => {
    if (!act) return;
    const scape = session.soundscape;
    patchAct({
      keepAudio: false,
      music: scape.music
        ? { id: scape.music.id, group: scape.music.group ?? "", volume: scape.music.volume ?? 0.55, order: scape.music.order === "shuffle" ? "shuffle" : "list", repeat: scape.music.repeat === false ? "off" : "all" }
        : null,
      ambience: (scape.ambience ?? []).map((a) => ({ id: a.id, volume: a.volume ?? 0.7 })),
    });
  };

  const addCastFromRecord = () => {
    if (!act || !castPick) return;
    const rec = session.records[castPick];
    if (!rec) return;
    const next = [
      ...act.spotlight,
      { id: `c-${Date.now().toString(36)}`, recordId: rec.id, name: rec.name, title: String((rec.data as { role?: string; className?: string } | undefined)?.className ?? ""), art: "", visible: true, speaking: false },
    ];
    patchAct({ spotlight: next });
    setCastPick("");
  };

  const addCustomCast = () => {
    if (!act || !customCastName.trim()) return;
    const artUrl = customCastArt ? session.recordArtUrl(customCastArt) : "";
    const next = [
      ...act.spotlight,
      { id: `c-${Date.now().toString(36)}`, recordId: "", name: customCastName.trim(), title: customCastTitle.trim(), art: artUrl, visible: true, speaking: false },
    ];
    patchAct({ spotlight: next });
    setCustomCastName("");
    setCustomCastTitle("");
    setCustomCastArt("");
  };

  const isLive = Boolean(act && theater.activeActId === act.id);
  const isLanding = Boolean(act && theater.landingActId === act.id);
  const isPreview = Boolean(act && previewActId === act.id);
  const thumb = act ? resolveActBackdrop(session, act) : null;

  return (
    <div className="theater-window" data-window="theater">
      <aside className="theater-sidebar">
        <div style={{ display: "flex", gap: 6 }}>
          <button type="button" className="play-button" style={{ flex: 1 }} data-action="theater-new-act" onClick={() => createAct()}>
            + New Act
          </button>
          {theater.activeActId ? (
            <button type="button" className="ghost" data-action="theater-stop-sidebar" onClick={() => session.theaterCommand({ action: "stop" })}>
              End Live
            </button>
          ) : null}
        </div>

        <div className="theater-starters" aria-label="Starter scene templates">
          {STARTER_ACTS.map((preset) => (
            <button key={preset.label} type="button" className="ghost" data-starter-act={preset.label} onClick={() => createAct(preset.act)}>
              + {preset.label}
            </button>
          ))}
        </div>

        <div className="theater-act-list" role="listbox" aria-label="Stage Acts">
          {theater.acts.length === 0 ? (
            <p className="hint" style={{ padding: "8px 4px" }}>
              No pre-built Acts yet. Create one above to stage Theater of the Mind scenes with art, weather, music, ambience, and NPC portraits — without disturbing anyone's open windows.
            </p>
          ) : null}
          {theater.acts.map((item) => {
            const bg = resolveActBackdrop(session, item);
            return (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={item.id === selectedId}
                className={`theater-act-item${item.id === selectedId ? " selected" : ""}`}
                data-act-item={item.id}
                onClick={() => setSelectedId(item.id)}
              >
                <span className="theater-act-swatch" style={{ backgroundImage: bg.imageUrl ? `url("${bg.imageUrl}")` : bg.gradient }} />
                <span className="theater-act-meta">
                  <strong>{item.name}</strong>
                  <span className="theater-act-badges">
                    {theater.activeActId === item.id ? <span className="theater-badge live">Live</span> : null}
                    {theater.landingEnabled && theater.landingActId === item.id ? <span className="theater-badge landing">Landing</span> : null}
                    {previewActId === item.id ? <span className="theater-badge preview">Preview</span> : null}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="theater-section" style={{ marginTop: "auto" }}>
          <h4>Table Stage Options</h4>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
            <input
              type="checkbox"
              checked={theater.autoMinimizeMap}
              data-setting="theater-auto-tuck"
              onChange={(e) => session.theaterCommand({ action: "settings", settings: { autoMinimizeMap: e.target.checked } })}
            />
            Auto-tuck battle map when live
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
            <input
              type="checkbox"
              checked={theater.showCast}
              data-setting="theater-show-cast"
              onChange={(e) => session.theaterCommand({ action: "settings", settings: { showCast: e.target.checked } })}
            />
            Show cast portraits on stage
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }} title="Optional (OFF by default): shows the chosen Act behind the desktop when no map is open. Never blocks windows, character sheets, notes or books.">
            <input
              type="checkbox"
              checked={theater.landingEnabled}
              data-setting="theater-landing-enabled"
              onChange={(e) => session.theaterCommand({ action: "settings", settings: { landingEnabled: e.target.checked, ...(e.target.checked && !theater.landingActId && act ? { landingActId: act.id } : {}) } })}
            />
            Campaign Landing Scene (off by default)
          </label>
        </div>
      </aside>

      <main className="theater-editor">
        {!act ? (
          <div className="theater-section">
            <h4>Theater of the Mind &amp; Scene Stage</h4>
            <p className="hint">
              Pre-build reusable Acts with atmospheric backdrops, live weather, music &amp; ambience cues, NPC portrait spotlights, read-aloud text, and a 1-click jump straight into a linked battle map.
            </p>
            <p className="hint">
              The Stage sits behind everyone's floating windows — player character sheets, chat, party sheet, books, and popped-out monitor windows stay completely untouched.
            </p>
          </div>
        ) : (
          <>
            <div className="theater-action-bar">
              {isLive ? (
                <button type="button" className="ghost" data-action="theater-stop-live" onClick={() => session.theaterCommand({ action: "stop" })}>
                  End Stage (Return to Desktop)
                </button>
              ) : (
                <button
                  type="button"
                  className="play-button"
                  data-action="theater-go-live"
                  onClick={() => {
                    onPreviewAct(null);
                    session.theaterCommand({ action: "live", id: act.id });
                  }}
                >
                  Go Live for Table
                </button>
              )}
              <button
                type="button"
                className="ghost"
                data-action="theater-preview"
                onClick={() => onPreviewAct(isPreview ? null : act.id)}
              >
                {isPreview ? "Stop Private Preview" : "Preview (GM Only)"}
              </button>
              <button
                type="button"
                className="ghost"
                data-action="theater-set-landing"
                onClick={() => session.theaterCommand({ action: "settings", settings: { landingActId: isLanding ? null : act.id } })}
              >
                {isLanding ? "Unset Landing Act" : "Mark as Landing Act"}
              </button>
              {act.linkedMap ? (
                <button type="button" className="ghost" data-action="theater-drop-map" onClick={() => onDropToBattleMap(act)}>
                  <Icon name="map" size={14} /> Drop to {act.linkedMap.name}
                </button>
              ) : null}
              <button type="button" className="ghost" style={{ marginLeft: "auto" }} onClick={() => session.theaterCommand({ action: "duplicate", id: act.id })}>
                Duplicate
              </button>
              <button
                type="button"
                className="ghost"
                onClick={() => {
                  void askConfirm(`Delete Stage Act "${act.name}"?`, { ok: "Delete", danger: true }).then((ok) => {
                    if (ok) {
                      if (isPreview) onPreviewAct(null);
                      session.theaterCommand({ action: "delete", id: act.id });
                    }
                  });
                }}
              >
                Delete
              </button>
            </div>

            {thumb ? (
              <div className="theater-preview-thumb" style={{ backgroundImage: thumb.imageUrl ? `url("${thumb.imageUrl}")` : thumb.gradient }}>
                <strong style={{ fontSize: 16, color: "#f6efe0" }}>{act.name}</strong>
                {act.subtitle ? <span style={{ fontSize: 12, color: "rgba(235,228,214,0.85)" }}>{act.subtitle}</span> : null}
              </div>
            ) : null}

            <div className="theater-section">
              <h4>Title &amp; Read-Aloud</h4>
              <div className="theater-grid-2">
                <label className="theater-field">
                  <span>Act Title</span>
                  <input
                    value={nameDraft}
                    data-field="act-name"
                    onFocus={() => { focusedFieldRef.current = "name"; }}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNameDraft(val);
                      draftStateRef.current.name = val;
                      draftStateRef.current.dirty.add("name");
                    }}
                    onBlur={() => {
                      if (focusedFieldRef.current === "name") focusedFieldRef.current = null;
                      flushDrafts();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        flushDrafts();
                        e.currentTarget.blur();
                      }
                    }}
                  />
                </label>
                <label className="theater-field">
                  <span>Location / Subtitle</span>
                  <input
                    value={subtitleDraft}
                    placeholder="e.g. Yggsburgh — The Outs Inn · Rainy Dusk"
                    onFocus={() => { focusedFieldRef.current = "subtitle"; }}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSubtitleDraft(val);
                      draftStateRef.current.subtitle = val;
                      draftStateRef.current.dirty.add("subtitle");
                    }}
                    onBlur={() => {
                      if (focusedFieldRef.current === "subtitle") focusedFieldRef.current = null;
                      flushDrafts();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        flushDrafts();
                        e.currentTarget.blur();
                      }
                    }}
                  />
                </label>
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                <input type="checkbox" checked={act.titleCard} onChange={(e) => patchAct({ titleCard: e.target.checked })} />
                Show cinematic chapter title banner when Act goes live
              </label>
              <label className="theater-field">
                <span>Read-Aloud Text (optional)</span>
                <textarea
                  rows={2}
                  value={readAloudDraft}
                  placeholder="Boxed narration text to send to the table..."
                  onFocus={() => { focusedFieldRef.current = "readAloud"; }}
                  onChange={(e) => {
                    const val = e.target.value;
                    setReadAloudDraft(val);
                    draftStateRef.current.readAloud = val;
                    draftStateRef.current.dirty.add("readAloud");
                  }}
                  onBlur={() => {
                    if (focusedFieldRef.current === "readAloud") focusedFieldRef.current = null;
                    flushDrafts();
                  }}
                />
              </label>
              {readAloudDraft.trim() ? (
                <div>
                  <button type="button" className="ghost" data-action="theater-read-aloud" onClick={() => { flushDrafts(); session.sendReadAloud(readAloudDraft, nameDraft || act.name); }}>
                    Send Read-Aloud to Table
                  </button>
                </div>
              ) : null}
            </div>

            <div className="theater-section">
              <h4>Backdrop &amp; Atmosphere</h4>
              <div className="theater-grid-2">
                <label className="theater-field">
                  <span>Backdrop Source</span>
                  <select
                    value={act.backdropKind}
                    data-field="act-backdrop-kind"
                    onChange={(e) => patchAct({ backdropKind: e.target.value as TheaterAct["backdropKind"] })}
                  >
                    <option value="mood">Atmospheric Painted Mood</option>
                    <option value="wallpaper">Tabletop Wallpaper</option>
                    <option value="image">Campaign Image Record</option>
                  </select>
                </label>
                <label className="theater-field">
                  <span>Fit</span>
                  <select value={act.backdropFit} onChange={(e) => patchAct({ backdropFit: e.target.value as "cover" | "contain" })}>
                    <option value="cover">Fill stage (edge-to-edge)</option>
                    <option value="contain">Fit full artwork (letterbox)</option>
                  </select>
                </label>
              </div>

              {act.backdropKind === "mood" ? (
                <div className="theater-mood-grid">
                  {BACKDROP_MOODS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`theater-mood-btn${act.backdropMood === m.id ? " on" : ""}`}
                      style={{ backgroundImage: m.css }}
                      data-mood={m.id}
                      onClick={() => patchAct({ backdropMood: m.id as BackdropMood })}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              ) : null}

              {act.backdropKind === "wallpaper" ? (
                <label className="theater-field">
                  <span>Choose Wallpaper</span>
                  <select value={act.backdropId} onChange={(e) => patchAct({ backdropId: e.target.value })}>
                    <option value="">— Select wallpaper —</option>
                    {wallpapers.map((wp) => (
                      <option key={wp.id} value={wp.id}>
                        {wp.group ? `${wp.group} — ${wp.name}` : wp.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}

              {act.backdropKind === "image" ? (
                <label className="theater-field">
                  <span>Choose Campaign Image</span>
                  <select value={act.backdropId} onChange={(e) => patchAct({ backdropId: e.target.value })}>
                    <option value="">— Select campaign image —</option>
                    {imageRecords.map((rec) => (
                      <option key={rec.id} value={rec.id}>
                        {rec.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}

              <div className="theater-grid-2">
                <label className="theater-field">
                  <span>Contrast Dim ({Math.round(act.dim * 100)}%)</span>
                  <input type="range" min={0} max={80} step={4} value={Math.round(act.dim * 100)} onChange={(e) => patchAct({ dim: Number(e.target.value) / 100 })} />
                </label>
                <label className="theater-field">
                  <span>Vignette ({Math.round(act.vignette * 100)}%)</span>
                  <input type="range" min={0} max={100} step={5} value={Math.round(act.vignette * 100)} onChange={(e) => patchAct({ vignette: Number(e.target.value) / 100 })} />
                </label>
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                <input type="checkbox" checked={act.kenBurns} onChange={(e) => patchAct({ kenBurns: e.target.checked })} />
                Subtle Ken Burns slow drift (automatically pauses for Reduce Motion / low-spec devices)
              </label>

              <div className="theater-grid-2">
                <label className="theater-field">
                  <span>Weather Effect</span>
                  <select
                    value={act.weather.type}
                    data-field="act-weather"
                    onChange={(e) => patchAct({ weather: { ...act.weather, type: e.target.value as WeatherType } })}
                  >
                    {WEATHER_TYPES.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="theater-field">
                  <span>Weather Intensity ({Math.round(act.weather.intensity * 100)}%)</span>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    step={5}
                    disabled={act.weather.type === "none"}
                    value={Math.round(act.weather.intensity * 100)}
                    onChange={(e) => patchAct({ weather: { ...act.weather, intensity: Number(e.target.value) / 100 } })}
                  />
                </label>
              </div>
            </div>

            <div className="theater-section">
              <h4>Soundscape Cues</h4>
              {(() => {
                const selectedMusicId = act.music?.id ?? "";
                const selectedAmbienceId = act.ambience[0]?.id ?? "";
                const selectedAmbienceVol = act.ambience[0]?.volume ?? 0.7;
                const musicPlaying = Boolean(selectedMusicId && session.soundscape.music?.id === selectedMusicId && !session.soundscape.music?.paused);
                const ambiencePlaying = Boolean(selectedAmbienceId && !session.soundscape.ambiencePaused && session.soundscape.ambience.some((a) => a.id === selectedAmbienceId));
                const anyCueSelected = Boolean(selectedMusicId || selectedAmbienceId);
                const anyCuePlaying = musicPlaying || ambiencePlaying;

                const playMusicCue = () => {
                  if (!selectedMusicId) return;
                  session.soundCommand({ type: "music", action: "play", id: selectedMusicId });
                };
                const stopMusicCue = () => session.soundCommand({ type: "music", action: "stop" });
                const playAmbienceCue = () => {
                  if (!selectedAmbienceId) return;
                  if (session.soundscape.ambiencePaused) session.soundCommand({ type: "ambience", action: "resume" });
                  session.soundCommand({ type: "ambience", action: "add", id: selectedAmbienceId, volume: selectedAmbienceVol });
                };
                const stopAmbienceCue = () => {
                  if (!selectedAmbienceId) return;
                  session.soundCommand({ type: "ambience", action: "remove", id: selectedAmbienceId });
                };
                const playAllCues = () => {
                  if (selectedMusicId) playMusicCue();
                  if (selectedAmbienceId) playAmbienceCue();
                };
                const stopAllCues = () => {
                  if (musicPlaying) stopMusicCue();
                  if (ambiencePlaying) stopAmbienceCue();
                };

                const musicOptions = selectedMusicId && !filteredMusic.some((m) => m.id === selectedMusicId)
                  ? [...musicList.filter((m) => m.id === selectedMusicId), ...filteredMusic]
                  : filteredMusic;
                const ambienceOptions = selectedAmbienceId && !filteredAmbience.some((a) => a.id === selectedAmbienceId)
                  ? [...ambienceList.filter((a) => a.id === selectedAmbienceId), ...filteredAmbience]
                  : filteredAmbience;

                return (
                  <>
                    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                      {!act.keepAudio ? (
                        <button
                          type="button"
                          className={anyCuePlaying ? "ghost" : "primary"}
                          disabled={!anyCueSelected}
                          data-action="theater-play-cues"
                          onClick={anyCuePlaying ? stopAllCues : playAllCues}
                          title={anyCueSelected ? "Start or stop this Act's selected music and ambience for the table right now" : "Pick a Music Track or Ambience Loop below first"}
                        >
                          {anyCuePlaying ? "Stop Cue Audio" : "Play Cue Audio"}
                        </button>
                      ) : null}
                      <button type="button" className="ghost" onClick={captureCurrentAudio}>
                        Capture Current Music &amp; Ambience
                      </button>
                      <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                        <input type="checkbox" checked={act.keepAudio} onChange={(e) => patchAct({ keepAudio: e.target.checked })} />
                        Keep current table audio when launching
                      </label>
                    </div>
                    {!act.keepAudio ? (
                      <>
                        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          <input
                            type="search"
                            aria-label="Search music and ambience"
                            data-field="act-sound-search"
                            placeholder="Search music & ambience…"
                            value={soundQuery}
                            onChange={(e) => setSoundQuery(e.target.value)}
                            style={{ flex: 1 }}
                          />
                          {soundQuery ? (
                            <button type="button" className="ghost" onClick={() => setSoundQuery("")} aria-label="Clear audio search">
                              Clear
                            </button>
                          ) : null}
                        </div>
                        <div className="theater-grid-2">
                          <label className="theater-field">
                            <span>Music Track{soundQuery.trim() ? ` (${filteredMusic.length})` : ""}</span>
                            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                              <select
                                style={{ flex: 1, minWidth: 0 }}
                                value={selectedMusicId}
                                onChange={(e) => {
                                  const found = musicList.find((m) => m.id === e.target.value);
                                  patchAct({ music: found ? { id: found.id, group: found.group, volume: act.music?.volume ?? 0.55, order: "list", repeat: "all" } : null });
                                }}
                              >
                                <option value="">(Unchanged)</option>
                                {musicOptions.map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.group ? `${m.group} / ${m.name}` : m.name}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                className="ghost"
                                disabled={!selectedMusicId}
                                data-action="theater-play-music"
                                onClick={musicPlaying ? stopMusicCue : playMusicCue}
                                title={musicPlaying ? "Stop music" : "Play this music track for the table"}
                              >
                                {musicPlaying ? "Stop" : "Play"}
                              </button>
                            </div>
                          </label>
                          <div className="theater-field">
                            <span>Ambience Layers ({act.ambience.length}/12){soundQuery.trim() ? ` · ${filteredAmbience.length} match` : ""}</span>
                            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                              <select
                                style={{ flex: 1, minWidth: 0 }}
                                aria-label="Add ambience layer"
                                value={ambienceAddPick}
                                onChange={(e) => setAmbienceAddPick(e.target.value)}
                              >
                                <option value="">{act.ambience.length ? "Add another ambience layer…" : "(Silence — pick a loop to add)"}</option>
                                {ambienceOptions.map((a) => (
                                  <option key={a.id} value={a.id}>
                                    {a.group ? `${a.group} / ${a.name}` : a.name}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                className="ghost"
                                disabled={!ambienceAddPick || act.ambience.length >= 12 || act.ambience.some((x) => x.id === ambienceAddPick)}
                                data-action="theater-add-ambience"
                                onClick={() => {
                                  if (!ambienceAddPick) return;
                                  patchAct({ ambience: [...act.ambience, { id: ambienceAddPick, volume: 0.7 }] });
                                  setAmbienceAddPick("");
                                }}
                              >
                                + Add
                              </button>
                            </div>
                            {act.ambience.length > 0 ? (
                              <div className="theater-ambience-layers" data-ambience-layers>
                                {act.ambience.map((layer, idx) => {
                                  const meta = ambienceList.find((a) => a.id === layer.id);
                                  const label = meta ? (meta.group ? `${meta.group} / ${meta.name}` : meta.name) : layer.id;
                                  const playing = !session.soundscape.ambiencePaused && session.soundscape.ambience.some((a) => a.id === layer.id);
                                  return (
                                    <div key={layer.id} className="theater-ambience-row">
                                      <span className="theater-ambience-name" title={label}>{label}</span>
                                      <input
                                        type="range"
                                        min={10}
                                        max={100}
                                        step={5}
                                        aria-label={`${label} volume`}
                                        value={Math.round((layer.volume ?? 0.7) * 100)}
                                        onChange={(e) => {
                                          const vol = Number(e.target.value) / 100;
                                          patchAct({ ambience: act.ambience.map((item, i) => (i === idx ? { ...item, volume: vol } : item)) });
                                        }}
                                      />
                                      <button
                                        type="button"
                                        className="ghost"
                                        onClick={() => {
                                          if (playing) session.soundCommand({ type: "ambience", action: "remove", id: layer.id });
                                          else {
                                            if (session.soundscape.ambiencePaused) session.soundCommand({ type: "ambience", action: "resume" });
                                            session.soundCommand({ type: "ambience", action: "add", id: layer.id, volume: layer.volume ?? 0.7 });
                                          }
                                        }}
                                      >
                                        {playing ? "Stop" : "Play"}
                                      </button>
                                      <button
                                        type="button"
                                        className="ghost"
                                        aria-label={`Remove ${label}`}
                                        onClick={() => patchAct({ ambience: act.ambience.filter((_, i) => i !== idx) })}
                                      >
                                        ×
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : null}
                          </div>
                        </div>
                      </>
                    ) : null}
                  </>
                );
              })()}
            </div>

            <div className="theater-section">
              <h4>Cast / NPC Spotlight</h4>
              <div className="theater-grid-2">
                <div style={{ display: "flex", gap: 6 }}>
                  <select style={{ flex: 1 }} value={castPick} onChange={(e) => setCastPick(e.target.value)} aria-label="Add NPC or character to cast">
                    <option value="">Add from NPCs / Party…</option>
                    {castRecords.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({r.type === "character" ? "PC" : "NPC"})
                      </option>
                    ))}
                  </select>
                  <button type="button" className="ghost" disabled={!castPick} onClick={addCastFromRecord}>
                    Add
                  </button>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <input placeholder="Custom speaker name" value={customCastName} onChange={(e) => setCustomCastName(e.target.value)} style={{ flex: 1, minWidth: 110 }} />
                  <input placeholder="Role" value={customCastTitle} onChange={(e) => setCustomCastTitle(e.target.value)} style={{ width: 85 }} />
                  {imageRecords.length > 0 ? (
                    <select aria-label="Custom speaker portrait" value={customCastArt} onChange={(e) => setCustomCastArt(e.target.value)} style={{ maxWidth: 120 }}>
                      <option value="">No art</option>
                      {imageRecords.map((img) => (
                        <option key={img.id} value={img.id}>{img.name}</option>
                      ))}
                    </select>
                  ) : null}
                  <button type="button" className="ghost" disabled={!customCastName.trim()} onClick={addCustomCast}>
                    Add
                  </button>
                </div>
              </div>
              {act.spotlight.length > 0 ? (
                <div className="theater-cast-editor-list">
                  {act.spotlight.map((m) => {
                    const artUrl = m.recordId ? session.recordArtUrl(m.recordId, "portrait") : m.art || "";
                    return (
                      <div key={m.id} className="theater-cast-row">
                        <span className="theater-cast-row-thumb">
                          {artUrl ? <img src={artUrl} alt="" /> : m.name.slice(0, 1).toUpperCase()}
                        </span>
                        <span style={{ flex: 1, fontSize: 12.5 }}>
                          <strong>{m.name}</strong>
                          {m.title ? <span className="hint"> · {m.title}</span> : null}
                        </span>
                        <button
                          type="button"
                          className="ghost"
                          onClick={() => session.theaterCommand({ action: "toggle-cast", actId: act.id, castId: m.id, visible: !m.visible })}
                        >
                          {m.visible ? "On Stage" : "Hidden"}
                        </button>
                        <button
                          type="button"
                          className="ghost"
                          onClick={() => {
                            session.theaterCommand({ action: "speak-cast", actId: act.id, castId: m.id });
                            if (!m.speaking) askVoice.set(m.name);
                          }}
                        >
                          {m.speaking ? "Speaking ★" : "Spotlight"}
                        </button>
                        <button
                          type="button"
                          className="ghost"
                          title="Remove from cast"
                          aria-label={`Remove ${m.name} from cast`}
                          onClick={() => patchAct({ spotlight: act.spotlight.filter((x) => x.id !== m.id) })}
                        >
                          ×
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="hint" style={{ margin: 0 }}>
                  Add NPCs or characters here, then toggle them on/off stage or highlight whoever is speaking during roleplay.
                </p>
              )}
            </div>

            <div className="theater-section">
              <h4>Linked Battle Map &amp; Private GM Notes</h4>
              <label className="theater-field">
                <span>Linked Battle Map (optional — for 1-click "Drop to Battle Map")</span>
                <select
                  value={act.linkedMap?.id ?? ""}
                  onChange={(e) => {
                    const rec = imageRecords.find((r) => r.id === e.target.value);
                    patchAct({ linkedMap: rec ? { id: rec.id, name: rec.name } : null });
                  }}
                >
                  <option value="">(None — returns to current/last map)</option>
                  {imageRecords.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="theater-field">
                <span>Private GM Notes (never sent to players)</span>
                <textarea rows={3} value={act.notes ?? ""} placeholder="Secrets, DCs, triggers, NPC motivations..." onChange={(e) => patchAct({ notes: e.target.value })} />
              </label>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
