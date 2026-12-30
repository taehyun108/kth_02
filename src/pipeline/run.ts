import { HOTEL_CLASSES, hotelClass } from "@/lib/lodging";
import type { TripQuery, GeoContext } from "@/agents/types";
import type { VerifiedFact } from "@/core/types/verified-fact";
import type {
  Poi,
  Restaurant,
  Hotel,
  WeatherDay,
  CurrencyInfo,
  FlightOption,
  LogisticsInfo,
} from "@/core/types/domains";
import type { Itinerary, ItineraryDay, CityLodging } from "@/core/types/itinerary";
import type { RoutePlan, DayRoute } from "@/agents/route-agent";
import type { Place } from "@/planner/cluster";
import type { GeoPoint } from "@/core/types/domains";
import { hasSourcedValue } from "@/core/types/verified-fact";
import { haversineMeters } from "@/lib/geo";
import { assembleDay, canHostPoi, isEvening, summarize } from "@/planner/assemble";
import { estimateLeg, type LegFn } from "@/planner/leg";
import { flightWindow } from "@/planner/flight-window";
import { estimateBudget } from "@/planner/budget";
import { planTransfers, type CityNode } from "@/agents/transfer-agent";
import { dayCount, allocateNights } from "@/agents/schema";
import { mergePicks, pickedSpots, spotFact } from "@/catalog/picks";

/**
 * 파이프라인 의존성. 수집 에이전트는 내부에서 verifier 를 거쳐 VerifiedFact 를
 * 반환한다. planner(assemble)/budget 은 여기서 걸러진 '검증 통과' 데이터만 본다(§2).
 * resolveContext 는 도시명 단위로 호출된다(다중 도시).
 */
export type PlaceFact = VerifiedFact<Poi> | VerifiedFact<Restaurant>;

export interface PipelineDeps {
  resolveContext: (city: string, q: TripQuery) => Promise<GeoContext>;
  collectPois: (ctx: GeoContext, q: TripQuery) => Promise<VerifiedFact<Poi>[]>;
  /** near: 갈 곳들의 좌표. 그 주변 식당을 찾는다. */
  collectFood: (ctx: GeoContext, q: TripQuery, near: GeoPoint[]) => Promise<VerifiedFact<Restaurant>[]>;
  /** 일정에 들어간 곳을 공식 사이트로 한 번 더 확인한다. 받은 순서대로 돌려준다. */
  confirmPlaces?: (facts: PlaceFact[]) => Promise<PlaceFact[]>;
  collectHotels: (ctx: GeoContext, q: TripQuery) => Promise<VerifiedFact<Hotel>[]>;
  collectCurrency: (ctx: GeoContext) => Promise<VerifiedFact<CurrencyInfo>>;
  collectWeather: (ctx: GeoContext, startDate: string, endDate: string) => Promise<VerifiedFact<WeatherDay>[]>;
  collectFlights: (ctx: GeoContext, q: TripQuery) => Promise<VerifiedFact<FlightOption>[]>;
  collectLogistics: (ctx: GeoContext, q: TripQuery) => Promise<VerifiedFact<LogisticsInfo>>;
  buildRoute: (places: Place[], days: number, mode: TripQuery["transport"][number]) => Promise<RoutePlan>;
}

interface CityBundle {
  city: string;
  ctx: GeoContext | null;
  days: ItineraryDay[];
  pois: VerifiedFact<Poi>[];
  food: VerifiedFact<Restaurant>[];
  hotels: VerifiedFact<Hotel>[];
  weather: VerifiedFact<WeatherDay>[];
}

export async function runPipeline(query: TripQuery, deps: PipelineDeps): Promise<Itinerary> {
  const notes: string[] = [];
  const nDays = dayCount(query.start_date, query.end_date);
  const cityNames = query.destinations;
  const alloc = allocateNights(nDays, cityNames.length); // 도시별 일수
  const primaryMode = query.transport[0] ?? "transit";

  // 도시별 시작 인덱스(전역 날짜 오프셋)
  const startIndex: number[] = [];
  alloc.reduce((acc, n, i) => ((startIndex[i] = acc), acc + n), 0);

  // 단계별 시간 상한의 합이 서버 제한(52초)을 넘지 않게 한다:
  // 좌표 8 → 관광지 20 → 식당 10 → 동선 5 → 공식 사이트 확인 7. 나머지는 그동안 함께 조회한다.
  const ctxs = await Promise.all(cityNames.map((city) => safe(() => deps.resolveContext(city, query), null, 8_000)));
  const first = ctxs.find((c) => c !== null);
  // 국가 단위 정보(통화/입국정보) + 출발지 항공: 한 번만
  const national = first
    ? Promise.all([
        // 나라가 여럿이면 통화마다 한 번씩
        Promise.all(
          ctxs
            .filter((c, i): c is GeoContext => !!c && ctxs.findIndex((o) => o?.currency_code === c.currency_code) === i)
            .map((c) => safe(() => deps.collectCurrency(c), null, 12_000)),
        ),
        safe(() => deps.collectLogistics(first, query), null, 12_000),
        safe(() => deps.collectFlights(first, query), [] as VerifiedFact<FlightOption>[], 12_000),
      ])
    : null;
  const bundles = await Promise.all(
    cityNames.map((city, ci) => buildCity(query, deps, city, ctxs[ci]!, startIndex[ci]!, alloc[ci]!, primaryMode)),
  );

  const resolved = bundles.filter((b) => b.ctx !== null);
  if (resolved.length === 0 || !national) {
    return emptyItinerary(
      query,
      nDays,
      cityNames,
      "목적지 컨텍스트(좌표/통화)를 조회하지 못해 일정을 생성할 수 없습니다. (이 환경은 외부 API 접근이 차단되어 있습니다)",
    );
  }

  const firstCtx = resolved[0]!.ctx!;

  const [rates, logistics, flights] = await national;
  const currency = rates[0] ?? null;
  const currencies = rates.slice(1).filter((f) => f !== null && f.value !== null) as VerifiedFact<CurrencyInfo>[];

  const days = await confirmDays(bundles.flatMap((b) => b.days), deps);
  const placedPlaces = days.flatMap((d) => d.items);
  const placedPois = placedPlaces.flatMap((i) => (i.kind === "poi" ? [i.place as VerifiedFact<Poi>] : []));
  const placedFood = placedPlaces.flatMap((i) => (i.kind === "food" ? [i.place as VerifiedFact<Restaurant>] : []));
  const allPois = bundles.flatMap((b) => b.pois);
  const allFood = bundles.flatMap((b) => b.food);
  const weather = bundles.flatMap((b) => b.weather);

  // 도시별 추천 숙소: 동선(관광지 중심) 근접 + OSM 품질신호 순으로 상위 6곳
  const lodging: CityLodging[] = resolved.map((b) => ({
    city: b.city,
    options: rankHotels(b.hotels, b.days.flatMap((d) => d.items.flatMap((i) => i.place.value?.location ?? [])), b.ctx!.center),
  }));

  const poiCount = allPois.filter(hasSourcedValue).length;
  const foodCount = allFood.filter(hasSourcedValue).length;
  notes.push(`수집 결과: 관광지 ${poiCount}곳 · 식당 ${foodCount}곳 (도시 ${resolved.length}개)`);
  if (poiCount === 0) {
    notes.push("관광지 출처(Overpass/Wikipedia)를 조회하지 못했습니다. 네트워크/외부 API 상태를 확인하세요.");
  } else if (foodCount === 0 && !allPois.some((p) => p.sources.some((s) => s.name === "OpenStreetMap"))) {
    notes.push("지도 서버(OpenStreetMap)가 응답하지 않아 영업시간과 식당을 채우지 못했습니다. 잠시 뒤 다시 만들면 채워질 수 있습니다.");
  }
  for (const b of bundles) {
    if (b.ctx === null) notes.push(`'${b.city}' 컨텍스트 조회 실패로 해당 도시 일정을 비웠습니다.`);
  }

  const placed = new Set(days.flatMap((d) => d.items.map((i) => i.name)));
  const missed = cityNames.flatMap((c) => pickedSpots(query.spots, c)).filter((s) => !placed.has(s.name));
  if (missed.length > 0) {
    notes.push(
      `담은 곳 중 시간이나 휴무일이 맞지 않아 넣지 못한 곳: ${missed.map((s) => s.name_ko).join(", ")}. 날짜를 늘리거나 다른 장소를 빼면 들어갈 수 있습니다.`,
    );
  }

  // 도시 간 이동방법
  const cityNodes: CityNode[] = resolved.map((b) => ({ name: b.city, center: b.ctx!.center }));
  const transfers = planTransfers(cityNodes);

  // 예산 (검증 통과 데이터만 사용). 국내(KR)면 원화 기준.
  const domestic = firstCtx.country_code === "KR";
  const ccOf = new Map(resolved.map((b) => [b.city, b.ctx!.country_code] as const));
  const baseBudgetInput = {
    currency,
    currencies,
    day_countries: days.map((d) => ccOf.get(d.city) ?? firstCtx.country_code),
    poi_countries: days.flatMap((d) => d.items.flatMap((i) => (i.kind === "poi" ? [ccOf.get(d.city)] : []))),
    // 입장료·식비는 실제로 일정에 들어간 곳만 센다.
    pois: placedPois,
    food: placedFood,
    transfers,
    flights,
    days: nDays,
    nights: Math.max(nDays - 1, 0),
    party: query.party,
    domestic,
    country_code: firstCtx.country_code,
    ...(query.budget_krw !== undefined ? { budget_krw: query.budget_krw } : {}),
    ...(query.airfare_krw !== undefined ? { airfare_krw: query.airfare_krw } : {}),
  };
  let budget = estimateBudget({ ...baseBudgetInput, tier: "standard" });
  // 예산 초과 시 최소비용으로 재구성
  if (query.budget_krw !== undefined && budget.total_krw > query.budget_krw) {
    budget = estimateBudget({ ...baseBudgetInput, tier: "budget" });
  }

  // 검증 비율은 화면에 보이는 정보로만 센다.
  const allFacts: VerifiedFact<unknown>[] = [
    ...placedPois,
    ...placedFood,
    ...weather,
    ...flights,
    ...(currency ? [currency] : []),
    ...currencies,
    ...(logistics ? [logistics] : []),
  ];

  // 일정에 넣지 않은 곳은 추천 순서대로 남겨 화면에서 더할 수 있게 한다
  const used = new Set(placedPlaces.flatMap((i) => i.place.value?.name ?? []));
  const left = <T extends { name: string }>(facts: VerifiedFact<T>[], n: number) =>
    facts.filter(hasSourcedValue).filter((f) => !used.has(f.value.name)).slice(0, n);
  const alternatives = resolved.map((b) => ({ city: b.city, pois: left(b.pois, 20), foods: left(b.food, 15) }));

  return {
    query,
    country_code: firstCtx.country_code,
    alternatives,
    destination_center: firstCtx.center,
    cities: resolved.map((b) => ({ name: b.city, center: b.ctx!.center, country_code: b.ctx!.country_code })),
    days,
    lodging,
    transfers,
    budget,
    currency,
    ...(currencies.length > 0 ? { currencies } : {}),
    weather,
    logistics,
    flights,
    verification_summary: summarize(allFacts),
    notes,
  };
}

/** 일정에 들어간 장소들을 공식 사이트로 확인해 등급을 다시 매긴 일정을 만든다. */
async function confirmDays(days: ItineraryDay[], deps: PipelineDeps): Promise<ItineraryDay[]> {
  const facts = days.flatMap((d) => d.items.map((i) => i.place));
  if (!deps.confirmPlaces || facts.length === 0) return days;
  const checked = await safe(() => deps.confirmPlaces!(facts), facts, 7_000);
  const next = new Map<PlaceFact, PlaceFact>(facts.map((f, i) => [f, checked[i] ?? f] as const));
  return days.map((d) => ({ ...d, items: d.items.map((i) => ({ ...i, place: next.get(i.place)! })) }));
}

/** 한 도시의 일정/데이터를 조립한다. 컨텍스트 실패 시 빈 날짜 블록을 돌려준다. */
async function buildCity(
  query: TripQuery,
  deps: PipelineDeps,
  city: string,
  ctx: GeoContext | null,
  startDayIndex: number,
  block: number,
  primaryMode: TripQuery["transport"][number],
): Promise<CityBundle> {
  const dates = Array.from({ length: block }, (_, i) => addDays(query.start_date, startDayIndex + i));

  if (!ctx) {
    return { city, ctx: null, pois: [], food: [], hotels: [], weather: [], days: dates.map((d) => emptyDay(d, city)) };
  }

  const picks = pickedSpots(query.spots, city).map(spotFact);
  const [[pois, food], hotels, weather] = await Promise.all([
    (async () => {
      const discovered = await safe(() => deps.collectPois(ctx, query), [] as VerifiedFact<Poi>[], 20_000);
      // 사용자가 담은 장소를 먼저 넣고, 남는 자리를 자동 추천으로 채운다.
      const merged = mergePicks(picks, discovered);
      const near = merged.filter(hasSourcedValue).map((f) => f.value.location);
      return [merged, await safe(() => deps.collectFood(ctx, query, near), [] as VerifiedFact<Restaurant>[], 10_000)] as const;
    })(),
    safe(() => deps.collectHotels(ctx, query), [] as VerifiedFact<Hotel>[], 14_000),
    safe(
      () => deps.collectWeather(ctx, dates[0]!, dates[dates.length - 1]!),
      [] as VerifiedFact<WeatherDay>[],
      10_000,
    ),
  ]);

  // 사용자가 입력한 항공편 시각 → 여행 첫날/마지막 날의 가능 시간
  const windows = dates.map((date) =>
    flightWindow(
      {
        arrival: date === query.start_date ? query.arrival_time : undefined,
        departure: date === query.end_date ? query.departure_time : undefined,
      },
      ctx.country_code === "KR",
    ),
  );
  // 관광할 시간이 없는 날(심야 도착·이른 출국)에는 관광지를 배정하지 않고 나머지 날로 모은다.
  const poiDays = windows.flatMap((w, i) => (canHostPoi(w.firstDayStartMin, w.lastDayEndMin) ? [i] : []));

  // 낮에 갈 곳은 하루 5곳까지 날짜별로 묶고, 남는 곳은 빈 시간을 채울 후보로 둔다.
  // 야경 명소는 하루 한 곳씩 저녁으로 뺀다.
  const usable = pois.filter(hasSourcedValue);
  const nights = usable.filter((f) => isEvening(f.value)).slice(0, poiDays.length);
  const daytime = usable.filter((f) => !nights.includes(f));
  const planned = daytime.slice(0, Math.max(poiDays.length * DAY_POIS, picks.length));
  const places: Place[] = planned.map((f, i) => ({
    id: `${city}-poi-${i}`,
    location: f.value.location,
    ...(f.value.time_pref ? { time_pref: f.value.time_pref } : {}),
  }));
  // 라우팅은 외부 API(차량 OSRM)에 기댈 수 있으므로 상한과 네트워크가 필요 없는 대안을 둔다.
  const route: RoutePlan =
    places.length > 0 && poiDays.length > 0
      ? await safe(
          () => deps.buildRoute(places, poiDays.length, primaryMode),
          fallbackRoute(places, poiDays.length),
          5_000,
        )
      : { days: [], estimated: true, source_name: "" };
  const leg = legFrom(route, places, primaryMode);

  const factById = new Map(places.map((p, i) => [p.id, planned[i]!] as const));
  const groups = dates.map((_, i) =>
    (route.days[poiDays.indexOf(i)]?.ordered_place_ids ?? []).flatMap((id) => factById.get(id) ?? []),
  );
  const nightOf = assignNights(nights, groups, poiDays);

  const spares = daytime.slice(planned.length);
  const usedFood = new Set<unknown>();
  const build = (i: number, dayPois: VerifiedFact<Poi>[], extra: VerifiedFact<Poi>[], keepFood: Set<unknown>) => {
    const w = windows[i]!;
    const evening = nightOf.get(i);
    return assembleDay({
      date: dates[i]!,
      weekday: new Date(dates[i]! + "T00:00:00Z").getUTCDay(),
      city,
      pois: dayPois,
      ...(evening ? { evening } : {}),
      spares: extra,
      foods: food.filter((f) => !keepFood.has(f)),
      leg,
      ...(w.firstDayStartMin !== undefined ? { firstDayStartMin: w.firstDayStartMin } : {}),
      ...(w.lastDayEndMin !== undefined ? { lastDayEndMin: w.lastDayEndMin } : {}),
    });
  };
  const placedIn = (d: ItineraryDay) => new Set<unknown>(d.items.map((it) => it.place));

  const days: ItineraryDay[] = [];
  dates.forEach((_, i) => {
    // 다른 날에 배정된 곳은 건드리지 않고, 앞날에서 못 넣은 곳과 예비 후보로만 빈 시간을 채운다.
    const day = build(i, groups[i]!, poiDays.includes(i) ? spares : [], usedFood);
    const placed = placedIn(day);
    placed.forEach((p) => usedFood.add(p));
    for (let k = spares.length - 1; k >= 0; k--) if (placed.has(spares[k]!)) spares.splice(k, 1);
    spares.unshift(...groups[i]!.filter((f) => !placed.has(f)));
    days.push(day);
  });

  // 담은 곳이 휴무일 등으로 빠졌으면 다른 날에 넣어 본다. 그날 담은 다른 곳이 밀려나면 하지 않는다.
  const picked = (f: VerifiedFact<Poi>) => f.value?.pick !== undefined;
  for (const miss of groups.flat().filter((f) => picked(f) && !days.some((d) => placedIn(d).has(f)))) {
    for (const i of poiDays) {
      const before = days[i]!;
      const now = [...placedIn(before)];
      const pois = usable.filter((f) => now.includes(f));
      const others = new Set(days.flatMap((d, k) => (k === i ? [] : [...placedIn(d)])));
      const after = build(i, [miss, ...pois], [], others);
      const got = placedIn(after);
      if (got.has(miss) && pois.filter(picked).every((f) => got.has(f))) {
        days[i] = after;
        break;
      }
    }
  }

  return {
    city,
    ctx,
    pois,
    food,
    hotels,
    weather,
    days: days.map((day, i) => ({
      ...day,
      warnings: [
        ...windows[i]!.notes,
        ...(poiDays.includes(i) ? [] : ["관광할 시간이 없어 관광지를 배정하지 않았습니다."]),
        ...day.warnings,
      ],
    })),
  };
}

const DAY_POIS = 5;

/** 야경 명소를 동선이 가장 가까운 날에 하루 한 곳씩 나눈다. */
function assignNights(
  nights: VerifiedFact<Poi>[],
  groups: VerifiedFact<Poi>[][],
  days: number[],
): Map<number, VerifiedFact<Poi>> {
  const out = new Map<number, VerifiedFact<Poi>>();
  for (const n of nights) {
    const free = days.filter((d) => !out.has(d));
    const far = (d: number) => {
      const c = poiCentroid(groups[d]!);
      return c && n.value ? haversineMeters(c, n.value.location) : Number.MAX_SAFE_INTEGER;
    };
    const best = free.sort((a, b) => far(a) - far(b))[0];
    if (best !== undefined) out.set(best, n);
  }
  return out;
}

/** 실제 경로로 계산한 값이 있으면 그것을, 없으면 거리 추정을 쓴다. */
function legFrom(route: RoutePlan, places: Place[], mode: TripQuery["transport"][number]): LegFn {
  const idAt = new Map(places.map((p) => [p.location, p.id] as const));
  return (from, to) => {
    const guess = estimateLeg(from, to, mode);
    const sec = guess.mode === "car" ? route.measured?.[`${idAt.get(from)}|${idAt.get(to)}`] : undefined;
    return sec === undefined
      ? guess
      : { minutes: Math.max(1, Math.round(sec / 60)), mode: "car", estimated: false, source_name: route.source_name };
  };
}

/** 그날 방문지들의 중심 좌표. 방문지가 없으면 null. */
function poiCentroid(pois: VerifiedFact<Poi>[]): GeoPoint | null {
  const pts = pois.filter(hasSourcedValue).map((p) => p.value.location);
  return pts.length > 0 ? centroidOf(pts) : null;
}

/**
 * 라우팅 실패/시간초과 시의 폴백 경로 — 외부 API 없이 장소를 날짜별로 순차 균등
 * 배정한다. 동선 최적화는 없지만 '수집된 POI 가 있는데 일정이 빈' 상황을 막는다.
 */
function fallbackRoute(places: Place[], days: number): RoutePlan {
  const k = Math.max(days, 1);
  const per = Math.ceil(places.length / k);
  const dayRoutes: DayRoute[] = [];
  for (let d = 0; d < k; d++) {
    const slice = places.slice(d * per, (d + 1) * per);
    dayRoutes.push({
      day_index: d,
      ordered_place_ids: slice.map((p) => p.id),
      leg_seconds: slice.map(() => 0),
      total_travel_seconds: 0,
    });
  }
  return { days: dayRoutes, estimated: true, source_name: "순차 배정(라우팅 미조회)" };
}

/**
 * 도시 추천 숙소: 지도에 실제로 있는 숙소를 방문지와 가까운 순으로 세우되, 성급이 높은 곳만 나오지 않게
 * 고급·일반·실속에서 두 곳씩 먼저 뽑는다. 요금과 평점은 자료가 없어 쓰지도 지어내지도 않는다(§0).
 */
function rankHotels(hotels: VerifiedFact<Hotel>[], visits: GeoPoint[], cityCenter: GeoPoint): VerifiedFact<Hotel>[] {
  const center = visits.length > 0 ? centroidOf(visits) : cityCenter;
  const score = (h: Hotel) =>
    -haversineMeters(h.location, center) / 1000 + (h.notable ? 0.8 : 0) + (h.website ? 0.4 : 0) + (h.name_ko || h.name_en ? 0.2 : 0);
  const sorted = hotels.filter(hasSourcedValue).sort((a, b) => score(b.value) - score(a.value));
  const picks = HOTEL_CLASSES.flatMap((c) => sorted.filter((f) => hotelClass(f.value) === c).slice(0, 2));
  return [...picks, ...sorted.filter((f) => !picks.includes(f)).slice(0, 6 - picks.length)].sort(
    (a, b) => HOTEL_CLASSES.indexOf(hotelClass(a.value)) - HOTEL_CLASSES.indexOf(hotelClass(b.value)),
  );
}

function centroidOf(pts: GeoPoint[]): GeoPoint {
  const s = pts.reduce((a, p) => ({ lat: a.lat + p.lat, lng: a.lng + p.lng }), { lat: 0, lng: 0 });
  return { lat: s.lat / pts.length, lng: s.lng / pts.length };
}

function emptyDay(date: string, city: string): ItineraryDay {
  return {
    date,
    weekday: new Date(date + "T00:00:00Z").getUTCDay(),
    city,
    items: [],
    total_activity_minutes: 0,
    total_travel_minutes: 0,
    travel_ratio: 0,
    warnings: [],
  };
}

function emptyItinerary(query: TripQuery, nDays: number, cityNames: string[], note: string): Itinerary {
  const days: ItineraryDay[] = [];
  const alloc = allocateNights(nDays, cityNames.length);
  let idx = 0;
  cityNames.forEach((city, ci) => {
    for (let i = 0; i < alloc[ci]!; i++) days.push(emptyDay(addDays(query.start_date, idx++), city));
  });
  return {
    query,
    destination_center: { lat: 0, lng: 0 },
    cities: [],
    days,
    lodging: [],
    transfers: [],
    budget: {
      currency: null,
      lines: [],
      total_krw: 0,
      verified_krw: 0,
      per_person_krw: 0,
      note: "데이터 부족으로 예산을 산출하지 못했습니다.",
      tier: "standard",
      over_budget: false,
      shortfall_krw: 0,
      domestic: false,
    },
    currency: null,
    weather: [],
    logistics: null,
    flights: [],
    verification_summary: { high: 0, medium: 0, low: 0, total: 0, high_ratio: 0 },
    notes: [note],
  };
}

function addDays(date: string, d: number): string {
  return new Date(Date.parse(date) + d * 86_400_000).toISOString().slice(0, 10);
}

/**
 * 수집 함수를 실행하되 예외/시간초과 시 fallback 반환.
 * 서버리스(60s) 한도를 넘기지 않도록 각 단계에 상한을 둔다.
 */
async function safe<T>(fn: () => Promise<T>, fallback: T, ms = 18_000): Promise<T> {
  try {
    return await Promise.race([
      fn(),
      new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
    ]);
  } catch {
    return fallback;
  }
}
