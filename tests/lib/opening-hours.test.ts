import { describe, it, expect } from "vitest";
import { hoursLabel, parseOpeningHours } from "@/lib/opening-hours";

describe("parseOpeningHours", () => {
  it.each([
    ["24/7", Array(7).fill("00:00-24:00")],
    ["Mo-Su 09:00-23:00", Array(7).fill("09:00-23:00")],
    ["Daily 09:00-22:00", Array(7).fill("09:00-22:00")],
    ["9AM-10:30PM", Array(7).fill("09:00-22:30")],
    // 도쿄 국립박물관: 화요일 휴관
    ["Mo, We-Th 09:30-17:00; Fr-Su 09:30-20:00", ["09:30-20:00", "09:30-17:00", null, "09:30-17:00", "09:30-17:00", "09:30-20:00", "09:30-20:00"]],
    ["11:30-14:00,17:00-02:00; Mo off; PH off", ["11:30-14:00,17:00-26:00", null, ...Array(5).fill("11:30-14:00,17:00-26:00")]],
  ])("%s", (raw, week) => expect(parseOpeningHours(raw)).toEqual(week));

  it("계절별 시간은 여행 날짜에 맞는 것을 고르고, 날짜를 모르면 읽지 않는다", () => {
    const meiji = "Jan 06:40-16:20; Feb 06:20-16:50; Dec 06:40-16:00";
    expect(parseOpeningHours(meiji, "2027-01-22")![0]).toBe("06:40-16:20");
    expect(parseOpeningHours("Nov-Feb 09:00-16:00; Mar-Oct 09:00-16:30", "2027-01-22")![3]).toBe("09:00-16:00");
    expect(parseOpeningHours(meiji)).toBeUndefined();
  });

  it("모르는 표현은 추측하지 않는다", () => {
    for (const raw of ["sunrise-sunset", "Mo-Fr 09:00+", "closed Mondays, closed Dec 28-Jan 4", "by appointment", ""])
      expect(parseOpeningHours(raw)).toBeUndefined();
  });

  it("화면 표시", () => {
    expect(hoursLabel("11:30-14:00,17:00-26:00")).toBe("11:30~14:00, 17:00~다음 날 02:00");
    expect(hoursLabel(null)).toBe("휴무");
  });
});
