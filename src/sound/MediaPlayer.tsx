import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Session } from "../session/useSession";
import { Icon } from "../ui/icons";
import { useWindows } from "../ui/Windows";
import { cssRect, cssX, cssY } from "../ui/pageZoom";
import { hidePopoverSafe, isPopoverOpen, showPopoverSafe } from "../ui/popoverSafe";
import { sound } from "./soundEngine";

// Compact GM media player for table music & ambience: play, pause, stop, next
// track and volume without opening the full Sound window. Docks directly onto
// the Quick Slots bar by default, or drags off to float anywhere on the table
// and snaps back onto Quick Slots when dragged near it (or via the Dock button).

const STORAGE_KEY = "kraken-media-player";
export type MediaPlayerLayout = { docked: boolean; x: number; y: number; hidden: boolean };

function readLayout(): MediaPlayerLayout {
  try {
    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null");
    if (raw && typeof raw === "object") {
      return {
        docked: raw.docked !== false,
        x: Number.isFinite(raw.x) ? Number(raw.x) : 24,
        y: Number.isFinite(raw.y) ? Number(raw.y) : 24,
        hidden: raw.hidden === true,
      };
    }
  } catch {
    /* defaults */
  }
  return { docked: true, x: 24, y: 24, hidden: false };
}

let layout: MediaPlayerLayout = typeof window === "undefined" ? { docked: true, x: 24, y: 24, hidden: false } : readLayout();
let dockHover = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

export const mediaPlayerStore = {
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  layout: () => layout,
  dockHover: () => dockHover,
  setDockHover(on: boolean) {
    if (dockHover === on) return;
    dockHover = on;
    emit();
  },
  update(patch: Partial<MediaPlayerLayout>) {
    layout = { ...layout, ...patch };
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(layout));
    } catch {
      /* this screen only */
    }
    emit();
  },
};

const prettyLeaf = (id: string) => {
  const base = id.replace(/\.[^.]+$/, "");
  const parts = base.split("/").filter(Boolean);
  const name = parts[parts.length - 1] || base;
  return name.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
};

const ambienceName = (id: string) => {
  const parts = id.split("/").filter(Boolean);
  // ambience/<Folder>/<file> -> <Folder>
  if (parts.length >= 3) return parts[parts.length - 2];
  return prettyLeaf(id);
};

// Smooth scrolling ticker when the track title is wider than the little player window.
function ScrollingTitle({ text }: { text: string }) {
  const wrapRef = useRef<HTMLSpanElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const [scroll, setScroll] = useState<{ active: boolean; seconds: number }>({ active: false, seconds: 8 });

  useLayoutEffect(() => {
    const measure = () => {
      const wrap = wrapRef.current;
      const inner = textRef.current;
      if (!wrap || !inner) return;
      const width = inner.getBoundingClientRect().width;
      const over = width > wrap.clientWidth + 2;
      const seconds = Math.max(6, Math.round((width + 28) / 28));
      setScroll((prev) => (prev.active === over && prev.seconds === seconds ? prev : { active: over, seconds }));
    };
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (ro && wrapRef.current) ro.observe(wrapRef.current);
    return () => ro?.disconnect();
  }, [text]);

  return (
    <span ref={wrapRef} className={`media-player-name${scroll.active ? " scrolling" : ""}`}>
      {scroll.active ? (
        <span className="media-marquee-track" style={{ ["--marquee-sec" as string]: `${scroll.seconds}s` }}>
          <span ref={textRef} className="media-marquee-item">{text}</span>
          <span className="media-marquee-item" aria-hidden="true">{text}</span>
        </span>
      ) : (
        <span ref={textRef} className="media-marquee-single">{text}</span>
      )}
    </span>
  );
}

function nearQuickSlots(clientX: number, clientY: number, box?: DOMRect | null) {
  const bar = document.querySelector(".quick-slots");
  if (!bar) return false;
  const target = cssRect(bar);
  if (!target) return false;
  const pad = 28;
  if (box) {
    return box.right >= target.left - pad && box.left <= target.right + pad && box.bottom >= target.top - pad && box.top <= target.bottom + pad;
  }
  return clientX >= target.left - pad && clientX <= target.right + pad && clientY >= target.top - pad && clientY <= target.bottom + pad;
}

function PlayerInner({
  session,
  docked,
  upright,
  onGripDown,
  onGripDoubleClick,
  onGripContext,
}: {
  session: Session;
  docked: boolean;
  upright?: boolean;
  onGripDown: (event: React.PointerEvent) => void;
  onGripDoubleClick: () => void;
  onGripContext: (event: React.MouseEvent) => void;
}) {
  const windows = useWindows();
  const localPlaying = useSyncExternalStore(sound.subscribe, sound.localNow);
  const scape = session.soundscape;
  const music = scape.music;
  const loops = scape.ambience;
  const lastMusic = scape.lastMusic ?? null;
  const localPreview = localPlaying.find((id) => id.startsWith("music/")) ?? localPlaying.find((id) => id.startsWith("ambience/")) ?? null;
  const hasMusic = Boolean(music);
  const hasAmbience = loops.length > 0;
  const hasPreview = !hasMusic && !hasAmbience && Boolean(localPreview);
  const musicPlaying = Boolean(music && !music.paused);
  const ambiencePlaying = Boolean(hasAmbience && !scape.ambiencePaused);
  const activePlaying = hasMusic ? musicPlaying : hasAmbience ? ambiencePlaying : hasPreview;

  const trackTitle = music
    ? prettyLeaf(music.id)
    : hasAmbience
      ? `${ambienceName(loops[0].id)}${loops.length > 1 ? ` +${loops.length - 1}` : ""}`
      : hasPreview && localPreview
        ? `Preview · ${localPreview.startsWith("ambience/") ? ambienceName(localPreview) : prettyLeaf(localPreview)}`
        : lastMusic
          ? prettyLeaf(lastMusic.id)
          : "No music";

  const statusParts: string[] = [];
  if (music) statusParts.push(`Music${music.paused ? " (paused)" : ""}: ${prettyLeaf(music.id)}${music.group ? ` (${prettyLeaf(music.group)})` : ""}`);
  else if (hasPreview && localPreview) statusParts.push(`Local preview: ${prettyLeaf(localPreview)} (click Play to play for the whole table, or Stop to silence)`);
  else if (lastMusic) statusParts.push(`Last music: ${prettyLeaf(lastMusic.id)} (press Play to restart)`);
  if (hasAmbience) statusParts.push(`Ambience${scape.ambiencePaused ? " (paused)" : ""}: ${loops.map((item) => ambienceName(item.id)).join(", ")}`);
  const fullTooltip = statusParts.length ? `${statusParts.join(" · ")} — click to open Sound Sets` : "No music playing — click to open Sound Sets";

  const togglePlayPause = () => {
    if (hasMusic) {
      session.soundCommand({ type: "music", action: music!.paused ? "resume" : "pause" });
    } else if (hasAmbience) {
      session.soundCommand({ type: "ambience", action: scape.ambiencePaused ? "resume" : "pause" });
    } else if (hasPreview && localPreview) {
      // Promote local preview straight to the table so everyone hears it and pause/resume works.
      sound.stop(localPreview);
      if (localPreview.startsWith("ambience/")) session.soundCommand({ type: "ambience", action: "add", id: localPreview });
      else session.soundCommand({ type: "music", action: "play", id: localPreview });
    } else if (lastMusic) {
      session.soundCommand({ type: "music", action: "play" });
    } else {
      windows.open("sound", "Sound");
    }
  };

  const stopCurrent = () => {
    if (hasMusic) session.soundCommand({ type: "music", action: "stop" });
    else if (hasAmbience) session.soundCommand({ type: "ambience", action: "clear" });
    else if (hasPreview && localPreview) sound.stop(localPreview);
  };

  const playLabel = hasMusic
    ? music!.paused
      ? `Resume ${prettyLeaf(music!.id)}`
      : `Pause ${prettyLeaf(music!.id)}`
    : hasAmbience
      ? scape.ambiencePaused
        ? "Resume ambience"
        : "Pause ambience"
      : hasPreview && localPreview
        ? `Play ${prettyLeaf(localPreview)} for the table`
        : lastMusic
          ? `Play ${prettyLeaf(lastMusic.id)}`
          : "Open Sound Sets to play music";

  const stopLabel = hasMusic ? `Stop ${prettyLeaf(music!.id)}` : hasAmbience ? "Stop ambience" : hasPreview && localPreview ? `Stop preview ${prettyLeaf(localPreview)}` : "Nothing playing";

  return (
    <>
      <span
        className="media-player-grip"
        data-action="media-move"
        aria-label={docked ? "Drag to undock media player" : "Drag to move media player"}
        title={docked ? "Drag to float the media player on the table; double-click to float; right-click for menu" : "Drag to move (drop on Quick Slots to dock); double-click to dock to Quick Slots; right-click for menu"}
        onPointerDown={onGripDown}
        onDoubleClick={onGripDoubleClick}
        onContextMenu={onGripContext}
      >
        <i />
        <i />
        <i />
      </span>
      <button
        type="button"
        className={`media-player-track${activePlaying ? " live" : ""}${!hasMusic && !hasAmbience && !hasPreview ? " idle" : ""}`}
        data-action="media-open-sound"
        title={fullTooltip}
        aria-label={fullTooltip}
        onClick={() => windows.open("sound", "Sound")}
      >
        <Icon name={hasMusic || (!hasAmbience && !(hasPreview && localPreview?.startsWith("ambience/"))) ? "music" : "sound"} size={14} />
        {!upright ? <ScrollingTitle text={(hasMusic && music!.paused) || (!hasMusic && hasAmbience && scape.ambiencePaused) ? `Paused · ${trackTitle}` : trackTitle} /> : null}
      </button>
      <div className="media-player-controls">
        <button type="button" className={`media-btn${activePlaying && !hasPreview ? " active" : ""}`} data-action="media-play-pause" title={playLabel} aria-label={playLabel} onClick={togglePlayPause}>
          <Icon name={activePlaying && !hasPreview ? "pause" : "play"} size={13} />
        </button>
        <button type="button" className="media-btn" data-action="media-stop" title={stopLabel} aria-label={stopLabel} disabled={!hasMusic && !hasAmbience && !hasPreview} onClick={stopCurrent}>
          <span className="media-stop-square" aria-hidden="true" />
        </button>
        {music?.group ? (
          <button type="button" className="media-btn" data-action="media-next" title="Next track" aria-label="Next track" onClick={() => session.soundCommand({ type: "music", action: "next" })}>
            <Icon name="next" size={13} />
          </button>
        ) : null}
        {(hasMusic ? 1 : 0) + loops.length > 1 || (lastMusic && !hasMusic && hasAmbience) ? <PlayingList session={session} /> : null}
      </div>
      {!docked && hasMusic ? (
        <input
          type="range"
          className="media-player-vol"
          min={0}
          max={1}
          step={0.05}
          value={music!.volume}
          aria-label="Table music volume"
          title={`Music volume ${Math.round(music!.volume * 100)}%`}
          onChange={(event) => session.soundCommand({ type: "music", action: "volume", volume: Number(event.target.value) })}
        />
      ) : null}
      {!docked ? (
        <button
          type="button"
          className="media-btn media-dock-btn"
          data-action="media-dock"
          title="Dock media player to Quick Slots"
          aria-label="Dock media player to Quick Slots"
          onClick={() => mediaPlayerStore.update({ docked: true })}
        >
          <Icon name="dock" size={13} />
        </button>
      ) : null}
    </>
  );
}

// Everything the table hears, one row each (the music, every ambience loop): each stopped on its own, so the GM
// can cut the music and leave the tavern's chatter on, then bring the music back.
function PlayingList({ session }: { session: Session }) {
  const scape = session.soundscape;
  const music = scape.music;
  const loops = scape.ambience;
  const lastMusic = scape.lastMusic ?? null;
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; bottom: number } | null>(null);
  const count = (music ? 1 : 0) + loops.length;
  const toggle = () => {
    const element = list.current;
    if (!element) return;
    if (isPopoverOpen(element)) return hidePopoverSafe(element);
    const box = cssRect(button.current!);
    if (box) setAt({ left: Math.max(8, box.left - 120), bottom: Math.max(8, window.innerHeight - box.top + 6) });
    showPopoverSafe(element);
  };
  const label = `${count} playing: ${[music ? `music ${prettyLeaf(music.id)}` : "", ...loops.map((item) => ambienceName(item.id))].filter(Boolean).join(", ")}. Click to stop one of them.`;
  return (
    <>
      <button ref={button} type="button" className="media-btn media-ambience-pill" data-action="media-playing" title={label} aria-label={label} onClick={toggle}>
        <Icon name="sound" size={12} />
        <span>{count}</span>
      </button>
      <div ref={list} {...({ popover: "auto" } as object)} className="media-playing" role="dialog" aria-label="Playing for the table" style={at ? { left: at.left, bottom: at.bottom } : undefined}>
        <b className="media-playing-head">Playing for the table</b>
        {music ? (
          <div className="media-playing-row" data-playing={music.id}>
            <Icon name="music" size={13} />
            <span>{prettyLeaf(music.id)}</span>
            <button type="button" className="media-btn" data-action="playing-pause" title={music.paused ? "Play the music on" : "Pause the music"} aria-label={music.paused ? `Resume ${prettyLeaf(music.id)}` : `Pause ${prettyLeaf(music.id)}`} onClick={() => session.soundCommand({ type: "music", action: music.paused ? "resume" : "pause" })}>
              <Icon name={music.paused ? "play" : "pause"} size={12} />
            </button>
            <button type="button" className="media-btn" data-action="playing-stop" title="Stop the music; the rest plays on" aria-label={`Stop ${prettyLeaf(music.id)}`} onClick={() => session.soundCommand({ type: "music", action: "stop" })}>
              <span className="media-stop-square" aria-hidden="true" />
            </button>
          </div>
        ) : lastMusic ? (
          <div className="media-playing-row stopped" data-playing={lastMusic.id}>
            <Icon name="music" size={13} />
            <span>{prettyLeaf(lastMusic.id)}</span>
            <button type="button" className="media-btn" data-action="playing-music-again" title="Play the music again" aria-label={`Play ${prettyLeaf(lastMusic.id)} again`} onClick={() => session.soundCommand({ type: "music", action: "play" })}>
              <Icon name="play" size={12} />
            </button>
          </div>
        ) : null}
        {loops.map((item) => (
          <div key={item.id} className="media-playing-row" data-playing={item.id}>
            <Icon name="sound" size={13} />
            <span>{ambienceName(item.id)}</span>
            <button type="button" className="media-btn" data-action="playing-stop" title="Stop this loop; the rest plays on" aria-label={`Stop ${ambienceName(item.id)}`} onClick={() => session.soundCommand({ type: "ambience", action: "remove", id: item.id })}>
              <span className="media-stop-square" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </>
  );
}

function PlayerContextMenu({
  menu,
  docked,
  session,
  onClose,
}: {
  menu: { x: number; y: number } | null;
  docked: boolean;
  session: Session;
  onClose: () => void;
}) {
  const windows = useWindows();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const element = ref.current;
    showPopoverSafe(element);
    const away = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      if (event.target instanceof Element && event.target.closest(".media-player-menu")) return;
      onClose();
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", away);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", away);
    };
  }, [menu, onClose]);
  if (!menu) return null;
  return (
    <div ref={ref} {...({ popover: "manual" } as object)} className="quick-slot-menu media-player-menu tray-menu" role="menu" aria-label="Media player menu" style={{ left: menu.x, top: menu.y }}>
      <span className="quick-slot-menu-head">Media player</span>
      {docked ? (
        <button
          type="button"
          role="menuitem"
          data-media-action="float"
          onClick={() => {
            onClose();
            mediaPlayerStore.update({ docked: false, x: Math.max(12, menu.x - 120), y: Math.max(12, menu.y - 60) });
          }}
        >
          Float on table
        </button>
      ) : (
        <button
          type="button"
          role="menuitem"
          data-media-action="dock"
          onClick={() => {
            onClose();
            mediaPlayerStore.update({ docked: true });
          }}
        >
          Dock to Quick Slots
        </button>
      )}
      <button
        type="button"
        role="menuitem"
        data-media-action="open-sound"
        onClick={() => {
          onClose();
          windows.open("sound", "Sound");
        }}
      >
        Open Sound Sets
      </button>
      <button
        type="button"
        role="menuitem"
        className="danger"
        data-media-action="stop-all"
        onClick={() => {
          onClose();
          session.soundCommand({ type: "sound-stop" });
          session.soundCommand({ type: "ambience", action: "clear" });
          session.soundCommand({ type: "music", action: "stop" });
        }}
      >
        Stop all sounds
      </button>
      <button
        type="button"
        role="menuitem"
        data-media-action="hide"
        onClick={() => {
          onClose();
          mediaPlayerStore.update({ hidden: true });
        }}
      >
        Hide media player
      </button>
    </div>
  );
}

// Compact mute & volume pill for Players (docked inside Quick Slots so they can mute/adjust table audio in 1 click).
function PlayerAudioPill() {
  const volumes = useSyncExternalStore(sound.subscribe, sound.volumes);
  const windows = useWindows();
  const muted = Boolean(volumes.muted);
  return (
    <div className="media-player docked player-audio-pill" data-player-audio="1">
      <button
        type="button"
        className={`media-btn${muted ? " on" : ""}`}
        aria-label={muted ? "Unmute table audio" : "Mute table audio"}
        title={muted ? "Unmute table audio" : "Mute table audio"}
        onClick={() => sound.setVolumes({ muted: !muted })}
      >
        <Icon name={muted ? "mute" : "sound"} size={14} />
      </button>
      <input
        type="range"
        min={0}
        max={100}
        value={Math.round((volumes.master ?? 0.8) * 100)}
        aria-label="Master volume"
        title={`Master volume (${Math.round((volumes.master ?? 0.8) * 100)}%)`}
        className="media-vol-slider"
        onChange={(event) => sound.setVolumes({ master: Number(event.target.value) / 100, muted: false })}
      />
      <button
        type="button"
        className="media-btn"
        aria-label="Audio & volume settings"
        title="Open Audio & Volume sliders"
        onClick={() => windows.toggle("sound", "Audio & Volume", undefined, "library")}
      >
        <Icon name="music" size={13} />
      </button>
    </div>
  );
}

// Rendered inside the Quick Slots bar when docked.
export function MediaPlayerDocked({ session, upright }: { session: Session; upright: boolean }) {
  const state = useSyncExternalStore(mediaPlayerStore.subscribe, mediaPlayerStore.layout);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  if (session.role !== "dm") return <PlayerAudioPill />;
  if (state.hidden || !state.docked) return null;

  const grabToUndock = (event: React.PointerEvent) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const startX = cssX(event.clientX);
    const startY = cssY(event.clientY);
    const desktop = rootRef.current?.closest(".desktop") as HTMLElement | null;
    const parentBox = cssRect(desktop) ?? { left: 0, top: 0 };
    const box = cssRect(rootRef.current);
    const offsetX = box ? startX - box.left : 20;
    const offsetY = box ? startY - box.top : 16;
    let detached = false;

    const move = (next: PointerEvent) => {
      const cx = cssX(next.clientX);
      const cy = cssY(next.clientY);
      if (!detached && Math.hypot(cx - startX, cy - startY) < 10) return;
      detached = true;
      const x = Math.max(0, cx - parentBox.left - offsetX);
      const y = Math.max(0, cy - parentBox.top - offsetY);
      mediaPlayerStore.update({ docked: false, x, y });
      mediaPlayerStore.setDockHover(nearQuickSlots(cx, cy));
    };
    const up = (next: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (detached) {
        const cx = cssX(next.clientX);
        const cy = cssY(next.clientY);
        if (nearQuickSlots(cx, cy)) mediaPlayerStore.update({ docked: true });
        mediaPlayerStore.setDockHover(false);
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <div ref={rootRef} className={`media-player docked${upright ? " upright" : ""}`} data-media-player="docked" role="region" aria-label="Media player">
      <span className="media-player-divider" aria-hidden="true" />
      <PlayerInner
        session={session}
        docked
        upright={upright}
        onGripDown={grabToUndock}
        onGripDoubleClick={() => {
          const box = cssRect(rootRef.current);
          const desktop = rootRef.current?.closest(".desktop") as HTMLElement | null;
          const parentBox = cssRect(desktop) ?? { left: 0, top: 0 };
          const x = box ? Math.max(12, box.left - parentBox.left) : 24;
          const y = box ? Math.max(12, box.top - parentBox.top - 56) : 24;
          mediaPlayerStore.update({ docked: false, x, y });
        }}
        onGripContext={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setMenu({ x: cssX(event.clientX), y: cssY(event.clientY) });
        }}
      />
      <PlayerContextMenu menu={menu} docked session={session} onClose={() => setMenu(null)} />
    </div>
  );
}

// Rendered as a floating pill inside .desktop when undocked from Quick Slots.
export function MediaPlayerFloating({ session }: { session: Session }) {
  const state = useSyncExternalStore(mediaPlayerStore.subscribe, mediaPlayerStore.layout);
  const snapTarget = useSyncExternalStore(mediaPlayerStore.subscribe, mediaPlayerStore.dockHover);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  const clamp = (x: number, y: number) => {
    const parent = ref.current?.offsetParent as HTMLElement | null;
    const width = ref.current?.offsetWidth ?? 260;
    const height = ref.current?.offsetHeight ?? 44;
    if (!parent) return { x: Math.max(0, x), y: Math.max(0, y) };
    return { x: Math.max(0, Math.min(parent.clientWidth - width, x)), y: Math.max(0, Math.min(parent.clientHeight - height, y)) };
  };

  useEffect(() => {
    if (state.docked || state.hidden) return;
    const refit = () => {
      const clamped = clamp(state.x, state.y);
      if (clamped.x !== state.x || clamped.y !== state.y) mediaPlayerStore.update(clamped);
    };
    refit();
    window.addEventListener("resize", refit);
    return () => window.removeEventListener("resize", refit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.docked, state.hidden]);

  if (session.role !== "dm" || state.hidden || state.docked) return null;

  const grab = (event: React.PointerEvent) => {
    const element = ref.current;
    if (!element || event.button !== 0) return;
    event.preventDefault();
    const box = cssRect(element);
    const parent = cssRect(element.offsetParent) ?? { left: 0, top: 0 };
    const startX = cssX(event.clientX);
    const startY = cssY(event.clientY);
    const startLeft = box.left - parent.left;
    const startTop = box.top - parent.top;
    let willDock = false;

    const move = (next: PointerEvent) => {
      const cx = cssX(next.clientX);
      const cy = cssY(next.clientY);
      const pos = clamp(startLeft + cx - startX, startTop + cy - startY);
      mediaPlayerStore.update({ x: pos.x, y: pos.y });
      const liveBox = cssRect(ref.current);
      willDock = nearQuickSlots(cx, cy, liveBox);
      mediaPlayerStore.setDockHover(willDock);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      mediaPlayerStore.setDockHover(false);
      if (willDock) mediaPlayerStore.update({ docked: true });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <div
      ref={ref}
      className={`media-player floating${snapTarget ? " snap-dock" : ""}`}
      data-media-player="floating"
      role="region"
      aria-label="Floating media player"
      style={{ left: state.x, top: state.y }}
    >
      <PlayerInner
        session={session}
        docked={false}
        onGripDown={grab}
        onGripDoubleClick={() => mediaPlayerStore.update({ docked: true })}
        onGripContext={(event) => {
          event.preventDefault();
          setMenu({ x: cssX(event.clientX), y: cssY(event.clientY) });
        }}
      />
      <PlayerContextMenu menu={menu} docked={false} session={session} onClose={() => setMenu(null)} />
    </div>
  );
}
