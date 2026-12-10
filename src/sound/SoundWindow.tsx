import { useEffect, useId, useMemo, useState, useSyncExternalStore } from "react";
import type { Session, SoundItem, SoundLibrary, SoundTrigger } from "../session/useSession";
import { Icon } from "../ui/icons";
import { SettingsSection, Toggle } from "../ui/SettingsParts";
import { KINDS, sound, type SoundKind } from "./soundEngine";
import { diceStore } from "../dice/diceStore";
import { mediaPlayerStore } from "./MediaPlayer";
import { GM } from "../ui/gmTitle";
import { PackMaker } from "./PackMaker";

// The Sound window (Syrinscape's, inside Kraken): the GM's one-shots, sound
// effects, ambience loops and music, all from the GM's own sounds and played
// to every seat; the chat's sound triggers; and each seat's own volumes.

type Tab = SoundKind | "triggers" | "packs" | "pack" | "volume";
const TABS: { id: Tab; name: string; gm: boolean }[] = [
  { id: "oneshots", name: "Voices", gm: true },
  { id: "sfx", name: "Sound effects", gm: true },
  { id: "ambience", name: "Ambience", gm: true },
  { id: "music", name: "Music", gm: true },
  { id: "triggers", name: "Chat triggers", gm: true },
  { id: "packs", name: "Packs", gm: true },
  { id: "pack", name: "Make a pack", gm: true },
  { id: "volume", name: "Volume & Options", gm: false },
];

export function VolumePanel() {
  const volumes = useSyncExternalStore(sound.subscribe, sound.volumes);
  const alerts = useSyncExternalStore(diceStore.subscribe, diceStore.settings);
  const row = (key: "master" | SoundKind, name: string) => (
    <label key={key} className="sound-volume">
      <span>{name}</span>
      <input type="range" min={0} max={1} step={0.05} value={volumes[key]} aria-label={`${name} volume`} onChange={(event) => sound.setVolumes({ [key]: Number(event.target.value) })} />
      <b>{Math.round(volumes[key] * 100)}%</b>
    </label>
  );
  return (
    <div className="sound-volumes">
      <SettingsSection title="Your volumes" note="These are yours: every player sets their own.">
        {row("master", "Everything")}
        {KINDS.map((kind) => row(kind.id, kind.name))}
        <Toggle label="Mute this screen" hint="No sound here at all; the table still hears theirs." checked={volumes.muted} onChange={(muted) => sound.setVolumes({ muted })} />
      </SettingsSection>
      <SettingsSection title="Alert chimes" note="Personal notification sounds on this screen.">
        <Toggle label="Chime on your turn" hint="A soft chime when your turn comes round in combat." setting="turn-sound" checked={alerts.turnSound !== false} onChange={(on) => diceStore.update({ turnSound: on })} />
        <Toggle label="Chime on a whisper" hint="A soft chime when someone whispers to you." setting="whisper-sound" checked={alerts.whisperSound !== false} onChange={(on) => diceStore.update({ whisperSound: on })} />
      </SettingsSection>
    </div>
  );
}

const leaf = (group: string) => group.split("/").pop() || group;

// The folders of a kind as a tree: Weapons > Sword > Hit. A folder with
// sounds of its own (a group) plays one of them at random; opened, it lists
// each sound, to hear (on this screen only) or play for the table.
type FolderNode = { name: string; path: string; count: number; group: boolean; children: FolderNode[] };
function folderTree(groups: { id: string; count: number }[]): FolderNode[] {
  const root: FolderNode = { name: "", path: "", count: 0, group: false, children: [] };
  for (const group of groups) {
    const [kind, ...parts] = group.id.split("/");
    let at = root;
    parts.forEach((part, index) => {
      const path = [kind, ...parts.slice(0, index + 1)].join("/");
      let next = at.children.find((child) => child.path === path);
      if (!next) {
        next = { name: part, path, count: 0, group: false, children: [] };
        at.children.push(next);
      }
      next.count += group.count;
      if (index === parts.length - 1) next.group = true;
      at = next;
    });
  }
  return root.children;
}
// A sound or folder dragged out of the window (into a book's story, or onto
// one of its sound links).
export const SOUND_DRAG = "text/kraken-sound";
function soundDrag(ref: { sound: string; kind: string; label: string }) {
  return {
    draggable: true,
    title: "Drag into a book to keep it in the story",
    onDragStart: (event: React.DragEvent) => {
      event.dataTransfer.setData(SOUND_DRAG, JSON.stringify(ref));
      // The same link as everything else, for a quick slot or a note.
      event.dataTransfer.setData("text/kraken-slot", JSON.stringify({ kind: "sound", sound: ref.sound, soundKind: ref.kind, label: ref.label }));
      event.dataTransfer.effectAllowed = "copy";
    },
  };
}

// A play button that is a stop button while its sound (or any sound in its
// folder) plays on this screen. scope: "local" for the GM's own preview ▶,
// "table" for the table's ambience/music/effect buttons.
function PlayToggle({
  id,
  scope = "any",
  className,
  label,
  title,
  onPlay,
  onStop,
  data,
  children,
}: {
  id: string;
  scope?: "local" | "table" | "any";
  className: string;
  label: string;
  title: string;
  onPlay: () => void;
  onStop: () => void;
  data: Record<string, string>;
  children: React.ReactNode;
}) {
  useSyncExternalStore(sound.subscribe, sound.playingNow);
  const on = scope === "local" ? sound.isPlayingLocal(id) : scope === "table" ? sound.isPlayingTable(id) : sound.isPlaying(id);
  return (
    <button type="button" className={on ? `${className} playing` : className} title={on ? "Stop it" : title} aria-label={on ? `Stop ${label}` : label} aria-pressed={on} onClick={on ? onStop : onPlay} {...data}>
      {on ? "\u25a0" : children}
    </button>
  );
}

// "weapons sword hit 2" is the folder's #2; for voices, also split "(Female)" / "(Male)" or trailing take number so it isn't shown twice.
const variant = (name: string) => /(\d+)$/.exec(name)?.[1];
function voiceDisplay(name: string, kind: SoundKind): { badge: string | null; text: string } {
  if (kind === "oneshots") {
    const gender = /\s*\((Female|Male)\)$/i.exec(name);
    if (gender) return { badge: gender[1], text: name.slice(0, gender.index).trim() };
    const take = /\s+(\d+)$/.exec(name);
    if (take) return { badge: `#${take[1]}`, text: name.slice(0, take.index).trim() };
    return { badge: null, text: name };
  }
  const num = variant(name);
  return { badge: num ? `#${num}` : null, text: name };
}

function Folder({
  node,
  kind,
  depth,
  isOpen,
  toggle,
  inGroup,
  loop,
  play,
  stop,
}: {
  node: FolderNode;
  kind: SoundKind;
  depth: number;
  isOpen: (path: string) => boolean;
  toggle: (path: string) => void;
  inGroup: (group: string) => SoundItem[];
  loop: (id: string) => boolean;
  play: (id: string) => void;
  stop: (id: string) => void;
}) {
  const open = isOpen(node.path);
  const files = node.group && open ? inGroup(node.path) : [];
  return (
    <div className={open ? "sound-group open" : "sound-group"} role="treeitem" aria-expanded={open} style={{ marginLeft: depth ? 14 : 0 }}>
      <div className="sound-group-row" {...(node.group ? soundDrag({ sound: node.path, kind, label: node.name }) : {})}>
        <button type="button" className="sound-twisty" aria-label={`${open ? "Close" : "Open"} ${node.name}`} data-folder={node.path} onClick={() => toggle(node.path)}>
          {open ? "▾" : "▸"}
        </button>
        {node.group ? (
          <PlayToggle
            id={node.path}
            scope={kind === "ambience" || kind === "music" ? "table" : "any"}
            className="sound-play"
            title={kind === "ambience" ? "Play this loop for the table" : kind === "music" ? "Play this folder for the table, track after track" : "Play one of these, at random, for the table"}
            label={`Play ${node.path}`}
            data={{ "data-sound-group": node.path }}
            onPlay={() => play(node.path)}
            onStop={() => stop(node.path)}
          >
            <Icon name="sound" size={14} />
          </PlayToggle>
        ) : null}
        <button type="button" className="sound-group-name" onClick={() => toggle(node.path)}>
          {node.name}
          <small>
            {node.count} sound{node.count === 1 ? "" : "s"}
          </small>
        </button>
      </div>
      {files.length > 0 ? (
        <div className="sound-files">
          {files.map((item) => {
            const shown = voiceDisplay(item.name, kind);
            return (
              <div key={item.id} className={loop(item.id) ? "sound-file on" : "sound-file"} {...soundDrag({ sound: item.id, kind, label: item.name })}>
                <PlayToggle id={item.id} scope="local" className="sound-hear" title="Preview on your screen only (use Table or the folder speaker to play for everyone)" label={`Hear ${item.name}`} data={{ "data-hear": item.id }} onPlay={() => void sound.play(item.id, kind)} onStop={() => sound.stop(item.id)}>
                  {"\u25b6"}
                </PlayToggle>
                <span className="sound-file-name">
                  {shown.badge ? <b>{shown.badge}</b> : null} {shown.text}
                </span>
                <PlayToggle id={item.id} scope={kind === "ambience" || kind === "music" ? "table" : "any"} className="ghost" title="Play it for the table" label={`Play ${item.name} for the table`} data={{ "data-sound": item.id }} onPlay={() => play(item.id)} onStop={() => stop(item.id)}>
                  <Icon name="sound" size={12} /> Table
                </PlayToggle>
              </div>
            );
          })}
        </div>
      ) : null}
      {open ? node.children.map((child) => <Folder key={child.path} node={child} kind={kind} depth={depth + 1} isOpen={isOpen} toggle={toggle} inGroup={inGroup} loop={loop} play={play} stop={stop} />) : null}
    </div>
  );
}

function Browser({ session, kind, library, reload, refreshing }: { session: Session; kind: SoundKind; library: SoundLibrary; reload: (refresh?: boolean) => Promise<void> | void; refreshing: boolean }) {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const [folder, setFolder] = useState("");
  const scape = session.soundscape;
  const groups = useMemo(
    () => library.groups.filter((group) => group.id.startsWith(`${kind}/`) && (!search || group.id.toLowerCase().includes(search.toLowerCase()))),
    [library, kind, search],
  );
  const inGroup = (group: string): SoundItem[] => library.sounds.filter((item) => `${item.kind}/${item.group}` === group);
  const nodes = useMemo(() => folderTree(groups), [groups]);
  // While searching, every folder that matches is open.
  const isOpen = (path: string) => Boolean(search) || open.has(path);
  const toggle = (path: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  const loop = (id: string) => scape.ambience.some((item) => item.id === id);
  const play = (id: string) => {
    if (kind === "ambience") session.soundCommand({ type: "ambience", action: "add", id });
    else if (kind === "music") session.soundCommand({ type: "music", action: "play", id });
    else session.soundCommand({ type: "sound-play", id });
  };
  // Stop it for the table: a loop (or a folder's loops), the music, or an effect.
  const stop = (id: string) => {
    const under = (other: string) => other === id || other.startsWith(`${id}/`);
    if (kind === "ambience") for (const item of scape.ambience.filter((loop) => under(loop.id))) session.soundCommand({ type: "ambience", action: "remove", id: item.id });
    else if (kind === "music") session.soundCommand({ type: "music", action: "stop" });
    else session.soundCommand({ type: "sound-stop", id });
    sound.stop(id);
  };
  const add = async () => {
    await window.kraken?.pickSounds(kind, folder);
    reload();
  };
  return (
    <div className="sound-browser">
      {/* The two play buttons look alike: say which one the players hear. */}
      <p className="sound-how" data-sound-how>
        <span>
          <b>▶</b> beside a sound is a <b>preview</b>: only you hear it.
        </span>
        <span>
          For everyone, use <b className="sound-how-key"><Icon name="sound" size={12} /> Table</b> on a sound, or the <b className="sound-how-key"><Icon name="sound" size={12} /></b> beside a folder.
        </span>
      </p>
      {kind === "ambience" && scape.ambience.length > 0 ? (
        <div className="sound-now">
          <b>{scape.ambiencePaused ? "Paused" : "Playing now (looping)"}</b>
          {scape.ambience.map((item) => (
            <div key={item.id} className="sound-now-row">
              <span>{leaf(item.id.split("/").slice(1, -1).join("/") || item.id)}</span>
              <input type="range" min={0} max={1} step={0.05} value={item.volume} aria-label="Loop volume" onChange={(event) => session.soundCommand({ type: "ambience", action: "volume", id: item.id, volume: Number(event.target.value) })} />
              <button type="button" onClick={() => session.soundCommand({ type: "ambience", action: "remove", id: item.id })}>
                Stop
              </button>
            </div>
          ))}
          <div className="sound-now-actions">
            <button type="button" onClick={() => session.soundCommand({ type: "ambience", action: scape.ambiencePaused ? "resume" : "pause" })}>
              {scape.ambiencePaused ? "Resume" : "Pause"}
            </button>
            <button type="button" onClick={() => session.soundCommand({ type: "ambience", action: "clear" })}>
              Stop all
            </button>
          </div>
        </div>
      ) : null}
      {kind === "music" && scape.music ? (
        <div className="sound-now">
          <b>{scape.music.paused ? "Paused" : "Playing now (looping)"}</b>
          <div className="sound-now-row">
            <span>{leaf(scape.music.id.replace(/\.[^.]+$/, ""))}</span>
            <input type="range" min={0} max={1} step={0.05} value={scape.music.volume} aria-label="Music volume" onChange={(event) => session.soundCommand({ type: "music", action: "volume", volume: Number(event.target.value) })} />
            <button type="button" data-action="music-pause-resume" onClick={() => session.soundCommand({ type: "music", action: scape.music!.paused ? "resume" : "pause" })}>
              {scape.music.paused ? "Play" : "Pause"}
            </button>
            {scape.music.group ? (
              <>
                <button type="button" onClick={() => session.soundCommand({ type: "music", action: "next" })}>
                  Next
                </button>
                {/* The folder's playlist: in order or shuffled, and round again at its end or stop. */}
                <select aria-label="Playlist order" data-field="music-order" value={scape.music.order ?? "shuffle"} onChange={(event) => session.soundCommand({ type: "music", action: "playlist", order: event.target.value })}>
                  <option value="shuffle">Shuffle</option>
                  <option value="order">In order</option>
                </select>
                <label className="sound-repeat" title="When the last track ends, start the folder again (off: the music stops)">
                  <input type="checkbox" data-field="music-repeat" checked={scape.music.repeat !== false} onChange={(event) => session.soundCommand({ type: "music", action: "playlist", repeat: event.target.checked })} />
                  Repeat
                </label>
              </>
            ) : null}
            <button type="button" onClick={() => session.soundCommand({ type: "music", action: "stop" })}>
              Stop
            </button>
          </div>
        </div>
      ) : null}
      {session.role === "dm" && (kind === "ambience" || kind === "music") && session.map.sceneId ? (
        // A scene's own sound, as Syrinscape's moods per map in FG: started whenever the scene is opened.
        <div className="sound-scene" data-scene-sound={session.sceneSound.kept && session.sceneSound.sceneId === session.map.sceneId ? "kept" : "none"}>
          <span>
            {session.sceneSound.kept && session.sceneSound.sceneId === session.map.sceneId
              ? `This scene starts its own sound: ${[...session.sceneSound.kept.ambience.map((item) => leaf(item.id.split("/").slice(1, -1).join("/") || item.id)), session.sceneSound.kept.music ? leaf(session.sceneSound.kept.music.group ?? session.sceneSound.kept.music.id.replace(/\.[^.]+$/, "")) : ""].filter(Boolean).join(", ") || "silence"}.`
              : "This scene has no sound of its own."}
          </span>
          <button type="button" data-action="scene-sound-keep" title="Whenever this scene is opened, these loops and this music start" onClick={() => session.soundCommand({ type: "scene-sound", action: "keep" })}>
            Keep for this scene
          </button>
          {session.sceneSound.kept && session.sceneSound.sceneId === session.map.sceneId ? (
            <button type="button" className="ghost" onClick={() => session.soundCommand({ type: "scene-sound", action: "clear" })}>
              Forget
            </button>
          ) : null}
        </div>
      ) : null}
      <div className="sound-stops">
        <button
          type="button"
          className="sound-stop"
          data-action="stop-all-sounds"
          title="Stop every sound the table hears: sound effects, ambience loops and music"
          onClick={() => {
            session.soundCommand({ type: "sound-stop" });
            session.soundCommand({ type: "ambience", action: "clear" });
            session.soundCommand({ type: "music", action: "stop" });
          }}
        >
          Stop all sounds
        </button>
        <button type="button" className="sound-stop ghost" data-hear-stop onClick={() => sound.stopAll()}>
          Stop what I hear
        </button>
        {session.role === "dm" ? (
          <button
            type="button"
            className="sound-stop ghost"
            data-action="show-media-player"
            title="Show or undock the mini media player on the table"
            onClick={() => {
              const cur = mediaPlayerStore.layout();
              mediaPlayerStore.update({ hidden: false, docked: cur.hidden ? true : !cur.docked });
            }}
          >
            Mini player
          </button>
        ) : null}
      </div>
      <input type="search" placeholder="Search" aria-label="Search sounds" value={search} onChange={(event) => setSearch(event.target.value)} />
      <div className="sound-groups" role="tree">
        {groups.length === 0 ? <p className="hint">No {KINDS.find((item) => item.id === kind)?.name.toLowerCase()} yet.{kind === "oneshots" ? " Voices are spoken lines (Syrinscape's one-shots): a guard's \"Halt!\", an innkeeper's welcome." : ""}</p> : null}
        {nodes.map((node) => (
          <Folder key={node.path} node={node} kind={kind} depth={0} isOpen={isOpen} toggle={toggle} inGroup={inGroup} loop={loop} play={play} stop={stop} />
        ))}
      </div>
      <div className="sound-add">
        {window.kraken ? (
          <>
            <input placeholder="Folder (e.g. Doors/Creaky)" aria-label="Folder to add sounds to" value={folder} onChange={(event) => setFolder(event.target.value)} />
            <button type="button" onClick={() => void add()}>
              Add sounds…
            </button>
            <button type="button" className="ghost" onClick={() => void window.kraken?.openSoundFolder()}>
              Sounds folder
            </button>
          </>
        ) : null}
        <button type="button" className="ghost" data-action="sound-refresh" disabled={refreshing} title="Re-read your sounds and Sound Packs folders for newly added files" onClick={() => void reload(true)}>
          {refreshing ? "Refreshing…" : "Refresh"}
        </button>
      </div>
    </div>
  );
}

function Triggers({ session, library }: { session: Session; library: SoundLibrary }) {
  const [list, setList] = useState<SoundTrigger[]>(session.soundTriggers);
  const [search, setSearch] = useState("");
  const [note, setNote] = useState("");
  const [shownSounds, setShownSounds] = useState<string | null>(null);
  useEffect(() => setList(session.soundTriggers), [session.soundTriggers]);
  const soundsOf = (folder: string) => library.sounds.filter((one) => `${one.kind}/${one.group}` === folder || `${one.kind}/${one.group}`.startsWith(`${folder}/`));
  const count = (folder: string) => library.groups.filter((group) => group.id === folder || group.id.startsWith(`${folder}/`)).reduce((sum, group) => sum + group.count, 0);
  const save = (next: SoundTrigger[]) => {
    setList(next);
    session.soundCommand({ type: "sound-triggers", triggers: next });
  };
  const shown = list.filter((item) => !search || `${item.name} ${item.on} ${item.result} ${item.sound}`.toLowerCase().includes(search.toLowerCase()));
  return (
    <div className="sound-triggers">
      <p className="hint">An attack plays its weapon's swing, the damage roll its hit, a natural 20 its crit and a natural 1 its fumble. The first trigger that fits, and has sounds, plays for everyone who sees the line, as its result shows. ▶ plays a trigger's sound on your screen only.</p>
      <div className="sound-trigger-options">
        <label>
          {GM("The GM's hidden rolls")}
          <select value={session.options.soundHidden} onChange={(event) => session.setTableOptions({ soundHidden: event.target.value as "off" | "combat" | "all" })}>
            <option value="off">Silent</option>
            <option value="combat">Combat only</option>
            <option value="all">All</option>
          </select>
        </label>
        <label>
          Same sound again after
          <select value={session.options.soundRepeat} onChange={(event) => session.setTableOptions({ soundRepeat: Number(event.target.value) })}>
            {[0, 1, 3, 5, 10].map((seconds) => (
              <option key={seconds} value={seconds}>
                {seconds} s
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="sound-add">
        <input type="search" placeholder="Search triggers" aria-label="Search triggers" value={search} onChange={(event) => setSearch(event.target.value)} />
        <button type="button" onClick={() => session.soundCommand({ type: "sound-triggers", triggers: "default" })}>
          Maelstrom's triggers
        </button>
      </div>
      <AddTrigger
        onAdd={(rule) => {
          // First in the list: the defaults end in rules that fit any attack or damage, which would win over it.
          save([{ ...rule, id: `own-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, enabled: true }, ...list]);
          setNote(`${rule.name} added, first in the list.`);
        }}
      />
      {note ? <p className="hint sound-note">{note}</p> : null}
      {session.soundPackTriggers.length ? (
        <details className="sound-pack-triggers" data-pack-triggers open>
          <summary>From sound packs ({session.soundPackTriggers.length}), tried first</summary>
          <div className="sound-trigger-list">
            {session.soundPackTriggers.map((item) => (
              <label key={item.id} className={item.enabled ? "sound-trigger" : "sound-trigger off"} data-pack-trigger={item.id}>
                <input type="checkbox" checked={item.enabled} onChange={(event) => session.soundCommand({ type: "sound-triggers", pack: { id: item.id, enabled: event.target.checked } })} />
                <span className="sound-trigger-name">
                  <b>{item.name || item.sound}</b>
                  <small>
                    {item.pack} · {item.on} · {item.result}
                    {item.match ? ` · "${item.match.length > 40 ? `${item.match.slice(0, 40)}…` : item.match}"` : ""} · {item.sound}
                  </small>
                </span>
                {count(item.sound) ? null : <small className="none">no sounds yet</small>}
              </label>
            ))}
          </div>
        </details>
      ) : null}
      <div className="sound-trigger-list">
        {shown.map((item) => {
          const sounds = count(item.sound);
          return (
            <div key={item.id} className={item.enabled ? "sound-trigger" : "sound-trigger off"} data-trigger={item.id}>
              <input type="checkbox" checked={item.enabled} aria-label={`${item.name} on`} onChange={(event) => save(list.map((other) => (other.id === item.id ? { ...other, enabled: event.target.checked } : other)))} />
              <span className="sound-trigger-name">
                <b>{item.name}</b>
                <small>
                  {item.on} · {item.result}
                  {item.match ? ` · "${item.match.length > 40 ? `${item.match.slice(0, 40)}…` : item.match}"` : ""}
                </small>
              </span>
              <input className="sound-trigger-sound" value={item.sound} aria-label={`${item.name} sound`} onChange={(event) => setList(list.map((other) => (other.id === item.id ? { ...other, sound: event.target.value } : other)))} onBlur={() => save(list)} />
              {sounds ? (
                <button type="button" className="sound-count has" title="Show each sound, to hear them one by one" aria-expanded={shownSounds === item.id} data-trigger-sounds={item.id} onClick={() => setShownSounds(shownSounds === item.id ? null : item.id)}>
                  {shownSounds === item.id ? "▾" : "▸"} {sounds} sound{sounds === 1 ? "" : "s"}
                </button>
              ) : (
                <small className="none">no sounds yet</small>
              )}
              <PlayToggle
                id={item.sound}
                className="sound-play"
                title={sounds ? "Hear it (on your screen only)" : "No sounds in this folder yet"}
                label={`Hear ${item.name}`}
                data={{ "data-try": item.id }}
                onPlay={() => {
                  const found = soundsOf(item.sound);
                  if (found.length === 0) setNote(`${item.name}: no sounds in ${item.sound} yet.`);
                  else {
                    setNote("");
                    void sound.play(found[Math.floor(Math.random() * found.length)].id, item.sound.startsWith("oneshots/") ? "oneshots" : "sfx");
                  }
                }}
                onStop={() => sound.stop(item.sound)}
              >
                ▶
              </PlayToggle>
              {shownSounds === item.id ? (
                <div className="sound-files sound-trigger-files">
                  {soundsOf(item.sound).map((one) => (
                    <div key={one.id} className="sound-file">
                      <PlayToggle id={one.id} className="sound-hear" title="Hear it (on your screen only)" label={`Hear ${one.name}`} data={{ "data-hear": one.id }} onPlay={() => void sound.play(one.id, item.sound.startsWith("oneshots/") ? "oneshots" : "sfx")} onStop={() => sound.stop(one.id)}>
                        {"\u25b6"}
                      </PlayToggle>
                      <span className="sound-file-name">
                        {variant(one.name) ? <b>#{variant(one.name)}</b> : null} {one.group.split("/").slice(-1)[0]} <small>{one.id.split("/").pop()}</small>
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// The Chat triggers tab's Add: a rule of the GM's own (what the line is, the words it looks for, the result, the
// folder it plays). The same as kraken_sound triggers add.
const TRIGGER_ON = ["attack", "damage", "cast", "save", "heal", "init", "roll", "text"];
const TRIGGER_RESULTS = ["any", "crit", "fumble", "success", "failure"];
function AddTrigger({ onAdd }: { onAdd: (rule: Omit<SoundTrigger, "id" | "enabled">) => void }) {
  const id = useId();
  const [rule, setRule] = useState({ name: "", on: "attack", match: "", result: "any", sound: "" });
  const field = (key: keyof typeof rule) => ({ id: `${id}-${key}`, name: key, value: rule[key], onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setRule({ ...rule, [key]: event.target.value }) });
  return (
    <details className="sound-trigger-add" data-trigger-add>
      <summary>Add a trigger</summary>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const sound = rule.sound.trim().replace(/\/+$/, "");
          onAdd({ ...rule, name: rule.name.trim() || sound.split("/").pop() || "My trigger", match: rule.match.trim(), sound });
          setRule({ ...rule, name: "", match: "", sound: "" });
        }}
      >
        <label htmlFor={`${id}-name`}>Name</label>
        <input {...field("name")} placeholder="Raygun" maxLength={80} />
        <label htmlFor={`${id}-on`}>When</label>
        <select {...field("on")}>
          {TRIGGER_ON.map((on) => (
            <option key={on} value={on}>
              {on}
            </option>
          ))}
        </select>
        <label htmlFor={`${id}-match`}>Words (a regular expression; empty: any)</label>
        <input {...field("match")} placeholder="raygun|ray gun" maxLength={300} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        <label htmlFor={`${id}-result`}>Result</label>
        <select {...field("result")}>
          {TRIGGER_RESULTS.map((result) => (
            <option key={result} value={result}>
              {result}
            </option>
          ))}
        </select>
        <label htmlFor={`${id}-sound`}>Sound folder</label>
        <input {...field("sound")} placeholder="sfx/Weapons/Raygun/Hit" required pattern="(sfx|oneshots)/.+" maxLength={300} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        <button type="submit" data-action="trigger-add">
          <Icon name="plus" size={14} /> Add trigger
        </button>
      </form>
    </details>
  );
}

// The sound packs read: who made each, what is in it, how many triggers it carries, and its credits (its own
// CREDITS.txt, shown as plain text). The same as kraken_sound packs.
function Packs({ library, reload, refreshing }: { library: SoundLibrary; reload: (refresh?: boolean) => Promise<void> | void; refreshing: boolean }) {
  const packs = library.packs ?? [];
  return (
    <div className="sound-packs" data-sound-packs>
      <div className="sound-add">
        {window.kraken?.openKrakenFolder ? (
          <button type="button" className="ghost" data-action="sound-packs-folder" title="Open Documents/Maelstrom VTT/Sound Packs to drop .kpack sound packs into" onClick={() => void window.kraken?.openKrakenFolder?.("soundpacks")}>
            Sound packs folder
          </button>
        ) : null}
        <button type="button" className="ghost" data-action="sound-packs-refresh" disabled={refreshing} title="Re-read Documents/Maelstrom VTT/Sound Packs for newly added packs" onClick={() => void reload(true)}>
          {refreshing ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      {!packs.length ? <p className="hint">No sound packs yet: drop .kpack sound packs into Documents/Maelstrom VTT/Sound Packs, then click Refresh.</p> : null}
      {packs.map((pack) => (
        <section key={pack.file} className="sound-pack" data-sound-pack={pack.name ?? pack.file}>
          <h4>
            {pack.title || pack.name || pack.file.split(/[\\/]/).pop()}
            <small>
              {pack.sounds} sound{pack.sounds === 1 ? "" : "s"}
              {pack.triggers ? `, ${pack.triggers} trigger${pack.triggers === 1 ? "" : "s"}` : ""}
            </small>
          </h4>
          {pack.author ? <p className="hint">Made by {pack.author}</p> : null}
          {pack.blurb ? <p>{pack.blurb}</p> : null}
          {pack.credits ? (
            <details data-pack-credits>
              <summary>Credits</summary>
              <pre className="sound-pack-credits">{pack.credits}</pre>
            </details>
          ) : (
            <p className="hint">No credits file in this pack.</p>
          )}
        </section>
      ))}
    </div>
  );
}

export function SoundWindow({ session }: { session: Session }) {
  const gm = session.role === "dm";
  const [tab, setTab] = useState<Tab>(gm ? "oneshots" : "volume");
  const [library, setLibrary] = useState<SoundLibrary | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const reload = async (refresh = false) => {
    if (!gm) return;
    setRefreshing(true);
    try {
      setLibrary(await session.soundList(refresh));
    } catch {
      setLibrary({ sounds: [], groups: [], folder: "" });
    } finally {
      setRefreshing(false);
    }
  };
  useEffect(() => {
    void reload(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gm, session.contentAt]);
  const empty = library && library.sounds.length === 0;
  return (
    <div className="sound-window">
      <div className="sound-tabs" role="tablist">
        {TABS.filter((item) => gm || !item.gm).map((item) => (
          <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} className={tab === item.id ? "dice-chip on" : "dice-chip"} data-tab={item.id} onClick={() => setTab(item.id)}>
            {item.name}
          </button>
        ))}
      </div>
      {gm && empty && tab !== "volume" && tab !== "pack" && tab !== "packs" ? (
        <div className="sound-empty">
          <b>No sounds yet</b>
          <p>
            Download Maelstrom's optional Sound Packs (Music, Ambience, Sound Effects, and Chat Triggers) from the Start screen, drop any <code>.kpack</code> sound packs into <code>Documents/Maelstrom VTT/Sound Packs</code>, or add your own audio files below.
          </p>
        </div>
      ) : null}
      {tab === "volume" ? <VolumePanel /> : !library ? <p className="hint">Gathering sounds…</p> : tab === "triggers" ? <Triggers session={session} library={library} /> : tab === "packs" ? <Packs library={library} reload={reload} refreshing={refreshing} /> : tab === "pack" ? <PackMaker onMade={() => void reload(true)} /> : <Browser session={session} kind={tab} library={library} reload={reload} refreshing={refreshing} />}
    </div>
  );
}
