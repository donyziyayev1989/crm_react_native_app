import { parseFeedingDay } from "../feeding";

describe("parseFeedingDay", () => {
  it("butun son >= 1 qabul qilinadi", () => {
    expect(parseFeedingDay("3")).toBe(3);
    expect(parseFeedingDay(" 12 ")).toBe(12);
  });
  it("noto'g'ri qiymat null", () => {
    for (const s of ["0", "-1", "1.5", "x", ""]) expect(parseFeedingDay(s)).toBeNull();
  });
});
