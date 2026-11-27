import { lateDays, lotTemplateId, parseFeedingDay } from "../feeding";

describe("parseFeedingDay", () => {
  it("butun son >= 1 qabul qilinadi", () => {
    expect(parseFeedingDay("3")).toBe(3);
    expect(parseFeedingDay(" 12 ")).toBe(12);
  });
  it("noto'g'ri qiymat null", () => {
    for (const s of ["0", "-1", "1.5", "x", ""]) expect(parseFeedingDay(s)).toBeNull();
  });
});

describe("lateDays", () => {
  it("bir xil kun 0", () => {
    expect(lateDays("2026-11-25", "2026-11-25")).toBe(0);
  });
  it("kunlar farqi, oy chegarasidan o'tadi", () => {
    expect(lateDays("2026-11-25", "2026-11-28")).toBe(3);
    expect(lateDays("2026-11-29", "2026-12-02")).toBe(3);
  });
  it("kelajak sanasi yoki noto'g'ri qiymat 0", () => {
    expect(lateDays("2026-11-30", "2026-11-25")).toBe(0);
    expect(lateDays("x", "2026-11-25")).toBe(0);
  });
});

describe("lotTemplateId", () => {
  const tpls = [{ id: "a", is_default: true }, { id: "b" }];
  it("tayinlangan shablon", () => expect(lotTemplateId({ template_id: "b" }, tpls)).toBe("b"));
  it("sozlama yo'q yoki shablon o'chirilgan — standart", () => {
    expect(lotTemplateId(undefined, tpls)).toBe("a");
    expect(lotTemplateId({ template_id: "x" }, tpls)).toBe("a");
  });
  it("shablon umuman yo'q", () => expect(lotTemplateId(undefined, [])).toBeNull());
});
