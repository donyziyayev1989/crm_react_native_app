import { normalizeText, runVoiceTool, searchCustomers, type ToolContext } from "../voice_tools";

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
