// Bot matnlari va klaviaturalari (functions/index.js dan o'zgarishsiz).

export const BTN_ORDER = "🛍 Buyurtma qilish";
export const BTN_FAQ = "❓ Eng ko'p beriladigan savollar";
export const BTN_ABOUT = "ℹ️ Biz haqimizda";
export const BTN_BACK = "⬅️ Orqaga";

export const MAIN_MENU = {
  reply_markup: {
    keyboard: [[{ text: BTN_ORDER }], [{ text: BTN_FAQ }], [{ text: BTN_ABOUT }]],
    resize_keyboard: true,
  },
};

export const WELCOME_TEXT =
  "Assalomu alaykum! Bizning botimizga xush kelibsiz. Iltimos, kerakli bo'limni tanlang:";

export const HELP_TEXT =
  "Sizga qanday yordam bera olamiz?\n\n- Buyurtma berish uchun '🛍 Buyurtma qilish' tugmasini bosing.\n- Biz haqimizda bilish uchun 'ℹ️ Biz haqimizda' tugmasini bosing.\n- Savollarga javob olish uchun '❓ Eng ko'p beriladigan savollar' tugmasini bosing.";

export const CONTACT_PROMPT = "Buyurtma berish uchun telefon raqamingizni yuboring (Pastdagi tugmani bosing):";

export const CONTACT_KEYBOARD = {
  reply_markup: {
    keyboard: [[{ text: "📞 Telefon raqamni yuborish", request_contact: true }], [{ text: BTN_BACK }]],
    resize_keyboard: true,
    one_time_keyboard: true,
  },
};

export const LOCATION_PROMPT =
  "Rahmat! Endi hozir turgan manzilingizni (lokatsiya) yuboring (Pastdagi tugmani bosing):";

export const LOCATION_KEYBOARD = {
  reply_markup: {
    keyboard: [[{ text: "📍 Lokatsiyani yuborish", request_location: true }]],
    resize_keyboard: true,
    one_time_keyboard: true,
  },
};

export const REMOVE_KEYBOARD = { reply_markup: { remove_keyboard: true } };

export const LEAD_DONE_TEXT =
  "🎉 Rahmat! Buyurtmangiz qabul qilindi. Tez orada operatorlarimiz siz bilan bog'lanishadi.";

export interface Faq {
  id: string;
  question: string;
  answer: string;
}

/** FAQ ro'yxati matni va 5 tadan qatorlangan inline tugmalar. */
export function buildFaqList(faqs: Faq[]) {
  let text = "❓ *Tez-tez beriladigan savollar*\n\n";
  const rows: { text: string; callback_data: string }[][] = [];
  let row: { text: string; callback_data: string }[] = [];

  faqs.forEach((faq, index) => {
    const num = index + 1;
    text += `*${num}.* ${faq.question}\n\n`;
    row.push({ text: String(num), callback_data: `faq_${faq.id}` });
    if (row.length === 5) {
      rows.push(row);
      row = [];
    }
  });
  if (row.length > 0) rows.push(row);

  text += "*Javobni ko'rish uchun tegishli raqamni bosing:*";
  return { text, extra: { parse_mode: "Markdown", reply_markup: { inline_keyboard: rows } } };
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Telegram xabar matni chegarasi 4096 belgi; zaxira bilan. */
const FAQ_MSG_LIMIT = 3800;

/**
 * FAQ chatning o'zida: har savol qalin, javobi `<blockquote expandable>` ichida (Telegram uni
 * yig'ilgan holda ko'rsatadi, bosilganda ochiladi). Uzun ro'yxat bir nechta HTML xabarga bo'linadi.
 */
export function buildFaqMessages(faqs: Pick<Faq, "question" | "answer">[]): string[] {
  const header =
    "❓ <b>Ko'p beriladigan savollar</b>\n<i>Javobni ko'rish uchun savol ostidagi blokni bosing.</i>";
  const blocks = faqs
    .filter((f) => f.question?.trim() && f.answer?.trim())
    .map((f, i) => {
      const answer = escapeHtml(f.answer.trim()).slice(0, FAQ_MSG_LIMIT - 400);
      return `<b>${i + 1}. ${escapeHtml(f.question.trim())}</b>\n<blockquote expandable>${answer}</blockquote>`;
    });
  const messages: string[] = [];
  let cur = header;
  for (const b of blocks) {
    if (cur.length + b.length + 2 > FAQ_MSG_LIMIT) {
      messages.push(cur);
      cur = b;
    } else cur += `\n\n${b}`;
  }
  messages.push(cur);
  return messages;
}

export const buildFaqAnswer = (faq: Faq) => `❓ *${faq.question}*\n\n✅ ${faq.answer}`;

/** Telegram contact.phone_number → "+998..." */
export function normalizeContactPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  return "+" + digits;
}
