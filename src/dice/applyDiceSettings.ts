import { dicePacks } from "./dicePacks";
import { DESIGNS, EFFECTS, FONTS, MATERIALS, PRESETS, diceStore, sameDiceLook, fullLook, type DiceLook } from "./diceStore";
import type { DiceSettingsPatch } from "../kraken";
import { TEXT_SIZE_MAX, TEXT_SIZE_MIN } from "../ui/accessibility";

const COLOUR = /^#[0-9a-f]{6}$/i;

// The agent's dice settings: what this window's dice look like and sound like.
function oneOf<T extends string>(what: string, value: string | undefined, items: { id: T }[]): T | undefined {
  if (value === undefined) return undefined;
  const found = items.find((item) => item.id === value);
  if (!found) throw new Error(`No ${what} "${value}". Choose from: ${items.map((item) => item.id).join(", ")}.`);
  return found.id;
}

export function diceSettings(patch: DiceSettingsPatch) {
  // Kraken's presets, then the dice packs' sets (Documents/Maelstrom VTT/Dice).
  const sets = [...PRESETS, ...dicePacks.list().flatMap((pack) => pack.sets)];
  const found = patch.preset ? sets.find((item) => item.name.toLowerCase() === String(patch.preset).toLowerCase()) : null;
  if (patch.preset && !found) throw new Error(`No dice preset "${patch.preset}". Presets: ${sets.map((item) => item.name).join(", ")}.`);
  for (const key of ["body", "accent", "ink"] as const) if (patch[key] !== undefined && !COLOUR.test(String(patch[key]))) throw new Error(`${key} must be a colour like #9d2136.`);
  const { name: _name, ...preset } = found ?? { name: "" };
  const parts: Partial<DiceLook> = {
    ...(patch.body ? { body: patch.body } : {}),
    ...(patch.accent ? { accent: patch.accent } : {}),
    ...(patch.ink ? { ink: patch.ink } : {}),
    ...(patch.design !== undefined ? { theme: oneOf("design", patch.design, DESIGNS) } : {}),
    ...(patch.material !== undefined ? { material: oneOf("material", patch.material, MATERIALS) } : {}),
    ...(patch.font !== undefined ? { font: oneOf("font", patch.font, FONTS) } : {}),
    ...(patch.effect !== undefined ? { effect: oneOf("effect", patch.effect, EFFECTS) } : {}),
    ...(typeof patch.crit === "boolean" ? { crit: patch.crit } : {}),
    ...(typeof patch.pips === "boolean" ? { pips: patch.pips } : {}),
  };
  // A preset is the whole look: pips only where it has them.
  const look = { ...(found ? { pips: Boolean((preset as Partial<DiceLook>).pips), texture: undefined, glowTexture: undefined, dieColors: undefined, inclusion: undefined, emblem: undefined } : {}), ...preset, ...parts };
  // A character's own dice (kraken_dice_settings character): the whole look, worked out from what it has; the host keeps it on the character.
  if (patch.resolve) return { look: fullLook({ ...(patch.base ?? diceStore.settings().look), ...look }) };
  if (patch.color !== undefined && patch.color !== "" && !COLOUR.test(String(patch.color))) throw new Error("color must be a colour like #e8c46a.");
  if (patch.set !== undefined && !["mine", "npc", "damage"].includes(patch.set)) throw new Error("set is mine, npc or damage.");
  const key = patch.set === "npc" ? "npc" : patch.set === "damage" ? "damage" : "look";
  const changes = Object.keys(look).length > 0;
  diceStore.update({
    ...(typeof patch.show === "boolean" ? { show: patch.show } : {}),
    ...(typeof patch.sound === "boolean" ? { sound: patch.sound } : {}),
    ...(typeof patch.volume === "number" ? { volume: Math.min(1, Math.max(0, patch.volume)) } : {}),
    ...(patch.color !== undefined ? { color: patch.color ? String(patch.color).toLowerCase() : null } : {}),
    ...(typeof patch.turnSound === "boolean" ? { turnSound: patch.turnSound } : {}),
    ...(typeof patch.turnBanner === "boolean" ? { turnBanner: patch.turnBanner } : {}),
    ...(typeof patch.readAloud === "boolean" ? { readAloud: patch.readAloud } : {}),
    ...(typeof patch.whisperSound === "boolean" ? { whisperSound: patch.whisperSound } : {}),
    ...(typeof patch.manualDice === "boolean" ? { manualDice: patch.manualDice } : {}),
    ...(["on", "select", "off"].includes(patch.turnFocus ?? "") ? { turnFocus: patch.turnFocus } : {}),
    ...(typeof patch.tokenFloats === "boolean" ? { tokenFloats: patch.tokenFloats } : {}),
    ...(typeof patch.speechBubbles === "boolean" ? { speechBubbles: patch.speechBubbles } : {}),
    ...(typeof patch.textSize === "number" ? { textSize: Math.round(Math.min(TEXT_SIZE_MAX, Math.max(TEXT_SIZE_MIN, patch.textSize)) * 100) / 100 } : {}),
    ...(["system", "on", "off"].includes(patch.reduceMotion ?? "") ? { reduceMotion: patch.reduceMotion } : {}),
    ...(typeof patch.colorSafe === "boolean" ? { colorSafe: patch.colorSafe } : {}),
    ...(key === "look" ? { look } : patch.same ? { [key]: null } : changes ? { [key]: look } : {}),
  });
  const now = diceStore.settings();
  const nameOf = (value: DiceLook | null) =>
    value ? sets.find((item) => sameDiceLook(item, value))?.name ?? "custom" : "as my dice";
  return { ...now, preset: nameOf(now.look), npcSet: nameOf(now.npc), damageSet: nameOf(now.damage) };
}
