import { useState, type ReactNode } from "react";
import type { QuickSlot } from "../../session/useSession";
import { hasLink, linkFrom } from "../../ui/linkDrag";

// --- Drop places -----------------------------------------------------------------
export function DropZone({ accepts, onLink, children, label }: { accepts: (link: QuickSlot) => boolean; onLink: (link: QuickSlot) => void; children: ReactNode; label: string }) {
  const [over, setOver] = useState(false);
  return (
    <div
      className={over ? "record-drop dropping" : "record-drop"}
      data-record-drop={label}
      onDragOver={(event) => {
        if (!hasLink(event)) return;
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        setOver(false);
        const link = linkFrom(event);
        if (!link || !accepts(link)) return;
        event.preventDefault();
        onLink(link);
      }}
    >
      {children}
    </div>
  );
}
export const linkRecord = (link: QuickSlot) => (link.kind === "record" || link.kind === "sheet" || link.kind === "note" ? link.record : "");
