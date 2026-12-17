import { Fragment, useEffect, useState } from "react";
import type { Session, TableRecord } from "../../session/useSession";
import { Icon } from "../../ui/icons";
import { slotDrag, TABLE_RESULT_DRAG } from "../../ui/linkDrag";
import { useOpenLink } from "../../ui/useOpenLink";
import { statblockFor } from "../../rulesets/statblocks";
import { useBookWindows } from "../reader/useBookWindows";
import { useContextMenu } from "../reader/useContextMenu";
import { usePictureActions } from "../reader/pictures";
import { CORE_VIEWS, IdentifyBar, openUnlocked, RecordFields, ShareMenu, TableEditor, TableRollBar, useRecordActions } from "../RecordEditor";
import { PregenPreview } from "./PregenPreview";
import { askVoice } from "../../ui/chat/voice";
import { type OnLink, FormattedText } from "./FormattedText";
import { EQUIPMENT_TABLES, TABLE_FIELDS, tableOf, groupsOf, listIcon, listOf, shortBookLabel, listLabel } from "./catalog";

// A record a book's page links to (FG opens it from the book): the campaign's
// copy when the book is active (its live record), else the book's own.
export function BookRecordWindow({ session, book, path }: { session: Session; book: string; path: string }) {
  const active = session.bookShelf.active.includes(book);
  const live = Object.values(session.records).find((item) => item.data?.fgPath === path);
  const [read, setRead] = useState<TableRecord | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    setRead(null);
    setProblem("");
    if (!active || live) return;
    let current = true;
    session
      .bookFetch<{ id: string; type: string; name: string; source: string; data: Record<string, unknown> }>("record", { book, path })
      .then((found) => current && setRead({ id: found.id, type: found.type, name: found.name, source: found.source, data: found.data, owner: "", visibility: "gm" } as unknown as TableRecord))
      .catch((error) => current && setProblem(error instanceof Error ? error.message : String(error)));
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book, path, active, Boolean(live)]);
  if (!active) return <p className="hint record-window">This book is no longer active or shared with you.</p>;
  if (live) return <RecordWindow session={session} id={live.id} />;
  if (problem) return <p className="hint record-window">{problem}</p>;
  if (!read) return <p className="hint record-window">Opening…</p>;
  return <RecordWindow session={session} id={read.id} record={read} book={book} />;
}

// The fields a record window leaves out: FG's bookkeeping, or shown on their own.
const HIDDEN = new Set(["name", "fgPath", "fgCategory", "version", "picture", "public", "token", "isidentified", "locked", "ccgen", "nonid_name", "nonidentified", "abilities", "packagetype", "token3Dflat", "text"]);
const LABELS: Record<string, string> = { savingthrows: "Saving throws", abilityadjust: "Ability increases", castingtime: "Casting time", ac: "AC", hp: "Hit points", hd: "Hit dice", cr: "Challenge", xp: "XP", acbonus: "AC bonus", bth: "BtH", subtype: "Subtype", damagetype: "Damage type" };
const labelOf = (key: string) => LABELS[key] ?? key.replace(/[_-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (letter) => letter.toUpperCase());
const isText = (value: unknown) => typeof value === "string" && /<\/?(p|b|i|h|list|li|table|frame|linklist|listlink)\b/.test(value);
const STATS = ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"];

// One record, read only (FG's record window as a player sees it; the GM's
// with the share button). Its short fields as a table, a creature's abilities
// in a row, its actions and traits as lists, its text as FG wrote it.
export function RecordWindow({ session, id, record: given, book }: { session: Session; id: string; record?: TableRecord; book?: string }) {
  const record = given ?? session.records[id];
  const { openBook, openPicture, openRecord, openItems, openSpells } = useBookWindows();
  // A book's record, or the campaign's copy of one: its links go where the book's own do (a page, a picture or
  // map, or another record of the book). The copy's book: the module its fgPath names.
  const linkBook = book ?? (record?.source ? String(record.data?.fgPath ?? "").split("@").slice(1).join("@") : "");
  const onLink: OnLink | undefined = linkBook
    ? (linkClass, recordname, words) => {
        // FG 5E's equipment tables (Armor Table...): the Items list on that type.
        const itemTable = EQUIPMENT_TABLES[linkClass];
        if (itemTable) return openItems(itemTable);
        const spellClass = linkClass === "reference_colindex" ? /\.spelllists\.([^.@]+)/.exec(recordname)?.[1] : "";
        if (spellClass) return openSpells(spellClass.charAt(0).toUpperCase() + spellClass.slice(1));
        const [inner, moduleName] = recordname.split("@");
        const sameBook = !moduleName || (given?.source && moduleName === given.source) || String(given?.id ?? "").endsWith(`@${moduleName}`);
        const page = /^reference\.refmanualdata\.([^.]+)$/.exec(inner);
        if (book && sameBook && page) return openBook(book, given?.source ?? "Book", page[1]);
        if (book && sameBook && !/^image\./.test(inner) && linkClass !== "imagewindow") return openRecord(book, `${inner}@${String(given?.id ?? "").split("@").slice(1).join("@")}`, words);
        void session
          .bookFetch<{ book: string; page?: string; file?: string; record?: string; name?: string }>("link", { book: linkBook, class: linkClass, recordname })
          .then((target) => {
            if (target.page) openBook(target.book, target.book, target.page);
            else if (target.file) openPicture({ book: target.book, file: target.file, name: target.name || words });
            else if (target.record) openRecord(target.book, target.record, target.name || words);
          })
          .catch(() => setStatus(`${words}: not found in its book.`));
      }
    : undefined;
  // FG's lock: shut, the record is read; open (the pencil), it is edited. A new record opens with it open.
  const [unlocked, setUnlocked] = useState(() => openUnlocked.delete(id));
  const actions = useRecordActions(session);
  const openLink = useOpenLink(session);
  const [status, setStatus] = useState("");
  const pictureActions = usePictureActions(session);
  const pictureMenu = useContextMenu();
  if (!record) return <p className="hint record-window">This is not shown to you any more.</p>;
  // A record read from a book (a page's link) is the book's: shown, not shared or edited.
  const gm = session.role === "dm" && !given;
  const me = session.players.find((seat) => seat.id === session.selfId)?.name ?? "";
  // The GM, or the record's owner (records.cjs canEdit), edits the campaign's own records.
  const canEdit = !given && (session.role === "dm" || (record.owner !== "" && record.owner === me));
  const editing = canEdit && unlocked;
  const CoreView = CORE_VIEWS[record.type];
  const data = record.data ?? {};
  const fields: [string, string][] = [];
  const texts: [string, string][] = [];
  const lists: [string, { name: string; desc: string }[]][] = [];
  for (const [key, value] of Object.entries(data)) {
    // FG's bookkeeping as values: a list it keeps elsewhere (true), an unused number (0).
    if ((data.tablerows && TABLE_FIELDS.test(key)) || (data.groups && (key === "groups" || key === "description")) || HIDDEN.has(key) || value === null || value === undefined || value === "" || value === true || value === 0) continue;
    if (isText(value)) texts.push([key, String(value)]);
    else if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") fields.push([key, String(value === false ? "No" : value)]);
    else if (typeof value === "object") {
      const rows = Object.values(value as Record<string, unknown>).filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object" && typeof (row as { name?: unknown }).name === "string");
      if (rows.length && rows.every((row) => typeof row.desc === "string" || typeof row.description === "string" || typeof row.text === "string"))
        lists.push([key, rows.map((row) => ({ name: String(row.name), desc: String(row.desc ?? row.description ?? row.text ?? "") }))]);
    }
  }
  // An NPC's description (FG's text), first; and its portrait from its book.
  const npc = record.type === "npc";
  // The game's own block for an NPC, the GM's (Traveller's), instead of the core's fields.
  const Block = gm && npc ? statblockFor(session.ruleset, "npc") : null;
  // The campaign's own record's text (its editor's Description) too, and a book's story entry's (a map pin's
  // room: FG keeps its whole text there).
  if (typeof data.text === "string" && data.text.trim()) texts.unshift(["description", data.text]);
  // A creature's portrait, an item's or a vehicle's picture (each from its own book).
  const pictured = npc || record.type === "item" || record.type === "itemtemplate" || record.type === "vehicle";
  // A creature with none of its own may have one of its kind from the character art (the host's; hidden if none).
  const portrait = pictured && (data.picture || data.token || npc) ? session.recordArtUrl(record.id, "portrait") : "";
  // The picture's file in its book ("mm/images/Goblin.webp@B2 ..."), to open full size and share.
  const pictureRef = String(data.picture || data.token || "");
  const pictureBook = pictureRef.split("@")[1]?.trim() || record.source || "";
  const pictureOf = portrait && pictureBook && !pictureRef.startsWith("art:") ? { book: pictureBook, file: pictureRef.split("@")[0], name: record.name } : null;
  const table = tableOf(data);
  const grouped = groupsOf(data);
  const abilities = data.abilities && typeof data.abilities === "object" ? (data.abilities as Record<string, { score?: number; bonus?: number } | undefined>) : null;
  return (
    <article className="record-window" data-record={record.id}>
      {portrait ? (
        // Its picture: click to see it full size; right-click to share it with the players (all or one).
        <img
          className="record-portrait"
          data-record-portrait
          src={portrait}
          alt={record.name}
          title={pictureOf ? "Click to see it full size; right-click to share it" : record.name}
          draggable={false}
          onClick={pictureOf ? () => pictureActions.toPictures(pictureOf) : undefined}
          onContextMenu={pictureOf ? (event) => pictureMenu.show(event, pictureActions.items(pictureOf, "book")) : undefined}
          onError={(event) => (event.currentTarget.style.display = "none")}
        />
      ) : null}
      {pictureMenu.element}
      <header>
        <span
          className="records-drag-icon record-header-link"
          title={`Drag ${record.name} anywhere (table row, quick slot, map, combat tracker, sheet, note, story)`}
          {...slotDrag({ kind: "record", record: given && book && typeof data.fgPath === "string" ? `${book}|${data.fgPath}` : record.id, label: record.name })}
        >
          <Icon name={listIcon(listOf(record))} size={14} />
        </span>
        <h3 {...slotDrag({ kind: "record", record: given && book && typeof data.fgPath === "string" ? `${book}|${data.fgPath}` : record.id, label: record.name })}>{record.name}</h3>
        <span className="record-source-pill" title={record.source || "Campaign"}>
          <Icon name="book" size={12} /> {record.source ? shortBookLabel(record.source) : "Campaign"}
        </span>
        <small className="hint">
          {listLabel(listOf(record))}
          {typeof data.fgCategory === "string" ? ` · ${data.fgCategory}` : ""}
        </small>
        <span className="record-tools">
          {canEdit && !Block ? (
            <button type="button" className={editing ? "records-lock on" : "records-lock"} data-action="record-lock" aria-pressed={editing} title={editing ? "Lock it (done editing)" : "Unlock it to edit"} aria-label={editing ? "Lock" : "Edit"} onClick={() => setUnlocked(!editing)}>
              <Icon name={editing ? "unlock" : "pen"} size={15} />
            </button>
          ) : session.role === "dm" && given && !Block ? (
            // FG's lock on a module's record: unlocked, it is edited (the campaign keeps its own copy; the book stays as it is).
            <button type="button" className="records-lock" data-action="record-lock" aria-pressed={false} title="Unlock it to edit (your changes stay with this campaign; the book stays as it is)" aria-label="Edit" onClick={() => void actions.copyToCampaign(record, book, { unlock: true }).catch((error) => setStatus(error instanceof Error ? error.message : "Could not unlock that."))}>
              <Icon name="pen" size={15} />
            </button>
          ) : null}
          {gm ? <ShareMenu session={session} record={record} words /> : null}
          {/* FG's Send to chat: the record's link in the chat; the GM's also posts its text as the players know it. */}
          <button type="button" className="ghost" data-action="record-to-chat" title={gm ? "Send to chat: its link and its text, as the players know it" : "Send to chat: its link"} aria-label="Send to chat" onClick={() => session.sendChat("", { link: { kind: "record", record: record.id, label: record.name }, ...(gm ? { share: true } : {}) })}>
            <Icon name="chat" size={15} />
          </button>
          {gm && npc ? (
            // FG's Speak as: the GM's chat speaks (and rolls) as this creature.
            <button type="button" className="ghost" data-action="record-speak-as" title={`Speak as ${record.name} in chat`} aria-label={`Speak as ${record.name}`} onClick={() => askVoice.set(record.name)}>
              <Icon name="emote" size={15} />
            </button>
          ) : null}
          {session.role === "dm" && (given || record.source) ? (
            <button
              type="button"
              data-action="record-copy-campaign"
              title="Copy it into the campaign, to change it there (the book's stays as it is)"
              onClick={() => void actions.copyToCampaign(record, book).catch((error) => setStatus(error instanceof Error ? error.message : "Could not copy that."))}
            >
              <Icon name="import" size={15} /> Copy to campaign
            </button>
          ) : null}
          {gm && !record.source ? (
            <>
              <button type="button" className="ghost" data-action="record-duplicate" title="Duplicate: a copy, named (copy)" aria-label="Duplicate" onClick={() => void actions.duplicate(record)}>
                <Icon name="plus" size={15} />
              </button>
              <button type="button" className="ghost" data-action="record-delete" title="Delete (Undo comes up for a moment)" aria-label="Delete" onClick={() => void actions.remove(record)}>
                <Icon name="trash" size={15} />
              </button>
            </>
          ) : null}
        </span>
      </header>
      {status ? <p className="hint" role="status">{status}</p> : null}
      {gm && record.type === "item" && !record.source ? <IdentifyBar session={session} record={record} /> : null}
      {table ? <TableRollBar session={session} record={record} book={book} /> : null}
      {record.type === "pregencharsheet" || String(data.fgPath ?? "").startsWith("pregencharsheet.") ? (
        <PregenPreview session={session} record={record} book={book || linkBook} />
      ) : CoreView ? (
        <CoreView session={session} record={record} editable={editing} />
      ) : editing && !Block ? (
        table ? <TableEditor session={session} record={record} /> : <RecordFields session={session} record={record} />
      ) : (
      <>
      {Block ? <Block session={session} record={record} /> : null}
      {grouped
        ? grouped.map((group, index) => (
            <section key={index} className="record-grouped" data-record-group={group.title}>
              {group.title ? <h4>{group.title}</h4> : null}
              <table className="record-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    {group.columns.map((column) => (
                      <th key={column}>{labelOf(column)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {group.rows.map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      <td>
                        {row.link && onLink ? (
                          <a href="#" className="record-link" onClick={(event) => (event.preventDefault(), onLink("", row.link.replace(/@\*$/, ""), row.name))}>
                            {row.name}
                          </a>
                        ) : (
                          row.name
                        )}
                      </td>
                      {group.columns.map((column) => (
                        <td key={column}>{row.cells[column] ?? ""}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))
        : null}
      {table ? (
        <table className="record-table" data-record-table>
          <thead>
            <tr>
              {table.dice ? <th>{table.dice}</th> : null}
              {table.labels.map((label, index) => (
                <th key={index}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, index) => (
              <tr
                key={index}
                draggable
                data-table-row={index}
                title="Drag this result into chat, a note or a field of a sheet"
                onDragStart={(event) => {
                  // A result dragged into the chat's entry goes into the line being typed.
                  const said = row.results.filter(Boolean).join(" · ");
                  event.dataTransfer.setData(TABLE_RESULT_DRAG, said);
                  event.dataTransfer.setData("text/plain", said);
                  event.dataTransfer.effectAllowed = "copy";
                }}
              >
                {table.dice ? <td className="record-table-roll">{row.from === row.to ? row.from : `${row.from}-${row.to}`}</td> : null}
                {row.results.map((result, column) => {
                  const link = row.links[column];
                  const linkedRec = link ? session.records[link.recordname] : null;
                  const openCellLink = () => {
                    if (!link) return;
                    if (linkedRec) {
                      openLink({ kind: "record", record: linkedRec.id, label: result || linkedRec.name });
                      return;
                    }
                    if (link.recordname.includes("|")) {
                      const pipe = link.recordname.indexOf("|");
                      openRecord(link.recordname.slice(0, pipe), link.recordname.slice(pipe + 1), result || link.class);
                      return;
                    }
                    if (onLink) {
                      onLink(link.class, link.recordname, result || link.class);
                      return;
                    }
                    if (link.recordname.includes("@")) {
                      const mod = link.recordname.split("@").slice(1).join("@");
                      openRecord(mod, link.recordname, result || link.class);
                    }
                  };
                  const linkIcon = link ? listIcon(link.class === "tables" ? "table" : link.class === "battlerandom" ? "battle" : link.class || "record") : "";
                  return (
                    <td key={column}>
                      {link ? (
                        <button
                          type="button"
                          className="record-link"
                          data-table-cell-link={link.recordname}
                          title={`Open ${result || linkedRec?.name || link.class}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            openCellLink();
                          }}
                          {...slotDrag({ kind: "record", record: link.recordname, label: result || linkedRec?.name || link.class })}
                        >
                          <Icon name={linkIcon} size={13} /> {result || linkedRec?.name || link.class}
                        </button>
                      ) : (
                        result
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {Block ? null : abilities && STATS.some((stat) => abilities[stat]) ? (
        <div className="record-abilities">
          {STATS.map((stat) => (
            <span key={stat}>
              <b>{stat.slice(0, 3).toUpperCase()}</b> {abilities[stat]?.score ?? "-"}
              {abilities[stat]?.bonus !== undefined ? ` (${Number(abilities[stat]?.bonus) >= 0 ? "+" : ""}${abilities[stat]?.bonus})` : ""}
            </span>
          ))}
        </div>
      ) : null}
      {fields.length && !Block ? (
        <dl className="record-fields">
          {fields.map(([key, value]) => (
            <Fragment key={key}>
              <dt>{labelOf(key)}</dt>
              <dd>{value}</dd>
            </Fragment>
          ))}
        </dl>
      ) : null}
      {lists.map(([key, rows]) => (
        <section key={key} className="record-list">
          <h4>{labelOf(key)}</h4>
          {rows.map((row, index) => (
            <p key={index}>
              <b>{row.name}.</b> {isText(row.desc) ? <FormattedText text={row.desc} onLink={onLink} /> : row.desc}
            </p>
          ))}
        </section>
      ))}
      {(Block ? [] : texts).map(([key, value]) => (
        <section key={key} className="record-text">
          {texts.length > 1 || key !== "description" ? <h4>{labelOf(key)}</h4> : null}
          <FormattedText text={value} onLink={onLink} onOpen={openLink} />
        </section>
      ))}
      </>
      )}
    </article>
  );
}
