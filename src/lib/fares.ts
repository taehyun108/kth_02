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
  /** 이 표를 살 수 있는 페이지. */
  booking_url: string;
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

/** 한국을 오가는 항공사의 한글 이름. 없는 항공사는 받은 이름 그대로 쓴다. */
const AIRLINE_KO: Record<string, string> = {
  KE: "대한항공",
  OZ: "아시아나항공",
  "7C": "제주항공",
  LJ: "진에어",
  TW: "티웨이항공",
  BX: "에어부산",
  RS: "에어서울",
  ZE: "이스타항공",
  YP: "에어프레미아",
  RF: "에어로케이",
  JL: "일본항공",
  NH: "전일본공수",
  MM: "피치항공",
  VJ: "비엣젯항공",
  VN: "베트남항공",
  TG: "타이항공",
  CI: "중화항공",
  BR: "에바항공",
  CX: "캐세이퍼시픽",
  SQ: "싱가포르항공",
  PR: "필리핀항공",
  CA: "중국국제항공",
  MU: "중국동방항공",
  CZ: "중국남방항공",
  LO: "LOT 폴란드항공",
  AF: "에어프랑스",
  LH: "루프트한자",
  TK: "터키항공",
  EK: "에미레이트항공",
};

interface RawLeg {
  departureTime?: string;
  arrivalTime?: string;
  durationSeconds?: number;
  segments?: { from?: string; to?: string; carrier?: string; carrierName?: string; flightNumber?: string }[];
}
/** Kiwi.com 항공권 검색 응답 중 쓰는 부분. */
export interface RawFares {
  itineraries?: { price?: number; bookingUrl?: string; outbound?: RawLeg; inbound?: RawLeg }[];
}

function leg(l: RawLeg | undefined): FareLeg | null {
  const segs = l?.segments ?? [];
  const from = segs[0]?.from;
  const to = segs[segs.length - 1]?.to;
  if (!from || !to || !l?.departureTime || !l.arrivalTime) return null;
  const time = (iso: string) => iso.slice(0, 16).replace("T", " ");
  return {
    from,
    to,
    depart: time(l.departureTime),
    arrive: time(l.arrivalTime),
    airline: [...new Set(segs.map((s) => AIRLINE_KO[s.carrier ?? ""] ?? s.carrierName).filter(Boolean))].join(" · "),
    flight_no: segs.map((s) => s.flightNumber).filter(Boolean).join(", "),
    minutes: Math.round((l.durationSeconds ?? 0) / 60),
    via: segs.slice(0, -1).map((s) => s.to ?? "?"),
  };
}

/** 응답 → 싼 순서의 왕복 요금. 시각, 가격, 예약 주소가 빠진 항목은 버린다. */
export function parseFares(raw: RawFares, nonstop: boolean): Fare[] {
  return (raw.itineraries ?? [])
    .flatMap((i) => {
      const out = leg(i.outbound);
      const back = leg(i.inbound);
      if (!out || !back || !i.price || i.price <= 0 || !/^https:\/\/(www\.)?kiwi\.com\//.test(i.bookingUrl ?? "")) return [];
      return [{ price_krw: Math.round(i.price), booking_url: i.bookingUrl!, out, back }];
    })
    .filter((f) => !nonstop || (f.out.via.length === 0 && f.back.via.length === 0))
    .sort((a, b) => a.price_krw - b.price_krw)
    .slice(0, MAX_FARES);
}
