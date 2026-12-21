// Qurilmadagi nutqni tanish (ASR). Dvigatel: TinyASR (github.com/dkaraush/tinyasr, GPL-3.0, uz modeli),
// native modul `modules/tinyasr` (faqat Android). Model (~35 MB) birinchi `prepare()` da yuklab olinadi.
// Modul yo'q bo'lsa (veb, eski APK) `available()` false — VoiceAssistant matn rejimida ishlaydi.
import { PermissionsAndroid, Platform } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";

export interface Asr {
  /** Dvigatel mavjudmi (native modul ulangan) */
  available(): Promise<boolean>;
  /** Model yuklanmagan bo'lsa yuklab oladi (progress 0..1) */
  prepare(onProgress?: (p: number) => void): Promise<void>;
  start(onPartial?: (text: string) => void, contextWords?: string): Promise<void>;
  /** Yozishni to'xtatib, yakuniy matnni qaytaradi */
  stop(): Promise<string>;
}

type Sub = { remove(): void };
const native: any = Platform.OS === "android" ? requireOptionalNativeModule("TinyAsr") : null;

let partialSub: Sub | null = null;

async function ensureMicPermission() {
  const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO, {
    title: "Mikrofon",
    message: "Ovozli buyruqlar uchun mikrofonga ruxsat bering",
    buttonPositive: "Ruxsat berish",
  });
  if (res !== PermissionsAndroid.RESULTS.GRANTED) throw new Error("Mikrofon ruxsati berilmadi");
}

const tinyAsr: Asr = {
  available: async () => !!native,
  prepare: async (onProgress) => {
    if (!native) throw new Error("TinyASR moduli o'rnatilmagan");
    const sub: Sub | null = onProgress
      ? native.addListener("onProgress", (e: { progress: number }) => onProgress(e.progress))
      : null;
    try {
      await native.prepare();
    } finally {
      sub?.remove();
    }
  },
  start: async (onPartial, contextWords) => {
    if (!native) throw new Error("TinyASR moduli o'rnatilmagan");
    await ensureMicPermission();
    partialSub?.remove();
    partialSub = onPartial ? native.addListener("onPartial", (e: { text: string }) => onPartial(e.text)) : null;
    await native.start(contextWords ?? null);
  },
  stop: async () => {
    if (!native) return "";
    try {
      return String(await native.stop());
    } finally {
      partialSub?.remove();
      partialSub = null;
    }
  },
};

export const asr: Asr = tinyAsr;
