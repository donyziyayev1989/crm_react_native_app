/** Push `data` dan ochiladigan ekran (server: supabase/functions/_shared/push.ts). Noma'lum bo'lsa null. */
export function notificationRoute(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const d = data as { type?: unknown; leadId?: unknown; lotId?: unknown };
  if (d.type === "lead" && typeof d.leadId === "string" && /^[\w-]+$/.test(d.leadId)) {
    return `/(tabs)/leads/${d.leadId}`;
  }
  if (d.type === "feeding" && typeof d.lotId === "string" && /^[\w-]+$/.test(d.lotId)) {
    return `/(tabs)/lots/${d.lotId}`;
  }
  return null;
}
