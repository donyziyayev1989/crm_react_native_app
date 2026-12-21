// Ovozli yordamchi tool'lari (ilova tomoni, MCP-uslubidagi registry). Deklaratsiyalar serverda:
// supabase/functions/_shared/voice_tools.ts. Bu fayl sof: ma'lumot va I/O tashqaridan beriladi (testlanadi).
import type { Customer, District, Order, Product, ProductLot, Region, User, WithId } from "../interfaces";
import { digitsOnly, last9 } from "./phone";
import { resolvePlace } from "./regions";
import { toLatin } from "./translit";

export type CustomerDraft = {
  name: string;
  phone?: string;
  region_name?: string;
  district_name?: string;
  note?: string;
};

export type OrderDraft = {
  customer_id?: string;
  customer_name?: string;
  customer_phone?: string;
  region_name?: string;
  district_name?: string;
  lot_id?: string;
  product_id?: string;
  product_count?: number;
  product_price?: number;
  delivery_price?: number;
  note?: string;
};

export type CallType = "incoming" | "outgoing" | "missed" | "other";

/** Qo'ng'iroqlar tarixidagi yozuv (react-native-call-log dan normallashtirilgan) */
export type CallEntry = {
  phone: string;
  /** Telefon kontaktlaridagi nom (bo'lmasa bo'sh) */
  contact: string;
  type: CallType;
  /** ms */
  timestamp: number;
  /** soniya */
  duration: number;
};

export type CallMatch = CallEntry & { customer?: WithId<Customer> };

export type VoiceScreen = "customer" | "order" | "lot" | "customers" | "orders" | "lots" | "leads";

/** Tool natijasida operatorga ko'rsatiladigan narsa */
export type VoiceAction =
  | { kind: "customers"; items: WithId<Customer>[] }
  | { kind: "orders"; items: WithId<Order>[] }
  | { kind: "calls"; items: CallMatch[] }
  | { kind: "customer_draft"; draft: CustomerDraft }
  | { kind: "order_draft"; draft: OrderDraft }
  | { kind: "open"; screen: VoiceScreen; id?: string };

export interface ToolContext {
  customers: WithId<Customer>[];
  products: WithId<Product>[];
  lots: WithId<ProductLot>[];
  customersById: Record<string, WithId<Customer>>;
  /** Xodimlar (mas'ul bo'yicha qidiruv uchun) */
  users?: WithId<User>[];
  /** Viloyat/tuman nomlarini rasmiy yozuvga keltirish uchun (bo'lmasa nomlar o'zgarmaydi) */
  regions?: WithId<Region>[];
  districts?: WithId<District>[];
  /** Buyurtmalarni olish (db.orders.list) — filtrlar AND */
  listOrders: (f: { customer_id?: string; lot_id?: string; state?: string; user_id?: string }) => Promise<
    WithId<Order>[]
  >;
  /** Partiya bo'yicha buyurtma qilingan mahsulotlar soni (db.orders.sum) */
  sumLotOrders: (lotId: string) => Promise<number>;
  /** Qo'ng'iroqlar tarixi (yangilari birinchi); ruxsat yo'q yoki qurilmada yo'q bo'lsa xato tashlaydi */
  loadCalls?: () => Promise<CallEntry[]>;
}

export interface ToolResult {
  response: Record<string, unknown>;
  action?: VoiceAction;
}

/** Qidiruv uchun normallashtirish: kichik harf, apostrof variantlari, ortiqcha bo'shliqlar */
export const normalizeText = (s: string | undefined | null): string =>
  toLatin(String(s ?? ""))
    .toLowerCase()
    .replace(/[ʻʼ’‘`´]/g, "'")
    .replace(/\s+/g, " ")
    .trim();

export function searchCustomers(customers: WithId<Customer>[], query: string, max = 10): WithId<Customer>[] {
  const q = normalizeText(query);
  if (!q) return [];
  const qDigits = digitsOnly(q);
  const tokens = q.replace(/[+\d\s-]+/g, " ").split(" ").filter((t) => t.length >= 2);
  const scored: { c: WithId<Customer>; score: number }[] = [];
  for (const c of customers) {
    let score = 0;
    if (qDigits.length >= 4 && digitsOnly(c.phone).includes(qDigits)) score += 10;
    if (tokens.length) {
      const name = normalizeText(c.name);
      const place = normalizeText(`${c.region_name ?? ""} ${c.district_name ?? ""}`);
      const nameHits = tokens.filter((t) => name.includes(t)).length;
      const placeHits = tokens.filter((t) => place.includes(t)).length;
      if (nameHits + placeHits < tokens.length) {
        if (!score) continue;
      } else {
        score += nameHits * 3 + placeHits + (name.startsWith(tokens[0]) ? 1 : 0);
      }
    }
    if (score > 0) scored.push({ c, score });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, max).map((s) => s.c);
}

/**
 * Qo'ng'iroqlarni filtrlaydi va har biriga shu raqamli mijozni biriktiradi (oxirgi 9 raqam bo'yicha).
 * query: kamida 3 raqam — raqam ichida qidiriladi; aks holda kontakt nomi yoki mijoz ismi bo'yicha.
 */
export function filterCalls(
  calls: CallEntry[],
  customers: WithId<Customer>[],
  opts: { query?: string; type?: string; limit?: number } = {},
): CallMatch[] {
  const byPhone = new Map<string, WithId<Customer>>();
  for (const c of customers) {
    const k = last9(c.phone);
    if (k.length === 9 && !byPhone.has(k)) byPhone.set(k, c);
  }
  const q = normalizeText(opts.query);
  const qDigits = digitsOnly(q);
  const byDigits = qDigits.length >= 3;
  const tokens = byDigits ? [] : q.split(" ").filter((t) => t.length >= 2);
  const limit = Math.min(Math.max(Math.trunc(opts.limit ?? 10) || 10, 1), 30);

  const out: CallMatch[] = [];
  for (const call of [...calls].sort((a, b) => b.timestamp - a.timestamp)) {
    if (opts.type && call.type !== opts.type) continue;
    const customer = byPhone.get(last9(call.phone));
    if (byDigits && !digitsOnly(call.phone).includes(qDigits)) continue;
    if (tokens.length) {
      const hay = normalizeText(`${call.contact} ${customer?.name ?? ""}`);
      if (!tokens.every((t) => hay.includes(t))) continue;
    }
    out.push(customer ? { ...call, customer } : call);
    if (out.length >= limit) break;
  }
  return out;
}

/** Xodimni ism (yoki email) bo'yicha topadi: aniq to'liq mos > hamma so'zlar mos > bitta so'z boshidan */
export function findStaff(users: WithId<User>[], name: string): WithId<User>[] {
  const q = normalizeText(name);
  if (!q) return [];
  const tokens = q.split(" ").filter((t) => t.length >= 2);
  const label = (u: WithId<User>) => normalizeText(`${u.name ?? ""} ${u.email?.split("@")[0] ?? ""}`);
  const exact = users.filter((u) => normalizeText(u.name) === q);
  if (exact.length) return exact;
  const all = users.filter((u) => tokens.length > 0 && tokens.every((t) => label(u).includes(t)));
  if (all.length) return all;
  // "Dilshodning", "Azizaga" — qo'shimchali shakl: ism so'zi bilan boshlanadi
  return users.filter((u) =>
    normalizeText(u.name)
      .split(" ")
      .some((w) => w.length >= 3 && tokens.some((t) => t.startsWith(w))),
  );
}

const staffBrief = (u: WithId<User>) => ({ id: u.id, name: u.name, role: u.role ?? "" });

/** staff argumentini bitta xodimga aylantiradi; aks holda modelga tushunarli xato */
function resolveStaff(ctx: ToolContext, staff: string | undefined): { user?: WithId<User>; error?: Record<string, unknown> } {
  if (!staff) return {};
  const users = ctx.users ?? [];
  const found = findStaff(users, staff);
  if (found.length === 1) return { user: found[0] };
  return {
    error: {
      error: found.length ? `"${staff}" bo'yicha bir nechta xodim bor` : `"${staff}" ismli xodim topilmadi`,
      staff: (found.length ? found : users).map(staffBrief),
    },
  };
}

const customerBrief = (c: WithId<Customer>) => ({
  id: c.id,
  name: c.name,
  phone: c.phone,
  region: c.region_name,
  district: c.district_name ?? "",
});

const num = (v: unknown): number | undefined => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(/\s/g, "")) : NaN;
  return Number.isFinite(n) ? n : undefined;
};
const text = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);

/** AI aytgan joy nomlarini bazadagi yozuvga keltiradi; topilmaganlari haqida modelga izoh */
function placeOf(ctx: ToolContext, args: Record<string, unknown>) {
  const region = text(args.region_name);
  const district = text(args.district_name);
  if (!ctx.regions?.length) return { region_name: region, district_name: district, note: undefined };
  const r = resolvePlace(ctx.regions, ctx.districts ?? [], region, district);
  const note = r.unknown.length
    ? `Topilmadi: ${r.unknown.map((u) => (u === "region" ? `viloyat "${region}"` : `tuman "${district}"`)).join(", ")}. Operatordan aniqlashtiring.`
    : undefined;
  return { region_name: r.region_name || undefined, district_name: r.district_name || undefined, note };
}

const SCREENS: VoiceScreen[] = ["customer", "order", "lot", "customers", "orders", "lots", "leads"];

export async function runVoiceTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolContext,
): Promise<ToolResult> {
  switch (name) {
    case "search_customers": {
      const query = text(args.query);
      const st = resolveStaff(ctx, text(args.staff));
      if (st.error) return { response: st.error };
      if (!query && !st.user) return { response: { error: "query yoki staff kerak" } };
      const pool = st.user ? ctx.customers.filter((c) => c.user_id === st.user!.id) : ctx.customers;
      const items = query ? searchCustomers(pool, query, st.user ? 30 : 10) : pool.slice(0, 30);
      return {
        response: {
          count: items.length,
          ...(st.user ? { staff: st.user.name, staff_total: pool.length } : {}),
          customers: items.map(customerBrief),
        },
        action: items.length ? { kind: "customers", items } : undefined,
      };
    }
    case "search_orders": {
      const st = resolveStaff(ctx, text(args.staff));
      if (st.error) return { response: st.error };
      const f = {
        customer_id: text(args.customer_id),
        lot_id: text(args.lot_id),
        state: text(args.state),
        user_id: st.user?.id,
      };
      if (!f.customer_id && !f.lot_id && !f.state && !f.user_id) return { response: { error: "Kamida bitta filtr kerak" } };
      const staffName = (id: string) => ctx.users?.find((u) => u.id === id)?.name ?? "";
      const all = await ctx.listOrders(f);
      const items = [...all].sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 20);
      const lotName = (id: string) => ctx.lots.find((l) => l.id === id)?.name ?? "";
      const productName = (id: string) => ctx.products.find((p) => p.id === id)?.name ?? "";
      return {
        response: {
          total: all.length,
          orders: items.map((o) => ({
            id: o.id,
            date: o.date,
            customer: ctx.customersById[o.customer_id]?.name ?? "",
            lot: lotName(o.lotId),
            product: productName(o.product_id),
            count: o.product_count,
            price: o.product_price,
            state: o.state,
            staff: staffName(o.user_id),
          })),
        },
        action: items.length ? { kind: "orders", items } : undefined,
      };
    }
    case "search_calls": {
      if (!ctx.loadCalls) return { response: { error: "Qo'ng'iroqlar tarixi bu qurilmada mavjud emas" } };
      let calls: CallEntry[];
      try {
        calls = await ctx.loadCalls();
      } catch (e: any) {
        return { response: { error: e?.message ?? "Qo'ng'iroqlar tarixini o'qib bo'lmadi" } };
      }
      const items = filterCalls(calls, ctx.customers, {
        query: text(args.query),
        type: text(args.type),
        limit: num(args.limit),
      });
      return {
        response: {
          count: items.length,
          calls: items.map((c) => ({
            phone: c.phone,
            contact: c.contact,
            type: c.type,
            time: new Date(c.timestamp).toISOString(),
            duration_sec: c.duration,
            customer_id: c.customer?.id ?? null,
            customer_name: c.customer?.name ?? null,
          })),
        },
        action: items.length ? { kind: "calls", items } : undefined,
      };
    }
    case "list_staff":
      return { response: { staff: (ctx.users ?? []).map(staffBrief) } };
    case "list_lots": {
      const lots = [...ctx.lots].sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 30);
      return {
        response: { lots: lots.map((l) => ({ id: l.id, name: l.name, date: l.date, product_count: l.product_count })) },
      };
    }
    case "list_products":
      return {
        response: {
          products: ctx.products
            .filter((p) => p.active !== false)
            .map((p) => ({ id: p.id, name: p.name, price: p.price })),
        },
      };
    case "lot_summary": {
      const lot = ctx.lots.find((l) => l.id === args.lot_id);
      if (!lot) return { response: { error: "Partiya topilmadi" } };
      const ordered = await ctx.sumLotOrders(lot.id);
      const lost = lot.lost_products ?? 0;
      return {
        response: {
          name: lot.name,
          product_count: lot.product_count,
          ordered,
          lost,
          remaining: (lot.product_count ?? 0) - ordered - lost,
        },
      };
    }
    case "propose_customer": {
      const name = text(args.name);
      if (!name) return { response: { error: "Ism kerak" } };
      const place = placeOf(ctx, args);
      const draft: CustomerDraft = {
        name,
        phone: text(args.phone) ? digitsOnly(String(args.phone)) : undefined,
        region_name: place.region_name,
        district_name: place.district_name,
        note: text(args.note),
      };
      return {
        response: {
          shown_to_operator: true,
          region_name: draft.region_name ?? null,
          district_name: draft.district_name ?? null,
          ...(place.note ? { warning: place.note } : {}),
        },
        action: { kind: "customer_draft", draft },
      };
    }
    case "propose_order": {
      const customer_id = text(args.customer_id);
      if (customer_id && !ctx.customersById[customer_id]) return { response: { error: "Bunday mijoz id yo'q" } };
      const product_id = text(args.product_id);
      if (product_id && !ctx.products.some((p) => p.id === product_id))
        return { response: { error: "Bunday mahsulot id yo'q" } };
      const lot_id = text(args.lot_id);
      if (lot_id && !ctx.lots.some((l) => l.id === lot_id)) return { response: { error: "Bunday partiya id yo'q" } };
      const place = placeOf(ctx, args);
      const draft: OrderDraft = {
        customer_id,
        customer_name: text(args.customer_name),
        customer_phone: text(args.customer_phone) ? digitsOnly(String(args.customer_phone)) : undefined,
        region_name: customer_id ? undefined : place.region_name,
        district_name: customer_id ? undefined : place.district_name,
        lot_id,
        product_id,
        product_count: num(args.product_count),
        product_price: num(args.product_price),
        delivery_price: num(args.delivery_price),
        note: text(args.note),
      };
      return {
        response: {
          shown_to_operator: true,
          ...(!customer_id && place.note ? { warning: place.note } : {}),
        },
        action: { kind: "order_draft", draft },
      };
    }
    case "open_screen": {
      const screen = args.screen as VoiceScreen;
      if (!SCREENS.includes(screen)) return { response: { error: "Noma'lum ekran" } };
      const id = text(args.id);
      if (["customer", "order", "lot"].includes(screen) && !id) return { response: { error: "id kerak" } };
      return { response: { opened: true }, action: { kind: "open", screen, id } };
    }
    default:
      return { response: { error: `Noma'lum tool: ${name}` } };
  }
}
