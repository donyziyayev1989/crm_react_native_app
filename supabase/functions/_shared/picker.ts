// Interaktiv mahsulot tanlovchisi (inline tugmalar). Widget ruxsat etilmagan botlar uchun:
// bitta xabarda mahsulotlar ro'yxati; tanlangach xabar "Tanlandi" ko'rinishiga o'tadi,
// soni esa oddiy matn bilan so'raladi (request_count).
// callback_data ≤ 64 bayt: "op:<uuid>" (38), "ox".

export interface PickerProduct {
  id: string;
  name: string;
  price: number | null;
}

type Btn = { text: string; callback_data: string };

export const MAX_QTY = 100000;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function formatPrice(v: number | null): string {
  return v == null ? "Narx kelishiladi" : String(v).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " so'm";
}

/** Mahsulotlar ro'yxati (har biri alohida qator, narxi bilan). */
export function buildProductPicker(products: PickerProduct[]) {
  const rows: Btn[][] = products.map((p) => [
    { text: `${p.name} — ${formatPrice(p.price)}`, callback_data: `op:${p.id}` },
  ]);
  rows.push([{ text: "❌ Bekor qilish", callback_data: "ox" }]);
  return {
    text: "🛍 <b>Mahsulotni tanlang</b>\n\nKerakli mahsulot ustiga bosing:",
    extra: { parse_mode: "HTML", reply_markup: { inline_keyboard: rows } },
  };
}

/** Mahsulot kartasi izohi: nomi, narxi va "Tanlash" tugmasi (rasm ostida yoki matn sifatida). */
export function buildProductCard(p: PickerProduct) {
  return {
    text: `<b>${esc(p.name)}</b>
${formatPrice(p.price ?? null)}`,
    extra: {
      parse_mode: "HTML",
      reply_markup: { inline_keyboard: [[{ text: "✅ Tanlash", callback_data: `op:${p.id}` }]] },
    },
  };
}

/** Mahsulot tanlangandan keyin xabar shu ko'rinishga o'tadi (tugmalarsiz). */
export function buildProductChosen(product: PickerProduct) {
  return {
    text: `✅ <b>Tanlandi:</b> ${esc(product.name)}\nNarxi: ${formatPrice(product.price)}`,
    extra: { parse_mode: "HTML" },
  };
}

/** Sonini oddiy matn bilan so'rash. */
export const countPrompt = (name: string) =>
  `Nechta ${name} (dona) buyurtma qilmoqchisiz? (Faqat raqam yozing):`;

export type PickerAction =
  | { kind: "product"; productId: string }
  | { kind: "cancel" }
  | null;

export function parsePickerCallback(data: string): PickerAction {
  const m = /^op:([\w-]{1,60})$/.exec(data);
  if (m) return { kind: "product", productId: m[1] };
  if (data === "ox") return { kind: "cancel" };
  return null;
}

/** Sayt rasmi (`images[0].src`) → Telegram yuklay oladigan to'liq URL. */
export function productPhotoUrl(images: unknown, siteUrl: string): string | null {
  const src = Array.isArray(images) ? (images[0] as { src?: unknown } | undefined)?.src : null;
  if (typeof src !== "string" || !src) return null;
  if (src.startsWith("https://")) return src;
  if (src.startsWith("/") && !src.startsWith("//")) return siteUrl.replace(/\/+$/, "") + src;
  return null;
}
