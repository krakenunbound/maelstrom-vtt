const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { modulePicture, prepareModule } = require("../importers/fgModule.cjs");
const { isCampaignArt } = require("../campaignAssets.cjs");
const { WEB_ROOT, serveWeb, sendMedia, streamFile } = require("./web.cjs");

// art: the GM's portraits and tokens (artLibrary.cjs), served to the table.
// decals, wallpapers: the background decals and desktop tiles the GM can
// choose from (decals.cjs).
// sounds: the GM's sounds (sounds.cjs): one-shots, effects, ambience and music.
// A seat's own portrait or token (/art/upload): the kinds the art library shows, each checked by its first bytes.
const UPLOAD_KINDS = {
  ".png": (b) => b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])),
  ".jpg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  ".jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  ".gif": (b) => b.subarray(0, 4).toString("latin1") === "GIF8",
  ".webp": (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP",
  ".webm": (b) => b.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])),
};
const UPLOAD_MAX = 25 * 1024 * 1024;
const UPLOAD_PER_SEAT = 200;

// Keep campaign data scoped to this host. Pictures and triggers can change between requests.
function createTableHttp({
  webRoot, art, decals, wallpapers, gmIcons, towers, dicePacks, tiles, sounds, books, ruleset,
  studioPicture, ownMaps, playerArt, hiddenFor, clients, lingering, theater, tokenArt, shelf, activeBookId, seesImage,
  shelfView, fits, canRead, shelfFor, canSeePicture, pageFor, searchBook, findInBooks, contentsFor,
  records, artForCharacter, map, seesRecordArt, campaignArtUsed, send, broadcast, packTriggers,
  currentPictures, currentTriggers,
}) {
  // Pictures for image layers that came with a map (an FG module's layers, a
  // bundle's tiles): copied into the tile library once, then placed by id.
  function storeTiles(list) {
    if (!tiles || !Array.isArray(list)) return [];
    const out = [];
    for (const entry of list) {
      if (!entry || typeof entry !== "object") continue;
      const { bytes, file, ...tile } = entry;
      try {
        if (bytes && file) out.push({ ...tile, src: tiles.add(file, Buffer.from(bytes)).id });
        else if (tile.src && tiles.has(tile.src)) out.push(tile);
      } catch {
        /* a picture the library refuses (too big, not a picture) is left off */
      }
    }
    return out;
  }

  // The campaign's own maps (a picture of the GM's, made a map in Map Studio or
  // from Assets): its file in the campaign's Maps folder, its master by a scene
  // id from its name, so it is one map wherever it is opened.
  const ownMapId = (file) => `own-${String(file).toLowerCase().replace(/\.[a-z0-9]+$/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60)}`;
  const ownMapFile = (file) => {
    const name = path.basename(String(file ?? ""));
    if (!ownMaps || !/\.(png|jpe?g|webp)$/i.test(name)) return null;
    const full = path.join(ownMaps.folder(), name);
    return fs.existsSync(full) ? full : null;
  };
  // Authorize both active seats and lingering seats (brief disconnect grace) so in-flight HTTP loads never 403/404 mid-reconnect.
  const findClient = (token) => {
    if (!token) return null;
    for (const item of clients.values()) if (item.assetToken === token) return item;
    if (lingering) {
      for (const held of lingering.values()) if (held.client?.assetToken === token) return held.client;
    }
    return null;
  };
  const visibleTheaterActs = () => (theater?.viewFor ? theater.viewFor({ role: "player" }).acts : []);
  const theaterAllowsOwnPicture = (file) => Boolean(file) && visibleTheaterActs().some((act) => act.backdropKind === "picture" && act.backdropId === `@own|${file}`);
  const theaterAllowsBookPicture = (book, file) => Boolean(book && file) && visibleTheaterActs().some((act) => act.backdropKind === "picture" && act.backdropId === `${book}|${file}`);
  const theaterAllowsRecord = (recordId) =>
    Boolean(recordId) &&
    visibleTheaterActs().some(
      (act) =>
        (act.backdropKind === "image" && act.backdropId === recordId) ||
        (Array.isArray(act.spotlight) && act.spotlight.some((m) => m.visible && m.recordId === recordId)),
    );
  const gmOf = (url) => {
    const client = findClient(url.searchParams.get("token") || "");
    return client?.role === "dm" ? client : null;
  };

  const onRequest = (req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    // One of the campaign's own maps: its picture (the painted one when Map Studio painted it), or as a map bundle.
    if (req.method === "GET" && (url.pathname === "/table/own-map" || url.pathname === "/table/own-picture")) {
      const file = ownMapFile(url.searchParams.get("file"));
      // A player sees one of the campaign's own pictures once the GM has shared it with them (a handout).
      const asker = findClient(url.searchParams.get("token") || "");
      const askedFile = url.searchParams.get("file") || "";
      const sharedOwn = Boolean(
        asker &&
          file &&
          url.pathname === "/table/own-picture" &&
          (shelf.shared.has("__campaign__") || shelf.images.some((item) => item.book === "@own" && item.file === askedFile && seesImage(asker, item)) || theaterAllowsOwnPicture(askedFile)),
      );
      if ((!gmOf(url) && !sharedOwn) || !file) {
        res.writeHead(gmOf(url) || sharedOwn ? 404 : 403, { "Cache-Control": "no-store" });
        res.end();
        return;
      }
      const id = ownMapId(path.basename(file));
      const painted = studioPicture?.(id) ?? null;
      const picture = painted ?? fs.readFileSync(file);
      const ext = painted ? ".webp" : path.extname(file).toLowerCase();
      if (url.pathname === "/table/own-picture") {
        res.writeHead(200, { "Content-Type": { ".png": "image/png", ".webp": "image/webp" }[ext] ?? "image/jpeg", "Cache-Control": "no-store" });
        res.end(picture);
        return;
      }
      require("sharp")(picture, { limitInputPixels: 200_000_000 })
        .metadata()
        .then((meta) => {
          const { zipSync, strToU8 } = require("fflate");
          const name = path.basename(file).replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").trim() || "Map";
          const scene = { _id: id, name, width: meta.width, height: meta.height, padding: 0, backgroundColor: "#000000", grid: { size: 100, type: 1, distance: 5, units: "ft", color: "#000000", alpha: 0.25 }, background: { src: `map${ext}` }, walls: [], lights: [], tokens: [], notes: [] };
          const bytes = zipSync({ "bundle.json": strToU8(JSON.stringify({ adventureData: { name, scenes: [scene] } })), [`map${ext}`]: new Uint8Array(picture) }, { level: 0 });
          res.writeHead(200, { "Content-Type": "application/zip", "Content-Length": bytes.length, "Cache-Control": "no-store" });
          res.end(Buffer.from(bytes));
        })
        .catch(() => {
          res.writeHead(415, { "Cache-Control": "no-store" });
          res.end("That picture could not be read.");
        });
      return;
    }
    // An FG module's maps as a map bundle, for the GM's Library (its scenes' pins and FX seeded here).
    if (req.method === "GET" && url.pathname === "/table/fg-maps") {
      const client = findClient(url.searchParams.get("token") || "");
      if (!client || client.role !== "dm") {
        res.writeHead(403, { "Cache-Control": "no-store" });
        res.end();
        return;
      }
      // The book by id, name or title, as the Library reads it (the shelf's file); active books only.
      const asked = String(url.searchParams.get("module") || "");
      if (books && !activeBookId(asked)) {
        res.writeHead(403, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
        res.end(`${books?.info(asked)?.title ?? (asked.split(/[\\/]/).pop() || "That book")} is not active in this campaign: make it active in Modules first.`);
        return;
      }
      const wanted = require("../library.cjs").resolved(asked);
      prepareModule(wanted).then(() => {
      try {
        const { fgModuleBundle } = require("../importers/fgMaps.cjs");
        // One map (the Library's choice), or the module's maps.
        const one = String(url.searchParams.get("only") || "");
        const file = String(url.searchParams.get("file") || "").slice(0, 300);
        // An image Map Studio painted shows its painted picture, wherever it is opened.
        const picture = (id) => studioPicture?.(id) ?? null;
        const bundle = fgModuleBundle(wanted, file ? { file, all: true, picture, ...(one ? { only: [one] } : {}) } : one ? { only: [one], all: true, picture } : { picture });
        for (const [id, extra] of Object.entries(bundle.extras)) map.seed(id, { ...extra, tiles: storeTiles(extra.tiles) });
        res.writeHead(200, { "Content-Type": "application/zip", "Content-Length": bundle.bytes.length, "Cache-Control": "no-store" });
        res.end(Buffer.from(bundle.bytes));
      } catch (error) {
        res.writeHead(404, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
        res.end(error instanceof Error ? error.message : "No maps.");
      }
      }).catch((error) => {
        // The book could not be made ready: answered, never left hanging.
        if (res.headersSent) return res.end();
        res.writeHead(500, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
        res.end(error instanceof Error ? error.message : "The book could not be read.");
      });
      return;
    }
    if (req.method === "GET" && url.pathname === "/table/image") {
      const asker = findClient(url.searchParams.get("token") || "");
      // A player is never sent the picture of a map the GM has not shared with them (Share off, or shared with others).
      // A picture the GM preloaded is asked for by its hash (v); else the table's own.
      // Never serve a different scene's bytes when the caller requested a specific content hash.
      const wantedHash = url.searchParams.get("v") || "";
      const isContentHash = /^[a-f0-9]{16}$/.test(wantedHash);
      const { image, preloaded } = currentPictures();
      const pre = preloaded && wantedHash === preloaded.hash && (!image || image.hash !== wantedHash) ? preloaded : null;
      const live = image && (!isContentHash || image.hash === wantedHash) ? image : null;
      const allowed = Boolean(asker) && (asker.role === "dm" || Boolean(pre) || !hiddenFor(asker));
      const served = pre ?? live;
      if (!allowed || !served) {
        res.writeHead(404, { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" });
        res.end();
        return;
      }
      const etag = served.etag || (served.etag = `"${served.bytes.length}-${crypto.createHash("sha1").update(served.bytes.subarray(0, 65536)).digest("hex").slice(0, 12)}"`);
      if (req.headers["if-none-match"] === etag && !req.headers.range) {
        res.writeHead(304, { ETag: etag, "Cache-Control": "private, max-age=3600", "Access-Control-Allow-Origin": "*" });
        res.end();
        return;
      }
      // An animated map is a video: the browser asks for it in ranges to play and loop it.
      const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ""));
      if (range && (range[1] || range[2])) {
        const size = served.bytes.length;
        const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
        const end = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
        if (start >= size || start > end) {
          res.writeHead(416, { "Content-Range": `bytes */${size}`, "Access-Control-Allow-Origin": "*" });
          res.end();
          return;
        }
        res.writeHead(206, { "Content-Type": served.mime, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": end - start + 1, "Accept-Ranges": "bytes", ETag: etag, "Cache-Control": "private, max-age=3600", "Access-Control-Allow-Origin": "*" });
        res.end(served.bytes.subarray(start, end + 1));
        return;
      }
      res.writeHead(200, {
        "Content-Type": served.mime,
        "Content-Length": served.bytes.length,
        "Accept-Ranges": "bytes",
        ETag: etag,
        "Cache-Control": "private, max-age=3600",
        "Access-Control-Allow-Origin": "*",
      });
      res.end(served.bytes);
      return;
    }
    // The art library: a list for the pickers, and the files themselves.
    // The GM's FG character wizards' pictures (electron/wizardArt.cjs), to every seat.
    if (req.method === "GET" && url.pathname === "/wizard-art") {
      const allowed = Boolean(findClient(url.searchParams.get("token") || ""));
      const ext = url.searchParams.get("ext") || "";
      const file = url.searchParams.get("file") || "";
      const art = require("../wizardArt.cjs");
      const found = allowed ? art.wizardArt(ext, file) : null;
      if (!found) {
        res.writeHead(404, { "Cache-Control": "no-store" });
        res.end();
        return;
      }
      // ink=1: a page's art as ink on nothing, for the wizard's dark page (electron/inkArt.cjs).
      void (url.searchParams.get("ink") === "1" ? art.wizardArtInked(ext, file, found) : Promise.resolve(found)).then((picture) => {
        res.writeHead(200, { "Content-Type": picture.mime, "Content-Length": picture.bytes.length, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" });
        res.end(picture.bytes);
      }, () => {
        if (res.headersSent) return res.end();
        res.writeHead(500, { "Cache-Control": "no-store" });
        res.end();
      });
      return;
    }
    // The GM's FG character wizards' words (electron/extLua.cjs): a call of the
    // extension's own script, its icon names resolved to pictures (files).
    if (req.method === "GET" && url.pathname === "/wizard-text") {
      const allowed = Boolean(findClient(url.searchParams.get("token") || ""));
      let body = null;
      try {
        const ext = url.searchParams.get("ext") || "";
        const { callExtension, iconFile, extensionString } = require("../extLua.cjs");
        const fn = url.searchParams.get("fn") || "";
        const args = JSON.parse(url.searchParams.get("args") || "[]");
        // "@string": one of the extension's strings by name.
        const values = !allowed ? null : fn === "@string" ? [extensionString(ext, String(args[0] ?? ""))] : callExtension(ext, fn, args);
        if (values) body = { values, files: values.map((value) => (value ? iconFile(ext, value) : null)) };
      } catch {
        body = null;
      }
      res.writeHead(body ? 200 : 404, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": body ? "private, max-age=3600" : "no-store" });
      res.end(JSON.stringify(body ?? { values: [] }));
      return;
    }
    // A seat's own portrait or token from their computer (the art picker's From my computer): kept with the
    // campaign under their name, and in the art library, so everyone at the table sees it.
    if (req.method === "POST" && url.pathname === "/art/upload") {
      const client = findClient(url.searchParams.get("token") || "");
      const answer = (code, body) => {
        if (res.headersSent) return;
        res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
        res.end(JSON.stringify(body));
      };
      const kind = url.searchParams.get("kind") === "token" ? "token" : "portrait";
      const given = String(url.searchParams.get("name") || "");
      const ext = path.extname(given).toLowerCase();
      if (!client || !art?.idOf || !playerArt) return answer(404, { error: "Pictures cannot be added here." });
      if (!UPLOAD_KINDS[ext]) return answer(415, { error: "A portrait is a PNG, WebP, JPEG or GIF picture, or a WebM video." });
      const chunks = [];
      let size = 0;
      req.on("data", (chunk) => {
        size += chunk.length;
        if (size > UPLOAD_MAX) {
          answer(413, { error: "That file is too big (25 MB at most)." });
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on("end", () => {
        if (size > UPLOAD_MAX) return;
        const bytes = Buffer.concat(chunks);
        if (!UPLOAD_KINDS[ext](bytes)) return answer(415, { error: "That file is not the picture its name says." });
        const clean = (value, fallback, length) => String(value).replace(/[^\p{L}\p{N} _.,()'-]/gu, "").replace(/^[.\s]+/, "").trim().slice(0, length) || fallback;
        const who = clean(client.role === "dm" ? "GM" : client.name, "Player", 40);
        const base = clean(path.basename(given, path.extname(given)), kind, 80);
        try {
          const dir = path.join(playerArt.folder(kind), who);
          fs.mkdirSync(dir, { recursive: true });
          if (fs.readdirSync(dir).length >= UPLOAD_PER_SEAT) return answer(409, { error: `You have ${UPLOAD_PER_SEAT} pictures here already: ask the GM to tidy them (Folders).` });
          let file = `${base}${ext}`;
          for (let n = 2; fs.existsSync(path.join(dir, file)); n++) file = `${base} ${n}${ext}`;
          fs.writeFileSync(path.join(dir, file), bytes);
          const id = art.idOf(path.join(dir, file));
          return id ? answer(200, { id }) : answer(500, { error: "The picture was kept but could not be listed." });
        } catch (error) {
          return answer(500, { error: `Could not keep that picture: ${error.message}` });
        }
      });
      return;
    }
    if (req.method === "GET" && (url.pathname === "/art/list" || url.pathname === "/art/file")) {
      const asker = findClient(url.searchParams.get("token") || "");
      // The campaign's own tokens and portraits (@campaign/): the GM's to pick from; a player gets one in use only.
      const wantedId = url.searchParams.get("id") || "";
      const withheld = url.pathname === "/art/file" && asker && asker.role !== "dm" && isCampaignArt(wantedId) && !campaignArtUsed(asker, wantedId);
      if (!asker || !art || withheld) {
        res.writeHead(withheld ? 403 : 404, { "Cache-Control": "no-store" });
        res.end();
        return;
      }
      if (url.pathname === "/art/list") {
        if (asker.role === "dm" && url.searchParams.get("refresh") === "1") {
          require("../artPacks.cjs").forget?.();
          art.forget?.();
          broadcast({ type: "content-refreshed", at: Date.now() });
        }
        const kind = url.searchParams.get("kind");
        const listed = art.list(kind === "portrait" || kind === "token" ? kind : undefined);
        const body = JSON.stringify(asker.role === "dm" ? listed : listed.filter((item) => !isCampaignArt(item.id)));
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
        res.end(body);
        return;
      }
      const found = art.file(url.searchParams.get("id") || "");
      if (!found) {
        res.writeHead(404, { "Cache-Control": "no-store" });
        res.end();
        return;
      }
      // A picture in an art pack: its bytes, read from the pack.
      if (found.read) {
        const bytes = found.read();
        if (!bytes) {
          res.writeHead(404, { "Cache-Control": "no-store" });
          res.end();
          return;
        }
        sendMedia(req, res, { bytes }, found.mime, "private, max-age=3600");
        return;
      }
      fs.stat(found.path, (error, stat) => {
        if (res.destroyed || res.writableEnded) return;
        if (error) {
          res.writeHead(404);
          res.end();
          return;
        }
        sendMedia(req, res, { path: found.path, size: stat.size }, found.mime, "private, max-age=3600");
      });
      return;
    }
    // Books: the list, a book's contents, a page, a picture and a cover. The GM
    // reads every book; a player those the GM shares, and the pictures shown.
    if (req.method === "GET" && url.pathname.startsWith("/book/")) {
      const client = findClient(url.searchParams.get("token") || "");
      const book = url.searchParams.get("book") || "";
      const nothing = () => {
        res.writeHead(404, { "Cache-Control": "no-store" });
        res.end();
      };
      if (!client || !books) return nothing();
      const json = (value) => {
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
        res.end(JSON.stringify(value));
      };
      const picture = (found) => {
        if (!found) return nothing();
        res.writeHead(200, { "Content-Type": found.mime, "Content-Length": found.bytes.length, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" });
        res.end(found.bytes);
      };
      try {
        if (url.pathname === "/book/list") {
          if (client.role === "dm" && url.searchParams.get("refresh") === "1") {
            books.refresh?.();
            for (const [ws, seat] of clients) send(ws, { type: "books", ...shelfView(seat) });
            broadcast({ type: "content-refreshed", at: Date.now() });
          }
          return json({ books: shelfFor(client), ruleset, ...shelfView(client) });
        }
        // The words of every book this seat may read (Books' Search inside books).
        if (url.pathname === "/book/find") {
          findInBooks(client, url.searchParams.get("q") || "").then(json, () => nothing());
          return;
        }
        // A book's cover, for Modules (the GM chooses what to make active); its content needs it active.
        if (url.pathname === "/book/cover") return canRead(client, book) || (client.role === "dm" && fits(books?.info(book))) ? void Promise.resolve(books.coverSmall ? books.coverSmall(book) : books.cover(book)).then(picture, () => nothing()) : nothing();
        if (url.pathname === "/book/picture") {
          const file = url.searchParams.get("file") || "";
          return canSeePicture(client, book, file) || theaterAllowsBookPicture(book, file) ? picture(books.picture(book, file)) : nothing();
        }
        // A book's sound or video file: the GM's, in Assets, from an active book.
        if (url.pathname === "/book/media") return client.role === "dm" && books.media && canRead(client, book) ? picture(books.media(book, url.searchParams.get("file") || "")) : nothing();
        // A link in a book's record (book: its id, or the module's name a record's fgPath ends in): where it goes.
        if (url.pathname === "/book/link" && books.link) {
          const found = books.list().find((info) => info.id === book || info.name === book || info.title === book);
          if (!found || !canRead(client, found.id)) return nothing();
          const file = books.file?.(found.id);
          const allowBook = client.role === "dm" ? null : (bookId) => canRead(client, bookId);
          (file ? prepareModule(file) : Promise.resolve())
            .then(() => {
              const target = books.link(found.id, url.searchParams.get("class") || "", url.searchParams.get("recordname") || "", allowBook);
              if (!target) return nothing();
              if (client.role !== "dm" && (!target.book || !canRead(client, target.book))) return nothing();
              return json(target);
            })
            .catch(() => nothing());
          return;
        }
        if (!canRead(client, book)) return nothing();
        // A record a page links to (a creature, spell, item...), as FG opens it from the book.
        if (url.pathname === "/book/record") {
          const file = books.file?.(book);
          (file ? prepareModule(file) : Promise.resolve())
            .then(() => {
              const found = books.record(book, url.searchParams.get("path") || "");
              return found ? json(found) : nothing();
            })
            .catch(() => nothing());
          return;
        }
        // A book's words searched (FG's search finds names and keywords; this reads every page): up to 40 pages,
        // each with a few words around the first match.
        if (url.pathname === "/book/search") {
          const file = books.file?.(book);
          (file ? prepareModule(file) : Promise.resolve())
            .then(() => json(searchBook(client, book, url.searchParams.get("q") || "")))
            .catch(() => nothing());
          return;
        }
        if (url.pathname === "/book/contents" || url.pathname === "/book/page") {
          // A book's module converted first, off this thread (once), so the table never waits on it.
          const file = books.file?.(book);
          (file ? prepareModule(file) : Promise.resolve())
            .then(() => json(url.pathname === "/book/contents" ? contentsFor(book) : pageFor(client, book, url.searchParams.get("page") || "")))
            .catch(() => nothing());
          return;
        }
      } catch {
        return nothing();
      }
      return nothing();
    }
    // Sounds: the GM's list, and the files for every seat (with ranges, so music can seek).
    if (req.method === "GET" && (url.pathname === "/sound/list" || url.pathname === "/sound/file")) {
      const client = findClient(url.searchParams.get("token") || "");
      if (!client || !sounds || (url.pathname === "/sound/list" && client.role !== "dm")) {
        res.writeHead(404, { "Cache-Control": "no-store" });
        res.end();
        return;
      }
      if (url.pathname === "/sound/list") {
        if (url.searchParams.get("refresh") === "1") {
          sounds.forget?.();
          broadcast({ type: "content-refreshed", at: Date.now() });
        }
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
        res.end(JSON.stringify({ sounds: sounds.list(), groups: sounds.groups(), folder: sounds.folder, triggers: currentTriggers(), packTriggers: packTriggers(), packs: sounds.packs?.() ?? [] }));
        return;
      }
      // A sound's id, or a folder (a sound pin or quick slot heard on a player's own screen): one of its sounds.
      const asked = url.searchParams.get("id") || "";
      const direct = sounds.file(asked);
      const picked = !direct && asked ? sounds.pick?.(asked) : null;
      const found = direct ?? (picked?.id ? sounds.file(picked.id) : null);
      if (!found) {
        res.writeHead(404, { "Cache-Control": "no-store" });
        res.end();
        return;
      }
      const resolvedId = picked?.id || asked;
      // Never cache sound files in the browser HTTP cache: soundEngine already caches decoded AudioBuffers
      // in memory until Refresh, and max-age=3600 caused replaced pack sounds to keep playing old audio.
      const soundCache = "no-store";
      const soundExtra = { "X-Sound-Id": resolvedId, "Access-Control-Expose-Headers": "X-Sound-Id" };
      // A sound pack's: streamed from the pack by range when it is stored (as build-sound-packs makes them: a long
      // loop is never read whole), else its bytes unpacked.
      if (found.pack) {
        const packs = require("../artPacks.cjs");
        let at = null;
        let bytes = null;
        try {
          at = packs.locate(found.pack, found.entry);
          if (at && at.method !== 0) bytes = packs.read(found.pack, found.entry);
        } catch {
          /* the pack went away */
        }
        if (!at) {
          res.writeHead(404, { "Cache-Control": "no-store" });
          res.end();
          return;
        }
        if (bytes) {
          res.setHeader("X-Sound-Id", resolvedId);
          res.setHeader("Access-Control-Expose-Headers", "X-Sound-Id");
          sendMedia(req, res, { bytes }, found.mime, soundCache);
          return;
        }
        const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ""));
        let start = 0;
        let end = at.size - 1;
        if (range && (range[1] || range[2])) {
          start = range[1] ? Number(range[1]) : Math.max(0, at.size - Number(range[2]));
          end = range[1] && range[2] ? Math.min(at.size - 1, Number(range[2])) : at.size - 1;
          if (start >= at.size || start > end) {
            res.writeHead(416, { "Content-Range": `bytes */${at.size}` });
            res.end();
            return;
          }
          res.writeHead(206, { "Content-Type": found.mime, "Content-Range": `bytes ${start}-${end}/${at.size}`, "Content-Length": end - start + 1, "Accept-Ranges": "bytes", "Cache-Control": soundCache, "X-Content-Type-Options": "nosniff", ...soundExtra });
        } else res.writeHead(200, { "Content-Type": found.mime, "Content-Length": at.size, "Accept-Ranges": "bytes", "Cache-Control": soundCache, "X-Content-Type-Options": "nosniff", ...soundExtra });
        streamFile(found.pack, res, { start: at.offset + start, end: at.offset + end });
        return;
      }
      fs.stat(found.path, (error, stat) => {
        if (res.destroyed || res.writableEnded) return;
        if (error) {
          res.writeHead(404);
          res.end();
          return;
        }
        const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
        if (range && (range[1] || range[2])) {
          const start = range[1] ? Number(range[1]) : Math.max(0, stat.size - Number(range[2]));
          const end = range[1] && range[2] ? Math.min(stat.size - 1, Number(range[2])) : stat.size - 1;
          if (start >= stat.size || start > end) {
            res.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
            res.end();
            return;
          }
          res.writeHead(206, { "Content-Type": found.mime, "Content-Length": end - start + 1, "Content-Range": `bytes ${start}-${end}/${stat.size}`, "Accept-Ranges": "bytes", "Cache-Control": soundCache, ...soundExtra });
          streamFile(found.path, res, { start, end });
          return;
        }
        res.writeHead(200, { "Content-Type": found.mime, "Content-Length": stat.size, "Accept-Ranges": "bytes", "Cache-Control": soundCache, ...soundExtra });
        streamFile(found.path, res);
      });
      return;
    }
    // Dice packs (Documents/Maelstrom VTT/Dice): their sets and pictures, for every seat (each picks its own dice).
    if (req.method === "GET" && (url.pathname === "/dice/packs" || url.pathname === "/dice/file")) {
      const token = url.searchParams.get("token") || "";
      const clientEntry = token ? [...clients.entries()].find(([, item]) => item.assetToken === token) : null;
      const clientWs = clientEntry?.[0] ?? null;
      const client = clientEntry?.[1] ?? findClient(token);
      if (url.pathname === "/dice/packs" && client?.role === "dm" && dicePacks && url.searchParams.get("refresh") === "1") {
        dicePacks.refresh();
        broadcast({ type: "dice-packs-updated" }, clientWs);
      }
      const found = client && dicePacks ? (url.pathname === "/dice/packs" ? { list: dicePacks.list().map(({ problems, ...pack }) => (client.role === "dm" ? { ...pack, problems } : pack)) } : dicePacks.file(url.searchParams.get("id") || "")) : null;
      if (!found) {
        res.writeHead(404, { "Cache-Control": "no-store" });
        res.end();
        return;
      }
      if (found.list) {
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
        res.end(JSON.stringify(found.list));
        return;
      }
      const etag = `"${found.bytes.length}-${crypto.createHash("sha1").update(found.bytes.subarray(0, 65536)).digest("hex").slice(0, 12)}"`;
      if (req.headers["if-none-match"] === etag) {
        res.writeHead(304, { ETag: etag, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" });
        res.end();
        return;
      }
      res.writeHead(200, { "Content-Type": found.mime, "Content-Length": found.bytes.length, ETag: etag, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" });
      res.end(found.bytes);
      return;
    }
    // Background decals and wallpapers: the list for the GM's picker, and the pictures for every seat.
    const pictures = { "/decal/list": decals, "/decal/file": decals, "/wallpaper/list": wallpapers, "/wallpaper/file": wallpapers, "/gmicon/list": gmIcons, "/gmicon/file": gmIcons, "/tower/list": towers, "/tower/file": towers, "/tile/list": tiles, "/tile/file": tiles };
    if (req.method === "GET" && Object.hasOwn(pictures, url.pathname)) {
      const library = pictures[url.pathname];
      const client = findClient(url.searchParams.get("token") || "");
      if (url.pathname.endsWith("/list") && client?.role === "dm" && library && url.searchParams.get("refresh") === "1") {
        library.forget?.();
        broadcast({ type: "content-refreshed", at: Date.now() });
      }
      const found = client && library ? (url.pathname.endsWith("/list") ? (client.role === "dm" ? { list: library.list() } : null) : library.file(url.searchParams.get("id") || "")) : null;
      if (!found) {
        res.writeHead(404, { "Cache-Control": "no-store" });
        res.end();
        return;
      }
      if (found.list) {
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
        res.end(JSON.stringify(found.list));
        return;
      }
      // sendMedia enables HTTP Range / 206 so looping .webm/.mp4 Stage backdrops work across Chrome, Firefox & Safari.
      sendMedia(req, res, { bytes: found.bytes }, found.mime, "private, max-age=3600");
      return;
    }
    // A creature's picture from its module (an NPC's token or portrait). A seat
    // may have it when it can see the record, a visible token of it, or a live Stage spotlight/backdrop.
    if (req.method === "GET" && url.pathname === "/table/record-art") {
      const client = findClient(url.searchParams.get("token") || "");
      const record = client ? records.get(url.searchParams.get("record") || "") : null;
      const allowed = Boolean(record) && (seesRecordArt(client, record, url.searchParams.get("kind") === "card") || theaterAllowsRecord(record.id));
      const kind = url.searchParams.get("kind") === "portrait" ? "picture" : url.searchParams.get("kind") === "card" ? "card" : "token";
      // A character's: its token (or portrait, or its race and class's), from the art library, as a still;
      // the party's token (the party sheet's) the same way.
      // Any other record's picture the GM gave it from the art library (a creature's own token) the same way.
      const libraryPicture = Boolean(art) && ["token", "picture", "portrait"].some((key) => typeof record?.data?.[key] === "string" && art.has(record.data[key]));
      if (allowed && (record.type === "character" || record.type === "party" || libraryPicture) && art) {
        const data = record.data ?? {};
        const wanted = kind === "picture" ? [data.portrait, data.picture, data.token] : [data.token, data.portrait, data.picture];
        const hasBookPic = wanted.some((item) => typeof item === "string" && item.includes("@") && !item.startsWith("@"));
        const id = [...wanted, !hasBookPic && record.type === "character" ? artForCharacter(data) : null].find((item) => typeof item === "string" && art.has(item));
        const still = id && /\.webm$/i.test(id) && art.has(id.replace(/\.webm$/i, ".png")) ? id.replace(/\.webm$/i, ".png") : id;
        const campaignBlocked = Boolean(still && isCampaignArt(still) && client.role !== "dm" && !campaignArtUsed(client, still));
        const file = still && !campaignBlocked ? art.file(still) : null;
        if (file) {
          let bytes;
          try {
            bytes = file.read ? file.read() : fs.readFileSync(file.path);
            if (!bytes) throw new Error("gone");
          } catch {
            res.writeHead(404, { "Cache-Control": "no-store" });
            res.end();
            return;
          }
          sendMedia(req, res, { bytes }, file.mime, "private, max-age=300");
          return;
        }
      }
      // A creature with no picture of its own (nor its book's): one of its kind from the character art, its
      // portrait or its token as asked (a goblin's face for a goblin; the same one each time).
      if (allowed && record.type !== "character" && record.type !== "party" && !(record.data?.token || record.data?.picture || record.data?.portrait) && art?.creature) {
        const face = art.creature(record, record.id, kind === "picture" ? "portrait" : "token");
        const file = face ? art.file(face) : null;
        if (file) {
          let bytes;
          try {
            bytes = file.read ? file.read() : fs.readFileSync(file.path);
          } catch {
            bytes = null;
          }
          if (bytes) {
            sendMedia(req, res, { bytes }, file.mime, "private, max-age=300");
            return;
          }
        }
      }
      // A player's own record (a note, their character) may show a picture from
      // the module it came from or a book shared with them, never from the GM's other modules.
      // An item in a character's gear (row: its inventory key): the picture its item brought from its book.
      const row = url.searchParams.get("row");
      const reference = row ? record?.data?.inventorylist?.[row]?.picture : record?.data?.[kind] || record?.data?.picture || record?.data?.token;
      const named = String(reference ?? "").split("@")[1]?.trim() ?? "";
      const namedBook = named && books ? books.list().find((info) => info.id === named || info.name === named || info.title === named) : null;
      const canReadNamed = Boolean(namedBook && canRead(client, namedBook.id)) || (Boolean(named) && canRead(client, named));
      const isPlayerEditable = record?.type === "character" || record?.type === "note";
      const reaches =
        !named ||
        client?.role === "dm" ||
        (Boolean(record?.source) && named === record.source) ||
        (!isPlayerEditable && !record?.owner) ||
        canReadNamed;
      const picture = allowed && reaches ? modulePicture(reference, record.source) : null;
      if (!picture) {
        res.writeHead(404, { "Cache-Control": "no-store" });
        res.end();
        return;
      }
      sendMedia(req, res, { bytes: picture.bytes }, picture.mime, "private, max-age=3600");
      return;
    }
    if (req.method === "GET" && url.pathname === "/table/token") {
      const allowed = Boolean(findClient(url.searchParams.get("token") || ""));
      const art = allowed ? tokenArt.get(url.searchParams.get("id") || "") : null;
      if (!art) {
        res.writeHead(404, { "Cache-Control": "no-store" });
        res.end();
        return;
      }
      sendMedia(req, res, { bytes: art.bytes }, art.mime, "private, max-age=3600");
      return;
    }
    if ((req.method === "GET" || req.method === "HEAD") && serveWeb(req, url, res, webRoot)) return;
    res.writeHead(404, { "Access-Control-Allow-Origin": "*" });
    res.end();
  };
  // No request can take the table down: a bad one (a malformed address, a file
  // gone from the disk) gets an error answer, and the table plays on.
  const server = http.createServer((req, res) => {
    try {
      onRequest(req, res);
    } catch {
      if (!res.headersSent) res.writeHead(400, { "Cache-Control": "no-store" });
      res.end();
    }
  });
  return { server, storeTiles, ownMapId, ownMapFile };
}

module.exports = { WEB_ROOT, createTableHttp };
