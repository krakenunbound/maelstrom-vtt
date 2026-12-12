// Cards, Supplies and drops all spend from the same inventory row. Keep one
// request in flight per row and ask for its outcome on rejoin. Never replay it.
type Message = Record<string, unknown>;
type Use = { receipt: string; label: string };
export const itemKey = (id: string, item: string) => JSON.stringify([id, item]);

export function createItemUses(
  changed: (keys: ReadonlySet<string>) => void,
  report: (text: string) => void,
) {
  const pending = new Map<string, Use>();
  let interrupted: Use[] = [];

  async function send(id: string, item: string, label: string, submit: (receipt: string) => Promise<Message>) {
    const key = itemKey(id, item);
    if (pending.has(key)) {
      const text = "Still waiting for the table to confirm that item.";
      report(text);
      throw new Error(text);
    }
    // Works on local http:// LAN tables as well as secure origins.
    const receipt = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, "0")).join("");
    const use = { receipt, label };
    pending.set(key, use);
    changed(new Set(pending.keys()));
    try {
      return await submit(receipt);
    } catch (error) {
      // The socket closing rejects every request. A dropped use gets a
      // separate, more accurate message after the seat is restored.
      if (pending.get(key) === use) report(error instanceof Error ? error.message : "Could not use that item.");
      throw error;
    } finally {
      if (pending.get(key) === use) {
        pending.delete(key);
        changed(new Set(pending.keys()));
      }
    }
  }

  function clear(dropped = false) {
    interrupted = dropped ? [...pending.values()] : [];
    if (!pending.size) return;
    pending.clear();
    changed(new Set());
  }

  function resume(confirmed: unknown) {
    if (!interrupted.length) return null;
    const ids = new Set(Array.isArray(confirmed) ? confirmed : []);
    const used = interrupted.filter(use => ids.has(use.receipt)).map(use => use.label);
    const unknown = interrupted.filter(use => !ids.has(use.receipt)).map(use => use.label);
    interrupted = [];
    const text = [
      used.length && `The table confirmed use of ${used.join(", ")}.`,
      unknown.length && `Could not confirm use of ${unknown.join(", ")}. Check Supplies and chat before trying again.`,
    ].filter(Boolean).join(" ");
    return { text, uncertain: unknown.length > 0 };
  }

  return { send, clear, resume, checks: () => interrupted.map(use => use.receipt) };
}
