import { useEffect, useState } from "react";
import { DOOR_KINDS, WINDOW_KINDS } from "../../shared/map/doors.mjs";
import type { MapDoor, SoundItem, SoundLibrary } from "../session/useSession";
import { sound } from "../sound/soundEngine";
import { Icon } from "../ui/icons";

type Which = "open" | "close";

// The GM's right-click on a door at play: what it is made of, and its own
// sound for opening and for closing (a sound, or a folder to pick one from at
// random), over its kind's; a secret door is marked found or hidden here too.
export function DoorMenu({
  door,
  left,
  top,
  list,
  setDoor,
  setDefaultState,
  playtestMode = false,
  setKind,
  setSounds,
  setFound,
  onClose,
}: {
  door: MapDoor;
  left: number;
  top: number;
  list?: () => Promise<SoundLibrary>;
  setDoor?: (id: string, state?: number) => void;
  setDefaultState?: (id: string, state: number) => void;
  playtestMode?: boolean;
  setKind?: (id: string, kind: string) => void;
  setSounds?: (id: string, sounds: { open?: string; close?: string }) => void;
  setFound?: (id: string, on: boolean) => void;
  onClose: () => void;
}) {
  const [library, setLibrary] = useState<SoundItem[]>([]);
  useEffect(() => {
    let live = true;
    list?.()
      .then((found) => live && setLibrary(found.sounds.filter((item) => item.kind === "sfx" || item.kind === "oneshots")))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [list]);
  const groups = new Map<string, SoundItem[]>();
  for (const item of library) {
    const key = `${item.kind}/${item.group}`;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  // A folder plays one of its sounds at random; its preview plays one too.
  const hear = (id: string) => {
    const items = groups.get(id) ?? library.filter((item) => item.id === id);
    const one = items[Math.floor(Math.random() * items.length)];
    if (one) void sound.play(one.id, one.kind === "oneshots" ? "oneshots" : "sfx");
  };
  const picker = (which: Which, label: string) => {
    const value = door.doorSounds?.[which] ?? "";
    const known = !value || groups.has(value) || library.some((item) => item.id === value);
    return (
      <label className="token-menu-row">
        {label}
        <select aria-label={`${label}: this door's sound`} data-door-sound={which} value={value} onChange={(event) => setSounds?.(door.id, { [which]: event.target.value })}>
          <option value="">Its kind's sound</option>
          {!known ? <option value={value}>{value}</option> : null}
          {[...groups].map(([group, items]) => (
            <optgroup key={group} label={group}>
              <option value={group}>Any in this folder ({items.length})</option>
              {items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <button type="button" className="tool" aria-label={`Listen: ${label}`} title="Listen (you alone)" disabled={!value} onClick={() => hear(value)}>
          <Icon name="sound" size={14} />
        </button>
      </label>
    );
  };
  const isWindow = door.kind === "window";
  const locked = door.state === 2;
  return (
    <div className="token-menu door-menu" role="menu" data-door-menu={door.id} style={{ left, top }} onPointerDown={(event) => event.stopPropagation()}>
      <strong>{isWindow ? "Window" : "Door"}</strong>
      {setDoor ? (
        <button type="button" data-action="door-lock" onClick={() => setDoor(door.id, locked ? 0 : 2)}>
          {locked ? (isWindow ? "Unlock window" : "Unlock door") : isWindow ? "Lock window" : "Lock door"}
        </button>
      ) : null}
      <label className="token-menu-row">
        {isWindow ? "Style" : "Made of"}
        <select aria-label={isWindow ? "Window style" : "What the door is made of"} data-door-menu-kind value={door.doorKind ?? ""} onChange={(event) => setKind?.(door.id, event.target.value)}>
          <option value="">Plain</option>
          {(isWindow ? WINDOW_KINDS : DOOR_KINDS).map((item) => (
            <option key={item.kind} value={item.kind}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      {picker("open", "Opens")}
      {picker("close", "Closes")}
      {door.secret && setFound ? (
        <button type="button" onClick={() => setFound(door.id, !door.found)}>
          {door.found ? "Hide it from the players again" : "Found: let the players see it"}
        </button>
      ) : null}
      {playtestMode && setDefaultState ? (
        <label className="token-menu-row" title="Module Playtest Mode: change how this door starts in the source book (separate from opening it during play)">
          Starting state
          <select
            aria-label="Door starting state (Book Fix)"
            data-door-default-state
            value={door.defaultState ?? 0}
            onChange={(event) => setDefaultState(door.id, Number(event.target.value))}
          >
            <option value={0}>Starts Closed</option>
            <option value={1}>Starts Open</option>
            <option value={2}>Starts Locked</option>
          </select>
        </label>
      ) : null}
      <button type="button" onClick={onClose}>
        Done
      </button>
    </div>
  );
}
