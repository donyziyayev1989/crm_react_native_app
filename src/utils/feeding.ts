/** "Kun" maydoni: 1 yoki undan katta butun son, aks holda null */
export function parseFeedingDay(s: string): number | null {
  const t = s.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = parseInt(t, 10);
  return n >= 1 ? n : null;
}

/** Eslatma birinchi yuborilgan kundan (YYYY-MM-DD) bugungacha o'tgan kunlar; manfiy bo'lmaydi */
export function lateDays(firstSentOn: string, today: string): number {
  const a = Date.parse(`${firstSentOn}T00:00:00Z`);
  const b = Date.parse(`${today}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.max(0, Math.round((b - a) / 86400000));
}
