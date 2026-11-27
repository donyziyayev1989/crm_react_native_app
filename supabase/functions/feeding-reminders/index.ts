// Kunlik jo'ja oziqlantirish eslatmalari -> push (Expo Push API).
// `crm.run_feeding_reminders` (pg_cron + pg_net, har soatda) chaqiradi: POST + x-push-secret sarlavhasi. JWT yo'q (verify_jwt = false).
// Har partiya o'z sozlamasi (`crm.lot_feeding`) bo'yicha ishlaydi: shablon (yo'q — standart), eslatma soati
// (yo'q — `crm.settings.feeding_notify_hour`, Toshkent vaqti) va javobgar shaxs (yo'q — barcha xodimlar).
// Bajarilmagan kechikkan qadamlar har kuni qayta eslatiladi.
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  buildDigestMessages,
  type DigestItem,
  dueReminders,
  type FeedingStep,
  isSoldOut,
  type LotFeedingConfig,
  lotDay,
  parseNotifyHour,
  type ResolvedLotFeeding,
  resolveLotFeeding,
  tashkentHour,
  tashkentToday,
  tokensFor,
} from "../_shared/feeding.ts";
import { sendExpo, staffTokenRows } from "../_shared/expo_send.ts";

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

type StepRow = FeedingStep & { template_id: string };

Deno.serve(async (req) => {
  if (!secret || req.headers.get("x-push-secret") !== secret) {
    return new Response("unauthorized", { status: 401 });
  }

  const now = new Date();
  const hourNow = tashkentHour(now);
  const today = tashkentToday(now);

  const [hourRes, lotsRes, stepsRes, tplRes, cfgRes] = await Promise.all([
    crm.from("settings").select("text").eq("id", "feeding_notify_hour").maybeSingle(),
    supabase.schema("public").from("lots").select("id, name, date, product_count, lost_products"),
    crm.from("feeding_steps").select("id, day, title, note, template_id"),
    crm.from("feeding_templates").select("id, is_default"),
    crm.from("lot_feeding").select("id, template_id, responsible_id, notify_hour"),
  ]);
  if (hourRes.error) console.error("feeding_notify_hour read failed:", hourRes.error);
  if (lotsRes.error || stepsRes.error || tplRes.error || cfgRes.error) {
    console.error("feeding-reminders: o'qish xatosi", lotsRes.error, stepsRes.error, tplRes.error, cfgRes.error);
    return new Response("error", { status: 500 });
  }
  const globalHour = parseNotifyHour(hourRes.data?.text);
  const templates = (tplRes.data ?? []) as { id: string; is_default: boolean }[];
  const templateIds = new Set(templates.map((t) => t.id));
  const defaultTemplateId = templates.find((t) => t.is_default)?.id ?? null;
  const cfgById = new Map(((cfgRes.data ?? []) as LotFeedingConfig[]).map((c) => [String(c.id), c]));
  const steps = (stepsRes.data ?? []) as StepRow[];
  const stepsById = new Map(steps.map((s) => [s.id, s]));

  // Shu soatda eslatiladigan partiyalar
  const resolved = new Map<string, ResolvedLotFeeding>();
  const candidates = ((lotsRes.data ?? []) as LotRow[]).filter((l) => {
    const r = resolveLotFeeding(cfgById.get(String(l.id)), defaultTemplateId, globalHour, templateIds);
    if (r.hour !== hourNow || !r.templateId) return false;
    resolved.set(String(l.id), r);
    return true;
  });
  if (candidates.length === 0) return json({ skipped: "hour" });

  // To'liq sotilgan partiyalar tashlab ketiladi
  const sums = await Promise.all(
    candidates.map(async (l) => {
      const { data, error } = await crm.rpc("sum_orders_product_count", { p_lot_id: String(l.id) });
      if (error) console.error("feeding-reminders: sotilgan soni xatosi", l.id, error);
      return error ? 0 : Number(data ?? 0) || 0;
    }),
  );
  const lots = candidates
    .filter((l, i) => !isSoldOut(l, sums[i]))
    .map((l) => ({ id: String(l.id), name: l.name, date: l.date }));
  const lotsById = new Map(lots.map((l) => [l.id, l]));
  const templateOf = (lotId: string) => resolved.get(lotId)!.templateId;

  const due = lots.flatMap((l) =>
    dueReminders([l], steps.filter((s) => s.template_id === templateOf(l.id)), today)
  );

  // Kechikkan, bajarilmagan, bugun yuborilmagan va partiyaning joriy shablonidagi qadamlar
  const { data: pendingRows, error: pendErr } = await crm
    .from("feeding_reminder_log")
    .select("lot_id, step_id")
    .is("done_at", null)
    .lt("last_sent_on", today);
  if (pendErr) {
    console.error("feeding-reminders: jurnal o'qish xatosi", pendErr);
    return new Response("error", { status: 500 });
  }
  const pending = ((pendingRows ?? []) as { lot_id: string; step_id: string }[]).filter(
    (r) => lotsById.has(r.lot_id) && stepsById.get(r.step_id)?.template_id === templateOf(r.lot_id),
  );

  if (due.length === 0 && pending.length === 0) return json({ due: 0, pending: 0, sent: 0, removed: 0 });

  let tokenRows: { token: string; user_id: string }[];
  try {
    tokenRows = await staffTokenRows(supabase);
  } catch (e) {
    console.error("feeding-reminders:", (e as Error).message);
    return new Response("error", { status: 500 });
  }
  if (tokenRows.length === 0) {
    return json({ due: due.length, pending: pending.length, sent: 0, removed: 0, note: "no_devices" });
  }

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
  for (const r of pending) {
    const lot = lotsById.get(r.lot_id)!;
    const step = stepsById.get(r.step_id)!;
    const late = Math.max(0, (lotDay(lot.date, today) ?? step.day) - step.day);
    add(r.lot_id, r.step_id, { day: step.day, title: step.title, lateDays: late });
    pendingByLot.set(r.lot_id, [...(pendingByLot.get(r.lot_id) ?? []), r.step_id]);
  }

  let sent = 0;
  const dead: string[] = [];
  const noDevice: string[] = [];
  for (const [lotId, items] of digests) {
    if (items.size === 0) continue;
    const tokens = tokensFor(tokenRows, resolved.get(lotId)!.responsibleId);
    if (tokens.length === 0) {
      noDevice.push(lotId); // javobgarning qurilmasi yo'q: jurnal yangilanmaydi, ertaga qayta urinadi
      continue;
    }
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
  if (noDevice.length > 0) console.warn("feeding-reminders: javobgar qurilmasi yo'q", noDevice);

  const removedTokens = [...new Set(dead)];
  if (removedTokens.length > 0) await crm.from("push_tokens").delete().in("token", removedTokens);
  return json({ due: due.length, pending: pending.length, sent, removed: removedTokens.length, no_device: noDevice.length });
});
