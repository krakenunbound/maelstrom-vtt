import { useSyncExternalStore } from "react";
import type { BookSoundRef, Session } from "../../session/useSession";
import { Icon } from "../../ui/icons";
import { sound } from "../../sound/soundEngine";
import { slotDrag } from "../../ui/linkDrag";

// Sounds in the story, as FG's: the book's own sound links (Syrinscape's in
// FG) play Kraken's sound of that kind and name, or the one the GM dropped on
// them; a sound dropped between paragraphs sits there, a play button.
export const SOUND_DRAG = "text/kraken-sound";
const STOP_WORDS = new Set(["ambience", "music", "sound", "sounds", "sfx", "the", "and", "of", "effect", "mood", "loop", "element"]);
export function matchSound(name: string, kind: string, groups: { id: string }[]) {
  const words = name.toLowerCase().split(/[^a-z]+/).filter((word) => word.length > 2 && !STOP_WORDS.has(word));
  let best = "";
  let score = 0;
  for (const group of groups) {
    if (!group.id.startsWith(`${kind}/`)) continue;
    const theirs = group.id.toLowerCase().split(/[^a-z]+/);
    const fit = words.filter((word) => theirs.some((other) => other === word || (other.length > 3 && (other.startsWith(word) || word.startsWith(other))))).length;
    if (fit > score) {
      score = fit;
      best = group.id;
    }
  }
  return best;
}
export function playForTable(session: Session, ref: BookSoundRef) {
  if (ref.kind === "ambience") session.soundCommand({ type: "ambience", action: "add", id: ref.sound });
  else if (ref.kind === "music") session.soundCommand({ type: "music", action: "play", id: ref.sound });
  else session.soundCommand({ type: "sound-play", id: ref.sound });
}
export function stopForTable(session: Session, ref: BookSoundRef) {
  if (ref.kind === "ambience") {
    for (const loop of session.soundscape.ambience.filter((item) => item.id === ref.sound || item.id.startsWith(`${ref.sound}/`))) session.soundCommand({ type: "ambience", action: "remove", id: loop.id });
  } else if (ref.kind === "music") session.soundCommand({ type: "music", action: "stop" });
  else session.soundCommand({ type: "sound-stop", id: ref.sound });
  sound.stop(ref.sound);
}
export function BookSound({ session, item, onRemove }: { session: Session; item: BookSoundRef & { id: string }; onRemove: () => void }) {
  useSyncExternalStore(sound.subscribe, sound.playingNow);
  const on = sound.isPlaying(item.sound);
  return (
    <span className={on ? "book-sound playing" : "book-sound"} data-book-sound={item.sound} {...slotDrag({ kind: "sound", sound: item.sound, soundKind: item.kind, label: item.label })}>
      <button type="button" className="book-sound-play" aria-label={on ? `Stop ${item.label}` : `Play ${item.label}`} aria-pressed={on} title={on ? "Stop it" : "Play it for the table"} onClick={() => (on ? stopForTable(session, item) : playForTable(session, item))}>
        {on ? "\u25a0" : "\u25b6"}
      </button>
      <Icon name={item.kind === "music" ? "music" : "sound"} size={13} />
      <span>{item.label}</span>
      <button type="button" className="book-sound-remove" aria-label={`Take ${item.label} out of the story`} title="Take it out of the story" onClick={onRemove}>
        ×
      </button>
    </span>
  );
}

export function ShareButton({ shared, onClick, what }: { shared: boolean; onClick: () => void; what: string }) {
  return (
    <button type="button" className={shared ? "share-button on" : "share-button"} aria-pressed={shared} title={shared ? `Shared with the players (click to stop sharing ${what})` : `Share ${what} with the players`} aria-label={shared ? `Stop sharing ${what}` : `Share ${what}`} data-share={what} onClick={onClick}>
      <Icon name="share" size={15} />
    </button>
  );
}
