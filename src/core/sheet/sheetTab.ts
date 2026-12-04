// A sheet asked to show one of its tabs (the token ring's "Act on it": the character's combat tab), by record.
// Engine-wide: any game's sheet takes it when it has a tab of that id, and stays where it is when it has none.
// Kept for a sheet not open yet (it opens on that tab), and sent to one already open.
export const SHEET_TAB_EVENT = "kraken-sheet-tab";
const waiting = new Map<string, string>();

export function showSheetTab(recordId: string, tab: string) {
  waiting.set(recordId, tab);
  window.dispatchEvent(new CustomEvent(SHEET_TAB_EVENT, { detail: { recordId, tab } }));
}

// The tab asked for this record, once (a sheet opening reads it as its first tab).
export function takeSheetTab(recordId: string): string | null {
  const tab = waiting.get(recordId) ?? null;
  waiting.delete(recordId);
  return tab;
}
