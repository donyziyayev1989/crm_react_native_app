// Yangi lead -> xodimlar qurilmalariga push (Expo Push API).
// `crm.notify_new_lead` triggeri chaqiradi (pg_net): POST { lead_id } + x-push-secret sarlavhasi.
// JWT yo'q (verify_jwt = false); autentifikatsiya umumiy sir bilan. Sayt va Telegram leadlari uchun bir xil.
import { createClient } from "npm:@supabase/supabase-js@2";
import { buildLeadMessages } from "../_shared/push.ts";
import { sendExpo, staffTokens } from "../_shared/expo_send.ts";

const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const crm = supabase.schema("crm");
const secret = Deno.env.get("PUSH_WEBHOOK_SECRET");

Deno.serve(async (req) => {
  if (!secret || req.headers.get("x-push-secret") !== secret) {
    return new Response("unauthorized", { status: 401 });
  }

  let leadId: string | undefined;
  try {
    leadId = (await req.json())?.lead_id;
  } catch {
    return new Response("bad_request", { status: 400 });
  }
  if (!leadId) return new Response("bad_request", { status: 400 });

  const { data: lead, error } = await crm.from("leads").select("*").eq("id", leadId).maybeSingle();
  if (error || !lead) {
    console.error("notify-lead: lead topilmadi", leadId, error);
    return new Response("not_found", { status: 404 });
  }

  // Faqat faol admin/operator qurilmalari
  let tokens: string[];
  try {
    tokens = await staffTokens(supabase);
  } catch (e) {
    console.error("notify-lead:", (e as Error).message);
    return new Response("error", { status: 500 });
  }
  if (tokens.length === 0) return new Response("no_devices", { status: 200 });

  const { sent, dead } = await sendExpo(buildLeadMessages(lead, tokens));

  if (dead.length > 0) await crm.from("push_tokens").delete().in("token", dead);
  return new Response(JSON.stringify({ sent, removed: dead.length }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
});
