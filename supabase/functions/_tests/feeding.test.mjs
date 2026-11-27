import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildDigestMessages,
  buildFeedingMessages,
  dueReminders,
  isSoldOut,
  lotDay,
  parseNotifyHour,
  tashkentHour,
  tashkentToday,
} from "../_shared/feeding.ts";

test("feeding: tashkentToday UTC+5 bo'yicha sanani beradi", () => {
  assert.equal(tashkentToday(new Date("2026-11-25T20:00:00Z")), "2026-11-26");
  assert.equal(tashkentToday(new Date("2026-11-25T18:59:00Z")), "2026-11-25");
});

test("feeding: lotDay kunlarni hisoblaydi", () => {
  assert.equal(lotDay("2026-11-25", "2026-11-25"), 1);
  assert.equal(lotDay("2026-11-20T19:30:00Z", "2026-11-21"), 1);
  assert.equal(lotDay("2026-11-20", "2026-11-25"), 6);
  assert.ok(lotDay("2026-11-30", "2026-11-25") < 1);
  assert.equal(lotDay("abc", "2026-11-25"), null);
});

test("feeding: dueReminders partiya bo'yicha guruhlaydi, kelajak partiyani o'tkazadi", () => {
  const lots = [
    { id: "l1", name: "A", date: "2026-11-23" },
    { id: "l2", name: "B", date: "2026-12-01" },
    { id: "l3", name: "C", date: "abc" },
  ];
  const steps = [
    { id: "s1", day: 3, title: "Vaksina" },
    { id: "s2", day: 3, title: "Vitamin", note: "x" },
    { id: "s3", day: 5, title: "Boshqa" },
    { id: "s4", day: 0, title: "Nol" },
  ];
  const r = dueReminders(lots, steps, "2026-11-25");
  assert.equal(r.length, 1);
  assert.equal(r[0].lotId, "l1");
  assert.equal(r[0].lotName, "A");
  assert.equal(r[0].day, 3);
  assert.equal(r[0].steps.length, 2);
});

test("feeding: buildFeedingMessages matn va data", () => {
  const [m] = buildFeedingMessages(
    { lotId: "l1", lotName: "A", day: 3, steps: [{ id: "s1", day: 3, title: "Vaksina" }] },
    ["ExponentPushToken[a]"],
  );
  assert.equal(m.title, "A partiya — 3-kun");
  assert.equal(m.body, "A partiya jo'jalariga 3-kun: Vaksina zarur");
  assert.deepEqual(m.data, { type: "feeding", lotId: "l1" });
  assert.equal(m.channelId, "leads");
  assert.equal(m.to, "ExponentPushToken[a]");
});

test("feeding: lotDay mavjud bo'lmagan sanani rad etadi", () => {
  assert.equal(lotDay("2026-02-30", "2026-03-05"), null);
});

test("feeding: buildFeedingMessages ikki qadam vergul bilan", () => {
  const [m] = buildFeedingMessages(
    {
      lotId: "l1",
      lotName: "A",
      day: 3,
      steps: [
        { id: "s1", day: 3, title: "Vaksina" },
        { id: "s2", day: 3, title: "Vitamin" },
      ],
    },
    ["ExponentPushToken[a]"],
  );
  assert.equal(m.body, "A partiya jo'jalariga 3-kun: Vaksina, Vitamin zarur");
});

test("feeding: tashkentHour UTC+5 bo'yicha soatni beradi", () => {
  assert.equal(tashkentHour(new Date("2026-11-25T03:00:00Z")), 8);
  assert.equal(tashkentHour(new Date("2026-11-25T19:30:00Z")), 0);
});

test("feeding: parseNotifyHour faqat 0..23 butun son, aks holda 8", () => {
  assert.equal(parseNotifyHour("7"), 7);
  assert.equal(parseNotifyHour("23"), 23);
  assert.equal(parseNotifyHour("0"), 0);
  assert.equal(parseNotifyHour("24"), 8);
  assert.equal(parseNotifyHour("abc"), 8);
  assert.equal(parseNotifyHour(undefined), 8);
  assert.equal(parseNotifyHour("7.5"), 8);
});

test("feeding: isSoldOut sotilgan va yo'qolganlarni hisobga oladi", () => {
  assert.equal(isSoldOut({ product_count: 100, lost_products: 5 }, 95), true);
  assert.equal(isSoldOut({ product_count: 100, lost_products: 5 }, 94), false);
  assert.equal(isSoldOut({ product_count: 0 }, 0), false);
  assert.equal(isSoldOut({ product_count: null }, 10), false);
});

test("feeding: buildDigestMessages kun bo'yicha tartiblaydi va kechikishni yozadi", () => {
  const [m] = buildDigestMessages(
    {
      lotId: "l1",
      lotName: "A",
      items: [
        { day: 5, title: "Vitamin", lateDays: 0 },
        { day: 3, title: "Vaksina", lateDays: 2 },
      ],
    },
    ["ExponentPushToken[a]"],
  );
  assert.equal(m.title, "A partiya — boqish vazifalari");
  assert.equal(m.body, "A partiya jo'jalariga: 3-kun Vaksina (2 kun kechikdi), 5-kun Vitamin");
  assert.deepEqual(m.data, { type: "feeding", lotId: "l1" });
  assert.equal(m.channelId, "leads");
  assert.equal(m.to, "ExponentPushToken[a]");
});

import { resolveLotFeeding, tokensFor } from "../_shared/feeding.ts";

test("feeding: resolveLotFeeding standart qiymatlarga qaytadi", () => {
  const ids = new Set(["t1", "t2"]);
  assert.deepEqual(resolveLotFeeding(undefined, "t1", 8, ids), { templateId: "t1", responsibleId: null, hour: 8 });
  assert.deepEqual(
    resolveLotFeeding({ id: "l", template_id: "t2", responsible_id: "u1", notify_hour: 6 }, "t1", 8, ids),
    { templateId: "t2", responsibleId: "u1", hour: 6 },
  );
  // o'chirilgan shablon / yaroqsiz soat
  assert.deepEqual(
    resolveLotFeeding({ id: "l", template_id: "gone", notify_hour: 30 }, "t1", 8, ids),
    { templateId: "t1", responsibleId: null, hour: 8 },
  );
});

test("feeding: tokensFor javobgar bo'yicha filtrlaydi", () => {
  const rows = [{ token: "a", user_id: "u1" }, { token: "b", user_id: "u2" }, { token: "c", user_id: "u1" }];
  assert.deepEqual(tokensFor(rows, null), ["a", "b", "c"]);
  assert.deepEqual(tokensFor(rows, "u1"), ["a", "c"]);
  assert.deepEqual(tokensFor(rows, "u3"), []);
});
