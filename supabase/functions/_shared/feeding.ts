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

/** Toshkent vaqti bo'yicha joriy soat (0..23) */
export function tashkentHour(now: Date): number {
  return new Date(now.getTime() + TASHKENT_OFFSET_MS).getUTCHours();
}

/** Eslatma soati sozlamasi: 0..23 butun son matni, aks holda 8 */
export function parseNotifyHour(text: unknown): number {
  if (typeof text !== "string" || !/^\d{1,2}$/.test(text.trim())) return 8;
  const n = Number(text.trim());
  return n >= 0 && n <= 23 ? n : 8;
}

/** Partiya to'liq sotilganmi: sotilgan (buyurtmalar yig'indisi) >= jo'jalar soni - yo'qolgani. Soni 0/yo'q bo'lsa false */
export function isSoldOut(
  lot: { product_count?: number | null; lost_products?: number | null },
  ordersSum: number,
): boolean {
  const count = lot.product_count ?? 0;
  if (count <= 0) return false;
  return ordersSum >= count - (lot.lost_products ?? 0);
}

export interface DigestItem {
  day: number;
  title: string;
  lateDays: number;
}

/** Bir partiya uchun bitta jamlangan push (kechikkan va bugungi vazifalar kun bo'yicha tartiblangan) */
export function buildDigestMessages(
  d: { lotId: string; lotName: string; items: DigestItem[] },
  tokens: string[],
): FeedingMessage[] {
  const items = [...d.items].sort((a, b) => a.day - b.day);
  const title = `${d.lotName} partiya — boqish vazifalari`;
  const body =
    `${d.lotName} partiya jo'jalariga: ` +
    items.map((i) => `${i.day}-kun ${i.title}` + (i.lateDays > 0 ? ` (${i.lateDays} kun kechikdi)` : "")).join(", ");
  return tokens.map((to) => ({
    to,
    title,
    body,
    sound: "default",
    priority: "high",
    channelId: "leads",
    data: { type: "feeding", lotId: d.lotId },
  }));
}

export interface LotFeedingConfig {
  id: string; // lot id
  template_id?: string | null;
  responsible_id?: string | null;
  notify_hour?: number | null;
}

export interface ResolvedLotFeeding {
  templateId: string | null;
  responsibleId: string | null;
  hour: number;
}

/** Partiya sozlamasi: shablon (yo'q bo'lsa standart), javobgar (yo'q — hammaga), soat (yo'q — umumiy) */
export function resolveLotFeeding(
  cfg: LotFeedingConfig | undefined,
  defaultTemplateId: string | null,
  globalHour: number,
  templateIds: Set<string>,
): ResolvedLotFeeding {
  const tpl = cfg?.template_id && templateIds.has(cfg.template_id) ? cfg.template_id : defaultTemplateId;
  const h = cfg?.notify_hour;
  return {
    templateId: tpl,
    responsibleId: cfg?.responsible_id || null,
    hour: typeof h === "number" && h >= 0 && h <= 23 ? h : globalHour,
  };
}

/** Javobgar bo'lsa faqat uning qurilmalari, aks holda barcha xodimlar */
export function tokensFor(rows: { token: string; user_id: string }[], responsibleId: string | null): string[] {
  return rows.filter((r) => !responsibleId || r.user_id === responsibleId).map((r) => r.token);
}
