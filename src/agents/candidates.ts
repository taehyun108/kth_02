import type { GeoPoint } from "@/core/types/domains";
import type { PoiSeed } from "./poi-build";
import type { VoyageListing } from "./wikivoyage-parse";
import { haversineMeters } from "@/lib/geo";
import { sameName } from "@/lib/place-name";
import {
  conceptBuckets,
  inferAllDay,
  inferCategoriesFromTitle,
  isDefunctDescription,
  isIconic,
  isMarquee,
  isVisitorAttraction,
  isWikiBlocked,
  type Bucket,
} from "./poi-select";

/** 위키백과 검색 결과 한 건. 배열 순서가 곧 유명한 순서다. */
export interface WikiPlace {
  title_ko?: string;
  title_en?: string;
  description?: string;
  wikidata?: string;
  location: GeoPoint;
}

/** 이름이 같은 장소를 하나로 볼 거리. 공원·궁은 출처마다 대표 좌표가 다르다. */
export const SAME_NAME_M = 400;

/** 소개 글로 본 '가 볼 곳이 아닌' 문서: 행정구역·학교·기업·기관·사건 등. */
const NOT_A_VISIT =
  /\b(university|college|school|ward|city in|town in|company|corporation|subsidiary|manufacturer|broadcast\w*|television|radio station|newspaper|ministry|agency|legislature|court of|embassy|railway|airport|hospital|event|incident|tournament|competition|raids?|earthquake|historical name|demolished|former|proposed|planned|organi[sz]ation|political|headquarters|cemetery|stadium|arena)\b|특별구|대학|학교|기업|회사|방송|대사관|정류장|철도|차량|공항|병원|기관|단체|종교의|사건|사고|재판소|행정|있던|에 있는 (시|구|정|촌|군|도시|동네)$|동네$|묘지|야구장|경기장/i;

/** 이름에 명소 이름이 들어 있어도 갈 곳이 아닌 것: 사건, 행정구역, 영화관, 숙소, 동네 수영장, 송신탑. */
const NOT_A_PLACE =
  /\b(battle|siege|bombing|bombardment|massacre|treaty|riots?|exposition|district of|municipal pool|swimming pool|piscina|cinemas?|multicines|multiplex|hotels?|communications? tower|telecommunications?|racing circuit|station|clothing|fashion brand|retailer)\b|전투|폭격|멀티플렉스|호텔|역$|(의류|패션) (회사|브랜드)/i;

/** 한국인 여행자에게 권할 수 없는 곳(전범 합사 시설). */
const NEVER = /yasukuni|y[uū]sh[uū]kan|야스쿠니|유슈칸|靖国/i;

/** 다른 이름으로 이미 나오는 같은 자리(에도성 터가 지금의 고쿄다). */
const SAME_SITE = /^(edo castle|에도성|江戸城)$/i;

const stripQualifier = (s: string) => s.replace(/\s*\([^)]*\)\s*$/, "");

/**
 * 위키백과(한·영)·여행 안내·지도에서 찾은 후보를 장소 단위로 합친다. 위키데이터 번호가 같으면
 * 같은 곳이고, 번호가 없으면 이름이 같고 가까울 때만 합친다.
 */
export function mergeCandidates(src: {
  ko: WikiPlace[];
  en: WikiPlace[];
  voyage: VoyageListing[];
  osm: PoiSeed[];
}): PoiSeed[] {
  const byId = new Map<string, PoiSeed>();
  const all: PoiSeed[] = [];
  const add = (s: PoiSeed) => {
    all.push(s);
    if (s.wikidata) byId.set(s.wikidata, s);
    return s;
  };
  const find = (id: string | undefined, names: (string | undefined)[], at: GeoPoint | undefined) =>
    (id ? byId.get(id) : undefined) ??
    (at
      ? all.find(
          (s) =>
            !(id && s.wikidata) &&
            haversineMeters(s.location, at) <= SAME_NAME_M &&
            sameName(names, [s.name, s.name_en, s.name_ko]),
        )
      : undefined);

  const skipped = new Set<string>();
  const shelved = new Map<string, WikiPlace & { rank_ko?: number; rank_en?: number }>();
  const unshelve = (s: PoiSeed) => {
    const w = s.wikidata && s.rank_ko === undefined && s.rank_en === undefined ? shelved.get(s.wikidata) : undefined;
    if (!w) return;
    const { title_ko, title_en, description, rank_ko, rank_en } = w;
    const ko = s.name_ko ?? (title_ko && stripQualifier(title_ko));
    Object.assign(s, {
      notable: true,
      ...(ko ? { name_ko: ko } : {}),
      ...(title_ko ? { title_ko } : {}),
      ...(title_en ? { title_en } : {}),
      ...(description ? { short_desc: description } : {}),
      ...(rank_ko !== undefined ? { rank_ko } : {}),
      ...(rank_en !== undefined ? { rank_en } : {}),
      // 위키 문서와 지도, 두 곳에서 확인된 곳이 된다
      ...(s.origin === "osm" ? { origin: "wiki", osm_location: s.osm_location ?? s.location } : {}),
    });
  };
  for (const lang of ["ko", "en"] as const) {
    let rank = 0;
    for (const w of src[lang]) {
      const title = w.title_en ?? w.title_ko!;
      const known = find(w.wikidata, [w.title_ko, w.title_en], w.location);
      if (!known && !isVisit(w)) {
        if (!w.wikidata || isWikiBlocked(title)) continue;
        if (NOT_A_PLACE.test(`${title} ${w.description ?? ""}`)) skipped.add(w.wikidata);
        // 제목만으로는 명소인지 모르는 곳("카사 밀라"). 지도나 여행 안내가 명소라고 하면 언급 순위를 살린다
        else shelved.set(w.wikidata, { ...shelved.get(w.wikidata), ...w, [`rank_${lang}`]: rank });
        continue;
      }
      const r = rank++;
      const s =
        known ??
        add({
          name: stripQualifier(title),
          ...(w.title_en ? { name_en: stripQualifier(w.title_en) } : {}),
          location: w.location,
          categories: categoriesOf(w),
          notable: true,
          origin: "wiki",
          ...(w.wikidata ? { wikidata: w.wikidata } : {}),
        });
      s[lang === "ko" ? "rank_ko" : "rank_en"] = r;
      if (w.title_ko) Object.assign(s, { name_ko: s.name_ko ?? stripQualifier(w.title_ko), title_ko: w.title_ko });
      if (w.title_en) s.title_en = w.title_en;
      if (w.description && !s.short_desc) s.short_desc = w.description;
    }
  }

  for (const v of src.voyage) {
    if (v.type === "eat" || v.type === "drink") continue;
    const s = find(v.wikidata, [v.name, v.alt], v.location);
    if (s) {
      s.voyage ??= v;
      continue;
    }
    if (!v.location || NEVER.test(v.name) || NOT_A_PLACE.test(v.name)) continue;
    // 여행 안내에 실렸어도 사건·행정구역 문서와 같은 번호면 뺀다
    if (/^(desigual|zara|h&m|primark|mango|uniqlo)\b/i.test(v.name)) continue;
    if (v.wikidata && skipped.has(v.wikidata)) continue;
    const cats = inferCategoriesFromTitle(v.name);
    // 여행 안내의 쇼핑 항목은 대부분 가게 하나다. 시장·거리처럼 구경할 곳이거나 따로 문서가 있는 곳만 넣는다
    if (v.type === "buy" && cats.length === 0 && !v.wikidata) continue;
    add({
      name: v.name,
      name_en: v.name,
      location: v.location,
      categories: cats.length > 0 ? cats : v.type === "buy" ? ["shopping"] : v.type === "do" ? ["activity"] : [],
      origin: "wiki",
      voyage: v,
      ...(v.wikidata ? { wikidata: v.wikidata } : {}),
    });
  }

  for (const o of src.osm) {
    const s = find(o.wikidata, [o.name, o.name_en, o.name_ko], o.location);
    if (s) attachOsm(s, o);
    else if (!NEVER.test(`${o.name} ${o.name_en ?? ""}`)) add({ ...o, origin: "osm", on_osm: true });
  }
  all.forEach(unshelve);
  return all;
}

/** 지도에서 같은 장소로 확인된 정보를 붙인다. 현지 이름과 태그는 지도 쪽이 정확하다. */
export function attachOsm(s: PoiSeed, o: PoiSeed): void {
  if (s.tags) return; // 같은 번호의 지도 요소가 여럿이면 먼저 붙은 대표 요소를 쓴다
  s.on_osm = true;
  s.osm_location = o.location;
  if (o.tags) s.tags = o.tags;
  s.name = o.name;
  if (o.name_en && !s.name_en) s.name_en = o.name_en;
  if (o.name_ko && !s.name_ko) s.name_ko = o.name_ko;
  s.categories = [...new Set([...(s.categories ?? []), ...(o.categories ?? [])])];
}

function text(w: WikiPlace): string {
  return `${w.title_en ?? ""} ${w.title_ko ?? ""}`;
}

function categoriesOf(w: WikiPlace): Bucket[] {
  return inferCategoriesFromTitle(`${text(w)} ${w.description ?? ""}`);
}

function isVisit(w: WikiPlace): boolean {
  const names = text(w);
  if (NEVER.test(names) || [w.title_en, w.title_ko].some((t) => t && SAME_SITE.test(t))) return false;
  if (isMarquee(names)) return true;
  if (NOT_A_PLACE.test(`${names} ${w.description ?? ""}`)) return false;
  if (isIconic(names)) return true;
  if (isWikiBlocked(names) || NOT_A_VISIT.test(`${names} ${w.description ?? ""}`)) return false;
  return categoriesOf(w).length > 0;
}

export interface RankOpts {
  center: GeoPoint;
  concept?: string;
  styles: string[];
  children: number;
  days: number;
  limit: number;
}

/** 얼마나 알려졌고 여행 목적에 맞는지. 근거: 위키 언급 순위, 여행 안내 수록, 지도 관광 표시. */
export function candidateScore(s: PoiSeed, opts: Pick<RankOpts, "center" | "concept" | "styles">): number {
  const pref = conceptBuckets(opts.concept, opts.styles);
  const names = `${s.name} ${s.name_en ?? ""} ${s.name_ko ?? ""}`;
  let score = 0;
  if (s.rank_ko !== undefined) score += 10 / (1 + s.rank_ko / 25);
  if (s.rank_en !== undefined) score += 8 / (1 + s.rank_en / 25);
  if (s.voyage) score += { see: 4, do: 2, buy: 2, eat: 0, drink: 0 }[s.voyage.type];
  if (s.tags) {
    if (s.tags["tourism"] || s.tags["historic"]) score += 2;
    // 여러 나라 말로 이름이 적힌 곳일수록 외국인 여행자가 많이 찾는다
    score += Math.min(Object.keys(s.tags).filter((k) => /^name:[a-z]{2}$/.test(k)).length / 2, 5);
    if (s.tags["contact:tripadvisor"]) score += 1;
  }
  if (isIconic(names) || isMarquee(names)) score += 6;
  score += 3 * Math.min((s.categories ?? []).filter((c) => pref.has(c as Bucket)).length, 2);
  score -= Math.min(haversineMeters(s.location, opts.center) / 1000, 25) * 0.28;
  return score;
}

/** 점수가 높은 곳부터 고르되, 같은 종류가 이어지면 조금씩 깎아 하루가 단조롭지 않게 한다. */
export function pickCandidates(seeds: PoiSeed[], opts: RankOpts): PoiSeed[] {
  const pref = conceptBuckets(opts.concept, opts.styles);
  const likesParks = opts.children > 0 || pref.has("family") || pref.has("activity");
  const pool = seeds
    .filter((s) => s.rank_ko !== undefined || s.rank_en !== undefined || s.voyage || s.notable || s.tags?.["tourism"])
    .filter(stillOpen)
    .map((s) => ({ s: { ...s, all_day: inferAllDay(s.name_en || s.name, s.categories) }, score: candidateScore(s, opts) }));
  // 종일 걸리는 테마파크는 짧은 여행이면 그 도시에서 손꼽히는 곳(상위 3위)일 때만 하루를 쓴다
  const topParks = [...pool].sort((a, b) => b.score - a.score).slice(0, 3).some((c) => c.s.all_day);
  let allDayLeft = likesParks
    ? Math.max(1, Math.floor(opts.days / 2))
    : Math.max(Math.floor(opts.days / 4), opts.days >= 3 && topParks ? 1 : 0);
  const used = new Map<string, number>();
  const out: PoiSeed[] = [];
  while (out.length < opts.limit && pool.length > 0) {
    let best = -1;
    let bestScore = 0;
    pool.forEach((c, i) => {
      if (c.s.all_day && allDayLeft === 0) return;
      const v = c.score - 1.2 * (used.get(kind(c.s)) ?? 0);
      if (best < 0 || v > bestScore) [best, bestScore] = [i, v];
    });
    if (best < 0) break;
    const [{ s }] = pool.splice(best, 1) as [{ s: PoiSeed & { all_day: boolean }; score: number }];
    if (s.all_day) allDayLeft--;
    used.set(kind(s), (used.get(kind(s)) ?? 0) + 1);
    // 이미 고른 곳의 부속 건물·같은 자리의 다른 이름은 뺀다
    if (out.some((o) => haversineMeters(o.location, s.location) < 60)) continue;
    out.push(s);
  }
  return out;
}

const kind = (s: PoiSeed) => s.categories?.[0] ?? "etc";

/** 문 닫은 곳·관광지가 아닌 곳을 뺀다. 여행 안내에 실려 있으면 그 안내를 믿는다. */
export function stillOpen(s: PoiSeed): boolean {
  if (s.tags && (s.tags["disused"] === "yes" || s.tags["abandoned"] === "yes")) return false;
  if (s.voyage) return true;
  if (isDefunctDescription(s.short_desc)) return false;
  const first = /^.*?(?:[.。]\s|$)/.exec(s.description ?? "")?.[0] ?? "";
  if (/폐관|철거|폐업|있었던|있던/.test(first)) return false;
  return isVisitorAttraction(s);
}
