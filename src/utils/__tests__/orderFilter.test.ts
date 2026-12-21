import { activeOrderFilterCount, emptyOrderFilter, filterOrders } from "../orderFilter";

const customers = new Map([
  ["c1", { name: "Alisher Karimov", phone: "+998 90 123 45 67" }],
  ["c2", { name: "O'tkir Rahimov", phone: "998911112233" }],
]);
const list = [
  { id: "1", customer_id: "c1", lotId: "L1", product_id: "P1", region_name: "Toshkent shahri", state: "new", note: "" },
  { id: "2", customer_id: "c2", lotId: "L2", product_id: "P2", region_name: "Farg'ona viloyati", state: "done", district_name: "Quva" },
  { id: "3", customer_id: "c2", lotId: "L1", product_id: "P1", region_name: "Fargʻona viloyati", state: "", note: "kech keladi" },
];
const f = (o: Partial<typeof emptyOrderFilter>) => ({ ...emptyOrderFilter, ...o });
const ids = (r: { id: string }[]) => r.map((o) => o.id);

describe("filterOrders", () => {
  it("bo'sh filtr hammasini qaytaradi", () => {
    expect(ids(filterOrders(list, emptyOrderFilter, customers))).toEqual(["1", "2", "3"]);
  });
  it("mijoz ismi, apostrofsiz", () => {
    expect(ids(filterOrders(list, f({ q: "otkir" }), customers))).toEqual(["2", "3"]);
  });
  it("telefon, tuman va izoh", () => {
    expect(ids(filterOrders(list, f({ q: "123 45" }), customers))).toEqual(["1"]);
    expect(ids(filterOrders(list, f({ q: "quva" }), customers))).toEqual(["2"]);
    expect(ids(filterOrders(list, f({ q: "kech" }), customers))).toEqual(["3"]);
  });
  it("partiya, mahsulot, viloyat, holat (bo'sh holat = new)", () => {
    expect(ids(filterOrders(list, f({ lotId: "L1", productId: "P1" }), customers))).toEqual(["1", "3"]);
    expect(ids(filterOrders(list, f({ region: "Farg'ona viloyati" }), customers))).toEqual(["2", "3"]);
    expect(ids(filterOrders(list, f({ state: "new" }), customers))).toEqual(["1", "3"]);
  });
  it("faol filtrlar soni", () => {
    expect(activeOrderFilterCount(f({ q: "x", lotId: "L1", state: "done" }))).toBe(2);
  });
});
