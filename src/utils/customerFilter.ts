import { Customer } from "../interfaces";
import { digitsOnly } from "./phone";
import { toLatin } from "./translit";
import { normalizeRegionName } from "./regions";

export interface CustomerFilter {
  q: string;
  lotId: string;
  region: string;
  tagId: string;
}

export const emptyCustomerFilter: CustomerFilter = { q: "", lotId: "", region: "", tagId: "" };

/** Faol filtrlar soni (qidiruv matnidan tashqari) */
export const activeFilterCount = (f: CustomerFilter): number =>
  [f.lotId, f.region, f.tagId].filter(Boolean).length;

/** Ism taqqoslash uchun: kichik harf, apostroflar olib tashlangan */
const norm = (s: string | undefined | null) =>
  toLatin(s).toLowerCase().replace(/['`‘’ʻʼ]/g, "").trim();

/**
 * Mijozlarni xotirada filtrlash.
 * q: ism ichida (katta-kichik harf farqsiz) yoki telefon raqami ichida (3+ raqam bo'lsa).
 * lotId: order_ids ichida; region: nom bo'yicha (yozilish farqlari e'tiborsiz); tagId: tag_ids ichida.
 */
export function filterCustomers<T extends Partial<Customer>>(list: T[], f: CustomerFilter): T[] {
  const q = norm(f.q);
  const qDigits = digitsOnly(f.q);
  const region = normalizeRegionName(f.region);
  return list.filter((c) => {
    if (q) {
      const byName = norm(c.name).includes(q);
      const byPhone = qDigits.length >= 3 && digitsOnly(c.phone).includes(qDigits);
      if (!byName && !byPhone) return false;
    }
    if (f.lotId && !(c.order_ids ?? []).includes(f.lotId)) return false;
    if (region && normalizeRegionName(c.region_name) !== region) return false;
    if (f.tagId && !(c.tag_ids ?? []).includes(f.tagId)) return false;
    return true;
  });
}
