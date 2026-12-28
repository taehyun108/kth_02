import { describe, it, expect } from "vitest";
import { hoursLabel, koreanHours, parseOpeningHours } from "@/lib/opening-hours";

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

  it("분수 쇼처럼 계절·요일이 여러 갈래여도 날짜에 맞는 시간을 고른다", () => {
    const show = "Nov 01-Jan 06,Mar 01-Mar 31 Th-Sa 20:00-21:00; Jun 01-Sep 30 We-Su 21:30-22:30; Apr 01-May 31,Oct 01-Oct 31 Th-Sa 21:00-22:00, PH off";
    const winter = parseOpeningHours(show, "2027-01-02")!;
    expect([winter[4], winter[6], winter[1]]).toEqual(["20:00-21:00", "20:00-21:00", null]);
    expect(parseOpeningHours(show, "2027-07-04")![0]).toBe("21:30-22:30");
    // 1월 7일~2월에는 쇼가 없다
    expect(parseOpeningHours(show, "2027-01-22")).toEqual(Array(7).fill(null));
  });

  it.each([
    // 리스본·바르셀로나 여행 안내에 실제로 적혀 있던 표현(2026-12-28)
    ["Tue-Sun 09:30-17:30; last entry 30 min before closing; closed 1 Jan, Easter, 1 May, 13 Jun, and 25 Dec", ["09:30-17:30", null, "09:30-17:30"]],
    ["Wed–Mon 11:00–19:00 (Jun–Sep: Fri Sat until 22:00), closed Tue", ["11:00-19:00", "11:00-19:00", null]],
    ["May–Sep 10:00–18:00 daily, Oct–Apr 10:00–17 daily", ["10:00-17:00", "10:00-17:00", "10:00-17:00"]],
    ["Tue to Sun: 10:00-18:00; Closed Mon", ["10:00-18:00", null, "10:00-18:00"]],
    ["Tue–Sun 10:00–13:00 & 14:00–18:00, closed Mon", ["10:00-13:00,14:00-18:00", null, "10:00-13:00,14:00-18:00"]],
    ["Every day from 10.00 to 20.00", ["10:00-20:00", "10:00-20:00", "10:00-20:00"]],
    ["09:00-22:00 Last entry 20:45", ["09:00-22:00", "09:00-22:00", "09:00-22:00"]],
    ["Daily: Nov-Mar 09:00-18:00; Oct 09:00-19:00; Apr-Sep 09:00-20:00", ["09:00-20:00", "09:00-20:00", "09:00-20:00"], "2027-04-10"],
  ] as [string, (string | null)[], string?][])("여행 안내 표현: %s", (raw, first3, date = "2027-02-01") =>
    expect(parseOpeningHours(raw, date)?.slice(0, 3)).toEqual(first3),
  );

  it("쉼표로 이은 규칙과 특정일 휴무", () => {
    expect(parseOpeningHours("Mo-Fr 09:00-17:00, Sa 10:00-14:00")).toEqual([null, ...Array(5).fill("09:00-17:00"), "10:00-14:00"]);
    expect(parseOpeningHours("Tu-Su 10:00-18:00; Jan 1,May 1,Dec 25 off", "2027-01-22")).toEqual([
      "10:00-18:00", null, ...Array(5).fill("10:00-18:00"),
    ]);
  });

  it("풀지 못한 원문은 한국어로 바꿔 보여준다", () => {
    expect(koreanHours("Mo-Fr sunrise-sunset; Dec 25 off")).toBe("월~금 해 뜰 때~해 질 때 / 12월 25일 휴무");
  });
});
