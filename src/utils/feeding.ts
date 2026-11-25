/** "Kun" maydoni: 1 yoki undan katta butun son, aks holda null */
export function parseFeedingDay(s: string): number | null {
  const t = s.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = parseInt(t, 10);
  return n >= 1 ? n : null;
}
