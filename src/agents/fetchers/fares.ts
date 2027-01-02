import "server-only";
import { ensureDispatcher, nowISO } from "@/lib/http";
import { parseFares, type FareResult, type RawFares } from "@/lib/fares";
import type { RoundTrip } from "@/lib/flight-links";

/** Kiwi.com 이 공개한 항공권 검색 서버(MCP). 가입이나 키가 필요 없다. */
const KIWI = "https://mcp.kiwi.com/";

/** 같은 조건은 1시간 동안 다시 묻지 않는다. */
export const FARE_CACHE_SEC = 3600;

type Trip = Omit<RoundTrip, "domestic">;

/**
 * 왕복 최저가(성인 1명·일반석). 직항을 먼저 찾고, 하나도 없을 때만 경유편까지 넓힌다.
 * 조회에 실패하면 null.
 */
export async function searchFares(t: Trip, stops: "nonstop" | "any"): Promise<FareResult | null> {
  try {
    if (stops === "nonstop") {
      const fares = await query(t, true);
      if (fares.length > 0) return { nonstop: true, fares, checked_at: nowISO() };
    }
    return { nonstop: false, fares: await query(t, false), checked_at: nowISO() };
  } catch {
    return null;
  }
}

async function query(t: Trip, nonstop: boolean) {
  ensureDispatcher();
  const day = (iso: string) => iso.split("-").reverse().join("/"); // DD/MM/YYYY
  const res = await fetch(KIWI, {
    method: "POST",
    signal: AbortSignal.timeout(25_000),
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: "search-flight",
        arguments: {
          flyFrom: t.from === "SEL" ? "Seoul" : t.from,
          flyTo: t.to,
          departureDate: day(t.depart),
          returnDate: day(t.back),
          adults: 1,
          cabinClass: "M",
          currency: "KRW",
          locale: "ko",
          ...(nonstop ? { max_sector_stopovers: 0 } : {}),
        },
      },
    }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return parseFares(readResult(await res.text()), nonstop);
}

/** 응답은 한 덩어리 JSON 이거나 "data: " 줄로 나뉜 이벤트로 온다. 검색 오류는 throw. */
function readResult(text: string): RawFares {
  const line = text.split("\n").filter((l) => l.startsWith("data:")).pop();
  const msg = JSON.parse(line ? line.slice(5) : text) as { result?: { isError?: boolean; content?: { text?: string }[] } };
  const body = msg.result?.content?.[0]?.text;
  if (!body || msg.result?.isError) throw new Error("fare search failed");
  const found = JSON.parse(body) as RawFares & { currency?: string; error?: unknown };
  // 다른 통화로 온 금액을 원화로 적지 않는다
  if (found.error || found.currency !== "KRW" || !Array.isArray(found.itineraries)) throw new Error("fare search failed");
  return found;
}
