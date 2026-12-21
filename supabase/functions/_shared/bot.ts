// Telegram webhook mantiqi. Deno ham, Node ham ishlata oladi: tashqi bog'liqliklar `deps` orqali beriladi.
// Xatti-harakat functions/index.js (Firebase) bilan bir xil; yaxshilanishlar: secret_token tekshiruvi,
// har doim 200, faqat active mahsulotlar.

import {
  BTN_ABOUT,
  BTN_BACK,
  BTN_FAQ,
  BTN_ORDER,
  buildFaqAnswer,
  buildFaqMessages,
  CONTACT_KEYBOARD,
  CONTACT_PROMPT,
  type Faq,
  HELP_TEXT,
  LEAD_DONE_TEXT,
  LOCATION_KEYBOARD,
  LOCATION_PROMPT,
  MAIN_MENU,
  normalizeContactPhone,
  REMOVE_KEYBOARD,
  WELCOME_TEXT,
} from "./menu.ts";
import type { AddressDetails } from "./geo.ts";
import {
  buildLeadSummaryWidget,
  buildOrderWidget,
  fitsWidgetLimit,
  MAX_DATA_BYTES,
  parseWidgetQuery,
  truncateBytes,
  type WidgetPayload,
} from "./widgets.ts";
import {
  buildProductCard,
  buildProductChosen,
  buildProductPicker,
  countPrompt,
  formatPrice,
  MAX_QTY,
  parsePickerCallback,
  type PickerProduct,
  productPhotoUrl,
} from "./picker.ts";

/** supabase-js `client.schema("crm")` ga mos minimal tur (testlarda ham shu beriladi). */
// deno-lint-ignore no-explicit-any
export type CrmClient = any;

export interface BotDeps {
  crm: CrmClient;
  /** `supabase.schema("public")`: umumiy products va faqs shu yerdan o'qiladi. */
  pub: CrmClient;
  sendMessage: (chatId: number | string, text: string, extra?: Record<string, unknown>) => Promise<void>;
  answerCallbackQuery: (id: string, text?: string) => Promise<void>;
  geocode: (lat: number, lng: number) => Promise<AddressDetails>;
  /**
   * HTML widgetlar (Bot API 10.4). Berilmasa yoki null qaytarsa, bot eski klaviatura oqimida ishlaydi.
   * Qaytaradi: yuborilgan xabar message_id yoki null.
   */
  sendWidget?: (chatId: number | string, widget: WidgetPayload, extra?: Record<string, unknown>) => Promise<number | null>;
  answerWidgetQuery?: (id: string, data?: string) => Promise<void>;
  editMessageWidgetData?: (chatId: number | string, messageId: number, chatData: string) => Promise<void>;
  /** Berilsa, buyurtma inline tugmali interaktiv tanlovchi bilan olinadi (widget bo'lmaganda). */
  editMessageText?: (
    chatId: number | string,
    messageId: number,
    text: string,
    extra?: Record<string, unknown>,
  ) => Promise<void>;
  /**
   * Rasm + izoh + tugmalar (sendPhoto). Berilsa, mahsulotlar har biri alohida karta bo'lib yuboriladi
   * (rasm, nomi va narxi, "Tanlash" tugmasi). Muvaffaqiyatsiz bo'lsa false.
   */
  sendPhoto?: (chatId: number | string, photo: string, caption: string, extra?: Record<string, unknown>) => Promise<boolean>;
  /** Saytdagi nisbiy rasm yo'llari (`/images/..`) uchun asos. Default: https://kurka.uz */
  siteUrl?: string;
  /** Majburiy: sozlanmagan bo'lsa barcha so'rovlar 401 bilan rad etiladi. */
  webhookSecret: string | undefined;
  now?: () => number;
  log?: (...args: unknown[]) => void;
}

const FAQ_CACHE_TTL = 60 * 60 * 1000; // 1 soat

type Session = Record<string, unknown> & { step?: string };

export function createHandler(deps: BotDeps) {
  const { crm, pub, sendMessage, answerCallbackQuery, geocode } = deps;
  const now = deps.now ?? Date.now;
  const log = deps.log ?? console.error;

  /** Widget yuborishga urinadi; imkon bo'lmasa null (chaqiruvchi eski oqimga o'tadi). */
  async function trySendWidget(chatId: number, w: WidgetPayload, extra?: Record<string, unknown>) {
    if (!deps.sendWidget || !fitsWidgetLimit(w)) return null;
    try {
      return await deps.sendWidget(chatId, w, extra);
    } catch (err) {
      log("sendWidget error:", (err as Error).message);
      return null;
    }
  }

  /** Har mahsulot uchun karta: rasm (bo'lsa) + nomi va narxi + "Tanlash" tugmasi. */
  // deno-lint-ignore no-explicit-any
  async function sendProductCards(chatId: number, products: any[]) {
    const site = deps.siteUrl ?? "https://kurka.uz";
    for (const p of products) {
      const card = buildProductCard(p);
      const url = productPhotoUrl(p.images, site);
      const ok = url ? await deps.sendPhoto!(chatId, url, card.text, card.extra).catch(() => false) : false;
      if (!ok) await sendMessage(chatId, card.text, card.extra);
    }
    await sendMessage(chatId, "Kerakli mahsulot ostidagi <b>✅ Tanlash</b> tugmasini bosing.", {
      parse_mode: "HTML",
      reply_markup: { inline_keyboard: [[{ text: "❌ Bekor qilish", callback_data: "ox" }]] },
    });
  }

  async function fetchProducts() {
    const { data, error } = await pub
      .from("products")
      .select("id, price, images, name:name->>uz")
      .eq("published", true)
      .order("sort_order", { ascending: true })
      .order("name->>uz", { ascending: true });
    if (error) throw error;
    return (data ?? []) as { id: string; price: number | null; name: string; images?: unknown }[];
  }

  async function fetchProduct(id: string): Promise<PickerProduct | null> {
    const { data, error } = await pub
      .from("products")
      .select("id, price, name:name->>uz")
      .eq("published", true)
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    return data ? { id: data.id, name: data.name, price: data.price ?? null } : null;
  }

  /** Inline tanlovchi tugmalari (op/oq/on/ok/ob/ox). true = qayta ishlandi. */
  // deno-lint-ignore no-explicit-any
  async function handlePickerCallback(cb: any): Promise<boolean> {
    const action = parsePickerCallback(cb.data ?? "");
    if (!action) return false;
    const chatId = cb.message.chat.id;
    const chatKey = String(chatId);
    const messageId: number = cb.message.message_id;
    // Rasmli karta (photo) yoki tahrir imkoni yo'q bo'lsa xabar o'zgartirilmaydi.
    const canEdit = !!deps.editMessageText && !cb.message.photo;
    const edit = async (v: { text: string; extra: Record<string, unknown> }) => {
      if (canEdit) await deps.editMessageText!(chatId, messageId, v.text, v.extra);
    };
    const { data: s } = await getSession(chatKey);

    if (s.step !== "request_product") {
      await answerCallbackQuery(cb.id, "Bu forma eskirgan. Qaytadan 🛍 Buyurtma qilish ni bosing.");
      return true;
    }

    if (action.kind === "cancel") {
      await setSession(chatKey, { step: "start" });
      if (canEdit) await edit({ text: "❌ Buyurtma bekor qilindi.", extra: {} });
      else await sendMessage(chatId, "❌ Buyurtma bekor qilindi.");
      await answerCallbackQuery(cb.id);
      await sendMessage(chatId, "Asosiy menyu:", MAIN_MENU);
      return true;
    }

    const product = await fetchProduct(action.productId);
    if (!product) {
      await answerCallbackQuery(cb.id, "Bu mahsulot endi mavjud emas.");
      await edit(buildProductPicker(await fetchProducts()));
      return true;
    }
    await setSession(chatKey, {
      ...s,
      step: "request_count",
      product_id: product.id,
      product_name: product.name,
      product_price: product.price,
    });
    await answerCallbackQuery(cb.id, product.name);
    if (canEdit) await edit(buildProductChosen(product));
    else await sendMessage(chatId, buildProductChosen(product).text, buildProductChosen(product).extra);
    await sendMessage(chatId, countPrompt(product.name), REMOVE_KEYBOARD);
    return true;
  }

  // deno-lint-ignore no-explicit-any
  async function handleWidgetQuery(q: any) {
    const answer = deps.answerWidgetQuery ?? (async () => {});
    const action = parseWidgetQuery(q.data);

    if (action.kind === "faq") {
      const faq = (await getCachedFaqs()).find((f) => f.id === action.faqId);
      await answer(q.id, truncateBytes(faq?.answer?.trim() || "Kechirasiz, bu savolga javob topilmadi.", MAX_DATA_BYTES));
      return;
    }

    if (action.kind === "order") {
      const chatId = q.chat?.id;
      if (chatId == null) return answer(q.id, "Bu yerda buyurtma berib bo'lmaydi.");
      const chatKey = String(chatId);
      const { data: s } = await getSession(chatKey);
      const stale = s.step !== "request_product" ||
        (s.widget_message_id != null && s.widget_message_id !== q.message_id);
      if (stale) return answer(q.id, "Bu forma eskirgan. Qaytadan 🛍 Buyurtma qilish ni bosing.");

      const { data: product, error } = await pub
        .from("products")
        .select("id, price, name:name->>uz")
        .eq("published", true)
        .eq("id", action.productId)
        .maybeSingle();
      if (error) throw error;
      if (!product) return answer(q.id, "Bu mahsulot endi mavjud emas.");

      await setSession(chatKey, {
        ...s,
        step: "request_count",
        product_id: product.id,
        product_name: product.name,
        product_price: (product.price ?? null) as number | null,
      });
      await answer(q.id, "ok");
      if (q.message_id != null && deps.editMessageWidgetData) {
        const done = { name: truncateBytes(String(product.name), 300), price: product.price ?? null };
        await deps.editMessageWidgetData(chatId, q.message_id, JSON.stringify({ done }));
      }
      await sendMessage(chatId, countPrompt(product.name), REMOVE_KEYBOARD);
      return;
    }

    await answer(q.id);
  }

  let faqCache: Faq[] | null = null;
  let lastFaqUpdate = 0;

  async function getCachedFaqs(): Promise<Faq[]> {
    if (faqCache && now() - lastFaqUpdate < FAQ_CACHE_TTL) return faqCache;
    try {
      const { data, error } = await pub
        .from("faqs")
        .select("id, question:question->>uz, answer:answer->>uz")
        .eq("published", true)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      faqCache = data as Faq[];
      lastFaqUpdate = now();
      return faqCache;
    } catch (err) {
      log("GetFaqs Error:", (err as Error).message);
      return faqCache || [];
    }
  }

  async function getSession(chatId: string): Promise<{ exists: boolean; data: Session }> {
    const { data, error } = await crm.from("bot_sessions").select("data").eq("chat_id", chatId).maybeSingle();
    if (error) throw error;
    return data ? { exists: true, data: data.data as Session } : { exists: false, data: { step: "start" } };
  }

  async function setSession(chatId: string, data: Session) {
    const { error } = await crm
      .from("bot_sessions")
      .upsert({ chat_id: chatId, data, updated_at: new Date(now()).toISOString() });
    if (error) throw error;
  }

  async function deleteSession(chatId: string) {
    const { error } = await crm.from("bot_sessions").delete().eq("chat_id", chatId);
    if (error) throw error;
  }

  // deno-lint-ignore no-explicit-any
  async function handleUpdate(update: any) {
    // 0. HTML widget so'rovi (Bot API 10.4)
    if (update?.widget_query) {
      await handleWidgetQuery(update.widget_query);
      return;
    }

    // 1. Callback query (FAQ)
    if (update?.callback_query) {
      const cb = update.callback_query;
      const chatId = cb.message.chat.id;
      const data: string = cb.data ?? "";

      if (await handlePickerCallback(cb)) return;

      if (data.startsWith("faq_")) {
        const faqId = data.replace("faq_", "");
        const faqs = await getCachedFaqs();
        const faq = faqs.find((f) => f.id === faqId);
        if (faq) {
          await sendMessage(chatId, buildFaqAnswer(faq), { parse_mode: "Markdown" });
        } else {
          await sendMessage(chatId, "Kechirasiz, bu savolga javob topilmadi.");
        }
      }
      await answerCallbackQuery(cb.id);
      return;
    }

    if (!update?.message) return;

    const message = update.message;
    const chatId = message.chat.id;
    const chatKey = String(chatId);
    const text: string | undefined = message.text;
    const contact = message.contact;
    const location = message.location;
    const telegramId = String(message.from.id);

    const session = await getSession(chatKey);
    const sessionData = session.data;

    // ─── Komandalar ──────────────────────────────────────────────────────
    if (text === "/start") {
      await setSession(chatKey, { step: "start" });
      await sendMessage(chatId, WELCOME_TEXT, MAIN_MENU);
      return;
    }

    if (text === "/help") {
      await sendMessage(chatId, HELP_TEXT, MAIN_MENU);
      return;
    }

    // ─── Asosiy menyu ────────────────────────────────────────────────────
    if (text === BTN_ORDER) {
      await setSession(chatKey, { step: "request_contact" });
      await sendMessage(chatId, CONTACT_PROMPT, CONTACT_KEYBOARD);
      return;
    }

    if (text === BTN_ABOUT) {
      let info = "";
      try {
        const { data, error } = await crm.from("settings").select("text").eq("id", "about_us").maybeSingle();
        if (error) throw error;
        if (data) info = data.text ?? "";
      } catch (e) {
        log("Fetch about_us error:", e);
      }
      // Bo'sh matnni Telegram rad etadi (400) — foydalanuvchi hech narsa ko'rmay qolmasin
      await sendMessage(chatId, info.trim() || "Ma'lumot hozircha kiritilmagan.", MAIN_MENU);
      return;
    }

    if (text === BTN_FAQ) {
      const faqs = await getCachedFaqs();
      if (faqs.length === 0) {
        await sendMessage(chatId, "Hozircha savollar yo'q.", MAIN_MENU);
      } else {
        const parts = buildFaqMessages(faqs);
        for (const [i, part] of parts.entries()) {
          await sendMessage(chatId, part, {
            parse_mode: "HTML",
            ...(i === parts.length - 1 ? MAIN_MENU : {}),
          });
        }
      }
      return;
    }

    if (text === BTN_BACK) {
      await setSession(chatKey, { step: "start" });
      await sendMessage(chatId, "Asosiy menyuga qaytdingiz:", MAIN_MENU);
      return;
    }

    // ─── 1: Kontakt ──────────────────────────────────────────────────────
    if (contact && sessionData.step === "request_contact") {
      await setSession(chatKey, {
        step: "request_name",
        phoneNumber: normalizeContactPhone(contact.phone_number),
        telegram_id: telegramId,
        first_name: message.from.first_name || "",
      });
      await sendMessage(
        chatId,
        "Rahmat! Iltimos, ismingizni yozib yuboring (Siz bilan muloqot qilish uchun):",
        REMOVE_KEYBOARD,
      );
      return;
    }

    // ─── 2: Ism ──────────────────────────────────────────────────────────
    if (text && sessionData.step === "request_name") {
      const products = await fetchProducts();

      if (products.length === 0) {
        await setSession(chatKey, { ...sessionData, name: text, step: "request_count" });
        await sendMessage(
          chatId,
          "Rahmat! Nechta kurka jo'jasi (dona) buyurtma qilmoqchisiz? (Faqat raqam yozing):",
          REMOVE_KEYBOARD,
        );
      } else if (deps.sendPhoto) {
        await setSession(chatKey, { ...sessionData, name: text, step: "request_product" });
        await sendMessage(chatId, "Rahmat, " + text + "! Mahsulotlarimiz 👇", REMOVE_KEYBOARD);
        await sendProductCards(chatId, products);
      } else {
        const widgetId = await trySendWidget(chatId, buildOrderWidget(products), REMOVE_KEYBOARD);
        await setSession(chatKey, {
          ...sessionData,
          name: text,
          step: "request_product",
          ...(widgetId != null ? { widget_message_id: widgetId } : {}),
        });
        if (widgetId != null) return;
        if (deps.editMessageText) {
          await sendMessage(chatId, "Rahmat, " + text + "! 👇", REMOVE_KEYBOARD);
          const picker = buildProductPicker(products);
          await sendMessage(chatId, picker.text, picker.extra);
          return;
        }
        await sendMessage(chatId, "Qaysi mahsulotni sotib olmoqchisiz? Tanlang:", {
          reply_markup: {
            keyboard: products.map((p: { name: string }) => [{ text: p.name }]),
            resize_keyboard: true,
            one_time_keyboard: true,
          },
        });
      }
      return;
    }

    // ─── 2.5: Mahsulot ───────────────────────────────────────────────────
    if (text && sessionData.step === "request_product") {
      const { data: product, error } = await pub
        .from("products")
        .select("id, price, name:name->>uz")
        .eq("published", true)
        .eq("name->>uz", text)
        .limit(1)
        .maybeSingle();
      if (error) throw error;

      if (!product) {
        await sendMessage(chatId, "Iltimos, ro'yxatdagilardan birini tanlang:");
        return;
      }

      await setSession(chatKey, {
        ...sessionData,
        step: "request_count",
        product_id: product.id,
        product_name: product.name,
        product_price: product.price ?? null,
      });
      await sendMessage(chatId, "Ajoyib tanlov! " + countPrompt(product.name), REMOVE_KEYBOARD);
      return;
    }

    // ─── 3: Soni ─────────────────────────────────────────────────────────
    if (text && sessionData.step === "request_count") {
      const count = parseInt(text.replace(/\s/g, ""), 10);
      if (isNaN(count) || count < 1 || count > MAX_QTY) {
        await sendMessage(chatId, "Iltimos, faqat raqam kiriting (Masalan: 50):");
        return;
      }
      await setSession(chatKey, { ...sessionData, step: "request_location", product_count: count });
      await sendMessage(chatId, LOCATION_PROMPT, LOCATION_KEYBOARD);
      return;
    }

    // ─── 4: Lokatsiya (oxirgi) ───────────────────────────────────────────
    if (location && sessionData.step === "request_location") {
      const { region, district } = await geocode(location.latitude, location.longitude);

      const productId = (sessionData.product_id as string) || null;
      const productCount = (sessionData.product_count as number) || 0;
      const productName = (sessionData.product_name as string) || "Noma'lum mahsulot";
      const price = productId ? ((sessionData.product_price as number | null) ?? null) : null;
      const items = productId
        ? [{
          product_id: productId,
          name: productName,
          price,
          quantity: productCount,
        }]
        : [];
      // Sayt leadlari kabi: narxsiz (yoki mahsulotsiz) bo'lsa "Narx kelishiladi", jami 0
      const total = price == null ? 0 : price * productCount;
      const hasUnpriced = price == null;

      const { error } = await crm.from("leads").insert({
        source: "telegram",
        items,
        total,
        has_unpriced: hasUnpriced,
        name: (sessionData.name as string) || "Noma'lum",
        phone: sessionData.phoneNumber,
        telegram_id: sessionData.telegram_id,
        product_id: productId,
        product_name: productName,
        product_count: productCount,
        region_name: region,
        district_name: district,
        location: { lat: location.latitude, lng: location.longitude },
        date: new Date(now()).toISOString(),
        state: "new",
        note: "Bot orqali",
      });
      if (error) throw error;

      await deleteSession(chatKey);
      const summary = buildLeadSummaryWidget({
        name: (sessionData.name as string) || "Noma'lum",
        phone: String(sessionData.phoneNumber ?? ""),
        product: productName,
        count: productCount,
        total: price == null ? null : total,
        region,
        district,
      });
      if (await trySendWidget(chatId, summary, MAIN_MENU) == null) {
        await sendMessage(chatId, LEAD_DONE_TEXT, MAIN_MENU);
      }
      return;
    }

    // ─── Chat muloqoti (mavjud lead/mijoz) yoki fallback ─────────────────
    if (text && (!session.exists || sessionData.step === "start")) {
      let targetId: string | null = null;

      const lead = await crm.from("leads").select("id").eq("telegram_id", telegramId).limit(1).maybeSingle();
      if (lead.error) throw lead.error;
      if (lead.data) {
        targetId = lead.data.id;
      } else {
        const customer = await crm
          .from("customers")
          .select("id")
          .eq("telegram_id", telegramId)
          .limit(1)
          .maybeSingle();
        if (customer.error) throw customer.error;
        if (customer.data) targetId = customer.data.id;
      }

      if (targetId) {
        const { error } = await crm.rpc("bot_append_customer_message", { p_chat_id: targetId, p_text: text });
        if (error) throw error;
      } else {
        await sendMessage(chatId, "Iltimos, menyudan foydalaning:", MAIN_MENU);
      }
    }
  }

  /** Edge Function kirish nuqtasi: har doim 200 (secret noto'g'ri bo'lsa 401). */
  return async function handler(req: Request): Promise<Response> {
    const secret = deps.webhookSecret;
    if (!secret || req.headers.get("x-telegram-bot-api-secret-token") !== secret) {
      return new Response("unauthorized", { status: 401 });
    }
    try {
      const update = await req.json();
      await handleUpdate(update);
    } catch (err) {
      log("telegramWebhook error:", err);
    }
    return new Response("ok", { status: 200 });
  };
}
