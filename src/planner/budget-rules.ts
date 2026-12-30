/**
 * 계획용 가정치(§0 정직성: '사실'이 아니라 '가정'임을 low + 추정 출처로 명시).
 * 실제 예약가가 아니므로 절대 high/medium 으로 올리지 않는다.
 * 숙박·식사·현지 교통은 한국 물가 기준이며, 여행하는 나라의 물가(price-level.ts)를 곱해 쓴다.
 */
export const BUDGET_ASSUMPTIONS = {
  lodging_per_night_per_person_krw: 90_000, // 3성급 기준 가정
  food_per_meal_by_level_krw: { 1: 8_000, 2: 15_000, 3: 30_000, 4: 60_000 } as Record<number, number>,
  food_default_meal_krw: 15_000,
  meals_per_day: 3,
  local_transport_per_day_per_person_krw: 12_000,
  intercity_per_km_krw: { train: 200, car: 150, flight: 60 } as Record<string, number>,
  flight_base_krw: 120_000,
} as const;

/** 최소비용(budget) 등급 가정 — 예산 초과 시 사용. */
export const BUDGET_ASSUMPTIONS_MIN = {
  lodging_per_night_per_person_krw: 40_000, // 게스트하우스/저가 숙소
  food_meal_multiplier: 0.6, // 가성비 식사
  local_transport_per_day_per_person_krw: 8_000,
} as const;
