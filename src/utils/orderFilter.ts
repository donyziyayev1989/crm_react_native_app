import { Customer, Order } from "../interfaces";
import { digitsOnly } from "./phone";
import { toLatin } from "./translit";
import { normalizeRegionName } from "./regions";

export interface OrderFilter {
  q: string;
  lotId: string;
  region: string;
  productId: string;
  state: string;
}

export const emptyOrderFilter: OrderFilter = { q: "", lotId: "", region: "", productId: "", state: "" };

export const ORDER_STATES = [
  { value: "new", label: "Yangi" },
  { value: "done", label: "Bajarildi" },
  { value: "cancel", label: "Bekor" },
  { value: "reschedule", label: "Boshqa partiyaga" },
];

export const orderStateLabel = (s: string) => ORDER_STATES.find((o) => o.value === s)?.label ?? s;

/** Faol filtrlar soni (qidiruv matnidan tashqari) */
export const activeOrderFilterCount = (f: OrderFilter): number =>
  [f.lotId, f.region, f.productId, f.state].filter(Boolean).length;

const norm = (s: string | undefined | null) =>
  toLatin(s).toLowerCase().replace(/['`‘’ʻʼ]/g, "").trim();

/**
 * Xaridlarni xotirada filtrlash.
 * q: mijoz ismi, telefon raqami (3+ raqam), tuman yoki izoh ichida.
 * lotId, productId, state: aniq moslik; region: nom bo'yicha (yozilish farqlari e'tiborsiz).
 */
export function filterOrders<T extends Partial<Order>>(
  list: T[],
  f: OrderFilter,
  customersById: Map<string, Partial<Customer>>,
): T[] {
  const q = norm(f.q);
  const qDigits = digitsOnly(f.q);
  const region = normalizeRegionName(f.region);
  return list.filter((o) => {
    if (q) {
      const c = o.customer_id ? customersById.get(o.customer_id) : undefined;
      const byText =
        norm(c?.name).includes(q) || norm(o.district_name).includes(q) || norm(o.note).includes(q);
      const byPhone = qDigits.length >= 3 && digitsOnly(c?.phone).includes(qDigits);
      if (!byText && !byPhone) return false;
    }
    if (f.lotId && o.lotId !== f.lotId) return false;
    if (f.productId && o.product_id !== f.productId) return false;
    if (f.state && (o.state || "new") !== f.state) return false;
    if (region && normalizeRegionName(o.region_name) !== region) return false;
    return true;
  });
}
