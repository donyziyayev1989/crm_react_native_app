// Expo Push yuborish yordamchilari (Supabase klienti va fetch kerak). Sof mantiq `push.ts` da qoladi.
import { chunk, deadTokens, isExpoToken } from "./push.ts";

// deno-lint-ignore no-explicit-any
type Supabase = any;

const expoUrl = () => Deno.env.get("EXPO_PUSH_URL") ?? "https://exp.host/--/api/v2/push/send";
const expoAccessToken = () => Deno.env.get("EXPO_ACCESS_TOKEN"); // ixtiyoriy (Expo "enhanced security")

/** Faol admin/operator qurilmalarining Expo tokenlari */
export async function staffTokens(supabase: Supabase): Promise<string[]> {
  return (await staffTokenRows(supabase)).map((r) => r.token);
}

/** Faol admin/operator qurilmalari: token + egasi (user_id) */
export async function staffTokenRows(supabase: Supabase): Promise<{ token: string; user_id: string }[]> {
  const { data: rows, error } = await supabase.schema("crm").from("push_tokens").select("token, user_id");
  if (error) throw new Error(`tokenlar o'qilmadi: ${error.message}`);
  const userIds = [...new Set((rows ?? []).map((r: { user_id: string }) => r.user_id))];
  if (userIds.length === 0) return [];
  const { data: staff } = await supabase
    .schema("public")
    .from("profiles")
    .select("id")
    .in("id", userIds)
    .eq("active", true)
    .in("role", ["admin", "operator"]);
  const allowed = new Set((staff ?? []).map((p: { id: string }) => p.id));
  return (rows ?? [])
    .filter((r: { user_id: string; token: string }) => allowed.has(r.user_id) && isExpoToken(r.token))
    .map((r: { token: string; user_id: string }) => ({ token: r.token, user_id: r.user_id }));
}

/** Xabarlarni Expo'ga yuboradi; `DeviceNotRegistered` tokenlarni `dead` da qaytaradi */
export async function sendExpo(messages: { to: string }[]): Promise<{ sent: number; dead: string[] }> {
  const dead: string[] = [];
  const token = expoAccessToken();
  for (const batch of chunk(messages)) {
    try {
      const res = await fetch(expoUrl(), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(batch),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) console.error("Expo xatosi", res.status, JSON.stringify(json));
      else dead.push(...deadTokens(batch, json.data ?? []));
    } catch (e) {
      console.error("Expo so'rovi", (e as Error).message);
    }
  }
  return { sent: messages.length, dead };
}
