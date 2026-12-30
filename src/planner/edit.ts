import type { CurrencyInfo, Poi, Restaurant } from "@/core/types/domains";
import type { VerifiedFact } from "@/core/types/verified-fact";
import type { Itinerary, ItineraryDay, ItineraryItem } from "@/core/types/itinerary";
import { estimateLeg } from "./leg";
import { stayMinutes } from "./stay";
import { fitsOpeningHours, isEvening, PLAN, summarize, toHHMM } from "./assemble";
import { estimateBudget } from "./budget";
import { flightWindow } from "./flight-window";
import { currencyOf } from "@/lib/currency";
import { openWindows } from "@/lib/opening-hours";
import { cityCountry, ratesOf } from "@/lib/rates";

/**
 * 사용자가 완성된 일정을 고치는 함수들. 모두 새 일정을 돌려주고 원래 일정은 건드리지 않는다.
 * 고친 자리부터 뒤쪽 시각을 다시 계산하고, 문제가 있으면 막지 않고 알린다(issues).
 * 하루(24시)를 넘기게 되는 변경만 null 로 거절한다.
 */
export type EditAction =
  | { type: "remove"; day: number; index: number }
  | { type: "move"; day: number; index: number; to: number }
  | { type: "toDay"; day: number; index: number; toDay: number }
  | { type: "time"; day: number; index: number; start: string }
  | { type: "stay"; day: number; index: number; minutes: number }
  | { type: "add"; day: number; kind: ItineraryItem["kind"]; place: VerifiedFact<Poi> | VerifiedFact<Restaurant> };

const DAY_END = 24 * 60;
export const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
/** 24:00 에 끝나는 항목은 "00:00" 으로 적힌다. */
export const stayOf = (i: ItineraryItem) => (minutesOf(i.end) - minutesOf(i.start) + DAY_END) % DAY_END;

export function applyEdit(it: Itinerary, a: EditAction): Itinerary | null {
  const days = it.days.map((d) => ({ ...d, items: [...d.items] }));
  const mode = it.query.transport[0] ?? "transit";
  const day = days[a.day];
  if (!day) return null;
  const changed = new Map<number, number>(); // 날짜 → 다시 계산할 첫 항목

  if (a.type === "add") {
    const minutes = a.kind === "food" ? PLAN.LUNCH.minutes : stayMinutes(a.place.value as Poi);
    const at = insertAt(day, a.kind, a.place.value!);
    const guess = a.kind === "food" ? (at.lunch ? PLAN.LUNCH.from : PLAN.DINNER.from) : PLAN.DAY_START_MIN;
    day.items.splice(at.index, 0, newItem(a.kind, a.place, guess, minutes));
    changed.set(a.day, at.index);
  } else {
    const item = day.items[a.index];
    if (!item) return null;
    if (a.type === "remove") {
      day.items.splice(a.index, 1);
      changed.set(a.day, a.index);
    } else if (a.type === "move") {
      if (a.to < 0 || a.to >= day.items.length) return null;
      day.items.splice(a.index, 1);
      day.items.splice(a.to, 0, unpin(item));
      changed.set(a.day, Math.min(a.index, a.to));
    } else if (a.type === "toDay") {
      const target = days[a.toDay];
      if (!target || a.toDay === a.day) return null;
      day.items.splice(a.index, 1);
      const at = insertAt(target, item.kind, item.place.value!, item).index;
      target.items.splice(at, 0, unpin(item));
      changed.set(a.day, a.index).set(a.toDay, at);
    } else if (a.type === "time") {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(a.start)) return null;
      const from = minutesOf(a.start);
      if (from + stayOf(item) > DAY_END) return null;
      day.items[a.index] = { ...item, start: a.start, end: toHHMM(from + stayOf(item)), pinned: true };
      changed.set(a.day, a.index);
    } else {
      const from = minutesOf(item.start);
      if (a.minutes < 10 || from + a.minutes > DAY_END) return null;
      day.items[a.index] = { ...item, end: toHHMM(from + a.minutes) };
      changed.set(a.day, a.index + 1);
    }
  }
  for (const [d, from] of changed) {
    const next = retime(days[d]!, it.days[d]!, from, mode, windowOf(it, d).firstDayStartMin ?? PLAN.DAY_START_MIN);
    if (!next) return null;
    days[d] = next;
  }
  return recount({ ...it, days });
}

const newItem = (kind: ItineraryItem["kind"], place: ItineraryItem["place"], at: number, minutes: number): ItineraryItem => ({
  kind,
  name: place.value!.name,
  place,
  start: toHHMM(at),
  end: toHHMM(at + minutes),
});

function unpin(i: ItineraryItem): ItineraryItem {
  const { pinned: _, ...rest } = i;
  return rest;
}

const isDinner = (i: ItineraryItem) => i.kind === "food" && i.start >= "16:00";

/** 새 장소가 들어갈 자리: 식당은 비어 있는 끼니 때, 관광지는 저녁 식사 앞, 야경은 맨 뒤. */
function insertAt(day: ItineraryDay, kind: ItineraryItem["kind"], place: Poi | Restaurant, was?: ItineraryItem): { index: number; lunch: boolean } {
  const items = day.items;
  if (kind === "food") {
    const lunch = was ? !isDinner(was) : !items.some((i) => i.kind === "food" && !isDinner(i));
    const limit = lunch ? "12:30" : "19:00";
    const at = items.findIndex((i) => i.start >= limit);
    return { index: at < 0 ? items.length : at, lunch };
  }
  const dinner = items.findIndex(isDinner);
  const night = isEvening(place as Poi) || dinner < 0;
  return { index: night ? items.length : dinner, lunch: false };
}

/** from 번째부터 시각과 이동시간을 다시 계산한다. 머무는 시간과 직접 정한 시각은 그대로 둔다. */
function retime(day: ItineraryDay, before: ItineraryDay, from: number, mode: Itinerary["query"]["transport"][number], openAt: number): ItineraryDay | null {
  const prevOf = new Map(before.items.map((i, k) => [i.place, before.items[k - 1]?.place] as const));
  const items = day.items.slice(0, from);
  const dayStart = before.items[0] ? Math.min(minutesOf(before.items[0].start), Math.max(openAt, 12 * 60)) : openAt;
  for (const item of day.items.slice(from)) {
    const prev = items[items.length - 1];
    const same = prev && prevOf.get(item.place) === prev.place && item.travel_from_prev;
    const leg = prev ? (same ? item.travel_from_prev! : estimateLeg(prev.place.value!.location, item.place.value!.location, mode)) : undefined;
    const minutes = stayOf(item);
    const ready = prev ? minutesOf(prev.end) + (leg?.minutes ?? 0) : dayStart;
    // 앞 일정이 자정에 끝나면 뒤에 넣을 자리가 없다
    if (prev && prev.end <= prev.start) return null;
    const at = item.pinned ? minutesOf(item.start) : waitForOpen(item, day.weekday, Math.max(ready, slotFrom(item)), minutes);
    if (at + minutes > DAY_END) return null;
    const { travel_from_prev: _, ...rest } = item;
    items.push({ ...rest, start: toHHMM(at), end: toHHMM(at + minutes), ...(leg ? { travel_from_prev: leg } : {}) });
  }
  const activity = items.reduce((n, i) => n + stayOf(i), 0);
  const travel = items.reduce((n, i) => n + (i.travel_from_prev?.minutes ?? 0), 0);
  return {
    ...day,
    items,
    total_activity_minutes: activity,
    total_travel_minutes: travel,
    travel_ratio: activity + travel > 0 ? travel / (activity + travel) : 0,
    // 처음 일정에 대한 안내 중 고친 뒤에는 맞지 않는 것을 뺀다
    warnings: day.warnings.filter((w) => !/비워 두었습니다|이동이 많은 날|종일 코스/.test(w)),
  };
}

/** 끼니와 야경은 너무 이르게 당기지 않는다. */
function slotFrom(i: ItineraryItem): number {
  if (i.kind === "food") return isDinner(i) ? PLAN.DINNER.from : PLAN.LUNCH.from;
  const p = i.place.value as Poi;
  if (p.not_before) return minutesOf(p.not_before);
  return isEvening(p) && i.start >= "16:00" ? 16 * 60 + 45 : 0;
}

/** 한 시간 안에 문을 열면 기다리고, 아니면 그대로 두어 알림이 뜨게 한다. */
function waitForOpen(i: ItineraryItem, weekday: number, at: number, minutes: number): number {
  const v = i.place.value!;
  if (fitsOpeningHours(v, weekday, at, at + minutes)) return at;
  const next = openWindows(v.opening_hours?.[weekday])
    .filter(([o, c]) => o > at && o - at <= 60 && o + minutes <= c)
    .map(([o]) => o);
  return next.length > 0 ? Math.min(...next) : at;
}

/** 항공편 시각으로 정해지는 그날의 시작과 끝. */
function windowOf(it: Itinerary, d: number) {
  const date = it.days[d]!.date;
  const q = it.query;
  return flightWindow(
    { arrival: date === q.start_date ? q.arrival_time : undefined, departure: date === q.end_date ? q.departure_time : undefined },
    it.budget.domestic,
  );
}

/** 그 자리에 두면 생기는 문제들. */
export function issuesOf(it: Itinerary, dayIndex: number, index: number): string[] {
  const day = it.days[dayIndex];
  const item = day?.items[index];
  const v = item?.place.value;
  if (!day || !item || !v) return [];
  const out: string[] = [];
  const from = minutesOf(item.start);
  if (v.closed_days?.includes(day.weekday) || (v.opening_hours?.length === 7 && v.opening_hours[day.weekday] === null)) out.push("이날은 쉬는 날이에요.");
  else if (!fitsOpeningHours(v, day.weekday, from, from + stayOf(item))) out.push("영업시간과 맞지 않아요.");
  const { firstDayStartMin: arrive, lastDayEndMin: leave } = windowOf(it, dayIndex);
  if (arrive !== undefined && from < arrive) out.push(`도착해서 나오는 시각(${toHHMM(arrive)})보다 일러요.`);
  if (leave !== undefined && from + stayOf(item) > leave) out.push(`공항으로 떠날 시각(${toHHMM(leave)})을 넘겨요.`);
  const prev = day.items[index - 1];
  if (prev) {
    const late = minutesOf(prev.end) + (item.travel_from_prev?.minutes ?? 0) - from;
    if (late > 0) out.push(`앞 일정과 ${late}분 겹쳐요.`);
  }
  return out;
}

/** 새로 조회한 환율로 바꾸고 예산을 다시 센다. 그 일정에 쓰지 않는 통화는 버린다. */
export function withRates(it: Itinerary, fresh: VerifiedFact<CurrencyInfo>[]): Itinerary {
  const rates = ratesOf({ ...it, currency: null, currencies: [...fresh, ...ratesOf(it)] });
  const main = currencyOf(it.country_code);
  const currency = rates.find((f) => f.value!.code === main) ?? rates[0] ?? null;
  return recount({ ...it, currency, currencies: rates.filter((f) => f !== currency) });
}

/** 고친 일정에 맞춰 예산과 검증 요약을 다시 센다. */
function recount(it: Itinerary): Itinerary {
  const items = it.days.flatMap((d) => d.items);
  const pois = items.flatMap((i) => (i.kind === "poi" ? [i.place as VerifiedFact<Poi>] : []));
  const food = items.flatMap((i) => (i.kind === "food" ? [i.place as VerifiedFact<Restaurant>] : []));
  const q = it.query;
  return {
    ...it,
    budget: estimateBudget({
      currency: it.currency,
      ...(it.currencies ? { currencies: it.currencies } : {}),
      day_countries: it.days.map((d) => cityCountry(it, d.city)),
      poi_countries: it.days.flatMap((d) => d.items.flatMap((i) => (i.kind === "poi" ? [cityCountry(it, d.city)] : []))),
      pois,
      food,
      transfers: it.transfers,
      flights: it.flights,
      days: it.days.length,
      nights: Math.max(it.days.length - 1, 0),
      party: q.party,
      domestic: it.budget.domestic,
      tier: it.budget.tier,
      ...(it.country_code ? { country_code: it.country_code } : {}),
      ...(q.budget_krw !== undefined ? { budget_krw: q.budget_krw } : {}),
      ...(q.airfare_krw !== undefined ? { airfare_krw: q.airfare_krw } : {}),
    }),
    verification_summary: summarize([
      ...pois, ...food, ...it.weather, ...it.flights,
      ...(it.currency ? [it.currency] : []),
      ...(it.logistics ? [it.logistics] : []),
    ]),
  };
}
