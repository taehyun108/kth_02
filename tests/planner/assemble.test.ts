import { describe, it, expect } from "vitest";
import { assembleDay, fitsOpeningHours, summarize, PLAN, type DayAssemblyInput } from "@/planner/assemble";
import { estimateLeg } from "@/planner/leg";
import type { ItineraryDay } from "@/core/types/itinerary";
import { verified, unverified } from "@/core/factory/make-fact";
import type { Poi, Restaurant } from "@/core/types/domains";
import type { VerifiedFact } from "@/core/types/verified-fact";

const nowISO = () => "2026-08-02T00:00:00Z";
const twoSources = () => [
  { name: "a", url: "https://a.com/", tier: 2 as const, retrieved_at: nowISO() },
  { name: "b", url: "https://b.org/", tier: 2 as const, retrieved_at: nowISO() },
];
function poiFact(poi: Poi): VerifiedFact<Poi> {
  return verified<Poi>({
    value: poi,
    confidence: "medium",
    sources: twoSources(),
    verification: { passes_completed: 2, agree_count: 2, checked_at: nowISO() },
  });
}
function foodFact(r: Restaurant): VerifiedFact<Restaurant> {
  return verified<Restaurant>({
    value: r,
    confidence: "medium",
    sources: twoSources(),
    verification: { passes_completed: 2, agree_count: 2, checked_at: nowISO() },
  });
}
const loc = { lat: 34.69, lng: 135.5 };

describe("fitsOpeningHours", () => {
  it("휴무일(closed_days)이면 false", () => {
    const poi: Poi = { name: "x", location: loc, closed_days: [1] };
    expect(fitsOpeningHours(poi, 1, 600, 690)).toBe(false);
    expect(fitsOpeningHours(poi, 2, 600, 690)).toBe(true);
  });
  it("주간 배열의 해당 요일이 null 이면 휴무", () => {
    const poi: Poi = {
      name: "x",
      location: loc,
      opening_hours: [null, "09:00-17:00", "09:00-17:00", "09:00-17:00", "09:00-17:00", "09:00-17:00", null],
    };
    expect(fitsOpeningHours(poi, 0, 600, 690)).toBe(false); // 일요일 휴무
    expect(fitsOpeningHours(poi, 1, 600, 690)).toBe(true);
  });
  it("영업시간 창 밖이면 false", () => {
    const poi: Poi = { name: "x", location: loc, opening_hours: Array(7).fill("13:00-17:00") };
    expect(fitsOpeningHours(poi, 3, 9 * 60, 9 * 60 + 90)).toBe(false); // 오전
    expect(fitsOpeningHours(poi, 3, 13 * 60, 14 * 60)).toBe(true);
  });
  it("시간 정보 없으면 배치 허용(추정 금지)", () => {
    const poi: Poi = { name: "x", location: loc };
    expect(fitsOpeningHours(poi, 3, 600, 690)).toBe(true);
  });
});

const tokyo = {
  sensoji: { lat: 35.71475, lng: 139.79676 },
  artizon: { lat: 35.6785, lng: 139.7714 },
  tower: { lat: 35.65861, lng: 139.74556 },
  kanda: { lat: 35.6964, lng: 139.7687 },
  shiba: { lat: 35.6569, lng: 139.7463 },
};
const day = (over: Partial<DayAssemblyInput>) =>
  assembleDay({
    date: "2026-09-14",
    weekday: 1,
    city: "테스트",
    pois: [],
    leg: (a, b) => estimateLeg(a, b, "transit"),
    ...over,
  });
const names = (d: ItineraryDay) => d.items.map((i) => i.name);
const open = (h: string) => Array(7).fill(h);

describe("assembleDay", () => {
  it("사용자가 보낸 도쿄 일정의 문제가 다시 생기지 않는다", () => {
    const d = day({
      pois: [
        poiFact({ name: "센소지", location: tokyo.sensoji, time_pref: "morning" }),
        poiFact({ name: "아티존 미술관", location: tokyo.artizon, opening_hours: open("10:00-18:00") }),
      ],
      evening: poiFact({ name: "도쿄 타워", location: tokyo.tower, time_pref: "evening", opening_hours: open("09:00-23:00") }),
      spares: [0, 1, 2, 3, 4].map((i) =>
        poiFact({ name: `근처${i}`, location: { lat: 35.67 + i * 0.003, lng: 139.765 } }),
      ),
      foods: [
        foodFact({ name: "간다 소바", location: tokyo.kanda, opening_hours: open("11:30-20:30") }),
        foodFact({ name: "시바 두부", location: tokyo.shiba, opening_hours: open("11:00-22:00") }),
      ],
    });
    const at = (n: string) => d.items.find((i) => i.name === n)!;
    const meals = d.items.filter((i) => i.kind === "food");
    // 야경 명소는 저녁에, 점심은 제때
    expect(at("도쿄 타워").start >= "18:00").toBe(true);
    expect(meals[0]!.start >= "11:20" && meals[0]!.start <= "13:30").toBe(true);
    expect(meals[1]!.start >= "18:00").toBe(true);
    // 저녁은 다음에 갈 도쿄 타워 쪽 식당
    expect(meals[1]!.name).toBe("시바 두부");
    // 첫 장소 말고는 식당까지 모두 이동시간이 있고, 대중교통은 추정으로 표시한다
    for (const i of d.items.slice(1)) expect(i.travel_from_prev).toMatchObject({ estimated: true });
    expect(at("아티존 미술관").travel_from_prev!.minutes).toBeGreaterThanOrEqual(20);
    // 오후에 1시간 반 넘게 비지 않는다
    const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
    d.items.slice(1).forEach((i, k) => {
      const gap = min(i.start) - min(d.items[k]!.end) - (i.travel_from_prev?.minutes ?? 0);
      expect(gap).toBeGreaterThanOrEqual(0);
      expect(gap).toBeLessThan(90);
    });
  });

  it("휴무일이면 넣지 않고, 문 여는 시각까지 조금은 기다린다", () => {
    expect(names(day({ weekday: 0, pois: [poiFact({ name: "일요일 휴무", location: loc, closed_days: [0] })] }))).toEqual([]);
    const d = day({ pois: [poiFact({ name: "열 시 개관", location: loc, opening_hours: open("10:00-18:00") })] });
    expect(d.items[0]!.start).toBe("10:00");
  });

  it("식당도 그 시각에 여는 곳만 고르고, 없으면 시간을 비워 알린다", () => {
    const d = day({
      foods: [
        foodFact({ name: "저녁만", location: loc, opening_hours: open("17:00-26:00") }),
        foodFact({ name: "월요일 휴무", location: loc, opening_hours: [...open("11:00-22:00").slice(0, 1), null, ...open("11:00-22:00").slice(2)] }),
      ],
    });
    expect(names(d)).toEqual(["저녁만"]);
    expect(d.warnings.join()).toContain("점심시간으로 비워");
  });

  it("야경 명소가 밤에 닫으면 해 질 무렵이나 낮으로 옮긴다", () => {
    const p = (h: string) => poiFact({ name: "전망대", location: loc, time_pref: "evening", opening_hours: open(h) });
    expect(day({ evening: p("09:00-19:00") }).items[0]!.start >= "16:45").toBe(true);
    expect(day({ evening: p("09:00-16:00") }).items[0]!.start < "16:00").toBe(true);
  });

  it("하루 활동 10시간을 넘지 않는다", () => {
    const d = day({ pois: Array.from({ length: 12 }, (_, i) => poiFact({ name: `P${i}`, location: loc })) });
    expect(d.total_activity_minutes).toBeLessThanOrEqual(PLAN.MAX_ACTIVITY_MIN);
  });

  it("출처가 없는 곳은 빼고, 한 곳에서만 확인된 곳은 등급을 유지해 넣는다", () => {
    const lowPoi = verified<Poi>({
      value: { name: "단일 출처", location: loc },
      confidence: "low",
      sources: [{ name: "OSM", url: "https://overpass-api.de/", tier: 2, retrieved_at: nowISO() }],
      verification: { passes_completed: 1, agree_count: 1, checked_at: nowISO() },
    });
    const d = day({ pois: [unverified<Poi>("확인 필요"), lowPoi] });
    expect(names(d)).toEqual(["단일 출처"]);
    expect(d.items[0]!.place.confidence).toBe("low");
  });
});

describe("summarize", () => {
  it("high 비율을 계산한다", () => {
    const s = summarize([
      poiFact({ name: "a", location: loc }), // medium
      verified<Poi>({
        value: { name: "b", location: loc },
        confidence: "high",
        sources: [...twoSources(), { name: "c", url: "https://c.gov/", tier: 1, retrieved_at: nowISO() }],
        verification: { passes_completed: 3, agree_count: 3, checked_at: nowISO() },
      }),
      unverified<Poi>("확인 필요"),
    ]);
    expect(s).toMatchObject({ high: 1, medium: 1, low: 1, total: 3 });
  });
});
