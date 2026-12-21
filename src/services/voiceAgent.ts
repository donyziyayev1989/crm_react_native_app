// Ovozli yordamchi sikli: matn → voice-agent (Gemini) → functionCall → ilovada bajarish → functionResponse → ...
// Gemini kaliti faqat serverda. Tool'lar src/utils/voice_tools.ts da (o'qish + qoralama, yozish yo'q).
import { callLogAvailable, loadCalls } from "@/services/callLog";
import db, { where } from "@/services/database";
import { supabase } from "@/supabase/client";
import { runVoiceTool, type ToolContext, type VoiceAction } from "@/utils/voice_tools";

type Part = {
  text?: string;
  functionCall?: { name: string; args?: Record<string, unknown> };
  functionResponse?: { name: string; response: Record<string, unknown> };
  [k: string]: unknown; // thoughtSignature va h.k. — o'zgartirmay qaytariladi
};
export type GeminiContent = { role: "user" | "model"; parts: Part[] };

const MAX_STEPS = 6;
/** Suhbat tarixi: oxirgi shuncha content (tool chaqiruvlari bilan) */
const MAX_HISTORY = 24;

export type RefCtx = Omit<ToolContext, "listOrders" | "sumLotOrders" | "loadCalls">;

const toolContext = (ref: RefCtx): ToolContext => ({
  ...ref,
  listOrders: (f) => {
    const c = [];
    if (f.customer_id) c.push(where("customer_id", "==", f.customer_id));
    if (f.lot_id) c.push(where("lotId", "==", f.lot_id));
    if (f.state) c.push(where("state", "==", f.state));
    if (f.user_id) c.push(where("user_id", "==", f.user_id));
    return db.orders.list(...c) as any;
  },
  sumLotOrders: (lotId) => db.orders.sum("product_count", where("lotId", "==", lotId)),
  loadCalls: callLogAvailable() ? () => loadCalls() : undefined,
});

const ERRORS: Record<string, string> = {
  rate_limited: "Gemini limiti tugadi, birozdan keyin urinib ko'ring",
  gemini_not_configured: "Serverda GEMINI_API_KEY o'rnatilmagan",
  forbidden: "Ruxsat yo'q",
  unauthorized: "Qaytadan tizimga kiring",
  gemini_failed: "Gemini xatosi (server loglarini tekshiring)",
  empty_response: "Gemini bo'sh javob qaytardi",
  bad_request: "So'rov noto'g'ri",
  own_rate_limited: "Shaxsiy API kalitingiz limiti tugadi, birozdan keyin urinib ko'ring",
  own_key_invalid: "Shaxsiy API kalitingiz ishlamayapti — Profil sahifasida yangilang yoki o'chiring",
  invalid_key: "API kalit noto'g'ri yoki ishlamayapti",
  save_failed: "Kalitni saqlab bo'lmadi",
};

async function invokeAgent(body: Record<string, unknown>): Promise<any> {
  const { data, error } = await supabase.functions.invoke("voice-agent", { body });
  if (error) {
    let code = "";
    try {
      code = (await (error as any).context?.json?.())?.error ?? "";
    } catch {}
    const status = (error as any).context?.status;
    throw new Error(
      ERRORS[code] ??
        (status
          ? `Yordamchi xatosi (${status}${code ? `: ${code}` : ""})`
          : "Yordamchi bilan bog'lanib bo'lmadi (internetni tekshiring)"),
    );
  }
  return data;
}

async function callModel(contents: GeminiContent[]): Promise<GeminiContent> {
  const data = await invokeAgent({ contents });
  return { role: "model", parts: data.content.parts ?? [] };
}

/** Shaxsiy Gemini kaliti holati: masked — saqlangan kalit (maskalangan) yoki null; shared — umumiy kalit bormi */
export const getApiKeyStatus = (): Promise<{ masked: string | null; shared: boolean }> =>
  invokeAgent({ action: "key_status" });
/** Kalitni server tekshiradi va saqlaydi; noto'g'ri bo'lsa xato */
export const saveApiKey = (key: string): Promise<{ masked: string }> => invokeAgent({ action: "set_key", key });
export const clearApiKey = (): Promise<{ masked: null }> => invokeAgent({ action: "clear_key" });

export interface AgentTurn {
  reply: string;
  actions: VoiceAction[];
  history: GeminiContent[];
}

/** Bitta operator so'rovi. `history` — oldingi turn'dan qaytgan tarix (davomli suhbat uchun). */
export async function askAgent(text: string, history: GeminiContent[], ref: RefCtx): Promise<AgentTurn> {
  const ctx = toolContext(ref);
  const contents: GeminiContent[] = [...history, { role: "user", parts: [{ text }] }];
  const actions: VoiceAction[] = [];

  for (let step = 0; step < MAX_STEPS; step++) {
    const reply = await callModel(contents);
    contents.push(reply);
    const calls = reply.parts.filter((p) => p.functionCall);
    if (!calls.length) {
      const replyText = reply.parts.map((p) => p.text ?? "").join("").trim();
      return { reply: replyText, actions, history: trimHistory(contents) };
    }
    const responses: Part[] = [];
    for (const p of calls) {
      const { name, args = {} } = p.functionCall!;
      let response: Record<string, unknown>;
      try {
        const r = await runVoiceTool(name, args, ctx);
        if (__DEV__) console.log(`[voice] ${name}`, JSON.stringify(args), "→", JSON.stringify(r.response).slice(0, 400));
        response = r.response;
        if (r.action) actions.push(r.action);
      } catch (e: any) {
        response = { error: String(e?.message ?? e) };
      }
      responses.push({ functionResponse: { name, response } });
    }
    contents.push({ role: "user", parts: responses });
  }
  return { reply: "So'rov juda murakkab bo'ldi, aniqroq ayting.", actions, history: trimHistory(contents) };
}

/** Tarixni qisqartirish: user matni bilan boshlanadigan joydan kesamiz (functionResponse'dan emas). */
function trimHistory(contents: GeminiContent[]): GeminiContent[] {
  if (contents.length <= MAX_HISTORY) return contents;
  let start = contents.length - MAX_HISTORY;
  while (start < contents.length && !(contents[start].role === "user" && contents[start].parts.some((p) => p.text)))
    start++;
  return contents.slice(start);
}
