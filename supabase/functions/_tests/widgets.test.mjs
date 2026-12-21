import test from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import {
  buildFaqWidget,
  buildLeadSummaryWidget,
  buildOrderWidget,
  parseWidgetQuery,
  safeJson,
  truncateBytes,
} from "../_shared/widgets.ts";
import { createHandler } from "../_shared/bot.ts";
import { buildFaqMessages } from "../_shared/menu.ts";

const PID = "3f2b1c9e-1111-4222-8333-444455556666";

test("parseWidgetQuery: order, faq, noto'g'ri", () => {
  assert.deepEqual(parseWidgetQuery(`o:${PID}`), { kind: "order", productId: PID });
  assert.deepEqual(parseWidgetQuery(`o:${PID}:50`), { kind: "order", productId: PID }); // eski xabarlar
  assert.deepEqual(parseWidgetQuery("f:abc-1"), { kind: "faq", faqId: "abc-1" });
  assert.equal(parseWidgetQuery("o:x:abc").kind, "unknown");
  assert.equal(parseWidgetQuery(undefined).kind, "unknown");
  assert.ok(new TextEncoder().encode(`o:${PID}:100000`).length <= 64);
});

test("safeJson </script> ni qochiradi, truncateBytes chegarani saqlaydi", () => {
  assert.ok(!safeJson({ n: "</script><b>" }).includes("<"));
  const t = truncateBytes("ўзбек".repeat(400), 1024);
  assert.ok(new TextEncoder().encode(t).length <= 1024);
});

test("widget HTML zlib bilan 4 KB dan oshmaydi (odatiy ma'lumotlar)", () => {
  const products = Array.from({ length: 8 }, (_, i) => ({ id: PID, name: `Kurka jo'ja ${i}`, price: 25000 }));
  const faqs = Array.from({ length: 15 }, (_, i) => ({ id: `f${i}`, question: `Savol raqami ${i}: jo'jalar qachon yetkaziladi?` }));
  const summary = { name: "Vali", phone: "+998901234567", product: "Kurka", count: 50, total: 1250000, region: "Namangan", district: "Chust" };
  for (const w of [buildOrderWidget(products), buildFaqWidget(faqs), buildLeadSummaryWidget(summary)]) {
    const z = deflateSync(Buffer.from(w.html), { level: 9 }).length;
    assert.ok(z <= 4096, `zlib ${z} bayt`);
  }
});

function fakeClient(resolve) {
  return {
    from(table) {
      const q = { table, ops: [] };
      const b = new Proxy({}, {
        get(_, m) {
          if (m === "then") return (ok, bad) => Promise.resolve(resolve(q)).then(ok, bad);
          return (...args) => (q.ops.push([m, ...args]), b);
        },
      });
      return b;
    },
  };
}

test("bot: widget oqimi — mahsulot widget so'rovi bilan tanlanadi, lead yoziladi", async () => {
  const product = { id: PID, name: "Kurka jo'ja", price: 20000 };
  let session = null;
  const leads = [];
  const crm = fakeClient((q) => {
    const has = (m) => q.ops.find((o) => o[0] === m);
    if (q.table === "bot_sessions") {
      if (has("upsert")) session = has("upsert")[1].data;
      else if (has("delete")) session = null;
      else return { data: session ? { data: session } : null, error: null };
      return { error: null };
    }
    if (q.table === "leads") return leads.push(has("insert")[1]), { error: null };
    return { data: null, error: null };
  });
  const pub = fakeClient((q) =>
    q.ops.some((o) => o[0] === "maybeSingle") ? { data: product, error: null } : { data: [product], error: null }
  );
  const sent = [], widgets = [], answers = [], edits = [];
  const handler = createHandler({
    crm,
    pub,
    sendMessage: async (chatId, text, extra) => void sent.push({ text, extra }),
    answerCallbackQuery: async () => {},
    sendWidget: async (chatId, w) => (widgets.push(w), 100 + widgets.length),
    answerWidgetQuery: async (id, data) => void answers.push({ id, data }),
    editMessageWidgetData: async (c, m, d) => void edits.push({ m, d }),
    geocode: async () => ({ region: "Namangan", district: "Chust" }),
    webhookSecret: "s",
    log: () => {},
  });
  const post = (body) =>
    handler(new Request("http://x/", { method: "POST", headers: { "x-telegram-bot-api-secret-token": "s" }, body: JSON.stringify(body) }));
  const msg = (m) => post({ message: { chat: { id: 1 }, from: { id: 2, first_name: "A" }, ...m } });
  const wq = (data, message_id) => post({ widget_query: { id: "q" + data, from: { id: 2 }, chat: { id: 1 }, message_id, chat_instance: "c", type: { type: "data" }, data } });

  await msg({ text: "🛍 Buyurtma qilish" });
  await msg({ contact: { phone_number: "998901234567" } });
  await msg({ text: "Vali" });
  assert.equal(widgets.length, 1);
  assert.equal(session.widget_message_id, 101);

  // eski xabardagi widget rad etiladi
  await wq(`o:${PID}`, 99);
  assert.match(answers.at(-1).data, /eskirgan/);
  assert.equal(session.step, "request_product");

  await wq(`o:${PID}`, 101);
  assert.equal(answers.at(-1).data, "ok");
  assert.deepEqual(JSON.parse(edits.at(-1).d).done, { name: "Kurka jo'ja", price: 20000 });
  assert.equal(session.step, "request_count");
  assert.match(sent.at(-1).text, /Nechta Kurka jo'ja/);

  await msg({ text: "abc" });
  assert.match(sent.at(-1).text, /faqat raqam/);
  await msg({ text: "30" });
  assert.equal(session.step, "request_location");

  await msg({ location: { latitude: 41.5, longitude: 71.2 } });
  assert.equal(leads.length, 1);
  assert.equal(leads[0].product_count, 30);
  assert.equal(leads[0].total, 600000);
  assert.equal(widgets.length, 2); // xulosa kartasi
  assert.equal(session, null);
});

test("bot: sendWidget null qaytarsa eski klaviatura oqimi", async () => {
  const product = { id: PID, name: "Kurka jo'ja", price: null };
  let session = null;
  const crm = fakeClient((q) => {
    const has = (m) => q.ops.find((o) => o[0] === m);
    if (q.table === "bot_sessions") {
      if (has("upsert")) session = has("upsert")[1].data;
      else return { data: session ? { data: session } : null, error: null };
    }
    return { error: null, data: null };
  });
  const pub = fakeClient(() => ({ data: [product], error: null }));
  const sent = [];
  const handler = createHandler({
    crm, pub,
    sendMessage: async (c, text, extra) => void sent.push({ text, extra }),
    answerCallbackQuery: async () => {},
    sendWidget: async () => null,
    geocode: async () => ({}),
    webhookSecret: "s",
    log: () => {},
  });
  const msg = (m) => handler(new Request("http://x/", { method: "POST", headers: { "x-telegram-bot-api-secret-token": "s" }, body: JSON.stringify({ message: { chat: { id: 1 }, from: { id: 2 }, ...m } }) }));
  await msg({ text: "🛍 Buyurtma qilish" });
  await msg({ contact: { phone_number: "998901234567" } });
  await msg({ text: "Vali" });
  assert.deepEqual(sent.at(-1).extra.reply_markup.keyboard, [[{ text: "Kurka jo'ja" }]]);
  assert.equal(session.widget_message_id, undefined);
});

test("bot: inline tanlovchi (widget yo'q) — mahsulot, soni matn bilan, lead", async () => {
  const product = { id: PID, name: "Kurka jo'ja", price: 20000 };
  let session = null;
  const leads = [];
  const crm = fakeClient((q) => {
    const has = (m) => q.ops.find((o) => o[0] === m);
    if (q.table === "bot_sessions") {
      if (has("upsert")) session = has("upsert")[1].data;
      else if (has("delete")) session = null;
      else return { data: session ? { data: session } : null, error: null };
      return { error: null };
    }
    if (q.table === "leads") return leads.push(has("insert")[1]), { error: null };
    return { data: null, error: null };
  });
  const pub = fakeClient((q) =>
    q.ops.some((o) => o[0] === "maybeSingle") ? { data: product, error: null } : { data: [product], error: null }
  );
  const sent = [], edits = [], answers = [];
  const handler = createHandler({
    crm, pub,
    sendMessage: async (c, text, extra) => void sent.push({ text, extra }),
    answerCallbackQuery: async (id, text) => void answers.push(text),
    sendWidget: async () => null,
    editMessageText: async (c, m, text, extra) => void edits.push({ m, text, extra }),
    geocode: async () => ({ region: "Namangan", district: "Chust" }),
    webhookSecret: "s",
    log: (...a) => console.error(...a),
  });
  const post = (body) =>
    handler(new Request("http://x/", { method: "POST", headers: { "x-telegram-bot-api-secret-token": "s" }, body: JSON.stringify(body) }));
  const msg = (m) => post({ message: { chat: { id: 1 }, from: { id: 2, first_name: "A" }, ...m } });
  const cb = (data) => post({ callback_query: { id: "c", data, message: { chat: { id: 1 }, message_id: 55 } } });

  await msg({ text: "🛍 Buyurtma qilish" });
  await msg({ contact: { phone_number: "998901234567" } });
  await msg({ text: "Vali" });
  const kb = sent.at(-1).extra.reply_markup.inline_keyboard;
  assert.equal(kb[0][0].callback_data, `op:${PID}`);
  for (const row of kb) for (const b of row) assert.ok(Buffer.byteLength(b.callback_data) <= 64);

  await cb(`op:${PID}`);
  assert.match(edits.at(-1).text, /Tanlandi/);
  assert.equal(session.step, "request_count");
  assert.match(sent.at(-1).text, /Nechta Kurka jo'ja/);

  await cb(`op:${PID}`); // eskirgan forma
  assert.match(answers.at(-1), /eskirgan/);

  await msg({ text: "50" });
  assert.equal(session.step, "request_location");

  await msg({ location: { latitude: 41.5, longitude: 71.2 } });
  assert.equal(leads.length, 1);
  assert.equal(leads[0].product_count, 50);
  assert.equal(leads[0].total, 1000000);
});

test("bot: inline tanlovchida bekor qilish", async () => {
  let session = { step: "request_product", name: "V" };
  const crm = fakeClient((q) => {
    const has = (m) => q.ops.find((o) => o[0] === m);
    if (q.table === "bot_sessions") {
      if (has("upsert")) session = has("upsert")[1].data;
      else return { data: { data: session }, error: null };
    }
    return { error: null, data: null };
  });
  const sent = [];
  const handler = createHandler({
    crm, pub: fakeClient(() => ({ data: [], error: null })),
    sendMessage: async (c, text) => void sent.push(text),
    answerCallbackQuery: async () => {},
    editMessageText: async () => {},
    geocode: async () => ({}), webhookSecret: "s", log: () => {},
  });
  await handler(new Request("http://x/", { method: "POST", headers: { "x-telegram-bot-api-secret-token": "s" },
    body: JSON.stringify({ callback_query: { id: "c", data: "ox", message: { chat: { id: 1 }, message_id: 5 } } }) }));
  assert.equal(session.step, "start");
  assert.equal(sent.at(-1), "Asosiy menyu:");
});

test("bot: mahsulot kartalari (rasm + nom + Tanlash), soni matn bilan", async () => {
  const products = [
    { id: PID, name: "Kurka jo'ja", price: 20000, images: [{ src: "/images/a.jpg" }] },
    { id: "p3", name: "Rasmsiz", price: null, images: [] },
  ];
  let session = null;
  const crm = fakeClient((q) => {
    const has = (m) => q.ops.find((o) => o[0] === m);
    if (q.table === "bot_sessions") {
      if (has("upsert")) session = has("upsert")[1].data;
      else return { data: session ? { data: session } : null, error: null };
    }
    return { error: null, data: null };
  });
  const photos = [], sent = [];
  const handler = createHandler({
    crm,
    pub: fakeClient((q) =>
      q.ops.some((o) => o[0] === "maybeSingle") ? { data: products[0], error: null } : { data: products, error: null }
    ),
    sendMessage: async (c, text, extra) => void sent.push({ text, extra }),
    answerCallbackQuery: async () => {},
    sendWidget: async () => 1, // kartalar widgetdan ustun
    sendPhoto: async (c, url, caption, extra) => (photos.push({ url, caption, extra }), true),
    geocode: async () => ({}), webhookSecret: "s", log: () => {},
  });
  const post = (body) => handler(new Request("http://x/", { method: "POST", headers: { "x-telegram-bot-api-secret-token": "s" }, body: JSON.stringify(body) }));
  const msg = (m) => post({ message: { chat: { id: 1 }, from: { id: 2 }, ...m } });
  await msg({ text: "🛍 Buyurtma qilish" });
  await msg({ contact: { phone_number: "998901234567" } });
  await msg({ text: "Vali" });
  assert.equal(photos.length, 1);
  assert.equal(photos[0].url, "https://kurka.uz/images/a.jpg");
  assert.equal(photos[0].caption, "<b>Kurka jo'ja</b>\n20 000 so'm");
  assert.equal(photos[0].extra.reply_markup.inline_keyboard[0][0].callback_data, `op:${PID}`);
  assert.ok(sent.some((m) => m.text === "<b>Rasmsiz</b>\nNarx kelishiladi")); // rasmsiz -> matnli karta
  assert.equal(session.step, "request_product");

  await post({ callback_query: { id: "c", data: `op:${PID}`, message: { chat: { id: 1 }, message_id: 7, photo: [{}] } } });
  assert.equal(session.step, "request_count");
  assert.match(sent.at(-1).text, /Nechta Kurka jo'ja/);
  await msg({ text: "25" });
  assert.equal(session.step, "request_location");
  assert.equal(session.product_count, 25);
});

test("buildFaqMessages: expandable blockquote, HTML escape, 3800 belgidan bo'linadi", () => {
  const [one] = buildFaqMessages([{ question: "Narx <qancha>?", answer: "A & B" }]);
  assert.match(one, /<b>1\. Narx &lt;qancha&gt;\?<\/b>\n<blockquote expandable>A &amp; B<\/blockquote>/);
  const many = buildFaqMessages(Array.from({ length: 30 }, (_, i) => ({ question: `Savol ${i}`, answer: "x".repeat(300) })));
  assert.ok(many.length > 1);
  for (const m of many) assert.ok(m.length <= 3800);
  assert.equal(many.join("").match(/<blockquote expandable>/g).length, 30);
});
