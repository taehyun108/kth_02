import type { Destination, Place } from "@/catalog";
import { matchPlace } from "@/catalog";
import { naverFlight } from "./format";

/** 왕복 항공권을 찾을 구간과 날짜. from·to 는 IATA 코드이고, 서울은 인천·김포를 함께 찾는 SEL 이다. */
export interface RoundTrip {
  from: string;
  to: string;
  depart: string; // YYYY-MM-DD
  back: string; // YYYY-MM-DD
  /** 국내선은 모두 직항이고, 가는 편과 오는 편을 따로 판다. */
  domestic: boolean;
}

const ORIGINS: Record<string, string> = {
  서울: "SEL",
  seoul: "SEL",
  icn: "SEL",
  gmp: "SEL",
  인천: "SEL",
  김포: "SEL",
  부산: "PUS",
  김해: "PUS",
  busan: "PUS",
  제주: "CJU",
  jeju: "CJU",
  대구: "TAE",
  청주: "CJJ",
  광주: "KWJ",
  무안: "MWX",
  양양: "YNY",
};
/** 목록의 "직항이 뜨는 공항" 이름과 맞춰 보기 위한 표기. */
const AIRPORT_KO: Record<string, string[]> = { SEL: ["인천", "김포"], PUS: ["부산"], CJU: ["제주"], TAE: ["대구"], CJJ: ["청주"], KWJ: ["광주"], MWX: ["무안"], YNY: ["양양"] };

/** 출발지 입력 → 공항 코드. 알아볼 수 없으면 null. */
export function originCode(origin: string): string | null {
  const q = origin.trim().toLowerCase().replace(/(국제)?공항$/, "");
  return ORIGINS[q] ?? (/^[a-z]{3}$/.test(q) ? q.toUpperCase() : null);
}

/** 고른 여행지에 비행기로 가는 구간. 도착 공항을 모르거나 그 공항에서 뜨는 국내선이 없으면 null. */
export function flightRoute(args: {
  dest: Destination | undefined;
  place: Place | undefined;
  cities: string[];
  country?: string | undefined;
  origin: string;
  depart: string;
  back: string;
}): RoundTrip | null {
  const from = originCode(args.origin);
  const place = args.dest ? undefined : (args.place ?? (args.cities[0] ? matchPlace(args.cities[0], args.country) : undefined));
  const to = args.dest?.flight.to ?? place?.air?.iata;
  if (!from || !to || from === to) return null;
  const domestic = args.dest ? args.dest.region === "korea" : place?.cc === "KR";
  if (domestic && place?.air && !place.air.from.some((a) => AIRPORT_KO[from]?.includes(a))) return null;
  return { from, to, depart: args.depart, back: args.back, domestic };
}

const compact = (date: string) => date.replaceAll("-", "");

/** 날짜와 직행 조건을 채운 검색 링크. 성인 1명 기준이라 화면의 1인 요금과 바로 비교할 수 있다. */
export function flightSearchLinks(t: RoundTrip): { label: string; href: string }[] {
  const stop = (code: string) => `${code}:${code === "SEL" ? "city" : "airport"}`;
  const google = `nonstop flights from ${t.from} to ${t.to} on ${t.depart} through ${t.back}`;
  const sky = (code: string) => (code === "SEL" ? "sela" : code.toLowerCase());
  return [
    {
      label: "네이버항공권",
      href: t.domestic
        ? naverFlight()
        : `https://flight.naver.com/flights/international/${stop(t.from)}-${stop(t.to)}-${compact(t.depart)}/${stop(t.to)}-${stop(t.from)}-${compact(t.back)}?adult=1&isDirect=true&fareType=Y`,
    },
    { label: "구글항공권", href: `https://www.google.com/travel/flights?q=${encodeURIComponent(google)}&hl=ko&curr=KRW` },
    {
      label: "스카이스캐너",
      href: `https://www.skyscanner.co.kr/transport/flights/${sky(t.from)}/${sky(t.to)}/${compact(t.depart).slice(2)}/${compact(t.back).slice(2)}/?adultsv2=1&preferdirects=true`,
    },
  ];
}
