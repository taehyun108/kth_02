import type { VerifiedFact } from "@/core/types/verified-fact";
import type { GeoPoint, Poi, Restaurant } from "@/core/types/domains";
import type { ItineraryDay, ItineraryItem, VerificationSummary } from "@/core/types/itinerary";
import { hasSourcedValue } from "@/core/types/verified-fact";
import { haversineMeters } from "@/lib/geo";
import { openWindows } from "@/lib/opening-hours";
import type { LegFn } from "./leg";
import { DEFAULT_STAY_MIN, isMuseum, stayMinutes } from "./stay";

const H = 60;
// 조립 파라미터(§6). 시각은 자정 기준 분.
export const PLAN = {
  DAY_START_MIN: 9 * H,
  /** 낮 관광을 마치는 시각. 저녁 식사 전에 숙소에 들르거나 쉴 틈을 남긴다. */
  DAY_POI_END: 17 * H + 45,
  /** 오후 늦게 도착한 날은 이때까지 관광한다(심야 배치 방지). */
  ARRIVAL_DAY_POI_END: 20 * H,
  LATE_START: 14 * H,
  /** 영업시간을 모르는 실내 시설은 이 시각 이후에 넣지 않는다. */
  UNKNOWN_CLOSE: 17 * H + 30,
  LUNCH: { from: 11 * H + 20, latest: 14 * H, minutes: 60 },
  DINNER: { from: 18 * H, latest: 20 * H + 30, minutes: 75 },
  /** 야경은 이 시각 이후에 넣고 이때까지 마친다. */
  EVENING_FROM: 18 * H,
  EVENING_END: 22 * H + 30,
  /** 문 여는 시각을 기다리는 한도. 아침 첫 일정은 늦게 시작하면 되므로 더 길게 본다. */
  MAX_WAIT: 40,
  MAX_WAIT_FIRST: 120,
  /** 빈 시간을 채우려고 추천 장소를 더할 때 허용하는 이동시간. */
  SPARE_MAX_LEG: 35,
  /** 식당은 이 거리 안에서만 고른다. */
  FOOD_MAX_KM: 3,
  /** 하루에 박물관·미술관만 이어지지 않게 한다(사용자가 담은 곳은 예외). */
  MAX_MUSEUMS: 2,
  MAX_ACTIVITY_MIN: 10 * H, // 하루 활동 상한 10시간
  TRAVEL_RATIO_WARN: 0.35,
} as const;

type PoiFact = VerifiedFact<Poi> & { value: Poi };
type FoodFact = VerifiedFact<Restaurant> & { value: Restaurant };

export interface DayAssemblyInput {
  date: string;
  weekday: number; // 0=일 … 6=토
  city: string;
  /** 이 날 갈 곳(동선 순). 사용자가 담은 곳은 먼저 배치한다. */
  pois: VerifiedFact<Poi>[];
  /** 해 진 뒤에 갈 곳(야경·야시장). */
  evening?: VerifiedFact<Poi>;
  /** 시간이 남을 때 넣을 후보(추천 순). */
  spares?: VerifiedFact<Poi>[];
  /** 식당 후보(추천 순). */
  foods?: VerifiedFact<Restaurant>[];
  leg: LegFn;
  firstDayStartMin?: number; // 첫날 도착·입국심사 반영 시작시각
  lastDayEndMin?: number; // 마지막날 공항 역산 종료시각
}

/** 분(자정 기준) → "HH:MM". */
export function toHHMM(min: number): string {
  const h = Math.floor(min / 60) % 24;
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** "HH:MM" → 분(자정 기준). */
function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h! * 60 + m!;
}

type Hours = Pick<Poi, "closed_days" | "opening_hours">;

/** 요일별 영업시간이 [s,e] 를 통째로 포함하는지. 정보가 없으면 막지 않는다(추정 금지). */
export function fitsOpeningHours(place: Hours, weekday: number, startMin: number, endMin: number): boolean {
  if (place.closed_days?.includes(weekday)) return false;
  const oh = place.opening_hours;
  if (!oh || oh.length !== 7) return true;
  return openWindows(oh[weekday]).some(([o, c]) => startMin >= o && endMin <= c);
}

/** at 이후 문이 열려 있는 가장 이른 시작 시각. 그날 불가능하면 null. */
function openStart(place: Hours, weekday: number, at: number, minutes: number): number | null {
  if (fitsOpeningHours(place, weekday, at, at + minutes)) return at;
  if (place.closed_days?.includes(weekday)) return null;
  const starts = openWindows(place.opening_hours?.[weekday])
    .filter(([o, c]) => o >= at && o + minutes <= c)
    .map(([o]) => o);
  return starts.length > 0 ? Math.min(...starts) : null;
}

/** 그날 낮 관광을 끝내야 하는 시각. */
function poiEndCap(startMin: number, endCap: number): number {
  return Math.min(endCap, startMin >= PLAN.LATE_START ? PLAN.ARRIVAL_DAY_POI_END : PLAN.DAY_POI_END);
}

/** 항공편 시각으로 제한된 하루에 관광지를 한 곳이라도 넣을 수 있는지. */
export function canHostPoi(startMin: number = PLAN.DAY_START_MIN, endCap: number = 24 * 60): boolean {
  return startMin + DEFAULT_STAY_MIN <= poiEndCap(startMin, endCap);
}

/** 해가 진 뒤가 좋은 곳인지. */
export function isEvening(p: Poi): boolean {
  return p.time_pref === "evening" || (p.not_before !== undefined && toMinutes(p.not_before) >= 17 * 60);
}

/**
 * 하루 일정을 시간 순서대로 채운다. 매번 지금 있는 곳에서 가깝고 그 시각에 열려 있는 곳을 고르고,
 * 식사 시간이 되면 그 자리에서 가까운 식당을 넣는다. 야경 명소는 저녁 식사 뒤에 둔다.
 */
export function assembleDay(input: DayAssemblyInput): ItineraryDay {
  const { weekday, leg } = input;
  const start = input.firstDayStartMin ?? PLAN.DAY_START_MIN;
  const endCap = input.lastDayEndMin ?? 24 * 60;
  const items: ItineraryItem[] = [];
  const warnings: string[] = [];
  const planned = input.pois.filter(hasSourcedValue);
  const spares = (input.spares ?? []).filter(hasSourcedValue);
  const foods = (input.foods ?? []).filter(hasSourcedValue);
  const cuisines = new Set<string>();
  let cursor = start;
  let here: GeoPoint | null = null;
  let activity = 0;
  let travel = 0;
  let inPark = false;
  let museums = 0;

  const go = (to: GeoPoint) => (here ? leg(here, to) : null);
  const put = (kind: ItineraryItem["kind"], fact: PoiFact | FoodFact, at: number, minutes: number) => {
    const l = go(fact.value.location);
    items.push({
      kind,
      name: fact.value.name,
      place: fact,
      start: toHHMM(at),
      end: toHHMM(at + minutes),
      ...(l ? { travel_from_prev: l } : {}),
    });
    travel += l?.minutes ?? 0;
    activity += minutes;
    cursor = at + minutes;
    here = fact.value.location;
  };

  // ── 저녁에 갈 곳을 먼저 정한다. 저녁 식사 뒤에 안 되면 해 질 무렵, 그것도 안 되면 낮 후보로 돌린다.
  let evening: PoiFact | null = null;
  let beforeDinner = false;
  if (input.evening && hasSourcedValue(input.evening)) {
    const p = input.evening.value;
    const min = stayMinutes(p);
    const fits = (at: number) => at + min <= Math.min(endCap, PLAN.EVENING_END) && fitsOpeningHours(p, weekday, at, at + min);
    if (fits(PLAN.DINNER.from + PLAN.DINNER.minutes + 30)) evening = input.evening;
    else if (fits(16 * H + 45) && !p.not_before) [evening, beforeDinner] = [input.evening, true];
    else if (!p.not_before) planned.push(input.evening);
  }
  const poiCap = beforeDinner ? Math.min(poiEndCap(start, endCap), 16 * H + 30) : poiEndCap(start, endCap);

  const eat = (slot: typeof PLAN.LUNCH | typeof PLAN.DINNER): boolean => {
    let best: { f: FoodFact; at: number; cost: number } | null = null;
    const goal = slot === PLAN.DINNER && evening && !beforeDinner ? evening.value.location : null;
    foods.forEach((f, rank) => {
      const at = here ?? planned[0]?.value.location ?? f.value.location;
      const km = haversineMeters(at, f.value.location) / 1000;
      // 저녁 먹고 야경을 보러 갈 때는 야경 명소 쪽 식당도 좋다
      const goalKm = goal ? haversineMeters(goal, f.value.location) / 1000 : km;
      if (Math.min(km, goalKm) > PLAN.FOOD_MAX_KM) return;
      const from = Math.max(cursor + (go(f.value.location)?.minutes ?? 0), slot.from);
      const open = openStart(f.value, weekday, from, slot.minutes);
      if (open === null || open > slot.latest || open - from > 45 || open + slot.minutes > endCap) return;
      const cuisine = mainCuisine(f.value);
      const cost =
        (goal ? 0.3 * km + goalKm : km) +
        rank * 0.02 +
        (open - from) / 40 +
        (cuisine && cuisines.has(cuisine) ? 1 : 0) +
        (f.value.opening_hours ? 0 : 0.3);
      if (!best || cost < best.cost) best = { f, at: open, cost };
    });
    if (!best) return false;
    const { f, at } = best as { f: FoodFact; at: number };
    put("food", f, at, slot.minutes);
    foods.splice(foods.indexOf(f), 1);
    const c = mainCuisine(f.value);
    if (c) cuisines.add(c);
    return true;
  };

  const nextPoi = (): { fact: PoiFact; at: number; minutes: number; from: PoiFact[] } | null => {
    for (const list of [planned, spares]) {
      let best: { fact: PoiFact; at: number; minutes: number; from: PoiFact[]; cost: number } | null = null;
      list.forEach((fact, i) => {
        const p = fact.value;
        const minutes = stayMinutes(p);
        const l = go(p.location)?.minutes ?? 0;
        if (isMuseum(p) && !p.pick && museums >= PLAN.MAX_MUSEUMS) return;
        if (list === spares && (p.all_day || l > PLAN.SPARE_MAX_LEG)) return;
        const from = Math.max(cursor + l, p.not_before ? toMinutes(p.not_before) : 0);
        const at = openStart(p, weekday, from, minutes);
        if (at === null || at - from > (here ? PLAN.MAX_WAIT : PLAN.MAX_WAIT_FIRST)) return;
        if (at + minutes > poiCap || activity + minutes > PLAN.MAX_ACTIVITY_MIN) return;
        if (!p.opening_hours && isIndoor(p) && start < PLAN.LATE_START && at + minutes > PLAN.UNKNOWN_CLOSE) return;
        const cost =
          l +
          (at - from) +
          i * 2 +
          (p.pick ? -60 : 0) +
          (p.all_day ? -40 : 0) +
          (p.time_pref === "morning" ? (at < 11 * H ? -30 : 10) : 0) +
          (p.time_pref === "evening" ? 25 : 0);
        if (!best || cost < best.cost) best = { fact, at, minutes, from: list, cost };
      });
      if (best) return best;
    }
    return null;
  };

  // ── 낮 일정
  let lunchDone = start > PLAN.LUNCH.latest;
  const lunch = () => {
    lunchDone = true;
    if (eat(PLAN.LUNCH)) return;
    const at = Math.max(cursor, PLAN.LUNCH.from);
    if (at > PLAN.LUNCH.latest || at + PLAN.LUNCH.minutes > endCap) return;
    cursor = at + PLAN.LUNCH.minutes;
    warnings.push(`동선 근처에서 그 시간에 여는 식당을 찾지 못해 ${toHHMM(at)}부터 1시간을 점심시간으로 비워 두었습니다.`);
  };
  for (;;) {
    if (!lunchDone && cursor >= PLAN.LUNCH.from) {
      lunch();
      continue;
    }
    const n = nextPoi();
    // 이 곳을 다 보고 나면 점심이 너무 늦어지는 경우 먼저 먹는다
    if (!lunchDone && (!n || (!n.fact.value.all_day && n.at + n.minutes > 13 * H + 10))) {
      lunch();
      continue;
    }
    if (!n) break;
    put("poi", n.fact, n.at, n.minutes);
    n.from.splice(n.from.indexOf(n.fact), 1);
    if (isMuseum(n.fact.value)) museums++;
    if (n.fact.value.all_day) lunchDone = inPark = true;
  }

  // ── 해 질 무렵·저녁 식사·야경
  const night = (from: number) => {
    if (!evening) return;
    const p = evening.value;
    const minutes = stayMinutes(p);
    const at = openStart(
      p,
      weekday,
      Math.max(cursor + (go(p.location)?.minutes ?? 0), from, p.not_before ? toMinutes(p.not_before) : 0),
      minutes,
    );
    if (at === null || at + minutes > Math.min(endCap, PLAN.EVENING_END) || activity + minutes > PLAN.MAX_ACTIVITY_MIN) return;
    put("poi", evening, at, minutes);
  };
  if (beforeDinner) night(16 * H + 45);
  if (start <= PLAN.DINNER.latest && endCap >= PLAN.DINNER.from + PLAN.DINNER.minutes && !eat(PLAN.DINNER)) {
    const at = Math.max(cursor, PLAN.DINNER.from);
    warnings.push(`동선 근처에서 그 시간에 여는 식당을 찾지 못해 ${toHHMM(at)}부터 저녁 식사 시간을 비워 두었습니다.`);
    cursor = at + PLAN.DINNER.minutes;
  }
  if (!beforeDinner) night(PLAN.EVENING_FROM);

  if (inPark) warnings.push("종일 코스가 있는 날입니다. 점심은 안에서 먹는 것으로 잡았습니다.");
  const total = activity + travel;
  const travel_ratio = total > 0 ? travel / total : 0;
  if (travel_ratio > PLAN.TRAVEL_RATIO_WARN) {
    warnings.push(`이동이 많은 날입니다. 전체 시간의 ${(travel_ratio * 100).toFixed(0)}%를 이동에 씁니다.`);
  }

  return {
    date: input.date,
    weekday,
    city: input.city,
    items,
    total_activity_minutes: activity,
    total_travel_minutes: travel,
    travel_ratio,
    warnings,
  };
}

function mainCuisine(r: Restaurant): string | undefined {
  return r.cuisine?.split(/[;,]/)[0]?.trim().toLowerCase() || undefined;
}

/** 문을 닫는 시설인지(거리·공원·전망 장소는 늦게도 볼 수 있다). */
function isIndoor(p: Poi): boolean {
  return (p.categories ?? []).some((c) => c === "history" || c === "religious" || c === "art" || c === "family");
}

/** 검증 등급 분포 요약(§8 검증 리포트). */
export function summarize(facts: VerifiedFact<unknown>[]): VerificationSummary {
  let high = 0;
  let medium = 0;
  let low = 0;
  for (const f of facts) {
    if (f.confidence === "high") high++;
    else if (f.confidence === "medium") medium++;
    else low++;
  }
  const total = facts.length;
  return { high, medium, low, total, high_ratio: total > 0 ? high / total : 0 };
}
