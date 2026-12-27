import { describe, it, expect } from "vitest";
import { runPipeline, type PipelineDeps } from "@/pipeline/run";
import { flightWindow } from "@/planner/flight-window";
import { TripQuerySchema } from "@/agents/schema";
import { haversineMatrix } from "@/agents/fetchers/routing";
import { routeAgent } from "@/agents/route-agent";
import { verified, unverified } from "@/core/factory/make-fact";
import type { TripQuery } from "@/agents/types";
import type { ItineraryDay } from "@/core/types/itinerary";

const fact = <T extends object>(value: T) =>
  verified<T>({
    value,
    confidence: "low",
    sources: [{ name: "OSM", url: "https://overpass-api.de/", tier: 2, retrieved_at: "2026-08-02T00:00:00Z" }],
    verification: { passes_completed: 1, agree_count: 1, checked_at: "2026-08-02T00:00:00Z" },
  });

const at = (i: number) => ({ lat: 34.66 + (i % 5) * 0.01, lng: 135.48 + Math.floor(i / 5) * 0.02 });

const deps = (country = "JP", poiCount = 15): PipelineDeps => ({
  resolveContext: async (city) => ({
    destination: city,
    center: { lat: 34.69, lng: 135.5 },
    country_code: country,
    currency_code: "JPY",
  }),
  collectPois: async () => Array.from({ length: poiCount }, (_, i) => fact({ name: `명소${i}`, location: at(i) })),
  collectFood: async () => Array.from({ length: 6 }, (_, i) => fact({ name: `식당${i}`, location: at(i) })),
  collectHotels: async () => [],
  collectCurrency: async () => unverified("n/a"),
  collectWeather: async () => [],
  collectFlights: async () => [],
  collectLogistics: async () => unverified("n/a"),
  buildRoute: (places, days, mode) => routeAgent({ places, days, mode }, haversineMatrix),
});

const query: TripQuery = {
  origin: "ICN",
  destinations: ["Osaka"],
  start_date: "2026-09-10",
  end_date: "2026-09-12",
  party: { adults: 2, children: 0 },
  style: ["history"],
  transport: ["transit"],
};
const run = (extra: Partial<TripQuery> = {}, d = deps()) => runPipeline({ ...query, ...extra }, d);
const pois = (d: ItineraryDay) => d.items.filter((i) => i.kind === "poi");
const foods = (d: ItineraryDay) => d.items.filter((i) => i.kind === "food");

describe("항공편 시각 → 첫날/마지막 날 일정", () => {
  it("입력이 없으면 매일 09:00 에 시작한다(기존 동작)", async () => {
    const { days } = await run();
    expect(days.map((d) => d.items[0]!.start)).toEqual(["09:00", "09:00", "09:00"]);
    expect(days.flatMap((d) => d.warnings).some((w) => w.includes("항공편"))).toBe(false);
  });

  it("도착 시각에 따라 첫날만 달라진다", async () => {
    const base = await run();
    const noon = await run({ arrival_time: "11:00" });
    const late = await run({ arrival_time: "15:00" });
    expect(noon.days[0]!.items[0]!.start >= "13:00").toBe(true);
    expect(late.days[0]!.items[0]!.start >= "17:00").toBe(true);
    expect(pois(late.days[0]!).length).toBeLessThan(pois(noon.days[0]!).length);
    expect(pois(noon.days[0]!).length).toBeLessThan(pois(base.days[0]!).length);
    expect(foods(late.days[0]!).length).toBe(1); // 점심은 지났고 저녁만
    expect(late.days[0]!.warnings.some((w) => w.includes("15:00 도착") && w.includes("추정"))).toBe(true);
    expect(late.days.slice(1).map((d) => pois(d))).toEqual(base.days.slice(1).map((d) => pois(d)));
  });

  it("출발 시각에 따라 마지막 날만 달라지고, 식사도 종료 시각을 넘지 않는다", async () => {
    const base = await run();
    const evening = await run({ departure_time: "19:00" });
    const noon = await run({ departure_time: "14:00" });
    expect(evening.days[2]!.items.length).toBeGreaterThan(0);
    expect(evening.days[2]!.items.every((i) => i.end <= "16:00")).toBe(true);
    expect(noon.days[2]!.items.length).toBeGreaterThan(0);
    expect(noon.days[2]!.items.every((i) => i.end <= "11:00")).toBe(true);
    expect(pois(noon.days[2]!).length).toBeLessThan(pois(evening.days[2]!).length);
    expect(noon.days.slice(0, 2).map((d) => pois(d))).toEqual(base.days.slice(0, 2).map((d) => pois(d)));
  });

  it("심야 도착·이른 출국이면 그날은 비우고 관광지를 가운데 날로 모은다", async () => {
    const it = await run({ arrival_time: "23:00", departure_time: "08:00" }, deps("JP", 3));
    expect(it.days.map((d) => d.items.length > 0)).toEqual([false, true, false]);
    expect(pois(it.days[1]!).length).toBe(3);
    expect(foods(it.days[1]!).length).toBe(2);
    expect(it.days[0]!.warnings.some((w) => w.includes("다음 날 01:00"))).toBe(true);
  });

  it("이른 아침 도착이면 09:00 부터 정상 일정", async () => {
    const it = await run({ arrival_time: "05:30" });
    expect(it.days[0]!.items[0]!.start).toBe("09:00");
  });

  it("다중 도시: 도착은 첫 도시 첫날, 출발은 마지막 도시 마지막 날에만 적용", async () => {
    const it = await run({
      destinations: ["Osaka", "Kyoto"],
      end_date: "2026-09-13",
      arrival_time: "13:00",
      departure_time: "17:00",
    });
    const flagged = it.days.map((d) => d.warnings.some((w) => w.includes("항공편")));
    expect(flagged).toEqual([true, false, false, true]);
    expect(it.days[0]!.items[0]!.start >= "15:00").toBe(true);
    expect(it.days[2]!.items[0]!.start).toBe("09:00");
    expect(it.days[3]!.items.every((i) => i.end <= "14:00")).toBe(true);
  });

  it("당일치기는 도착·출발을 함께 적용한다", async () => {
    const it = await run({ end_date: "2026-09-10", arrival_time: "09:00", departure_time: "20:00" });
    expect(it.days[0]!.items.length).toBeGreaterThan(0);
    expect(it.days[0]!.items.every((i) => i.start >= "11:00" && i.end <= "17:00")).toBe(true);
  });

  it("국내선은 여유시간이 더 짧다", () => {
    const f = { arrival: "10:00", departure: "18:00" };
    expect(flightWindow(f, false)).toMatchObject({ firstDayStartMin: 720, lastDayEndMin: 900 });
    expect(flightWindow(f, true)).toMatchObject({ firstDayStartMin: 660, lastDayEndMin: 960 });
  });
});

describe("TripQuery 항공편 시각 검증", () => {
  const ok = (extra: object) => TripQuerySchema.safeParse({ ...query, ...extra }).success;
  it("HH:MM 만 받고, 선택 입력이다", () => {
    expect(ok({})).toBe(true);
    expect(ok({ arrival_time: "14:05", departure_time: "09:30" })).toBe(true);
    expect(ok({ arrival_time: "24:00" })).toBe(false);
    expect(ok({ departure_time: "9:30" })).toBe(false);
  });
  it("당일 일정에서 출발이 도착보다 빠르면 거절", () => {
    expect(ok({ end_date: query.start_date, arrival_time: "14:00", departure_time: "10:00" })).toBe(false);
  });
});
