import "server-only";
import type { GeoPoint } from "@/core/types/domains";
import type { PoiSeed, RestaurantSeed, HotelSeed, WikiArticle } from "../poi-build";
import { classifyTags, notableFromTags } from "../poi-select";
import type { OsmTags } from "../place-details";
import { fetchJson } from "@/lib/http";

interface OverpassEl {
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}
interface OverpassResp {
  elements: OverpassEl[];
  /** 시간 초과 등 오류가 나면 채워진다. */
  remark?: string;
}

const PRICE_MAP: Record<string, 1 | 2 | 3 | 4> = {
  cheap: 1,
  moderate: 2,
  expensive: 3,
  fine_dining: 4,
};

/** 커피 체인 등 식사로 부적절한 이름(스타벅스 등) 배제. */
const COFFEE_RE = /star\s*bucks|스타벅스|tully|coffee|카페|커피|doutor|excelsior|커피빈|coffee\s*bean/i;
/** 미개업/폐업/임시휴업 등 방문 불가 식당 배제. */
const NOT_OPEN_RE = /即將開幕|即将开业|opening soon|coming soon|準備中|준비\s*중|临时关闭|臨時休業|temporarily closed|permanently closed|폐업|closed down/i;
/**
 * '맛집'이 아닌 패스트푸드/저가 캐주얼 체인 — 여행 저녁 후보에서 제외.
 * (스타벅스·후터스·피자헛 등. 이치란 등 관광객 인기 라멘 체인은 제외하지 않음)
 */
const CHAIN_RE =
  /pizza\s*hut|必胜客|hooters|\bkfc\b|케이에프씨|肯德基|맥도날드|mcdonald|麦当劳|マクドナルド|버거킹|burger\s*king|汉堡王|subway|서브웨이|saizeriya|サイゼリヤ|萨莉亚|롯데리아|lotteria|모스버거|mos\s*burger|吉野家|yoshinoya|すき家|sukiya|松屋|matsuya|domino|도미노|papa\s*john|taco\s*bell|타코벨|wendy|denny'?s|デニーズ|ガスト|\bgusto\b|王将|ohsho|ちゃお|\bbabbi\b|텐카이핀|텐카|천가|くら寿司|kura\s*sushi|스시로|sushiro|はま寿司|hama\s*sushi/i;

function names(tags: Record<string, string>): Pick<PoiSeed, "name" | "name_en" | "name_ko"> {
  // 이름이 "A;B" 처럼 여러 개면 첫 번째만 쓴다
  const first = (k: string) => tags[k]?.split(";")[0]?.trim() || undefined;
  const local = first("name");
  const en = first("name:en");
  const ko = first("name:ko");
  const name = local ?? en ?? ko ?? "";
  return {
    name,
    ...(en && en !== name ? { name_en: en } : {}),
    ...(ko && ko !== name ? { name_ko: ko } : {}),
  };
}

/**
 * 관광지 발굴 — 명소/박물관/성/전망대. 결과 개수 제한에 걸리면 유명도와 무관하게 잘리므로
 * 위키데이터에 등재된 곳만 먼저 받고, 적으면 등재되지 않은 곳까지 넓힌다.
 */
export async function discoverPois(center: GeoPoint, radius = 12_000): Promise<PoiSeed[]> {
  const tourism = `nwr["tourism"~"^(attraction|museum|viewpoint|gallery|zoo|theme_park|aquarium)$"]["name"]`;
  const historic = `nwr["historic"~"^(castle|monument|ruins|archaeological_site|temple|shrine)$"]["name"]`;
  const listed = await overpassUnion(
    [
      `${tourism}["wikidata"]`,
      `${historic}["wikidata"]`,
    ].map((f) => around(f, center, radius)),
    1500,
  );
  if (!listed) return [];
  const more = listed.length >= 20 ? [] : ((await overpassUnion([around(tourism, center, radius)], 200)) ?? []);
  const els = [...listed, ...more];
  return els.flatMap(toPoiSeed);
}

/** 위키데이터 번호로 지도에서 같은 장소를 찾는다(영업시간·요금·연락처·현지 이름). */
export async function osmByWikidata(ids: string[], center: GeoPoint): Promise<PoiSeed[]> {
  const safe = ids.filter((id) => /^Q\d+$/.test(id));
  if (safe.length === 0) return [];
  const els = await overpassUnion([around(`nwr["wikidata"~"^(${safe.join("|")})$"]["name"]`, center, 30_000)], 200);
  return (els ?? []).flatMap(toPoiSeed);
}

/** 관광 표시·영업시간·연락처가 많은 요소일수록 그 장소의 대표 요소다. */
export function tagRichness(tags: OsmTags | undefined): number {
  if (!tags) return 0;
  return (
    (tags["tourism"] ? 3 : 0) +
    (tags["opening_hours"] ? 2 : 0) +
    (tags["website"] || tags["contact:website"] ? 1 : 0) +
    (tags["fee"] || tags["charge"] ? 1 : 0) +
    (tags["name:en"] ? 1 : 0)
  );
}

function toPoiSeed(el: OverpassEl): PoiSeed[] {
  const loc = coord(el);
  const tags = el.tags ?? {};
  const nm = names(tags);
  if (!loc || !nm.name) return [];
  return [
    {
      ...nm,
      location: loc,
      categories: classifyTags(tags),
      notable: notableFromTags(tags),
      tags,
      ...(/^Q\d+$/.test(tags["wikidata"] ?? "") ? { wikidata: tags["wikidata"]! } : {}),
    },
  ];
}

/**
 * 맛집 발굴 — 제대로 된 '식당'만(카페/패스트푸드/저가 체인 배제).
 * 품질 신호(미쉐린·위키데이터 등재·요리종류·영업시간)로 점수화해 상위 맛집을
 * 먼저 돌려준다. 리뷰 API 는 무료가 없으므로 점수를 지어내지 않고(§0) OSM 이
 * 보유한 실제 태그만 근거로 삼는다.
 *
 * near(방문지 좌표)를 주면 그 주변에서 요리 종류와 영업시간이 적힌 식당만 찾는다.
 */
export async function discoverRestaurants(near: GeoPoint[], radius: number, detailed: boolean): Promise<RestaurantSeed[]> {
  const f = `nwr["amenity"="restaurant"]["name"]${detailed ? `["cuisine"]["opening_hours"]` : ""}`;
  const els = await overpassUnion(near.map((p) => around(f, p, radius)), 500);
  const seeds = (els ?? []).flatMap((el) => {
    const loc = coord(el);
    const tags = el.tags ?? {};
    const nm = names(tags);
    if (!loc || !nm.name) return [];
    const cuisine = tags["cuisine"];
    // 커피/카페성 식당은 저녁 후보에서 제외
    if (cuisine && /coffee_shop|cafe/.test(cuisine)) return [];
    const nameText = `${nm.name} ${nm.name_en ?? ""}`;
    if (COFFEE_RE.test(nameText) || CHAIN_RE.test(nameText)) return []; // 커피·저가 체인 제외
    // 미개업/폐업/임시휴업 식당 제외
    if (NOT_OPEN_RE.test(nameText) || tags["opening_hours"] === "closed" || tags["disused"] === "yes") return [];
    const price = tags["price"] ? PRICE_MAP[tags["price"]] : undefined;
    // 품질 신호(실제 OSM 태그)
    const michelin = Boolean(
      tags["michelin"] || tags["michelin_stars"] || tags["stars"] || /michelin/i.test(JSON.stringify(tags)),
    );
    const notable = Boolean(tags["wikidata"] || tags["wikipedia"]) && !tags["brand"] && !tags["brand:wikidata"];
    const branded = Boolean(tags["brand"] || tags["brand:wikidata"]); // 체인 브랜드(감점)
    // 정보 충실도(웹사이트·전화·예약) = 자리 잡은 '제대로 된' 식당 신호
    const established = Boolean(
      tags["website"] || tags["contact:website"] || tags["phone"] || tags["contact:phone"] || tags["opening_hours"],
    );
    const seed: RestaurantSeed = {
      ...nm,
      location: loc,
      tags,
      ...(price ? { price_level: price } : {}),
      ...(cuisine ? { cuisine } : {}),
      ...(michelin ? { michelin: true } : {}),
      ...(notable ? { notable: true } : {}),
      ...(branded ? { branded: true } : {}),
      ...(established ? { established: true } : {}),
    };
    return [seed];
  });
  // 품질 점수 내림차순 — 미쉐린/위키등재/정보충실 맛집을 앞으로
  return seeds.sort((a, b) => restaurantScore(b) - restaurantScore(a));
}

/** 식당 품질 점수 — OSM 실태그만 근거(리뷰 점수는 지어내지 않음). */
export function restaurantScore(s: RestaurantSeed): number {
  let score = 0;
  if (s.michelin) score += 6; // 미쉐린 표기
  if (s.notable) score += 5; // 위키데이터/위키백과 등재 = 유명 맛집
  if (s.cuisine) score += 2; // 요리종류 정보(정성적 충실도)
  if (s.established) score += 2; // 웹사이트·전화 등 = 자리 잡은 식당
  if (s.tags?.["opening_hours"]) score += 1;
  if (s.voyage) score += 4; // 여행 안내에 실린 곳
  if (s.price_level && s.price_level >= 3) score += 1; // 파인다이닝 소폭 우대
  if (s.branded) score -= 3; // 체인 브랜드 감점
  return score;
}

/** 러브호텔 등 여행 숙소로 부적절한 유형 배제. */
const LOVE_HOTEL_RE = /love\s*hotel|ラブホ|러브\s*호텔|レンタルルーム|rest\s*hotel/i;

/**
 * 숙소 발굴 — OSM tourism=hotel/hostel/guest_house 의 '실존' 숙소(이름·좌표).
 * 리뷰·요금은 무료 API 가 없어 지어내지 않고(§0), 동선 근접도 + OSM 품질신호(성급/
 * 위키데이터)로만 랭킹한다. 실제 요금·리뷰는 예약 링크에서 확인.
 */
export async function discoverHotels(center: GeoPoint, radius = 6000, limit = 200): Promise<HotelSeed[]> {
  const els = await overpassUnion(
    [around(`nwr["tourism"~"^(hotel|hostel|guest_house)$"]["name"]`, center, radius)],
    limit,
  );
  return (els ?? []).flatMap((el) => {
    const loc = coord(el);
    const tags = el.tags ?? {};
    const nm = names(tags);
    if (!loc || !nm.name) return [];
    const nameText = `${nm.name} ${nm.name_en ?? ""}`;
    if (LOVE_HOTEL_RE.test(nameText) || tags["love_hotel"] === "yes") return [];
    const starsRaw = Number(tags["stars"]);
    const stars = Number.isFinite(starsRaw) && starsRaw >= 1 && starsRaw <= 5 ? Math.round(starsRaw) : undefined;
    const kindTag = tags["tourism"];
    const kind = kindTag === "hostel" || kindTag === "guest_house" ? kindTag : "hotel";
    const notable = Boolean(tags["wikidata"] || tags["wikipedia"]);
    const seed: HotelSeed = {
      ...nm,
      location: loc,
      kind,
      ...(stars ? { stars } : {}),
      ...(notable ? { notable: true } : {}),
    };
    return [seed];
  });
}

/**
 * 도시 인근 Wikipedia 문서(좌표) — 클라우드에서 안정적인 주 POI 소스.
 * ⚠️ Wikipedia GeoSearch 는 gsradius 최대 10000m, gslimit 최대 500. 초과하면
 * 결과가 아니라 error 를 반환(→ 목록이 통째로 비어 관광지 0건이 되던 원인).
 */
export async function wikiNearby(center: GeoPoint, radius = 10000, limit = 500): Promise<WikiArticle[]> {
  const gsradius = Math.min(Math.max(Math.round(radius), 10), 10000); // API 허용 범위로 클램프
  const gslimit = Math.min(Math.max(Math.round(limit), 1), 500);
  const url =
    `https://en.wikipedia.org/w/api.php?action=query&list=geosearch&format=json` +
    `&gscoord=${center.lat}%7C${center.lng}&gsradius=${gsradius}&gslimit=${gslimit}`;
  const data = await fetchJson<{ query?: { geosearch?: { title: string; lat: number; lon: number }[] } }>(url, {
    timeoutMs: 8_000,
  });
  return (data.query?.geosearch ?? []).map((g) => ({
    title: g.title,
    location: { lat: g.lat, lng: g.lon },
  }));
}

/**
 * 광역(메트로) 커버리지 — Wikipedia geosearch 는 반경 10km 상한이라, 도쿄 디즈니랜드
 * (도심에서 ~17km)처럼 '멀지만 유명한' 명소가 빠진다. 중심 + 대각선 오프셋 5개 지점을
 * 병렬 geosearch 해 ~25km 범위를 덮고, 제목 기준으로 중복을 제거한다. 이후 유명도
 * 랭킹이 유명 명소만 상위로 올린다(유명 관광지 위주 일정).
 */
export async function wikiNearbyWide(center: GeoPoint): Promise<WikiArticle[]> {
  const d = 0.11; // 약 12km
  const points: GeoPoint[] = [
    center,
    { lat: center.lat + d, lng: center.lng + d },
    { lat: center.lat + d, lng: center.lng - d },
    { lat: center.lat - d, lng: center.lng + d },
    { lat: center.lat - d, lng: center.lng - d },
  ];
  const results = await Promise.all(points.map((p) => wikiNearby(p).catch(() => [])));
  const seen = new Set<string>();
  const merged: WikiArticle[] = [];
  for (const arr of results) {
    for (const w of arr) {
      if (seen.has(w.title)) continue;
      seen.add(w.title);
      merged.push(w);
    }
  }
  return merged;
}

const around = (filter: string, at: GeoPoint, radius: number) => `${filter}(around:${radius},${at.lat},${at.lng});`;

/** Overpass 공개 서버들. 앞 서버가 늦으면 다음 서버에도 물어 먼저 온 답을 쓴다. */
const OVERPASS_MIRRORS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];
const HEDGE_MS = 2_500;

/** 여러 조건의 합집합 조회. 모든 서버가 실패하면 null. */
async function overpassUnion(statements: string[], limit: number): Promise<OverpassEl[] | null> {
  const q = `[out:json][timeout:10];(${statements.join("")});out center tags ${limit};`;
  const done = new AbortController();
  const ask = async (mirror: string, i: number): Promise<OverpassEl[]> => {
    await new Promise((r) => setTimeout(r, i * HEDGE_MS));
    if (done.signal.aborted) throw new Error("already answered");
    const data = await fetchJson<OverpassResp>(`${mirror}?data=${encodeURIComponent(q)}`, { timeoutMs: 9_000 });
    if (!data.elements || (data.elements.length === 0 && data.remark)) throw new Error("overpass error");
    return data.elements;
  };
  try {
    return await Promise.any(OVERPASS_MIRRORS.map(ask));
  } catch {
    return null;
  } finally {
    done.abort();
  }
}

function coord(el: OverpassEl): GeoPoint | null {
  const lat = el.lat ?? el.center?.lat;
  const lon = el.lon ?? el.center?.lon;
  return lat === undefined || lon === undefined ? null : { lat, lng: lon };
}
