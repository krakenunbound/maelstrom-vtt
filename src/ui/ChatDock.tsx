import { createPortal } from "react-dom";
import { usePreviewed } from "./pickerPreview";
import { BRAND } from "../../shared/brand.mjs";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Session } from "../session/useSession";
import { characterDice, D66_SIDES, DICE_LOOK_DRAG, diceStore, FATE_SIDES, tower as towerDrops, type DiceLook, altHeld } from "../dice/diceStore";
import { commandsFor, getUiScale, runChat, type Command } from "./chatCommands";
import { ModifierBox, ModifierKeys } from "./ModifierBox";
import { exportChat } from "../notes/SessionLog";
import { ChatLinkChip } from "./ChatParts";
import { hasLink, linkFrom, slotDrag, TABLE_RESULT_DRAG } from "./linkDrag";
import type { QuickSlot } from "../session/useSession";
import { chatRunner } from "./chatRunner";
import { DieShape, Icon } from "./icons";
import { useWindows } from "./Windows";
import { playSoundForTable } from "./useOpenLink";
import { rulesetFor } from "../../shared/rulesets/registry.mjs";
import { chatRollExampleFor, resolveTraySidesFor } from "../../shared/rulesets/diceTray.mjs";
import { gameLanguages, knownLanguages, sameLanguage } from "../../shared/text/languages.mjs";
// The scripts chat languages are written in (each font loads only when its letters are shown).
import "@fontsource/noto-sans-runic/runic-400.css";
import "@fontsource/noto-sans-ogham/ogham-400.css";
import "@fontsource/noto-serif-georgian/georgian-400.css";
import "@fontsource/noto-sans-old-persian/old-persian-400.css";
import "@fontsource/noto-sans-old-south-arabian/old-south-arabian-400.css";
import "@fontsource/noto-sans-phoenician/phoenician-400.css";
import "@fontsource/noto-sans-old-hungarian/old-hungarian-400.css";
import "@fontsource/noto-sans-gothic/gothic-400.css";
import "@fontsource/noto-sans-coptic/coptic-400.css";
import "@fontsource/noto-sans-old-italic/old-italic-400.css";
import "@fontsource/noto-sans-old-turkic/old-turkic-400.css";
import { markDocking, openPopOut, PopOutResizeHandles, PopOutWindow, screenOffset, type ScreenPlace } from "./PopOut";
import "../effects/effects.css";
import { cssX, cssY, pageZoom } from "./pageZoom";
import { GM } from "./gmTitle";
import { askVoice, speakingAs, CHAT_DRAFT } from "./chat/voice";
import { TRAY, MANY, CUSTOM, QUICK, useTrayArt } from "./chat/trayArt";
import { formulaOf } from "./chat/rollCards";
import { useChatPlacement } from "./chat/useChatPlacement";
import { useDiceHand } from "./chat/useDiceHand";
import { chatLineKey, Line } from "./chat/ChatLineView";
import { towerTextDrop, ExternalTower } from "./chat/ExternalTower";

export { askVoice, speakingAs, CHAT_DRAFT, startWhisper } from "./chat/voice";
export { RollCard, type RollDrop } from "./chat/rollCards";

// Where chat last was in a window of its own (in this browser).
function chatPlace(): ScreenPlace | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem("kraken-window:chat") ?? "null");
    return saved && Number.isFinite(saved.sx) ? saved : null;
  } catch {
    return null;
  }
}

function rememberChat(place: ScreenPlace | null) {
  try {
    window.localStorage.setItem("kraken-window:chat", JSON.stringify(place));
  } catch {
    /* only the place is lost */
  }
}

export function ChatDock({ session }: { session: Session }) {
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const begin = (event: Event) => {
      const text = String((event as CustomEvent).detail ?? "");
      setDraft(text);
      requestAnimationFrame(() => {
        const field = input.current;
        if (!field) return;
        field.focus();
        field.setSelectionRange(text.length, text.length);
      });
    };
    window.addEventListener(CHAT_DRAFT, begin);
    return () => window.removeEventListener(CHAT_DRAFT, begin);
  }, []);
  const [pool, setPool] = useState<number[]>([]);
  // The modifier box is the host's (each seat's own): every roll this seat starts reads it.
  const modifier = session.modifiers.total;
  const [tower, setTower] = useState(false);
  const [chatOpts, setChatOpts] = useState<{ pinned: boolean; onTop: boolean }>(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem("kraken-chat-opts") ?? "null");
      if (saved && typeof saved === "object") return { pinned: Boolean(saved.pinned), onTop: Boolean(saved.onTop) };
    } catch {
      /* defaults */
    }
    return { pinned: false, onTop: false };
  });
  const updateChatOpts = (patch: Partial<{ pinned: boolean; onTop: boolean }>) => {
    setChatOpts((cur) => {
      const next = { ...cur, ...patch };
      try {
        window.localStorage.setItem("kraken-chat-opts", JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };
  const windows = useWindows();
  // /id: who the GM speaks as for now; /gmid: the GM's own name, kept in this browser.
  // A player speaks as one of their characters (FG's identity list under the
  // chat), or as themselves; taking a character makes it who they speak as.
  const [speakAs, setSpeakAs] = useState("");
  // Shared (the tracker's header acts for the character spoken as).
  useEffect(() => speakingAs.set(speakAs), [speakAs]);
  const me = session.players.find((seat) => seat.id === session.selfId)?.name ?? "";
  // Who this seat speaks as: a player's own characters; the GM's, the characters no player has taken (made by the GM).
  const myCharacters = Object.values(session.records)
    .filter((record) => record.type === "character" && (session.role === "dm" ? !record.owner || record.owner === me : record.owner === me))
    .map((record) => record.name)
    .sort();
  // FG's Set GM voice to active CT (CTAV): the GM speaks as the creature whose turn it is (not a character),
  // and as the GM again on a character's turn.
  const activeEntry = session.combat.entries.find((entry) => entry.id === session.combat.active);
  const voiceFollows = session.role === "dm" && Boolean((session.options as { gmVoiceActive?: boolean }).gmVoiceActive);
  const activeVoice = voiceFollows && activeEntry && session.records[activeEntry.recordId ?? ""]?.type !== "character" ? activeEntry.name : "";
  useEffect(() => {
    if (voiceFollows) setSpeakAs(activeVoice);
  }, [activeVoice, voiceFollows]);
  // A creature asked for (Speak as on its record): it joins the voices and is spoken as.
  const askedVoice = useSyncExternalStore(askVoice.subscribe, askVoice.get);
  const [extraVoices, setExtraVoices] = useState<string[]>([]);
  useEffect(() => {
    if (!askedVoice.name || session.role !== "dm") return;
    setExtraVoices((list) => (list.includes(askedVoice.name) ? list : [askedVoice.name, ...list].slice(0, 12)));
    setSpeakAs(askedVoice.name);
  }, [askedVoice.at]);
  const voices = [...new Set([...(activeVoice ? [activeVoice] : []), ...extraVoices, ...myCharacters])];
  const mineKey = myCharacters.join("|");
  const known = useRef<string[]>([]);
  useEffect(() => {
    if (session.role === "dm") return;
    const added = myCharacters.find((name) => !known.current.includes(name));
    known.current = myCharacters;
    if (added) setSpeakAs(added);
    else if (speakAs && !myCharacters.includes(speakAs)) setSpeakAs(myCharacters[0] ?? "");
  }, [mineKey, session.role]);
  const [gmName, setGmNameState] = useState(() => {
    try {
      return window.localStorage.getItem("kraken-gm-name") ?? "";
    } catch {
      return "";
    }
  });
  const setGmName = (name: string) => {
    setGmNameState(name);
    try {
      window.localStorage.setItem("kraken-gm-name", name);
    } catch {
      /* this time only */
    }
  };
  const [helpOpen, setHelpOpen] = useState(false);
  // A link dropped into the entry (a record, a picture, a page, a table's result), sent with the next line;
  // the GM's Share posts a record's words with it.
  const [attached, setAttached] = useState<QuickSlot | null>(null);
  const [share, setShare] = useState(false);
  // Lines this seat sent (FG's Up and Down in the entry), the newest last; recall: the one shown now (-1: none).
  const sent = useRef<string[]>([]);
  const recall = useRef(-1);
  const remember = (line: string) => {
    const text = line.trim();
    if (text && sent.current.at(-1) !== text) sent.current = [...sent.current, text].slice(-50);
    recall.current = -1;
  };
  const [linkOver, setLinkOver] = useState(false);
  // A right-click menu over the tray: how many of a die to roll, or the modifier's quick values.
  const [menu, setMenu] = useState<{ x: number; y: number; sides: number | null; custom?: boolean } | null>(null);
  // This seat's own set, on the tray's dice (the GM's too).
  const diceSettings = useSyncExternalStore(diceStore.subscribe, diceStore.settings);
  // The GM's chat picture, beside everything the GM says.
  const gmIcon = usePreviewed("gmIcon", session.options.gmIcon);
  const gmIconUrl = gmIcon ? session.decalUrl(gmIcon, "gmicon") : "";
  // Speaking as one of my characters: its own dice (the character tier), if it has them.
  const speaking = speakAs && session.role !== "dm" ? Object.values(session.records).find((record) => record.type === "character" && record.owner === me && record.name === speakAs) : undefined;
  const mine = characterDice(speaking)?.look ?? diceSettings.look;
  // The language spoken in (FG's chat language menu): a player any their character knows; the GM
  // the game's, the GM's own list and every one the characters know.
  const [lang, setLang] = useState("");
  const tongues = (() => {
    const names =
      session.role === "dm"
        ? [...gameLanguages(rulesetFor(session.ruleset ?? "").id), ...(session.options.languages ?? []), ...Object.values(session.records).filter((record) => record.type === "character").flatMap((record) => knownLanguages(record.data))]
        : knownLanguages(speaking?.data);
    return names.filter((name, index) => names.findIndex((other) => sameLanguage(other, name)) === index);
  })();
  useEffect(() => {
    if (lang && !tongues.some((name) => sameLanguage(name, lang))) setLang("");
  }, [tongues.join("|"), lang]);
  const mineCommands = commandsFor(session.role === "dm");
  const typedCommand = /^\/(\S*)$/.exec(draft);
  const suggestions: Command[] = typedCommand ? mineCommands.filter((command) => command.names.some((name) => name.startsWith(typedCommand[1].toLowerCase()))) : [];
  // The name being typed, finished: "/wh" is /whisper, "/w" stays /w.
  const finish = (command: Command) => command.names.find((name) => typedCommand && name.startsWith(typedCommand[1].toLowerCase())) ?? command.names[0];
  const myNames = new Set(
    [
      session.players.find((seat) => seat.id === session.selfId)?.name ?? "",
      ...(session.role === "dm" ? ["GM", "Game Master"] : []),
      ...voices,
    ]
      .filter(Boolean)
      .map((name) => name.toLowerCase()),
  );
  const lastWhisperFrom = [...session.chat].reverse().find((line) => line.to && line.id !== session.selfId && !myNames.has(String(line.from ?? "").toLowerCase()))?.from ?? null;
  const traySize = Math.round(36 * Math.min(1.6, Math.max(0.6, diceSettings.tray ?? 1)));
  const activeRuleset = rulesetFor(session.ruleset);
  const traySides = resolveTraySidesFor(activeRuleset, session.options.diceTray);
  const traySideSet = new Set(traySides);
  const customMenuDice = [...TRAY.filter((s) => !traySideSet.has(s)), ...CUSTOM.filter((s) => !traySideSet.has(s))];
  const trayArt = useTrayArt(mine);
  const trayDie = (sides: number, size: number) =>
    trayArt[sides] ? (
      <img className="tray-die-3d" src={trayArt[sides]} width={size} height={size} alt="" draggable={false} />
    ) : (
      <DieShape sides={sides === FATE_SIDES || sides === D66_SIDES || sides === 3 ? 6 : sides} size={size - 8} label={sides === 100 ? "%" : sides === FATE_SIDES ? "+" : sides === D66_SIDES ? "66" : sides} look={mine} />
    );
  useEffect(() => {
    if (!menu) return;
    const view = dock.current?.ownerDocument.defaultView ?? window;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      if (event.target instanceof Element && event.target.closest(".tray-menu")) return;
      setMenu(null);
    };
    view.addEventListener("pointerdown", close, true);
    view.addEventListener("keydown", close);
    return () => {
      view.removeEventListener("pointerdown", close, true);
      view.removeEventListener("keydown", close);
    };
  }, [menu]);
  const towerButton = useRef<HTMLButtonElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLElement>(null);
  // Chat in a window of its own, for another monitor.
  const [out, setOut] = useState<Window | null>(null);
  // The log stays at the newest line (as FG's chat): whenever anything in it
  // changes (a line, a roll card filling in once its dice land, the window
  // resized), unless the reader has scrolled up to read back.
  const stuck = useRef(true);
  const lastScrollTop = useRef(0);
  useEffect(() => {
    const element = log.current;
    if (!element) return;
    let raf = 0;
    const snapToBottom = () => {
      element.scrollTop = element.scrollHeight;
      lastScrollTop.current = element.scrollTop;
    };
    const toBottom = () => {
      if (!stuck.current) return;
      snapToBottom();
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (stuck.current) snapToBottom();
      });
    };
    const onScroll = () => {
      const top = element.scrollTop;
      const nearBottom = element.scrollHeight - top - element.clientHeight < 48;
      // Only unstick when the reader actually scrolled upward away from the bottom —
      // never because incoming messages/cards increased scrollHeight before layout settled.
      if (nearBottom) stuck.current = true;
      else if (top < lastScrollTop.current - 2) stuck.current = false;
      lastScrollTop.current = top;
    };
    const onWheel = (event: WheelEvent) => {
      if (event.deltaY < 0) stuck.current = false;
    };
    element.addEventListener("scroll", onScroll, { passive: true });
    element.addEventListener("wheel", onWheel, { passive: true });
    const changes = new MutationObserver(toBottom);
    changes.observe(element, { childList: true, subtree: true, characterData: true });
    const sizes = new ResizeObserver(toBottom);
    sizes.observe(element);
    stuck.current = true;
    snapToBottom();
    return () => {
      if (raf) cancelAnimationFrame(raf);
      element.removeEventListener("scroll", onScroll);
      element.removeEventListener("wheel", onWheel);
      changes.disconnect();
      sizes.disconnect();
    };
  }, [out]);
  useEffect(() => {
    const element = log.current;
    if (!element || !stuck.current) return;
    element.scrollTop = element.scrollHeight;
    lastScrollTop.current = element.scrollTop;
    const id = requestAnimationFrame(() => {
      if (stuck.current && log.current) {
        log.current.scrollTop = log.current.scrollHeight;
        lastScrollTop.current = log.current.scrollTop;
      }
    });
    return () => cancelAnimationFrame(id);
  }, [session.chat]);
  // Left out last time: out again (the app allows it; a browser may not).
  useEffect(() => {
    const place = chatPlace();
    if (!place) return;
    const child = openPopOut("Chat", place);
    if (child) setOut(child);
    return () => child?.close();
  }, []);
  // It goes when the table does.
  useEffect(() => {
    if (!out) return;
    const close = () => out.close();
    window.addEventListener("pagehide", close);
    return () => {
      window.removeEventListener("pagehide", close);
      close();
    };
  }, [out]);
  // Sync popped-out Chat window with Pin-to-position and Always-on-top.
  useEffect(() => {
    if (!out || out.closed) return;
    const sync = () => {
      if (out.closed) return;
      void window.kraken?.popOutOnTop?.(out.name, chatOpts.onTop);
      void window.kraken?.popOutPin?.(out.name, chatOpts.pinned);
    };
    sync();
    const t = window.setTimeout(sync, 180);
    return () => window.clearTimeout(t);
  }, [out, chatOpts.onTop, chatOpts.pinned]);
  const popOut = () => {
    const rect = dock.current?.getBoundingClientRect();
    const scale = window.kraken ? getUiScale() : pageZoom();
    const offset = screenOffset(scale);
    const place = {
      sx: Math.round(offset.x + (rect?.left ?? 12) * scale),
      sy: Math.round(offset.y + (rect?.top ?? 200) * scale),
      w: Math.round((rect?.width ?? 380) * scale),
      h: Math.round((rect?.height ?? 460) * scale),
    };
    const child = openPopOut("Chat", place);
    if (!child) return;
    rememberChat(place);
    setOut(child);
  };
  const bringBack = () => {
    markDocking(out);
    rememberChat(null);
    setOut(null);
    out?.close();
  };

  const poolFormula = () => formulaOf(pool);

  // A chat line run as if typed here: from the entry, or from a quick slot
  // (a macro such as /roll 4d6k3, or dice kept on one).
  const runLine = (line: string) => {
    runChat(line, {
      session,
      openWindow: (kind, title) => windows.open(kind, title),
      closeWindow: (kind) => windows.windows.filter((item) => item.kind === kind).forEach((item) => windows.close(item.key)),
      addModifier: (value, label) => session.modify({ action: "add", value, label }),
      tower,
      speakAs: speakAs || (session.role === "dm" ? gmName : ""),
      lang,
      setSpeakAs,
      setGmName,
      lastWhisperFrom,
      showHelp: () => setHelpOpen(true),
    });
    // Dice into the tower, or a blind roll: they drop in, as from the tray.
    const towerRoll = /^\/(?:(r|roll|die)|blindroll|br|tower)\s+(\S+)/i.exec(line.trim());
    if (towerRoll && (!towerRoll[1] || tower)) dropInTower([...towerRoll[2].matchAll(/d(\d+|%|f)/gi)].map((match) => (match[1] === "%" ? 100 : /f/i.test(match[1]) ? FATE_SIDES : Number(match[1]))));
  };
  const runner = useRef(runLine);
  runner.current = runLine;
  useEffect(() => {
    chatRunner.run = (line) => runner.current(line);
    return () => {
      chatRunner.run = null;
    };
  }, []);

  // A roll into the tower the roller will not see: the dice still drop in.
  const dropInTower = (dice: number[], from?: { x: number; y: number }) => {
    if (session.role === "dm" || session.options.towerReveal || out) return;
    const rect = towerButton.current?.getBoundingClientRect();
    if (!rect) return;
    // Dropped right on the tower, they still tumble in from just beside it.
    const near = from && Math.hypot(from.x - rect.left, from.y - rect.top) > 90;
    const start = near && from ? from : { x: rect.left - 120, y: rect.top - 160 };
    towerDrops.drop({ sides: dice, from: { x: start.x / window.innerWidth, y: start.y / window.innerHeight, vx: 0, vy: 0 }, to: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } });
  };
  const rollDice = (dice: number[], inTower: boolean, from?: { x: number; y: number }) => {
    if (dice.length === 0) return;
    session.roll(formulaOf(dice), "", "", inTower, "public", speakAs || (session.role === "dm" ? gmName : ""));
    if (inTower) dropInTower(dice, from);
    setPool([]);
  };
  const rollPool = () => rollDice(pool, tower);
  // The tower apart from the chat (the GM's Settings, or this seat's local override), or in the tray.
  const external = typeof diceSettings.towerExternalLocal === "boolean" ? diceSettings.towerExternalLocal : Boolean(session.options.towerExternal);
  const towerTitle =
    session.role === "dm"
      ? "Dice tower: your rolls stay hidden from players. Drop dice here, or click to turn it on or off"
      : session.options.towerReveal
        ? GM("Dice tower: the GM and you see the roll. Drop dice here, or click to turn it on or off")
        : GM("Dice tower: only the GM sees the roll. Drop dice here, or click to turn it on or off");

  const { ghost, ghostEl, dragged, pickUp, startDrag } = useDiceHand({ session, dock, tower, pool, setPool, setMenu, rollDice });
  const { anchored, dockStyle, dragChat, stretch, resetSize, resetPos } = useChatPlacement(dock, out, chatOpts);

  const body = (
    <section
      className={[out ? "chat-dock popped" : "chat-dock", chatOpts.pinned ? "pinned" : "", chatOpts.onTop ? "ontop" : ""].filter(Boolean).join(" ")}
      data-frameless={out && window.kraken ? "true" : undefined}
      data-pinned={chatOpts.pinned ? "true" : undefined}
      data-ontop={chatOpts.onTop ? "true" : undefined}
      aria-label="Chat"
      data-anchored={anchored || undefined}
      ref={dock}
      style={dockStyle}
    >
      {out || chatOpts.pinned ? null : <span className="chat-grip" role="separator" aria-label="Stretch the chat" title="Drag to stretch the chat; double-click for its usual size" onPointerDown={stretch} onDoubleClick={resetSize} />}
      <header
        className="chat-bar"
        onPointerDown={dragChat}
        onDoubleClick={
          out
            ? undefined
            : (event) => {
                if ((event.target as HTMLElement).closest("button")) return;
                resetPos();
              }
        }
        title={out ? "Chat" : chatOpts.pinned ? "Chat (pinned in place)" : "Drag to move Chat anywhere; double-click to return to bottom-left"}
      >
        <span>Chat</span>
        <button
          type="button"
          className={chatOpts.pinned ? "window-close on" : "window-close"}
          data-action="chat-pin"
          aria-pressed={chatOpts.pinned}
          title={chatOpts.pinned ? "Pinned in place: click to unlock position & size" : "Pin to position: locks Chat where it sits"}
          aria-label={chatOpts.pinned ? "Unpin chat" : "Pin chat to position"}
          onClick={() => updateChatOpts({ pinned: !chatOpts.pinned })}
        >
          <Icon name="pin" size={14} />
        </button>
        <button
          type="button"
          className={chatOpts.onTop ? "window-close on" : "window-close"}
          data-action="chat-ontop"
          aria-pressed={chatOpts.onTop}
          title={chatOpts.onTop ? "Always on top (on): click to let other windows cover Chat" : "Always on top: keeps Chat above all other windows"}
          aria-label="Always on top: Chat"
          onClick={() => updateChatOpts({ onTop: !chatOpts.onTop })}
        >
          <Icon name="ontop" size={14} />
        </button>
        <button
          type="button"
          className="window-close"
          data-action="chat-export"
          title="Export the chat you have seen: a Markdown file (Shift+click: a web page)"
          aria-label="Export the chat"
          onClick={(event) => exportChat(session.chat, event.shiftKey ? "html" : "md", "Chat")}
        >
          <Icon name="scroll" size={14} />
        </button>
        <button
          type="button"
          className="window-close"
          data-action="chat-popout"
          title={out ? "Back into the main window" : "Out to a window of its own (for another monitor)"}
          aria-label={out ? "Put chat back in the main window" : "Pop out chat"}
          onClick={out ? bringBack : popOut}
        >
          <Icon name={out ? "dock" : "popout"} size={14} />
        </button>
        {out && window.kraken ? (
          <>
            <span className="popout-win-sep" aria-hidden="true" />
            <button type="button" className="window-close" data-action="popout-minimize" title="Minimize" aria-label="Minimize chat" onClick={() => void window.kraken?.popOutMinimize?.(out.name)}>
              <Icon name="minimize" size={14} />
            </button>
            {chatOpts.pinned ? null : (
              <button type="button" className="window-close" data-action="popout-maximize" title="Maximize / Restore" aria-label="Maximize chat" onClick={() => void window.kraken?.popOutMaximize?.(out.name)}>
                <Icon name="maximize" size={12} />
              </button>
            )}
            <button type="button" className="window-close popout-btn-close" data-action="popout-close" title="Close (returns chat to main window)" aria-label="Close chat popout" onClick={bringBack}>
              <Icon name="close" size={14} />
            </button>
          </>
        ) : null}
      </header>
      <div
        className="chat-log"
        aria-live="polite"
        ref={log}
        onDragOver={(event) => {
          const types = [...event.dataTransfer.types];
          if (!hasLink(event) && !types.includes("application/x-kraken-record") && !types.includes(TABLE_RESULT_DRAG) && !types.includes(DICE_LOOK_DRAG)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
          setLinkOver(true);
        }}
        onDragLeave={() => setLinkOver(false)}
        onDrop={(event) => {
          setLinkOver(false);
          const result = event.dataTransfer.getData(TABLE_RESULT_DRAG);
          if (result) {
            event.preventDefault();
            setDraft((now) => `${now.trim() ? `${now.trimEnd()} ` : ""}${result}`);
            return;
          }
          const skin = event.dataTransfer.getData(DICE_LOOK_DRAG);
          if (skin) {
            event.preventDefault();
            try {
              diceStore.update({ look: { texture: undefined, glowTexture: undefined, dieColors: undefined, inclusion: undefined, emblem: undefined, ...(JSON.parse(skin) as DiceLook) } });
            } catch {
              /* not a dice set */
            }
            return;
          }
          const dropped = linkFrom(event);
          if (dropped?.kind === "sound" && session.role === "dm") {
            event.preventDefault();
            playSoundForTable(session, dropped.sound, dropped.soundKind);
            return;
          }
          const link = dropped ?? (() => {
            const id = event.dataTransfer.getData("application/x-kraken-record");
            const record = id ? session.records[id] : undefined;
            return record ? ({ kind: record.type === "character" ? "sheet" : record.type === "note" ? "note" : "record", record: id, label: record.name } as QuickSlot) : null;
          })();
          if (!link) return;
          event.preventDefault();
          setAttached(link);
          setShare(false);
        }}
        data-link-over={linkOver ? "true" : undefined}
      >
        {session.chat.length === 0 ? <p className="hint">The table is quiet.</p> : null}
        {session.chat.map((line) => (
          <Line key={chatLineKey(line)} line={line} gmIcon={gmIconUrl} session={session} />
        ))}
        {session.role !== "dm" && session.gmTyping ? (
          <p className="chat-typing hint" role="status" aria-live="polite">
            The GM is typing…
          </p>
        ) : null}
      </div>
      <form
        className="chat-entry"
        onSubmit={(event) => {
          event.preventDefault();
          if (!draft.trim() && !attached) return;
          // Sitting down again after a dropped connection: the line waits in the box (Enter again once back).
          if (session.reconnecting) return;
          // A first word that names a command finishes it, as Tab does.
          const typed = /^\/(\S*)$/.exec(draft.trim());
          if (typed && suggestions.length > 0 && !suggestions.some((command) => command.names.includes(typed[1].toLowerCase()))) {
            setDraft(`/${finish(suggestions[0])} `);
            return;
          }
          if (attached && !draft.trim().startsWith("/")) {
            session.sendChat(draft.trim(), { link: attached, ...(share ? { share: true } : {}), ...(lang ? { lang } : {}), ...(speakAs || (session.role === "dm" && gmName) ? { as: speakAs || gmName } : {}) });
            setAttached(null);
            setShare(false);
            setDraft("");
            return;
          }
          remember(draft);
          runLine(draft);
          setDraft("");
          if (session.role === "dm") session.sendTyping(false);
        }}
        onDragOver={(event) => {
          const types = [...event.dataTransfer.types];
          if (!hasLink(event) && !types.includes("application/x-kraken-record") && !types.includes(TABLE_RESULT_DRAG) && !types.includes(DICE_LOOK_DRAG)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
          setLinkOver(true);
        }}
        onDragLeave={() => setLinkOver(false)}
        onDrop={(event) => {
          setLinkOver(false);
          // A random table's result: its words into the line being typed.
          const result = event.dataTransfer.getData(TABLE_RESULT_DRAG);
          if (result) {
            event.preventDefault();
            setDraft((now) => `${now.trim() ? `${now.trimEnd()} ` : ""}${result}`);
            return;
          }
          // FG's dice skin dropped on the chat: the dropper's own dice from now on.
          const skin = event.dataTransfer.getData(DICE_LOOK_DRAG);
          if (skin) {
            event.preventDefault();
            try {
              // The whole set: no picture left over from the dice before.
              diceStore.update({ look: { texture: undefined, glowTexture: undefined, dieColors: undefined, inclusion: undefined, emblem: undefined, ...(JSON.parse(skin) as DiceLook) } });
            } catch {
              /* not a dice set */
            }
            return;
          }
          const dropped = linkFrom(event);
          // FG's sound dropped on the chat by the GM: played for the table.
          if (dropped?.kind === "sound" && session.role === "dm") {
            event.preventDefault();
            playSoundForTable(session, dropped.sound, dropped.soundKind);
            return;
          }
          const link = dropped ?? (() => {
            const id = event.dataTransfer.getData("application/x-kraken-record");
            const record = id ? session.records[id] : undefined;
            return record ? ({ kind: record.type === "character" ? "sheet" : record.type === "note" ? "note" : "record", record: id, label: record.name } as QuickSlot) : null;
          })();
          if (!link) return;
          event.preventDefault();
          setAttached(link);
          setShare(false);
        }}
        data-link-over={linkOver ? "true" : undefined}
      >
        {attached ? (
          <span className="chat-attached" data-chat-attached={attached.kind}>
            <ChatLinkChip link={attached} session={session} />
            {session.role === "dm" && ["record", "sheet", "note"].includes(attached.kind) ? (
              <button type="button" className={share ? "chat-share-toggle on" : "chat-share-toggle"} aria-pressed={share} aria-label="Share its text" title="Share: post the record's text, as the players know it" onClick={() => setShare(!share)}>
                <Icon name="share" size={13} />
              </button>
            ) : null}
            <button type="button" className="chat-attached-clear" aria-label="Take the link off" title="Take the link off" onClick={() => (setAttached(null), setShare(false))}>
              <Icon name="close" size={11} />
            </button>
          </span>
        ) : null}
        {draft.trim() ? (
          <span
            className="chat-macro-grip"
            data-action="chat-macro"
            title="Drag this line to a quick slot: click the slot (or press F1–F12) to run it again"
            aria-label="Drag this line to a quick slot"
            {...slotDrag({ kind: "macro", text: draft.trim(), label: draft.trim().slice(0, 80) })}
          >
            <Icon name="hand" size={15} />
          </span>
        ) : null}
        <input
          ref={input}
          aria-label="Message"
          value={draft}
          maxLength={500}
          onChange={(event) => {
            setDraft(event.target.value);
            if (helpOpen && !event.target.value.startsWith("/")) setHelpOpen(false);
            // FG's "GM is typing": the players see it while the GM's entry has words (not a command).
            if (session.role === "dm") session.sendTyping(Boolean(event.target.value.trim()) && !event.target.value.startsWith("/"));
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Tab" && suggestions.length > 0 && /^\/\S*$/.test(draft)) {
              event.preventDefault();
              setDraft(`/${finish(suggestions[0])} `);
            }
            if (event.key === "Escape") setHelpOpen(false);
            // FG's send keys: Ctrl+Enter the GM's story or a player's action, Ctrl+Shift+Enter an emote, Alt+Enter OOC.
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey || altHeld(event)) && draft.trim() && !draft.trim().startsWith("/")) {
              event.preventDefault();
              if (session.reconnecting) return;
              const command = altHeld(event) ? "ooc" : event.shiftKey ? "emote" : session.role === "dm" ? "story" : "action";
              remember(draft);
              runLine(`/${command} ${draft.trim()}`);
              setDraft("");
              setAttached(null);
              setShare(false);
              if (session.role === "dm") session.sendTyping(false);
              return;
            }
            // FG's Up and Down: the lines sent before, newest first.
            if ((event.key === "ArrowUp" || event.key === "ArrowDown") && !(suggestions.length > 0 && draft.startsWith("/")) && sent.current.length) {
              const at = event.key === "ArrowUp" ? Math.max(0, (recall.current < 0 ? sent.current.length : recall.current) - 1) : recall.current < 0 ? -1 : recall.current + 1;
              if (event.key === "ArrowDown" && (recall.current < 0 || at >= sent.current.length)) {
                recall.current = -1;
                setDraft("");
              } else {
                recall.current = at;
                setDraft(sent.current[at]);
              }
              event.preventDefault();
            }
          }}
          placeholder={speakAs ? `Speaking as ${speakAs}: say something, or /help` : `Chat, ${chatRollExampleFor(activeRuleset)}, or /help`}
        />
        <button type="submit" title="Send message" aria-label="Send">
          <Icon name="chat" />
        </button>
      </form>
      {voices.length > 0 ? (
        <select className="chat-identity" aria-label="Speak as" value={speakAs} onChange={(event) => setSpeakAs(event.target.value)} title="Who you speak and roll as">
          {voices.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
          <option value="">{me || "Yourself"} (out of character)</option>
        </select>
      ) : null}
      {tongues.length > 0 ? (
        <select className="chat-language" aria-label="Language" data-language={lang} value={lang} onChange={(event) => setLang(event.target.value)} title="The language you speak in: those whose characters know it read your words, the others hear only its sounds">
          <option value="">No language</option>
          {tongues.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      ) : null}
      <select
        className="chat-roll-mode"
        aria-label="Roll mode"
        data-roll-mode={session.modifiers.mode ?? "public"}
        value={session.modifiers.mode ?? "public"}
        title="Who sees your rolls (Foundry's roll mode): every roll you make, from the tray, a sheet or the tracker, until you change it"
        onChange={(event) => session.modify({ action: "mode", mode: event.target.value as "public" | "gm" | "blind" | "self" })}
      >
        <option value="public">Public roll</option>
        <option value="gm">{session.role === "dm" ? GM("Private GM roll") : GM("GM and me")}</option>
        {session.role === "dm" ? null : <option value="blind">{GM("Blind (GM only)")}</option>}
        <option value="self">Self roll (only me)</option>
      </select>
      {helpOpen || suggestions.length > 0 ? (
        <div className="chat-commands" role="listbox" aria-label="Chat commands">
          {helpOpen ? (
            <header>
              <b>Chat commands</b>
              <button type="button" className="window-close" title="Close command list" aria-label="Close the command list" onClick={() => setHelpOpen(false)}>
                <Icon name="close" size={12} />
              </button>
            </header>
          ) : null}
          {(["Dice", "Talk", "GM", "Screen"] as const).map((group) => {
            const items = (helpOpen && !draft.startsWith("/") ? mineCommands : suggestions).filter((command) => command.group === group);
            return items.length === 0 ? null : (
              <div key={group} className="chat-commands-group">
                <span>{group === "GM" ? GM("GM only") : group === "Screen" ? "This screen" : group}</span>
                {items.map((command) => (
                  <button key={command.names[0]} type="button" role="option" data-command={command.names[0]} onClick={() => setDraft(`/${command.names[0]} `)}>
                    <code>
                      /{command.names[0]} <i>{command.args}</i>
                    </code>
                    <small>
                      {command.help}
                      {command.names.length > 1 ? <em> · also /{command.names.slice(1).join(", /")}</em> : null}
                    </small>
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      ) : null}
      <div className="dice-tray" aria-label="Dice tray" style={{ ["--tray-glow" as string]: mine.accent ?? mine.body }}>
        {traySides.map((sides, slot) => (
          <button
            key={`${sides}-${slot}`}
            type="button"
            className={sides === FATE_SIDES ? "tray-die tray-fate" : "tray-die"}
            title={
              sides === FATE_SIDES
                ? "A Fate die (dF: plus, minus or blank). Click adds one to the pool (four make a Fate roll, 4dF); drag it out and let go, or right-click and pick up 4."
                : sides === D66_SIDES
                  ? "A D66 roll (two d6s read as tens and units, 11–66). Drag out and let go, drop on the dice tower, or click to add to the pool."
                  : sides === 3
                    ? "Pick up a d3 (rolled as a d6 numbered 1–3 twice): drag out and let go, click to add to the pool, or right-click for several."
                    : `Pick up a d${sides} and throw it: drag out and let go, or drop it on the dice tower. Click adds it to the pool; right-click picks up several (then click the table to throw them, or a quick slot to keep them there).`
            }
            aria-label={sides === FATE_SIDES ? "dF" : `d${sides}`}
            onPointerDown={(event) => startDrag(event, sides)}
            onClick={() => {
              if (!dragged.current) setPool([...pool, sides]);
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              setMenu({ x: cssX(event.clientX), y: cssY(event.clientY), sides });
            }}
          >
            {trayDie(sides, traySize)}
          </button>
        ))}
        <ModifierBox session={session} onMenu={(x, y) => setMenu({ x: cssX(x), y: cssY(y), sides: null })} />
        {external ? null : (
          <button type="button" ref={towerButton} className={["tower", tower ? "on" : "", ghost?.overTower ? "drop" : ""].filter(Boolean).join(" ")} aria-label="Dice tower" aria-pressed={tower} title={towerTitle} onClick={() => setTower(!tower)} {...(session.role === "dm" ? {} : towerTextDrop(session))}>
            <Icon name="tower" size={20} />
          </button>
        )}
      </div>
      <ModifierKeys session={session} />
      {external
        ? createPortal(
            <ExternalTower session={session} on={tower} drop={Boolean(ghost?.overTower)} title={towerTitle} towerRef={towerButton} onToggle={() => setTower(!tower)} />,
            document.body,
          )
        : null}
      {ghost ? (
        <span ref={ghostEl} {...({ popover: "manual" } as object)} className={["dice-ghost", ghost.overTower ? "over-tower" : "", ghost.held ? "held" : ""].filter(Boolean).join(" ")} style={{ left: cssX(ghost.x), top: cssY(ghost.y) }} aria-hidden="true" data-held={ghost.held ? formulaOf(ghost.held) : undefined}>
          {(ghost.held ?? (ghost.sides ? [...pool, ghost.sides] : pool)).slice(-6).map((sides, index) => (
            <span key={index}>{trayDie(sides, 46)}</span>
          ))}
          {ghost.held && ghost.held.length > 6 ? <b className="dice-ghost-count">×{ghost.held.length}</b> : null}
        </span>
      ) : null}
      {menu ? (
        <div className="tray-menu" role="menu" style={{ left: menu.x, top: menu.y }}>
          {menu.sides === null ? (
            <>
              {QUICK.map((value) => (
                <button key={value} type="button" role="menuitem" onClick={() => (session.modify({ action: "add", value }), setMenu(null))}>
                  {value > 0 ? `+${value}` : `−${-value}`}
                </button>
              ))}
              <button type="button" role="menuitem" onClick={() => (session.modify({ action: "clear" }), setMenu(null))}>
                Clear
              </button>
            </>
          ) : menu.custom ? (
            <>
              <button type="button" role="menuitem" className="tray-menu-head" onClick={() => setMenu({ ...menu, custom: false })}>
                ‹ Custom Dice
              </button>
              {customMenuDice.map((sides) => (
                <button key={sides} type="button" role="menuitem" onClick={(event) => pickUp([...pool, sides], { x: event.clientX, y: event.clientY })}>
                  Pick up a d{sides === 100 ? "%" : sides}
                </button>
              ))}
            </>
          ) : (
            <>
              <button type="button" role="menuitem" className="tray-menu-head" onClick={() => setMenu({ ...menu, custom: true })}>
                Custom Dice ›
              </button>
              {MANY.map((count) => (
                <button key={count} type="button" role="menuitem" data-many={count} title="Pick them up: let go anywhere to throw them (swing to throw harder), over the tower to roll there, or over a quick slot to keep them there. Not rolling after all: let go over the dice tray, right-click or press Escape" onClick={(event) => pickUp([...pool, ...Array<number>(count).fill(menu.sides as number)], { x: event.clientX, y: event.clientY })}>
                  <b>{count}×</b> Pick up {count} d{menu.sides === 100 ? "%" : menu.sides === FATE_SIDES ? "F" : menu.sides}
                </button>
              ))}
            </>
          )}
        </div>
      ) : null}
      {pool.length > 0 ? (
        <div className="dice-pool">
          <span>
            {poolFormula()}
            {modifier ? (modifier > 0 ? ` + ${modifier}` : ` − ${-modifier}`) : ""}
          </span>
          <button type="button" className="play-button" title="Click to roll, or drag out and throw" onPointerDown={(event) => startDrag(event, null)} onClick={() => !dragged.current && rollPool()}>
            Roll{tower ? " in the tower" : ""}
          </button>
          <button type="button" onClick={() => setPool([])}>
            Clear
          </button>
        </div>
      ) : null}
      {out && window.kraken ? <PopOutResizeHandles child={out} disabled={Boolean(chatOpts.pinned)} /> : null}
    </section>
  );

  if (!out) return body;
  return (
    <PopOutWindow
      child={out}
      title={`Chat · ${BRAND.short}`}
      onClosed={() => {
        rememberChat(null);
        setOut(null);
      }}
      onPlaced={(place) => {
        if (!chatOpts.pinned) rememberChat(place);
      }}
    >
      {body}
    </PopOutWindow>
  );
}
