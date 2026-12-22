// Ovozli yordamchi: Gemini proksi. Kalit (GEMINI_API_KEY) faqat shu yerda turadi.
// POST { contents } + Authorization: Bearer <foydalanuvchi JWT>. Faqat faol admin/operator.
// Javob: { content } — Gemini nomzodining content'i (matn va/yoki functionCall). Tool'larni ilova bajaradi
// va natijani functionResponse sifatida keyingi so'rovda qaytaradi.
import { createClient } from "npm:@supabase/supabase-js@2";
import { buildSystemPrompt, isValidContents, VOICE_TOOLS } from "../_shared/voice_tools.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const apiKey = Deno.env.get("GEMINI_API_KEY");
// Limit tugasa (429) yoki model topilmasa/vaqtincha ishlamasa (404/5xx) keyingisiga o'tiladi.
// Har bir modelning limiti alohida. GEMINI_MODELS="a,b,c" (yoki eski GEMINI_MODEL — bitta).
// gemini-2.5-* yangi foydalanuvchilarga berilmaydi (404) va prepaid billing talab qilishi mumkin:
// secrets'da qolib ketgan bo'lsa ham ishlatilmaydi.
const DEFAULT_MODELS = ["gemini-3.5-flash-lite", "gemini-3.5-flash"];
const configured = (Deno.env.get("GEMINI_MODELS") ?? Deno.env.get("GEMINI_MODEL") ?? "")
  .split(",")
  .map((m) => m.trim())
  .filter((m) => m && !m.startsWith("gemini-2."));
const models = configured.length ? configured : DEFAULT_MODELS;
const model = models[0];
const shouldFallback = (status: number) => status === 429 || status === 404 || status >= 500;

async function ownKey(userId: string): Promise<string | null> {
  const { data } = await admin.schema("crm").from("user_api_keys").select("gemini_key").eq("user_id", userId).maybeSingle();
  return data?.gemini_key ?? null;
}
const maskKey = (k: string) => `${k.slice(0, 4)}…${k.slice(-4)}`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt) return json({ error: "unauthorized" }, 401);
  const { data: userData, error: userErr } = await admin.auth.getUser(jwt);
  if (userErr || !userData.user) return json({ error: "unauthorized" }, 401);
  const { data: profile } = await admin
    .from("profiles")
    .select("role, active")
    .eq("id", userData.user.id)
    .maybeSingle();
  if (!profile || !profile.active || !["admin", "operator"].includes(profile.role)) {
    return json({ error: "forbidden" }, 403);
  }

  let body: { contents?: unknown; action?: string; key?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const userId = userData.user.id;

  // ─── Shaxsiy kalit boshqaruvi ───────────────────────────────────────────
  if (body.action === "key_status") {
    const own = await ownKey(userId);
    return json({ masked: own ? maskKey(own) : null, shared: !!apiKey });
  }
  if (body.action === "clear_key") {
    const { error } = await admin.schema("crm").from("user_api_keys").delete().eq("user_id", userId);
    return error ? json({ error: "save_failed" }, 500) : json({ masked: null });
  }
  if (body.action === "set_key") {
    const key = typeof body.key === "string" ? body.key.trim() : "";
    if (!/^[A-Za-z0-9_.\-]{20,200}$/.test(key)) return json({ error: "invalid_key" }, 400);
    const test = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}`, {
      headers: { "x-goog-api-key": key },
    });
    if (!test.ok) {
      console.error("Key test:", test.status, await test.text());
      return json({ error: test.status === 429 ? "rate_limited" : "invalid_key" }, 400);
    }
    const { error } = await admin
      .schema("crm")
      .from("user_api_keys")
      .upsert({ user_id: userId, gemini_key: key, updated_at: new Date().toISOString() });
    return error ? json({ error: "save_failed" }, 500) : json({ masked: maskKey(key) });
  }

  if (!isValidContents(body.contents) || JSON.stringify(body.contents).length > 60_000) {
    return json({ error: "bad_request" }, 400);
  }
  const own = await ownKey(userId);
  const key = own ?? apiKey;
  if (!key) return json({ error: "gemini_not_configured" }, 500);

  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Tashkent" });
  const payload = JSON.stringify({
    systemInstruction: { parts: [{ text: buildSystemPrompt(today) }] },
    contents: body.contents,
    tools: [{ functionDeclarations: VOICE_TOOLS }],
    generationConfig: { temperature: 0.2 },
  });
  let res: Response | null = null;
  for (const m of models) {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: payload,
    });
    if (res.ok) break;
    console.error(`Gemini error (${m}):`, res.status, await res.text());
    if (!shouldFallback(res.status)) break;
  }
  if (!res!.ok) {
    const status = res!.status;
    if (status === 429) return json({ error: own ? "own_rate_limited" : "rate_limited" }, 502);
    if (own && (status === 400 || status === 401 || status === 403)) {
      return json({ error: "own_key_invalid" }, 502);
    }
    return json({ error: "gemini_failed" }, 502);
  }
  const data = await res!.json();
  const content = data?.candidates?.[0]?.content;
  if (!content?.parts) return json({ error: "empty_response" }, 502);
  return json({ content });
});
