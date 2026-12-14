import { categoryOf, categoryOrder } from "../../shared/records/categorize.mjs";
import { useEffect, useState } from "react";
import type { BookInfo, Session } from "../session/useSession";
import { imageWindow } from "../table/imageWindow";
import { Icon } from "../ui/icons";

type CampaignImageCategory = "Maps" | "Handouts" | "Images";
type ImportKind = CampaignImageCategory | "NPC" | "Portraits" | "Tokens";
const CAMPAIGN_CATEGORIES: CampaignImageCategory[] = ["Maps", "Handouts", "Images"];
const IMPORT_LABELS: Record<ImportKind, string> = {
  Maps: "Map",
  Handouts: "Handout",
  Images: "Image",
  NPC: "NPC (Portrait + Token)",
  Portraits: "Portrait",
  Tokens: "Token",
};
function campaignCategoryOf(data: { book?: string; file?: string; own?: boolean; category?: string }): CampaignImageCategory {
  if (data.category === "Maps" || data.category === "Handouts" || data.category === "Images") return data.category;
  return !data.own && data.book ? "Maps" : "Images";
}
function cleanName(filename: string): string {
  return filename.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").trim() || "Untitled";
}

// FG's Images & Maps (the sidebar's Campaign > Images): every picture of
// every active book, maps and handouts, each under its book. A click opens it
// in the image window: the same master wherever it is opened (its walls,
// doors, lights, paint and effects), the GM's alone until put in play.
export function ImagesList({ session }: { session: Session }) {
  const [books, setBooks] = useState<BookInfo[] | null>(null);
  const [search, setSearch] = useState("");
  const [mapsOnly, setMapsOnly] = useState(false);
  const [importAs, setImportAs] = useState<ImportKind>("Maps");
  const [status, setStatus] = useState("");
  const [dropping, setDropping] = useState(false);
  // Campaign imports: import a picture as a Map, Handout, Image, NPC (creates NPC + portrait + token),
  // Portrait, or Token so each lands in the right category instead of dumping everything into Images.
  const addPictures = async (files: File[], asKind: ImportKind = importAs) => {
    const allowVideo = asKind === "Portraits" || asKind === "Tokens";
    const matcher = allowVideo ? /\.(png|jpe?g|webp|webm)$/i : /\.(png|jpe?g|webp)$/i;
    const pictures = files.filter((file) => matcher.test(file.name));
    if (!pictures.length) return setStatus(allowVideo ? "A PNG, JPEG, WebP or WebM file, please." : "A PNG, JPEG or WebP picture, please.");
    const kraken = window.kraken;
    if (!kraken?.ownPictureAdd || !kraken.campaignAssetAdd) return setStatus("Campaign imports are available in the Maelstrom VTT desktop app.");
    try {
      for (const file of pictures) {
        const bytes = await file.arrayBuffer();
        if (asKind === "Maps" || asKind === "Handouts" || asKind === "Images") {
          await kraken.ownPictureAdd(file.name, bytes, asKind);
        } else if (asKind === "Portraits" || asKind === "Tokens") {
          await kraken.campaignAssetAdd(asKind === "Tokens" ? "tokens" : "portraits", file.name, bytes);
        } else if (asKind === "NPC") {
          const portrait = await kraken.campaignAssetAdd("portraits", file.name, bytes);
          const token = await kraken.campaignAssetAdd("tokens", file.name, bytes);
          await session.op({
            op: "create",
            input: {
              type: "npc",
              name: cleanName(file.name),
              visibility: "gm",
              data: { portrait: portrait.id, token: token.id, picture: portrait.id },
            },
          });
        }
      }
      if (asKind === "NPC") {
        setStatus(pictures.length === 1 ? `${cleanName(pictures[0].name)} imported as an NPC (see Campaign > NPCs) with portrait and token.` : `${pictures.length} NPCs imported (see Campaign > NPCs) with portraits and tokens.`);
      } else if (asKind === "Portraits" || asKind === "Tokens") {
        setStatus(pictures.length === 1 ? `${pictures[0].name} saved to This campaign > ${asKind} (available in Assets and art pickers).` : `${pictures.length} files saved to This campaign > ${asKind}.`);
      } else {
        const label = IMPORT_LABELS[asKind].toLowerCase();
        setStatus(pictures.length === 1 ? `${pictures[0].name} imported as a ${label} under This campaign > ${asKind}.` : `${pictures.length} files imported under This campaign > ${asKind}.`);
      }
    } catch (caught) {
      setStatus(caught instanceof Error ? caught.message : "That file could not be imported.");
    }
  };
  const setRecordCategory = (record: { id: string; data: Record<string, unknown> }, next: CampaignImageCategory) => {
    void session.op({ op: "update", id: record.id, patch: { data: { ...record.data, category: next } } });
  };
  const shelfKey = `${session.bookShelf.active.join("|")}@${session.contentAt}`;
  useEffect(() => {
    session
      .bookFetch<{ books: BookInfo[] }>("list")
      .then((result) => setBooks(result.books.filter((book) => book.active)))
      .catch(() => setBooks([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shelfKey]);
  useEffect(() => {
    for (const book of books ?? []) session.libraryAction("list", { module: book.name, kind: "image", search });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [books, search]);
  // Every picture of the active books, each with its kind (Maps, Portraits, Handouts, Illustrations, Tokens,
  // Pictures: shared/records/categorize.mjs) and its book's own category; filtered, then grouped by kind or by book.
  const [typeWanted, setTypeWanted] = useState("");
  const [bookWanted, setBookWanted] = useState("");
  const [groupBy, setGroupBy] = useState<"type" | "book">("type");
  // The campaign's own pictures & maps (Campaign > Images), categorized as Maps, Handouts, or Images.
  const allCampaignImages = Object.values(session.records)
    .filter((record) => record.type === "image" && typeof (record.data as { file?: unknown })?.file === "string")
    .map((record) => {
      const typed = record as typeof record & { data: { book: string; file: string; own?: boolean; category?: string } };
      return { record: typed, category: campaignCategoryOf(typed.data) };
    })
    .filter(({ record }) => (!search || record.name.toLowerCase().includes(search.toLowerCase())) && (record.data.own || (books ?? []).some((book) => book.id === record.data.book)))
    .sort((a, b) => a.record.name.localeCompare(b.record.name));
  const visibleCampaignImages = allCampaignImages.filter(({ category }) => (!mapsOnly || category === "Maps") && (!typeWanted || category === typeWanted));
  const campaignGroups = CAMPAIGN_CATEGORIES.map((cat) => [cat, visibleCampaignImages.filter((item) => item.category === cat)] as const).filter(([, list]) => list.length > 0);
  type Item = NonNullable<(typeof session.library)[string]>[number];
  const everything = (books ?? []).flatMap((book) =>
    (session.library[`${book.name}|image`] ?? []).map((item: Item) => ({ item, book, ...categoryOf({ type: "image", name: item.name, data: { fgCategory: item.category ?? "", image: item.map ? { grid: "on" } : {} } } as never) })),
  );
  const shownItems = everything.filter((row) => (!mapsOnly || row.item.map) && (!bookWanted || row.book.id === bookWanted));
  const countMap = shownItems.reduce((counts, row) => counts.set(row.category, (counts.get(row.category) ?? 0) + 1), new Map<string, number>());
  for (const item of allCampaignImages) {
    if (mapsOnly && item.category !== "Maps") continue;
    if (bookWanted) continue;
    countMap.set(item.category, (countMap.get(item.category) ?? 0) + 1);
  }
  const typeCounts = [...countMap].sort((a, b) => categoryOrder(a[0], b[0]));
  const picked = shownItems.filter((row) => !typeWanted || row.category === typeWanted);
  type Row = (typeof picked)[number];
  const sections: { key: string; title: string; book?: string; type?: string; groups: [string, Row[]][] }[] = [];
  const grouped = new Map<string, Map<string, Row[]>>();
  for (const row of picked) {
    const head = groupBy === "type" ? row.category : row.book.id;
    const sub = groupBy === "type" ? (row.sub && row.sub !== row.category ? row.sub : "") : row.category;
    const inHead = grouped.get(head) ?? new Map<string, Row[]>();
    inHead.set(sub, [...(inHead.get(sub) ?? []), row]);
    grouped.set(head, inHead);
  }
  for (const [head, subs] of [...grouped].sort((a, b) => (groupBy === "type" ? categoryOrder(a[0], b[0]) : 0))) {
    const book = groupBy === "book" ? (books ?? []).find((item) => item.id === head) : undefined;
    sections.push({ key: head, title: book ? book.title || book.name : head, book: book?.name, type: groupBy === "type" ? head : undefined, groups: [...subs].sort((a, b) => (a[0] === "" ? -1 : b[0] === "" ? 1 : groupBy === "book" ? categoryOrder(a[0], b[0]) : a[0].localeCompare(b[0]))) });
  }
  const openRecord = async (record: { name: string; data: { book: string; file: string; own?: boolean } }) => {
    setStatus(`Opening ${record.name}…`);
    try {
      await imageWindow.open?.({ book: record.data.book ?? "", file: record.data.file, name: record.name, own: record.data.own });
      setStatus("");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not open it.");
    }
  };
  const open = async (book: BookInfo, name: string) => {
    setStatus(`Opening ${name}…`);
    try {
      const opened = await imageWindow.open?.({ book: book.name, name });
      setStatus(opened?.onTable ? `${name} is the table's map now: it is open there.` : "");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not open it.");
    }
  };
  return (
    <div className="records-window single images-list" data-images-list>
      <section className="records-main">
        <div className="records-head">
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search" aria-label="Search images" />
          <label className="images-maps-only" title="Only the maps (with a grid, walls or a map category)">
            <input type="checkbox" checked={mapsOnly} onChange={(event) => setMapsOnly(event.target.checked)} /> Maps only
          </label>
          {typeCounts.length > 1 ? (
            <select aria-label="Type" data-filter="type" value={typeWanted} onChange={(event) => setTypeWanted(event.target.value)} title="Show one kind of picture">
              <option value="">All kinds</option>
              {typeCounts.map(([name, count]) => (
                <option key={name} value={name}>
                  {name} ({count})
                </option>
              ))}
            </select>
          ) : null}
          {(books ?? []).length > 1 ? (
            <select aria-label="Book" data-filter="book" value={bookWanted} onChange={(event) => setBookWanted(event.target.value)} title="Show one book's">
              <option value="">All books</option>
              {(books ?? []).map((book) => (
                <option key={book.id} value={book.id}>
                  {book.title || book.name}
                </option>
              ))}
            </select>
          ) : null}
          <button type="button" className="ghost" data-action="images-group" title={groupBy === "type" ? "Grouped by kind: click to group by book" : "Grouped by book: click to group by kind"} onClick={() => setGroupBy(groupBy === "type" ? "book" : "type")}>
            {groupBy === "type" ? "By kind" : "By book"}
          </button>
        </div>
        {status ? <p className="hint">{status}</p> : null}
        <div className="records-list">
          {/* This campaign's own pictures: maps of the GM's and handouts dropped here (or added from the computer),
              each shared with the players with its share button. */}
          <section
            data-images-book="campaign"
            className={dropping ? "images-drop on" : "images-drop"}
            onDragOver={(event) => {
              if (!window.kraken || ![...event.dataTransfer.items].some((item) => item.kind === "file")) return;
              event.preventDefault();
              setDropping(true);
            }}
            onDragLeave={() => setDropping(false)}
            onDrop={(event) => {
              if (!window.kraken || !event.dataTransfer.files.length) return;
              event.preventDefault();
              event.stopPropagation();
              setDropping(false);
              void addPictures([...event.dataTransfer.files]);
            }}
          >
            <h4>
              This campaign
              {window.kraken ? (
                <span className="images-import-bar">
                  <button
                    type="button"
                    className="ghost"
                    data-action="new-blank-map"
                    title="Create an instant blank gridded tactical map for zero-prep encounters"
                    onClick={() => window.dispatchEvent(new Event("kraken:new-blank-map"))}
                  >
                    <Icon name="map" size={14} /> Blank Grid Map
                  </button>
                  <select
                    className="images-import-as"
                    aria-label="Import as"
                    data-import-as
                    value={importAs}
                    title="Choose what dropped or imported files become (Map, Handout, Image, NPC, Portrait, or Token)"
                    onChange={(event) => setImportAs(event.target.value as ImportKind)}
                  >
                    {(Object.keys(IMPORT_LABELS) as ImportKind[]).map((kind) => (
                      <option key={kind} value={kind}>
                        Import as: {IMPORT_LABELS[kind]}
                      </option>
                    ))}
                  </select>
                  <label className="ghost images-add-btn" title={`Import files from this computer as ${IMPORT_LABELS[importAs]} (or drop files here)`}>
                    <Icon name="import" size={14} />
                    <span>Import</span>
                    <input
                      type="file"
                      accept={importAs === "Portraits" || importAs === "Tokens" ? "image/png,image/jpeg,image/webp,video/webm" : "image/png,image/jpeg,image/webp"}
                      multiple
                      hidden
                      data-action="images-add"
                      onChange={(event) => {
                        const files = [...(event.target.files ?? [])];
                        event.target.value = "";
                        void addPictures(files);
                      }}
                    />
                  </label>
                </span>
              ) : null}
            </h4>
            {campaignGroups.length ? (
              campaignGroups.map(([cat, list]) => (
                <div key={cat} data-campaign-category={cat}>
                  <h5>{cat}</h5>
                  <div className="library-maps">
                    {list.map(({ record, category }) => {
                      const shown = record.data.own ? session.bookShelf.images.find((item) => item.book === "@own" && item.file === record.data.file) : undefined;
                      return (
                        <div key={record.id} className="library-map-own">
                          <button type="button" className="library-map" data-image={record.name} data-image-record={record.id} title={`Open ${record.name}`} onClick={() => void openRecord(record)}>
                            <img src={record.data.own ? session.ownPictureUrl(record.data.file) : session.bookUrl("picture", record.data.book, record.data.file)} alt="" loading="lazy" />
                            <span>{record.name}</span>
                          </button>
                          {record.data.own ? (
                            <select
                              className="library-map-kind"
                              aria-label={`Category for ${record.name}`}
                              data-image-kind={record.id}
                              value={category}
                              title="Change category (Map, Handout, or Image)"
                              onChange={(event) => setRecordCategory(record, event.target.value as CampaignImageCategory)}
                            >
                              <option value="Maps">Map</option>
                              <option value="Handouts">Handout</option>
                              <option value="Images">Image</option>
                            </select>
                          ) : null}
                          {record.data.own ? (
                            <button
                              type="button"
                              className="ghost icon-only"
                              data-action="images-share-own"
                              aria-pressed={Boolean(shown)}
                              aria-label={shown ? `Stop sharing ${record.name}` : `Share ${record.name} with the players`}
                              title={shown ? "Shared: the players have it as a tab. Click to stop sharing" : "Share with the players (a tab on their screens)"}
                              onClick={() => (shown ? session.hideImage(shown.id) : session.showImage("@own", record.data.file, record.name))}
                            >
                              <Icon name={shown ? "eye-off" : "share"} size={15} />
                            </button>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            ) : (
              <p className="hint">
                {allCampaignImages.length
                  ? "No campaign files match the current filter."
                  : `Drop files here or click Import to add them as ${IMPORT_LABELS[importAs]}.`}
              </p>
            )}
          </section>
          {books && books.length === 0 ? <p className="hint empty-state"><b>No book is active</b>Make one active in Modules.</p> : null}
          {sections.map((section) => (
            <section key={section.key} data-images-book={section.book ?? section.key} data-images-type={section.type ?? undefined}>
              <h4>{section.title}</h4>
              {section.groups.map(([group, list]) => (
                <div key={group}>
                  {group ? <h5>{group}</h5> : null}
                  <div className="library-maps">
                    {list.map(({ item, book }) => (
                      <button key={`${book.id}|${item.path}`} type="button" className="library-map" data-image={item.name} title={`Open ${item.name} (only you see it until you put it in play)`} onClick={() => void open(book, item.name)}>
                        <img src={session.bookUrl("picture", book.id, item.file ?? "")} alt="" loading="lazy" />
                        <span>
                          {item.name}
                          {item.map ? <small className="hint"> map</small> : null}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </section>
          ))}
        </div>
      </section>
    </div>
  );
}
