import type { GeoPoint } from "@/core/types/domains";

/** 여행지 카탈로그 — 직접 조회해 확인한 값만 담고, 항목마다 출처를 붙인다(§0). */

export type Region = "japan" | "asia" | "europe" | "korea";
/** classic=전통 명소, hot=요즘 뜨는 곳(최근 개장·재단장했거나 최근 매체가 추천한 곳). */
export type SpotKind = "classic" | "hot";

export interface CatalogSource {
  name: string;
  url: string;
}

export interface Spot {
  id: string;
  kind: SpotKind;
  /** TripQuery.destinations 의 도시명과 같은 값. */
  city: string;
  name_ko: string;
  /** 지도 검색에 쓰는 이름. */
  name: string;
  summary: string;
  /** hot 인 이유(개장 시점 등). */
  why?: string;
  /** 가는 방법·이용 팁(출처에서 확인된 것만). */
  tip?: string;
  location: GeoPoint;
  time_pref?: "morning" | "day" | "evening";
  /** 이 시각 전에는 배치하지 않는다(야시장 등). HH:MM */
  not_before?: string;
  /** 정기 휴무 요일 0=일 … 6=토 */
  closed_days?: number[];
  source: CatalogSource;
}

export interface AccessRoute {
  mode: string;
  to: string;
  time: string;
  fare: string;
}

export interface Destination {
  id: string;
  region: Region;
  title: string;
  tagline: string;
  /** 파이프라인에 넘기는 영문 도시명(방문 순서). */
  cities: string[];
  country: string;
  recommended_nights: number;
  flight: {
    from: string;
    to: string;
    /** 가는 편 직항 소요시간 범위(분). */
    minutes: [number, number];
    /** 조회한 왕복 직항 1인 요금: 최저가와 중간값(원). */
    fare_low_krw: number;
    fare_mid_krw: number;
    sample_dates: string;
  };
  airport_access: AccessRoute[];
  access_note?: string;
  access_source: CatalogSource;
  spots: Spot[];
}
