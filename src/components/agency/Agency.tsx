"use client";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { TripQuery } from "@/agents/types";
import type { Itinerary } from "@/core/types/itinerary";
import { CATALOG_CHECKED_AT, cityKo, countryOf, DEFAULT_NIGHTS, DESTINATIONS, findDestination, findPlace, PLACES_CHECKED_AT, type Destination, type Place } from "@/catalog";
import { FareSearch } from "@/components/FareSearch";
import type { Fare } from "@/lib/fares";
import { flightRoute } from "@/lib/flight-links";
import { krw } from "@/lib/format";
import { loadTrip, saveTrip, type SavedTrip } from "@/lib/saved-trip";
import { addDays, manwon, previewBudget } from "@/lib/trip";
import { APP_VERSION, newerVersion, reloadTo, takeDraft, VERSION_HEADER } from "@/lib/app-version";
import { CustomCities } from "./CustomCities";
import { DestinationDetail } from "./DestinationDetail";
import { DestinationPicker } from "./DestinationPicker";
import { PlaceDetail } from "./PlaceDetail";
import { TripForm, type TripFormState } from "./TripForm";

/** 완성된 일정 화면은 일정을 만들 때 받는다. 첫 화면에는 필요 없다. */
const loadResult = () => import("./TripResult").then((m) => m.TripResult);
const TripResult = dynamic(loadResult, { loading: () => <div className="h-96 animate-pulse rounded-lg bg-line" /> });

/** 카탈로그 항공료를 조회한 출발지. 다른 공항이면 참고가를 쓰지 않는다. */
const SEOUL_AIRPORTS = ["ICN", "GMP", "SEL"];

const LINE_LABEL: Record<string, string> = {
  flight: "왕복 교통",
  lodging: "숙박",
  food: "식사",
  local_transport: "현지 교통",
};

/** 화면에 그대로 보여 줄 수 있는 실패 사유. */
class PlanError extends Error {}

async function requestPlan(query: TripQuery): Promise<Itinerary> {
  const res = await fetch("/api/plan", {
    method: "POST",
    headers: { "content-type": "application/json", [VERSION_HEADER]: APP_VERSION },
    body: JSON.stringify(query),
  });
  const body = (await res.json().catch(() => ({}))) as Itinerary & {
    error?: string;
    timeout?: boolean;
    issues?: { message: string }[];
  };
  if (res.ok && body.days) return body;
  if (res.status === 429) throw new PlanError("요청이 많습니다. 1분 뒤에 다시 시도해 주세요.");
  if (res.status === 422) throw new PlanError(`여행 조건을 확인해 주세요. ${body.issues?.[0]?.message ?? ""}`);
  if (body.timeout && body.error) throw new PlanError(body.error);
  throw new PlanError("일정을 만들지 못했습니다. 잠시 후 다시 시도해 주세요.");
}

/** 여행사 화면: 여행지 고르기 → 상품 상세·조건 → 완성된 일정. */
export function Agency({ defaultStart }: { defaultStart: string }) {
  const first = DESTINATIONS[0]!;
  const [destId, setDestId] = useState(first.id);
  const [spots, setSpots] = useState<string[]>(first.spots.map((s) => s.id));
  const [custom, setCustom] = useState({ country: "", cities: [""] });
  const [form, setForm] = useState<TripFormState>({
    origin: first.flight.from,
    start: defaultStart,
    nights: first.recommended_nights,
    adults: 2,
    children: 0,
    style: ["history", "food"],
    transport: "transit",
    airfare: first.flight.fare_mid_krw,
    budget: 0,
    arrival_time: "",
    departure_time: "",
    concept: "",
  });
  // 항공권 검색에서 고른 편. 날짜·출발지·여행지가 바뀌면 더는 맞지 않으므로 함께 지운다.
  const [applied, setApplied] = useState<Pick<TripFormState, "airfare" | "arrival_time" | "departure_time"> | null>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const resultRef = useRef<HTMLElement>(null);

  // 화면에 있는 일정. 고칠 때마다 이전 상태를 쌓아 되돌릴 수 있게 한다.
  const [trip, setTrip] = useState<(SavedTrip & { undo: Itinerary[] }) | null>(null);
  const [saved, setSaved] = useState<SavedTrip | null>(null);
  const show = (t: SavedTrip, undo: Itinerary[]) => {
    setTrip({ ...t, undo });
    setSaved(null);
    saveTrip({ itinerary: t.itinerary, original: t.original, ...(t.destId ? { destId: t.destId } : {}) });
  };

  // 새 버전을 불러오느라 새로고침한 것이면 하던 일을 이어 간다
  const [resume, setResume] = useState(false);
  useEffect(() => {
    const last = loadTrip();
    const draft = takeDraft();
    if (draft) {
      setDestId(draft.destId);
      setSpots(draft.spots);
      setCustom(draft.custom);
      setForm(draft.form);
      setResume(draft.submit);
    }
    if (draft?.viewing && last) {
      setTrip({ ...last, undo: [] });
      requestAnimationFrame(() => resultRef.current?.scrollIntoView({ block: "start" }));
    } else setSaved(last);
  }, []);

  const dest = findDestination(destId);
  const place = dest ? undefined : findPlace(destId);
  const domestic = dest?.region === "korea" || place?.cc === "KR";
  const refFare = dest?.flight.fare_mid_krw ?? place?.air?.fare_krw ?? 0;
  const cities = dest ? dest.cities : place ? [place.city] : custom.cities.map((c) => c.trim()).filter(Boolean);
  const minNights = Math.max(0, cities.length - 1);

  const [plan, setPlan] = useState<{ status: "idle" | "pending" | "done" } | { status: "error"; message: string }>({ status: "idle" });
  const pending = plan.status === "pending";
  const reload = (version: string, submit: boolean) =>
    reloadTo(version, { destId, spots, custom, form, submit, viewing: !submit && trip !== null });
  // 며칠 열어 둔 화면으로 돌아왔을 때 새 버전이 있으면 바로 불러온다
  const onReturn = useRef(() => {});
  useEffect(() => {
    onReturn.current = () => {
      if (pending || document.visibilityState !== "visible") return;
      void newerVersion().then((v) => v && reload(v, false));
    };
  });
  useEffect(() => {
    const check = () => onReturn.current();
    document.addEventListener("visibilitychange", check);
    window.addEventListener("pageshow", check);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("pageshow", check);
    };
  }, []);

  const make = async (v: { query: TripQuery; destId: string | undefined }) => {
    setPlan({ status: "pending" });
    const version = await newerVersion();
    if (version && reload(version, true)) return;
    void loadResult().catch(() => {}); // 일정을 기다리는 동안 결과 화면을 받아 둔다
    try {
      const itinerary = await requestPlan(v.query);
      show({ itinerary, original: itinerary, ...(v.destId ? { destId: v.destId } : {}) }, []);
      setPlan({ status: "done" });
    } catch (e) {
      setPlan({ status: "error", message: e instanceof PlanError ? e.message : "인터넷 연결을 확인하고 다시 시도해 주세요." });
    }
  };

  useEffect(() => {
    if (plan.status !== "idle") resultRef.current?.scrollIntoView({ block: "start" });
  }, [plan.status]);

  /** 고른 편에서 온 값만 비운다. 그 뒤에 직접 고친 값은 그대로 둔다. */
  const withoutApplied = (f: TripFormState): TripFormState => {
    if (!applied) return f;
    return {
      ...f,
      airfare: f.airfare === applied.airfare ? (SEOUL_AIRPORTS.includes(f.origin.trim().toUpperCase()) ? refFare : 0) : f.airfare,
      arrival_time: f.arrival_time === applied.arrival_time ? "" : f.arrival_time,
      departure_time: f.departure_time === applied.departure_time ? "" : f.departure_time,
    };
  };

  const patch = (p: Partial<TripFormState>) => {
    const stale = p.start !== undefined || p.nights !== undefined || p.origin !== undefined;
    if (stale) setApplied(null);
    setForm((prev) => {
      const f = stale ? withoutApplied(prev) : prev;
      const next = { ...f, ...p };
      // 참고가를 그대로 두고 출발지만 바꾸면 그 공항의 요금이 아니므로 비운다.
      if (p.origin !== undefined && refFare > 0 && f.airfare === refFare && !SEOUL_AIRPORTS.includes(p.origin.trim().toUpperCase())) {
        next.airfare = 0;
      }
      return next;
    });
  };

  const choose = (id: string) => {
    const d = findDestination(id);
    const p = d ? undefined : findPlace(id);
    setDestId(id);
    setSpots(d ? d.spots.map((s) => s.id) : []);
    setApplied(null);
    setForm((prev) => {
      const f = withoutApplied(prev);
      const fromSeoul = SEOUL_AIRPORTS.includes(f.origin.trim().toUpperCase());
      return {
        ...f,
        origin: fromSeoul ? (d?.flight.from ?? "ICN") : f.origin,
        nights: d?.recommended_nights ?? (p ? DEFAULT_NIGHTS[p.region] : f.nights),
        airfare: fromSeoul ? (d?.flight.fare_mid_krw ?? p?.air?.fare_krw ?? 0) : 0,
      };
    });
    requestAnimationFrame(() => detailRef.current?.scrollIntoView({ block: "start" }));
  };

  const nights = Math.max(form.nights, minNights);
  const back = addDays(form.start, nights);
  const route = flightRoute({ dest, place, cities, country: custom.country, origin: form.origin, depart: form.start, back });
  const applyFare = (fare: Fare) => {
    // 다음 날 도착하는 편은 여행 날짜 자체를 옮겨야 하므로 시각을 채우지 않는다
    const at = (when: string, day: string) => (when.startsWith(day) ? when.slice(11, 16) : "");
    const next = { airfare: fare.price_krw, arrival_time: at(fare.out.arrive, form.start), departure_time: at(fare.back.depart, back) };
    setApplied(next);
    setForm((f) => ({ ...f, ...next }));
  };
  const preview = previewBudget({
    nights,
    party: { adults: form.adults, children: form.children },
    airfare_krw: form.airfare,
    country_code: cities[0] ? countryOf(cities[0]) : undefined,
  });
  const usesReference = refFare > 0 && form.airfare === refFare;
  const airfareHint = usesReference
    ? `${dest ? `${CATALOG_CHECKED_AT}에 조회한 직항 요금의 중간값` : `${PLACES_CHECKED_AT}에 조회한 직항의 평소 요금`}입니다. 확인한 요금이 있으면 바꿔 주세요.`
    : applied && form.airfare === applied.airfare
      ? `고른 항공편의 요금입니다. ${applied.arrival_time ? "도착·출발 시각도 일정에 반영합니다." : "현지에 다음 날 도착하는 편이라 도착 시각은 반영하지 않습니다."}`
      : form.airfare
        ? "입력한 요금으로 계산합니다."
        : "비워 두면 합계에 항공료나 교통비가 빠집니다.";

  const submit = () => {
    if (pending || cities.length === 0) return;
    const country = dest?.country ?? place?.country ?? custom.country.trim();
    void make({
      destId: dest?.id ?? place?.city,
      query: {
        origin: form.origin.trim() || "ICN",
        ...(country ? { country } : {}),
        destinations: cities,
        start_date: form.start,
        end_date: back,
        ...(form.arrival_time ? { arrival_time: form.arrival_time } : {}),
        ...(form.departure_time ? { departure_time: form.departure_time } : {}),
        party: { adults: form.adults, children: form.children },
        ...(form.budget ? { budget_krw: form.budget } : {}),
        style: form.style,
        transport: [form.transport],
        ...(form.concept.trim() ? { concept: form.concept.trim() } : {}),
        ...(spots.length ? { spots } : {}),
        ...(form.airfare ? { airfare_krw: form.airfare } : {}),
      },
    });
  };

  useEffect(() => {
    if (!resume) return;
    setResume(false);
    submit();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 맡겨 둔 입력값이 되돌아온 뒤 한 번만 이어서 만든다
  }, [resume]);

  const title = dest ? dest.title : place ? place.ko : cities.map(cityKo).join(" · ") || "다른 도시";
  const cta = pending ? "일정 만드는 중" : "일정 만들기";

  return (
    <>
      <div className="mx-auto max-w-6xl space-y-12 px-4 pt-8 pb-32 lg:pb-16">
        {saved && !trip && (
          <div className="panel flex flex-wrap items-center gap-3 p-4">
            <p className="min-w-0 flex-1">
              지난번에 보던 {saved.itinerary.query.destinations.map(cityKo).join(" · ")} 일정이 있어요.
              <span className="block text-sm text-muted">
                {saved.itinerary.query.start_date} ~ {saved.itinerary.query.end_date}
              </span>
            </p>
            <button
              type="button"
              className="min-h-11 rounded-md border border-brand px-4 font-bold text-brand"
              onClick={() => {
                show(saved, []);
                requestAnimationFrame(() => resultRef.current?.scrollIntoView({ block: "start" }));
              }}
            >
              이어서 보기
            </button>
          </div>
        )}
        <DestinationPicker
          selected={destId}
          onSelect={choose}
          onCustom={(city) => {
            setCustom({ country: "", cities: [city] });
            choose("custom");
          }}
        />

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="grid gap-8 lg:grid-cols-[1fr_22rem] lg:items-start"
        >
          <div ref={detailRef} className="min-w-0 scroll-mt-4">
            {dest ? (
              <DestinationDetail
                dest={dest}
                spots={spots}
                onToggle={(id) => setSpots((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))}
                origin={form.origin}
                startDate={form.start}
              />
            ) : place ? (
              <PlaceDetail place={place} origin={form.origin} startDate={form.start} />
            ) : (
              <CustomCities country={custom.country} cities={custom.cities} onChange={setCustom} />
            )}
          </div>

          <aside id="conditions" className="panel scroll-mt-4 p-4 sm:p-5 lg:sticky lg:top-4">
            <h2 className="text-xl font-bold">여행 조건</h2>
            <p className="mt-0.5 mb-4 text-sm text-muted">
              {title}
              {dest && `, 담은 곳 ${spots.length}곳`}
            </p>
            <TripForm
              form={{ ...form, nights }}
              onChange={patch}
              minNights={minNights}
              airfareHint={airfareHint}
              domestic={domestic}
              fares={route && <FareSearch key={Object.values(route).join()} trip={route} onApply={applyFare} />}
            />
            <dl className="mt-4 space-y-1.5 border-t border-line pt-4 text-sm">
              {preview.lines.map((l) => (
                <div key={l.category} className="flex justify-between">
                  <dt className="text-muted">{LINE_LABEL[l.category]}</dt>
                  <dd className="tabular-nums">{krw(l.krw)}</dd>
                </div>
              ))}
              <div className="flex items-baseline justify-between border-t border-line pt-2 font-bold">
                <dt>예상 합계</dt>
                <dd className="text-lg tabular-nums">{krw(preview.total_krw)}</dd>
              </div>
            </dl>
            <p className="mt-1 text-xs text-muted">
              숙박·식사·현지 교통은 나라 물가로 어림한 값입니다.{!form.airfare && ` ${domestic ? "목적지까지 가는 교통비" : "항공료"}는 빠져 있습니다.`} 입장료
              {cities.length > 1 && "와 도시 간 이동비"}는 일정이 나온 뒤 더합니다.
            </p>
            <button
              type="submit"
              disabled={pending || cities.length === 0}
              className="mt-4 hidden h-12 w-full rounded-md bg-cta font-bold text-white disabled:opacity-60 lg:block"
            >
              {cta}
            </button>
          </aside>

          {/* 휴대폰: 합계와 버튼을 화면 아래에 고정 */}
          <div className="fixed inset-x-0 bottom-0 z-10 flex items-center gap-3 border-t border-line bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
            <a href="#conditions" className="min-w-0 flex-1">
              <span className="block truncate text-xs text-muted">
                {title} {nights}박 {nights + 1}일, {form.adults + form.children}명
              </span>
              <span className="font-bold tabular-nums">{manwon(preview.total_krw)}</span>
              <span className="ml-1.5 text-xs text-brand underline underline-offset-2">조건 바꾸기</span>
            </a>
            <button
              type="submit"
              disabled={pending || cities.length === 0}
              className="h-12 shrink-0 rounded-md bg-cta px-5 font-bold text-white disabled:opacity-60"
            >
              {cta}
            </button>
          </div>
        </form>

        <section ref={resultRef} aria-live="polite" className="scroll-mt-4">
          {pending && (
            <div className="panel p-6">
              <p className="text-lg font-bold">{title} 일정을 만들고 있습니다</p>
              <p className="mt-1 text-sm text-muted">장소와 식당, 날씨를 조회하고 동선을 짭니다. 길면 1분 가까이 걸립니다.</p>
              <div className="mt-4 h-24 animate-pulse rounded-md bg-line" />
            </div>
          )}
          {plan.status === "error" && (
            <p role="alert" className="rounded-lg bg-hot-soft p-4 text-hot">
              {plan.message}
            </p>
          )}
          {trip && !pending && (
            <TripResult
              itinerary={trip.itinerary}
              dest={trip.destId ? findDestination(trip.destId) : undefined}
              place={trip.destId && !findDestination(trip.destId) ? findPlace(trip.destId) : undefined}
              edited={trip.itinerary !== trip.original && JSON.stringify(trip.itinerary.days) !== JSON.stringify(trip.original.days)}
              onEdit={(itinerary) => show({ ...trip, itinerary }, [...trip.undo.slice(-19), trip.itinerary])}
              onUndo={
                trip.undo.length > 0
                  ? () => show({ ...trip, itinerary: trip.undo[trip.undo.length - 1]! }, trip.undo.slice(0, -1))
                  : undefined
              }
              onRates={(apply) =>
                show({ ...trip, itinerary: apply(trip.itinerary), original: apply(trip.original) }, trip.undo.map(apply))
              }
              onReset={() => show({ ...trip, itinerary: trip.original }, [...trip.undo.slice(-19), trip.itinerary])}
            />
          )}
        </section>
      </div>
    </>
  );
}
