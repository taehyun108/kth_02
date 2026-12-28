import { CATALOG_CHECKED_AT, DESTINATIONS } from "./destinations";
import { PLACES, PLACES_CHECKED_AT } from "./places";
import type { Destination, Place, Region } from "./types";

export * from "./types";
export { CATALOG_CHECKED_AT, DESTINATIONS, PLACES, PLACES_CHECKED_AT };

const PLACE_BY_CITY = new Map(PLACES.map((p) => [p.city, p] as const));

export function findDestination(id: string): Destination | undefined {
  return DESTINATIONS.find((d) => d.id === id);
}

const CITY_KO: Record<string, string> = {
  Osaka: "오사카",
  Kyoto: "교토",
  Tokyo: "도쿄",
  Fukuoka: "후쿠오카",
  Taipei: "타이베이",
  "Da Nang": "다낭",
  Bangkok: "방콕",
  Paris: "파리",
  "Jeju City": "제주",
};

/** 화면 표시용 도시명. 카탈로그에 없는 도시는 입력한 그대로 돌려준다. */
export function cityKo(city: string): string {
  return CITY_KO[city] ?? PLACE_BY_CITY.get(city)?.ko ?? city;
}

export function findPlace(city: string): Place | undefined {
  return PLACE_BY_CITY.get(city);
}

/** 상세 안내가 있는 여행지는 나라 이름만 적혀 있다. */
const CC_OF: Record<string, string> = { Japan: "JP", Taiwan: "TW", China: "CN", Vietnam: "VN", Thailand: "TH", France: "FR", Korea: "KR" };

/** 목록에 있는 도시의 국가 코드. */
export function countryOf(city: string): string | undefined {
  return findPlace(city)?.cc ?? CC_OF[DESTINATIONS.find((d) => d.cities.includes(city))?.country ?? ""];
}

const plain = (s: string) => s.replace(/\s+/g, "").toLowerCase();

/**
 * 사용자가 적은 도시명 → 목록의 여행지. 한글·영문 이름 모두 받는다("보라카이(칼리보)"는 "보라카이"로도).
 * 나라를 함께 적었는데 다르면 같은 이름의 다른 도시이므로 돌려주지 않는다.
 */
export function matchPlace(name: string, country?: string): Place | undefined {
  const q = plain(name);
  const c = plain(country ?? "");
  return PLACES.find(
    (p) =>
      (plain(p.city) === q || plain(p.ko) === q || plain(p.ko.replace(/\(.*\)/, "")) === q) &&
      (!c || [p.country, p.area, p.cc, ...(p.cc === "KR" ? ["한국", "대한민국", "국내", "Korea"] : [])].some((v) => plain(v) === c)),
  );
}

/** 이름·나라·소개에 검색어가 들어간 여행지. 이름이 맞는 곳을 앞에 둔다. */
export function searchCatalog(query: string): { dests: Destination[]; places: Place[] } {
  const q = plain(query);
  if (!q) return { dests: [], places: [] };
  const has = (...v: string[]) => v.some((x) => plain(x).includes(q));
  const byName = PLACES.filter((p) => has(p.ko, p.city));
  const rest = PLACES.filter((p) => !byName.includes(p) && has(p.area, p.country, p.intro, p.air?.iata ?? ""));
  return {
    dests: DESTINATIONS.filter((d) =>
      has(d.title, d.country, AREA_KO[d.country] ?? "", d.tagline, ...d.cities, ...d.spots.map((s) => s.name_ko)),
    ),
    places: [...byName, ...rest],
  };
}

const AREA_KO: Record<string, string> = {
  Japan: "일본",
  Taiwan: "대만",
  Vietnam: "베트남",
  Thailand: "태국",
  France: "프랑스",
  "South Korea": "제주도 한국",
};

/** 지역별 기본 숙박일. 화면에서 바꿀 수 있다. */
export const DEFAULT_NIGHTS: Record<Region, number> = {
  korea: 2,
  japan: 3,
  china: 3,
  seasia: 4,
  casia: 5,
  europe: 7,
  america: 7,
  oceania: 6,
};
