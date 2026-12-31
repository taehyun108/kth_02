import "server-only";
import { fetchJson, nowISO } from "@/lib/http";
import { parseFares, type FareResult, type RawFares } from "@/lib/fares";
import type { RoundTrip } from "@/lib/flight-links";

type Response = RawFares & { search_metadata?: { status?: string }; error?: string };

/** 무료 한도(월 250회)를 아끼려고 같은 조건은 6시간 동안 다시 묻지 않는다. */
export const FARE_CACHE_SEC = 6 * 3600;

export const faresConfigured = () => !!process.env.SERPAPI_KEY;

/**
 * 네이버 항공권의 왕복 최저가(SerpApi 경유, 성인 1명·일반석).
 * 직항을 먼저 찾고, 하나도 없을 때만 경유편까지 넓힌다. 조회에 실패하면 null.
 */
export async function searchFares(t: RoundTrip, stops: "nonstop" | "any"): Promise<FareResult | null> {
  try {
    if (stops === "nonstop") {
      const fares = await query(t, true);
      if (fares.length > 0 || t.domestic) return { nonstop: true, fares, checked_at: nowISO() };
    }
    return { nonstop: false, fares: await query(t, false), checked_at: nowISO() };
  } catch {
    // 오류 내용에는 키가 든 주소가 있으므로 밖으로 내보내지 않는다
    return null;
  }
}

async function query(t: RoundTrip, nonstop: boolean) {
  const params = new URLSearchParams({
    engine: "naver_flights",
    type: "1",
    departure_id: t.from,
    arrival_id: t.to,
    outbound_date: t.depart,
    return_date: t.back,
    adults: "1",
    sort_by: "2",
    stops: nonstop ? "1" : "0",
    api_key: process.env.SERPAPI_KEY ?? "",
  });
  const res = await fetchJson<Response>(`https://serpapi.com/search.json?${params}`, { timeoutMs: 27_000, cacheSec: FARE_CACHE_SEC });
  // 결과가 없는 것(Success)과 조회 실패를 구분한다
  if (res.search_metadata?.status !== "Success") throw new Error("fare search failed");
  return parseFares(res, { domestic: t.domestic, nonstop });
}
