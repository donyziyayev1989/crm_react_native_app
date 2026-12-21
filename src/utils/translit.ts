/**
 * O'zbek (va rus) kirill yozuvini lotinga o'giradi. Lotin matn o'zgarmaydi.
 * Bazadagi `crm.uz_to_latin` (0024 migratsiya) bilan bir xil qoidalar.
 */
const MAP: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z", и: "i", й: "y",
  к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f",
  х: "x", ц: "ts", ч: "ch", ш: "sh", щ: "sh", ъ: "'", ы: "i", ь: "", э: "e", ю: "yu", я: "ya",
  ў: "o'", қ: "q", ғ: "g'", ҳ: "h",
};

const CYR = /[а-яёўқғҳ]/i;
const LETTER = /[a-zа-яёўқғҳ]/i;

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

export function toLatin(input: string | null | undefined): string {
  const s = String(input ?? "");
  if (!CYR.test(s)) return s;
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    const lower = ch.toLowerCase();
    let rep = MAP[lower];
    if (rep === undefined) {
      out += ch;
      continue;
    }
    // "е" so'z boshida "ye" (Елена → Yelena)
    if (lower === "е" && (i === 0 || !LETTER.test(s[i - 1]))) rep = "ye";
    out += ch !== lower ? cap(rep) : rep;
  }
  return out;
}
