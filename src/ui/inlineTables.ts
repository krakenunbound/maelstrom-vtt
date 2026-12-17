import type { Session, TableRecord } from "../session/useSession";

const DICE_HEAD = /^(?:1?d\d+|2d\d+|d%|%|roll|die)$/i;
const RANGE_CELL = /^(\d+)(?:\s*[-–—]\s*(\d+))?$/;

export type ParsedHtmlTable = {
  dice: string;
  labels: string[];
  rows: { from: number; to: number; results: { result: string; resultlink?: { class: string; recordname: string } }[] }[];
};

/**
 * Inspect an HTML <table> rendered in a book page or story entry. If its first column is a dice/roll column
 * and its rows carry numeric ranges, extract its structured rollable-table definition.
 */
export function parseInlineHtmlTable(tableEl: HTMLTableElement): ParsedHtmlTable | null {
  const trs = Array.from(tableEl.querySelectorAll("tr"));
  if (trs.length < 2) return null;
  const headerCells = Array.from(trs[0].querySelectorAll("th, td")).map((el) => (el.textContent ?? "").trim());
  if (headerCells.length < 2) return null;
  const firstHead = headerCells[0].replace(/\s+/g, "");
  if (!DICE_HEAD.test(firstHead)) return null;

  const dice = /^%$|^d%$/i.test(firstHead) ? "d100" : /^\d*d\d+$/i.test(firstHead) ? firstHead.toLowerCase() : "";
  const labels = headerCells.slice(1).map((h, i) => h || `Column ${i + 1}`);
  const rows: ParsedHtmlTable["rows"] = [];

  for (let i = 1; i < trs.length; i += 1) {
    const cells = Array.from(trs[i].querySelectorAll("th, td"));
    if (cells.length < 2) continue;
    const rawRange = (cells[0].textContent ?? "").trim();
    const match = RANGE_CELL.exec(rawRange);
    if (!match) continue;
    const from = Number(match[1]);
    let to = match[2] ? Number(match[2]) : from;
    if (to === 0 && from > 0 && /^d100$/i.test(dice)) to = 100;
    if (to < from) to = from;

    const results = labels.map((_, colIdx) => {
      const td = cells[colIdx + 1];
      if (!td) return { result: "" };
      const text = (td.textContent ?? "").replace(/\s+/g, " ").trim();
      const linkEl = td.querySelector("a.book-link[data-record]") as HTMLAnchorElement | null;
      const linkText = (linkEl?.textContent ?? "").replace(/\s+/g, " ").trim();
      const recPath = linkEl?.dataset.record ?? "";
      const recBook = linkEl?.dataset.book ?? "";
      const kind = linkEl?.dataset.kind ?? "record";
      const recordname = recPath ? (recPath.includes("@") ? recPath : recBook ? `${recPath}@${recBook}` : recPath) : "";
      // Only attach a record link when the link is the primary subject of the cell (e.g. a monster or item entry,
      // optionally prefixed by a dice/count like "2d4 Ogres"), not an incidental word linked inside prose such as a rumor.
      const isPrimaryLink = Boolean(
        recordname &&
          linkText &&
          (linkText.length >= text.length * 0.45 ||
            (text.length <= 60 && /^(?:\d+d\d+(?:\s*[+-]\s*\d+)?|\d+(?:\s*[-–—]\s*\d+)?)\s+/i.test(text))),
      );
      return {
        result: text,
        ...(isPrimaryLink ? { resultlink: { class: kind, recordname } } : {}),
      };
    });
    rows.push({ from, to, results });
  }
  if (rows.length < 2) return null;
  return { dice, labels, rows };
}

/**
 * Attach a compact "Open Rollable Table" button to any dice-headed HTML tables inside a rendered book or story element.
 * Clicking creates (or reopens) the matching campaign Rollable Table window so the GM can roll with full output options.
 */
export function enhanceInlineTables(
  root: HTMLElement | null,
  opts: {
    session: Session;
    pageName?: string;
    onOpen: (id: string, name: string) => void;
  },
) {
  if (!root || opts.session.role !== "dm") return;
  const tables = Array.from(root.querySelectorAll("table"));
  tables.forEach((tableEl, tableIndex) => {
    if (tableEl.dataset.rollableEnhanced === "1") return;
    const parsed = parseInlineHtmlTable(tableEl);
    if (!parsed) return;
    tableEl.dataset.rollableEnhanced = "1";

    // Build a clean title from the nearest preceding heading or column label + page name.
    let heading = "";
    let prev = tableEl.previousElementSibling;
    for (let steps = 0; prev && steps < 4; steps += 1, prev = prev.previousElementSibling) {
      if (/^H[1-6]$/.test(prev.tagName)) {
        heading = (prev.textContent ?? "").trim();
        break;
      }
    }
    const baseName = opts.pageName?.trim() || heading || parsed.labels[0] || "Table";
    const tableName =
      tables.length > 1 && parsed.labels[0] && !baseName.toLowerCase().includes(parsed.labels[0].toLowerCase())
        ? `${baseName} — ${parsed.labels[0]}`
        : tableIndex > 0 && !parsed.labels[0]
          ? `${baseName} (${tableIndex + 1})`
          : baseName;

    const bar = document.createElement("div");
    bar.className = "inline-table-bar";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ghost inline-table-open";
    btn.dataset.action = "inline-table-open";
    btn.title = "Open as a Rollable Table window (Roll, Vis, Custom Dice, Output: Chat / Story / Parcel / Enc.)";
    btn.textContent = `🎲 Open Rollable Table${parsed.dice ? ` (${parsed.dice})` : ""}`;
    btn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const existing = Object.values(opts.session.records).find(
        (rec) => rec.type === "table" && !rec.source && rec.name.toLowerCase() === tableName.toLowerCase(),
      );
      if (existing) {
        opts.onOpen(existing.id, existing.name);
        return;
      }
      btn.disabled = true;
      const isProseTable = /\b(rumor|rumour|gossip|legend|lore|hook|news|tale|trinket|quirk|trait|flaw|bond|ideal|name|weather|event|omen|clue|secret)\b/i.test(tableName);
      const npcRowCount = parsed.rows.filter((r) => r.results.some((c) => c.resultlink?.class === "npc" || c.resultlink?.class === "battle")).length;
      const itemRowCount = parsed.rows.filter((r) => r.results.some((c) => c.resultlink?.class === "item" || c.resultlink?.class === "treasureparcel")).length;
      const isEnc = !isProseTable && (/\b(encounter|wandering|monster)\b/i.test(tableName) || (parsed.rows.length > 0 && npcRowCount >= Math.ceil(parsed.rows.length * 0.5)));
      const isParcel = !isProseTable && !isEnc && (/\b(treasure|hoard|loot|parcel)\b/i.test(tableName) || (parsed.rows.length > 0 && itemRowCount >= Math.ceil(parsed.rows.length * 0.5)));
      const output = isEnc ? "encounter" : isParcel ? "parcel" : "";
      const tablerows: Record<string, unknown> = {};
      parsed.rows.forEach((row, idx) => {
        const resObj: Record<string, unknown> = {};
        row.results.forEach((cell, col) => {
          resObj[`id-${String(col + 1).padStart(5, "0")}`] = cell;
        });
        tablerows[`id-${String(idx + 1).padStart(5, "0")}`] = { fromrange: row.from, torange: row.to, results: resObj };
      });
      const labelFields: Record<string, string> = {};
      parsed.labels.forEach((label, idx) => {
        labelFields[`labelcol${idx + 1}`] = label;
      });
      void opts.session
        .content<TableRecord>("table-roll", {
          action: "create",
          name: tableName,
          dice: parsed.dice,
          data: {
            hiderollresults: 1,
            resultscols: parsed.labels.length,
            ...labelFields,
            ...(output ? { output } : {}),
            tablerows,
          },
        })
        .then((made) => {
          opts.onOpen(made.id, made.name);
        })
        .catch(() => undefined)
        .finally(() => {
          btn.disabled = false;
        });
    });
    bar.appendChild(btn);
    tableEl.parentNode?.insertBefore(bar, tableEl);
  });
}
