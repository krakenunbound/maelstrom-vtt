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

// Start a whisper (a portrait's Whisper): the chat's line becomes "/w Name " with the caret after it.
export const CHAT_DRAFT = "kraken-chat-draft";
export function startWhisper(name: string) {
  window.dispatchEvent(new CustomEvent(CHAT_DRAFT, { detail: `/w ${name} ` }));
}
