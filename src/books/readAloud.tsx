import { useEffect, useSyncExternalStore, type RefObject } from "react";
import { Icon } from "../ui/icons";

// FG's read-aloud boxes: an adventure's boxed text (<frame> inside a story or
// book page, rendered as <blockquote>) or Maelstrom's own Story Editor read-aloud
// block frames ("boxed" / "sea"). FG Reference Manual block frames (text1..text5,
// sidebar, blue, green, brown, grey...) are decorative page frames, never
// read-aloud boxes — only the <frame> paragraphs inside them are read aloud.
type Send = (text: string, title?: string) => void;
let sender: Send | null = null;
const listeners = new Set<() => void>();
export const readAloud = {
  register(send: Send | null) {
    sender = send;
    listeners.forEach((listener) => listener());
  },
  send(text: string, title?: string) {
    const words = text.replace(/\s+\n/g, "\n").replace(/[ \t]+/g, " ").trim();
    if (words) sender?.(words, title);
  },
};
const useCanRead = () => useSyncExternalStore((listener) => (listeners.add(listener), () => listeners.delete(listener)), () => sender !== null);
// Only explicit read-aloud block frames (Maelstrom's Story Editor) get a
// block-level read-aloud button; FG page frames like text2/text3/text4/text5
// are decorative paper backgrounds whose inner <blockquote> (<frame>) boxes
// get individual read-aloud buttons via useReadAloudFrames.
export const READ_FRAMES = new Set(["boxed", "sea"]);

export function ReadAloudButton({ text, title }: { text: () => string; title?: string }) {
  const can = useCanRead();
  if (!can) return null;
  return (
    <button type="button" className="read-aloud-button" data-action="read-aloud" title="Read aloud: to chat, and over the map for everyone" aria-label="Read aloud" onClick={() => readAloud.send(text(), title)}>
      <Icon name="chat" size={14} />
    </button>
  );
}

// Boxed text inside HTML drawn as it is (a book page's or a story's): each
// <blockquote> (FG's <frame>) gets the button.
export function useReadAloudFrames(ref: RefObject<HTMLElement | null>, deps: unknown[], title?: string) {
  const can = useCanRead();
  useEffect(() => {
    const root = ref.current;
    if (!root || !can) return;
    const added: HTMLElement[] = [];
    const mark = () => root.querySelectorAll("blockquote").forEach((frame) => {
      if (frame.querySelector(":scope > .read-aloud-button")) return;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "read-aloud-button";
      button.dataset.action = "read-aloud";
      button.title = "Read aloud: to chat, and over the map for everyone";
      button.setAttribute("aria-label", "Read aloud");
      button.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M4 5h16v11H9l-5 4Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
      button.addEventListener("click", () => {
        const speakerEl = frame.querySelector(":scope > .frame-speaker") as HTMLElement | null;
        const speaker = speakerEl?.innerText?.trim();
        if (speakerEl) {
          const clone = frame.cloneNode(true) as HTMLElement;
          clone.querySelectorAll(":scope > .read-aloud-button, :scope > .frame-speaker").forEach((el) => el.remove());
          readAloud.send(clone.textContent ?? (frame as HTMLElement).innerText, speaker || title);
        } else {
          readAloud.send((frame as HTMLElement).innerText, title);
        }
      });
      frame.classList.add("read-aloud-frame");
      frame.prepend(button);
      added.push(button);
    });
    mark();
    // A book's page arrives after it is opened (its text is fetched, a long section drawn in parts): each box gets
    // its button as it appears, not only those there when the window first drew.
    const watcher = new MutationObserver(() => mark());
    watcher.observe(root, { childList: true, subtree: true });
    return () => {
      watcher.disconnect();
      added.forEach((button) => button.remove());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [can, ...deps]);
}
