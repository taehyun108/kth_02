"use client";
import type { Itinerary } from "@/core/types/itinerary";
import {
  googleFlights,
  skyscannerSearch,
  naverFlight,
  googleFlightsByAirline,
  DEPARTURE_AIRLINES,
} from "@/lib/format";

/**
 * 항공편 — 실시간 시각/가격을 직접 조회하는 검색 링크. 앱 안의 최저가 검색은 FareSearch 가 맡는다.
 * 항공사별(대한항공/아시아나/Air Japan 등) 검색도 제공 — 해당 항공사가 그 노선을
 * 운항하지 않으면 결과가 비므로 정직한 검색 링크다.
 */
export function FlightLinks({ itinerary }: { itinerary: Itinerary }) {
  const { query } = itinerary;
  const origin = query.origin;
  const first = query.destinations[0] ?? "";
  const last = query.destinations[query.destinations.length - 1] ?? first;

  return (
    <div className="panel p-4">
      <h3 className="font-semibold">항공편</h3>
      <p className="mt-1 text-xs opacity-60">
        다른 항공편은 아래에서 직접 찾아볼 수 있습니다. 예약한 편의 현지 시각을 여행 조건에 입력하면 첫날과 마지막 날
        일정에 반영됩니다.
      </p>
      <div className="mt-3 space-y-2 text-sm">
        <Row label={`가는 편  ${origin} → ${first}  (${query.start_date})`}>
          <LinkChip href={googleFlights(origin, first, query.start_date)} label="구글항공권" />
          <LinkChip href={skyscannerSearch(origin, first)} label="스카이스캐너" />
          <LinkChip href={naverFlight()} label="네이버항공권" />
        </Row>
        <Row label={`오는 편  ${last} → ${origin}  (${query.end_date})`}>
          <LinkChip href={googleFlights(last, origin, query.end_date)} label="구글항공권" />
          <LinkChip href={skyscannerSearch(last, origin)} label="스카이스캐너" />
          <LinkChip href={naverFlight()} label="네이버항공권" />
        </Row>
      </div>

      <div className="mt-4 border-t border-black/10 pt-3 dark:border-white/10">
        <div className="text-xs font-medium opacity-80">
          항공사별 편 검색 (대한항공 · 아시아나 · Air Japan 등)
        </div>
        <p className="mt-0.5 text-[11px] opacity-50">
          각 항공사로 필터한 검색입니다. 해당 항공사가 그 노선을 운항하지 않으면 결과가
          비므로, 실제 운항 항공사를 정직하게 확인할 수 있습니다.
        </p>
        <div className="mt-2 space-y-3">
          <AirlineGrid
            label={`가는 편  ${origin} → ${first}`}
            origin={origin}
            dest={first}
            date={query.start_date}
          />
          <AirlineGrid
            label={`오는 편  ${last} → ${origin}`}
            origin={last}
            dest={origin}
            date={query.end_date}
          />
        </div>
      </div>
    </div>
  );
}

function AirlineGrid({
  label,
  origin,
  dest,
  date,
}: {
  label: string;
  origin: string;
  dest: string;
  date: string;
}) {
  return (
    <div>
      <div className="text-xs opacity-70">{label}</div>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {DEPARTURE_AIRLINES.map((a) => (
          <LinkChip
            key={a.en}
            href={googleFlightsByAirline(origin, dest, date, a.en)}
            label={a.ko}
          />
        ))}
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-xs opacity-80">{label}</span>
      <div className="flex gap-1.5">{children}</div>
    </div>
  );
}

function LinkChip({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="rounded-full border border-black/10 px-2.5 py-1 text-xs hover:bg-black/5 dark:border-white/10 dark:hover:bg-white/5"
    >
      {label} ↗
    </a>
  );
}
