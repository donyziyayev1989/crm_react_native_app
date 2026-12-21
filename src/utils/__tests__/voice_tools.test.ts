import { filterCalls, findStaff, normalizeText, runVoiceTool, searchCustomers, type CallEntry, type ToolContext } from "../voice_tools";

const customers = [
  { id: "c1", name: "Alisher Karimov", phone: "998901234567", region_name: "Toshkent", district_name: "Chilonzor" },
  { id: "c2", name: "Dilnoza", phone: "998935550011", region_name: "Samarqand", district_name: "Urgut" },
  { id: "c3", name: "Alisher Qodirov", phone: "998971112233", region_name: "Farg'ona", district_name: "" },
].map((c) => ({ user_id: "", tag_ids: [], note: "", rates: 0, order_ids: [], ...c }));

const ctx: ToolContext = {
  customers,
  customersById: Object.fromEntries(customers.map((c) => [c.id, c])),
  products: [{ id: "p1", name: "Kurka", price: 90000 }],
  lots: [
    { id: "l1", name: "Partiya 1", date: "2026-10-01", product_count: 100, lost_products: 5 },
    { id: "l2", name: "Partiya 2", date: "2026-12-01", product_count: 50, lost_products: 0 },
  ],
  listOrders: async () => [],
  sumLotOrders: async () => 30,
};

describe("searchCustomers", () => {
  it("ism bo'yicha", () => expect(searchCustomers(customers, "alisher").map((c) => c.id)).toEqual(["c1", "c3"]));
  it("ism + joy", () => expect(searchCustomers(customers, "Alisher Toshkent").map((c) => c.id)).toEqual(["c1"]));
  it("telefon qismi", () => expect(searchCustomers(customers, "555 00 11").map((c) => c.id)).toEqual(["c2"]));
  it("apostrof variantlari", () => expect(searchCustomers(customers, "Fargʻona").map((c) => c.id)).toEqual(["c3"]));
  it("topilmasa bo'sh", () => expect(searchCustomers(customers, "Bobur")).toEqual([]));
});

describe("runVoiceTool", () => {
  it("normalizeText", () => expect(normalizeText("  O‘ZBEK  ")).toBe("o'zbek"));

  it("lot_summary qoldiqni hisoblaydi", async () => {
    const r = await runVoiceTool("lot_summary", { lot_id: "l1" }, ctx);
    expect(r.response).toMatchObject({ ordered: 30, lost: 5, remaining: 65 });
  });

  it("propose_order noto'g'ri id ni rad etadi", async () => {
    const r = await runVoiceTool("propose_order", { customer_id: "x" }, ctx);
    expect(r.action).toBeUndefined();
    expect(r.response.error).toBeDefined();
  });

  it("propose_order qoralama qaytaradi, sonlarni o'giradi", async () => {
    const r = await runVoiceTool(
      "propose_order",
      { customer_id: "c1", product_id: "p1", lot_id: "l2", product_count: "12" },
      ctx,
    );
    expect(r.action).toEqual({
      kind: "order_draft",
      draft: expect.objectContaining({ customer_id: "c1", product_id: "p1", lot_id: "l2", product_count: 12 }),
    });
  });

  it("propose_customer telefonni raqamlarga keltiradi", async () => {
    const r = await runVoiceTool("propose_customer", { name: "Bobur", phone: "+998 90 111-22-33" }, ctx);
    expect(r.action).toEqual({ kind: "customer_draft", draft: expect.objectContaining({ phone: "998901112233" }) });
  });

  it("open_screen id talab qiladi", async () => {
    expect((await runVoiceTool("open_screen", { screen: "customer" }, ctx)).action).toBeUndefined();
    expect((await runVoiceTool("open_screen", { screen: "leads" }, ctx)).action).toEqual({ kind: "open", screen: "leads", id: undefined });
  });

  it("noma'lum tool", async () => {
    expect((await runVoiceTool("drop_table", {}, ctx)).response.error).toBeDefined();
  });
});

const calls: CallEntry[] = [
  { phone: "+998901234567", contact: "", type: "incoming", timestamp: 3000, duration: 40 },
  { phone: "901112233", contact: "Bobur aka", type: "missed", timestamp: 2000, duration: 0 },
  { phone: "+998935550011", contact: "Dilnoza opa", type: "outgoing", timestamp: 4000, duration: 12 },
  { phone: "998977776645", contact: "", type: "incoming", timestamp: 1000, duration: 5 },
];

describe("filterCalls", () => {
  it("yangilari birinchi, mijoz biriktiriladi", () => {
    const r = filterCalls(calls, customers);
    expect(r.map((c) => c.timestamp)).toEqual([4000, 3000, 2000, 1000]);
    expect(r[0].customer?.id).toBe("c2");
    expect(r[1].customer?.id).toBe("c1");
    expect(r[2].customer).toBeUndefined();
  });
  it("oxirgi qo'ng'iroq (limit 1)", () => expect(filterCalls(calls, customers, { limit: 1 })[0].timestamp).toBe(4000));
  it("tur bo'yicha", () =>
    expect(filterCalls(calls, customers, { type: "missed" }).map((c) => c.contact)).toEqual(["Bobur aka"]));
  it("raqam qismi", () =>
    expect(filterCalls(calls, customers, { query: "66 45" }).map((c) => c.timestamp)).toEqual([1000]));
  it("kontakt nomi", () =>
    expect(filterCalls(calls, customers, { query: "bobur" }).map((c) => c.timestamp)).toEqual([2000]));
  it("mijoz ismi", () =>
    expect(filterCalls(calls, customers, { query: "alisher" }).map((c) => c.timestamp)).toEqual([3000]));
});

describe("search_calls tool", () => {
  it("qurilmada yo'q bo'lsa xato", async () => {
    expect((await runVoiceTool("search_calls", {}, ctx)).response.error).toBeTruthy();
  });
  it("natija + action", async () => {
    const r = await runVoiceTool("search_calls", { type: "incoming", limit: 1 }, { ...ctx, loadCalls: async () => calls });
    expect(r.response).toMatchObject({ count: 1, calls: [{ customer_id: "c1", customer_name: "Alisher Karimov" }] });
    expect(r.action).toMatchObject({ kind: "calls" });
  });
  it("ruxsat berilmasa xato matni qaytadi", async () => {
    const r = await runVoiceTool("search_calls", {}, { ...ctx, loadCalls: async () => { throw new Error("Ruxsat yo'q"); } });
    expect(r.response.error).toBe("Ruxsat yo'q");
  });
});

describe("propose_* joy nomlari", () => {
  const placeCtx: ToolContext = {
    ...ctx,
    regions: [{ id: "samarqand", name: "Samarqand" }],
    districts: [{ id: "d3", name: "Urgut", regionId: "Samarqand" }],
  };
  it("mijoz qoralamasida rasmiy nomlar", async () => {
    const res = await runVoiceTool("propose_customer", { name: "Ali", region_name: "Samarqand viloyati", district_name: "Urgut tumani" }, placeCtx);
    expect(res.action).toMatchObject({ kind: "customer_draft", draft: { region_name: "Samarqand", district_name: "Urgut" } });
    expect(res.response.warning).toBeUndefined();
  });
  it("buyurtma qoralamasida yangi mijoz joyi", async () => {
    const res = await runVoiceTool("propose_order", { customer_name: "Ali", district_name: "Urgut" }, placeCtx);
    expect(res.action).toMatchObject({ draft: { region_name: "Samarqand", district_name: "Urgut" } });
  });
  it("topilmasa warning", async () => {
    const res = await runVoiceTool("propose_customer", { name: "Ali", region_name: "Marsdaryo" }, placeCtx);
    expect(String(res.response.warning)).toContain("Marsdaryo");
  });
});

describe("mas'ul xodim bo'yicha", () => {
  const users = [
    { id: "u1", name: "Dilshod Rahimov", email: "dilshod@kurka.uz", role: "operator" },
    { id: "u2", name: "Aziza", email: "aziza@kurka.uz", role: "admin" },
    { id: "u3", name: "Dilshod Karimov", email: "dk@kurka.uz", role: "operator" },
  ];
  const staffCustomers = customers.map((c, i) => ({ ...c, user_id: ["u1", "u2", "u1"][i] }));
  const sctx: ToolContext = { ...ctx, users, customers: staffCustomers };

  it("findStaff: to'liq ism, qism, qo'shimcha", () => {
    expect(findStaff(users, "Dilshod Rahimov").map((u) => u.id)).toEqual(["u1"]);
    expect(findStaff(users, "dilshod").map((u) => u.id)).toEqual(["u1", "u3"]);
    expect(findStaff(users, "Azizaning").map((u) => u.id)).toEqual(["u2"]);
    expect(findStaff(users, "Rahimov").map((u) => u.id)).toEqual(["u1"]);
  });
  it("search_customers: staff bo'yicha", async () => {
    const r = await runVoiceTool("search_customers", { staff: "Rahimov" }, sctx);
    expect(r.response).toMatchObject({ staff: "Dilshod Rahimov", staff_total: 2 });
    expect((r.response.customers as any[]).map((c) => c.id)).toEqual(["c1", "c3"]);
  });
  it("search_customers: staff + query", async () => {
    const r = await runVoiceTool("search_customers", { staff: "Dilshod Rahimov", query: "Qodirov" }, sctx);
    expect((r.response.customers as any[]).map((c) => c.id)).toEqual(["c3"]);
  });
  it("noaniq xodim → ro'yxat bilan xato", async () => {
    const r = await runVoiceTool("search_orders", { staff: "Dilshod" }, sctx);
    expect(String(r.response.error)).toContain("bir nechta");
    expect((r.response.staff as any[]).map((u) => u.id)).toEqual(["u1", "u3"]);
  });
  it("topilmagan xodim → barcha xodimlar", async () => {
    const r = await runVoiceTool("search_orders", { staff: "Bekzod" }, sctx);
    expect((r.response.staff as any[]).length).toBe(3);
  });
  it("search_orders: user_id filtrga uzatiladi, javobda mas'ul", async () => {
    let got: any;
    const r = await runVoiceTool("search_orders", { staff: "Aziza" }, {
      ...sctx,
      listOrders: async (f) => {
        got = f;
        return [{ id: "o1", date: "2026-12-01", customer_id: "c2", lotId: "l1", product_id: "p1", product_count: 3, product_price: 1, state: "new", user_id: "u2" } as any];
      },
    });
    expect(got.user_id).toBe("u2");
    expect((r.response.orders as any[])[0].staff).toBe("Aziza");
  });
  it("list_staff", async () => {
    expect(((await runVoiceTool("list_staff", {}, sctx)).response.staff as any[]).length).toBe(3);
  });
});
