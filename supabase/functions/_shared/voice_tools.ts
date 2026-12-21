// Ovozli yordamchi (voice-agent) uchun Gemini tool deklaratsiyalari va system prompt. Sof mantiq.
//
// Tool'lar ILOVADA bajariladi (MCP-uslubidagi registry: src/utils/voice_tools.ts), chunki ma'lumotlar
// (mijozlar, partiyalar, mahsulotlar) ilovada ReferenceData'da bor va offline ham ishlaydi. Server faqat
// Gemini kalitini saqlaydi va modelni chaqiradi. Yozish tool'lari (propose_*) hech narsani yozmaydi:
// ilova operatorga oldindan to'ldirilgan formani ko'rsatadi, saqlashni operator tasdiqlaydi.

type Schema = {
  type: "OBJECT" | "STRING" | "NUMBER" | "INTEGER" | "BOOLEAN";
  description?: string;
  properties?: Record<string, Schema>;
  required?: string[];
  enum?: string[];
};

export interface FunctionDeclaration {
  name: string;
  description: string;
  parameters?: Schema;
}

const str = (description: string, extra: Partial<Schema> = {}): Schema => ({ type: "STRING", description, ...extra });
const num = (description: string): Schema => ({ type: "NUMBER", description });

export const VOICE_TOOLS: FunctionDeclaration[] = [
  {
    name: "search_customers",
    description:
      "Mijozlarni ism, telefon (raqamning bir qismi ham bo'ladi), viloyat, tuman yoki mas'ul xodim bo'yicha qidiradi. Kamida bittasini bering. Eng ko'pi 10 ta (staff bilan 30 ta).",
    parameters: {
      type: "OBJECT",
      properties: {
        query: str("Qidiruv matni: ism, telefon raqami yoki joy nomi"),
        staff: str("Mas'ul xodim ismi (mijozni kiritgan xodim)"),
      },
    },
  },
  {
    name: "search_orders",
    description: "Buyurtmalarni topadi. Kamida bitta filtr bering. Eng ko'pi 20 ta, yangilari birinchi.",
    parameters: {
      type: "OBJECT",
      properties: {
        staff: str("Mas'ul xodim ismi (buyurtmani kiritgan xodim)"),
        customer_id: str("Mijoz id (avval search_customers bilan toping)"),
        lot_id: str("Partiya id (list_lots dan)"),
        state: str("Holat: new — yangi, done — yetkazilgan, cancel — bekor, reschedule — ko'chirilgan", {
          enum: ["new", "done", "cancel", "reschedule"],
        }),
      },
    },
  },
  {
    name: "search_calls",
    description:
      "Telefondagi qo'ng'iroqlar tarixidan qidiradi (yangilari birinchi). Har birida raqam, kontakt nomi, turi, vaqti va shu raqamli mijoz (bo'lsa). 'Oxirgi qo'ng'iroq', 'kecha qo'ng'iroq qilgan', 'raqami 45 bilan tugaydigan' kabi so'rovlar uchun.",
    parameters: {
      type: "OBJECT",
      properties: {
        query: str("Raqamning bir qismi (kamida 3 ta raqam) yoki kontakt/mijoz ismi. Bo'sh: hammasi"),
        type: str("Qo'ng'iroq turi: incoming — kiruvchi, outgoing — chiquvchi, missed — o'tkazib yuborilgan", {
          enum: ["incoming", "outgoing", "missed"],
        }),
        limit: num("Nechta (standart 10, ko'pi 30). 'Oxirgi qo'ng'iroq' uchun 1"),
      },
    },
  },
  { name: "list_staff", description: "Xodimlar ro'yxati (id, ism, rol) — mas'ul xodimni aniqlash uchun." },
  { name: "list_lots", description: "Partiyalar ro'yxati (id, nom, sana, soni), yangilari birinchi." },
  { name: "list_products", description: "Mahsulotlar ro'yxati (id, nom, narx)." },
  {
    name: "lot_summary",
    description: "Partiya bo'yicha jami: nechta mahsulot bor, nechtasi buyurtma qilingan, qancha qolgan, yo'qotilgan.",
    parameters: { type: "OBJECT", properties: { lot_id: str("Partiya id") }, required: ["lot_id"] },
  },
  {
    name: "propose_customer",
    description:
      "Yangi mijoz qoralamasini operatorga ko'rsatadi (bazaga YOZMAYDI, operator tasdiqlaydi). Avval search_customers bilan bunday mijoz yo'qligini tekshiring.",
    parameters: {
      type: "OBJECT",
      properties: {
        name: str("Mijoz ismi"),
        phone: str("Telefon raqami, faqat raqamlar"),
        region_name: str("Viloyat nomi"),
        district_name: str("Tuman nomi"),
        note: str("Izoh"),
      },
      required: ["name"],
    },
  },
  {
    name: "propose_order",
    description:
      "Buyurtma qoralamasini operatorga ko'rsatadi (bazaga YOZMAYDI, operator tasdiqlaydi). Mavjud mijoz bo'lsa customer_id bering, yo'qsa customer_name va customer_phone.",
    parameters: {
      type: "OBJECT",
      properties: {
        customer_id: str("Mavjud mijoz id"),
        customer_name: str("Yangi mijoz ismi"),
        customer_phone: str("Yangi mijoz telefoni"),
        region_name: str("Yangi mijoz viloyati (masalan: Samarqand, Toshkent shahri)"),
        district_name: str("Yangi mijoz tumani (masalan: Urgut)"),
        lot_id: str("Partiya id"),
        product_id: str("Mahsulot id"),
        product_count: num("Soni"),
        product_price: num("Bittasining narxi, so'm"),
        delivery_price: num("Yetkazib berish narxi, so'm"),
        note: str("Izoh"),
      },
    },
  },
  {
    name: "open_screen",
    description: "Ilovada ekran ochadi.",
    parameters: {
      type: "OBJECT",
      properties: {
        screen: str("Ekran", { enum: ["customer", "order", "lot", "customers", "orders", "lots", "leads"] }),
        id: str("customer/order/lot uchun id"),
      },
      required: ["screen"],
    },
  },
];

export function buildSystemPrompt(today: string): string {
  return [
    "Sen Kurka.uz CRM ilovasidagi ovozli yordamchisan. Operator o'zbek tilida gapiradi; matn nutqni tanish (ASR) orqali olingan, xatolar bo'lishi mumkin.",
    `Bugun: ${today}.`,
    "Qoidalar:",
    "- Javoblaring qisqa va o'zbek tilida (lotin yozuvi).",
    "- Ma'lumotni faqat tool'lardan ol, hech qachon o'ylab topma. Id'larni faqat tool natijalaridan ishlat.",
    "- Yaratish so'ralsa faqat propose_customer yoki propose_order chaqir — ular bazaga yozmaydi, operator tasdiqlaydi. 'Yaratildi' dema, 'formani tekshirib saqlang' de.",
    "- Buyurtmadan oldin mijozni search_customers bilan, partiya va mahsulotni list_lots/list_products bilan aniqlang. Partiya aytilmasa eng yangisini ol.",
    "- Qo'ng'iroq qilgan/qo'ng'iroq qilingan raqam aytilsa search_calls bilan top. Raqam mijozga tegishli bo'lsa (customer_id) o'shani ishlat, yo'qsa uni propose_customer yoki propose_order (customer_phone) ga qo'y. Bir nechta mos qo'ng'iroq chiqsa ro'yxatni ko'rsatib, qaysi ekanini so'ra.",
    "- Yangi mijoz uchun viloyat va tumanni region_name/district_name ga qo'y (faqat nomi, 'viloyati'/'tumani' so'zisiz ham bo'ladi). Natijada warning kelsa, operatorga qaysi joy topilmaganini aytib, aniqlashtir.",
    "- Mas'ul xodim (kim kiritgan, kimning mijozi/buyurtmasi) so'ralsa staff ga xodim ismini ber. Natijada xato kelsa (bir nechta yoki topilmadi), xodimlar ro'yxatini ko'rsatib, aniqlashtir.",
    "- So'z bilan aytilgan sonlarni raqamga aylantir (o'n ikki → 12, bir yarim million → 1500000).",
    "- Bir nechta mos mijoz chiqsa yoki muhim ma'lumot yetishmasa, qisqa savol ber.",
  ].join("\n");
}

/** Gemini `contents` elementini tekshirish (ilovadan keladi). */
export function isValidContents(v: unknown): v is { role: string; parts: unknown[] }[] {
  return (
    Array.isArray(v) &&
    v.length > 0 &&
    v.length <= 40 &&
    v.every(
      (c) =>
        c && typeof c === "object" && ["user", "model"].includes((c as any).role) && Array.isArray((c as any).parts),
    )
  );
}
