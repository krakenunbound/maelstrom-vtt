import { Fragment, useMemo, useRef, type ReactNode } from "react";
import { inlineRollNodes } from "../../ui/InlineRolls";
import type { QuickSlot } from "../../session/useSession";
import { slotDrag } from "../../ui/linkDrag";
import { ReadAloudButton } from "../readAloud";
import { decodeEntities, isFormatted, linkOfRecordname } from "../../../shared/text/formatted.mjs";
import { LinkChip } from "../../core/fields/RichText";

// FG's formatted text, as elements: only the tags FG's text uses, never raw
// HTML (a record's text comes from a module or another seat).
const TAGS: Record<string, string> = { p: "p", b: "b", strong: "b", i: "i", em: "i", u: "u", h: "h4", list: "ul", ul: "ul", ol: "ol", li: "li", table: "table", tr: "tr", td: "td", th: "th", frame: "blockquote", linklist: "ul", listlink: "ul", sup: "sup", sub: "sub" };

// A link in a record's text: followed when the record is a book's (onLink), else shown as its words;
// a Kraken link (a chip the editor made: a page, a picture, a sound...) opens with onOpen.
export type OnLink = (linkClass: string, recordname: string, words: string) => void;
type OnOpen = (link: QuickSlot) => void;
function nodes(parent: Node, key = "n", onLink?: OnLink, onOpen?: OnOpen): ReactNode[] {
  const out: ReactNode[] = [];
  parent.childNodes.forEach((child, index) => {
    const id = `${key}.${index}`;
    // Words, with their dice as roll chips ([[1d20+3]], 2d6 + 3) and FG's standalone \r line breaks.
    if (child.nodeType === 3 || child.nodeType === 4) {
      const text = (child.nodeValue ?? "").replace(/\r\n/g, "\n");
      if (text.includes("\r")) {
        const parts = text.split("\r");
        parts.forEach((part, partIndex) => {
          if (partIndex > 0) out.push(<br key={`${id}.br.${partIndex}`} />);
          if (part) out.push(...inlineRollNodes(part, `${id}.${partIndex}`));
        });
      } else out.push(...inlineRollNodes(text, id));
    }
    if (child.nodeType !== 1) return;
    const tag = (child as Element).tagName.toLowerCase();
    if (tag === "br") return void out.push(<br key={id} />);
    const inner = nodes(child, id, onLink, onOpen);
    if (tag === "frameid") {
      return void out.push(<strong key={id} className="frame-speaker">{inner}</strong>);
    }
    if (tag === "link") {
      const element = child as Element;
      const words = element.textContent?.trim() || "Link";
      const cls = element.getAttribute("class") ?? "";
      const recname = element.getAttribute("recordname") ?? "";
      const kraken = linkOfRecordname(recname);
      if (kraken) return void out.push(onOpen ? <LinkChip key={id} link={kraken as QuickSlot} words={words} onOpen={onOpen} /> : <span key={id} className="rt-chip">{words}</span>);
      const kind = cls.toLowerCase() === "tables" ? "table" : cls.toLowerCase() === "reference_manualtextwide" ? "page" : cls.toLowerCase() === "imagewindow" ? "picture" : (cls.toLowerCase() || "record");
      const [inner, mod] = recname.split("@");
      const dragSlot: QuickSlot | null = mod && inner
        ? (/^reference\.refmanualdata\.([^.]+)$/.test(inner)
            ? { kind: "book", book: mod, page: inner.replace(/^reference\.refmanualdata\./, ""), label: words }
            : { kind: "record", record: `${mod}|${recname}`, label: words })
        : null;
      return void out.push(
        onLink ? (
          <a
            key={id}
            href="#"
            className="record-link book-link"
            data-kind={kind}
            title={`Open ${words}${dragSlot ? " · Drag to a Note or Quick Slot" : ""}`}
            {...(dragSlot ? slotDrag(dragSlot) : {})}
            onClick={(event) => (event.preventDefault(), onLink(cls, recname, words))}
          >
            {words}
          </a>
        ) : (
          <span key={id} className="record-link">{words}</span>
        ),
      );
    }
    const html = TAGS[tag];
    if (!html) return void out.push(<Fragment key={id}>{inner}</Fragment>);
    // A list of links: one row a link (the spaces between them are not rows).
    if (tag === "linklist" || tag === "listlink") return void out.push(<ul key={id}>{inner.filter((item) => typeof item !== "string" || item.trim()).map((item, n) => <li key={n}>{item}</li>)}</ul>);
    // FG's boxed text (read-aloud): the GM reads it to the table with a click.
    if (tag === "frame") {
      const el = child as Element;
      const speakerEl = Array.from(el.children).find((c) => c.tagName.toLowerCase() === "frameid");
      const speaker = speakerEl?.textContent?.trim() || undefined;
      const body = Array.from(el.childNodes)
        .filter((n) => n !== speakerEl)
        .map((n) => n.textContent ?? "")
        .join("")
        .trim();
      return void out.push(
        <blockquote key={id} className="read-aloud-frame">
          <ReadAloudButton text={() => body || (el.textContent ?? "")} title={speaker} />
          {inner}
        </blockquote>,
      );
    }
    const Tag = html as "p";
    out.push(tag === "table" ? <table key={id}><tbody>{inner}</tbody></table> : <Tag key={id}>{inner}</Tag>);
  });
  return out;
}
export function FormattedText({ text, onLink, onOpen }: { text: string; onLink?: OnLink; onOpen?: OnOpen }) {
  // The newest handlers, so links drawn once still open windows as they are now.
  const handlers = useRef({ onLink, onOpen });
  handlers.current = { onLink, onOpen };
  const content = useMemo(() => {
    // An old note's plain words: a paragraph a line, with its rolls as chips.
    if (!isFormatted(text)) return decodeEntities(text).split("\n").map((line, index) => <p key={index}>{inlineRollNodes(line, String(index))}</p>);
    const xml = new DOMParser().parseFromString(`<root>${text}</root>`, "application/xml");
    const root = xml.getElementsByTagName("parsererror").length ? new DOMParser().parseFromString(text, "text/html").body : xml.documentElement;
    const link: OnLink | undefined = onLink ? (...args) => handlers.current.onLink?.(...args) : undefined;
    const open: OnOpen | undefined = onOpen ? (slot) => handlers.current.onOpen?.(slot) : undefined;
    return nodes(root, "n", link, open);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, Boolean(onLink), Boolean(onOpen)]);
  return <div className="formatted-text">{content}</div>;
}
