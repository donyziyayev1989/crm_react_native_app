import { resolvePlace } from "../regions";

const regions = [
  { id: "toshkent_sh", name: "Toshkent shahri" },
  { id: "toshkent_v", name: "Toshkent viloyati" },
  { id: "fargona", name: "Farg'ona" },
  { id: "samarqand", name: "Samarqand" },
  { id: "qoraqalpogiston", name: "Qoraqalpog'iston Respublikasi" },
];
const districts = [
  { id: "d1", name: "Chilonzor", regionId: "Toshkent sh." },
  { id: "d2", name: "Zangiota", regionId: "Toshkent vil." },
  { id: "d3", name: "Urgut", regionId: "Samarqand" },
  { id: "d4", name: "Qo'qon", regionId: "Farg'ona" },
];

const r = (region?: string, district?: string) => resolvePlace(regions, districts, region, district);

describe("resolvePlace", () => {
  it("'viloyati' / 'tumani' qo'shimchalari", () =>
    expect(r("Samarqand viloyati", "Urgut tumani")).toEqual({
      region_name: "Samarqand",
      district_name: "Urgut",
      unknown: [],
    }));
  it("Toshkent: shahar va viloyat farqlanadi", () => {
    expect(r("Toshkent").region_name).toBe("Toshkent shahri");
    expect(r("Toshkent shahri", "Chilonzor tumani").district_name).toBe("Chilonzor");
    expect(r("Toshkent viloyati", "Zangiota").region_name).toBe("Toshkent viloyati");
    expect(r("toshkent vil.").region_name).toBe("Toshkent viloyati");
  });
  it("apostrof va kichik harf", () => expect(r("fargʻona", "qoʻqon")).toMatchObject({ region_name: "Farg'ona", district_name: "Qo'qon" }));
  it("Qoraqalpog'iston", () => expect(r("Qoraqalpog'iston").region_name).toBe("Qoraqalpog'iston Respublikasi"));
  it("faqat tuman → viloyat topiladi", () =>
    expect(r(undefined, "Urgut")).toMatchObject({ region_name: "Samarqand", district_name: "Urgut", unknown: [] }));
  it("noma'lum nomlar", () => expect(r("Marsdaryo", "Yo'q tuman").unknown).toEqual(["region", "district"]));
  it("boshqa viloyatdagi tuman qabul qilinmaydi", () =>
    expect(r("Samarqand", "Chilonzor")).toMatchObject({ region_name: "Samarqand", district_name: "", unknown: ["district"] }));
  it("o'zbekcha qo'shimchalar (nutqdan)", () => {
    expect(r("Samarqand viloyatidan", "Urgut tumanidan")).toMatchObject({ region_name: "Samarqand", district_name: "Urgut" });
    expect(r("Samarqanddan", "Urgutlik")).toMatchObject({ region_name: "Samarqand", district_name: "Urgut" });
    expect(r("Toshkent shahridan", "Chilonzordan").district_name).toBe("Chilonzor");
  });
  it("1 harfli ASR xatosi", () => expect(r("Samarqand", "Urgud").district_name).toBe("Urgut"));
});
