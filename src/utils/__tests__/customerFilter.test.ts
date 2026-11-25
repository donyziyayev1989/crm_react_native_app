import { activeFilterCount, emptyCustomerFilter, filterCustomers } from "../customerFilter";

const list = [
  { id: "1", name: "Alisher Karimov", phone: "+998 90 123 45 67", region_name: "Toshkent shahri", order_ids: ["L1"], tag_ids: ["T1"] },
  { id: "2", name: "O'tkir Rahimov", phone: "998911112233", region_name: "Farg'ona viloyati", order_ids: [], tag_ids: [] },
  { id: "3", name: "Bobur", phone: "", region_name: "Fargʻona viloyati", order_ids: ["L1", "L2"], tag_ids: ["T2"] },
];
const f = (o: Partial<typeof emptyCustomerFilter>) => ({ ...emptyCustomerFilter, ...o });
const ids = (r: { id: string }[]) => r.map((c) => c.id);

describe("filterCustomers", () => {
  it("bo'sh filtr hammasini qaytaradi", () => {
    expect(ids(filterCustomers(list, emptyCustomerFilter))).toEqual(["1", "2", "3"]);
  });
  it("ism ichidan, katta-kichik harf farqsiz", () => {
    expect(ids(filterCustomers(list, f({ q: "karim" })))).toEqual(["1"]);
  });
  it("apostrofsiz yozilgan ism ham topiladi", () => {
    expect(ids(filterCustomers(list, f({ q: "otkir" })))).toEqual(["2"]);
  });
  it("telefon raqami qismi bo'yicha (bo'shliqlar e'tiborsiz)", () => {
    expect(ids(filterCustomers(list, f({ q: "123 45" })))).toEqual(["1"]);
  });
  it("2 ta raqam telefon bo'yicha qidirmaydi", () => {
    expect(ids(filterCustomers(list, f({ q: "90" })))).toEqual([]);
  });
  it("partiya, viloyat (yozilish farqi bilan) va teg birga", () => {
    expect(ids(filterCustomers(list, f({ lotId: "L1" })))).toEqual(["1", "3"]);
    expect(ids(filterCustomers(list, f({ region: "Farg'ona viloyati" })))).toEqual(["2", "3"]);
    expect(ids(filterCustomers(list, f({ lotId: "L1", region: "Farg'ona viloyati", tagId: "T2" })))).toEqual(["3"]);
  });
  it("activeFilterCount qidiruv matnini hisoblamaydi", () => {
    expect(activeFilterCount(f({ q: "x", lotId: "L1", tagId: "T1" }))).toBe(2);
  });
});
