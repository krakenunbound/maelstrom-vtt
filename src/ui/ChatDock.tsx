import { createPortal } from "react-dom";
import { usePreviewed } from "./pickerPreview";
import { BRAND } from "../../shared/brand.mjs";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ChatLine, DamageCard, RollResult, Session } from "../session/useSession";
import { dicePacks } from "../dice/dicePacks";
import { characterDice, D66_SIDES, DICE_LOOK_DRAG, diceStore, FATE_SIDES, fateFace, PRESETS, rolling, setThrow, tower as towerDrops, type DiceLook, altHeld } from "../dice/diceStore";
import { ladder } from "../../shared/fate/rules.mjs";
import { commandsFor, getUiScale, runChat, type Command } from "./chatCommands";
import { slotDrag } from "./QuickSlots";
import { ModifierBox, ModifierKeys, NUMBER_DRAG } from "./ModifierBox";
import { InlineRollText } from "./InlineRolls";
import { exportChat } from "../notes/SessionLog";
import { ChatLinkChip, PromptCard, SharedRecord, SpeakerPortrait } from "./ChatParts";
import { hasLink, linkFrom, TABLE_RESULT_DRAG } from "./QuickSlots";
import type { QuickSlot } from "../session/useSession";
import { chatRunner } from "./chatRunner";
import { TowerArt, towerLook } from "./TowerArt";
import { agentCommands } from "./agentCommands";
import { DieShape, Icon } from "./icons";
import { useWindows } from "./Windows";
import { playSoundForTable } from "./QuickSlots";
import { rulesetFor } from "../../shared/rulesets/registry.mjs";
import { chatRollExampleFor, resolveTraySidesFor } from "../../shared/rulesets/diceTray.mjs";
import { gameLanguages, knownLanguages, sameLanguage } from "../../shared/text/languages.mjs";
import { SCRIPTS, scriptOf, writeIn } from "../../shared/text/scripts.mjs";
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
import { cssRect, cssX, cssY, pageZoom } from "./pageZoom";
import { GM } from "./gmTitle";

// Who this seat speaks as (a player's character), for the rest of the screen: the combat tracker's
// header acts for that character when the player has several.
let speaking = "";
const speakingListeners = new Set<() => void>();
// FG's Speak as (an NPC's record): another window asks the chat to speak as a creature; it joins the voices.
let asked = { name: "", at: 0 };
const askedListeners = new Set<() => void>();
export const askVoice = {
  get: () => asked,
  set(name: string) {
    asked = { name, at: Date.now() };
    for (const listener of askedListeners) listener();
  },
  subscribe(listener: () => void) {
    askedListeners.add(listener);
    return () => void askedListeners.delete(listener);
  },
};
export const speakingAs = {
  get: () => speaking,
  set(name: string) {
    if (name === speaking) return;
    speaking = name;
    for (const listener of speakingListeners) listener();
  },
  subscribe(listener: () => void) {
    speakingListeners.add(listener);
    return () => void speakingListeners.delete(listener);
  },
};

// Where chat last was in a window of its own (in this browser).
function chatPlace(): ScreenPlace | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem("kraken-window:chat") ?? "null");
    return saved && Number.isFinite(saved.sx) ? saved : null;
  } catch {
    return null;
  }
}

// How big the chat is in the main window (stretched from its top-right corner), in this browser.
type ChatSize = { w: number; h: number } | null;
function chatSize(): ChatSize {
  try {
    const saved = JSON.parse(window.localStorage.getItem("kraken-chat-size") ?? "null");
    return saved && Number.isFinite(saved.w) && Number.isFinite(saved.h) ? saved : null;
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

const TRAY = [4, 6, 8, 10, 12, 20, 100];
// FG's right-click on a tray die: roll that many of it at once.
const MANY = [20, 15, 10, 5, 4, 3, 2];
// Dice with no shape of their own (FG's Custom Dice): rolled in chat.
const CUSTOM = [2, 3, 16, 30, D66_SIDES];
// FG's modifier box: quick values on a right-click.
const QUICK = [10, 5, 4, 3, 2, 1, -1, -2, -3, -4, -5, -10];

// The tray's dice drawn in 3D in this seat's set (three.js loads for it), plus gentle
// idle background pre-warming of dice set thumbnails so the Dice picker opens smoothly.
function useTrayArt(look: DiceLook) {
  const [art, setArt] = useState<Record<number, string>>({});
  const packRev = useSyncExternalStore(dicePacks.subscribe, dicePacks.version);
  const packs = useSyncExternalStore(dicePacks.subscribe, dicePacks.list);
  const key = `${packRev}|${JSON.stringify(look)}`;
  useEffect(() => {
    const controller = new AbortController();
    import("../dice/trayArt")
      .then(({ peekTray, renderTray }) => {
        const cached = peekTray(look);
        if (Object.keys(cached).length > 0 && !controller.signal.aborted) setArt(cached);
        return renderTray(look, {
          signal: controller.signal,
          onProgress: (partial) => !controller.signal.aborted && setArt(partial),
        });
      })
      .then((pictures) => !controller.signal.aborted && setArt(pictures))
      .catch(() => !controller.signal.aborted && setArt({}));
    return () => controller.abort();
    // The look is compared by value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  // Gentle background pre-warmer: waits until the table is settled and renders 1 die per idle tick
  // (pausing during rolls, hidden tabs, or open Dice picker) so opening Dice feels instant.
  const warmKey = `${packRev}|${packs.map((pack) => `${pack.id}:${pack.sets.length}`).join(",")}`;
  useEffect(() => {
    let stop: (() => void) | null = null;
    let cancelled = false;
    const looks: DiceLook[] = [...PRESETS, ...packs.flatMap((pack) => pack.sets)].map(({ name: _name, family: _family, ...item }: { name?: string; family?: string } & DiceLook) => ({
      ...item,
      pips: Boolean(item.pips),
    }));
    void import("../dice/trayArt").then(({ warmDiceArt }) => {
      if (cancelled) return;
      stop = warmDiceArt(looks, { initialDelayMs: 4500 });
    });
    return () => {
      cancelled = true;
      stop?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [warmKey]);
  return art;
}

// Strip outcome/verdict tags from a roll's label while its 3D dice are still bouncing
// so the chat card never spoils HIT/MISS/CRITICAL/SAVED/FAILED/totals before the dice settle.
function pendingRollLabel(label: string): string {
  return label
    .replace(
      /\s*\[(CRITICAL(?:\s+HIT)?|AUTOMATIC\s+(?:HIT|MISS)|HIT|MISS|SAVED?|FAILED?|SUCCESS|FAILURE|SUCCEED|STYLE|STANDS|BREAKS|FLEES|NATURAL\s+\d+|CONVERTED\s+TO\s+CRIT|DAMAGE\s+\d[^[\]]*|ARMOU?R\s+\d[^[\]]*|FUMBLE|BOTCH|HALF|RESISTED|PASSED)\b[^[\]]*\]/gi,
      "",
    )
    .replace(/\s*:\s*(CRITICAL(?:\s+HIT)?|AUTOMATIC\s+(?:HIT|MISS)|HIT|MISS|SAVED?|FAILED?|SUCCESS|FAILURE)\b.*$/i, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

// A roll as FG shows it in chat: what it was for, each die (dropped dice
// faded), the modifier, and the total. While its dice are still rolling on
// the table it shows only what was rolled (with verdicts & totals hidden).
// The dice on a card wear the roller's set (the look the roll carries).
export function RollCard({ roll: given, pending = false }: { roll: RollResult; pending?: boolean }) {
  // A roll with no dice listed (a one-row table's, a "d1"; or one saved before rolls carried their dice) is drawn
  // as its total alone, never a broken card that takes the window with it.
  const roll = Array.isArray(given.terms) ? given : { ...given, terms: [] };
  const look = (roll as { look?: DiceLook }).look;
  if (pending) {
    const cleanLabel = roll.label ? pendingRollLabel(roll.label) : "";
    return (
      <span className="roll-card rolling" data-rolling="true">
        {cleanLabel ? <span className="roll-label">{cleanLabel}</span> : null}
        <span className="roll-dice">
          {roll.terms.flatMap((term, index) =>
            term.kind === "dice"
              ? term.rolls.map((_, die) => (
                  <span key={`${index}-${die}`} className="die spinning">
                    <DieShape sides={(term as { fate?: boolean }).fate ? 6 : term.sides} size={28} label="" look={look} />
                  </span>
                ))
              : [],
          )}
        </span>
        <span className="roll-formula">{roll.formula}</span>
        <span className="roll-pending-tag" aria-label="Rolling">…</span>
      </span>
    );
  }
  const fate = roll.terms.some((term) => term.kind === "dice" && (term as { fate?: boolean }).fate);
  return (
    <span className="roll-card" data-total={roll.total}>
      {roll.label ? <span className="roll-label">{roll.label}</span> : null}
      <span className="roll-dice">
        {roll.terms.map((term, index) =>
          term.kind === "number" ? (
            <span key={index} className="roll-mod">
              {term.sign < 0 ? "−" : "+"}
              {term.value}
            </span>
          ) : (
            term.rolls.map((value, die) => (
              <span key={`${index}-${die}`} className={term.kept[die] ? "die" : "die dropped"} title={(term as { fate?: boolean }).fate ? "dF" : `d${term.sides}`} data-fate-die={(term as { fate?: boolean }).fate ? value : undefined}>
                <DieShape sides={(term as { fate?: boolean }).fate ? 6 : term.sides} size={28} label={(term as { fate?: boolean }).fate ? fateFace(value) : value} look={look} />
              </span>
            ))
          ),
        )}
      </span>
      <span className="roll-formula">{roll.formula}</span>
      {roll.mods?.length ? (
        // What the modifier box and its keys added (FG lists them in the roll's words).
        <span className="roll-mods" aria-label="Modifiers">
          {roll.mods.map((mod, index) => (
            <span key={index} data-mod-key={mod.key ?? undefined}>
              {mod.value !== undefined ? `${mod.value > 0 ? "+" : ""}${mod.value} ` : ""}
              {mod.label || "Modifier"}
            </span>
          ))}
        </span>
      ) : null}
      {roll.result ? <span className={`roll-result ${roll.result === "HIT" || roll.result === "SAVED" || roll.result === "SUCCEED" || roll.result === "STYLE" ? "hit" : roll.result === "MISS" || roll.result === "FAILED" || roll.result === "FAIL" ? "miss" : "none"}`}>{roll.result}</span> : null}
      {fate ? (
        // Fate: the total on the ladder (Good +3), as the rules read it.
        <b className="roll-total" data-ladder={ladder(roll.total)} title={ladder(roll.total)}>
          {roll.total > 0 ? `+${roll.total}` : roll.total}
        </b>
      ) : (
        <b className="roll-total">{roll.total}</b>
      )}
    </span>
  );
}

// Each line's icon says what it is: from the tag the rules put on a roll
// ([ATTACK], [SAVE]...) or the kind of line (a whisper, an emote, a vote...).
const TAGGED: [RegExp, string, string][] = [
  [/^\[ATTACK\]/, "combat", "attack"],
  [/^\[DAMAGE\]/, "damage", "damage"],
  [/^\[HEAL\]/, "heart", "heal"],
  [/^\[SAVE\]|saving throw/i, "shield", "save"],
  [/^\[RESIST\]|resist/i, "resist", "save"],
  [/^\[DEFEN[CS]E\]|defend/i, "shield", "save"],
  [/^\[CHECK\]|^\[SIEGE\]|check\b/i, "check", "check"],
  [/^\[INIT\]|initiative/i, "hourglass", "init"],
  [/^\[CAST\]|^\[SPELL\]|^\[POWER\]/, "sparkle", "spell"],
  [/^\[EFFECT/, "flask", "effect"],
  [/^\[(TURN|ROUND)/, "next", "turn"],
  [/^\[LEVEL UP\]/, "levelup", "level"],
  [/^\[TOWER\]|^\[BLIND\]/, "tower", "tower"],
  [/^\[MUSIC\]/, "music", "music"],
  [/^\[SOUND\]|^\[SFX\]/, "sound", "sound"],
  [/^\[WARNING\]/, "warning", "warning"],
];
function iconOf(line: ChatLine): { icon: string; tone: string } | null {
  const said = line.roll?.label || line.text || "";
  for (const [pattern, icon, tone] of TAGGED) if (pattern.test(said)) return { icon, tone };
  if (line.vote || line.ready) return { icon: "vote", tone: "vote" };
  if (line.to) return { icon: "whisper", tone: "whisper" };
  if (line.kind === "emote" || line.kind === "action") return { icon: "emote", tone: "emote" };
  if (line.kind === "mood") return { icon: "mood", tone: "emote" };
  if (line.kind === "ooc") return { icon: "chat", tone: "ooc" };
  if (line.kind === "story") return { icon: "book", tone: "story" };
  if (line.roll) return { icon: "d20", tone: "roll" };
  return null;
}

// A chat line in words (for a note): who said it, and what, or the roll and its total.
function chatWords(line: ChatLine) {
  const roll = line.roll as { label?: string; total?: number | string; formula?: string } | undefined;
  const said = roll ? `${roll.label ?? ""} ${roll.formula ? `(${roll.formula}) ` : ""}= ${roll.total ?? ""}`.trim() : (line.text ?? "");
  return line.from && !line.local && line.from !== "Combat" ? `${line.from}: ${said}` : said;
}
const chatLineIds = new WeakMap<ChatLine, number>();
let nextChatLineId = 1;
function chatLineKey(line: ChatLine): number {
  let id = chatLineIds.get(line);
  if (id === undefined) {
    id = nextChatLineId++;
    chatLineIds.set(line, id);
  }
  return id;
}
const noopSubscribe = () => () => undefined;

function Line({ line, gmIcon, session }: { line: ChatLine; gmIcon: string; session: Session }) {
  // Only re-render when THIS line's own rolling state flips (prevents all 1,000 chat lines re-rendering per throw).
  const isRolling = useSyncExternalStore(line.roll ? rolling.subscribe : noopSubscribe, () => Boolean(line.roll && rolling.has(line)));
  const system = line.from === "Combat" || line.local;
  const story = line.kind === "story";
  const classes = ["chat-line", system ? "system" : "", line.secret || line.tower || line.self ? "secret" : "", line.to ? "whisper" : "", line.kind ? `kind-${line.kind}` : "", line.local ? "local" : ""].filter(Boolean).join(" ");
  const mark = iconOf(line);
  const me = session.players.find((seat) => seat.id === session.selfId)?.name ?? "";
  const applied = !isRolling && line.roll && session.role === "dm" && /^\[(DAMAGE|HEAL)/i.test(line.roll.label ?? "") ? { amount: Number(line.roll.total) || 0, heal: /^\[HEAL/i.test(line.roll.label ?? "") } : null;
  // What the line is when dropped on a creature (FG's drop of a chat result): damage with its
  // type, healing, an attack's total and d20, or an effect's words.
  const dropped = !isRolling && session.role === "dm" ? rollDrop(line) : null;
  const myVote = line.vote ? (line.vote.yes.includes(me) ? "yes" : line.vote.no.includes(me) ? "no" : "") : "";
  return (
    <div
      className={classes}
      data-from={line.from}
      data-kind={line.kind ?? (line.roll ? "roll" : "say")}
      data-dice-body={(line.roll as { look?: { body?: string } } | undefined)?.look?.body}
      // Every line drags (FG's chat entries): its words into a note (or the Notes
      // list, a new note); a damage or healing roll also onto a creature (the
      // tracker, its token) to apply it, as in FG.
      draggable={!isRolling}
      onDragStart={(event: React.DragEvent) => {
        if (isRolling || (event.target as HTMLElement).closest?.("button, a, input")) return;
        event.dataTransfer.setData("text/plain", chatWords(line));
        event.dataTransfer.setData("application/x-kraken-chat", chatWords(line));
        if (applied) event.dataTransfer.setData("application/x-kraken-damage", JSON.stringify(applied));
        if (dropped) event.dataTransfer.setData("application/x-kraken-roll", JSON.stringify(dropped));
        // A roll's total onto the modifier box (FG's drag of a number).
        if (line.roll && Number.isFinite(Number(line.roll.total))) event.dataTransfer.setData(NUMBER_DRAG, JSON.stringify({ value: Number(line.roll.total), label: (line.roll.label ?? "").replace(/^\[[A-Z ]+\]\s*/, "").replace(/\s*\[.*$/, "").slice(0, 40) }));
        event.dataTransfer.effectAllowed = "copy";
      }}
      title={isRolling ? "Rolling…" : dropped ? `Drag onto a creature to ${dropped.kind === "attack" ? "attack it" : dropped.kind === "effect" ? "put it on" : dropped.kind === "heal" ? `heal ${dropped.total}` : `deal ${dropped.total}${dropped.type ? ` ${dropped.type}` : ""}`}, or into a note` : applied ? `Drag onto a creature to ${applied.heal ? "heal" : "deal"} ${applied.amount}, or into a note` : "Drag into a note to keep it"}
    >
      {mark ? (
        <span className={`chat-kind tone-${mark.tone}`} aria-hidden="true">
          <Icon name={mark.icon} size={13} />
        </span>
      ) : null}
      {line.recordId && !story ? (
        <SpeakerPortrait line={line} session={session} />
      ) : line.gm && gmIcon && !story ? (
        <img className="chat-icon" src={gmIcon} alt="" draggable={false} />
      ) : line.iconRecord && !story ? (
        // A player speaking as themselves: their character's token, as the GM has the GM icon.
        <img className="chat-icon chat-player-icon" src={session.recordArtUrl(line.iconRecord, "token")} alt="" draggable={false} data-chat-icon={line.iconRecord} onError={(event) => (event.currentTarget.style.display = "none")} />
      ) : null}
      {!system && !story && line.kind !== "emote" ? <b className="chat-from">{line.from}{line.kind === "mood" && line.mood ? <i className="chat-mood"> ({line.mood})</i> : null}</b> : null}
      {line.to ? <span className="chat-tag whisper-tag">to {line.to.join(", ")}</span> : null}
      {line.kind === "ooc" ? <span className="chat-tag">OOC</span> : null}
      {line.lang ? <span className={`chat-tag chat-lang${line.garbled ? " unknown" : ""}`} title={line.garbled ? `Spoken in ${line.lang}, which none of your characters know` : `Spoken in ${line.lang}`}>{line.lang}</span> : null}
      {line.secret ? <span className="chat-tag">{line.shownTo ? GM("GM and you") : GM("GM only")}</span> : null}
      {line.self ? <span className="chat-tag">Only you</span> : null}
      {line.tower ? <span className="chat-tag">{GM("To the GM")}</span> : null}
      {line.roll ? (
        <>
          <RollCard roll={line.roll} pending={isRolling} />
          {!isRolling && line.roll.apply && line.roll.card ? <DamageCardRows card={line.roll.apply} cardId={line.roll.card} session={session} /> : null}
          {!isRolling && line.roll.links?.length ? (
            // A table result's links: the records they name, opened where this seat may see them.
            <span className="chat-links">
              {line.roll.links.map((item, index) => {
                const found = Object.values(session.records).find((record) => record.name.toLowerCase() === item.name.toLowerCase());
                return <ChatLinkChip key={index} session={session} link={found ? { kind: found.type === "character" ? "sheet" : "record", record: found.id, label: found.name } : { kind: "record", record: item.recordname, label: item.name }} />;
              })}
            </span>
          ) : null}
        </>
      ) : line.kind === "readaloud" ? (
        <span className="chat-text chat-readaloud">
          {line.title ? <span className="read-aloud-title">{line.title}</span> : null}
          {line.text}
        </span>
      ) : line.kind === "emote" ? (
        <span className="chat-text">
          <b className="chat-from">{line.from}</b> <InlineRollText text={line.text} />
        </span>
      ) : line.lang && scriptOf(line.lang) ? (
        // A language with a script (FG's language fonts): those who know it read the script and its
        // translation; the others see only the script of its sounds.
        <span className="chat-text chat-spoken" data-script={scriptOf(line.lang) ?? ""}>
          <span className="chat-script" lang="und" style={{ fontFamily: `"${SCRIPTS[scriptOf(line.lang) as keyof typeof SCRIPTS].font}", serif` }}>
            {writeIn(line.text, scriptOf(line.lang))}
          </span>
          {line.garbled ? null : (
            <small className="chat-translation">
              Translation: <InlineRollText text={line.text} />
            </small>
          )}
        </span>
      ) : line.garbled ? (
        <span className="chat-text chat-garbled">{line.text}</span>
      ) : (
        <span className="chat-text">
          <InlineRollText text={line.text} />
        </span>
      )}
      {line.understood && session.role === "dm" ? <small className="chat-understood">Understood by: {line.understood.length ? line.understood.join(", ") : "no one"}</small> : null}
      {line.link ? <ChatLinkChip link={line.link} session={session} /> : null}
      {line.share ? <SharedRecord share={line.share} session={session} /> : null}
      {line.prompt ? <PromptCard line={line} session={session} /> : null}
      {line.ready ? (
        <span className="chat-vote chat-ready" data-ready={line.ready.open ? "open" : "closed"}>
          {line.ready.open && line.ready.waiting.includes(me) && session.role !== "dm" ? (
            <button type="button" data-action="ready-back" onClick={() => session.tableCommand({ type: "ready-back", id: line.ready!.id })}>
              I'm back
            </button>
          ) : null}
          {line.ready.open && session.role === "dm" ? (
            <button type="button" data-action="ready-end" onClick={() => session.tableCommand({ type: "ready-end" })}>
              End
            </button>
          ) : null}
          {line.ready.back.length ? <small data-ready-back>Back: {line.ready.back.join(", ")}</small> : null}
          {line.ready.waiting.length ? <small data-ready-waiting>{line.ready.open ? "Waiting for" : "Not back"}: {line.ready.waiting.join(", ")}</small> : null}
        </span>
      ) : null}
      {line.vote ? (
        <span className="chat-vote">
          <button type="button" className={myVote === "yes" ? "on" : ""} onClick={() => session.tableCommand({ type: "vote-cast", id: line.vote!.id, choice: "yes" })}>
            Yes {line.vote.yes.length}
          </button>
          <button type="button" className={myVote === "no" ? "on" : ""} onClick={() => session.tableCommand({ type: "vote-cast", id: line.vote!.id, choice: "no" })}>
            No {line.vote.no.length}
          </button>
          {line.vote.yes.length + line.vote.no.length > 0 ? <small>{[...line.vote.yes.map((who) => `${who} yes`), ...line.vote.no.map((who) => `${who} no`)].join(", ")}</small> : null}
        </span>
      ) : null}
    </div>
  );
}

// A chat line as a drop on a creature: a damage or healing roll (its type from
// "[TYPE: fire]", its card when it has one), an attack (its total and d20), or an
// effect line ("Effect ['Bless; ATK: 1d4'] -> [to Mira]": its words).
export type RollDrop = { kind: "damage" | "heal" | "attack" | "effect"; total?: number; type?: string; natural?: number; name: string; by?: string; card?: string; label?: string };
function rollDrop(line: ChatLine): RollDrop | null {
  const roll = line.roll;
  if (roll) {
    const label = roll.label ?? "";
    const name = label.replace(/^\[[A-Z]+\]\s*(\([A-Z]\)\s*)?/, "").replace(/\s*\[.*$/, "").replace(/\s*->.*$/, "").trim() || "Roll";
    if (/^\[DAMAGE\]/i.test(label)) return { kind: "damage", total: Number(roll.total) || 0, type: /\[TYPE:\s*([a-z ,]+)\]/i.exec(label)?.[1]?.trim() ?? "", name, by: roll.by, ...(roll.card ? { card: roll.card } : {}) };
    if (/^\[HEAL\]/i.test(label)) return { kind: "heal", total: Number(roll.total) || 0, name, by: roll.by, ...(roll.card ? { card: roll.card } : {}) };
    if (/^\[ATTACK\]/i.test(label)) return { kind: "attack", total: Number(roll.total) || 0, natural: (() => { const die = roll.terms?.find((term) => term.kind === "dice"); return die && die.kind === "dice" ? die.rolls.find((_, index) => die.kept[index] !== false) : undefined; })(), name, by: roll.by };
    return null;
  }
  const effect = /^Effect \['(.+)'\] -> \[to /.exec(line.text ?? "");
  return effect ? { kind: "effect", label: effect[1], name: effect[1].split(";")[0] } : null;
}

// Foundry's damage card under a damage or healing roll: each creature it landed on,
// what it took (its save, resistance), and for the GM the buttons that set what it
// takes now (x0, x1/2, x1, x2, heal): only the difference lands.
const MULTS: [number | "heal", string, string][] = [
  [0, "×0", "Takes nothing (undo)"],
  [0.5, "½", "Half: the save succeeded after all, or resistance"],
  [1, "×1", "The roll as it is"],
  [2, "×2", "Double: vulnerability, or a critical"],
  ["heal", "♥", "Heals by the roll instead"],
];
function DamageCardRows({ card, cardId, session }: { card: DamageCard; cardId: string; session: Session }) {
  const gm = session.role === "dm";
  if (!card.targets.length) return null;
  return (
    <ul className={card.auto ? "damage-card" : "damage-card waiting"} data-card={cardId} aria-label={`${card.name}: ${card.kind === "heal" ? "healing" : "damage"} by creature`}>
      {card.targets.map((row) => (
        <li key={row.id} data-card-target={row.name}>
          <span className="damage-card-name">{row.name}</span>
          {row.save ? <span className={`damage-card-save ${row.save}`}>{row.save === "half" ? "saved: half" : row.save === "failed" ? "failed save" : row.save}</span> : null}
          {row.note ? <span className="damage-card-note">{row.note.replace(/[[\]]/g, "").toLowerCase()}</span> : null}
          <b className={row.taken < 0 ? "damage-card-taken heal" : "damage-card-taken"} title={row.mult === null ? "Waiting: press a button to apply it" : row.taken < 0 ? `Healed ${-row.taken}` : `Took ${row.taken}`}>
            {row.mult === null ? "—" : row.taken < 0 ? `+${-row.taken}` : `−${row.taken}`}
          </b>
          {gm ? (
            <span className="damage-card-buttons" role="group" aria-label={`What ${row.name} takes`}>
              {MULTS.map(([mult, text, title]) => (
                <button key={String(mult)} type="button" className={row.mult === mult ? "on" : ""} aria-pressed={row.mult === mult} title={title} data-mult={String(mult)} onClick={() => session.ct("apply-card", { card: cardId, targetId: row.id, mult })}>
                  {text}
                </button>
              ))}
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function formulaOf(dice: number[]) {
  const counts = new Map<number, number>();
  for (const sides of dice) counts.set(sides, (counts.get(sides) ?? 0) + 1);
  return [...counts].map(([sides, count]) => `${count}d${sides === FATE_SIDES ? "F" : sides}`).join("+");
}


// The chat window (FG's, bottom left): the log, a line to type in, the dice
// tray (click dice to gather a pool, then roll), the modifier box, and the
// dice tower (a roll only the GM sees).
// Where this screen keeps the tower apart from the chat (by screen, not by
// table), and whether it is locked there (it cannot be dragged).
const TOWER_PLACE = "kraken-tower-place";
type TowerPlace = { x: number; y: number; locked: boolean };
// In CSS pixels: a player's UI scale (the page's zoom) makes the screen that many CSS pixels wider.
const towerFits = (x: number, y: number, w = 80, h = 100) => ({ x: Math.round(Math.min(Math.max(0, window.innerWidth / pageZoom() - w), Math.max(0, x))), y: Math.round(Math.min(Math.max(0, window.innerHeight / pageZoom() - h), Math.max(0, y))) });
// FG's dice tower: text dropped on it goes to the GM as a whisper (a note passed under the table).
const towerTextDrop = (session: Session) => ({
  onDragOver: (event: React.DragEvent) => {
    if ([...event.dataTransfer.types].includes("text/plain") && ![...event.dataTransfer.types].some((type) => type.startsWith("text/kraken") || type.startsWith("application/x-kraken"))) event.preventDefault();
  },
  onDrop: (event: React.DragEvent) => {
    const words = event.dataTransfer.getData("text/plain").trim();
    if (!words || [...event.dataTransfer.types].some((type) => type.startsWith("text/kraken") || type.startsWith("application/x-kraken"))) return;
    event.preventDefault();
    session.sendChat(words.slice(0, 2000), { to: ["GM"] });
  },
});

function towerPlace(): TowerPlace {
  try {
    const saved = JSON.parse(window.localStorage.getItem(TOWER_PLACE) ?? "null");
    if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) return { ...towerFits(saved.x, saved.y), locked: saved.locked === true };
  } catch {
    /* the default place */
  }
  return { ...towerFits(window.innerWidth / pageZoom() - 300, window.innerHeight / pageZoom() - 190), locked: false };
}
function keepTowerPlace(place: TowerPlace) {
  try {
    window.localStorage.setItem(TOWER_PLACE, JSON.stringify(place));
  } catch {
    /* this visit only */
  }
}
// The dice tower standing on the table: a click turns it on or off, a drag
// moves it (kept on this screen) unless it is locked, dice dropped on it go in,
// and a right-click opens its menu beside it: on or off, lock or unlock, fix it
// at x,y; the GM's also change its look (for everyone) or dock it in the chat.
function ExternalTower({ session, on, drop, title, towerRef, onToggle }: { session: Session; on: boolean; drop: boolean; title: string; towerRef: React.RefObject<HTMLButtonElement | null>; onToggle: () => void }) {
  const [place, setPlaceState] = useState(towerPlace);
  const [dragging, setDragging] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [at, setAt] = useState({ x: "", y: "" });
  const windows = useWindows();
  const gm = session.role === "dm";
  const style = usePreviewed("towerStyle", session.options.towerStyle) || "stone";
  const towerScale = Math.min(2.5, Math.max(0.5, Number(session.options.towerScale) || 1));
  const picture = towerLook(style) ? "" : session.decalUrl(style, "tower");
  const litPicture = picture ? session.decalUrl(style.replace(/(\.[a-z0-9]+)$/i, " lit$1"), "tower") : "";
  const towerSize = Math.round((picture ? 104 : 80) * towerScale);
  const towerHeight = Math.round(towerSize * 1.25);
  useEffect(() => {
    setPlaceState((current) => {
      const fitted = towerFits(current.x, current.y, towerSize, towerHeight);
      return fitted.x === current.x && fitted.y === current.y ? current : { ...current, ...fitted };
    });
  }, [towerSize, towerHeight]);
  const placeRef = useRef(place);
  const setPlace = (next: TowerPlace) => {
    placeRef.current = next;
    setPlaceState(next);
    keepTowerPlace(next);
  };
  const live = useRef({ on, onToggle, setPlace });
  live.current = { on, onToggle, setPlace };
  placeRef.current = place;
  // The agent's hands on it (kraken_tower), as this menu.
  useEffect(
    () =>
      agentCommands.register("tower", (command) => {
        if (command.kind !== "tower") return null;
        const current = live.current;
        const xy = Number.isFinite(command.x) && Number.isFinite(command.y) ? towerFits(Number(command.x), Number(command.y)) : null;
        let lit = current.on;
        if (command.action === "lock") current.setPlace({ ...(xy ?? placeRef.current), locked: true });
        else if (command.action === "unlock") current.setPlace({ ...placeRef.current, locked: false });
        else if (command.action === "place") {
          if (!xy) throw new Error("Give x and y (screen pixels).");
          current.setPlace({ ...placeRef.current, ...xy });
        } else if ((command.action === "on" && !current.on) || (command.action === "off" && current.on)) {
          current.onToggle();
          lit = !lit;
        }
        const shown = placeRef.current;
        return { x: shown.x, y: shown.y, locked: shown.locked, on: lit };
      }),
    [],
  );
  // The menu closes on a click elsewhere, or Escape.
  useEffect(() => {
    if (!menu) return;
    const away = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      if (event.target instanceof Element && event.target.closest(".tower-menu")) return;
      setMenu(null);
    };
    window.addEventListener("pointerdown", away);
    window.addEventListener("keydown", away);
    return () => {
      window.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", away);
    };
  }, [menu]);
  const dragCleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => dragCleanup.current?.(), []);
  const grab = (event: React.PointerEvent) => {
    if (event.button !== 0) return;
    dragCleanup.current?.();
    const start = { x: cssX(event.clientX), y: cssY(event.clientY), left: place.x, top: place.y };
    let moved = false;
    let last = place;
    const move = (next: PointerEvent) => {
      // Locked: it stays where it is (a click still turns it on or off).
      if (place.locked) return;
      if (!moved && Math.hypot(cssX(next.clientX) - start.x, cssY(next.clientY) - start.y) < 5) return;
      moved = true;
      setDragging(true);
      last = { ...towerFits(start.left + cssX(next.clientX) - start.x, start.top + cssY(next.clientY) - start.y, towerSize, towerHeight), locked: false };
      setPlaceState(last);
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      if (dragCleanup.current === cleanup) dragCleanup.current = null;
    };
    const cancel = () => {
      cleanup();
      setDragging(false);
    };
    const up = () => {
      cleanup();
      setDragging(false);
      if (!moved) return onToggle();
      setPlace(last);
    };
    dragCleanup.current = cleanup;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
  };
  const openMenu = (event: React.MouseEvent) => {
    event.preventDefault();
    setAt({ x: String(place.x), y: String(place.y) });
    // Beside it: to its right, or to its left near the screen's right edge.
    const right = place.x + towerSize + 12;
    setMenu({ x: right + 230 > window.innerWidth / pageZoom() ? Math.max(4, place.x - 236) : right, y: Math.min(window.innerHeight / pageZoom() - 270, Math.max(4, place.y)) });
  };
  const fixAt = () => {
    const x = Number(at.x);
    const y = Number(at.y);
    if (at.x.trim() === "" || at.y.trim() === "" || !Number.isFinite(x) || !Number.isFinite(y)) return;
    setPlace({ ...towerFits(x, y), locked: true });
    setMenu(null);
  };
  const choose = (run: () => void) => () => {
    run();
    setMenu(null);
  };
  return (
    <>
      <button
        type="button"
        ref={towerRef}
        className={["tower", "tower-external", on ? "on" : "", drop ? "drop" : "", dragging ? "dragging" : "", place.locked ? "locked" : ""].filter(Boolean).join(" ")}
        data-action="tower-external"
        data-locked={place.locked ? "true" : "false"}
        aria-pressed={on}
        aria-label={on ? "Dice tower on" : "Dice tower off"}
        title={`${title}; ${place.locked ? "locked in place" : "drag it to move it"}; right-click for its menu`}
        style={{ left: place.x, top: place.y }}
        onPointerDown={grab}
        onContextMenu={openMenu}
        {...(session.role === "dm" ? {} : towerTextDrop(session))}
      >
        <TowerArt on={on} busy={drop} style={style} picture={picture} litPicture={litPicture} size={towerSize} />
        {place.locked ? (
          <span className="tower-lock" aria-hidden="true">
            <Icon name="lock" size={11} />
          </span>
        ) : null}
      </button>
      {menu ? (
        <div className="tower-menu" role="menu" aria-label="Dice tower" style={{ left: menu.x, top: menu.y }}>
          <button type="button" role="menuitem" data-action="tower-toggle" onClick={choose(onToggle)}>
            {on ? "Turn the tower off" : "Turn the tower on"}
          </button>
          <button type="button" role="menuitem" data-action="tower-lock" onClick={choose(() => setPlace({ ...place, locked: !place.locked }))}>
            {place.locked ? "Unlock (drag it again)" : "Lock it where it stands"}
          </button>
          <div className="tower-at">
            <span>Fix it at</span>
            <input type="number" aria-label="x" data-field="tower-x" value={at.x} onChange={(event) => setAt({ ...at, x: event.target.value })} onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && fixAt()} />
            <input type="number" aria-label="y" data-field="tower-y" value={at.y} onChange={(event) => setAt({ ...at, y: event.target.value })} onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && fixAt()} />
            <button type="button" className="ghost" data-action="tower-fix" title="Put it there and lock it" onClick={fixAt}>
              Set
            </button>
          </div>
          {gm ? (
            <>
              <hr />
              <div className="tower-at" onClick={(event) => event.stopPropagation()}>
                <span>Size</span>
                <input
                  type="range"
                  min={0.5}
                  max={2.5}
                  step={0.1}
                  value={towerScale}
                  aria-label="Dice tower size"
                  data-field="tower-size"
                  style={{ width: 96 }}
                  onChange={(event) => session.setTableOptions({ towerScale: Number(event.target.value) })}
                />
                <span>{Math.round(towerScale * 100)}%</span>
              </div>
              <button type="button" role="menuitem" data-action="tower-look" onClick={choose(() => windows.open("towers", "Dice Tower"))}>
                Change its look…
              </button>
              <button
                type="button"
                role="menuitem"
                data-action="tower-dock"
                onClick={choose(() => {
                  diceStore.update({ towerExternalLocal: null });
                  session.setTableOptions({ towerExternal: false });
                })}
              >
                Dock it in the chat
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

// Start a whisper (a portrait's Whisper): the chat's line becomes "/w Name " with the caret after it.
export const CHAT_DRAFT = "kraken-chat-draft";
export function startWhisper(name: string) {
  window.dispatchEvent(new CustomEvent(CHAT_DRAFT, { detail: `/w ${name} ` }));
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
  const [size, setSize] = useState<ChatSize>(chatSize);
  const [chatPos, setChatPos] = useState<{ x: number; y: number } | null>(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem("kraken-chat-pos") ?? "null");
      if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) return { x: saved.x, y: saved.y };
    } catch {
      /* default bottom-left */
    }
    return null;
  });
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
  const traySize = Math.round(29 * Math.min(1.6, Math.max(0.6, diceSettings.tray ?? 1)));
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
  }, [menu]);  // A die being dragged from the tray, to throw or to drop in the tower.
  // The dice in the hand while a die is dragged from the tray. Only what they are
  // (and whether they are over the tower) is state; where they are is moved on
  // the element itself, so a drag never draws the chat again on every move.
  const [ghost, setGhost] = useState<{ x: number; y: number; sides: number | null; overTower: boolean; held?: number[] } | null>(null);
  // Dice held in the hand (FG's: right-click a die, pick how many): they follow
  // the pointer until a click throws them, drops them in the tower, or puts
  // them on a quick slot; a right-click or Escape puts them back.
  const [held, setHeld] = useState<number[] | null>(null);
  const ghostEl = useRef<HTMLSpanElement | null>(null);
  // The dice in the hand ride in the top layer, as the rolling dice do: over every window, panel and menu.
  const holding = Boolean(ghost);
  useEffect(() => {
    const element = ghostEl.current;
    if (!holding || !element || typeof element.showPopover !== "function") return;
    try {
      if (element.matches(":popover-open")) element.hidePopover();
      element.showPopover();
    } catch {
      // Fallback: .dice-ghost sits at z-index 2147483646.
    }
  }, [holding]);
  const dragged = useRef(false);
  const towerButton = useRef<HTMLButtonElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLElement>(null);
  // Chat in a window of its own, for another monitor.
  const [out, setOut] = useState<Window | null>(null);
  // The log stays at the newest line (as FG's chat): whenever anything in it
  // changes (a line, a roll card filling in once its dice land, the window
  // resized), unless the reader has scrolled up to read back.
  const stuck = useRef(true);
  useEffect(() => {
    const element = log.current;
    if (!element) return;
    let raf = 0;
    const toBottom = () => {
      if (!stuck.current || raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (stuck.current) element.scrollTop = element.scrollHeight;
      });
    };
    const onScroll = () => {
      stuck.current = element.scrollHeight - element.scrollTop - element.clientHeight < 40;
    };
    element.addEventListener("scroll", onScroll, { passive: true });
    const changes = new MutationObserver(toBottom);
    changes.observe(element, { childList: true, subtree: true, characterData: true });
    const sizes = new ResizeObserver(toBottom);
    sizes.observe(element);
    stuck.current = true;
    element.scrollTop = element.scrollHeight;
    return () => {
      if (raf) cancelAnimationFrame(raf);
      element.removeEventListener("scroll", onScroll);
      changes.disconnect();
      sizes.disconnect();
    };
  }, [out]);
  useEffect(() => {
    const element = log.current;
    if (element && stuck.current) element.scrollTop = element.scrollHeight;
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
  // A quick slot under the pointer (the bar is in the main window).
  const slotAt = (view: Window, x: number, y: number) => {
    if (view !== window) return -1;
    const slot = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-quick-slot]");
    return slot ? Number(slot.dataset.quickSlot) : -1;
  };
  // Dice kept on a quick slot: a click on it rolls them again.
  const keepOnSlot = (index: number, dice: number[]) => {
    // The modifier box stays: a slot's dice read it when they are rolled.
    const formula = formulaOf(dice);
    session.setQuickSlots(session.quickSlots.map((slot, at) => (at === index ? { kind: "dice", formula, label: formula } : slot)));
    setPool([]);
  };
  // How fast the hand was moving as it let go, in screens a second: from the
  // pointer's recent samples on the screen (so a popped-out chat on another monitor
  // throws as the docked one does). Walks backwards from release and preserves
  // peak flick momentum in the last ~85 ms so lifting the mouse button doesn't
  // kill a fast throw, while a slow drag stays genuinely gentle.
  const handSpeed = (samples: { x: number; y: number; t: number }[], screenX: number, screenY: number) => {
    const now = performance.now();
    const recent = samples.filter((s) => now - s.t <= 120);
    const pts = [...recent, { x: screenX, y: screenY, t: now }];
    if (pts.length < 2) return { vx: 0, vy: 0 };
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    // Find the last point with actual motion (in case the finger paused 15-30ms while lifting the button).
    let endIdx = pts.length - 1;
    while (endIdx > 1 && Math.hypot(pts[endIdx].x - pts[endIdx - 1].x, pts[endIdx].y - pts[endIdx - 1].y) < 1.5 && now - pts[endIdx - 1].t <= 55) {
      endIdx -= 1;
    }
    const end = pts[endIdx];
    // Walk backwards from `end` to get a clean 25-75ms release window (not the oldest 140ms wind-up sample).
    let startIdx = endIdx - 1;
    while (startIdx > 0 && end.t - pts[startIdx].t < 30) startIdx -= 1;
    const start = pts[startIdx];
    const dt = Math.max(0.014, (end.t - start.t) / 1000);
    let vx = (end.x - start.x) / dt / w;
    let vy = (end.y - start.y) / dt / h;
    // Also check peak segment speed in the last 85ms; if the user whipped the mouse fast right before release,
    // keep that momentum along the release direction.
    let bestSpeed = Math.hypot(vx, vy);
    let bestVx = vx;
    let bestVy = vy;
    for (let i = pts.length - 1; i >= 1; i--) {
      if (now - pts[i].t > 85) break;
      for (let j = i - 1; j >= 0; j--) {
        const segDt = (pts[i].t - pts[j].t) / 1000;
        if (segDt < 0.012) continue;
        if (segDt > 0.06) break;
        const svx = (pts[i].x - pts[j].x) / segDt / w;
        const svy = (pts[i].y - pts[j].y) / segDt / h;
        const spd = Math.hypot(svx, svy);
        if (spd > bestSpeed) {
          bestSpeed = spd;
          bestVx = svx;
          bestVy = svy;
        }
        break;
      }
    }
    const releaseSpeed = Math.hypot(vx, vy);
    if (bestSpeed > releaseSpeed * 1.15 && bestSpeed > 0.2) {
      // Blend toward peak flick speed while respecting the final release direction when aligned.
      const dot = releaseSpeed > 0.05 ? (vx * bestVx + vy * bestVy) / (releaseSpeed * bestSpeed) : 1;
      if (dot > 0.35) {
        const dirX = releaseSpeed > 0.15 ? vx / releaseSpeed : bestVx / bestSpeed;
        const dirY = releaseSpeed > 0.15 ? vy / releaseSpeed : bestVy / bestSpeed;
        const target = releaseSpeed + (bestSpeed - releaseSpeed) * 0.85;
        vx = dirX * target;
        vy = dirY * target;
      }
    }
    return { vx, vy };
  };
  const sample = (samples: { x: number; y: number; t: number }[], event: PointerEvent) => {
    const now = performance.now();
    samples.push({ x: event.screenX, y: event.screenY, t: now });
    while (samples.length > 2 && now - samples[0].t > 140) samples.shift();
  };
  // Not thrown after all: dropped back on the dice tray (or a right-click, or Escape). Let go anywhere else, over the
  // table, a window or the chat, and they roll: a still hand tosses them gently, a swing keeps its speed.
  const putBack = (view: Window, clientX: number, clientY: number) => Boolean(view.document.elementFromPoint(clientX, clientY)?.closest(".dice-tray"));
  // Thrown on the table from a point: toward the middle when let go without a throw.
  const throwFrom = (view: Window, screenX: number, screenY: number, clientX: number, clientY: number, vx = 0, vy = 0) => {
    const offset = view === window ? { x: screenX - clientX, y: screenY - clientY } : screenOffset();
    const x = Math.min(0.98, Math.max(0.02, (screenX - offset.x) / window.innerWidth));
    const y = Math.min(0.98, Math.max(0.02, (screenY - offset.y) / window.innerHeight));
    // A still hand: they tumble gently out toward the middle. Any swing at all keeps its own speed.
    if (Math.hypot(vx, vy) < 0.05) {
      const dx = 0.5 - x;
      const dy = 0.45 - y;
      const length = Math.hypot(dx, dy) || 1;
      vx = (dx / length) * 0.3;
      vy = (dy / length) * 0.3;
    }
    setThrow({ x, y, vx, vy });
  };
  // The hand follows the pointer; letting go of the button says where the dice go.
  useEffect(() => {
    if (!held) return;
    const view = dock.current?.ownerDocument.defaultView ?? window;
    let frame = 0;
    let last = { x: 0, y: 0 };
    const samples: { x: number; y: number; t: number }[] = [];
    const overTower = (x: number, y: number) => Boolean(view.document.elementFromPoint(x, y)?.closest(".tower"));
    const place = () => {
      frame = 0;
      const element = ghostEl.current;
      if (element) {
        element.style.left = `${cssX(last.x)}px`;
        element.style.top = `${cssY(last.y)}px`;
      }
      const nowOver = overTower(last.x, last.y);
      setGhost((current) => (current && current.overTower !== nowOver ? { ...current, overTower: nowOver } : current));
    };
    const move = (event: PointerEvent) => {
      sample(samples, event);
      last = { x: event.clientX, y: event.clientY };
      if (!frame) frame = view.requestAnimationFrame(place);
    };
    const done = () => {
      setHeld(null);
      setGhost(null);
    };
    // Pressing the button grips the dice and does nothing else; letting go
    // throws them (FG), as fast and as far as the hand was swinging then.
    let gripped = -1;
    const down = (event: PointerEvent) => {
      event.preventDefault();
      event.stopPropagation();
      gripped = event.button;
    };
    const up = (event: PointerEvent) => {
      // Only the release of a press made while holding them (not the menu's own click).
      if (gripped !== event.button) return;
      gripped = -1;
      event.preventDefault();
      event.stopPropagation();
      done();
      // A right-click puts them back.
      if (event.button !== 0) return;
      const slot = slotAt(view, event.clientX, event.clientY);
      if (slot >= 0) return keepOnSlot(slot, held);
      if (overTower(event.clientX, event.clientY)) return rollDice(held, true, { x: event.clientX, y: event.clientY });
      const { vx, vy } = handSpeed(samples, event.screenX, event.screenY);
      if (putBack(view, event.clientX, event.clientY)) return;
      throwFrom(view, event.screenX, event.screenY, event.clientX, event.clientY, vx, vy);
      rollDice(held, tower, { x: event.clientX, y: event.clientY });
    };
    const swallow = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") done();
    };
    view.addEventListener("pointermove", move, true);
    view.addEventListener("pointerdown", down, true);
    view.addEventListener("pointerup", up, true);
    view.addEventListener("click", swallow, true);
    view.addEventListener("contextmenu", swallow, true);
    view.addEventListener("keydown", key);
    return () => {
      if (frame) view.cancelAnimationFrame(frame);
      view.removeEventListener("pointermove", move, true);
      view.removeEventListener("pointerdown", down, true);
      view.removeEventListener("pointerup", up, true);
      view.removeEventListener("keydown", key);
      // The click (or right-click) that put them down goes by first.
      view.setTimeout(() => {
        view.removeEventListener("click", swallow, true);
        view.removeEventListener("contextmenu", swallow, true);
      }, 0);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [held]);
  const pickUp = (dice: number[], at: { x: number; y: number }) => {
    setMenu(null);
    setPool([]);
    setHeld(dice);
    setGhost({ x: at.x, y: at.y, sides: null, overTower: false, held: dice });
  };

  // FG's tray: drag a die (or the pool) out and let go to throw it the way
  // the hand moved, or drop it on the dice tower. A click adds it to the pool.
  const startDrag = (event: React.PointerEvent, sides: number | null) => {
    if (event.button !== 0) return;
    const view = event.currentTarget.ownerDocument.defaultView ?? window;
    const startX = event.clientX;
    const startY = event.clientY;
    let dragging = false;
    // Where the hand was, on the screen (so a popped-out chat on another
    // monitor throws onto the table as the docked one does).
    const samples: { x: number; y: number; t: number }[] = [];
    const overTower = (x: number, y: number) => Boolean(view.document.elementFromPoint(x, y)?.closest(".tower"));
    let over = false;
    let frame = 0;
    let last = { x: startX, y: startY };
    // Once a frame at most: the ghost moved, and the tower asked about.
    const place = () => {
      frame = 0;
      const element = ghostEl.current;
      if (element) {
        element.style.left = `${cssX(last.x)}px`;
        element.style.top = `${cssY(last.y)}px`;
      }
      const nowOver = overTower(last.x, last.y);
      if (nowOver !== over) {
        over = nowOver;
        setGhost((current) => (current ? { ...current, overTower: nowOver } : current));
      }
    };
    const move = (moveEvent: PointerEvent) => {
      if (!dragging && Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) > 10) {
        dragging = true;
        over = overTower(moveEvent.clientX, moveEvent.clientY);
        setGhost({ x: moveEvent.clientX, y: moveEvent.clientY, sides, overTower: over });
      }
      if (!dragging) return;
      sample(samples, moveEvent);
      last = { x: moveEvent.clientX, y: moveEvent.clientY };
      if (!frame) frame = view.requestAnimationFrame(place);
    };
    const up = (upEvent: PointerEvent) => {
      if (frame) view.cancelAnimationFrame(frame);
      view.removeEventListener("pointermove", move);
      view.removeEventListener("pointerup", up);
      view.removeEventListener("pointercancel", up);
      setGhost(null);
      if (!dragging) return;
      dragged.current = true;
      view.setTimeout(() => (dragged.current = false), 0);
      const dice = sides ? [...pool, sides] : pool;
      const slot = slotAt(view, upEvent.clientX, upEvent.clientY);
      if (slot >= 0) {
        keepOnSlot(slot, dice);
        return;
      }
      if (overTower(upEvent.clientX, upEvent.clientY)) {
        rollDice(dice, true, { x: upEvent.clientX, y: upEvent.clientY });
        return;
      }
      // Thrown on the table (the main window's): the dice leave the hand there, that fast.
      const { vx, vy } = handSpeed(samples, upEvent.screenX, upEvent.screenY);
      if (putBack(view, upEvent.clientX, upEvent.clientY)) return;
      throwFrom(view, upEvent.screenX, upEvent.screenY, upEvent.clientX, upEvent.clientY, vx, vy);
      rollDice(dice, tower, { x: upEvent.clientX, y: upEvent.clientY });
    };
    view.addEventListener("pointermove", move);
    view.addEventListener("pointerup", up);
    view.addEventListener("pointercancel", up);
  };

  const stretchCleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => stretchCleanup.current?.(), []);
  // Stretch the chat from its top-right corner: up for taller, right for wider.
  const stretch = (event: React.PointerEvent) => {
    if (event.button !== 0 || !dock.current || chatOpts.pinned) return;
    event.preventDefault();
    event.stopPropagation();
    stretchCleanup.current?.();
    const captureEl = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    const pointerId = event.pointerId;
    try {
      captureEl?.setPointerCapture?.(pointerId);
    } catch {
      // Synthetic pointer events may not support capture.
    }
    document.documentElement.classList.add("window-dragging");
    // In CSS pixels (a player's UI scale zooms the page).
    const start = { x: cssX(event.clientX), y: cssY(event.clientY), w: dock.current.offsetWidth, h: dock.current.offsetHeight };
    const room = cssRect(dock.current.parentElement);
    let rafId = 0;
    let pending: { w: number; h: number } | null = null;
    const flush = () => {
      rafId = 0;
      if (!pending) return;
      const next = pending;
      pending = null;
      setSize(next);
    };
    const move = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      if (moveEvent.pointerType === "mouse" && (moveEvent.buttons & 1) === 0) {
        up();
        return;
      }
      const w = Math.round(Math.min((room?.width ?? window.innerWidth / pageZoom()) - 24, Math.max(280, start.w + cssX(moveEvent.clientX) - start.x)));
      const h = Math.round(Math.min((room?.height ?? window.innerHeight / pageZoom()) - 24, Math.max(220, start.h - (cssY(moveEvent.clientY) - start.y))));
      pending = { w, h };
      if (!rafId) rafId = window.requestAnimationFrame(flush);
    };
    const onPointerEnd = (endEvent: PointerEvent) => {
      if (endEvent.pointerId !== pointerId) return;
      up();
    };
    const cleanup = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (pending) {
        setSize(pending);
        pending = null;
      }
      try {
        if (captureEl?.hasPointerCapture?.(pointerId)) captureEl.releasePointerCapture(pointerId);
      } catch {
        // Already released.
      }
      document.documentElement.classList.remove("window-dragging");
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", onPointerEnd);
      window.removeEventListener("pointercancel", onPointerEnd);
      window.removeEventListener("blur", up);
      if (stretchCleanup.current === cleanup) stretchCleanup.current = null;
    };
    const up = () => {
      cleanup();
      setSize((now) => {
        try {
          window.localStorage.setItem("kraken-chat-size", JSON.stringify(now));
        } catch {
          /* only this browser forgets */
        }
        return now;
      });
    };
    stretchCleanup.current = cleanup;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", onPointerEnd);
    window.addEventListener("pointercancel", onPointerEnd);
    window.addEventListener("blur", up);
  };
  const resetSize = () => {
    if (chatOpts.pinned) return;
    setSize(null);
    try {
      window.localStorage.removeItem("kraken-chat-size");
    } catch {
      /* nothing kept */
    }
  };
  const resetPos = () => {
    if (chatOpts.pinned) return;
    setChatPos(null);
    try {
      window.localStorage.removeItem("kraken-chat-pos");
    } catch {
      /* nothing kept */
    }
  };
  const dragChat = (event: React.PointerEvent) => {
    if (event.button !== 0 || out || chatOpts.pinned || !dock.current) return;
    if ((event.target as HTMLElement).closest("button")) return;
    event.preventDefault();
    const rect = cssRect(dock.current);
    const parent = cssRect(dock.current.parentElement);
    if (!rect || !parent) return;
    const startX = cssX(event.clientX);
    const startY = cssY(event.clientY);
    const originX = rect.left - parent.left;
    const originY = rect.top - parent.top;
    const w = rect.width;
    const h = rect.height;
    let latest = { x: Math.round(originX), y: Math.round(originY) };
    const onMove = (ev: PointerEvent) => {
      const maxX = Math.max(8, parent.width - w - 8);
      const maxY = Math.max(8, parent.height - h - 8);
      latest = {
        x: Math.round(Math.min(maxX, Math.max(8, originX + cssX(ev.clientX) - startX))),
        y: Math.round(Math.min(maxY, Math.max(8, originY + cssY(ev.clientY) - startY))),
      };
      setChatPos(latest);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      try {
        window.localStorage.setItem("kraken-chat-pos", JSON.stringify(latest));
      } catch {
        /* ignore */
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  // The two other docks share the space left by a resized, anchored chat.
  // A detached or freely positioned window no longer owns the bottom left.
  const anchored = !out && !chatPos;
  useLayoutEffect(() => {
    const desktop = dock.current?.parentElement;
    if (!anchored || !size || !desktop) return;
    desktop.style.setProperty("--chat-width", size.w + "px");
    desktop.style.setProperty("--chat-height", size.h + "px");
    return () => {
      desktop.style.removeProperty("--chat-width");
      desktop.style.removeProperty("--chat-height");
    };
  }, [anchored, size]);

  const dockStyle: React.CSSProperties | undefined = out
    ? undefined
    : {
        ...(size ? { width: size.w, height: size.h } : {}),
        ...(chatPos ? { left: chatPos.x, top: chatPos.y, bottom: "auto" } : {}),
        ...(chatOpts.onTop ? { zIndex: 1200 } : {}),
      };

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
      <div className="chat-log" aria-live="polite" ref={log}>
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
        <button type="submit" aria-label="Send">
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
              <button type="button" className="window-close" aria-label="Close the command list" onClick={() => setHelpOpen(false)}>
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
          <button type="button" ref={towerButton} className={["tower", tower ? "on" : "", ghost?.overTower ? "drop" : ""].filter(Boolean).join(" ")} aria-pressed={tower} title={towerTitle} onClick={() => setTower(!tower)} {...(session.role === "dm" ? {} : towerTextDrop(session))}>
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
