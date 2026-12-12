import { useEffect, useSyncExternalStore } from "react";
import type { Session, TableRecord } from "../../session/useSession";
import { useWindows } from "../../ui/Windows";
import { useContextMenu, type MenuItem } from "../reader/useContextMenu";

// --- Copies, deleting, undo -----------------------------------------------------

// A record deleted a moment ago, its Undo shown at the bottom of the desktop.
const undo = (() => {
  let last: { record: TableRecord; at: number } | null = null;
  const listeners = new Set<() => void>();
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    get: () => last,
    set(value: typeof last) {
      last = value;
      for (const listener of listeners) listener();
    },
  };
})();

// Records to open with their lock open (one just made with New or Duplicate).
export const openUnlocked = new Set<string>();

export function useRecordActions(session: Session) {
  const windows = useWindows();
  const open = (id: string, name: string) => {
    openUnlocked.add(id);
    windows.open("record", name, id);
  };
  const duplicate = async (record: TableRecord) => {
    const made = await session.content<TableRecord>("record-copy", { id: record.id });
    open(made.id, made.name);
    return made;
  };
  // A book's record (read from its page, or an active book's) as the campaign's own.
  // unlock: FG's lock on a book's record: the campaign's copy is made and opens with its lock open.
  const copyToCampaign = async (record: TableRecord, book?: string, { unlock = false }: { unlock?: boolean } = {}) => {
    const path = typeof record.data.fgPath === "string" ? record.data.fgPath : "";
    const made = await session.content<TableRecord>("record-copy", session.records[record.id] ? { id: record.id, name: record.name } : { book, path });
    // Unlocked: the campaign's copy opens with its lock open, to change at once.
    if (unlock) openUnlocked.add(made.id);
    open(made.id, made.name);
    return made;
  };
  const remove = async (record: TableRecord) => {
    await session.op({ op: "delete", id: record.id });
    windows.close(`record:${record.id}`);
    undo.set({ record, at: Date.now() });
  };
  // FG's Revert: a book's record as its book has it, the GM's changes dropped.
  const revert = (record: TableRecord) => session.content<TableRecord>("record-revert", { id: record.id });
  const items = (record: TableRecord): MenuItem[] => [
    { label: "Open", icon: "open", run: () => windows.open("record", record.name, record.id) },
    ...(record.source ? [{ label: "Copy to campaign", icon: "import", run: () => void copyToCampaign(record) }] : [{ label: "Duplicate", icon: "plus", run: () => void duplicate(record) }]),
    ...(record.source && typeof record.data.fgPath === "string" ? [{ label: "Revert to the book's", icon: "undo", run: () => void revert(record) }] : []),
    ...(record.source ? [] : [{ label: "Delete", icon: "trash", run: () => void remove(record) }]),
  ];
  return { open, duplicate, copyToCampaign, revert, remove, items };
}

// The Undo for the last delete, for a few seconds (the GM's desktop).
export function UndoToast({ session }: { session: Session }) {
  const last = useSyncExternalStore(undo.subscribe, undo.get);
  useEffect(() => {
    if (!last) return;
    const timer = setTimeout(() => undo.set(null), 8000);
    return () => clearTimeout(timer);
  }, [last]);
  if (!last) return null;
  const { record } = last;
  return (
    <div className="undo-toast" role="status" data-undo={record.id}>
      <span>{record.name} deleted.</span>
      <button
        type="button"
        data-action="record-undo"
        onClick={() => {
          undo.set(null);
          void session.op({ op: "create", input: { id: record.id, type: record.type, name: record.name, owner: record.owner, visibility: record.visibility, data: record.data, ...(record.source ? { source: record.source } : {}) } as never });
        }}
      >
        Undo
      </button>
    </div>
  );
}

// A row's right-click menu (FG's: Duplicate, Delete; a book's record, Copy to campaign).
export function useRecordMenu(session: Session) {
  const actions = useRecordActions(session);
  const menu = useContextMenu();
  return { element: menu.element, show: (event: React.MouseEvent, record: TableRecord) => menu.show(event, actions.items(record)), actions };
}
