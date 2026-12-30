import type { VerifiedFact, Source } from "@/core/types/verified-fact";
import type { Poi, Restaurant, CurrencyInfo, FlightOption } from "@/core/types/domains";
import type {
  BudgetEstimate,
  BudgetLine,
  BudgetCategory,
  CityTransfer,
} from "@/core/types/itinerary";
import type { TravelParty } from "@/agents/types";
import { totalTravelers } from "@/agents/types";
import { verified } from "@/core/factory/make-fact";
import { isRenderable, hasSourcedValue } from "@/core/types/verified-fact";
import { knownAdmission } from "@/catalog/admissions";
import { currencyOf } from "@/lib/currency";
import { admissionGuess, amountIn } from "@/lib/price";
import { atLevel, averageLevel } from "@/lib/price-level";
import { BUDGET_ASSUMPTIONS, BUDGET_ASSUMPTIONS_MIN } from "./budget-rules";

export type BudgetTier = "standard" | "budget";

function estimateSource(checkedAt: string, method: string): Source {
  return {
    name: "TripVerify 추정(계획용 가정)",
    url: "https://tripverify.local/estimate",
    tier: 3,
    retrieved_at: checkedAt,
    excerpt: method.slice(0, 30),
  };
}

/** 추정 금액 FACT (항상 low). */
function estimateMoney(amount: number, method: string, checkedAt: string): VerifiedFact<number> {
  return verified<number>({
    value: Math.round(amount),
    confidence: "low",
    sources: [estimateSource(checkedAt, method)],
    verification: { passes_completed: 1, agree_count: 0, checked_at: checkedAt },
  });
}

/** 검증 금액 FACT (입장료 합계 등, FX 신뢰도 승계, 최대 medium). */
function verifiedMoney(
  amount: number,
  fx: VerifiedFact<CurrencyInfo>,
  checkedAt: string,
): VerifiedFact<number> {
  const confidence = fx.confidence === "high" ? "medium" : fx.confidence; // 파생합이므로 상한 medium
  if (confidence === "low" || fx.sources.length < 2) {
    return estimateMoney(amount, "입장료 합계(환율 미검증)", checkedAt);
  }
  return verified<number>({
    value: Math.round(amount),
    confidence,
    sources: fx.sources,
    verification: {
      passes_completed: fx.verification.passes_completed,
      agree_count: fx.verification.agree_count,
      checked_at: checkedAt,
    },
  });
}

export interface BudgetInput {
  currency: VerifiedFact<CurrencyInfo> | null;
  pois: VerifiedFact<Poi>[]; // 검증 통과 POI
  food: VerifiedFact<Restaurant>[]; // 검증 통과 식당
  transfers: CityTransfer[];
  flights: VerifiedFact<FlightOption>[];
  days: number;
  nights: number;
  party: TravelParty;
  budget_krw?: number;
  /** 비용 등급. budget=최소비용(예산 초과 시). */
  tier?: BudgetTier;
  /** 국내여행(원화 기준, 환전 불필요). */
  domestic?: boolean;
  /** 1인 왕복 항공료(원) — 조회된 항공편 요금이 없을 때 사용. */
  airfare_krw?: number;
  checkedAt?: string;
  /** 요금 자료가 없는 곳의 입장료를 나라 물가로 어림할 때 쓴다. */
  country_code?: string;
  /** 여러 나라를 갈 때 나머지 통화의 환율과, pois 와 같은 순서의 나라. */
  currencies?: VerifiedFact<CurrencyInfo>[];
  poi_countries?: (string | undefined)[];
  /** 날마다 머무는 나라. 숙박·식사·현지 교통을 그 나라 물가로 어림한다. */
  day_countries?: (string | undefined)[];
}

/**
 * 예산 추정 (§8-4 확장). tier=budget 이면 최소비용 가정으로 재구성.
 * 국내여행(domestic)이면 원화 기준(환율 1)으로 입장료를 계산한다.
 */
export function estimateBudget(input: BudgetInput): BudgetEstimate {
  const checkedAt = input.checkedAt ?? new Date().toISOString();
  const heads = totalTravelers(input.party);
  const fx = input.currency && hasSourcedValue(input.currency) ? input.currency : null;
  const tier: BudgetTier = input.tier ?? "standard";
  const domestic = input.domestic ?? false;
  const lines: BudgetLine[] = [];

  // 한국 기준 가정값에 그 나라 물가를 곱한다. 마지막 날은 묵지 않는다.
  const stayIn = input.day_countries ?? [input.country_code];
  const level = averageLevel(stayIn);
  const lodgingPerNight = atLevel(
    tier === "budget" ? BUDGET_ASSUMPTIONS_MIN.lodging_per_night_per_person_krw : BUDGET_ASSUMPTIONS.lodging_per_night_per_person_krw,
    averageLevel(stayIn.length > 1 ? stayIn.slice(0, -1) : stayIn),
  );
  const foodMult = tier === "budget" ? BUDGET_ASSUMPTIONS_MIN.food_meal_multiplier : 1;
  const localPerDay = atLevel(
    tier === "budget" ? BUDGET_ASSUMPTIONS_MIN.local_transport_per_day_per_person_krw : BUDGET_ASSUMPTIONS.local_transport_per_day_per_person_krw,
    level,
  );

  const push = (category: BudgetCategory, label: string, amount_krw: VerifiedFact<number>) =>
    lines.push({ category, label, amount_krw });

  // 1) 항공 — 검증값 있으면 사용
  const flightPrice = input.flights.find((f) => isRenderable(f) && f.value.price_estimate_krw);
  if (flightPrice && isRenderable(flightPrice) && flightPrice.value.price_estimate_krw) {
    const total = flightPrice.value.price_estimate_krw * heads;
    push("flight", "항공(왕복 추정 합계)", verified<number>({
      value: total,
      confidence: flightPrice.confidence,
      sources: flightPrice.sources,
      verification: { ...flightPrice.verification, checked_at: checkedAt },
    }));
  } else if (input.airfare_krw) {
    push("flight", domestic ? "목적지 왕복 교통" : "항공(왕복)", estimateMoney(input.airfare_krw * heads, "입력한 1인 왕복 요금×인원", checkedAt));
  }

  // 2) 도시 간 이동
  if (input.transfers.length > 0) {
    let intercity = 0;
    for (const t of input.transfers) {
      const per = BUDGET_ASSUMPTIONS.intercity_per_km_krw[t.suggested_mode] ?? 150;
      const base = t.suggested_mode === "flight" ? BUDGET_ASSUMPTIONS.flight_base_krw : 0;
      intercity += (base + t.distance_km * per) * heads;
    }
    push("intercity", "도시 간 이동", estimateMoney(intercity, "거리×모드 단가 가정", checkedAt));
  }

  // 3) 숙박
  const lodging = lodgingPerNight * input.nights * heads;
  push("lodging", `숙박(${input.nights}박${tier === "budget" ? "·최소비용" : ""})`, estimateMoney(lodging, `1인1박 ${Math.round(lodgingPerNight / 1000)}천원 가정`, checkedAt));

  // 4) 식사
  const perMeal = atLevel(averageMealKrw(input.food) * foodMult, level);
  const food = perMeal * BUDGET_ASSUMPTIONS.meals_per_day * input.days * heads;
  push("food", `식사(${input.days}일×3식${tier === "budget" ? "·가성비" : ""})`, estimateMoney(food, "한 끼 가정값×나라 물가", checkedAt));

  // 5) 입장료 — 장소마다 그 나라 돈의 환율로만 바꾼다. 환율이 없으면 세지 않는다.
  const rates = [fx, ...(input.currencies ?? [])].filter((f): f is NonNullable<typeof fx> => !!f && hasSourcedValue(f));
  const usedRates = new Set<NonNullable<typeof fx>>();
  let admission = 0;
  const guesses: number[] = [];
  input.pois.forEach((p, i) => {
    if (!hasSourcedValue(p)) return;
    const cc = input.poi_countries?.[i] ?? input.country_code;
    const known = knownAdmission(p.value, cc);
    const code = (cc ? currencyOf(cc) : domestic ? "KRW" : fx?.value.code) ?? undefined;
    // 화면에 보이는 금액(어른 기준)과 같은 값을 센다
    const listed = known || !p.value.details?.price ? null : amountIn(p.value.details.price, code);
    const fee = known ? (known.upTo ?? known.amount) : listed && listed.code === code ? listed.values.at(-1) : p.value.admission_fee_local;
    if (typeof fee !== "number") {
      const guess = /^(무료|free)/i.test(p.value.details?.price ?? "") ? null : admissionGuess(p.value, cc);
      if (guess) guesses.push(guess);
      return;
    }
    const rate = rates.find((f) => f.value.code === code);
    if (fee === 0 || (!rate && code !== "KRW")) return;
    if (rate) usedRates.add(rate);
    admission += fee * (rate?.value.krw_per_unit ?? 1) * heads;
  });
  if (admission > 0) {
    const weakest = [...usedRates].find((f) => f.confidence === "low") ?? [...usedRates][0];
    push("admission", "입장료(조회된 요금 합계)", weakest ? verifiedMoney(admission, weakest, checkedAt) : estimateMoney(admission, "입장료 합계(원화 기준)", checkedAt));
  }
  // 금액 자료가 없는 유료 시설은 어림값을 따로 적는다
  if (guesses.length > 0) {
    const sum = guesses.reduce((a, b) => a + b, 0) * heads;
    push("admission", `입장료 예상(금액 자료 없는 ${guesses.length}곳)`, estimateMoney(sum, "시설 종류와 나라 물가로 어림", checkedAt));
  }

  // 6) 현지 교통
  const localTransport = localPerDay * input.days * heads;
  push("local_transport", "현지 교통", estimateMoney(localTransport, `1인1일 ${Math.round(localPerDay / 1000)}천원 가정`, checkedAt));

  const total_krw = lines.reduce((s, l) => s + (l.amount_krw.value ?? 0), 0);
  const verified_krw = lines
    .filter((l) => l.amount_krw.confidence !== "low")
    .reduce((s, l) => s + (l.amount_krw.value ?? 0), 0);

  const budget_krw = input.budget_krw;
  const over_budget = budget_krw !== undefined && total_krw > budget_krw;
  const shortfall_krw = over_budget ? total_krw - budget_krw! : 0;

  const noteBase = domestic
    ? "국내여행(원화 기준). 숙박·식사·교통은 계획용 추정이며 실제 요금은 검색 링크에서 확인하세요."
    : "숙박·식사·교통·도시간 이동은 나라 물가로 어림한 '추정'입니다. 실제 요금은 검색 링크에서 확인하세요.";
  const noteFlight = lines.some((l) => l.category === "flight") ? "" : domestic ? " 목적지까지 가는 교통비는 포함되지 않았습니다." : " 항공료는 포함되지 않았습니다.";
  const noteTier = tier === "budget" ? " 예산에 맞춰 최소비용으로 재구성했습니다." : "";

  return {
    currency: input.currency,
    lines,
    total_krw,
    verified_krw,
    per_person_krw: heads > 0 ? Math.round(total_krw / heads) : total_krw,
    note: noteBase + noteFlight + noteTier,
    ...(budget_krw !== undefined ? { budget_krw } : {}),
    tier,
    over_budget,
    shortfall_krw,
    domestic,
  };
}

function averageMealKrw(food: VerifiedFact<Restaurant>[]): number {
  const levels = food
    .filter(hasSourcedValue)
    .map((f) => f.value.price_level)
    .filter((l): l is 1 | 2 | 3 | 4 => l !== undefined);
  if (levels.length === 0) return BUDGET_ASSUMPTIONS.food_default_meal_krw;
  const avg =
    levels.reduce((s, l) => s + (BUDGET_ASSUMPTIONS.food_per_meal_by_level_krw[l] ?? 15_000), 0) /
    levels.length;
  return avg;
}
