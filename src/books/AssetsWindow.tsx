import { useEffect, useMemo, useState, type ChangeEvent, type DragEvent } from "react";
import type { BookContents, BookInfo, Session } from "../session/useSession";
import { imageWindow } from "../table/imageWindow";
import { Icon } from "../ui/icons";
import { slotDrag } from "../ui/linkDrag";

// The GM's Assets: everything an active book, ruleset or art pack supplies, record or not, by kind (Maps,
// Images, Handouts, Portraits, Tokens, Music, Sounds, Video: how the book uses each file, else its folder) or by
// folder. A picture's preview: share it with the players, make it the table's background decal, or make it a
// map (it joins Campaign > Images and opens in the image window to edit, the same master wherever it is opened).
// Sounds and video play here, for the GM.
// This campaign: the campaign's own tokens, portraits and images (FG's campaign assets folder): a file dropped on a
// kind's folder (or its add button) is kept by the campaign; tokens and portraits are then in the art pickers
// (This campaign), images in Campaign > Images, to open and share.
type Media = { file: string; kind: string; name?: string };
type Picked = { book: BookInfo; file: string; kind: string };
const nameOf = (file: string) => file.split("/").pop()?.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ") ?? file;
const KINDS: { id: string; icon: string; hint: string }[] = [
  { id: "Maps", icon: "map", hint: "Maps: battle maps, area and dungeon maps" },
  { id: "Images", icon: "eye", hint: "Pictures and illustrations" },
  { id: "Handouts", icon: "flag", hint: "Handouts to show the players" },
  { id: "Portraits", icon: "character", hint: "Portraits of creatures and characters" },
  { id: "Tokens", icon: "target", hint: "Tokens for the table" },
  { id: "Covers", icon: "book", hint: "The book's cover" },
  { id: "Music", icon: "music", hint: "Music" },
  { id: "Sounds", icon: "sound", hint: "Sounds and ambience" },
  { id: "Video", icon: "play", hint: "Video" },
];
const order = (kind: string) => (KINDS.findIndex((item) => item.id === kind) + 1 || 99);
const isAudio = (kind: string) => kind === "Music" || kind === "Sounds";
const isVideo = (file: string) => /\.(webm|mp4)$/i.test(file);
const CAMPAIGN = "@campaign";
const CAMPAIGN_PICTURE_KINDS = new Set(["Maps", "Handouts", "Images"]);
const CAMPAIGN_KINDS: { id: string; accept: string; test: RegExp }[] = [
  { id: "Maps", accept: ".png,.jpg,.jpeg,.webp", test: /\.(png|jpe?g|webp)$/i },
  { id: "Handouts", accept: ".png,.jpg,.jpeg,.webp", test: /\.(png|jpe?g|webp)$/i },
  { id: "Images", accept: ".png,.jpg,.jpeg,.webp", test: /\.(png|jpe?g|webp)$/i },
  { id: "Portraits", accept: ".png,.jpg,.jpeg,.webp,.webm", test: /\.(png|jpe?g|webp|webm)$/i },
  { id: "Tokens", accept: ".png,.jpg,.jpeg,.webp,.webm", test: /\.(png|jpe?g|webp|webm)$/i },
];
const campaignBook = { id: CAMPAIGN, name: "This campaign", title: "This campaign" } as BookInfo;
const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes("Files");

export function AssetsWindow({ session }: { session: Session }) {
  const [books, setBooks] = useState<BookInfo[] | null>(null);
  const [bookId, setBookId] = useState("");
  const [contents, setContents] = useState<Record<string, Media[]>>({});
  const [byFolder, setByFolder] = useState(false);
  const [kind, setKind] = useState("");
  const [folder, setFolder] = useState("");
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<Picked | null>(null);
  const [status, setStatus] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const refreshAssets = async () => {
    setRefreshing(true);
    try {
      await window.kraken?.contentRefresh?.();
      const result = await session.bookFetch<{ books: BookInfo[] }>("list", { refresh: "1" });
      const active = result.books.filter((item) => item.active);
      setBooks(active);
      setContents({});
      if (bookId === CAMPAIGN) {
        const [tokens, portraits] = await Promise.all((["token", "portrait"] as const).map((art) => session.artList(art, true).catch(() => [])));
        setCampaignArt([
          ...tokens.filter((item) => item.id.startsWith(`${CAMPAIGN}/`)).map((item) => ({ file: item.id, kind: "Tokens", name: item.name })),
          ...portraits.filter((item) => item.id.startsWith(`${CAMPAIGN}/`)).map((item) => ({ file: item.id, kind: "Portraits", name: item.name })),
        ]);
      } else {
        setArtAt((n) => n + 1);
      }
    } finally {
      setRefreshing(false);
    }
  };
  const shelfKey = `${session.bookShelf.active.join("|")}@${session.contentAt}`;
  useEffect(() => {
    session
      .bookFetch<{ books: BookInfo[] }>("list")
      .then((result) => {
        const active = result.books.filter((book) => book.active);
        setBooks(active);
        setBookId((current) => (current === CAMPAIGN || active.some((book) => book.id === current) ? current : active[0]?.id ?? CAMPAIGN));
      })
      .catch(() => setBooks([]));
    setContents({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shelfKey]);
  // The campaign's own tokens and portraits (the art library's @campaign/ ids), read again after an add.
  const [campaignArt, setCampaignArt] = useState<Media[] | null>(null);
  const [artAt, setArtAt] = useState(0);
  const [dropOn, setDropOn] = useState("");
  const campaign = bookId === CAMPAIGN;
  useEffect(() => {
    if (!campaign) return;
    Promise.all((["token", "portrait"] as const).map((art) => session.artList(art).catch(() => [])))
      .then(([tokens, portraits]) =>
        setCampaignArt([
          ...tokens.filter((item) => item.id.startsWith(`${CAMPAIGN}/`)).map((item) => ({ file: item.id, kind: "Tokens", name: item.name })),
          ...portraits.filter((item) => item.id.startsWith(`${CAMPAIGN}/`)).map((item) => ({ file: item.id, kind: "Portraits", name: item.name })),
        ]),
      )
      .catch(() => setCampaignArt([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaign, artAt, session.contentAt]);
  // Its maps, handouts, and images: the campaign's own pictures (Campaign > Images, book "@own"),
  // filed under Maps, Handouts, or Images instead of lumping maps into Images.
  const campaignImages = useMemo(
    () =>
      Object.values(session.records)
        .filter((record) => record.type === "image" && (record.data as { own?: boolean; file?: unknown })?.own && typeof (record.data as { file?: unknown }).file === "string")
        .map((record) => {
          const data = record.data as { file: string; category?: string };
          const cat = data.category === "Maps" || data.category === "Handouts" || data.category === "Images" ? data.category : "Images";
          return { file: data.file, kind: cat, name: record.name };
        }),
    [session.records],
  );
  useEffect(() => {
    if (!bookId || bookId === CAMPAIGN || contents[bookId]) return;
    session
      .bookFetch<BookContents>("contents", { book: bookId })
      .then((result) => setContents((current) => ({ ...current, [bookId]: result.media ?? (result.assets ?? result.pictures.map((item) => item.file)).map((file) => ({ file, kind: "Images" })) })))
      .catch(() => setContents((current) => ({ ...current, [bookId]: [] })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookId, contents]);
  const book = campaign ? campaignBook : books?.find((item) => item.id === bookId) ?? null;
  const media = useMemo(() => (campaign ? [...(campaignArt ?? []), ...campaignImages] : contents[bookId] ?? []), [campaign, campaignArt, campaignImages, contents, bookId]);
  // The kinds this book has, in order, with their counts (only those present); the campaign's three always.
  const kinds = useMemo(() => {
    const counts = new Map<string, number>(campaign ? CAMPAIGN_KINDS.map((item) => [item.id, 0]) : []);
    for (const item of media) counts.set(item.kind, (counts.get(item.kind) ?? 0) + 1);
    return [...counts].sort((a, b) => order(a[0]) - order(b[0]) || a[0].localeCompare(b[0]));
  }, [media, campaign]);
  // Where a file shows from: a book's picture or media, the campaign's art (by id) or own picture.
  const srcOf = (item: { file: string; kind: string }, asMedia = false) =>
    campaign ? (CAMPAIGN_PICTURE_KINDS.has(item.kind) ? session.bookUrl("picture", "@own", item.file) : session.artUrl(item.file)) : session.bookUrl(asMedia ? "media" : "picture", bookId, item.file);
  const label = (item: Media) => item.name ?? nameOf(item.file);
  // Files dropped on (or chosen for) one of the campaign's kinds: kept by the campaign, then listed.
  const addFiles = (kindId: string, files: File[]) =>
    act("Adding", async () => {
      const spec = CAMPAIGN_KINDS.find((item) => item.id === kindId);
      const kraken = window.kraken;
      if (!spec) return;
      if (!kraken?.campaignAssetAdd || !kraken.ownPictureAdd) throw new Error("The campaign's assets are added in the Maelstrom VTT app.");
      const wanted = files.filter((file) => spec.test.test(file.name));
      if (!wanted.length) throw new Error(CAMPAIGN_PICTURE_KINDS.has(kindId) ? "A PNG, JPEG or WebP picture, please." : "A PNG, JPEG or WebP picture, or a WebM video, please.");
      for (const file of wanted) {
        if (CAMPAIGN_PICTURE_KINDS.has(kindId)) await kraken.ownPictureAdd(file.name, await file.arrayBuffer(), kindId as "Maps" | "Handouts" | "Images");
        else await kraken.campaignAssetAdd(kindId === "Tokens" ? "tokens" : "portraits", file.name, await file.arrayBuffer());
      }
      setArtAt(Date.now());
    });
  const dropProps = (kindId: string) => ({
    onDragOver: (event: DragEvent) => {
      if (!campaign || !hasFiles(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      setDropOn(kindId);
    },
    onDragLeave: () => setDropOn((current) => (current === kindId ? "" : current)),
    onDrop: (event: DragEvent) => {
      if (!campaign || !hasFiles(event)) return;
      event.preventDefault();
      setDropOn("");
      void addFiles(kindId, [...event.dataTransfer.files]);
    },
  });
  // A button that opens the file chooser (the input beside it, hidden): reachable by the keyboard.
  const addButton = (kindId: string) => (
    <>
      <button
        type="button"
        className="asset-add"
        title={`Add ${kindId.toLowerCase()} from this computer (or drop files on the folder): kept with the campaign`}
        aria-label={`Add ${kindId.toLowerCase()}`}
        data-action="campaign-asset-add"
        data-asset-kind={kindId}
        onClick={(event) => (event.currentTarget.nextElementSibling as HTMLInputElement | null)?.click()}
      >
        <Icon name="plus" size={16} />
      </button>
      <input
        type="file"
        multiple
        hidden
        accept={CAMPAIGN_KINDS.find((item) => item.id === kindId)?.accept}
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          void addFiles(kindId, files);
        }}
      />
    </>
  );
  // One kind and a single-kind book open straight on their files.
  const shownKind = kind || (kinds.length === 1 ? kinds[0][0] : "");
  const view = useMemo(() => {
    const wanted = search.trim().toLowerCase();
    const byName = (a: Media, b: Media) => a.file.localeCompare(b.file, undefined, { numeric: true });
    // A search: every file in the book that matches, whatever its kind or folder.
    if (wanted) return { folders: [], items: media.filter((item) => item.file.toLowerCase().includes(wanted)).sort(byName) };
    if (!byFolder) return { folders: [], items: shownKind ? media.filter((item) => item.kind === shownKind).sort(byName) : [] };
    const prefix = folder ? `${folder}/` : "";
    const folders = new Set<string>();
    const items: Media[] = [];
    for (const item of media) {
      if (!item.file.startsWith(prefix)) continue;
      const rest = item.file.slice(prefix.length);
      const slash = rest.indexOf("/");
      if (slash >= 0) folders.add(rest.slice(0, slash));
      else items.push(item);
    }
    return { folders: [...folders].sort(), items: items.sort(byName) };
  }, [media, byFolder, folder, search, shownKind]);
  const crumbs = byFolder ? (folder ? folder.split("/") : []) : shownKind && kinds.length > 1 ? [shownKind] : [];
  const goTo = (index: number) => (byFolder ? setFolder(crumbs.slice(0, index + 1).join("/")) : undefined);
  const act = async (what: string, run: () => Promise<unknown>) => {
    setStatus(`${what}…`);
    try {
      await run();
      setStatus("");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : `Could not ${what.toLowerCase()}.`);
    }
  };
  const makeMap = (item: Picked) =>
    act("Making it a map", async () => {
      const name = nameOf(item.file);
      // A map record of the campaign's own (Campaign > Images), the picture its master.
      const mine = Object.values(session.records).find((record) => record.type === "image" && (record.data as { book?: string; file?: string })?.file === item.file && (record.data as { book?: string })?.book === item.book.id);
      if (!mine) await session.op({ op: "create", input: { type: "image", name, visibility: "gm", data: { book: item.book.id, file: item.file, category: "Maps" } } });
      await imageWindow.open?.({ book: item.book.id, file: item.file, name });
    });
  const asDecal = (item: Picked) =>
    act("Setting the background", async () => {
      const kraken = window.kraken;
      if (!kraken?.addDecal) throw new Error("Backgrounds are set in the Maelstrom VTT app.");
      const response = await fetch(session.bookUrl("picture", item.book.id, item.file));
      if (!response.ok) throw new Error("That picture could not be read.");
      const made = await kraken.addDecal(item.file.split("/").pop() || "decal.webp", new Uint8Array(await response.arrayBuffer()), "decal");
      session.setTableOptions({ decal: made.id });
    });
  const pick = (next: Partial<{ book: string; byFolder: boolean; kind: string; folder: string }>) => {
    if (next.book !== undefined) setBookId(next.book);
    if (next.byFolder !== undefined) setByFolder(next.byFolder);
    setKind(next.kind ?? "");
    setFolder(next.folder ?? "");
    setPicked(null);
  };
  const tile = (item: Media) => {
    const audio = isAudio(item.kind);
    const video = isVideo(item.file);
    const dragProps =
      !audio && !video && book
        ? slotDrag({
            kind: "picture",
            book: campaign ? (CAMPAIGN_PICTURE_KINDS.has(item.kind) ? "@own" : "@art") : book.id,
            file: item.file,
            label: label(item),
          })
        : {};
    return (
      <button
        key={item.file}
        type="button"
        className={picked?.file === item.file ? "asset on" : "asset"}
        data-asset={item.file}
        data-asset-kind={item.kind}
        title={!audio && !video ? `${item.file} (drag into a Campaign Book, Story, or Module Export)` : item.file}
        onClick={() => book && setPicked({ book, file: item.file, kind: item.kind })}
        {...dragProps}
      >
        {audio ? (
          <span className="asset-icon">
            <Icon name={item.kind === "Music" ? "music" : "sound"} size={36} />
          </span>
        ) : video ? (
          <video src={srcOf(item, true)} muted preload="metadata" />
        ) : (
          <img src={srcOf(item)} alt="" loading="lazy" />
        )}
        <span>{label(item)}</span>
      </button>
    );
  };
  const pictureOf = picked && !isAudio(picked.kind) && !isVideo(picked.file);
  return (
    <div className="assets-window" data-assets>
      <div className="assets-head">
        <select aria-label="Book" value={bookId} onChange={(event) => pick({ book: event.target.value })}>
          <option value={CAMPAIGN}>This campaign</option>
          {(books ?? []).map((item) => (
            <option key={item.id} value={item.id}>
              {item.title || item.name}
            </option>
          ))}
        </select>
        <button type="button" className="ghost" data-action="assets-view" title={byFolder ? "By folder, as the book keeps them: click to show by kind" : "By kind (maps, images, tokens, sounds...): click to show by folder"} onClick={() => pick({ byFolder: !byFolder })}>
          {byFolder ? "By folder" : "By kind"}
        </button>
        {session.role === "dm" ? (
          <button type="button" className="ghost" data-action="assets-refresh" disabled={refreshing} title="Re-read your campaign assets and packs folders for newly added files" onClick={() => void refreshAssets()}>
            {refreshing ? "Refreshing…" : "Refresh"}
          </button>
        ) : null}
        <input type="search" placeholder="Search" aria-label="Search assets" value={search} onChange={(event) => setSearch(event.target.value)} />
      </div>
      {books && books.length === 0 && !campaign ? <p className="hint">No book is active: make your books and art packs active in Modules.</p> : null}
      {!search ? (
        <nav className="assets-crumbs" aria-label={byFolder ? "Folder" : "Kind"}>
          <button type="button" data-folder="" onClick={() => pick({})}>
            {book?.title || book?.name || "Book"}
          </button>
          {crumbs.map((name, index) => (
            <button key={index} type="button" data-folder={crumbs.slice(0, index + 1).join("/")} onClick={() => goTo(index)}>
              {name}
            </button>
          ))}
        </nav>
      ) : null}
      {status ? <p className="hint">{status}</p> : null}
      <div className="assets-body">
        {!byFolder && !search && !shownKind && kinds.length > 1 ? (
          <div className="books-kinds assets-kinds" role="list">
            {kinds.map(([name, count]) => {
              const known = KINDS.find((item) => item.id === name);
              return (
                <div key={name} role="listitem" className={campaign && dropOn === name ? "assets-kind drop" : "assets-kind"} {...dropProps(name)}>
                  <button type="button" className="books-kind-tile" data-asset-kind={name} title={campaign ? `${known?.hint ?? name}: drop files here to keep them with the campaign` : known?.hint ?? name} onClick={() => pick({ kind: name })}>
                    <Icon name={known?.icon ?? "folder"} size={40} />
                    <b>{name}</b>
                    <small>{count}</small>
                  </button>
                  {campaign ? addButton(name) : null}
                </div>
              );
            })}
          </div>
        ) : (
          <div className={campaign && dropOn === shownKind ? "assets-grid drop" : "assets-grid"} {...(campaign && shownKind ? dropProps(shownKind) : {})}>
            {campaign && shownKind && !search ? addButton(shownKind) : null}
            {view.folders.map((name) => (
              <button key={name} type="button" className="asset-folder" data-asset-folder={name} onClick={() => setFolder(folder ? `${folder}/${name}` : name)}>
                <Icon name="open" size={22} />
                <span>{name}</span>
              </button>
            ))}
            {view.items.map(tile)}
            {(campaign ? campaignArt : books?.length && contents[bookId]) && !view.folders.length && !view.items.length ? <p className="hint">{campaign ? "Nothing here yet: drop files here, or add them with the plus." : "Nothing here."}</p> : null}
          </div>
        )}
        {picked ? (
          <aside className="asset-preview" data-asset-preview={picked.file}>
            <dl>
              <dt>Book</dt>
              <dd>{picked.book.title || picked.book.name}</dd>
              <dt>Kind</dt>
              <dd>{picked.kind}</dd>
              <dt>{picked.book.id === CAMPAIGN ? "Name" : "Path"}</dt>
              <dd>{picked.book.id === CAMPAIGN ? label({ file: picked.file, kind: picked.kind, name: media.find((item) => item.file === picked.file)?.name }) : picked.file.replace(/\/[^/]+$/, "")}</dd>
            </dl>
            {isAudio(picked.kind) ? (
              <audio key={picked.file} src={srcOf(picked, true)} controls autoPlay data-asset-audio />
            ) : isVideo(picked.file) ? (
              <video key={picked.file} src={srcOf(picked, true)} controls loop muted autoPlay />
            ) : (
              <img src={srcOf(picked)} alt={nameOf(picked.file)} />
            )}
            <div className="asset-actions">
              {campaign && CAMPAIGN_PICTURE_KINDS.has(picked.kind) ? (
                <button type="button" data-action="asset-open" title="Open it in the image window (walls, doors, lights, paint), the same image wherever it is opened" onClick={() => void act("Opening", async () => imageWindow.open?.({ book: "", file: picked.file, name: label(picked), own: true }))}>
                  Open
                </button>
              ) : null}
              {campaign && CAMPAIGN_PICTURE_KINDS.has(picked.kind) ? (
                <button type="button" data-action="asset-share" title="Show the players this picture (a tab on their screens)" onClick={() => void act("Sharing", async () => session.showImage("@own", picked.file, label(picked)))}>
                  Share
                </button>
              ) : null}
              {campaign && !CAMPAIGN_PICTURE_KINDS.has(picked.kind) ? <p className="hint">Give it to a character or creature from its {picked.kind === "Tokens" ? "token" : "portrait"} picker (This campaign); players get it once it is in use.</p> : null}
              {!campaign && pictureOf && picked.kind !== "Tokens" && picked.kind !== "Portraits" ? (
                <button type="button" data-action="asset-map" title="Make it a map: it joins Campaign > Images and opens to edit (walls, doors, lights, paint), the same image wherever it is opened" onClick={() => void makeMap(picked)}>
                  Make it a map
                </button>
              ) : null}
              {!campaign && pictureOf ? (
                <button type="button" data-action="asset-share" title="Show the players this picture (a tab on their screens)" onClick={() => void act("Sharing", async () => session.showImage(picked.book.id, picked.file, nameOf(picked.file)))}>
                  Share
                </button>
              ) : null}
              {!campaign && pictureOf && picked.kind !== "Tokens" ? (
                <button type="button" data-action="asset-decal" title="The table's background decal (behind everything when no map is up)" onClick={() => void asDecal(picked)}>
                  Set as background
                </button>
              ) : null}
              <button type="button" className="ghost" onClick={() => setPicked(null)}>
                Close
              </button>
            </div>
          </aside>
        ) : null}
      </div>
    </div>
  );
}
