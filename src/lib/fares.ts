/** 항공권 검색 결과. 서버의 /api/fares 와 화면이 함께 쓴다. */
export interface FareLeg {
  from: string;
  to: string;
  /** 현지 시각 "YYYY-MM-DD HH:MM" */
  depart: string;
  arrive: string;
  airline: string;
  flight_no: string;
  minutes: number;
  /** 갈아타는 공항. 비어 있으면 직항. */
  via: string[];
}

export interface Fare {
  /** 성인 1명 왕복 총액(원). */
  price_krw: number;
  out: FareLeg;
  back: FareLeg;
}

export interface FareResult {
  /** 직항만 담았으면 true, 직항이 없어 경유편을 담았으면 false. */
  nonstop: boolean;
  fares: Fare[];
  checked_at: string;
}

const MAX_FARES = 3;

interface RawAirport {
  id?: string;
  time?: string;
}
interface RawJourney {
  flights?: {
    departure_airport?: RawAirport;
    arrival_airport?: RawAirport;
    airline?: string;
    flight_number?: string;
    hidden_stops?: { id?: string }[];
  }[];
  layovers?: { id?: string }[];
  total_duration?: number;
}
interface RawOffer {
  journeys?: RawJourney[];
  price?: number;
}
/** SerpApi naver_flights 응답 중 쓰는 부분. 국내선만 return_flights 가 따로 온다. */
export interface RawFares {
  flights?: RawOffer[];
  return_flights?: RawOffer[];
}

function leg(j: RawJourney | undefined): FareLeg | null {
  const segs = j?.flights ?? [];
  const a = segs[0];
  const b = segs[segs.length - 1];
  if (!a?.departure_airport?.id || !a.departure_airport.time || !b?.arrival_airport?.id || !b.arrival_airport.time) return null;
  const between = segs.slice(0, -1).map((s, i) => j?.layovers?.[i]?.id ?? s.arrival_airport?.id ?? "?");
  return {
    from: a.departure_airport.id,
    to: b.arrival_airport.id,
    depart: a.departure_airport.time,
    arrive: b.arrival_airport.time,
    airline: [...new Set(segs.map((s) => s.airline).filter(Boolean))].join(" · "),
    flight_no: segs.map((s) => s.flight_number).filter(Boolean).join(", "),
    minutes: j?.total_duration ?? 0,
    // 편명이 하나여도 중간에 내렸다 가는 편은 직항이 아니다
    via: [...between, ...segs.flatMap((s) => (s.hidden_stops ?? []).map((h) => h.id ?? "?"))],
  };
}

const priced = (o: RawOffer): o is RawOffer & { price: number } => typeof o.price === "number" && o.price > 0;

/** 응답 → 싼 순서의 왕복 요금. 시각이나 가격이 빠진 항목은 버린다. */
export function parseFares(raw: RawFares, opts: { domestic: boolean; nonstop: boolean }): Fare[] {
  let all: Fare[];
  if (opts.domestic) {
    // 국내선은 편도끼리 묶는다. 당일치기면 도착한 뒤에 뜨는 편만 짝이 된다.
    const oneWay = (list: RawOffer[] = []) =>
      list.filter(priced).flatMap((o) => {
        const l = leg(o.journeys?.[0]);
        return l ? [{ price: o.price, leg: l }] : [];
      });
    const backs = oneWay(raw.return_flights);
    all = oneWay(raw.flights).flatMap((o) =>
      backs.filter((b) => b.leg.depart > o.leg.arrive).map((b) => ({ price_krw: o.price + b.price, out: o.leg, back: b.leg })),
    );
  } else {
    all = (raw.flights ?? []).filter(priced).flatMap((o) => {
      const out = leg(o.journeys?.[0]);
      const back = leg(o.journeys?.[1]);
      return out && back ? [{ price_krw: o.price, out, back }] : [];
    });
  }
  return all
    .filter((f) => !opts.nonstop || (f.out.via.length === 0 && f.back.via.length === 0))
    .sort((a, b) => a.price_krw - b.price_krw)
    .slice(0, MAX_FARES);
}
