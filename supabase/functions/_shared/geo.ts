// Koordinatalardan viloyat/tuman aniqlash (OSM Nominatim, zaxira: oflayn tuman markazlari) va O'zbekiston viloyat nomlarini normallashtirish.
import { DISTRICT_CENTERS } from "./districts_geo.ts";

// Sof mantiq: Deno ham, Node ham ishlata oladi (fetch injeksiya qilinadi).

export interface NominatimAddress {
  state?: string;
  province?: string;
  region?: string;
  city?: string;
  town?: string;
  county?: string;
  municipality?: string;
  city_district?: string;
  district?: string;
  village?: string;
  suburb?: string;
  "ISO3166-2-lvl4"?: string;
  "ISO3166-2-lvl3"?: string;
}

export interface AddressDetails {
  region: string;
  district: string;
}

export const UNKNOWN_REGION = "Noma'lum viloyat";
export const UNKNOWN_DISTRICT = "Noma'lum tuman";

const ISO_REGIONS: Record<string, string> = {
  "UZ-TK": "Toshkent shahri",
  "UZ-TO": "Toshkent viloyati",
  "UZ-AN": "Andijon",
  "UZ-BU": "Buxoro",
  "UZ-FA": "Farg'ona",
  "UZ-JI": "Jizzax",
  "UZ-XO": "Xorazm",
  "UZ-NG": "Namangan",
  "UZ-NW": "Navoiy",
  "UZ-QA": "Qashqadaryo",
  "UZ-QR": "Qoraqalpog'iston Respublikasi",
  "UZ-SA": "Samarqand",
  "UZ-SI": "Sirdaryo",
  "UZ-SU": "Surxondaryo",
};

// Toshkent shahri tumanlari: Nominatim shahar ichida ko'pincha `state` bermaydi.
const TASHKENT_CITY_DISTRICTS = [
  "bektemir", "chilonzor", "mirobod", "mirzo ulug'bek", "olmazor", "sergeli", "shayxontohur",
  "uchtepa", "yakkasaroy", "yashnobod", "yunusobod", "yangihayot",
];

/** ʻ ’ ` ‘ va h.k. apostroflarni oddiy ' ga keltiradi, kichik harf. */
const norm = (s: string) => s.replace(/[ʻʼ’‘`´]/g, "'").toLowerCase();

function regionFromName(name: string, address: NominatimAddress): string | null {
  const r = norm(name);
  if (r.includes("toshkent") || r.includes("tashkent")) {
    if (r.includes("viloyat") || r.includes("region") || r.includes("oblast")) return "Toshkent viloyati";
    return address.city && norm(address.city).includes("toshkent") || !address.county
      ? "Toshkent shahri"
      : "Toshkent viloyati";
  }
  if (r.includes("andijon") || r.includes("andijan")) return "Andijon";
  if (r.includes("buxoro") || r.includes("bukhara")) return "Buxoro";
  if (r.includes("farg'ona") || r.includes("fargona") || r.includes("fergana")) return "Farg'ona";
  if (r.includes("jizzax") || r.includes("jizzakh")) return "Jizzax";
  if (r.includes("xorazm") || r.includes("khorezm") || r.includes("xorezm")) return "Xorazm";
  if (r.includes("namangan")) return "Namangan";
  if (r.includes("navoiy") || r.includes("navoi")) return "Navoiy";
  if (r.includes("qashqadaryo") || r.includes("kashkadarya")) return "Qashqadaryo";
  if (r.includes("qoraqalpog") || r.includes("karakalpak")) return "Qoraqalpog'iston Respublikasi";
  if (r.includes("samarqand") || r.includes("samarkand")) return "Samarqand";
  if (r.includes("sirdaryo") || r.includes("syrdarya")) return "Sirdaryo";
  if (r.includes("surxondaryo") || r.includes("surkhandarya")) return "Surxondaryo";
  return null;
}

/** Nominatim manzilidan CRM uchun viloyat va tuman nomi. */
export function normalizeAddress(address: NominatimAddress): AddressDetails {
  const rawDistrict =
    address.county ||
    address.city_district ||
    address.district ||
    address.town ||
    address.city ||
    address.village ||
    address.suburb ||
    "";
  const district = rawDistrict
    .replace(/\s+(tumani|tuman|district|hokimiyati)\b/gi, "")
    .replace(/[ʻʼ’‘`´]/g, "'")
    .trim() || UNKNOWN_DISTRICT;

  const iso = address["ISO3166-2-lvl4"] || address["ISO3166-2-lvl3"];
  let region: string | null = iso ? ISO_REGIONS[iso.toUpperCase()] ?? null : null;

  if (!region) {
    for (const name of [address.state, address.province, address.region]) {
      if (name && (region = regionFromName(name, address))) break;
    }
  }
  if (!region) {
    const d = norm(district);
    if (TASHKENT_CITY_DISTRICTS.some((t) => d.startsWith(t))) region = "Toshkent shahri";
  }
  if (!region) {
    for (const name of [address.city, address.town, address.county, address.municipality]) {
      if (name && (region = regionFromName(name, address))) break;
    }
  }

  return { region: region ?? (address.state || UNKNOWN_REGION), district };
}

const USER_AGENT = "KurkaUzBot/1.0 (+https://kurka.uz; telegram lead bot)";
const TIMEOUT_MS = 5000;

async function fetchJson(fetchImpl: typeof fetch, url: URL): Promise<any> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, {
      headers: { "User-Agent": USER_AGENT, "Accept-Language": "uz", Referer: "https://kurka.uz" },
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`${url.host} ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function viaNominatim(lat: number, lng: number, fetchImpl: typeof fetch, baseUrl: string) {
  const url = new URL(`${baseUrl}/reverse`);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("lat", String(lat));
  url.searchParams.set("lon", String(lng));
  url.searchParams.set("zoom", "14");
  url.searchParams.set("accept-language", "uz");
  const data = await fetchJson(fetchImpl, url);
  if (!data?.address) throw new Error(`Nominatim: address yo'q (${data?.error ?? "?"})`);
  return normalizeAddress(data.address);
}

const MAX_OFFLINE_KM = 60;

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

/** Tashqi xizmatsiz: eng yaqin tuman markazi (60 km dan uzoq bo'lsa — O'zbekistondan tashqari, null). */
export function nearestDistrict(lat: number, lng: number): AddressDetails | null {
  let best: AddressDetails | null = null;
  let bestKm = Infinity;
  for (const [region, district, dLat, dLng] of DISTRICT_CENTERS) {
    const km = haversineKm(lat, lng, dLat, dLng);
    if (km < bestKm) {
      bestKm = km;
      best = { region, district };
    }
  }
  return bestKm <= MAX_OFFLINE_KM ? best : null;
}

export async function getAddressDetails(
  lat: number,
  lng: number,
  fetchImpl: typeof fetch = fetch,
  baseUrl = "https://nominatim.openstreetmap.org",
): Promise<AddressDetails> {
  let partial: AddressDetails | null = null;
  try {
    const r = await viaNominatim(lat, lng, fetchImpl, baseUrl);
    if (r.region !== UNKNOWN_REGION && r.district !== UNKNOWN_DISTRICT) return r;
    partial = r;
  } catch (e) {
    console.error("geocode xato:", lat, lng, e instanceof Error ? e.message : e);
  }
  return nearestDistrict(lat, lng) ?? partial ?? { region: UNKNOWN_REGION, district: UNKNOWN_DISTRICT };
}
