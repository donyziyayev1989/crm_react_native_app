import { District, Region } from "../interfaces";

/**
 * Viloyat/tuman nomlari bazada har xil yozilgan (apostrof, bo'sh joy, nuqta).
 * Taqqoslash uchun hammasini bitta ko'rinishga keltiramiz.
 */
export const normalizeRegionName = (s: string | undefined | null): string =>
  (s ?? "")
    .trim()
    .toLowerCase()
    .replace(/['`‘’ʻʼ\s.]/g, "");

/**
 * regions.js dagi ID lar bilan districts.js dagi regionId lar mos kelmaydi.
 * Har bir region ID uchun bazada uchrashi mumkin bo'lgan regionId variantlari.
 */
export const REGION_ID_ALIASES: Record<string, string[]> = {
  toshkent_sh: ["Toshkent sh.", "Toshkent shahri", "toshkent_sh"],
  toshkent_v: ["Toshkent vil.", "Toshkent viloyati", "toshkent_v"],
  fargona: ["Fargona", "Farg'ona", "fargona"],
  andijon: ["Andijon", "andijon"],
  buxoro: ["Buxoro", "buxoro"],
  jizzax: ["Jizzax", "jizzax"],
  xorazm: ["Xorazm", "xorazm"],
  namangan: ["Namangan", "namangan"],
  navoiy: ["Navoiy", "navoiy"],
  qashqadaryo: ["Qashqadaryo", "qashqadaryo"],
  qoraqalpogiston: [
    "Qoraqalpog'iston Respublikasi",
    "Qoraqalpog'iston",
    "qoraqalpogiston",
  ],
  samarqand: ["Samarqand", "samarqand"],
  sirdaryo: ["Sirdaryo", "sirdaryo"],
  surxondaryo: ["Surxondaryo", "surxondaryo"],
};

/** ID yoki nom (har qanday yozuvda) bo'yicha viloyatni topish */
export function findRegion<T extends Region>(
  regions: T[],
  nameOrId: string | undefined | null,
): T | undefined {
  if (!nameOrId) return undefined;
  const byId = regions.find((r) => r.id === nameOrId);
  if (byId) return byId;
  const n = normalizeRegionName(nameOrId);
  const byName = regions.find((r) => normalizeRegionName(r.name) === n);
  if (byName) return byName;
  if (n === "toshkent") return regions.find((r) => r.id === "toshkent_sh");
  return undefined;
}

/** Viloyatga tegishli tumanlar (legacy regionId lar bilan birga) */
export function districtsOfRegion<T extends District>(
  districts: T[],
  regionId: string | null | undefined,
): T[] {
  if (!regionId) return [];
  const ids = new Set([regionId, ...(REGION_ID_ALIASES[regionId] ?? [])]);
  return districts.filter((d) => ids.has(d.regionId));
}

/** Tuman nomining bazadagi rasmiy yozuvi; topilmasa kiritilgan nom */
export function findDistrictName(
  districts: Pick<District, "name">[],
  name: string | undefined | null,
): string {
  if (!name) return "";
  const n = normalizeRegionName(name);
  return districts.find((d) => normalizeRegionName(d.name) === n)?.name ?? name;
}

/** "Samarqand viloyati", "Toshkent sh.", "Urgut tumani" → asosiy nom (normallashtirilgan) */
const stripPlaceSuffix = (s: string | undefined | null): string =>
  normalizeRegionName(
    String(s ?? "").replace(
      /\s+(viloyati|viloyat|vil\.?|respublikasi|resp\.?|tumani|tuman|t\.?)\s*$/i,
      "",
    ),
  );

/** Levenshtein masofasi (qisqa so'zlar uchun) */
function editDistance(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

/**
 * Aniq mos kelmaganda: (1) o'zbekcha qo'shimchali shakl — "urguttumanidan", "urgutlik", "samarqanddan"
 * nom bilan boshlanadi (eng uzun nom yutadi); (2) nutqni tanish xatosi — 1 harf farq (5+ harfli nomlar).
 */
function fuzzyPlace<T extends { name: string }>(items: T[], q: string): T | undefined {
  if (q.length < 3) return undefined;
  const named = items.map((x) => ({ x, n: stripPlaceSuffix(x.name) })).filter((e) => e.n.length >= 3);
  const prefix = named.filter((e) => q.startsWith(e.n)).sort((a, b) => b.n.length - a.n.length)[0];
  if (prefix) return prefix.x;
  const close = named.filter((e) => e.n.length >= 5 && editDistance(e.n, q) <= 1);
  return close.length === 1 ? close[0].x : undefined;
}

/**
 * Erkin yozilgan (ovoz/AI) viloyat va tuman nomlarini bazadagi rasmiy yozuvga keltiradi.
 * Tuman berilib viloyat berilmasa, viloyat tumandan topiladi. Topilmagani bo'sh qoladi (unknown bilan).
 */
export function resolvePlace<R extends Region & { id: string }, D extends District>(
  regions: R[],
  districts: D[],
  regionName: string | undefined | null,
  districtName: string | undefined | null,
): { region_name: string; district_name: string; unknown: ("region" | "district")[] } {
  const unknown: ("region" | "district")[] = [];
  let region: R | undefined;
  if (regionName) {
    const base = stripPlaceSuffix(regionName.replace(/\s+(shahri|shahar|sh\.?)\s*$/i, ""));
    if (base === "toshkent") {
      // "Toshkent viloyati" → viloyat; "Toshkent", "Toshkent shahri" → shahar
      region = regions.find((r) => r.id === (/vil/i.test(regionName) ? "toshkent_v" : "toshkent_sh"));
    } else {
      region =
        findRegion(regions, regionName) ??
        regions.find((r) => stripPlaceSuffix(r.name) === base || r.id === base) ??
        fuzzyPlace(regions, base);
    }
    if (!region) unknown.push("region");
  }

  let district: D | undefined;
  if (districtName) {
    const d = stripPlaceSuffix(districtName);
    const pool = region ? districtsOfRegion(districts, region.id) : districts;
    district = pool.find((x) => stripPlaceSuffix(x.name) === d) ?? fuzzyPlace(pool, d);
    if (district && !region) {
      region = regions.find((r) => districtsOfRegion([district!], r.id).length > 0);
    }
    if (!district) unknown.push("district");
  }

  return { region_name: region?.name ?? "", district_name: district?.name ?? "", unknown };
}
