const party = require("../party.cjs");
const fs = require("fs");
const { out, needTable, string, number, object } = require("./toolSupport.cjs");

const TOOLS = [
  {
    name: "kraken_books",
    description:
      "The GM's books, as FG's Library: the Fantasy Grounds modules on this computer that fit the campaign's ruleset (rulebooks, adventures), read inside Kraken. action list (every module that fits: id, title, category, hasBook, adventure, active, shared, forPlayers); activate / deactivate (book: active for this campaign, as FG's Activation; a player's book starts shared, the GM's books (monsters, the GM's guide, adventures) do not); contents (book: its chapters, sections and pages, and its pictures and maps); page (book, page: a page as its blocks, each with its words as formatted text and HTML; edited: true when the GM changed it); page-set (book, page, blocks, title: change a page as the GM does with its lock open (FG's reference page): kept with the campaign, the book's file untouched, every seat reading the book sees it); page-revert (book, page: the book's own page again); contents-set (book, chapters: the book's contents as the GM changes them with the contents' lock open: chapters [{ name, sections: [{ name, pages: [{ id, name }] }] }] in order; pages added, renamed, moved, taken out; a page with no id is a new, empty page (its id comes back); kept with the campaign); contents-revert (book: the book's own contents again; pages added are gone); share / unshare (book: the players may read it, or not; never an adventure, whose pictures and maps the GM shows one at a time with show); show (book, file, name, to: show the players (or only those named in to) a picture or map from it; it opens as a tab on their screens); hide (id, or \"all\"); shared (what the players have now); sound (book, page, soundAction bind: a sound for one of the page's sound links, key = the link's data-sound-key; unbind (key); add: a sound in the story after a paragraph, block = its index (-1 at the top); remove (id); sound = a sound or folder id, as kraken_sound list); sounds (every sound kept in the books); find (text: words to look for inside every active book, as Books' Search inside books: pages, story entries and records' words, case and accents aside; at most limit (default 50) hits, a name match before a match in the text, each with book, bookTitle, kind page (page: its id, for page) / record (path, for kraken_record_duplicate or the book's record window) / picture (file), name, match name|text and snippet (at, length: the match in it); player: what that player would find, only the books shared with them).",
    inputSchema: object(
      {
        action: { type: "string", enum: ["list", "activate", "deactivate", "contents", "page", "share", "unshare", "show", "hide", "shared", "sound", "sounds", "page-set", "page-revert", "contents-set", "contents-revert", "picture-add", "find"] },
        path: string("picture-add: a PNG, JPEG or WebP picture on this computer, kept with the campaign (then show it: book \"@own\", file as answered)"),
        text: string("find: the words to look for inside every active book (two letters or more)"),
        player: string("find: a player's name, to search only what that player may read"),
        limit: number("find: at most this many hits (default 50)"),
        chapters: { type: "array", items: { type: "object" }, description: "contents-set: [{ name, sections: [{ name, pages: [{ id?, name }] }] }], as contents gives them; a page without an id is added, empty" },
        blocks: { type: "array", items: { type: "object" }, description: "page-set: the page's blocks in order: { kind: text, text (FG formatted text), frame? } | { kind: twocol, text, text2 } | { kind: header, text } | { kind: picture, file (a picture of this book), caption, scale 10-200 (percent of the picture's own size), align } | { kind: textpic, side left|right, file, caption, scale, text } | { kind: links, links: [quick-slot links: a book page, a picture, a record, a sound...] }" },
        title: string("page-set: the page's title (else as it was)"),
        soundAction: { type: "string", enum: ["bind", "unbind", "add", "remove"] },
        key: string("A sound link's key (bind, unbind)"),
        block: number("The paragraph a sound goes after (add); -1 for the top"),
        sound: string("A sound or folder id (bind, add)"),
        label: string("What the sound is called on the page"),
        book: string("A book's id (from list)"),
        page: string("A page's id (from contents)"),
        file: string("A picture's file in the book (from contents or a page)"),
        name: string("What the players see the picture called"),
        to: { type: "array", items: { type: "string" }, description: "show: only these players (their names), as the picture's Show to menu or the picture dropped on a player's portrait; none, everyone" },
        id: string("A shown picture's id (hide), or all"),
        search: string("Part of a title or category (list)"),
      },
      ["action"],
    ),
    async run(args, ctx) {
      const table = needTable(ctx);
      const action = args.action;
      if (action === "list") {
        const wanted = String(args.search ?? "").toLowerCase();
        return out(table.books().filter((item) => !wanted || `${item.title} ${item.category}`.toLowerCase().includes(wanted)));
      }
      if (action === "find") return out(await table.findInBooks(String(args.text ?? ""), { player: args.player ? String(args.player) : "", limit: args.limit }));
      if (action === "activate" || action === "deactivate") return out(await table.activateBook(args.book, action === "activate"));
      if (action === "contents") return out(await table.bookContents(args.book));
      if (action === "page") return out(await table.bookPage(args.book, args.page));
      // FG's reference page unlocked and changed: kept with the campaign, the book's own file untouched.
      if (action === "page-set") {
        const before = await table.bookPage(args.book, args.page);
        return out(table.editBookPage({ book: args.book, page: args.page, action: "set", name: args.title ?? before.name, blocks: Array.isArray(args.blocks) ? args.blocks : before.blocks }));
      }
      if (action === "page-revert") return out(table.editBookPage({ book: args.book, page: args.page, action: "revert" }));
      if (action === "contents-set" || action === "contents-revert") {
        await table.bookContents(args.book);
        return out(table.editBookContents({ book: args.book, action: action === "contents-set" ? "set" : "revert", chapters: args.chapters }));
      }
      if (action === "share" || action === "unshare") return out(await table.shareBook(args.book, action === "share"));
      // A picture of the GM's kept by the campaign (Images > This campaign, as a file dropped there): path on this
      // computer. Then show it with book "@own" and the file it answers.
      if (action === "picture-add") {
        if (!ctx.ownPictureAdd) throw new Error("Adding a picture needs the GM's Kraken.");
        const file = String(args.path ?? "");
        if (!/\.(png|jpe?g|webp)$/i.test(file)) throw new Error("path: a PNG, JPEG or WebP picture on this computer.");
        return out(ctx.ownPictureAdd(require("path").basename(file), fs.readFileSync(file)));
      }
      if (action === "show") return out(table.showImage(args.book, args.file, args.name, args.to));
      if (action === "sound") return out(table.setBookSound({ ...args, action: args.soundAction, id: args.id }));
      if (action === "sounds") return out(table.bookSounds());
      if (action === "hide") return out(table.hideImage(args.id ?? "all"));
      return out(table.shelf());
    },
  },
  {
    name: "kraken_campaign_assets",
    description:
      "The campaign's own assets, as the Assets window's This campaign (FG's campaign assets folder): tokens, portraits and images kept by the hosted campaign in its folder (Documents/Maelstrom VTT/Campaigns/<campaign>/Assets/tokens and /portraits; images are its own pictures in its Maps folder), going with it when it is exported. action list (kind tokens, portraits or images; none: all three): tokens and portraits with their art id (give it to a record as data.token or data.portrait with kraken_record_update, or pick it in the art picker under This campaign), images with their record id and show { book \"@own\", file } (kraken_books show shares one). action add (kind, path: a file on this computer; a token or portrait is a PNG, JPEG, WebP or WebM, an image a PNG, JPEG or WebP): copied into the kind's folder (the same picture keeps its file, another of the same name is numbered), and its id or show answered. Players get a token or portrait only once it is used where they see it (a token on the map, a portrait on a sheet they can see), and an image once it is shared.",
    inputSchema: object(
      {
        action: { type: "string", enum: ["list", "add"] },
        kind: { type: "string", enum: ["tokens", "portraits", "images"] },
        path: string("add: the file on this computer to copy into the campaign's assets"),
      },
      ["action"],
    ),
    run(args, ctx) {
      needTable(ctx);
      if (!ctx.campaignAssets) throw new Error("The campaign's assets need the GM's Maelstrom.");
      if (args.action === "add") {
        if (!args.kind) throw new Error("kind: tokens, portraits or images.");
        const file = String(args.path ?? "");
        if (!file) throw new Error("path: the file on this computer.");
        return out(ctx.campaignAssets.add(args.kind, require("path").basename(file), fs.readFileSync(file)));
      }
      return out(ctx.campaignAssets.list(args.kind));
    },
  },
  {
    name: "kraken_party_order",
    description:
      "The party's watch order and marching formation, as FG's party sheet Order tab: a 7 by 7 grid (x and y from -3 to 3; with the party facing up, y 3 is the front) and three watches. action place (character, x, y: into a slot; onto another member swaps them), remove (character), watch (character, watch 1 to 3, or 0 for none), fill (columns 1, 2 or 3: the unplaced members into a column that wide from the front, then around the middle), rotate (direction left or right: the formation and its facing a quarter turn), clear. Returns the order: marching (front to back), watches, formation { facing 0 up 1 right 2 down 3 left, slots }.",
    inputSchema: object(
      {
        action: { type: "string", enum: ["place", "remove", "watch", "fill", "rotate", "clear"] },
        character: string("A party member's id or name"),
        x: number("Slot column, -3 (left) to 3 (right)"),
        y: number("Slot row, -3 (back) to 3 (front)"),
        watch: number("1 to 3, or 0 for none"),
        columns: number("1, 2 or 3 abreast"),
        direction: { type: "string", enum: ["left", "right"] },
      },
      ["action"],
    ),
    run(args, ctx) {
      const table = needTable(ctx);
      const wanted = String(args.character ?? "").toLowerCase();
      const found = wanted ? table.records.list({ type: "character" }).find((record) => record.id === args.character || record.name.toLowerCase() === wanted) : null;
      if (wanted && !found) throw new Error(`No character "${args.character}".`);
      return out(party.changeOrder(table, table.seat, { ...args, id: found?.id }));
    },
  },
  {
    name: "kraken_draw",
    description: "Drawing on the open scene, for everyone, as the map toolbar's pen, and the GM's paint (the map editor's Paint tab): action list (the lines: id, who drew it, colour, width, points, shape, fill, group), draw (points: [x, y, x, y, ...] in scene pixels, colour #rrggbb, width; the GM also: shape free, line, rect or ellipse (points: two corners), poly (closed), fill #rrggbb and fillAlpha 0..1, alpha 0..1, group: a layer group (made if new; a group players may not see keeps its paint with the GM)), resize (id, points: a shape's two points moved, as its handles dragged), erase (id), clear (every line). Shapes, for players too (the pen's shapes, in their colour, measured as drawn): line, arrow (direction and aim), rect (a square: two corners), circle (its centre, then a point on its edge: the radius), cone (its point, then the middle of its far end; as wide there as it is long).",
    inputSchema: object(
      {
        action: { type: "string", enum: ["list", "draw", "resize", "erase", "clear"] },
        points: { type: "array", items: { type: "number" }, description: "x, y, x, y, ... in scene pixels" },
        color: string("#rrggbb"),
        width: number("Line width in scene pixels"),
        id: string("A line's id (erase)"),
        shape: { type: "string", enum: ["free", "line", "arrow", "rect", "ellipse", "circle", "cone", "poly"] },
        fill: string("#rrggbb fill (rect, ellipse, poly)"),
        fillAlpha: number("0..1"),
        alpha: number("Line opacity 0..1"),
        group: string("Layer group"),
      },
      ["action"],
    ),
    run(args, ctx) {
      const table = needTable(ctx);
      if (args.action === "draw") return out(table.map.draw({ points: args.points, color: args.color, width: args.width, shape: args.shape, fill: args.fill, fillAlpha: args.fillAlpha, alpha: args.alpha, group: args.group }, table.seat));
      if (args.action === "resize") return out(table.map.reshape(String(args.id ?? ""), args.points, table.seat));
      if (args.action === "erase") {
        table.map.erase(String(args.id ?? ""), table.seat);
        return out({ erased: args.id });
      }
      if (args.action === "clear") {
        table.map.clearDrawings(table.seat);
        return out({ cleared: true });
      }
      return out(table.map.drawings());
    },
  },
  {
    name: "kraken_quickslots",
    description: "A seat's quick slots (the bar along the bottom of the table: four pages of twelve things kept at hand, the page shown opened with a click or F1-F12): the GM's, or a player's by name. Read them (48: page 1 is 0-11, page 2 12-23, page 3 24-35, page 4 36-47), or set slots to a list of up to 48 (null for an empty slot; a shorter list leaves the rest empty): { kind: book, book (id), page (id, optional), label } | { kind: picture, book, file, label } | { kind: sheet, record (character id), label } | { kind: dice, formula (3d6, 1d20+2), label } (rolled with a click, as dice dropped on it from the tray) | { kind: macro, text (a chat line: /roll 4d6k3), label } (run as if typed) | { kind: window, window (a desktop window's kind: cards, notes, party, tracker, dice...), title, payload (optional), label } | { kind: scene, adventure (an open adventure's name, kraken_scenes), scene (its scene id), label } (a map, as the map window's pin: back on the table with a click) (opens that window, as its title-bar anchor dragged to the slot). press: a slot's index (0-47; on its page F1-F12) uses it as the seat's click does (the GM's own bar). page: the page (1-4) the GM's bar shows, as its arrows.",
    inputSchema: object({
      seat: string("A player's name; empty for the GM"),
      slots: { type: "array", description: "Up to 48 slots (four pages of twelve), or leave out to read" },
      press: number("The GM's slot to use (0-47: page 1 is 0-11), as its click or F-key (F1 on page 1 is 0)"),
      page: number("The page (1-4) the GM's bar shows, as its arrows or the wheel over its page number"),
      dock: { type: "string", enum: ["bottom", "top", "left", "right"], description: "The GM's bar docked along that edge (left and right: upright), as its grip's right-click menu" },
      locked: { type: "boolean", description: "The GM's bar locked where it is (no drag), or unlocked" },
      upright: { type: "boolean", description: "The GM's bar, when loose: standing upright, or flat" },
    }),
    async run(args, ctx) {
      if (Number.isInteger(args.press)) return out(await ctx.ui({ kind: "quickslots", action: "press", index: args.press }));
      if (Number.isInteger(args.page)) {
        if (args.page < 1 || args.page > 4) throw new Error("page is 1 to 4.");
        return out(await ctx.ui({ kind: "quickslots", action: "page", page: args.page - 1 }));
      }
      if (args.dock || typeof args.locked === "boolean" || typeof args.upright === "boolean") return out(await ctx.ui({ kind: "quickslots", action: "bar", ...(args.dock ? { dock: args.dock } : {}), ...(typeof args.locked === "boolean" ? { locked: args.locked } : {}), ...(typeof args.upright === "boolean" ? { upright: args.upright } : {}) }));
      return out(needTable(ctx).quickSlots(args.seat || "@gm", args.slots));
    },
  },
  {
    name: "kraken_getting_started",
    description:
      "The GM's Getting started checklist (a card on the table, bottom right, beside the sidebar) and the guided tour. state: the campaign's steps (campaign, book, map, invite, character, fight, dice), each done or not (ticked by the table's real state and kept once done), and whether the card shows. open: show the card again (as Settings > Table & Tools > Show the checklist again). dismiss: close it (as its X). tick: tick a step by hand (invite: the players were told the address). tour: start the tour at stop (1-6: sidebar, map window, chat and dice, combat tracker, party sheet, Settings), as the card's or Settings' Take the tour; tour-close ends it.",
    inputSchema: object({
      action: { type: "string", enum: ["state", "open", "dismiss", "tick", "tour", "tour-close"] },
      step: string("tick: the step's id (invite)"),
      stop: number("tour: the stop to start at (1-6; 1 when left out)"),
    }, ["action"]),
    async run(args, ctx) {
      if (!ctx.ui) throw new Error("The checklist is on the GM's screen (the Maelstrom app).");
      const stop = Number.isInteger(args.stop) ? args.stop - 1 : undefined;
      return out(await ctx.ui({ kind: "getting-started", action: args.action, ...(args.step ? { step: args.step } : {}), ...(stop !== undefined ? { stop } : {}) }));
    },
  },
];

module.exports = { TOOLS };
