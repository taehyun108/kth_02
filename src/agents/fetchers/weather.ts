import "server-only";
import type { GeoPoint, WeatherDay } from "@/core/types/domains";
import type { Observation } from "@/core/verification/observation";
import type { SourceReader } from "../types";
import { fetchJson, nowISO } from "@/lib/http";

export interface WeatherArgs {
  center: GeoPoint;
  start_date: string; // YYYY-MM-DD
  end_date: string; // YYYY-MM-DD
}

const DAY_MS = 86_400_000;
/** Open-Meteo 예보 제공 범위: 오늘 포함 최대 16일(§2). */
const FORECAST_DAYS = 16;
/** 과거 평균에 쓰는 연도 수와, 표본이 이보다 적으면 값을 내지 않는 하한. */
const CLIMATE_YEARS = 10;
const CLIMATE_MIN_YEARS = 5;
/** 과거 평균은 해당 날짜 앞뒤 3일(7일 창)을 함께 평균해 하루치 우연을 줄인다. */
const CLIMATE_WINDOW_DAYS = 3;
/** 재분석(ERA5) 자료는 약 5일 늦게 올라오므로 여유를 두고 그 이전 자료만 쓴다. */
const ARCHIVE_DELAY_DAYS = 7;
/** 두 조회를 순서대로 해도 파이프라인의 날씨 단계 상한(10초) 안에 끝나게 한다. */
const FORECAST_TIMEOUT_MS = 4_000;
const ARCHIVE_TIMEOUT_MS = 5_000;

const toISODate = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

function datesBetween(start: string, end: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(start); t <= Date.parse(end); t += DAY_MS) out.push(toISODate(t));
  return out;
}

/**
 * 여행 기간이 예보 범위와 겹칠 수 있는지. 현지 '오늘'은 UTC 와 하루 차이 날 수 있어
 * 앞뒤 하루씩 넉넉히 본다(실제 포함 여부는 응답의 날짜로 판단).
 */
function mayHaveForecast(start: string, end: string): boolean {
  const today = Date.parse(toISODate(Date.now()));
  return Date.parse(end) >= today - DAY_MS && Date.parse(start) <= today + FORECAST_DAYS * DAY_MS;
}

/**
 * 예보 중 여행 날짜에 해당하는 날만 돌려준다.
 * start_date/end_date 로 요청하면 범위를 하루만 넘겨도 전체가 오류가 될 수 있어,
 * 제공 범위 전체를 받은 뒤 날짜로 거른다.
 */
async function fetchForecast({ center, start_date, end_date }: WeatherArgs): Promise<Observation<WeatherDay>[]> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${center.lat}&longitude=${center.lng}` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max` +
    `&forecast_days=${FORECAST_DAYS}&timezone=auto`;
  const data = await fetchJson<OpenMeteoResp>(url, { timeoutMs: FORECAST_TIMEOUT_MS, cacheSec: 3_600 });
  return toForecastObs(data).filter((o) => o.value.date >= start_date && o.value.date <= end_date);
}

/** 같은 시기의 과거 실측(재분석) 기온 평균. 예보가 아니므로 kind="climatology". */
async function fetchClimatology(center: GeoPoint, dates: string[]): Promise<Observation<WeatherDay>[]> {
  const first = new Date(dates[0]!);
  const spanDays = Math.round((Date.parse(dates[dates.length - 1]!) - first.getTime()) / DAY_MS);
  const lastAvailable = Date.now() - ARCHIVE_DELAY_DAYS * DAY_MS;

  // 이미 자료가 확정된 최근 연도부터 CLIMATE_YEARS 개의 창(여행 첫날-3일 ~ 마지막날+3일)
  const windows: { start: number; end: number }[] = [];
  for (let back = 1; windows.length < CLIMATE_YEARS; back++) {
    const base = Date.UTC(first.getUTCFullYear() - back, first.getUTCMonth(), first.getUTCDate());
    const end = base + (spanDays + CLIMATE_WINDOW_DAYS) * DAY_MS;
    if (end <= lastAvailable) windows.push({ start: base - CLIMATE_WINDOW_DAYS * DAY_MS, end });
  }

  // 연도별로 짧은 구간만 요청한다(10년 통째 요청은 무료 한도를 크게 소모).
  const settled = await Promise.allSettled(
    windows.map((w) =>
      fetchJson<OpenMeteoResp>(
        `https://archive-api.open-meteo.com/v1/archive?latitude=${center.lat}&longitude=${center.lng}` +
          `&start_date=${toISODate(w.start)}&end_date=${toISODate(w.end)}` +
          `&daily=temperature_2m_max,temperature_2m_min&timezone=auto`,
        { timeoutMs: ARCHIVE_TIMEOUT_MS, cacheSec: 30 * 86_400 },
      ),
    ),
  );
  const years = settled.flatMap((s) => (s.status === "fulfilled" && s.value.daily ? [s.value.daily] : []));

  const retrieved_at = nowISO();
  const out: Observation<WeatherDay>[] = [];
  for (const date of dates) {
    const offset = Math.round((Date.parse(date) - first.getTime()) / DAY_MS);
    const yearly = years.flatMap((d) => {
      const max = mean(d.temperature_2m_max?.slice(offset, offset + 2 * CLIMATE_WINDOW_DAYS + 1));
      const min = mean(d.temperature_2m_min?.slice(offset, offset + 2 * CLIMATE_WINDOW_DAYS + 1));
      return max === null || min === null ? [] : [{ max, min }];
    });
    if (yearly.length < CLIMATE_MIN_YEARS) continue;
    out.push({
      value: {
        date,
        temp_max_c: mean(yearly.map((y) => y.max))!,
        temp_min_c: mean(yearly.map((y) => y.min))!,
        kind: "climatology",
        climatology_years: yearly.length,
      },
      source: {
        name: "Open-Meteo Historical",
        url: "https://open-meteo.com/en/docs/historical-weather-api",
        tier: 2,
        retrieved_at,
      },
      pass: 2,
    });
  }
  return out;
}

function mean(xs: (number | null)[] | undefined): number | null {
  const nums = (xs ?? []).filter((x): x is number => typeof x === "number");
  return nums.length > 0 ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
}

/**
 * Open-Meteo (키 불필요, 기본 소스; tier 2).
 * 여행 날짜 중 예보가 있는 날은 예보를, 없는 날(범위 밖·예보 조회 실패)은 과거 평균을 쓴다.
 * 다른 날짜의 예보로 대신하지 않는다.
 */
export const openMeteoReader: SourceReader<WeatherArgs, WeatherDay> = async (args) => {
  const forecast = mayHaveForecast(args.start_date, args.end_date)
    ? await fetchForecast(args).catch(() => [])
    : [];
  const covered = new Set(forecast.map((o) => o.value.date));
  const missing = datesBetween(args.start_date, args.end_date).filter((d) => !covered.has(d));
  if (missing.length === 0) return forecast;
  return [...forecast, ...(await fetchClimatology(args.center, missing))];
};

interface OpenMeteoResp {
  daily?: {
    time?: string[];
    temperature_2m_max?: (number | null)[];
    temperature_2m_min?: (number | null)[];
    precipitation_probability_max?: (number | null)[];
  };
}

function toForecastObs(data: OpenMeteoResp): Observation<WeatherDay>[] {
  const d = data.daily;
  if (!d?.time) return [];
  const retrieved_at = nowISO();
  const out: Observation<WeatherDay>[] = [];
  for (let i = 0; i < d.time.length; i++) {
    const max = d.temperature_2m_max?.[i];
    const min = d.temperature_2m_min?.[i];
    const date = d.time[i];
    if (date === undefined || typeof max !== "number" || typeof min !== "number") continue;
    const pop = d.precipitation_probability_max?.[i];
    out.push({
      value: {
        date,
        temp_max_c: max,
        temp_min_c: min,
        ...(typeof pop === "number" ? { precipitation_probability: pop } : {}),
        kind: "forecast",
      },
      source: { name: "Open-Meteo", url: "https://open-meteo.com/", tier: 2, retrieved_at },
      pass: 2,
    });
  }
  return out;
}

export const liveWeatherReaders: SourceReader<WeatherArgs, WeatherDay>[] = [
  openMeteoReader,
];
