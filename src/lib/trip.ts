import type { TripQuery } from "@/agents/types";
import type { BudgetEstimate } from "@/core/types/itinerary";
import { estimateBudget } from "@/planner/budget";

/** 출발일에 n일을 더한 날짜(YYYY-MM-DD). */
export function addDays(date: string, n: number): string {
  return new Date(Date.parse(date) + n * 86_400_000).toISOString().slice(0, 10);
}

/** 일정을 만들기 전에 보여주는 예상 경비. 서버와 같은 계산식을 쓴다(입장료·도시 간 이동 제외). */
export function previewBudget(args: {
  nights: number;
  party: TripQuery["party"];
  airfare_krw?: number;
  budget_krw?: number;
  domestic: boolean;
}): BudgetEstimate {
  return estimateBudget({
    currency: null,
    pois: [],
    food: [],
    transfers: [],
    flights: [],
    days: args.nights + 1,
    nights: args.nights,
    party: args.party,
    domestic: args.domestic,
    ...(args.airfare_krw ? { airfare_krw: args.airfare_krw } : {}),
    ...(args.budget_krw ? { budget_krw: args.budget_krw } : {}),
  });
}

/** 1,234,567원 → "약 123만원" */
export function manwon(n: number): string {
  return `약 ${Math.round(n / 10_000).toLocaleString("ko-KR")}만원`;
}
