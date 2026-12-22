import { createMapReader } from "../../shared/map/stream.mjs";
import { naturalCheered } from "../../shared/rulesets/naturals.mjs";
import { rulesetFor } from "../../shared/rulesets/registry.mjs";
import type { ChatLine } from "./chatTypes";
import type { CombatView } from "./combatState";
import type { Bubble, Float, TableMap } from "./mapState";
import type { PartyView } from "../party/partyTypes";
import type { rolling as diceRolls } from "../dice/diceStore";
import type { NaturalCheer } from "../dice/critSound";
import type { sound as soundEngine } from "../sound/soundEngine";

type SetState<T> = React.Dispatch<React.SetStateAction<T>>;
type PlayUpdates = {
  isCurrent: () => boolean;
  requestFullMap: () => void;
  rolling: Pick<typeof diceRolls, "busy" | "whenSettled" | "whenLastRollLanded" | "arrived">;
  sound: Pick<typeof soundEngine, "setPlaced" | "lineArrived">;
  speechSeconds: () => number;
  diceSettings?: () => { sound: boolean; volume: number };
  playInspirationChime?: (volume: number) => void;
  playNatural?: (kind: "high" | "low", volume: number, cheer?: NaturalCheer, ruleset?: string) => void;
  pingCounter: React.RefObject<number>;
  applyMap: (map: TableMap) => void;
  setCombat: SetState<CombatView>;
  setParty: (party: PartyView) => void;
  setChat: SetState<ChatLine[]>;
  setFloats: SetState<Float[]>;
  setBubbles: SetState<Bubble[]>;
};

// Allocate one receiver per connection. Advance the wire state on every message,
// even when the player should see the result only after the dice land.
export function createPlayUpdates({
  isCurrent, requestFullMap, rolling, sound, speechSeconds, diceSettings, playInspirationChime, playNatural, pingCounter,
  applyMap, setCombat, setParty, setChat, setFloats, setBubbles,
}: PlayUpdates) {
  const readMap = createMapReader(requestFullMap);
  let lastMapPosSig = "";
  let mapSeq = 0;
  let combatSeq = 0;

  function map(message: Record<string, unknown>) {
    const msg = readMap(message);
    if (!msg) return;
    const nextMap = msg as unknown as TableMap;
    const posSig = `${nextMap.sceneId ?? ""}|${(nextMap.tokens ?? []).map((t) => `${t.id}:${Math.round(t.x)},${Math.round(t.y)}`).join(";")}`;
    const sounds = Array.isArray(msg.sounds) ? (msg.sounds as { id: string; sound: string; gain: number; muffled?: boolean }[]) : [];
    // The GM's map view works out what the GM hears (from the selected token or the view's middle).
    const heardHere = !Array.isArray(msg.mapSounds);
    const seq = ++mapSeq;
    if (rolling.busy() && posSig === lastMapPosSig) {
      rolling.whenSettled(() => {
        if (!isCurrent() || seq !== mapSeq) return;
        applyMap(nextMap);
        if (heardHere) sound.setPlaced(sounds);
      });
    } else {
      lastMapPosSig = posSig;
      applyMap(nextMap);
      if (heardHere) sound.setPlaced(sounds);
    }
  }

  function party(nextParty: PartyView) {
    rolling.whenSettled(() => {
      if (!isCurrent()) return;
      setParty(nextParty);
    });
  }

  function combat(nextCombat: CombatView) {
    const seq = ++combatSeq;
    if (rolling.busy()) {
      // Apply structural changes (active turn, round, targets, roster) IMMEDIATELY so targeting &
      // turn order never feel stuck or target a stale creature, while deferring HP/wounds/health
      // updates until the active 3D roll stops so damage isn't spoiled mid-roll.
      setCombat((prev) => {
        if (!prev.entries.length) return nextCombat;
        const prevById = new Map(prev.entries.map((e) => [e.id, e]));
        return {
          ...nextCombat,
          entries: nextCombat.entries.map((entry) => {
            const old = prevById.get(entry.id);
            if (!old) return entry;
            return { ...entry, hp: old.hp, wounds: old.wounds, temp: old.temp, health: old.health, bar: old.bar, deathsaves: old.deathsaves };
          }),
        };
      });
      rolling.whenLastRollLanded(() => {
        if (!isCurrent() || seq !== combatSeq) return;
        setCombat(nextCombat);
      });
    } else {
      setCombat(nextCombat);
    }
  }

  function showFloat(tokenId: string, amount: number) {
    rolling.whenSettled(() => {
      if (!isCurrent()) return;
      const float = { id: ++pingCounter.current, tokenId, amount };
      setFloats((current) => [...current, float].slice(-24));
      window.setTimeout(() => setFloats((current) => current.filter((item) => item.id !== float.id)), 1800);
    });
  }

  function chat(line: ChatLine) {
    const body = line.text ?? "";
    const isImmediateCombatNotice = /^\[(TURN|ROUND)\b/i.test(body) || /cannot reach|blocked by a wall/i.test(body);
    const isFollowupOutcome =
      !line.roll &&
      !isImmediateCombatNotice &&
      rolling.busy() &&
      (line.from === "Combat" ||
        line.id === "table" ||
        line.id === "combat" ||
        /^\[(ATTACK|DAMAGE|HEAL|SAVE|CHECK|CRITICAL|FUMBLE|KRAKEN|EFFECT|RESIST|TABLE|DEATH|MORALE|SCAR|TURN UNDEAD|RECHARGE|STABILIZE)/i.test(body));
    if (isFollowupOutcome) {
      // Wait for THIS roll to land (not future rolls on later turns) so combat lines stay in order.
      rolling.whenLastRollLanded(() => {
        if (!isCurrent()) return;
        sound.lineArrived(line);
        setChat((current) => [...current, line].slice(-1000));
      });
    } else {
      // Its dice are thrown first; its card waits for them to land.
      rolling.arrived(line);
      // Its triggered sound plays as its result shows.
      sound.lineArrived(line);
      // Celestial chime when Inspiration is granted!
      if (!line.roll && /^\[INSPIRATION\]\s+.+:\s+gains Inspiration/i.test(body)) {
        const s = diceSettings?.();
        if (s?.sound && s.volume > 0) playInspirationChime?.(s.volume);
      }
      setChat((current) => [...current, line].slice(-1000));
      // Spoken (or emoted) as a character or creature, to the table: a bubble over its token.
      if (line.recordId && !line.roll && !line.to?.length && !line.secret && line.text.trim() && (!line.kind || ["say", "emote", "mood"].includes(line.kind))) {
        const bubble = { id: ++pingCounter.current, recordId: line.recordId, text: line.text.trim().slice(0, 240), kind: line.kind ?? "say" };
        setBubbles((current) => [...current.filter((item) => item.recordId !== bubble.recordId), bubble].slice(-12));
        // As long as it takes to read, or the person's own time (Settings: Speech bubble time).
        const seconds = speechSeconds();
        window.setTimeout(() => setBubbles((current) => current.filter((item) => item.id !== bubble.id)), seconds ? seconds * 1000 : Math.min(10000, 3500 + bubble.text.length * 55));
      }
    }
  }

  function revealChat(msgId: string, line: ChatLine, ruleset = "") {
    let wasNewOrHidden = false;
    setChat((current) => {
      const idx = current.findIndex((item) => item.msgId && item.msgId === msgId);
      if (idx >= 0) {
        wasNewOrHidden = Boolean(current[idx].secret || current[idx].tower);
        const next = [...current];
        next[idx] = { ...line, msgId };
        return next;
      }
      wasNewOrHidden = true;
      return [...current, { ...line, msgId }].slice(-1000);
    });
    // If a hidden / Dice Tower d20 roll was just revealed to the table and it's a Nat 20 or Nat 1,
    // play the celebration / fail sound now that it's public!
    if (line.revealed && line.roll) {
      const s = diceSettings?.();
      const d20Terms = (line.roll.terms ?? []).filter((t): t is Extract<typeof t, { kind: "dice" }> => t.kind === "dice" && t.sides === 20);
      const naturalTests = (rulesetFor(ruleset) as { actions?: { naturalTests?: string[] } } | undefined)?.actions?.naturalTests;
      if (s?.sound && s.volume > 0 && d20Terms.length === 1 && d20Terms[0].rolls.length === 1 && naturalCheered(line.roll.label, naturalTests)) {
        const face = d20Terms[0].rolls[0];
        if (face === 20 && (line.naturalCheer || wasNewOrHidden)) {
          playNatural?.("high", s.volume, line.naturalCheer ?? "player", ruleset);
        } else if (face === 1) {
          playNatural?.("low", s.volume, undefined, ruleset);
        }
      }
    }
  }

  return { map, party, combat, showFloat, chat, revealChat };
}
