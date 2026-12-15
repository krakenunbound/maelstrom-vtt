// Automated Electron GUI verification for window z-order, image auto-fit, upper toolbar layout,
// always-visible draggable top-left window link anchors, chat drop-zone, and FG Reference Manual Book layout.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { startKraken } from "./studio-agent-harness.mjs";

const shotDir = process.env.SHOT_DIR || "";
if (shotDir) fs.mkdirSync(shotDir, { recursive: true });

const port = 47541;
const { page: gm, tool, close } = await startKraken({
  name: "Window & Book UX Gate",
  ruleset: "Descending Darkness",
  port,
});

const pageErrors = [];
gm.on("pageerror", (err) => pageErrors.push(err.message));

async function settle(ms = 250) {
  await gm.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  if (ms > 0) await new Promise((r) => setTimeout(r, ms));
}

try {
  // 1. Open a real book with pictures (activate a built-in handbook / guide).
  const shelf = await tool("kraken_books", { action: "list" });
  const books = Array.isArray(shelf) ? shelf : (shelf.books ?? []);
  assert(books.length > 0, "at least one built-in book is available");
  let chosenBook = null;
  let chosenPic = null;
  for (const b of books) {
    if (!b.active) await tool("kraken_books", { action: "activate", book: b.id }).catch(() => undefined);
    const contents = await tool("kraken_books", { action: "contents", book: b.id }).catch(() => null);
    const pics = contents?.pictures ?? contents?.images ?? [];
    if (pics.length > 0 && (contents?.chapters?.length ?? 0) > 0) {
      chosenBook = b;
      chosenPic = pics[0];
      break;
    }
  }
  assert(chosenBook && chosenPic, `found a book with chapters and pictures (checked ${books.length} books)`);

  // Open the Book window cleanly via sidebar / Books window.
  await gm.click('.sidebar [data-launch="books"]');
  await gm.waitForSelector('.window[data-window="books"]');
  await gm.locator(`.window[data-window="books"] [data-book="${chosenBook.id}"]`).first().click();
  await gm.waitForSelector('.window[data-window="book"] .book-window .book-header-bar');
  await settle(350);

  // 2. Verify Fantasy Grounds Reference Manual Book layout.
  const bookChecks = await gm.evaluate(() => {
    const win = document.querySelector('.window[data-window="book"]');
    const headerBar = win?.querySelector('.book-header-bar');
    const breadcrumb = win?.querySelector('.book-breadcrumb');
    const searchBox = win?.querySelector('.book-index .book-search-box .books-search');
    const toc = win?.querySelector('.book-index .book-toc');
    const toggle = win?.querySelector('.book-chapter-toggle');
    return {
      hasHeaderBar: Boolean(headerBar),
      hasBreadcrumb: Boolean(breadcrumb),
      searchAboveToc: Boolean(searchBox && toc && searchBox.getBoundingClientRect().top < toc.getBoundingClientRect().top),
      hasCollapsibleChapter: Boolean(toggle),
    };
  });
  assert(bookChecks.hasHeaderBar, "book has unified FG top header bar");
  assert(bookChecks.hasBreadcrumb, "book has chapter/section breadcrumb");
  assert(bookChecks.searchAboveToc, "book search input sits cleanly at top of left index");
  assert(bookChecks.hasCollapsibleChapter, "book chapters have collapsible toggle buttons");

  // Verify collapsing and re-expanding a chapter works.
  const firstToggle = gm.locator('.window[data-window="book"] .book-chapter-toggle').first();
  assert.equal(await firstToggle.getAttribute("aria-expanded"), "true", "chapter starts expanded");
  await firstToggle.click();
  await settle(150);
  assert.equal(await firstToggle.getAttribute("aria-expanded"), "false", "chapter collapses on click");
  await firstToggle.click();
  await settle(150);
  assert.equal(await firstToggle.getAttribute("aria-expanded"), "true", "chapter re-expands on click");

  if (shotDir) await gm.screenshot({ path: path.join(shotDir, "01-book-fg-layout.png") });

  // 3. Click a picture in the Book's Images & Maps tab → opens ON TOP of the Book (not trapped behind!).
  await gm.click('.window[data-window="book"] [data-book-view="pictures"]');
  await gm.waitForSelector('.window[data-window="book"] [data-picture]');
  await gm.locator('.window[data-window="book"] [data-picture]').first().click();
  await gm.waitForSelector('.window[data-window="imageprep"] [data-image-window]');
  await gm.waitForFunction(() => {
    const img = document.querySelector('.window[data-window="imageprep"] .world img');
    return Boolean(img && img.complete && img.naturalWidth > 0);
  }, { timeout: 15000 });
  await settle(400);

  const zAfterOpen = await gm.evaluate(() => {
    const book = document.querySelector('.window[data-window="book"]');
    const imgWin = document.querySelector('.window[data-window="imageprep"]');
    const bZ = Number(getComputedStyle(book).zIndex);
    const iZ = Number(getComputedStyle(imgWin).zIndex);
    const r = imgWin.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { bZ, iZ, hitInsideImage: Boolean(hit?.closest('.window[data-window="imageprep"]')) };
  });
  assert(zAfterOpen.iZ > zAfterOpen.bZ, `image opened on top of book (image z=${zAfterOpen.iZ}, book z=${zAfterOpen.bZ})`);
  assert(zAfterOpen.hitInsideImage, "center of image window is visibly on top, not covered by book");

  // 4. Drag imageprep right so both windows partially overlap, verify clicking Book raises Book on top,
  // and clicking the exposed right strip of imageprep brings imageprep right back on top!
  const imgTitleBox = await gm.locator('.window[data-window="imageprep"] .window-title span').boundingBox();
  assert(imgTitleBox, "imageprep titlebar visible");
  await gm.mouse.move(imgTitleBox.x + 20, imgTitleBox.y + imgTitleBox.height / 2);
  await gm.mouse.down();
  await gm.mouse.move(imgTitleBox.x + 340, imgTitleBox.y + imgTitleBox.height / 2, { steps: 6 });
  await gm.mouse.up();
  await settle(200);

  await gm.click('.window[data-window="book"] .window-title span');
  await settle(200);
  const zAfterBookClick = await gm.evaluate(() => ({
    bZ: Number(getComputedStyle(document.querySelector('.window[data-window="book"]')).zIndex),
    iZ: Number(getComputedStyle(document.querySelector('.window[data-window="imageprep"]')).zIndex),
  }));
  assert(zAfterBookClick.bZ > zAfterBookClick.iZ, `clicking book raises book above image (book z=${zAfterBookClick.bZ}, image z=${zAfterBookClick.iZ})`);
  await gm.click('.window[data-window="book"] [data-book-view="book"]');
  await settle(200);

  // Click exposed right side of Image window → cleanly rises back on top!
  const imgBox = await gm.locator('.window[data-window="imageprep"]').boundingBox();
  assert(imgBox, "imageprep bounding box available");
  await gm.mouse.click(imgBox.x + imgBox.width - 24, imgBox.y + imgBox.height / 2);
  await settle(250);
  const zAfterImageClick = await gm.evaluate(() => ({
    bZ: Number(getComputedStyle(document.querySelector('.window[data-window="imageprep"]')).zIndex),
    bookZ: Number(getComputedStyle(document.querySelector('.window[data-window="book"]')).zIndex),
  }));
  assert(zAfterImageClick.bZ > zAfterImageClick.bookZ, `clicking image brings it back on top (image z=${zAfterImageClick.bZ}, book z=${zAfterImageClick.bookZ})`);

  if (shotDir) await gm.screenshot({ path: path.join(shotDir, "02-image-over-book.png") });

  // 5. Verify image auto-fits & stays centered in initial window AND after resizing smaller!
  const measureFit = () =>
    gm.evaluate(() => {
      const vp = document.querySelector('.window[data-window="imageprep"] .viewport');
      const world = vp?.querySelector('.world');
      const img = vp?.querySelector('.world img');
      const vpRect = vp.getBoundingClientRect();
      const imgRect = img.getBoundingClientRect();
      const leftGap = imgRect.left - vpRect.left;
      const rightGap = vpRect.right - imgRect.right;
      const topGap = imgRect.top - vpRect.top;
      const bottomGap = vpRect.bottom - imgRect.bottom;
      return {
        scale: Number(world?.getAttribute("data-scale") || 0),
        vpW: Math.round(vpRect.width),
        vpH: Math.round(vpRect.height),
        leftGap: Math.round(leftGap),
        rightGap: Math.round(rightGap),
        topGap: Math.round(topGap),
        bottomGap: Math.round(bottomGap),
      };
    });

  const initialFit = await measureFit();
  assert(initialFit.leftGap >= -2 && initialFit.rightGap >= -2, `image fits horizontally without clipping: ${JSON.stringify(initialFit)}`);
  assert(initialFit.topGap >= -2 && initialFit.bottomGap >= -2, `image fits vertically without clipping: ${JSON.stringify(initialFit)}`);
  assert(Math.abs(initialFit.leftGap - initialFit.rightGap) <= 8, `image is horizontally centered: ${JSON.stringify(initialFit)}`);

  // Drag-resize the imageprep window smaller by 220px width and 180px height via SE corner handle.
  const seHandle = gm.locator('.window[data-window="imageprep"] .window-resize-se');
  const seBox = await seHandle.boundingBox();
  assert(seBox, "imageprep has SE resize handle");
  await gm.mouse.move(seBox.x + seBox.width / 2, seBox.y + seBox.height / 2);
  await gm.mouse.down();
  await gm.mouse.move(seBox.x - 200, seBox.y - 160, { steps: 10 });
  await gm.mouse.up();
  await settle(350);

  const smallerFit = await measureFit();
  assert(smallerFit.vpW < initialFit.vpW - 100, `window shrank (${initialFit.vpW} -> ${smallerFit.vpW})`);
  assert(smallerFit.scale < initialFit.scale, `image auto-scaled down for smaller window (${initialFit.scale} -> ${smallerFit.scale})`);
  assert(smallerFit.leftGap >= -2 && smallerFit.rightGap >= -2, `resized image fits horizontally without clipping: ${JSON.stringify(smallerFit)}`);
  assert(smallerFit.topGap >= -2 && smallerFit.bottomGap >= -2, `resized image fits vertically without clipping: ${JSON.stringify(smallerFit)}`);
  assert(Math.abs(smallerFit.leftGap - smallerFit.rightGap) <= 8, `resized image stays centered: ${JSON.stringify(smallerFit)}`);

  if (shotDir) await gm.screenshot({ path: path.join(shotDir, "03-image-resized-small.png") });

  // 6. Verify Rust-style image window: clean titlebar (no crammed toolbar icons) + collapsible .image-strip below.
  const barCheck = await gm.evaluate(() => {
    const win = document.querySelector('.window[data-window="imageprep"]');
    const titlebarTools = win.querySelector('.window-title .map-corner, .window-title .map-toolbar');
    const strip = win.querySelector('.image-strip');
    const fullBtn = strip?.querySelector('[data-action="image-full"]');
    const toggleBtn = strip?.querySelector('[data-action="map-tools"]');
    const editorOpen = Boolean(win.querySelector('.map-editor'));
    return {
      cleanTitlebar: !titlebarTools,
      hasStrip: Boolean(strip),
      hasFullBtn: Boolean(fullBtn),
      hasChevron: Boolean(toggleBtn),
      startsUnobstructed: !editorOpen,
    };
  });
  assert(barCheck.cleanTitlebar, `imageprep titlebar has zero crammed map tools: ${JSON.stringify(barCheck)}`);
  assert(barCheck.hasStrip && barCheck.hasFullBtn && barCheck.hasChevron, `imageprep has Rust-style .image-strip: ${JSON.stringify(barCheck)}`);
  assert(barCheck.startsUnobstructed, "imageprep starts cleanly without Map Editor covering the picture");
  // Clicking the chevron reveals Row 2 picture tools; clicking Unlock reveals Row 3 map actions.
  await gm.click('.window[data-window="imageprep"] .image-strip [data-action="map-tools"]');
  await gm.waitForSelector('.window[data-window="imageprep"] .image-strip [data-action="map-editor"]');
  await gm.click('.window[data-window="imageprep"] .image-strip [data-action="map-editor"]');
  await gm.waitForSelector('.window[data-window="imageprep"] .image-strip [data-action="image-studio"]');
  await gm.click('.window[data-window="imageprep"] .image-strip [data-action="map-tools"]');
  await settle(150);

  // 7. Verify EVERY open window has a strictly-inside, unclipped top-left .window-anchor AND dragging to Chat attaches it!
  await gm.click('.sidebar [data-launch="notes"]');
  await gm.waitForSelector('.window[data-window="notes"]');
  await settle(200);

  const anchorReport = await gm.evaluate(() => {
    const wins = [...document.querySelectorAll('.window:not(.window-backdrop)')];
    return wins.map((w) => {
      const kind = w.getAttribute("data-window");
      const anchor = w.querySelector('[data-window-anchor]');
      const wr = w.getBoundingClientRect();
      const ar = anchor?.getBoundingClientRect();
      return {
        kind,
        hasAnchor: Boolean(anchor),
        draggable: anchor?.getAttribute("draggable") === "true",
        width: ar ? Math.round(ar.width) : 0,
        height: ar ? Math.round(ar.height) : 0,
        insetLeft: ar ? Math.round(ar.left - wr.left) : -999,
        insetTop: ar ? Math.round(ar.top - wr.top) : -999,
      };
    });
  });
  assert(anchorReport.length >= 4, `checked at least 4 open windows (${anchorReport.length})`);
  for (const row of anchorReport) {
    assert(row.hasAnchor && row.draggable, `window ${row.kind} has draggable link anchor: ${JSON.stringify(row)}`);
    assert(row.width >= 18 && row.height >= 18, `window ${row.kind} link anchor is full size: ${JSON.stringify(row)}`);
    assert(row.insetLeft >= 6 && row.insetTop >= 4, `window ${row.kind} link anchor is strictly inside frame (zero clipping): ${JSON.stringify(row)}`);
  }

  // Simulate dragging the Book window's top-left anchor onto .chat-log!
  const droppedInChat = await gm.evaluate(() => {
    const anchor = document.querySelector('.window[data-window="book"] [data-window-anchor]');
    const chatLog = document.querySelector('.chat-log');
    if (!anchor || !chatLog) return false;
    const dt = new DataTransfer();
    anchor.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer: dt }));
    const payload = dt.getData("text/kraken-slot");
    if (!payload) return false;
    chatLog.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt }));
    chatLog.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
    return Boolean(payload);
  });
  await settle(200);
  const hasAttached = await gm.evaluate(() => Boolean(document.querySelector('.chat-attached')));
  assert(droppedInChat && hasAttached, "dragging window link anchor onto chat log attaches the live link in Chat");

  // 8. Regression test: Popped-out Book sitting over mainWindow + spawning Character Wizard from Characters sidebar.
  // Character Wizard MUST open strictly ON TOP of the Book (auto-docking the overlapping same-monitor pop-out behind it),
  // and clicking Book / Character Wizard must toggle cleanly without hiding anything.
  await gm.click('.window[data-window="book"] [data-action="window-popout"]');
  await settle(500);
  // Book is now popped out as an OS child window over mainWindow (no docked .window[data-window="book"] in mainWindow).
  const poppedOut = await gm.evaluate(() => !document.querySelector('.window[data-window="book"]'));
  assert(poppedOut, "book popped out into OS window over mainWindow");
  // Open Characters -> New character (Character Wizard) inside mainWindow.
  await gm.click('.sidebar [data-launch="characters"]');
  await gm.waitForSelector('.window[data-window="charselect"]');
  await settle(250);
  await gm.click('.window[data-window="charselect"] [data-action="new-character"], .window[data-window="charselect"] button:has-text("New character")');
  await gm.waitForSelector('.window[data-window="characters"]');
  await settle(500);

  const wizOverBook = await gm.evaluate(() => {
    const wiz = document.querySelector('.window[data-window="characters"]');
    const book = document.querySelector('.window[data-window="book"]');
    if (!wiz || !book) return { hasWiz: Boolean(wiz), hasBook: Boolean(book), wizZ: 0, bookZ: 0, overlapHitsWiz: false };
    const wizZ = Number(getComputedStyle(wiz).zIndex);
    const bookZ = Number(getComputedStyle(book).zIndex);
    const wr = wiz.getBoundingClientRect();
    const br = book.getBoundingClientRect();
    const ox = Math.max(wr.left, br.left) + Math.min(wr.right, br.right);
    const oy = Math.max(wr.top, br.top) + Math.min(wr.bottom, br.bottom);
    const hit = document.elementFromPoint(ox / 2, oy / 2);
    return {
      hasWiz: true,
      hasBook: true,
      wizZ,
      bookZ,
      overlapHitsWiz: Boolean(hit?.closest('.window[data-window="characters"]')),
    };
  });
  assert(wizOverBook.hasWiz && wizOverBook.hasBook, `overlapping popped-out book docked cleanly behind wizard without disappearing: ${JSON.stringify(wizOverBook)}`);
  assert(wizOverBook.wizZ > wizOverBook.bookZ, `Character Wizard opened ON TOP of book (wiz z=${wizOverBook.wizZ}, book z=${wizOverBook.bookZ})`);
  assert(wizOverBook.overlapHitsWiz, `hit-test in overlap region hits Character Wizard, not Book: ${JSON.stringify(wizOverBook)}`);
  if (shotDir) await gm.screenshot({ path: path.join(shotDir, "04-wizard-over-book.png") });
  await gm.click('.window[data-window="characters"] button[aria-label^="Close"]');
  await gm.click('.window[data-window="charselect"] button[aria-label^="Close"]');
  await settle(200);

  // 9. Regression test: Dragging "Place party on map" from Party Sheet onto an open imageprep map (no live table map yet!)
  // MUST place every party member token onto that prep map with ZERO "Open a map first." error.
  const phb = books.find((b) => /Descending Darkness Player's Handbook/i.test(b.title || b.name || ""));
  if (phb && !phb.active) await tool("kraken_books", { action: "activate", book: phb.id });
  const built = await tool("kraken_build_character", { spec: { name: "Kaelen Vance", species: "Human", class: "Fighter", level: 1 } });
  const charId = built.id ?? built.record?.id ?? built.character?.id;
  assert(charId, "created test character for party drop");
  await tool("kraken_party_edit", { members: [charId], name: "Test Party" });
  await gm.click('.sidebar [data-launch="party"]');
  await gm.waitForSelector('.window[data-window="party"] [data-action="drag-party-members"]');
  await settle(300);

  const partyDropOk = await gm.evaluate(() => {
    const chip = document.querySelector('.window[data-window="party"] [data-action="drag-party-members"]');
    const vp = document.querySelector('.window[data-window="imageprep"] .viewport');
    if (!chip || !vp) return false;
    const r = vp.getBoundingClientRect();
    const dt = new DataTransfer();
    chip.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer: dt }));
    vp.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
    vp.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
    return true;
  });
  assert(partyDropOk, "dispatched Place party on map drop onto open imageprep map");
  await settle(600);
  const prepDropState = await gm.evaluate(() => {
    const toasts = [...document.querySelectorAll('[role="alert"], .toast, .notice')].map((el) => el.textContent?.trim() || "").filter(Boolean);
    const tokens = document.querySelectorAll('.window[data-window="imageprep"] .token, .window[data-window="imageprep"] [data-token]').length;
    return { toasts, tokens };
  });
  assert(!prepDropState.toasts.some((t) => /open a map first/i.test(t)), `no "Open a map first." error when dropping party on prep map: ${JSON.stringify(prepDropState)}`);
  assert(prepDropState.tokens >= 1, `party token placed directly onto open prep map: ${JSON.stringify(prepDropState)}`);
  if (shotDir) await gm.screenshot({ path: path.join(shotDir, "05-party-dropped-on-prep-map.png") });

  assert.equal(pageErrors.length, 0, `zero page errors: ${pageErrors.join("; ")}`);
  console.log("ok window & book UX gate:");
  console.log(`  book FG layout verified (${chosenBook.name}); collapsible chapters & top search passed`);
  console.log(`  image link opened ON TOP of book (z ${zAfterOpen.iZ} > ${zAfterOpen.bZ}), click-to-top toggled cleanly both ways`);
  console.log(`  image auto-fit passed: initial ${initialFit.vpW}x${initialFit.vpH} @ ${Math.round(initialFit.scale * 100)}% -> resized ${smallerFit.vpW}x${smallerFit.vpH} @ ${Math.round(smallerFit.scale * 100)}% (centered, zero clipping)`);
  console.log(`  top-left link anchors verified strictly inside frame on ${anchorReport.length} windows & live drag-drop into Chat log passed`);
  console.log(`  popped-out book over mainWindow auto-docked behind newly spawned Character Wizard (wiz z=${wizOverBook.wizZ} > book z=${wizOverBook.bookZ})`);
  console.log(`  Place party on map dropped onto open imageprep map placed ${prepDropState.tokens} token(s) with zero errors`);
} finally {
  await close();
}
