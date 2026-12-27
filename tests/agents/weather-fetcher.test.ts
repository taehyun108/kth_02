import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { liveWeatherReaders } from "@/agents/fetchers/weather";
import { weatherAgent } from "@/agents/weather-agent";
import { WeatherStrip } from "@/components/WeatherStrip";

/**
 * Open-Meteo 응답을 흉내 낸 테스트 더블(합성)로 날짜 선택 로직을 확인한다.
 * 예보는 항상 '오늘부터 16일'을 주고 기온은 99/90 — 과거 자료(20/10)와 섞이면 바로 드러난다.
 */
const DAY = 86_400_000;
const TODAY = "2026-08-02";
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const center = { lat: 38.72, lng: -9.14 };

let calls: URL[] = [];
let forecastFails = false;
let archiveFailures = 0;
let nullForecastDate: string | null = null;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function fakeFetch(input: string): Promise<Response> {
  const url = new URL(input);
  calls.push(url);
  if (url.hostname === "api.open-meteo.com") {
    if (forecastFails) return Promise.resolve(json({ error: true }, 429));
    const n = Number(url.searchParams.get("forecast_days"));
    const time = Array.from({ length: n }, (_, i) => iso(Date.parse(TODAY) + i * DAY));
    return Promise.resolve(
      json({
        daily: {
          time,
          temperature_2m_max: time.map((d) => (d === nullForecastDate ? null : 99)),
          temperature_2m_min: time.map((d) => (d === nullForecastDate ? null : 90)),
          precipitation_probability_max: time.map(() => 40),
        },
      }),
    );
  }
  if (archiveFailures > 0) {
    archiveFailures--;
    return Promise.resolve(json({ error: true }, 429));
  }
  const time: string[] = [];
  const end = Date.parse(url.searchParams.get("end_date")!);
  for (let t = Date.parse(url.searchParams.get("start_date")!); t <= end; t += DAY) time.push(iso(t));
  return Promise.resolve(
    json({ daily: { time, temperature_2m_max: time.map(() => 20), temperature_2m_min: time.map(() => 10) } }),
  );
}

const run = (start_date: string, end_date: string) =>
  weatherAgent({ center, start_date, end_date }, liveWeatherReaders);
const summary = (facts: Awaited<ReturnType<typeof run>>) => facts.map((f) => [f.value?.date, f.value?.kind]);
const archiveCalls = () => calls.filter((u) => u.hostname === "archive-api.open-meteo.com");

beforeEach(() => {
  calls = [];
  forecastFails = false;
  archiveFailures = 0;
  nullForecastDate = null;
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse(`${TODAY}T09:00:00Z`) });
  vi.stubGlobal("fetch", fakeFetch);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("날씨: 여행 날짜 기준", () => {
  it("가까운 날짜 → 오늘이 아니라 여행 날짜의 예보", async () => {
    const facts = await run("2026-08-10", "2026-08-12");
    expect(summary(facts)).toEqual([
      ["2026-08-10", "forecast"],
      ["2026-08-11", "forecast"],
      ["2026-08-12", "forecast"],
    ]);
    expect(facts[0]!.value?.temp_max_c).toBe(99);
    expect(archiveCalls()).toHaveLength(0);
  });

  it("먼 날짜 → 이번 주 예보를 쓰지 않고 과거 10년 평균", async () => {
    const facts = await run("2027-05-01", "2027-05-02");
    expect(summary(facts)).toEqual([
      ["2027-05-01", "climatology"],
      ["2027-05-02", "climatology"],
    ]);
    expect(facts[0]!.value).toMatchObject({ temp_max_c: 20, temp_min_c: 10, climatology_years: 10 });
    expect(facts[0]!.value?.precipitation_probability).toBeUndefined();
    expect(calls.some((u) => u.hostname === "api.open-meteo.com")).toBe(false);
    expect(archiveCalls().map((u) => u.searchParams.get("start_date"))).toEqual(
      Array.from({ length: 10 }, (_, i) => `${2026 - i}-04-28`),
    );
  });

  it("예보 범위에 걸친 여행 → 16일째까지 예보, 다음 날부터 과거 평균", async () => {
    expect(summary(await run("2026-08-16", "2026-08-19"))).toEqual([
      ["2026-08-16", "forecast"],
      ["2026-08-17", "forecast"],
      ["2026-08-18", "climatology"],
      ["2026-08-19", "climatology"],
    ]);
  });

  it("아직 확정되지 않은 과거 구간은 평균에 쓰지 않는다", async () => {
    await run("2027-08-01", "2027-08-02");
    const ends = archiveCalls().map((u) => u.searchParams.get("end_date")!);
    expect(ends).toHaveLength(10);
    expect(ends[0]).toBe("2025-08-05");
  });

  it("윤일(2/29)도 처리한다", async () => {
    expect(summary(await run("2028-02-29", "2028-02-29"))).toEqual([["2028-02-29", "climatology"]]);
  });

  it("예보 값이 비어 있거나 조회에 실패하면 과거 평균으로 표시", async () => {
    nullForecastDate = "2026-08-11";
    expect(summary(await run("2026-08-10", "2026-08-11"))).toEqual([
      ["2026-08-10", "forecast"],
      ["2026-08-11", "climatology"],
    ]);
    forecastFails = true;
    expect(summary(await run("2026-08-10", "2026-08-10"))).toEqual([["2026-08-10", "climatology"]]);
  });

  it("일부 연도만 받으면 실제 연도 수를 표기하고, 5년 미만이면 값을 내지 않는다", async () => {
    archiveFailures = 3;
    expect((await run("2027-05-01", "2027-05-01"))[0]!.value?.climatology_years).toBe(7);
    archiveFailures = 6;
    expect(await run("2027-05-01", "2027-05-01")).toEqual([]);
  });
});

describe("WeatherStrip 표시", () => {
  const render = async (start: string, end: string) =>
    renderToStaticMarkup(createElement(WeatherStrip, { weather: await run(start, end), onSelect: () => {} }));

  it("먼 날짜는 '예보 아님'과 안내 문구를 보여준다", async () => {
    const html = await render("2027-05-01", "2027-05-01");
    expect(html).toContain("예보 아님 · 과거 10년 평균");
    expect(html).toContain("예보는 오늘부터 최대 16일까지만 제공됩니다");
    expect(html).not.toContain("강수");
  });

  it("가까운 날짜는 예보와 강수확률만 보여준다", async () => {
    const html = await render("2026-08-10", "2026-08-10");
    expect(html).toContain("예보 · 강수 40%");
    expect(html).not.toContain("과거");
  });
});
