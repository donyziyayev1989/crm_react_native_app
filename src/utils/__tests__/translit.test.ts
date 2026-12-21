import { filterCustomers, emptyCustomerFilter } from "../customerFilter";
import { toLatin } from "../translit";
import { searchCustomers } from "../voice_tools";

describe("toLatin", () => {
  it("o'zbek kirill ismlar", () => {
    expect(toLatin("Шерзод Ғуломов")).toBe("Sherzod G'ulomov");
    expect(toLatin("Ўткир Қодиров")).toBe("O'tkir Qodirov");
    expect(toLatin("Елена Сергеевна")).toBe("Yelena Sergeevna");
    expect(toLatin("Ҳасан Чориев")).toBe("Hasan Choriev");
  });
  it("lotin matn o'zgarmaydi", () => {
    expect(toLatin("Alisher 90")).toBe("Alisher 90");
    expect(toLatin(null)).toBe("");
  });
});

describe("kirill ism lotin so'rov bilan topiladi", () => {
  const list = [{ id: "1", name: "Шерзод", phone: "", region_name: "", order_ids: [], tag_ids: [] }];
  it("ro'yxat qidiruvi", () => {
    expect(filterCustomers(list, { ...emptyCustomerFilter, q: "sherzod" })).toHaveLength(1);
  });
  it("ovozli qidiruv", () => {
    expect(searchCustomers(list as any, "Sherzod")).toHaveLength(1);
  });
});
