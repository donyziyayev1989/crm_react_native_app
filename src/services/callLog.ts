// Telefondagi qo'ng'iroqlar tarixi (faqat Android, react-native-call-log). Expo Go / vebda mavjud emas.
import { PermissionsAndroid, Platform } from "react-native";
import type { CallEntry, CallType } from "@/utils/voice_tools";

let CallLogs: any = null;
if (Platform.OS === "android") {
  try {
    const m = require("react-native-call-log");
    CallLogs = m?.default ?? m;
  } catch {
    CallLogs = null;
  }
}

export const callLogAvailable = () => !!CallLogs;

const TYPES: Record<string, CallType> = { INCOMING: "incoming", OUTGOING: "outgoing", MISSED: "missed" };

/** READ_CALL_LOG ruxsatini so'raydi va oxirgi `limit` ta qo'ng'iroqni qaytaradi (yangilari birinchi). */
export async function loadCalls(limit = 200): Promise<CallEntry[]> {
  if (!CallLogs) throw new Error("Qo'ng'iroqlar tarixi bu qurilmada mavjud emas");
  const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_CALL_LOG, {
    title: "Qo'ng'iroqlar tarixi",
    message: "Qo'ng'iroq qilgan raqamlarni topish uchun ruxsat bering.",
    buttonPositive: "Ruxsat berish",
  });
  if (res !== PermissionsAndroid.RESULTS.GRANTED) throw new Error("Qo'ng'iroqlar tarixiga ruxsat berilmadi");
  const raw: any[] = (await CallLogs.load(limit)) ?? [];
  return raw
    .map((c) => ({
      phone: String(c.phoneNumber ?? ""),
      contact: String(c.name ?? ""),
      type: TYPES[String(c.type ?? "").toUpperCase()] ?? "other",
      timestamp: Number(c.timestamp) || 0,
      duration: Number(c.duration) || 0,
    }))
    .filter((c) => c.phone);
}
