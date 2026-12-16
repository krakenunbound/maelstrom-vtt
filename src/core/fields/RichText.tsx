import { useEffect, useRef, useState, type ReactNode } from "react";
import { decodeEntities, isFormatted, krakenRecordname, linkOfRecordname } from "../../../shared/text/formatted.mjs";
import type { QuickSlot } from "../../session/useSession";
import { Icon } from "../../ui/icons";
import { hasLink, LINK_ICON, linkFrom, SLOT_DRAG } from "../../ui/linkDrag";
import { markInlineRolls } from "../../ui/InlineRolls";

// The core's one rich text editor (FG's formattedtextfield): a story's page,
// a note, a quest's text. It edits FG's formatted text and saves FG's tags
// (p, h, b, i, u, list/li, table/tr/td, frame, link), so FormattedText, the
// FG importer and the host's cleaning (shared/text/formatted.mjs) all read
// the same thing. Headings, bold, italic, underline, lists, a table and FG's
// boxed read-aloud text from its bar; anything that is a link (a book page,
// a picture, a character, a sound, a note, a record) dropped in becomes a
// chip in the words, opened with a click and dragged on from there. Saved
// when the editor is left (and at once after a drop).

const BLOCK = new Set(["P", "DIV", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "LI", "TABLE", "TBODY", "THEAD", "TR", "TD", "TH", "BLOCKQUOTE"]);
const escapeText = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttr = (value: string) => escapeText(value).replace(/"/g, "&quot;");

// FG's formatted text (or an old note's plain lines) as the editor's elements, built node by node.
function parse(text: string): Node {
  if (!isFormatted(text)) {
    const root = document.createElement("div");
    for (const line of text.split("\n")) {
      const p = document.createElement("p");
      p.textContent = decodeEntities(line);
      root.append(p);
    }
    if (!text) root.append(document.createElement("p"));
    return root;
  }
  const xml = new DOMParser().parseFromString(`<root>${text}</root>`, "application/xml");
  return xml.getElementsByTagName("parsererror").length ? new DOMParser().parseFromString(text, "text/html").body : xml.documentElement;
}
const TO_EDITOR: Record<string, string> = { p: "p", h: "h4", b: "b", strong: "b", i: "i", em: "i", u: "u", list: "ul", ul: "ul", ol: "ol", linklist: "ul", li: "li", table: "table", tr: "tr", td: "td", th: "td", frame: "blockquote", sup: "sup", sub: "sub" };
export function chipFor(link: QuickSlot | null, cls: string, recordname: string, words: string) {
  const chip = document.createElement("span");
  chip.className = "rt-chip";
  chip.contentEditable = "false";
  chip.draggable = true;
  chip.dataset.class = cls;
  chip.dataset.recordname = recordname;
  chip.dataset.chip = link?.kind ?? cls;
  chip.title = `Open ${words}`;
  chip.textContent = words || "Link";
  return chip;
}
function build(source: Node, into: Node) {
  source.childNodes.forEach((child) => {
    if (child.nodeType === 3 || child.nodeType === 4) return void into.appendChild(document.createTextNode(child.nodeValue ?? ""));
    if (child.nodeType !== 1) return;
    const element = child as Element;
    const tag = element.tagName.toLowerCase();
    if (tag === "br") return void into.appendChild(document.createElement("br"));
    if (tag === "link") {
      const recordname = element.getAttribute("recordname") ?? "";
      return void into.appendChild(chipFor(linkOfRecordname(recordname) as QuickSlot | null, element.getAttribute("class") ?? "", recordname, element.textContent?.trim() ?? ""));
    }
    const html = TO_EDITOR[tag];
    if (!html) return build(element, into);
    if (html === "table") {
      const table = document.createElement("table");
      const body = document.createElement("tbody");
      table.append(body);
      build(element, body);
      return void into.appendChild(table);
    }
    const made = document.createElement(html);
    build(element, made);
    into.appendChild(made);
  });
}

// The editor's elements back as FG's tags; words outside any block go in a paragraph.
const TO_FG: Record<string, string> = { P: "p", DIV: "p", H1: "h", H2: "h", H3: "h", H4: "h", H5: "h", H6: "h", B: "b", STRONG: "b", I: "i", EM: "i", U: "u", UL: "list", OL: "list", LI: "li", TABLE: "table", TR: "tr", TD: "td", TH: "td", BLOCKQUOTE: "frame", SUP: "sup", SUB: "sub" };
function serialize(node: Node): string {
  let out = "";
  node.childNodes.forEach((child) => {
    if (child.nodeType === 3) return void (out += escapeText(child.nodeValue ?? ""));
    if (child.nodeType !== 1) return;
    const element = child as HTMLElement;
    // A roll chip is kept as the words it was typed as ([[1d20+3]], 2d6 + 3).
    if (element.classList.contains("inline-roll")) return void (out += escapeText(element.dataset.source ?? element.textContent ?? ""));
    if (element.classList.contains("rt-chip")) return void (out += `<link class="${escapeAttr(element.dataset.class ?? "")}" recordname="${escapeAttr(element.dataset.recordname ?? "")}">${escapeText(element.textContent ?? "")}</link>`);
    if (element.classList.contains("read-aloud-button")) return;
    if (element.tagName === "BR") return void (out += "<br />");
    if (element.tagName === "TBODY" || element.tagName === "THEAD") return void (out += serialize(element));
    // Pasted or Chromium styleWithCSS spans keep bold, italic, and underline as native tags.
    const tag = TO_FG[element.tagName];
    let inner = serialize(element);
    if (!tag) {
      const style = element.style;
      if (style) {
        const fw = style.fontWeight;
        if (fw === "bold" || fw === "bolder" || Number(fw) >= 600) inner = `<b>${inner}</b>`;
        if (style.fontStyle === "italic" || style.fontStyle === "oblique") inner = `<i>${inner}</i>`;
        if ((style.textDecoration || style.textDecorationLine || "").includes("underline")) inner = `<u>${inner}</u>`;
      }
      out += inner;
      return;
    }
    out += `<${tag}>${inner}</${tag}>`;
  });
  return out;
}
export function toFormatted(root: HTMLElement) {
  let out = "";
  let loose = "";
  const flush = () => {
    if (loose.replace(/<br \/>/g, "").trim()) out += `<p>${loose}</p>`;
    loose = "";
  };
  root.childNodes.forEach((child) => {
    const wrapper = document.createElement("div");
    wrapper.appendChild(child.cloneNode(true));
    const text = serialize(wrapper);
    if (child.nodeType === 1 && BLOCK.has((child as Element).tagName)) {
      flush();
      out += text;
    } else loose += text;
  });
  flush();
  // An empty paragraph left by Enter is not kept.
  return out.replace(/<p>(<br \/>)?<\/p>/g, "");
}

// The text position under a point, where a drop lands.
function caretAt(doc: Document, x: number, y: number): Range | null {
  const withPosition = doc as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null };
  if (withPosition.caretPositionFromPoint) {
    const position = withPosition.caretPositionFromPoint(x, y);
    if (!position) return null;
    const range = doc.createRange();
    range.setStart(position.offsetNode, position.offset);
    return range;
  }
  return doc.caretRangeFromPoint?.(x, y) ?? null;
}

type Tool = { id: string; label: string; title: string; run: (doc: Document, root: HTMLElement | null) => void; active?: (doc: Document, root: HTMLElement | null) => boolean };

function ancestorBlock(doc: Document, root: HTMLElement | null, selector: string): HTMLElement | null {
  const sel = doc.getSelection();
  if (!sel || sel.rangeCount === 0 || !root) return null;
  const node = sel.anchorNode;
  if (!node || !root.contains(node)) return null;
  const el = node.nodeType === 1 ? (node as HTMLElement) : node.parentElement;
  const match = el?.closest(selector) as HTMLElement | null;
  return match && root.contains(match) ? match : null;
}

const TOOLS: Tool[] = [
  {
    id: "bold",
    label: "B",
    title: "Bold (Ctrl+B)",
    run: (doc) => {
      try { doc.execCommand("styleWithCSS", false, "false"); } catch { /* ignore */ }
      doc.execCommand("bold");
    },
    active: (doc) => {
      try { return doc.queryCommandState("bold"); } catch { return false; }
    },
  },
  {
    id: "italic",
    label: "I",
    title: "Italic (Ctrl+I)",
    run: (doc) => {
      try { doc.execCommand("styleWithCSS", false, "false"); } catch { /* ignore */ }
      doc.execCommand("italic");
    },
    active: (doc) => {
      try { return doc.queryCommandState("italic"); } catch { return false; }
    },
  },
  {
    id: "underline",
    label: "U",
    title: "Underline (Ctrl+U)",
    run: (doc) => {
      try { doc.execCommand("styleWithCSS", false, "false"); } catch { /* ignore */ }
      doc.execCommand("underline");
    },
    active: (doc) => {
      try { return doc.queryCommandState("underline"); } catch { return false; }
    },
  },
  {
    id: "heading",
    label: "H",
    title: "Heading",
    run: (doc, root) => {
      const inHeading = Boolean(ancestorBlock(doc, root, "h1,h2,h3,h4,h5,h6")) || /^<?h[1-6]>?$/i.test(doc.queryCommandValue("formatBlock"));
      doc.execCommand("formatBlock", false, inHeading ? "<p>" : "<h4>");
    },
    active: (doc, root) => Boolean(ancestorBlock(doc, root, "h1,h2,h3,h4,h5,h6")),
  },
  {
    id: "list",
    label: "•",
    title: "Bulleted list",
    run: (doc) => doc.execCommand("insertUnorderedList"),
    active: (doc, root) => Boolean(ancestorBlock(doc, root, "ul,ol")),
  },
  {
    id: "frame",
    label: "❝",
    title: "Boxed text, read aloud",
    run: (doc, root) => {
      const inQuote = Boolean(ancestorBlock(doc, root, "blockquote")) || /^<?blockquote>?$/i.test(doc.queryCommandValue("formatBlock"));
      doc.execCommand("formatBlock", false, inQuote ? "<p>" : "<blockquote>");
    },
    active: (doc, root) => Boolean(ancestorBlock(doc, root, "blockquote")),
  },
  { id: "table", label: "▦", title: "Insert table (2×2)", run: (doc) => doc.execCommand("insertHTML", false, "<table><tbody><tr><td>&nbsp;</td><td>&nbsp;</td></tr><tr><td>&nbsp;</td><td>&nbsp;</td></tr></tbody></table><p><br></p>") },
  { id: "plain", label: "¶", title: "Clear formatting / Plain paragraph", run: (doc) => (doc.execCommand("removeFormat"), doc.execCommand("formatBlock", false, "<p>")) },
];

export function RichText({
  value,
  onSave,
  editable,
  label,
  className = "",
  read,
  onOpen,
  placeholder,
  timestamp,
  extraTools,
}: {
  value: string;
  onSave: (text: string) => void;
  editable: boolean;
  label: string;
  className?: string;
  // What it shows when it is not being edited: formatted text drawn (FormattedText).
  read: ReactNode;
  onOpen: (link: QuickSlot) => void;
  placeholder?: string;
  // Current game calendar date & time string: when set, adds a clock button to stamp it into the note.
  timestamp?: string;
  // Optional extra controls placed cleanly on the right side of the formatting toolbar (e.g. block frame style).
  extraTools?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const shown = useRef<string | null>(null);
  const savedRange = useRef<Range | null>(null);
  const [focused, setFocused] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [activeSet, setActiveSet] = useState<string[]>([]);
  const rememberSelection = () => {
    const root = ref.current;
    if (!root) return;
    const doc = root.ownerDocument;
    const sel = doc.getSelection();
    if (sel && sel.rangeCount > 0 && root.contains(sel.anchorNode)) {
      savedRange.current = sel.getRangeAt(0).cloneRange();
      const next = TOOLS.filter((t) => t.active?.(doc, root)).map((t) => t.id);
      setActiveSet((prev) => (prev.length === next.length && prev.every((v, i) => v === next[i]) ? prev : next));
    }
  };
  useEffect(() => {
    if (!editable) return;
    const doc = ref.current?.ownerDocument ?? document;
    const onSel = () => rememberSelection();
    doc.addEventListener("selectionchange", onSel);
    return () => doc.removeEventListener("selectionchange", onSel);
  }, [editable]);
  // Someone else's change shows, unless this screen is typing.
  useEffect(() => {
    const root = ref.current;
    if (!root || focused || (shown.current === value && root.childNodes.length)) return;
    root.replaceChildren();
    build(parse(value), root);
    // Its dice as roll chips (a click rolls; saved as the words they were).
    markInlineRolls(root, true);
    shown.current = value;
  }, [value, focused, editable]);
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  const valueRef = useRef(value);
  valueRef.current = value;
  const pendingDraft = useRef<string | null>(null);
  const save = () => {
    const root = ref.current;
    const next = root ? toFormatted(root) : pendingDraft.current;
    pendingDraft.current = null;
    if (next === null) return;
    shown.current = next;
    if (next !== valueRef.current) onSaveRef.current(next);
  };
  const insertAt = (event: React.DragEvent, node: Node) => {
    const root = ref.current;
    if (!root) return;
    const range = caretAt(root.ownerDocument, event.clientX, event.clientY);
    if (range && root.contains(range.startContainer)) range.insertNode(node);
    else (root.lastElementChild ?? root).appendChild(node);
    save();
  };
  const saveTimer = useRef<number | null>(null);
  const scheduleSave = () => {
    if (ref.current) pendingDraft.current = toFormatted(ref.current);
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null;
      save();
    }, 450);
  };
  useEffect(() => {
    const flushNow = () => {
      if (saveTimer.current !== null) {
        window.clearTimeout(saveTimer.current);
        saveTimer.current = null;
      }
      save();
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flushNow();
    };
    window.addEventListener("beforeunload", flushNow);
    window.addEventListener("pagehide", flushNow);
    window.addEventListener("maelstrom:flush-editors", flushNow);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("beforeunload", flushNow);
      window.removeEventListener("pagehide", flushNow);
      window.removeEventListener("maelstrom:flush-editors", flushNow);
      document.removeEventListener("visibilitychange", onVisibility);
      flushNow();
    };
  }, []);
  const insertTimestamp = () => {
    const root = ref.current;
    if (!root || !timestamp) return;
    const doc = root.ownerDocument;
    const sel = doc.getSelection();
    const inside = Boolean(sel && sel.rangeCount > 0 && root.contains(sel.anchorNode));
    doc.execCommand("defaultParagraphSeparator", false, "p");
    if (!inside) {
      root.focus();
      const range = doc.createRange();
      range.selectNodeContents(root);
      range.collapse(false);
      sel?.removeAllRanges();
      sel?.addRange(range);
      if (root.textContent?.trim()) doc.execCommand("insertParagraph");
    }
    doc.execCommand("insertText", false, `[${timestamp}]`);
    doc.execCommand("insertParagraph");
    save();
  };
  const runTool = (tool: Tool) => {
    const root = ref.current;
    if (!root) return;
    const doc = root.ownerDocument;
    root.focus();
    const sel = doc.getSelection();
    if ((!sel || sel.rangeCount === 0 || !root.contains(sel.anchorNode)) && savedRange.current && root.contains(savedRange.current.startContainer)) {
      sel?.removeAllRanges();
      sel?.addRange(savedRange.current);
    }
    tool.run(doc, root);
    rememberSelection();
    save();
  };
  if (!editable) return <div className={`rich-text read ${className}`} aria-label={label}>{read}</div>;
  return (
    <div className={`rich-text ${className}${dropping ? " dropping" : ""}`}>
      <div className="rt-tools" role="toolbar" aria-label={`${label}: formatting`}>
        <span className="rt-tools-group">
          {TOOLS.map((tool) => (
            <button
              key={tool.id}
              type="button"
              className={activeSet.includes(tool.id) ? "on" : undefined}
              data-rt={tool.id}
              aria-pressed={tool.active ? activeSet.includes(tool.id) : undefined}
              title={tool.title}
              aria-label={tool.title}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => runTool(tool)}
            >
              {tool.label}
            </button>
          ))}
          {timestamp ? (
            <button
              type="button"
              data-rt="timestamp"
              title={`Insert game date & time (${timestamp})`}
              aria-label="Insert game date and time"
              onMouseDown={(event) => event.preventDefault()}
              onClick={insertTimestamp}
            >
              <Icon name="clock" size={14} />
            </button>
          ) : null}
        </span>
        {extraTools ? <span className="rt-tools-extra">{extraTools}</span> : null}
      </div>
      <div
        ref={ref}
        className="rt-body formatted-text"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={label}
        data-placeholder={placeholder}
        onFocus={(event) => {
          const doc = event.currentTarget.ownerDocument;
          doc.execCommand("defaultParagraphSeparator", false, "p");
          try { doc.execCommand("styleWithCSS", false, "false"); } catch { /* ignore */ }
          setFocused(true);
          rememberSelection();
        }}
        onKeyUp={rememberSelection}
        onMouseUp={rememberSelection}
        onInput={() => {
          rememberSelection();
          scheduleSave();
        }}
        onBlur={() => {
          if (saveTimer.current !== null) {
            window.clearTimeout(saveTimer.current);
            saveTimer.current = null;
          }
          save();
          setFocused(false);
        }}
        // Pasted text comes in as words (another page's markup, and its pictures from elsewhere, never do).
        onPaste={(event) => {
          event.preventDefault();
          const words = event.clipboardData.getData("text/plain");
          if (words) event.currentTarget.ownerDocument.execCommand("insertText", false, words);
        }}
        onClick={(event) => {
          const chip = (event.target as HTMLElement).closest?.(".rt-chip") as HTMLElement | null;
          const link = chip ? linkOfRecordname(chip.dataset.recordname) : null;
          if (link) onOpen(link as QuickSlot);
        }}
        onDragStart={(event) => {
          const chip = (event.target as HTMLElement).closest?.(".rt-chip") as HTMLElement | null;
          const link = chip ? linkOfRecordname(chip.dataset.recordname) : null;
          if (link) event.dataTransfer.setData(SLOT_DRAG, JSON.stringify(link));
        }}
        onDragOver={(event) => {
          const types = [...event.dataTransfer.types];
          if (!hasLink(event) && !types.includes("text/kraken-sound") && !types.includes("text/plain")) return;
          event.preventDefault();
          setDropping(true);
        }}
        onDragLeave={() => setDropping(false)}
        onDrop={(event) => {
          setDropping(false);
          let link = linkFrom(event);
          if (!link && [...event.dataTransfer.types].includes("text/kraken-sound")) {
            try {
              const ref = JSON.parse(event.dataTransfer.getData("text/kraken-sound")) as { sound?: string; kind?: string; label?: string };
              if (ref?.sound) link = { kind: "sound", sound: ref.sound, soundKind: ref.kind ?? "sfx", label: ref.label || ref.sound.split("/").pop() || "Sound" };
            } catch {
              link = null;
            }
          }
          if (link) {
            event.preventDefault();
            const chip = document.createDocumentFragment();
            chip.append(chipFor(link, "kraken", krakenRecordname(link), link.label), document.createTextNode(" "));
            insertAt(event, chip);
            return;
          }
          // Words dragged in (a chat line, text from a book) go where they fall, and are kept at once.
          const words = event.dataTransfer.getData("text/plain");
          if (!words) return;
          event.preventDefault();
          insertAt(event, document.createTextNode(words));
        }}
      />
    </div>
  );
}

// A chip as FormattedText draws it when the text is read: the link's icon and words, opened with a click.
export function LinkChip({ link, words, onOpen }: { link: QuickSlot; words: ReactNode; onOpen: (link: QuickSlot) => void }) {
  return (
    <span
      className="rt-chip"
      data-chip={link.kind}
      draggable
      onDragStart={(event) => {
        event.stopPropagation();
        event.dataTransfer.setData(SLOT_DRAG, JSON.stringify(link));
      }}
    >
      <button type="button" title={`Open ${link.label}`} onClick={() => onOpen(link)}>
        <Icon name={LINK_ICON[link.kind] ?? "book"} size={13} /> {words}
      </button>
    </span>
  );
}
