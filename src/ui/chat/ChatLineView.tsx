import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import type { ChatLine, Session } from "../../session/useSession";
import { rolling } from "../../dice/diceStore";
import { NUMBER_DRAG } from "../ModifierBox";
import { InlineRollText } from "../InlineRolls";
import { ChatLinkChip, PromptCard, SharedRecord, SpeakerPortrait } from "../ChatParts";
import { Icon } from "../icons";
import { SCRIPTS, scriptOf, writeIn } from "../../../shared/text/scripts.mjs";
import { GM } from "../gmTitle";
import { RollCard, rollDrop, DamageCardRows } from "./rollCards";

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
  const roll = line.roll as { label?: string; total?: number | string; formula?: string; tableName?: string; tableText?: string } | undefined;
  const said = roll
    ? roll.tableText
      ? `[TABLE] ${roll.tableName ?? "Table"} (${roll.formula ?? ""}) = ${roll.total ?? ""}: ${roll.tableText}`.trim()
      : `${roll.label ?? ""} ${roll.formula ? `(${roll.formula}) ` : ""}= ${roll.total ?? ""}`.trim()
    : (line.text ?? "");
  return line.from && !line.local && line.from !== "Combat" ? `${line.from}: ${said}` : said;
}
const chatLineIds = new WeakMap<ChatLine, number>();
let nextChatLineId = 1;
export function chatLineKey(line: ChatLine): number {
  let id = chatLineIds.get(line);
  if (id === undefined) {
    id = nextChatLineId++;
    chatLineIds.set(line, id);
  }
  return id;
}
const noopSubscribe = () => () => undefined;

export function Line({ line, gmIcon, session }: { line: ChatLine; gmIcon: string; session: Session }) {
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
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(null); };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [menu]);

  // Eligibility for GM right-click Reveal and 5E Inspiration / Luck rerolls
  const canReveal = Boolean(
    session.role === "dm" &&
    !isRolling &&
    line.msgId &&
    (line.secret || line.tower) &&
    !line.self
  );
  const isD20Roll = Boolean(
    !isRolling &&
    line.msgId &&
    line.roll &&
    ((Array.isArray(line.roll.terms) && line.roll.terms.some((t) => t.kind === "dice" && t.sides === 20)) || /\bd20\b/i.test(line.roll.formula ?? ""))
  );
  const actorRec = (() => {
    if (!isD20Roll) return null;
    if (line.recordId && session.records[line.recordId]?.type === "character") return session.records[line.recordId];
    const byName = String(line.roll?.by || line.from || "").toLowerCase();
    if (!byName) return null;
    return Object.values(session.records).find((r) => r.type === "character" && r.name.toLowerCase() === byName) ?? null;
  })();
  const canSpendActor = Boolean(
    actorRec &&
    (session.role === "dm" || (me && actorRec.owner?.toLowerCase() === me.toLowerCase()))
  );
  const actorInsp = canSpendActor ? Math.max(0, Math.round(Number(actorRec?.data?.inspiration) || 0)) : 0;
  const luckMode = String((session.options as { rules?: Record<string, unknown> }).rules?.HRLUCK ?? "");
  const actorLuck = canSpendActor && luckMode ? Math.max(0, Math.round(Number(actorRec?.data?.luck) || 0)) : 0;

  return (
    <div
      className={classes}
      data-from={line.from}
      data-msg-id={line.msgId}
      data-kind={line.kind ?? (line.roll ? "roll" : "say")}
      data-dice-body={(line.roll as { look?: { body?: string } } | undefined)?.look?.body}
      onContextMenu={(event) => {
        if (isRolling) return;
        event.preventDefault();
        event.stopPropagation();
        setMenu({ x: Math.min(event.clientX, window.innerWidth - 220), y: Math.min(event.clientY, window.innerHeight - 180) });
      }}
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
      {line.secret ? (
        <span className="chat-tag chat-tag-secret" title={line.shownTo ? GM("Hidden from other players — visible to GM and roller only") : GM("Hidden from players — visible to GM only")}>
          <Icon name="eye-off" size={12} /> {line.shownTo ? GM("GM and you") : GM("GM only")}
        </span>
      ) : null}
      {line.self ? (
        <span className="chat-tag chat-tag-secret" title="Hidden from everyone else — visible to you only">
          <Icon name="eye-off" size={12} /> Only you
        </span>
      ) : null}
      {line.tower ? (
        <span className="chat-tag chat-tag-secret" title={GM("Dice tower roll — hidden from players, visible to GM only (right-click to reveal)")}>
          <Icon name="eye-off" size={12} /> {GM("To the GM")}
        </span>
      ) : null}
      {line.revealed ? (
        <span className="chat-tag chat-tag-revealed" title="Revealed to the table by the GM">
          <Icon name="eye" size={12} /> Revealed
        </span>
      ) : null}
      {!line.secret && !line.self && !line.tower && !line.to && session.role === "dm" && (line.roll?.tableText || line.roll?.tableColumns?.length) ? (
        <span className="chat-tag chat-tag-public" title="Visible to all players in chat">
          <Icon name="eye" size={12} /> Visible
        </span>
      ) : null}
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
      {line.kritApproval && session.role === "dm" ? (
        <div
          className="chat-krit-approval"
          data-krit-status={line.kritApproval.status}
          style={{
            marginTop: 6,
            padding: "8px 10px",
            borderRadius: 6,
            border: "1px solid var(--panel-edge)",
            background: "var(--raise)",
            display: "flex",
            flexDirection: "column",
            gap: 6,
            fontSize: "0.84rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <strong>
              {line.kritApproval.kind === "fumble" ? "Fumble" : "Critical"} · {line.kritApproval.title}
              {line.kritApproval.weapon ? ` (${line.kritApproval.weapon})` : ""}
            </strong>
            <span className="chat-tag" style={{ textTransform: "uppercase", fontSize: "0.72rem" }}>
              {line.kritApproval.status}
            </span>
          </div>
          {line.kritApproval.proposed.length ? (
            <div className="hint" style={{ margin: 0 }}>
              Proposed: {line.kritApproval.proposed.join("; ")}
            </div>
          ) : null}
          {line.kritApproval.status === "pending" ? (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              <button
                type="button"
                className="accent"
                data-action="krit-apply"
                onClick={() => session.ct("krit-decide", { id: line.kritApproval!.id, decision: "apply" })}
              >
                Apply
              </button>
              <button
                type="button"
                data-action="krit-substitute"
                title={line.kritApproval.kind === "fumble" ? "Apply safe fallback (-1 AC until next turn)" : "Apply safe fallback (+1d4 damage)"}
                onClick={() => session.ct("krit-decide", { id: line.kritApproval!.id, decision: "substitute" })}
              >
                Substitute
              </button>
              <button
                type="button"
                data-action="krit-reveal"
                disabled={line.kritApproval.revealed}
                onClick={() => session.ct("krit-decide", { id: line.kritApproval!.id, decision: "reveal" })}
              >
                {line.kritApproval.revealed ? "Revealed" : "Reveal"}
              </button>
              <button
                type="button"
                className="ghost"
                data-action="krit-skip"
                onClick={() => session.ct("krit-decide", { id: line.kritApproval!.id, decision: "skip" })}
              >
                Skip
              </button>
            </div>
          ) : !line.kritApproval.revealed ? (
            <div>
              <button
                type="button"
                className="ghost"
                data-action="krit-reveal"
                onClick={() => session.ct("krit-decide", { id: line.kritApproval!.id, decision: "reveal" })}
              >
                Reveal to Table
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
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
      {menu
        ? createPortal(
            <div
              className="chat-context-menu"
              role="menu"
              style={{ left: menu.x, top: menu.y }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              {canReveal ? (
                <button
                  type="button"
                  role="menuitem"
                  data-action="chat-reveal"
                  onClick={() => {
                    session.revealChat(line.msgId!);
                    setMenu(null);
                  }}
                >
                  <Icon name="eye" size={14} /> Reveal to table
                </button>
              ) : null}
              {actorInsp >= 1 ? (
                <button
                  type="button"
                  role="menuitem"
                  data-action="roll-reroll-inspiration"
                  onClick={() => {
                    session.rerollChat(line.msgId!, "inspiration");
                    setMenu(null);
                  }}
                >
                  ★ Spend Inspiration to reroll ({actorInsp} left)
                </button>
              ) : null}
              {luckMode === "tov" && actorLuck >= 1 ? (
                <button
                  type="button"
                  role="menuitem"
                  data-action="roll-luck-plus"
                  onClick={() => {
                    session.rerollChat(line.msgId!, "luck-plus");
                    setMenu(null);
                  }}
                >
                  ✦ Spend 1 Luck (+1 to roll · {actorLuck} left)
                </button>
              ) : null}
              {luckMode === "tov" && actorLuck >= 3 ? (
                <button
                  type="button"
                  role="menuitem"
                  data-action="roll-luck-reroll"
                  onClick={() => {
                    session.rerollChat(line.msgId!, "luck-reroll");
                    setMenu(null);
                  }}
                >
                  ✦ Spend 3 Luck to reroll ({actorLuck} left)
                </button>
              ) : null}
              {luckMode === "lucky" && actorLuck >= 1 ? (
                <button
                  type="button"
                  role="menuitem"
                  data-action="roll-luck-reroll"
                  onClick={() => {
                    session.rerollChat(line.msgId!, "luck-reroll");
                    setMenu(null);
                  }}
                >
                  ✦ Spend 1 Luck (extra d20 · {actorLuck} left)
                </button>
              ) : null}
              <button
                type="button"
                role="menuitem"
                data-action="chat-copy"
                onClick={() => {
                  void navigator.clipboard?.writeText(chatWords(line)).catch(() => undefined);
                  setMenu(null);
                }}
              >
                Copy text
              </button>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
