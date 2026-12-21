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
const model = Deno.env.get("GEMINI_MODEL") ?? "gemini-3.5-flash-lite";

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

  let body: { contents?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  if (!isValidContents(body.contents) || JSON.stringify(body.contents).length > 60_000) {
    return json({ error: "bad_request" }, 400);
  }
  if (!apiKey) return json({ error: "gemini_not_configured" }, 500);

  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Tashkent" });
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: buildSystemPrompt(today) }] },
        contents: body.contents,
        tools: [{ functionDeclarations: VOICE_TOOLS }],
        generationConfig: { temperature: 0.2 },
      }),
    },
  );
  if (!res.ok) {
    console.error("Gemini error:", res.status, await res.text());
    return json({ error: res.status === 429 ? "rate_limited" : "gemini_failed" }, 502);
  }
  const data = await res.json();
  const content = data?.candidates?.[0]?.content;
  if (!content?.parts) return json({ error: "empty_response" }, 502);
  return json({ content });
});
