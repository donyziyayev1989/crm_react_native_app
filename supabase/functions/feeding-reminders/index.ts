// Kunlik jo'ja oziqlantirish eslatmalari -> xodimlar qurilmalariga push (Expo Push API).
// `crm.run_feeding_reminders` (pg_cron + pg_net) chaqiradi: POST + x-push-secret sarlavhasi. JWT yo'q (verify_jwt = false).
import { createClient } from "npm:@supabase/supabase-js@2";
import { buildFeedingMessages, dueReminders, tashkentToday } from "../_shared/feeding.ts";
import { sendExpo, staffTokens } from "../_shared/expo_send.ts";

const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const crm = supabase.schema("crm");
const secret = Deno.env.get("PUSH_WEBHOOK_SECRET");

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (!secret || req.headers.get("x-push-secret") !== secret) {
    return new Response("unauthorized", { status: 401 });
  }

  const today = tashkentToday(new Date());

  const { data: lots, error: lotsErr } = await supabase.schema("public").from("lots").select("id, name, date");
  const { data: steps, error: stepsErr } = await crm.from("feeding_steps").select("id, day, title, note");
  if (lotsErr || stepsErr) {
    console.error("feeding-reminders: o'qish xatosi", lotsErr, stepsErr);
    return new Response("error", { status: 500 });
  }

  const due = dueReminders(
    (lots ?? []).map((l: { id: unknown; name: string; date: string }) => ({
      id: String(l.id),
      name: l.name,
      date: l.date,
    })),
    steps ?? [],
    today,
  );
  if (due.length === 0) return json({ due: 0, sent: 0, removed: 0 });

  let tokens: string[];
  try {
    tokens = await staffTokens(supabase);
  } catch (e) {
    console.error("feeding-reminders:", (e as Error).message);
    return new Response("error", { status: 500 });
  }
  if (tokens.length === 0) return json({ due: due.length, sent: 0, removed: 0, note: "no_devices" });

  let sent = 0;
  const dead: string[] = [];
  for (const reminder of due) {
    // Faqat yangi yozilgan (lot, qadam) juftliklari yuboriladi: qayta chaqiruvda takrorlanmaydi
    const { data: fresh, error } = await crm
      .from("feeding_reminder_log")
      .upsert(
        reminder.steps.map((s) => ({ lot_id: reminder.lotId, step_id: s.id, sent_on: today })),
        { onConflict: "lot_id,step_id", ignoreDuplicates: true },
      )
      .select("step_id");
    if (error) {
      console.error("feeding-reminders: jurnal xatosi", reminder.lotId, error);
      continue;
    }
    const freshIds = new Set((fresh ?? []).map((r: { step_id: string }) => r.step_id));
    const newSteps = reminder.steps.filter((s) => freshIds.has(s.id));
    if (newSteps.length === 0) continue;

    const res = await sendExpo(buildFeedingMessages({ ...reminder, steps: newSteps }, tokens));
    sent += res.sent;
    dead.push(...res.dead);
  }

  const removedTokens = [...new Set(dead)];
  if (removedTokens.length > 0) await crm.from("push_tokens").delete().in("token", removedTokens);
  return json({ due: due.length, sent, removed: removedTokens.length });
});
