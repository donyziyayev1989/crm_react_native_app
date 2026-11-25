// Kunlik jo'ja oziqlantirish eslatmalari -> xodimlar qurilmalariga push (Expo Push API).
// `crm.run_feeding_reminders` (pg_cron + pg_net, har soatda) chaqiradi: POST + x-push-secret sarlavhasi. JWT yo'q (verify_jwt = false).
// Funksiya faqat `crm.settings.feeding_notify_hour` (Toshkent vaqti) soatida ishlaydi; bajarilmagan kechikkan qadamlar har kuni qayta eslatiladi.
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  buildDigestMessages,
  type DigestItem,
  dueReminders,
  isSoldOut,
  lotDay,
  parseNotifyHour,
  tashkentHour,
  tashkentToday,
} from "../_shared/feeding.ts";
import { sendExpo, staffTokens } from "../_shared/expo_send.ts";

const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const crm = supabase.schema("crm");
const secret = Deno.env.get("PUSH_WEBHOOK_SECRET");

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

interface LotRow {
  id: unknown;
  name: string;
  date: string;
  product_count: number | null;
  lost_products: number | null;
}

Deno.serve(async (req) => {
  if (!secret || req.headers.get("x-push-secret") !== secret) {
    return new Response("unauthorized", { status: 401 });
  }

  const now = new Date();
  const { data: hourRow, error: hourErr } = await crm.from("settings").select("text").eq("id", "feeding_notify_hour").maybeSingle();
  if (hourErr) console.error("feeding_notify_hour read failed:", hourErr);
  if (tashkentHour(now) !== parseNotifyHour(hourRow?.text)) return json({ skipped: "hour" });

  const today = tashkentToday(now);

  const { data: lotRows, error: lotsErr } = await supabase
    .schema("public")
    .from("lots")
    .select("id, name, date, product_count, lost_products");
  const { data: steps, error: stepsErr } = await crm.from("feeding_steps").select("id, day, title, note");
  if (lotsErr || stepsErr) {
    console.error("feeding-reminders: o'qish xatosi", lotsErr, stepsErr);
    return new Response("error", { status: 500 });
  }

  // To'liq sotilgan partiyalar tashlab ketiladi
  const all = (lotRows ?? []) as LotRow[];
  const sums = await Promise.all(
    all.map(async (l) => {
      const { data, error } = await crm.rpc("sum_orders_product_count", { p_lot_id: String(l.id) });
      if (error) console.error("feeding-reminders: sotilgan soni xatosi", l.id, error);
      return error ? 0 : Number(data ?? 0) || 0;
    }),
  );
  const lots = all.filter((l, i) => !isSoldOut(l, sums[i])).map((l) => ({
    id: String(l.id),
    name: l.name,
    date: l.date,
  }));
  const lotsById = new Map(lots.map((l) => [l.id, l]));
  const stepsById = new Map((steps ?? []).map((s: { id: string; day: number; title: string }) => [s.id, s]));

  const due = dueReminders(lots, steps ?? [], today);

  // Kechikkan, hali bajarilmagan va bugun yuborilmagan qadamlar
  const { data: pendingRows, error: pendErr } = await crm
    .from("feeding_reminder_log")
    .select("lot_id, step_id")
    .is("done_at", null)
    .lt("last_sent_on", today);
  if (pendErr) {
    console.error("feeding-reminders: jurnal o'qish xatosi", pendErr);
    return new Response("error", { status: 500 });
  }
  const pending = (pendingRows ?? []).filter(
    (r: { lot_id: string; step_id: string }) => lotsById.has(r.lot_id) && stepsById.has(r.step_id),
  );

  if (due.length === 0 && pending.length === 0) return json({ due: 0, pending: 0, sent: 0, removed: 0 });

  let tokens: string[];
  try {
    tokens = await staffTokens(supabase);
  } catch (e) {
    console.error("feeding-reminders:", (e as Error).message);
    return new Response("error", { status: 500 });
  }
  if (tokens.length === 0) return json({ due: due.length, pending: pending.length, sent: 0, removed: 0, note: "no_devices" });

  // lotId -> jamlanma elementlari (qadam id bo'yicha takrorsiz)
  const digests = new Map<string, Map<string, DigestItem>>();
  const add = (lotId: string, stepId: string, item: DigestItem) => {
    const m = digests.get(lotId) ?? new Map<string, DigestItem>();
    if (!m.has(stepId)) m.set(stepId, item);
    digests.set(lotId, m);
  };

  for (const reminder of due) {
    // Faqat yangi yozilgan (lot, qadam) juftliklari: jurnal yuborishdan oldin yoziladi, qayta chaqiruvda takrorlanmaydi
    const { data: fresh, error } = await crm
      .from("feeding_reminder_log")
      .upsert(
        reminder.steps.map((s) => ({ lot_id: reminder.lotId, step_id: s.id, first_sent_on: today, last_sent_on: today })),
        { onConflict: "lot_id,step_id", ignoreDuplicates: true },
      )
      .select("step_id");
    if (error) {
      console.error("feeding-reminders: jurnal xatosi", reminder.lotId, error);
      continue;
    }
    const freshIds = new Set((fresh ?? []).map((r: { step_id: string }) => r.step_id));
    for (const s of reminder.steps) {
      if (freshIds.has(s.id)) add(reminder.lotId, s.id, { day: s.day, title: s.title, lateDays: 0 });
    }
  }

  const pendingByLot = new Map<string, string[]>();
  for (const r of pending as { lot_id: string; step_id: string }[]) {
    const lot = lotsById.get(r.lot_id)!;
    const step = stepsById.get(r.step_id)!;
    const late = Math.max(0, (lotDay(lot.date, today) ?? step.day) - step.day);
    add(r.lot_id, r.step_id, { day: step.day, title: step.title, lateDays: late });
    pendingByLot.set(r.lot_id, [...(pendingByLot.get(r.lot_id) ?? []), r.step_id]);
  }

  let sent = 0;
  const dead: string[] = [];
  for (const [lotId, items] of digests) {
    if (items.size === 0) continue;
    const res = await sendExpo(buildDigestMessages({ lotId, lotName: lotsById.get(lotId)!.name, items: [...items.values()] }, tokens));
    sent += res.sent;
    dead.push(...res.dead);
    const stepIds = pendingByLot.get(lotId);
    if (stepIds && stepIds.length > 0) {
      const { error } = await crm
        .from("feeding_reminder_log")
        .update({ last_sent_on: today })
        .eq("lot_id", lotId)
        .in("step_id", stepIds);
      if (error) console.error("feeding-reminders: last_sent_on xatosi", lotId, error);
    }
  }

  const removedTokens = [...new Set(dead)];
  if (removedTokens.length > 0) await crm.from("push_tokens").delete().in("token", removedTokens);
  return json({ due: due.length, pending: pending.length, sent, removed: removedTokens.length });
});
