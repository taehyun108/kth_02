"use client";
import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import type { Itinerary } from "@/core/types/itinerary";
import type { VerifiedFact } from "@/core/types/verified-fact";
import { CATALOG_CHECKED_AT, cityKo, PLACES_CHECKED_AT, type Destination, type Place } from "@/catalog";
import { BudgetBreakdown } from "@/components/BudgetBreakdown";
import { ConceptSummary } from "@/components/ConceptSummary";
import { FareSearch } from "@/components/FareSearch";
import { FlightLinks } from "@/components/FlightLinks";
import { HotspotLinks } from "@/components/HotspotLinks";
import { SourcePanel, type SourcePanelData } from "@/components/SourcePanel";
import { Timeline } from "@/components/Timeline";
import { Transfers } from "@/components/Transfers";
import { TripEditor } from "@/components/TripEditor";
import { VerificationReport } from "@/components/VerificationReport";
import { WeatherStrip } from "@/components/WeatherStrip";
import { flightRoute } from "@/lib/flight-links";
import { krw } from "@/lib/format";
import { HowToGo } from "./DestinationDetail";
import { PlaceAccess } from "./PlaceDetail";
import { LodgingPicks } from "@/components/LodgingPicks";
import { RateBar } from "@/components/RateBar";
import { approxLocal, roundWon } from "@/lib/currency";
import { ratesOf } from "@/lib/rates";
import { withRates } from "@/planner/edit";

const GoogleMap = dynamic(() => import("@/components/GoogleMap").then((m) => m.GoogleMap), {
  loading: () => <div className="h-[420px] animate-pulse rounded-lg bg-line" />,
});

const TABS = [
  { v: "timeline", l: "일정" },
  { v: "access", l: "가는 방법" },
  { v: "budget", l: "예산" },
  { v: "lodging", l: "숙소" },
  { v: "map", l: "지도" },
  { v: "report", l: "검증 리포트" },
] as const;
type Tab = (typeof TABS)[number]["v"];

/** 완성된 일정: 요약 + 탭. dest·place 는 목록에서 고른 여행지일 때만 있다. */
export function TripResult({
  itinerary,
  dest,
  place,
  edited,
  onEdit,
  onUndo,
  onReset,
  onRates,
}: {
  itinerary: Itinerary;
  dest: Destination | undefined;
  place: Place | undefined;
  /** 처음 일정에서 달라졌는지. */
  edited: boolean;
  onEdit: (next: Itinerary) => void;
  onUndo: (() => void) | undefined;
  onReset: () => void;
  /** 새 환율을 화면의 일정과 되돌리기 기록에 모두 적용한다. */
  onRates: (apply: (t: Itinerary) => Itinerary) => void;
}) {
  // 예전에 저장된 일정에 다른 나라 환율이 들어 있으면 그 환율로 셈한 금액을 보이지 않는다
  const it = useMemo(() => {
    const code = itinerary.currency?.value?.code;
    return code && !ratesOf(itinerary).some((f) => f.value!.code === code) ? withRates(itinerary, []) : itinerary;
  }, [itinerary]);
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<Tab>("timeline");
  const [panel, setPanel] = useState<SourcePanelData | null>(null);
  const select = (fact: VerifiedFact<unknown>, title: string) => setPanel({ title, fact });
  const fx = it.currency?.value ?? null;
  const heads = it.query.party.adults + it.query.party.children;
  const places = it.days.reduce((n, d) => n + d.items.filter((i) => i.kind !== "food").length, 0);

  const route = flightRoute({
    dest,
    place,
    cities: it.query.destinations,
    country: it.query.country,
    origin: it.query.origin,
    depart: it.query.start_date,
    back: it.query.end_date,
  });

  const usual =
    route?.from !== "SEL"
      ? undefined
      : dest
        ? { krw: dest.flight.fare_mid_krw, checked_at: CATALOG_CHECKED_AT }
        : place?.air?.fare_krw
          ? { krw: place.air.fare_krw, checked_at: PLACES_CHECKED_AT }
          : undefined;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
          {dest?.title ?? it.query.destinations.map(cityKo).join(" · ")} {it.days.length - 1}박 {it.days.length}일
        </h2>
        <p className="mt-1 text-muted">
          {it.query.start_date} ~ {it.query.end_date}, {heads}명, 방문지 {places}곳
        </p>
        <p className="mt-2 text-lg">
          예상 경비 <b className="tabular-nums">{fx ? approxLocal(it.budget.total_krw, fx) : krw(it.budget.total_krw)}</b>
          {fx && <b className="tabular-nums"> <span className="whitespace-nowrap">(약 {krw(roundWon(it.budget.total_krw))})</span></b>}
          <span className="ml-2 text-sm text-muted">1인 {fx ? `약 ${krw(roundWon(it.budget.per_person_krw))}` : krw(it.budget.per_person_krw)}</span>
        </p>
      </div>

      {route && (
        <section className="panel p-4">
          <h3 className="mb-2 font-bold">최저가 항공권</h3>
          <FareSearch key={Object.values(route).join()} trip={route} usual={usual} auto />
        </section>
      )}

      {it.notes.length > 0 && (
        <ul className="panel space-y-1 p-4 text-sm text-muted">
          {it.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}

      <RateBar itinerary={it} onSelect={select} onRates={(fresh) => onRates((t) => withRates(t, fresh))} />

      <nav className="-mx-4 flex gap-1 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0">
        {TABS.map((t) => (
          <button
            key={t.v}
            type="button"
            aria-pressed={tab === t.v}
            onClick={() => setTab(t.v)}
            className={`min-h-11 shrink-0 border-b-2 px-3 text-sm ${
              tab === t.v ? "border-brand font-bold text-brand" : "border-transparent text-muted"
            }`}
          >
            {t.l}
          </button>
        ))}
      </nav>

      {tab === "timeline" && (
        <>
          <WeatherStrip weather={it.weather} onSelect={select} />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={editing}
              onClick={() => setEditing((e) => !e)}
              className={`min-h-11 rounded-md px-4 font-bold ${editing ? "bg-brand text-on-brand" : "border border-brand text-brand"}`}
            >
              {editing ? "편집 마치기" : "일정 바꾸기"}
            </button>
            {!editing && it.days.length > 1 && (
              <button type="button" onClick={() => setTab("lodging")} className="min-h-11 rounded-md border border-brand px-4 font-bold text-brand">
                추천 숙소 보기
              </button>
            )}
            {onUndo && (
              <button type="button" onClick={onUndo} className="min-h-11 rounded-md border border-line px-3 text-sm">
                한 번 되돌리기
              </button>
            )}
            {edited && (
              <button type="button" onClick={onReset} className="min-h-11 rounded-md border border-line px-3 text-sm">
                처음 일정으로
              </button>
            )}
          </div>
          {editing ? <TripEditor itinerary={it} onChange={onEdit} /> : <Timeline itinerary={it} onSelect={select} />}
          {!editing && <LodgingPicks itinerary={it} limit={3} onMore={() => setTab("lodging")} />}
          <HotspotLinks itinerary={it} />
          <ConceptSummary itinerary={it} />
        </>
      )}
      {tab === "access" && (
        <>
          {dest && <HowToGo dest={dest} origin={it.query.origin} startDate={it.query.start_date} />}
          {place && <PlaceAccess place={place} origin={it.query.origin} startDate={it.query.start_date} />}
          <Transfers transfers={it.transfers} onSelect={select} />
          {(place?.cc !== "KR" || place.air) && <FlightLinks itinerary={it} />}
        </>
      )}
      {tab === "budget" && <BudgetBreakdown budget={it.budget} onSelect={select} />}
      {tab === "lodging" && <LodgingPicks itinerary={it} />}
      {tab === "map" && <GoogleMap itinerary={it} />}
      {tab === "report" && <VerificationReport itinerary={it} onSelect={select} />}

      <SourcePanel data={panel} onClose={() => setPanel(null)} />
    </div>
  );
}
