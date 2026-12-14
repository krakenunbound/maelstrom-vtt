import { useEffect, useState } from "react";
import { Icon } from "./icons";

const GROUPS: { title: string; items: { keys: string[]; label: string }[] }[] = [
  {
    title: "Tabletop & Navigation",
    items: [
      { keys: ["Ctrl", "K"], label: "Quick Search records, books & windows" },
      { keys: ["Ctrl", "/"], label: "Toggle Keyboard Shortcuts reference (also ?)" },
      { keys: ["F1", "–", "F12"], label: "Trigger Quick Slots (use pager for pages 1–4)" },
      { keys: ["Esc"], label: "Close active search, popover, or menu" },
    ],
  },
  {
    title: "Battle Map & Tokens",
    items: [
      { keys: ["Arrows", "Numpad 1–9"], label: "Move selected token by one grid step" },
      { keys: ["Ctrl", "Click"], label: "Target / untarget token (also in Combat Tracker)" },
      { keys: ["V / M / P / D / T"], label: "Switch map tool: Pan, Measure, Ping, Draw, Template" },
      { keys: ["Q", "E"], label: "Rotate selected token ±45° (Shift: ±15°)" },
      { keys: ["Shift", "Wheel"], label: "Rotate selected token facing" },
      { keys: ["Ctrl", "Wheel"], label: "Scale token size (GM)" },
      { keys: ["Alt", "Wheel"], label: "Adjust token elevation" },
      { keys: ["Alt", "Ping"], label: "Send urgent Alert Ping" },
      { keys: ["H"], label: "Hide or reveal selected token (GM)" },
      { keys: ["Ctrl", "D"], label: "Duplicate selected token(s) with full state (GM)" },
      { keys: ["Delete"], label: "Remove selected token from map (GM)" },
      { keys: ["Ctrl", "Z"], label: "Undo last token move" },
      { keys: ["Ctrl", "A / C / V"], label: "Select all, copy & paste tokens over map (GM)" },
      { keys: ["+", "−"], label: "Zoom map in / out" },
      { keys: ["Space"], label: "Drop ruler waypoint while measuring" },
    ],
  },
  {
    title: "Chat & Dice",
    items: [
      { keys: ["Enter"], label: "Send chat message or /roll command" },
      { keys: ["Ctrl", "Enter"], label: "Whisper / GM-only roll shortcut" },
      { keys: ["↑", "↓"], label: "Cycle previous chat messages" },
      { keys: ["/help"], label: "List all slash commands in chat" },
    ],
  },
];

// Global Keyboard Shortcuts modal: triggered by Ctrl+/ or ? (outside text inputs) or Quick Search.
export function ShortcutsModal() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = Boolean(target && (target.closest("input, textarea, select") || target.isContentEditable));
      if ((event.ctrlKey || event.metaKey) && event.key === "/") {
        event.preventDefault();
        event.stopPropagation();
        setOpen((was) => !was);
      } else if (!typing && !event.ctrlKey && !event.metaKey && !event.altKey && event.key === "?") {
        event.preventDefault();
        event.stopPropagation();
        setOpen((was) => !was);
      } else if (event.key === "Escape" && open) {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
      }
    };
    const onTrigger = () => setOpen(true);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("kraken:shortcuts", onTrigger);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("kraken:shortcuts", onTrigger);
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="quick-search-backdrop" role="presentation" onPointerDown={() => setOpen(false)}>
      <div className="shortcuts-modal" role="dialog" aria-label="Keyboard shortcuts" data-shortcuts-modal onPointerDown={(event) => event.stopPropagation()}>
        <header className="shortcuts-head">
          <h2>Keyboard Shortcuts</h2>
          <button type="button" className="window-close" title="Close" aria-label="Close keyboard shortcuts" onClick={() => setOpen(false)}>
            <Icon name="close" size={16} />
          </button>
        </header>
        <div className="shortcuts-grid">
          {GROUPS.map((group) => (
            <section key={group.title} className="shortcuts-group">
              <h3>{group.title}</h3>
              <ul>
                {group.items.map((item) => (
                  <li key={item.label}>
                    <span>{item.label}</span>
                    <span className="shortcuts-keys">
                      {item.keys.map((key, idx) => (
                        <kbd key={`${key}-${idx}`}>{key}</kbd>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
