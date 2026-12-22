// WebSocket dispatch for joined clients: books, accounts, character/ruleset actions, chat/rolls, records, audio, moderation, votes, party, shop, plus delegation to map and combat handlers.
// Note: uses if/else dispatch (never kebab-case switch labels) to stay compatible with check-coverage.mjs.
const characters = require("../characters.cjs");
const { siegeCheck, levelUp, changeClass, dropOnCharacter, importCharacter } = require("../siege.cjs");
const worldbuilding = require("../worldbuilding.cjs");
const party = require("../party.cjs");
const { prepareModule } = require("../importers/fgModule.cjs");
const languages = require("../../shared/text/languages.mjs");
const { text, num } = require("./values.cjs");
const { CHAT_KINDS } = require("./chatHistory.cjs");
const { editCharacter, playerOp } = require("./permissions.cjs");

function createWsDispatch(ctx) {
  const {
    ruleset,
    clients,
    bans,
    accounts,
    prefs,
    prefsKey,
    clearKey,
    chatCleared,
    quickSlots,
    cleanSlot,
    cleanSlots,
    itemReceipts,
    records,
    dice,
    modifiers,
    actRoll,
    map,
    combat,
    calendar,
    clocks,
    audio,
    bookkeeping,
    getOptions,
    getAgentHandle,
    seatOf,
    speaksAs,
    tokenColorOf,
    send,
    broadcast,
    sendMaps,
    syncTorches,
    onChange,
    // Books & pages
    setBookContents,
    setBookPage,
    setBookSound,
    setBookFixFlag,
    inspectBookFixesFor,
    applyBookFixesFor,
    moduleSet,
    activateBook,
    shareBook,
    showImage,
    hideImage,
    requireActiveBook,
    bookOfPath,
    books,
    canRead,
    campaignArtUsed,
    // Accounts & character ownership
    accountAction,
    characterOwner,
    takeCharacter,
    // Stage & VFX
    applyTheaterAction,
    emitCombatVfx,
    // Chat, rolls & options
    readAloud,
    sharedText,
    understoodBy,
    addChat,
    revealChat,
    rerollChat,
    setOptions,
    torchAction,
    manualOf,
    withManual,
    rollDice,
    promptRoll,
    // Audio triggers
    setPackTrigger,
    setTriggers,
    // Moderation, presence, view-pull, logs, votes
    kick,
    unban,
    presenceOf,
    setPresence,
    ring,
    pullView,
    sessionLog,
    startVote,
    castVote,
    startReadyCheck,
    answerReady,
    endReadyCheck,
    // Map & combat delegated handlers
    handleMapMessage,
    handleCombatMessage,
  } = ctx;

  function handleMessage(ws, client, msg) {
    const agentHandle = getAgentHandle();

    // The GM shares a book with the players, or stops; shows them a picture
    // (it opens as a tab on their screens), or takes it back.
    // The GM's change to a book page (unlocked and edited), or back to the book's own.
    // The GM's change to a book's contents (pages added, renamed, moved, taken out), or back to the book's own.
    if (msg.type === "book-contents") {
      if (client.role !== "dm") {
        send(ws, { type: "error", reason: "Only the GM changes the books." });
        return;
      }
      try {
        const done = setBookContents(msg);
        if (typeof msg.req === "number") send(ws, { type: "op-result", req: msg.req, ok: true, ...done });
      } catch (error) {
        const reason = error instanceof Error ? error.message : "Could not change those contents.";
        send(ws, { type: "error", reason });
        if (typeof msg.req === "number") send(ws, { type: "op-result", req: msg.req, ok: false, error: reason });
      }
      return;
    }
    if (msg.type === "book-page") {
      if (client.role !== "dm") {
        send(ws, { type: "error", reason: "Only the GM changes the books." });
        return;
      }
      try {
        const done = setBookPage(msg);
        if (typeof msg.req === "number") send(ws, { type: "op-result", req: msg.req, ok: true, ...done });
      } catch (error) {
        send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not change that page." });
        if (typeof msg.req === "number") send(ws, { type: "op-result", req: msg.req, ok: false, error: error instanceof Error ? error.message : "Could not change that page." });
      }
      return;
    }
    if (msg.type === "book-sound") {
      if (client.role !== "dm") {
        send(ws, { type: "error", reason: "Only the GM keeps sounds in the books." });
        return;
      }
      try {
        setBookSound(msg);
      } catch (error) {
        send(ws, { type: "error", reason: error.message });
      }
      return;
    }
    if (msg.type === "book-fix-flag") {
      if (client.role !== "dm") {
        send(ws, { type: "error", reason: "Only the GM flags book fixes." });
        return;
      }
      try {
        const flags = setBookFixFlag(msg);
        if (typeof msg.req === "number") send(ws, { type: "op-result", req: msg.req, ok: true, id: "", result: { flags } });
      } catch (error) {
        const reason = error instanceof Error ? error.message : "Could not flag that fix.";
        send(ws, { type: "error", reason });
        if (typeof msg.req === "number") send(ws, { type: "op-result", req: msg.req, ok: false, id: "", error: reason });
      }
      return;
    }
    if (msg.type === "book-fixes-inspect") {
      if (client.role !== "dm") return send(ws, { type: "op-result", req: msg.req ?? null, ok: false, id: "", error: "Only the GM inspects book fixes." });
      try {
        const result = inspectBookFixesFor(msg.book);
        send(ws, { type: "op-result", req: msg.req ?? null, ok: true, id: "", result });
      } catch (error) {
        send(ws, { type: "op-result", req: msg.req ?? null, ok: false, id: "", error: error instanceof Error ? error.message : "Could not inspect book fixes." });
      }
      return;
    }
    if (msg.type === "book-fixes-apply") {
      if (client.role !== "dm") return send(ws, { type: "op-result", req: msg.req ?? null, ok: false, id: "", error: "Only the GM promotes book fixes." });
      try {
        const result = applyBookFixesFor(msg.book, msg.selection);
        send(ws, { type: "op-result", req: msg.req ?? null, ok: true, id: "", result });
      } catch (error) {
        send(ws, { type: "op-result", req: msg.req ?? null, ok: false, id: "", error: error instanceof Error ? error.message : "Could not update that book." });
      }
      return;
    }

    // The GM's module sets (the Modules window's Sets).
    if (msg.type === "module-set") {
      if (client.role !== "dm") return send(ws, { type: "op-result", req: msg.req ?? null, ok: false, id: "", error: "That is the GM's." });
      moduleSet(msg)
        .then((result) => send(ws, { type: "op-result", req: msg.req ?? null, ok: true, id: "", result }))
        .catch((error) => send(ws, { type: "op-result", req: msg.req ?? null, ok: false, id: "", error: error instanceof Error ? error.message : "Could not do that." }));
      return;
    }
    if (msg.type === "book-activate" || msg.type === "book-share" || msg.type === "image-share" || msg.type === "image-unshare") {
      if (client.role !== "dm") {
        send(ws, { type: "error", reason: "Only the GM shares books and pictures." });
        return;
      }
      try {
        if (msg.type === "book-activate") activateBook(msg.book, msg.active !== false).catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." }));
        else if (msg.type === "book-share") shareBook(msg.book, msg.shared !== false).catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." }));
        else if (msg.type === "image-share") showImage(msg.book, msg.file, msg.name, msg.to);
        else hideImage(msg.id);
      } catch (error) {
        send(ws, { type: "error", reason: error.message });
      }
      return;
    }

    // A browser signs out of its account: its token is forgotten.
    if (msg.type === "sign-out") {
      if (accounts && client.role === "player") accounts.signOut(client.name, typeof msg.token === "string" ? msg.token : "");
      return;
    }

    // The GM's account controls (the Players window): list, make one for a
    // player, set a new password, remove one.
    if (msg.type === "accounts") {
      if (client.role !== "dm") {
        send(ws, { type: "error", reason: "Only the GM manages accounts." });
        return;
      }
      try {
        send(ws, { type: "accounts", ...accountAction(msg), req: msg.req });
      } catch (error) {
        send(ws, { type: "accounts", error: error.message, accounts: accounts?.list() ?? [], req: msg.req });
      }
      return;
    }

    // FG's Character Selection: the GM gives/releases/keeps any character; a player may release their own back to the table.
    if (msg.type === "character-owner") {
      try {
        if (client.role !== "dm") {
          const target = records.get(text(msg.id, ""));
          const ownRelease = msg.action === "release" && target && target.type === "character" && target.owner && target.owner === client.name;
          if (!ownRelease) throw new Error("Only the GM gives, releases or keeps a character.");
        }
        const record = characterOwner(msg.id, msg.action, msg.player);
        send(ws, { type: "op-result", req: msg.req, ok: true, id: record.id });
      } catch (error) {
        send(ws, { type: "op-result", req: msg.req, ok: false, error: error.message });
      }
      return;
    }
    if (msg.type === "take-character") {
      try {
        const record = takeCharacter(client, msg.id);
        send(ws, { type: "op-result", req: msg.req, ok: true, id: record.id });
      } catch (error) {
        send(ws, { type: "op-result", req: msg.req, ok: false, error: error.message });
      }
      return;
    }

    // FG's read-aloud: the GM reads an adventure's boxed text to the table: to
    // chat, and over the map for everyone as a speech bubble.
    if (msg.type === "read-aloud") {
      if (client.role !== "dm") return send(ws, { type: "error", reason: "Only the GM reads aloud." });
      readAloud(text(msg.text, ""), text(msg.title, ""), client);
      return;
    }
    // Theater of the Mind / Scene Stage controls (GM only): manage reusable Acts, go live/stop, toggle cast, settings.
    if (msg.type === "theater") {
      if (client.role !== "dm") return send(ws, { type: "error", reason: "Only the GM directs the Stage." });
      try {
        applyTheaterAction(msg);
      } catch (error) {
        send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not update Stage." });
      }
      return;
    }
    // GM test preview for Combat Map VFX across the active map.
    if (msg.type === "combat-vfx-test") {
      if (client.role !== "dm") return;
      const currentScene = map.scene?.();
      if (!currentScene) return;
      const vfx = msg.vfx && typeof msg.vfx === "object" ? { ...msg.vfx, sceneId: currentScene.id, at: Date.now() } : null;
      if (vfx) emitCombatVfx(vfx);
      return;
    }

    // The calendar: the GM sets the date and time (or moves them on); anyone writes notes on a day.
    if (msg.type === "calendar") {
      try {
        const seat = seatOf(client);
        if (msg.action === "set") calendar.set(msg.patch ?? {}, seat);
        else if (msg.action === "advance") calendar.advance({ days: msg.days, hours: msg.hours, minutes: msg.minutes }, seat);
        else if (msg.action === "note-add") calendar.addNote({ year: msg.year, day: msg.day, text: msg.text, shown: msg.shown }, seat, client.role === "dm" ? null : tokenColorOf(client.name));
        else if (msg.action === "note-update") calendar.updateNote(String(msg.id ?? ""), msg.patch ?? {}, seat);
        else if (msg.action === "note-remove") calendar.removeNote(String(msg.id ?? ""), seat);
        else if (msg.action === "holiday-add") calendar.addHoliday({ name: msg.name, month: msg.month, monthName: msg.monthName, day: msg.day, days: msg.days }, seat);
        else if (msg.action === "holiday-remove") calendar.removeHoliday(String(msg.id ?? ""), seat);
        else if (msg.action === "say") {
          // Today's date and time, said in chat (FG's calendar chat buttons).
          addChat({ id: client.id, from: client.role === "dm" ? "Calendar" : client.name, text: `[DATE] ${calendar.view(seat).today}`, at: Date.now() });
        } else throw new Error("set, advance, note-add, note-update, note-remove, holiday-add, holiday-remove or say?");
      } catch (error) {
        send(ws, { type: "error", reason: error instanceof Error ? error.message : "The calendar could not change." });
      }
      return;
    }

    // Progress clocks: the GM adds, ticks, changes and removes them, and sets the Score panel (position, effect, plan).
    if (msg.type === "clocks") {
      try {
        const seat = seatOf(client);
        if (seat.role !== "dm") throw new Error("Only the GM changes the clocks.");
        if (msg.action === "add") clocks.add(msg.clock ?? {}, seat);
        else if (msg.action === "tick") clocks.tick(String(msg.id ?? ""), Number(msg.amount) || 1, seat, { by: "Clocks" });
        else if (msg.action === "update") clocks.update(String(msg.id ?? ""), msg.patch ?? {}, seat);
        else if (msg.action === "remove") clocks.remove(String(msg.id ?? ""), seat);
        else if (msg.action === "clear") clocks.clear(seat);
        else if (msg.action === "score") clocks.setScore(msg.patch ?? {}, seat);
        else throw new Error("add, tick, update, remove, clear or score?");
      } catch (error) {
        send(ws, { type: "error", reason: error instanceof Error ? error.message : "The clocks could not change." });
      }
      return;
    }

    // Forged in the Dark: a scoundrel's rolls and sheet actions (id), or the crew's and the Score panel's (no id).
    if (msg.type === "forged") {
      const forged = require("../forged.cjs");
      const seat = seatOf(client);
      const args = msg.args && typeof msg.args === "object" ? msg.args : {};
      const fail = (error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." });
      if (msg.id) {
        const record = records.get(String(msg.id), seat);
        if (!record || !forged.isForged(record) || (client.role !== "dm" && record.owner !== client.name)) {
          send(ws, { type: "error", reason: "That is not your scoundrel." });
          return;
        }
        forged.actionForged(agentHandle, record, String(msg.action ?? ""), args, seat, client.role === "dm" ? record.name : client.name).catch(fail);
      } else forged.crewAction(agentHandle, String(msg.action ?? ""), args, seat, client.role === "dm" ? "GM" : client.name).catch(fail);
      return;
    }

    // A person's own settings (their colour, dice, how dice show), kept for them
    // by name; every browser they sit at gets them.
    if (msg.type === "prefs") {
      try {
        const before = prefs.get(prefsKey(client)).color;
        const next = prefs.set(prefsKey(client), msg.patch);
        for (const [other, seat] of clients) if (prefsKey(seat) === prefsKey(client)) send(other, { type: "prefs", prefs: next });
        // A new colour: everyone sees their tokens ringed in it.
        if (next.color !== before) sendMaps();
      } catch (error) {
        send(ws, { type: "error", reason: error instanceof Error ? error.message : "Your settings could not be kept." });
      }
      return;
    }

    // A seat's quick slots, set (each seat its own).
    if (msg.type === "quickslots") {
      const slots = cleanSlots(msg.slots);
      quickSlots.set(clearKey(client), slots);
      for (const [other, seat] of clients) if (clearKey(seat) === clearKey(client)) send(other, { type: "quickslots", slots });
      onChange("table");
      return;
    }

    // The seat's modifier stack (FG's modifier box and keys): add, remove, set, clear, key.
    if (msg.type === "modifiers") {
      try {
        modifiers.act(clearKey(client), { action: msg.action, value: msg.value, label: msg.label, index: msg.index, key: msg.key, on: msg.on, keys: msg.keys, mode: msg.mode });
      } catch (error) {
        send(ws, { type: "error", reason: error instanceof Error ? error.message : "The modifier box could not change." });
      }
      return;
    }

    if (msg.type === "chat-clear") {
      chatCleared.set(clearKey(client), Date.now());
      onChange("table");
      return;
    }

    if (msg.type === "chat-reveal") {
      try {
        revealChat(msg.msgId, seatOf(client));
      } catch (error) {
        send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not reveal that roll." });
      }
      return;
    }

    if (msg.type === "roll-reroll") {
      try {
        rerollChat(msg.msgId, msg.resource, client);
      } catch (error) {
        send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not reroll that." });
      }
      return;
    }

    if (msg.type === "swade-benny") {
      try {
        const action = String(msg.action ?? "").trim();
        const opts = getOptions() ?? {};
        const curGm = Number.isFinite(Number(opts.gmBennies)) ? Math.max(0, Math.round(Number(opts.gmBennies))) : 2;
        if (action === "gm-spend") {
          if (client.role !== "dm") throw new Error("Only the GM can spend GM Bennies.");
          if (curGm <= 0) throw new Error("No GM Bennies remaining.");
          const next = curGm - 1;
          setOptions({ gmBennies: next });
          addChat({ id: client.id, from: "GM", text: `[BENNY] GM spends a Benny (${next} GM Bennies remaining).`, at: Date.now(), kind: "system" });
        } else if (action === "gm-add") {
          if (client.role !== "dm") throw new Error("Only the GM can add GM Bennies.");
          const next = Math.min(99, curGm + 1);
          setOptions({ gmBennies: next });
        } else if (action === "gm-reset") {
          if (client.role !== "dm") throw new Error("Only the GM can reset GM Bennies.");
          const pcs = records.list({ type: "character" }).length;
          const next = Number.isFinite(Number(msg.count)) ? Math.max(0, Math.min(99, Math.round(Number(msg.count)))) : Math.max(2, 2 + pcs);
          setOptions({ gmBennies: next });
          addChat({ id: client.id, from: "GM", text: `[BENNY] GM Bennies refreshed to ${next}.`, at: Date.now(), kind: "system" });
        } else if (action === "award") {
          if (client.role !== "dm") throw new Error("Only the GM can award Bennies.");
          const rec = records.get(String(msg.recordId ?? ""));
          if (!rec || rec.type !== "character") throw new Error("Choose a character to receive the Benny.");
          const next = Math.min(99, Math.max(0, Math.round(Number(rec.data?.bennies ?? 0))) + 1);
          records.update(rec.id, { data: { ...rec.data, bennies: next } }, seatOf(client));
          addChat({ id: client.id, from: "GM", text: `[INSPIRATION] ${rec.name} gains Inspiration — +1 Benny (${next} Bennies)!`, at: Date.now(), kind: "system" });
        } else if (action === "pc-spend") {
          const rec = records.get(String(msg.recordId ?? ""));
          if (!rec || rec.type !== "character") throw new Error("No active character found.");
          if (client.role !== "dm" && rec.owner !== client.name) throw new Error("You can only spend Bennies for your own character.");
          const cur = Math.max(0, Math.round(Number(rec.data?.bennies ?? 0)));
          if (cur <= 0) throw new Error(`${rec.name} has no Bennies remaining.`);
          const next = cur - 1;
          records.update(rec.id, { data: { ...rec.data, bennies: next } }, seatOf(client));
          addChat({ id: client.id, from: rec.name, text: `[BENNY] ${rec.name} spends a Benny (${next} remaining).`, at: Date.now(), kind: "system" });
        } else {
          throw new Error(`Unknown swade-benny action "${action}".`);
        }
      } catch (error) {
        send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not update Bennies." });
      }
      return;
    }

    if (msg.type === "chat") {
      // A link on the line (anything dropped into the chat's entry), and the GM's Share: the record's own text (FG's share).
      const link = cleanSlot(msg.link);
      const share = link && msg.share && client.role === "dm" ? sharedText(link) : null;
      const line = text(msg.text, "").slice(0, 500) || (link ? link.label : "");
      if (!line) return;
      const kind = CHAT_KINDS.has(msg.kind) ? msg.kind : "say";
      // The GM's alone: story text, and speaking as someone else (/id, /gmid).
      if (kind === "story" && client.role !== "dm") {
        send(ws, { type: "error", reason: "Only the GM tells the story (/story)." });
        return;
      }
      const as = client.role === "dm" ? text(msg.as, "").slice(0, 24) : speaksAs(client, msg.as);
      const to = Array.isArray(msg.to) ? msg.to.map((name) => text(name, "").slice(0, 24)).filter(Boolean).slice(0, 12) : null;
      // Spoken in a language (FG's chat language): a player only in one their character knows.
      const lang = ["say", "mood"].includes(kind) ? text(msg.lang, "").slice(0, 40) : "";
      if (lang && client.role !== "dm") {
        const own = records.list({ type: "character", owner: client.name }).find((record) => record.name === as);
        if (!own || !languages.knows(own.data, lang)) {
          send(ws, { type: "error", reason: `${as || "You"} does not speak ${lang}.` });
          return;
        }
      }
      addChat({
        id: client.id,
        from: as || client.name,
        text: line,
        at: Date.now(),
        ...(kind !== "say" ? { kind } : {}),
        ...(kind === "mood" ? { mood: text(msg.mood, "").slice(0, 24) } : {}),
        ...(to && to.length ? { to } : {}),
        ...(link ? { link } : {}),
        ...(share ? { share } : {}),
        ...(lang ? { lang, understood: understoodBy(lang) } : {}),
      });
      return;
    }

    if (msg.type === "table-options") {
      if (client.role !== "dm") return;
      try {
        setOptions(msg.options);
      } catch (error) {
        send(ws, { type: "error", reason: error instanceof Error ? error.message : "Not allowed." });
      }
      return;
    }

    if (msg.type === "torch-action") {
      if (client.role !== "dm") return;
      torchAction(msg.tokenId, msg.action);
      return;
    }

    if (msg.type === "roll") {
      // The tray's and /roll's: a plain roll for the modifier box, whatever its label says.
      const PLAIN = { modKind: "roll" };
      // FG's manual entry (the roller's own setting): the faces their own dice showed, rolled as given; marked.
      const manual = manualOf(msg, client);
      if (manual.length && !msg.tower && /\d*d(\d|F|%)/i.test(String(msg.formula ?? ""))) {
        // The person's own faces, first in line: anything queued before is dropped.
        dice.clearForced?.();
        dice.force(manual);
        msg.label = `${text(msg.label, "")} [MANUAL]`.trim();
      }
      try {
        // The dice tower, as FG's: the GM's roll, marked [TOWER]. Its roller sees
        // what went in (FG's line with the dice, no result) unless the GM
        // lets them see the result too; the rest of the table sees nothing.
        if (msg.tower) {
          const label = `[TOWER] ${text(msg.label, "")}`.trim();
          const reveal = client.role !== "dm" && getOptions().towerReveal;
          const roll = rollDice(msg.formula, label, client.name, client.id, msg.tag, reveal ? client.name : true, PLAIN);
          if (client.role !== "dm" && !reveal) {
            send(ws, { type: "chat", id: client.id, from: client.name, text: `${label} [${roll.formula}]`, at: Date.now(), tower: true });
          }
        } else if (msg.mode === "blind") {
          // Foundry's /blindroll: the GM sees it, the roller sees only that it was rolled.
          const roll = rollDice(msg.formula, `[BLIND] ${text(msg.label, "")}`.trim(), client.name, client.id, msg.tag, true, PLAIN);
          if (client.role !== "dm") send(ws, { type: "chat", id: client.id, from: client.name, text: `[BLIND] ${text(msg.label, "")} [${roll.formula}]`.replace(/\s+/g, " "), at: Date.now(), tower: true });
        } else if (msg.mode === "gm") {
          // Foundry's /gmroll: the GM and the roller.
          rollDice(msg.formula, msg.label, client.name, client.id, msg.tag, client.role === "dm" ? true : client.name, PLAIN);
        } else if (msg.mode === "self") {
          // Foundry's /selfroll: the roller alone.
          const result = actRoll(msg.formula, "roll", text(msg.label, ""));
          addChat({ id: client.id, from: client.name, text: "", roll: { ...result, label: text(msg.label, "").slice(0, 160) }, at: Date.now(), self: true });
        } else rollDice(msg.formula, msg.label, client.role === "dm" ? (msg.as ? text(msg.as, "").slice(0, 24) : client.name) : speaksAs(client, msg.as) || client.name, client.id, msg.tag, client.role === "dm" && getOptions().revealGmRolls === false, PLAIN);
      } catch (error) {
        send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not roll that." });
      } finally {
        // Faces given and not used (a formula with fewer dice) never reach the next roll.
        if (manual.length) dice.clearForced?.();
      }
      return;
    }

    // The creation wizard's finished character: the host builds it from the
    // spec with the campaign's books. A player's character is theirs.
    if (msg.type === "build-character") {
      const answer = (body) => send(ws, { type: "op-result", req: msg.req ?? null, ...body });
      const seat = client.role === "dm" ? seatOf(client) : { role: "dm", name: client.name, builtFor: client.name };
      const owner = client.role === "dm" ? text(msg.owner, "").slice(0, 24) : client.name;
      characters.build(agentHandle, msg.spec ?? {}, owner, seat)
        .then(({ rules, built, spec }) => {
          if (!built.record) throw new Error(built.report?.problems?.join("; ") || "Could not build that character.");
          const announcement = rules.announce?.(built, spec);
          if (announcement) addChat({ id: client.id, from: client.name, text: announcement, at: Date.now() });
          answer({ ok: true, id: built.record.id, problems: built.problems });
        })
        .catch((error) => answer({ ok: false, error: error instanceof Error ? error.message : "Could not build that character." }));
      return;
    }

    // A character file from another table. A player's import is theirs;
    // the GM's is for the player named (or the GM's own).
    if (msg.type === "character-import") {
      const answer = (body) => send(ws, { type: "op-result", req: msg.req ?? null, ...body });
      const owner = client.role === "dm" ? text(msg.owner, "").slice(0, 24) : client.name;
      // A player's file is held to 4 MB (a big FG character with all its notes is well under 1 MB); the GM's is not.
      if (client.role !== "dm" && String(msg.text ?? "").length > 4 * 1024 * 1024) {
        answer({ ok: false, error: "That character file is too big to import (4 MB at most)." });
        return;
      }
      const source = ["auto", "fg", "foundry", "kraken", "roll20"].includes(text(msg.source, "auto")) ? text(msg.source, "auto") : "auto";
      importCharacter(agentHandle, msg.text, { owner, source, seat: client.role === "dm" ? seatOf(client) : { role: "dm", name: client.name, builtFor: client.name } })
        .then(({ record: imported, format, report }) => {
          const record = worldbuilding.adoptImported(agentHandle, imported);
          addChat({ id: client.id, from: client.name, text: `Imported ${record.name}${client.role === "dm" ? "" : `, level ${Number(record.data?.level) || 0}`} (${format === "fg" ? "Fantasy Grounds XML" : format === "foundry" ? "Foundry VTT" : format === "roll20" ? "Roll20" : format === "kraken" ? "Maelstrom" : "a file"}).`, at: Date.now() });
          answer({ ok: true, id: record.id, format, report });
        })
        .catch((error) => answer({ ok: false, error: error instanceof Error ? error.message : "Could not import that character." }));
      return;
    }

    // FG's "GM is typing": the GM's entry has words in it (on) or not; the players are told (it lapses by itself).
    if (msg.type === "typing") {
      if (client.role !== "dm") return;
      for (const [peer, other] of clients) if (other.role !== "dm") send(peer, { type: "typing", on: Boolean(msg.on) });
      return;
    }

    // Level up from a sheet: the owner or the GM.
    if (msg.type === "level-up") {
      const record = records.get(msg.id, seatOf(client));
      if (!record || (client.role !== "dm" && record.owner !== client.name)) {
        send(ws, { type: "error", reason: "You cannot level up that character." });
        return;
      }
      if (worldbuilding.isWb(record)) {
        send(ws, { type: "error", reason: "A Worldbuilding character has no levels: change its fields instead." });
        return;
      }
      const choices = msg.choices && typeof msg.choices === "object" ? { hp: msg.choices.hp === "average" ? "average" : "roll", subclass: text(msg.choices.subclass, "").slice(0, 120), asi: msg.choices.asi && typeof msg.choices.asi === "object" ? msg.choices.asi : {}, feat: text(msg.choices.feat, "").slice(0, 120), expertise: Array.isArray(msg.choices.expertise) ? msg.choices.expertise.slice(0, 4).map((key) => text(key, "").slice(0, 40)) : [], spells: Array.isArray(msg.choices.spells) ? msg.choices.spells.slice(0, 12).map((name) => text(name, "").slice(0, 120)) : [] } : {};
      levelUp(agentHandle, record, msg.package, client.role === "dm" ? record.name : client.name, choices).catch((error) =>
        send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not level up." }),
      );
      return;
    }

    // Fate: a character's rolls, invokes, compels, fate points, stress and
    // consequences, milestones (id: the character); or the table's own (no
    // id): the scene's aspects, the GM's pool, the conflict's kind.
    if (msg.type === "fate") {
      const fate = require("../fate.cjs");
      const args = msg.args && typeof msg.args === "object" ? msg.args : {};
      const fail = (error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." });
      if (!fate.isFateRuleset(ruleset)) {
        send(ws, { type: "error", reason: "This campaign does not play Fate." });
        return;
      }
      if (!msg.id) {
        fate.tableFate(agentHandle, String(msg.action ?? ""), args, seatOf(client), client.role === "dm" ? "GM" : client.name).catch(fail);
        return;
      }
      const record = records.get(String(msg.id), seatOf(client));
      if (!record || !fate.isFate(record) || (client.role !== "dm" && record.owner !== client.name)) {
        send(ws, { type: "error", reason: "That is not your Fate character." });
        return;
      }
      fate.actionFate(agentHandle, record, String(msg.action ?? ""), args, seatOf(client), client.role === "dm" ? record.name : client.name).catch(fail);
      return;
    }

    // Ironsworn and Starforged: moves, burning momentum, choices, progress tracks,
    // assets, the oracles, Delve's sites and the tracker's foes (electron/ironsworn.cjs).
    if (msg.type === "ironsworn") {
      const iron = require("../ironsworn.cjs");
      const answer = (body) => send(ws, { type: "op-result", req: msg.req ?? null, ...body });
      const action = String(msg.action ?? "");
      const args = msg.args && typeof msg.args === "object" ? msg.args : {};
      let run;
      if (iron.TABLE_ACTIONS.has(action)) run = iron.tableIronsworn(agentHandle, action, args, seatOf(client), client.role === "dm" && !["oracle", "site"].includes(action) ? "Combat" : client.name);
      else {
        const record = records.get(String(msg.id ?? ""), seatOf(client));
        if (!record || !iron.isIronsworn(record) || (client.role !== "dm" && record.owner !== client.name)) {
          answer({ ok: false, error: "That is not your Ironsworn character." });
          return;
        }
        run = iron.actionIronsworn(agentHandle, record, action, args, seatOf(client), client.role === "dm" ? record.name : client.name);
      }
      run
        .then((result) => answer({ ok: true, id: String(msg.id ?? ""), result: result && typeof result === "object" && "record" in result ? { ...result, record: undefined } : result }))
        .catch((error) => {
          answer({ ok: false, error: error instanceof Error ? error.message : "Could not do that." });
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." });
        });
      return;
    }

    // Bookkeeping (electron/bookkeeping.cjs): a character's ammunition picked up, an item used
    // (on whom: to), a ration eaten, skins filled, a pack opened, an item put in a container, the
    // GM's exhaustion; and the rests (rest: a character's, or the GM's whole party). Answered as an op.
    if (msg.type === "pack-action") {
      const seat = seatOf(client);
      const reply = (ok, result, error) => send(ws, { type: "op-result", req: msg.req ?? null, ok, id: String(msg.id ?? ""), ...(ok ? { result } : { error }) });
      const record = msg.id ? records.get(String(msg.id), seat) : null;
      if (msg.id && !record) return reply(false, null, "No such record.");
      const args = msg.args && typeof msg.args === "object" ? msg.args : {};
      require("../packGame.cjs")
        .packActionPg(agentHandle, record, String(msg.action ?? ""), args, seat, client.role === "dm" ? (record?.name ?? "GM") : client.name)
        .then((result) => reply(true, result))
        .catch((error) => {
          const message = error instanceof Error ? error.message : "Could not run pack action.";
          reply(false, null, message);
          send(ws, { type: "error", reason: message });
        });
      return;
    }

    if (msg.type === "bookkeeping" || msg.type === "rest") {
      const seat = seatOf(client);
      const reply = (ok, result, error) => send(ws, { type: "op-result", req: msg.req ?? null, ok, id: String(msg.id ?? ""), ...(ok ? { result } : { error }) });
      let confirmUse;
      if (msg.type === "bookkeeping" && msg.action === "use" && msg.receipt !== undefined) {
        confirmUse = itemReceipts.start(client, msg.receipt);
        if (!confirmUse) return reply(false, null, "Invalid or repeated item use. Check Supplies before trying again.");
      }
      const args = msg.args && typeof msg.args === "object" ? msg.args : {};
      const run = async () => {
        const api = bookkeeping();
        await api.ready;
        if (msg.type === "rest") return api.rest({ id: msg.id ? String(msg.id) : undefined, party: Boolean(args.party), kind: String(args.kind ?? msg.action ?? "long"), hitDice: args.hitDice === undefined ? undefined : Number(args.hitDice) }, seat);
        const record = records.get(String(msg.id ?? ""), seat);
        if (!record || record.type !== "character") throw new Error("No such character.");
        return api.act(record, String(msg.action ?? ""), args, seat);
      };
      run()
        .then((result) => {
          confirmUse?.();
          syncTorches(false);
          reply(true, result);
        })
        .catch((error) => {
          reply(false, null, error instanceof Error ? error.message : "Could not do that.");
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." });
        });
      return;
    }

    // Cairn: what a character does outside the fight (rest, Fatigue, spells, Scars, Growth).
    if (msg.type === "cairn") {
      const record = records.get(msg.id, seatOf(client));
      if (!record || !require("../cairn.cjs").isCairn(record) || (client.role !== "dm" && record.owner !== client.name)) {
        send(ws, { type: "error", reason: "That is not your Cairn character." });
        return;
      }
      require("../cairn.cjs")
        .actionCairn(agentHandle, record, String(msg.action ?? ""), msg.args && typeof msg.args === "object" ? msg.args : {}, seatOf(client), client.role === "dm" ? record.name : client.name)
        .catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." }));
      return;
    }

    // Apeira Astra: experience spent on a skill or a characteristic.
    if (msg.type === "character-improve") {
      const record = records.get(msg.id, seatOf(client));
      if (!record || (client.role !== "dm" && record.owner !== client.name)) {
        send(ws, { type: "error", reason: "You cannot improve that character." });
        return;
      }
      require("../astra.cjs")
        .improveAstra(agentHandle, record, { skill: msg.skill ? String(msg.skill) : "", attribute: msg.attribute ? String(msg.attribute) : "" }, seatOf(client), client.role === "dm" ? record.name : client.name)
        .catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not improve." }));
      return;
    }

    // Apeira Astra: a Mark awarded (the GM), a trick learned with it (the player), or a correction (the GM).
    if (msg.type === "character-mark") {
      const record = records.get(msg.id, seatOf(client));
      if (!record || (client.role !== "dm" && record.owner !== client.name)) {
        send(ws, { type: "error", reason: "You cannot change that character's Marks." });
        return;
      }
      require("../astra.cjs")
        .markAstra(agentHandle, record, { action: String(msg.action ?? ""), trick: String(msg.trick ?? "") }, seatOf(client), client.role === "dm" ? record.name : client.name)
        .catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not change the Marks." }));
      return;
    }

    // FG's Library of an adventure module (the GM's): NPCs, encounters, parcels, tables.
    if (msg.type === "library") {
      if (client.role !== "dm") {
        send(ws, { type: "error", reason: "The Library is the GM's." });
        return;
      }
      const library = require("../library.cjs");
      (async () => {
        const moduleName = String(msg.module ?? "");
        // Only an active book's lists and records.
        requireActiveBook(msg.action === "list" ? moduleName : bookOfPath(msg.path) || moduleName);
        // Its module converted first, off this thread (once).
        await prepareModule(library.resolved(moduleName));
        if (msg.action === "list") send(ws, { type: "library", module: moduleName, kind: msg.kind, items: library.list(moduleName, String(msg.kind ?? ""), String(msg.search ?? "")) });
        else if (msg.action === "npc") await combat.add({ recordId: library.ensureNpc(agentHandle, String(msg.path)).id, count: msg.count }, seatOf(client));
        else if (msg.action === "battle") await library.addBattle(agentHandle, String(msg.path), { place: msg.place !== false });
        else if (msg.action === "parcel") library.giveParcel(agentHandle, String(msg.path), party);
        else if (msg.action === "table") require("../content.cjs").rollOn(agentHandle, { path: String(msg.path), hide: true }, agentHandle.seat, client.name);
        else if (msg.action === "story") send(ws, { type: "library", module: moduleName, kind: `story:${msg.path}`, items: [library.storyEntry(String(msg.path))] });
        else throw new Error("What should the Library do?");
      })().catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "The Library could not do that." }));
      return;
    }

    // Dual class or reclass at a level up: the owner or the GM.
    if (msg.type === "class-change") {
      const record = records.get(String(msg.id ?? ""), seatOf(client));
      if (!record || (client.role !== "dm" && record.owner !== client.name)) {
        send(ws, { type: "error", reason: "You cannot change that character's class." });
        return;
      }
      if (worldbuilding.isWb(record)) {
        send(ws, { type: "error", reason: "A Worldbuilding character has no classes: change its fields instead." });
        return;
      }
      changeClass(agentHandle, record, String(msg.mode), String(msg.className ?? ""), client.role === "dm" ? record.name : client.name).catch((error) =>
        send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not change the class." }),
      );
      return;
    }

    // A record dropped on a character sheet (FG's sheet drop): a race or
    // class, a spell, an item. The owner or the GM, with a record this seat sees.
    if (msg.type === "character-drop") {
      const record = records.get(String(msg.id ?? ""), seatOf(client));
      const source = records.get(String(msg.recordId ?? ""), seatOf(client));
      if (!record || record.type !== "character" || (client.role !== "dm" && record.owner !== client.name)) {
        send(ws, { type: "error", reason: "You cannot change that character." });
        return;
      }
      // A treasure parcel dropped on a sheet (FG's, the GM's): its items into the gear, its coins into the purse.
      if (source?.type === "treasureparcel" || source?.type === "treasureparcels") {
        if (client.role !== "dm") {
          send(ws, { type: "error", reason: "The GM hands out parcels." });
          return;
        }
        require("../content.cjs")
          .parcelAction(agentHandle, { action: "character", id: source.id, character: record.id }, "GM")
          .catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not give the parcel." }));
        return;
      }
      (worldbuilding.isWb(record) ? worldbuilding.dropWb(agentHandle, record, source, client.name) : dropOnCharacter(agentHandle, record, source, client.name)).catch((error) =>
        send(ws, { type: "error", reason: error instanceof Error ? error.message : "That does not go on the sheet." }),
      );
      return;
    }

    // Starships (the 2d6 games): the GM makes one from a design; its sheet's
    // edits (a player takes a station with their own character).
    if (msg.type === "starship") {
      const answer = (body) => send(ws, { type: "op-result", req: msg.req ?? null, ...body });
      const ships = require("../starships.cjs");
      const work =
        msg.action === "create"
          ? ships.createShip(agentHandle, { name: text(msg.name, ""), design: text(msg.design, "Free Trader"), visibility: msg.visibility === "gm" ? "gm" : "all" }, seatOf(client))
          : (async () => {
              const record = records.get(String(msg.id ?? ""), seatOf(client));
              if (!record || record.type !== "starship") throw new Error("No such ship.");
              return ships.editShip(agentHandle, record, msg.changes, seatOf(client));
            })();
      work.then((record) => answer({ ok: true, id: record.id })).catch((error) => answer({ ok: false, error: error instanceof Error ? error.message : "Could not do that." }));
      return;
    }

    // Traveller's character wizard (the GM's KrakenCharWizardMGT2): a player's Traveller made term by term, the host's dice rolling.
    if (msg.type === "mgt2-life") {
      const answer = (body) => send(ws, { type: "op-result", req: msg.req ?? null, ...body });
      const owner = client.role === "dm" ? text(msg.owner, "").slice(0, 24) : client.name;
      require("../mgt2.cjs")
        .lifeAction(agentHandle, owner, { action: text(msg.action, "view"), name: text(msg.name, ""), fn: text(msg.fn, ""), args: Array.isArray(msg.args) ? msg.args.slice(0, 4) : [], build: msg.build && typeof msg.build === "object" ? msg.build : undefined }, client.role === "dm" ? seatOf(client) : { role: "dm", name: client.name, player: true, builtFor: client.name })
        .then((result) => answer({ ok: true, id: result.id ?? "", life: result.life ?? null, problems: result.problems ?? [] }))
        .catch((error) => answer({ ok: false, error: error instanceof Error ? error.message : "Could not do that." }));
      return;
    }

    // A Race, Background or Class dropped on a 5E sheet, with the choices its dialog made (or plan: what it asks).
    // The owner or the GM, with a record this seat sees; answered as an op so the dialog shows a refusal.
    if (msg.type === "character-apply") {
      const answer = (body) => send(ws, { type: "op-result", req: msg.req ?? null, ...body });
      const record = records.get(String(msg.id ?? ""), seatOf(client));
      const source = records.get(String(msg.recordId ?? ""), seatOf(client));
      const dnd5e = require("../dnd5e.cjs");
      if (!record || record.type !== "character" || !dnd5e.is5e(record) || (client.role !== "dm" && record.owner !== client.name)) {
        answer({ ok: false, error: "You cannot change that character." });
        return;
      }
      dnd5e
        .apply5e(agentHandle, record, source, { choices: msg.choices, plan: msg.plan === true }, seatOf(client), client.role === "dm" ? record.name : client.name)
        .then((result) => answer({ ok: true, id: record.id, result: result.plan ?? { summary: result.summary } }))
        .catch((error) => answer({ ok: false, error: error instanceof Error ? error.message : "Could not apply that." }));
      return;
    }

    if (msg.type === "character-edit") {
      const record = records.get(String(msg.id ?? ""), seatOf(client));
      if (!record || record.type !== "character") {
        send(ws, { type: "error", reason: "No such character." });
        return;
      }
      editCharacter(agentHandle, record, msg.changes, seatOf(client)).catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not change that." }));
      return;
    }

    // A SIEGE check from a sheet: the owner or the GM rolls it.
    if (msg.type === "siege-check") {
      const record = records.get(msg.id, seatOf(client));
      if (!record || (client.role !== "dm" && record.owner !== client.name)) {
        send(ws, { type: "error", reason: "You cannot roll for that character." });
        return;
      }
      // A Worldbuilding character's number field: d20 + it, or the field's own formula.
      if (worldbuilding.isWb(record)) {
        withManual(msg, () => worldbuilding.rollWb(agentHandle, record, { field: msg.attribute, bonus: msg.bonus, dc: msg.dc, label: msg.label }, client.role === "dm" ? record.name : client.name), client).catch((error) =>
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not roll that." }),
        );
        return;
      }
      withManual(msg, () => siegeCheck(agentHandle, record, { attribute: msg.attribute, cl: msg.cl, bonus: msg.bonus, label: msg.label, addLevel: typeof msg.addLevel === "boolean" ? msg.addLevel : undefined, ...(["check", "save", "skill", "morale", ...(require("../../shared/rulesets/registry.mjs").rulesetOfRecord(record.data?.ruleset).rollKinds ?? [])].includes(msg.kind) ? { kind: msg.kind, skill: text(msg.skill, ""), dc: typeof msg.dc === "string" && !msg.dc.trim() ? undefined : num(msg.dc, undefined), advantage: ["advantage", "disadvantage", "boon", "bane"].includes(msg.advantage) ? msg.advantage : "" } : {}) }, client.role === "dm" ? record.name : client.name), client).catch((error) =>
        send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not roll that." }),
      );
      return;
    }

    // The campaign's content (electron/content.cjs): copies, story, random tables, identifying
    // items, encounters, parcels, quests. The GM's, but for a table roll; answered as an op.
    if (["record-copy", "record-revert", "story", "table-roll", "identify", "encounter", "parcel", "quest", "npc-import", "item-forge", "race-import", "item-import", "module-export", "foundry-import"].includes(msg.type)) {
      const seat = seatOf(client);
      const reply = (ok, result, error) => send(ws, { type: "op-result", req: msg.req ?? null, ok, id: result?.id ?? "", ...(ok ? { result } : { error }) });
      require("../content.cjs")
        .message(agentHandle, msg, { seat, from: client.role === "dm" ? "GM" : client.name, readBook: agentHandle.readBookRecord })
        .then((result) => reply(true, result))
        .catch((error) => reply(false, null, error instanceof Error ? error.message : "Could not do that."));
      return;
    }

    // Record changes from a client: { op: create | update | delete, ... }.
    // The answer carries req back so the client can match it.
    if (msg.type === "op") {
      const seat = seatOf(client);
      try {
        if (seat?.role !== "dm") {
          const { isCampaignArt } = require("../campaignAssets.cjs");
          const canUseArt = (ref) => {
            if (isCampaignArt(ref)) return typeof campaignArtUsed === "function" ? campaignArtUsed(client, ref) : false;
            if (!ref.includes("@") || ref.startsWith("@")) return !ref.startsWith("@");
            const named = ref.split("@")[1]?.trim() ?? "";
            if (!named) return false;
            const info = books?.list?.().find((b) => b.id === named || b.name === named || b.title === named);
            return Boolean(info && canRead(client, info.id)) || canRead(client, named);
          };
          playerOp(msg, records, ruleset, agentHandle, { canUseArt });
        }
        let record;
        if (msg.op === "create" && msg.blank === true && msg.input?.type === "character") record = characters.createBlank(agentHandle, msg.input.name, seat);
        else if (msg.op === "create") record = records.create(msg.input, seat);
        else if (msg.op === "update") record = records.update(msg.id, msg.patch, seat, { replace: msg.replace === true });
        else if (msg.op === "delete") record = records.remove(msg.id, seat);
        else throw new Error("Unknown change.");
        send(ws, { type: "op-result", req: msg.req ?? null, ok: true, id: record.id });
      } catch (error) {
        send(ws, { type: "op-result", req: msg.req ?? null, ok: false, error: error instanceof Error ? error.message : "Not allowed." });
      }
      return;
    }

    // Sounds, the GM's: a one-shot or effect for everyone (a folder plays one of
    // its sounds at random), the ambience loops, the music, and the chat's triggers.
    if (["sound-play", "sound-stop", "ambience", "music", "sound-triggers", "scene-sound"].includes(msg.type)) {
      if (client.role !== "dm") {
        send(ws, { type: "error", reason: "Only the GM plays sounds for the table." });
        return;
      }
      try {
        if (msg.type === "sound-play") audio.playSound(msg.id, msg.volume);
        else if (msg.type === "sound-stop") broadcast({ type: "sound-stop", ...(typeof msg.id === "string" && msg.id ? { id: msg.id.slice(0, 300) } : {}) });
        else if (msg.type === "ambience") audio.ambience(msg.action, msg.id, msg.volume);
        else if (msg.type === "scene-sound") audio.sceneSound(String(msg.action ?? "view"));
        else if (msg.type === "music") audio.music(msg.action, msg.id, msg);
        // A sound pack's own trigger switched on or off (the Chat triggers tab), else the GM's whole list.
        else if (msg.pack && typeof msg.pack === "object") setPackTrigger(msg.pack.id, msg.pack.enabled);
        else setTriggers(msg.triggers);
      } catch (error) {
        send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not play that." });
      }
      return;
    }

    // FG's /kick: the GM sends a player away from the table.
    if (msg.type === "kick") {
      if (client.role !== "dm") {
        send(ws, { type: "error", reason: "Only the GM can kick." });
        return;
      }
      const gone = kick(msg.name, { ban: Boolean(msg.ban) });
      if (!gone) send(ws, { type: "error", reason: `Nobody called ${text(msg.name, "")} is at the table.` });
      return;
    }
    // The GM's Ban list: read it, or let someone sit here again.
    if (msg.type === "bans") {
      if (client.role !== "dm") return;
      if (msg.action === "unban" && !unban(msg.name)) send(ws, { type: "error", reason: `${text(msg.name, "")} is not banned.` });
      else send(ws, { type: "bans", bans });
      return;
    }
    // Away (/afk, idle) and a raised hand: a player's own; the GM's for a player (name).
    if (msg.type === "presence") {
      const change = { ...(msg.afk !== undefined ? { afk: msg.afk } : {}), ...(msg.idle !== undefined ? { idle: msg.idle } : {}), ...(msg.hand !== undefined ? { hand: msg.hand } : {}) };
      if (client.role === "dm") {
        const seat = presenceOf(msg.name);
        if (!seat) send(ws, { type: "error", reason: `Nobody called ${text(msg.name, "")} is at the table.` });
        else setPresence(seat, change);
      } else setPresence(client, change);
      return;
    }
    // The GM rings a player's bell.
    if (msg.type === "ring") {
      if (client.role !== "dm") return;
      if (!ring(msg.name, client.name)) send(ws, { type: "error", reason: `Nobody called ${text(msg.name, "")} is at the table.` });
      return;
    }
    // The GM pulls the players' maps to the GM's view.
    if (msg.type === "view-pull") {
      if (client.role !== "dm") return;
      try {
        const done = pullView(msg, client.name);
        send(ws, { type: "notice", text: done.pulled ? `Pulled ${done.pulled} player${done.pulled === 1 ? "" : "s"} to your view.` : "No players to pull." });
      } catch (error) {
        send(ws, { type: "error", reason: error instanceof Error ? error.message : "Not allowed." });
      }
      return;
    }
    // Ask the players: an owner rolls their character's part of the party's roll from its card (the GM anyone's).
    if (msg.type === "party-prompt-roll") {
      promptRoll(String(msg.prompt ?? ""), String(msg.member ?? ""), seatOf(client)).catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not roll that." }));
      return;
    }

    // The GM's Session Log: the sittings, one's chat, an export (answered as an op).
    if (msg.type === "chat-log") {
      const reply = (ok, result, error) => send(ws, { type: "op-result", req: msg.req ?? null, ok, ...(ok ? { result } : { error }) });
      try {
        if (client.role !== "dm") throw new Error("The Session Log is the GM's (your own chat exports from the chat itself).");
        reply(true, sessionLog({ action: msg.action, id: msg.id, format: msg.format, title: msg.title }));
      } catch (error) {
        reply(false, null, error instanceof Error ? error.message : "Could not read the log.");
      }
      return;
    }

    // FG's /vote: a question everyone answers yes or no; the counts show to all.
    if (msg.type === "vote") {
      const question = text(msg.question, "").slice(0, 200);
      if (question) startVote(question, client);
      return;
    }
    if (msg.type === "vote-cast") {
      castVote(String(msg.id ?? ""), msg.choice, client.name);
      return;
    }
    // A ready check: the GM asks who is back at the table (after a break); each player answers I'm back.
    if (msg.type === "ready-check") {
      if (client.role === "dm") startReadyCheck(client);
      return;
    }
    if (msg.type === "ready-back") {
      if (client.role === "player") answerReady(String(msg.id ?? ""), client.name);
      return;
    }
    if (msg.type === "ready-end") {
      if (client.role === "dm") endReadyCheck();
      return;
    }
    // The GM's Folders window's Refresh, from a browser seat (the app's own window asks its backend directly).
    if (msg.type === "content-refresh") {
      if (client.role !== "dm") return;
      agentHandle.contentChanged?.();
      return;
    }
    // GM-only live table diagnostics (queue depth, seat readiness, record count — polled only while System > Performance is open).
    if (msg.type === "diagnostics") {
      if (client.role !== "dm") return;
      const seats = [];
      for (const [sock, c] of clients) {
        if (!c.joined) continue;
        seats.push({
          id: c.id,
          name: c.name,
          role: c.role,
          queuedBytes: Number(sock?.bufferedAmount) || 0,
          ready: sock?.readyState === 1,
        });
      }
      send(ws, { type: "diagnostics", at: Date.now(), seats, records: records.list({}).length });
      return;
    }

    // FG's /save: the GM saves the campaign now.
    if (msg.type === "save") {
      if (client.role !== "dm") return;
      const reqId = typeof msg.reqId === "string" ? msg.reqId.slice(0, 64) : undefined;
      // Only "saved" when it is on the disk (onChange returns false when the write failed).
      if (onChange("save") === false) send(ws, { type: "error", ...(reqId ? { saveAck: reqId } : {}), reason: "The campaign could not be saved to the disk. Check the drive has space and nothing has the campaign's files open, then save again. Changes are still pending." });
      else send(ws, { type: "notice", ...(reqId ? { saveAck: reqId } : {}), text: "Campaign saved." });
      return;
    }

    if (handleMapMessage(ws, client, msg)) return;
    if (handleCombatMessage(ws, client, msg)) return;

    // The party's watch order and formation: a player places their own
    // characters; the GM anyone, and fills, turns and clears the formation.
    if (msg.type === "party-order") {
      try {
        party.changeOrder(agentHandle, seatOf(client), msg);
      } catch (error) {
        send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." });
      }
      return;
    }

    // Bastions (5E 2024): a player manages their own character's, the GM any, and advances the bastion turn.
    if (msg.type === "party-bastion") {
      try {
        const result = require("../bastion.cjs").bastionAction(agentHandle, seatOf(client), msg);
        send(ws, { type: "op-result", req: msg.req ?? null, ok: true, id: "", result });
      } catch (error) {
        send(ws, { type: "op-result", req: msg.req ?? null, ok: false, id: "", error: error instanceof Error ? error.message : "Could not do that." });
      }
      return;
    }

    // A shop (electron/shop.cjs): the GM makes and stocks it; a player opens one shared with them and buys for
    // their own character; the GM sells a character's item to it. Answered as an op.
    if (msg.type === "shop") {
      const seat = seatOf(client);
      const reply = (ok, result, error) => send(ws, { type: "op-result", req: msg.req ?? null, ok, id: result?.id ?? "", ...(ok ? { result } : { error }) });
      const { type: _type, req: _req, ...args } = msg;
      require("../shop.cjs")
        .shopAction(agentHandle, args, { seat, from: client.role === "dm" ? "GM" : client.name, readBook: agentHandle.readBookRecord })
        .then((result) => reply(true, result))
        .catch((error) => reply(false, null, error instanceof Error ? error.message : "Could not do that."));
      return;
    }

    // The party's stash, where players trade: put an item of your character's in, take one out into your character's gear.
    if (msg.type === "party-stash") {
      const seat = seatOf(client);
      const character = records.get(String(msg.character ?? ""), seat);
      if (!character || character.type !== "character" || (client.role !== "dm" && String(character.owner ?? "").toLowerCase() !== client.name.toLowerCase())) {
        send(ws, { type: "error", reason: "That is not your character." });
        return;
      }
      const who = client.role === "dm" ? "GM" : client.name;
      const run = msg.action === "put" ? party.stashPut(agentHandle, character, String(msg.key ?? ""), (changes) => editCharacter(agentHandle, character, changes, seat), who) : msg.action === "take" ? party.stashTake(agentHandle, character, String(msg.id ?? ""), who) : Promise.reject(new Error("Put or take."));
      run.catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." }));
      return;
    }

    // The party sheet's actions (the GM's): award XP, hand out the parcel,
    // group checks and saves.
    // FG's Sell (unassigned items at a percent of their cost) and Identified / Identify All on the parcel.
    if (msg.type === "party-sell" || msg.type === "party-identify" || msg.type === "party-attack") {
      if (client.role !== "dm") {
        send(ws, { type: "error", reason: "Only the GM can do that." });
        return;
      }
      try {
        if (msg.type === "party-attack") party.partyAttack(agentHandle, msg.bonus ?? 0, client.name, Boolean(msg.secret));
        else if (msg.type === "party-sell") party.sellParcel(agentHandle, msg.percent ?? 50, client.name);
        else party.identifyParcel(agentHandle, text(msg.id, ""), msg.on !== false);
      } catch (error) {
        send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." });
      }
      return;
    }
    if (["party-award-xp", "party-award", "party-add-award", "party-distribute", "party-group"].includes(msg.type)) {
      if (client.role !== "dm") {
        send(ws, { type: "error", reason: "Only the GM can do that." });
        return;
      }
      const run =
        msg.type === "party-award-xp"
          ? party.awardXP(agentHandle, msg.xp, client.name, text(msg.member, ""), text(msg.reason, "").slice(0, 300))
          : msg.type === "party-add-award"
            ? party.addCustomAward(agentHandle, { reason: text(msg.reason, "").slice(0, 300), xp: msg.xp, memberId: text(msg.member, ""), awardNow: Boolean(msg.awardNow) }, client.name)
            : msg.type === "party-award"
              ? party.awardEntries(agentHandle, msg.kind, msg.id, client.name)
              : msg.type === "party-distribute"
                ? party.distribute(agentHandle, client.name)
                : msg.mode || msg.kind === "skill" || msg.skill
                  ? // The party sheet's group roll for every game: a check, save or skill; rolled now, or asked of the players.
                    party.partyRoll(agentHandle, { kind: ["check", "save", "skill"].includes(msg.kind) ? msg.kind : "check", attribute: text(msg.attribute, "").slice(0, 60), skill: text(msg.skill, "").slice(0, 60), dc: num(msg.dc ?? msg.cl, 0), mode: msg.mode === "ask" ? "ask" : "roll", members: Array.isArray(msg.members) ? msg.members.slice(0, 40) : undefined }, client.name)
                  : party.groupCheck(agentHandle, msg.kind === "save" ? "save" : "check", msg.attribute, msg.cl, client.name);
      run.catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." }));
      return;
    }
  }

  return { handleMessage };
}

module.exports = { createWsDispatch };
