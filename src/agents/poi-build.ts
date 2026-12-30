import type { GeoPoint, PlaceDetails, Poi, Restaurant, Hotel } from "@/core/types/domains";
import type { Source, VerifiedFact } from "@/core/types/verified-fact";
import type { Comparator, Observation } from "@/core/verification/observation";
import { verify } from "@/core/verification/verifier";
import { TOLERANCE } from "@/core/verification/tolerance";
import { haversineMeters } from "@/lib/geo";
import { sameName } from "@/lib/place-name";
import { openAccessKind, practicalInfo, type OsmTags } from "./place-details";
import { timePrefFromCategories } from "./poi-select";
import type { VoyageListing } from "./wikivoyage-parse";

/**
 * OSM 발굴 결과(좌표 포함) → VerifiedFact 로 구성하는 순수 로직.
 * 이름 재조회 없이 발굴 시 받은 좌표를 그대로 쓰므로 언어 불일치 버그가 없다.
 */

export interface PoiSeed {
  name: string; // 현지(원어)
  name_en?: string;
  name_ko?: string;
  location: GeoPoint;
  opening_hours?: (string | null)[];
  admission_fee_local?: number | null;
  /** 선별용 카테고리 버킷(poi-select). */
  categories?: string[];
  /** 위키데이터/위키백과 태그 보유(유명도). */
  notable?: boolean;
  /** 이 후보의 1차 출처(정직한 출처 표기). 기본 osm. */
  origin?: "osm" | "wiki";
  /** Wikipedia 요약 설명(추천 사유 근거). */
  description?: string;
  /** 위키백과 문서의 대표 사진 파일. */
  image?: string;
  /** OSM 에도 존재(현존·구글지도 검색 가능성). */
  on_osm?: boolean;
  /** 종일 체류형(테마파크 등). */
  all_day?: boolean;
  /** 위키데이터 번호. */
  wikidata?: string;
  /** 지도 원본 태그와 지도에 찍힌 위치. */
  tags?: OsmTags;
  osm_location?: GeoPoint;
  /** 같은 장소를 다룬 여행 안내 항목. */
  voyage?: VoyageListing;
  /** 위키백과 표제어(괄호 포함)·한 줄 설명·언급 순위(0이 가장 많음). */
  title_ko?: string;
  title_en?: string;
  short_desc?: string;
  rank_ko?: number;
  rank_en?: number;
}
export interface RestaurantSeed {
  name: string;
  name_en?: string;
  name_ko?: string;
  location: GeoPoint;
  opening_hours?: (string | null)[];
  price_level?: 1 | 2 | 3 | 4;
  cuisine?: string;
  /** 미쉐린 표기(OSM 태그). */
  michelin?: boolean;
  /** 위키데이터/위키백과 등재(유명 맛집, 비체인). */
  notable?: boolean;
  /** 체인 브랜드(품질 랭킹 감점용). */
  branded?: boolean;
  /** 웹사이트·전화·영업시간 등 정보 충실(자리 잡은 식당). */
  established?: boolean;
  tags?: OsmTags;
  /** 같은 식당을 다룬 여행 안내 항목. */
  voyage?: VoyageListing;
}
export interface HotelSeed {
  name: string;
  name_en?: string;
  name_ko?: string;
  location: GeoPoint;
  stars?: number;
  kind?: "hotel" | "hostel" | "guest_house";
  /** 위키데이터/위키백과 등재(유명 숙소). */
  notable?: boolean;
  website?: string;
}
export interface WikiArticle {
  title: string;
  location: GeoPoint;
}

const OSM_SOURCE = { name: "OpenStreetMap", url: "https://overpass-api.de/", tier: 2 as const };
const WIKI_SOURCE = { name: "위키백과", url: "https://en.wikipedia.org/", tier: 2 as const };

function placeComparator<T extends { location: GeoPoint }>(tolerance: number): Comparator<T> {
  return {
    agree: (a, b) => haversineMeters(a.location, b.location) <= tolerance,
    deviation: (a, b) => haversineMeters(a.location, b.location),
  };
}

export interface FactContext {
  /** 계절마다 다른 영업시간을 고를 날짜. */
  date?: string;
  currency?: string;
  now?: number;
}

const wikiUrl = (lang: "ko" | "en", title: string) =>
  `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;

/**
 * 관광지 후보 → VerifiedFact. 출처마다 '같은 장소'로 확인된 것만 관측으로 넣는다: 위키데이터 번호가
 * 같거나, 이름이 같고 좌표가 가까워야 한다. 근처에 다른 무언가가 있다는 것은 확인이 아니다.
 */
export function buildPoiFacts(seeds: PoiSeed[], ctx: FactContext = {}): VerifiedFact<Poi>[] {
  const iso = new Date(ctx.now ?? Date.now()).toISOString();
  return seeds.map((seed) => {
    const info = practicalInfo(seed.tags, seed.voyage, ctx.date, ctx.currency);
    const poi: Poi = {
      name: seed.name,
      ...(seed.name_en ? { name_en: seed.name_en } : {}),
      ...(seed.name_ko ? { name_ko: seed.name_ko } : {}),
      location: seed.location,
      ...(info.hours ? { opening_hours: info.hours } : {}),
      ...(info.fee !== undefined ? { admission_fee_local: info.fee } : {}),
      ...(seed.categories ? { categories: seed.categories } : {}),
      time_pref: /magic fountain|마법의 분수|night market|야시장|light show/i.test(`${seed.name} ${seed.name_en ?? ""} ${seed.name_ko ?? ""}`)
        ? "evening"
        : timePrefFromCategories(seed.categories),
      ...(seed.description ? { description: seed.description } : {}),
      ...(seed.on_osm !== undefined ? { on_osm: seed.on_osm } : {}),
      ...(seed.all_day ? { all_day: true } : {}),
      ...(seed.wikidata ? { wikidata: seed.wikidata } : {}),
      ...(seed.title_ko ? { wiki_title: seed.title_ko } : {}),
      ...(seed.title_en ? { wiki_title_en: seed.title_en } : {}),
      ...imageFile(seed),
      details: withOpenAccess(info.details, seed),
    };
    const obs: Observation<Poi>[] = [];
    const see = (source: Omit<Source, "retrieved_at">, location: GeoPoint) =>
      obs.push({ value: { ...poi, location }, source: { ...source, retrieved_at: iso }, pass: obs.length === 0 ? 1 : 2 });
    if (seed.origin === "wiki") {
      const title = seed.title_ko ?? seed.title_en;
      if (title) see({ ...WIKI_SOURCE, url: wikiUrl(seed.title_ko ? "ko" : "en", title) }, seed.location);
      else if (!seed.voyage) see(WIKI_SOURCE, seed.location);
    }
    if (seed.origin !== "wiki" || seed.osm_location) {
      see({ ...OSM_SOURCE, url: osmUrl(seed.osm_location ?? seed.location) }, seed.osm_location ?? seed.location);
    }
    if (seed.voyage) {
      see(
        { name: "Wikivoyage 여행 안내", url: info.details.guide_url ?? voyageUrl(seed.voyage), tier: 2 },
        seed.voyage.location ?? seed.location,
      );
    }
    const tolerance = seed.wikidata ? 600 : 400;
    return verify<Poi>(obs, { comparator: placeComparator(tolerance), tolerance });
  });
}

/** 여행 안내나 지도에 사진 파일이 적혀 있으면 그것을 쓴다. */
function imageFile(seed: { image?: string; voyage?: VoyageListing; tags?: OsmTags }): { image_file?: string } {
  const file = seed.image ?? seed.voyage?.image ?? /^File:(.+)$/i.exec(seed.tags?.["wikimedia_commons"] ?? "")?.[1];
  return file ? { image_file: file } : {};
}

/** 문이 없는 야외 장소는 영업시간·요금이 '없는' 것이지 '모르는' 것이 아니다. 자료에 값이 있으면 그 값을 쓴다. */
function withOpenAccess(d: PlaceDetails, seed: PoiSeed): PlaceDetails {
  const kind = openAccessKind(seed);
  if (!kind || seed.tags?.["opening_hours"] || seed.voyage?.hours || (d.price && d.price !== "무료")) return d;
  return {
    ...d,
    hours_note: `누구나 드나드는 ${kind}, 정해진 시간 없음`,
    ...(d.price ? {} : { price: "무료", price_source: "공개된 야외 장소" }),
  };
}

const osmUrl = (at: GeoPoint) => `https://www.openstreetmap.org/?mlat=${at.lat}&mlon=${at.lng}#map=18/${at.lat}/${at.lng}`;
const voyageUrl = (v: VoyageListing) => `https://en.wikivoyage.org/wiki/${encodeURIComponent(v.page.replace(/ /g, "_"))}`;

/** 여행 안내에 실린 식당을 지도 식당과 이름·위치로 짝짓는다. */
export function attachVoyageFood(seeds: RestaurantSeed[], listings: VoyageListing[]): RestaurantSeed[] {
  const eats = listings.filter((v) => v.type === "eat" && v.location);
  return seeds.map((s) => {
    const v = eats.find(
      (e) => haversineMeters(e.location!, s.location) <= 300 && sameName([e.name, e.alt], [s.name, s.name_en, s.name_ko]),
    );
    return v ? { ...s, voyage: v } : s;
  });
}

/** 식당: 지도 정보에 여행 안내가 겹치면 두 출처로 센다. */
export function buildRestaurantFacts(seeds: RestaurantSeed[], ctx: FactContext = {}): VerifiedFact<Restaurant>[] {
  const iso = new Date(ctx.now ?? Date.now()).toISOString();
  return seeds.map((seed) => {
    const info = practicalInfo(seed.tags, seed.voyage, ctx.date, ctx.currency);
    const r: Restaurant = {
      name: seed.name,
      ...(seed.name_en ? { name_en: seed.name_en } : {}),
      ...(seed.name_ko ? { name_ko: seed.name_ko } : {}),
      location: seed.location,
      ...(info.hours ? { opening_hours: info.hours } : {}),
      ...(seed.price_level !== undefined ? { price_level: seed.price_level } : {}),
      ...(seed.cuisine ? { cuisine: seed.cuisine } : {}),
      ...(seed.tags?.["wikidata"] ? { wikidata: seed.tags["wikidata"] } : {}),
      ...imageFile(seed),
      details: info.details,
    };
    const obs: Observation<Restaurant>[] = [
      { value: r, source: { ...OSM_SOURCE, url: osmUrl(seed.location), retrieved_at: iso }, pass: 1 },
    ];
    if (seed.voyage) {
      obs.push({
        value: r,
        source: { name: "Wikivoyage 여행 안내", url: voyageUrl(seed.voyage), tier: 2, retrieved_at: iso },
        pass: 2,
      });
    }
    return verify<Restaurant>(obs, { comparator: placeComparator(400), tolerance: 400 });
  });
}

/** 숙소는 대개 Wikipedia 에 없으므로 OSM 단일 출처(low, 표시됨)로 구성. */
export function buildHotelFacts(seeds: HotelSeed[], now: number = Date.now()): VerifiedFact<Hotel>[] {
  const iso = new Date(now).toISOString();
  const cmp = placeComparator<Hotel>(TOLERANCE.geo_distance_m);
  return seeds.map((seed) => {
    const h: Hotel = {
      name: seed.name,
      ...(seed.name_en ? { name_en: seed.name_en } : {}),
      ...(seed.name_ko ? { name_ko: seed.name_ko } : {}),
      location: seed.location,
      ...(seed.stars ? { stars: seed.stars } : {}),
      ...(seed.kind ? { kind: seed.kind } : {}),
      ...(seed.notable ? { notable: true } : {}),
      ...(seed.website ? { website: seed.website } : {}),
    };
    return verify<Hotel>(
      [{ value: h, source: { ...OSM_SOURCE, retrieved_at: iso }, pass: 1 }],
      { comparator: cmp, tolerance: TOLERANCE.geo_distance_m },
    );
  });
}
