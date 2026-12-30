import type { TripQuery } from "@/agents/types";
import { atLevel, averageLevel } from "@/lib/price-level";
import { BUDGET_ASSUMPTIONS } from "@/planner/budget-rules";

/** 출발일에 n일을 더한 날짜(YYYY-MM-DD). */
export function addDays(date: string, n: number): string {
  return new Date(Date.parse(date) + n * 86_400_000).toISOString().slice(0, 10);
}

export interface BudgetPreview {
  lines: { category: "flight" | "lodging" | "food" | "local_transport"; krw: number }[];
  total_krw: number;
}

/**
 * 일정을 만들기 전에 보여주는 예상 경비(입장료·도시 간 이동 제외). estimateBudget 과 같은 가정으로 계산하고,
 * 두 값이 같은지는 테스트로 지킨다. 첫 화면에서 쓰므로 검증 코드를 불러오지 않는다.
 */
export function previewBudget(args: { nights: number; party: TripQuery["party"]; airfare_krw?: number; country_code?: string | undefined }): BudgetPreview {
  const heads = args.party.adults + args.party.children;
  const days = args.nights + 1;
  const a = BUDGET_ASSUMPTIONS;
  const per = (krw: number) => atLevel(krw, averageLevel([args.country_code]));
  const lines: BudgetPreview["lines"] = [
    ...(args.airfare_krw ? [{ category: "flight" as const, krw: args.airfare_krw * heads }] : []),
    { category: "lodging", krw: per(a.lodging_per_night_per_person_krw) * args.nights * heads },
    { category: "food", krw: per(a.food_default_meal_krw) * a.meals_per_day * days * heads },
    { category: "local_transport", krw: per(a.local_transport_per_day_per_person_krw) * days * heads },
  ];
  return { lines, total_krw: lines.reduce((n, l) => n + l.krw, 0) };
}

/** 1,234,567원 → "약 123만원" */
export function manwon(n: number): string {
  return `약 ${Math.round(n / 10_000).toLocaleString("ko-KR")}만원`;
}
