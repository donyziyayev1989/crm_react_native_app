// Telegram Bot API yordamchilari (fetch injeksiya qilinadi, base URL sozlanadi — testlarda mock).

import type { WidgetPayload } from "./widgets.ts";

export interface TelegramApi {
  sendMessage: (chatId: number | string, text: string, extra?: Record<string, unknown>) => Promise<void>;
  answerCallbackQuery: (id: string, text?: string) => Promise<void>;
  /** Bot API 10.4. Muvaffaqiyatda message_id, aks holda null (chaqiruvchi eski oqimga qaytadi). */
  sendWidget: (chatId: number | string, widget: WidgetPayload, extra?: Record<string, unknown>) => Promise<number | null>;
  answerWidgetQuery: (id: string, data?: string) => Promise<void>;
  editMessageWidgetData: (chatId: number | string, messageId: number, chatData: string) => Promise<void>;
  editMessageText: (
    chatId: number | string,
    messageId: number,
    text: string,
    extra?: Record<string, unknown>,
  ) => Promise<void>;
  /** Rasm (URL) + izoh + extra (reply_markup va h.k.). Muvaffaqiyatda true. */
  sendPhoto: (chatId: number | string, photo: string, caption: string, extra?: Record<string, unknown>) => Promise<boolean>;
}

export function createTelegramApi(
  token: string | undefined,
  base = "https://api.telegram.org",
  fetchImpl: typeof fetch = fetch,
  log: (...args: unknown[]) => void = console.error,
): TelegramApi {
  // deno-lint-ignore no-explicit-any
  const call = async (method: string, body: Record<string, unknown>): Promise<any> => {
    try {
      const res = await fetchImpl(`${base}/bot${token}/${method}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        log(`${method} Error:`, res.status, await res.text());
        return null;
      }
      const json = await res.json().catch(() => null);
      return json?.result ?? null;
    } catch (err) {
      log(`${method} Error:`, (err as Error).message);
      return null;
    }
  };
  return {
    sendMessage: async (chat_id, text, extra = {}) => void (await call("sendMessage", { chat_id, text, ...extra })),
    answerCallbackQuery: async (callback_query_id, text = "") =>
      void (await call("answerCallbackQuery", { callback_query_id, text })),
    sendWidget: async (chat_id, widget, extra = {}) => {
      const msg = await call("sendWidget", { chat_id, ...widget, ...extra });
      return typeof msg?.message_id === "number" ? msg.message_id : null;
    },
    answerWidgetQuery: async (widget_query_id, data) =>
      void (await call("answerWidgetQuery", data == null ? { widget_query_id } : { widget_query_id, data })),
    editMessageWidgetData: async (chat_id, message_id, chat_data) =>
      void (await call("editMessageWidgetData", { chat_id, message_id, chat_data })),
    editMessageText: async (chat_id, message_id, text, extra = {}) =>
      void (await call("editMessageText", { chat_id, message_id, text, ...extra })),
    sendPhoto: async (chat_id, photo, caption, extra = {}) =>
      (await call("sendPhoto", { chat_id, photo, caption, ...extra })) != null,
  };
}
