// Ovozli yordamchini ilovaning istalgan joyidan (masalan, tab bar markazidagi tugmadan) ochish.
// "open" — to'liq panel, "listen" — Gemini kabi ixcham pill, mikrofon darhol yoqiladi.
export type VoiceEvent = "open" | "listen";
type Listener = (e: VoiceEvent) => void;

let listeners: Listener[] = [];

export const voiceEvents = {
  subscribe(l: Listener) {
    listeners.push(l);
    return () => {
      listeners = listeners.filter((x) => x !== l);
    };
  },
  emit(e: VoiceEvent) {
    listeners.forEach((l) => l(e));
  },
};
