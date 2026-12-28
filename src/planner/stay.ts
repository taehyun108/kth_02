import type { Poi } from "@/core/types/domains";

const namesOf = (p: Poi) => [p.name_ko, p.name_en, p.name].filter((n): n is string => !!n);
/** 장소 종류별로 보통 머무는 시간(분). 계획용 가정이며 화면에도 예상이라고 표시한다. */
const MUSEUM = /museum|gallery|박물관|미술관|기념관|博物館|美術館/i;
const RULES: [RegExp, number][] = [
  [/zoo|aquarium|동물원|수족관|아쿠아리움/i, 120],
  [MUSEUM, 100],
  [/night market|야시장/i, 90],
  [/market|시장|백화점|\bmall\b|shopping|쇼핑/i, 80],
  [/tower|observ|sky\s?tree|타워|전망대|스카이트리/i, 75],
  [/temple|shrine|church|cathedral|basilica|mosque|pagoda|신사|신궁|사원|성당|사찰|寺|神社/i, 60],
  [/palace|castle|citadel|궁|성$|고성/i, 90],
  [/bridge|square|\bgate\b|statue|fountain|다리$|광장|분수|동상/i, 40],
  [/park|garden|공원|정원|庭園/i, 75],
];
const ALL_DAY_MIN = 360;
export const DEFAULT_STAY_MIN = 60;

export function stayMinutes(poi: Poi): number {
  if (poi.all_day) return ALL_DAY_MIN;
  const names = namesOf(poi);
  for (const [re, min] of RULES) if (names.some((n) => re.test(n))) return min;
  if (poi.categories?.includes("view")) return 75;
  if (poi.categories?.includes("religious")) return 60;
  return DEFAULT_STAY_MIN;
}

export function isMuseum(poi: Poi): boolean {
  return namesOf(poi).some((n) => MUSEUM.test(n));
}
