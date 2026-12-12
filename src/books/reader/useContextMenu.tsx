import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../../ui/icons";

// A right-click menu, in whichever window was clicked (a popped-out one too).
export type MenuItem = { label: string; run: () => void; icon?: string };
export function useContextMenu() {
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[]; doc: Document } | null>(null);
  useEffect(() => {
    if (!menu) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      if (event.type === "pointerdown" && (event.target as HTMLElement | null)?.closest?.(".context-menu")) return;
      setMenu(null);
    };
    menu.doc.addEventListener("pointerdown", close, true);
    menu.doc.addEventListener("keydown", close, true);
    return () => {
      menu.doc.removeEventListener("pointerdown", close, true);
      menu.doc.removeEventListener("keydown", close, true);
    };
  }, [menu]);
  return {
    show(event: React.MouseEvent, items: MenuItem[]) {
      event.preventDefault();
      event.stopPropagation();
      const doc = (event.currentTarget as HTMLElement).ownerDocument;
      const view = doc.defaultView ?? window;
      setMenu({ x: Math.min(event.clientX, view.innerWidth - 220), y: Math.min(event.clientY, view.innerHeight - items.length * 34 - 12), items, doc });
    },
    element: menu
      ? createPortal(
          <div className="context-menu" role="menu" style={{ left: menu.x, top: menu.y }}>
            {menu.items.map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                data-menu={item.label}
                onClick={() => {
                  setMenu(null);
                  item.run();
                }}
              >
                {item.icon ? <Icon name={item.icon} size={14} /> : <span className="context-menu-gap" />} {item.label}
              </button>
            ))}
          </div>,
          menu.doc.body,
        )
      : null,
  };
}
