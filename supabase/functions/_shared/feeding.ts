// Jo'jalarni oziqlantirish eslatmalari mantiqi (kunlik push). Sof funksiyalar: Deno ham, Node ham ishlata oladi.
import type { ExpoMessage } from "./push.ts";

export interface FeedingLot {
  id: string;
  name: string;
  date: string;
}

export interface FeedingStep {
  id: string;
  day: number;
  title: string;
  note?: string | null;
}

export interface DueReminder {
  lotId: string;
  lotName: string;
  day: number;
  steps: FeedingStep[];
}

export type FeedingMessage = ExpoMessage<{ type: "feeding"; lotId: string }>;

const DAY_MS = 24 * 60 * 60 * 1000;
const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000; // UTC+5, yozgi vaqt yo'q

/** Toshkent vaqti bo'yicha bugungi sana: "YYYY-MM-DD" */
export function tashkentToday(now: Date): string {
  return new Date(now.getTime() + TASHKENT_OFFSET_MS).toISOString().slice(0, 10);
}

/** Sana (yoki to'liq vaqt) matnini Toshkent kalendar kuniga ("YYYY-MM-DD") aylantiradi; yaroqsiz bo'lsa null */
function toTashkentDate(value: string): string | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const t = Date.parse(value);
    return Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== value ? null : value;
  }
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : tashkentToday(new Date(t));
}

/** Partiyaning nechanchi kuni (partiya sanasi = 1-kun). Kelajakdagi partiya uchun < 1; yaroqsiz sana uchun null */
export function lotDay(lotDate: string, today: string): number | null {
  const start = toTashkentDate(lotDate);
  const now = toTashkentDate(today);
  if (!start || !now) return null;
  return Math.round((Date.parse(now) - Date.parse(start)) / DAY_MS) + 1;
}

/** Bugun eslatma kerak bo'lgan partiyalar (har partiya uchun bitta yozuv, shu kundagi qadamlar bilan) */
export function dueReminders(lots: FeedingLot[], steps: FeedingStep[], today: string): DueReminder[] {
  const out: DueReminder[] = [];
  for (const lot of lots) {
    const day = lotDay(lot.date, today);
    if (day === null || day < 1) continue;
    const due = steps.filter((s) => s.day === day);
    if (due.length > 0) out.push({ lotId: lot.id, lotName: lot.name, day, steps: due });
  }
  return out;
}

export function buildFeedingMessages(r: DueReminder, tokens: string[]): FeedingMessage[] {
  const title = `${r.lotName} partiya — ${r.day}-kun`;
  const body = `${r.lotName} partiya jo'jalariga ${r.day}-kun: ${r.steps.map((s) => s.title).join(", ")} zarur`;
  return tokens.map((to) => ({
    to,
    title,
    body,
    sound: "default",
    priority: "high",
    channelId: "leads",
    data: { type: "feeding", lotId: r.lotId },
  }));
}
