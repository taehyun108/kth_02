import type { PlacePhoto } from "@/core/types/domains";

/** 위키데이터 항목과 위키미디어 공용 파일 정보에서 화면에 쓸 값을 뽑는 순수 함수들. */

interface Snak {
  mainsnak: { datavalue?: { value: unknown } };
  rank?: "preferred" | "normal" | "deprecated";
  qualifiers?: Record<string, { datavalue?: { value: unknown } }[]>;
}
export interface WikidataEntity {
  claims?: Record<string, Snak[]>;
  labels?: { ko?: { value: string } };
  descriptions?: { ko?: { value: string } };
}
export interface ImageInfo {
  thumburl?: string;
  url?: string;
  descriptionurl?: string;
  mime?: string;
  extmetadata?: { Artist?: { value: string }; LicenseShortName?: { value: string } };
}

const KIND = "P31";
const BUILT = "P571";
const OPENED = "P1619";
const ARCHITECT = "P84";
const HERITAGE = "P1435";
const HEIGHT = "P2048";
const VISITORS = "P1174";
const IMAGE = "P18";
const WEBSITE = "P856";
const WORLD_HERITAGE = "Q9259";
const PART_OF_WORLD_HERITAGE = "Q43113623";
const METRE = /Q11573$/;

/** 우선 표시된 값이 있으면 그것만, 폐기된 값은 뺀다. */
function best(e: WikidataEntity | undefined, prop: string): Snak[] {
  const all = (e?.claims?.[prop] ?? []).filter((s) => s.rank !== "deprecated" && s.mainsnak.datavalue);
  const top = all.filter((s) => s.rank === "preferred");
  return top.length > 0 ? top : all;
}
const val = <T>(s: Snak | undefined) => s?.mainsnak.datavalue?.value as T | undefined;
const ids = (e: WikidataEntity, prop: string) => best(e, prop).flatMap((s) => val<{ id?: string }>(s)?.id ?? []);

export const imageOf = (e: WikidataEntity | undefined) => val<string>(best(e, IMAGE)[0]);
export function websiteOf(e: WikidataEntity | undefined): string | undefined {
  const url = val<string>(best(e, WEBSITE)[0]);
  return url && /^https?:\/\//.test(url) ? url : undefined;
}
const architectIds = (e: WikidataEntity) => ids(e, ARCHITECT).slice(0, 2);
const kindIds = (e: WikidataEntity) => ids(e, KIND).slice(0, 3);
/** 한국어 이름을 더 찾아야 하는 항목. */
export const labelIds = (e: WikidataEntity) => [...architectIds(e), ...kindIds(e)];

/** 한국어로 적힌 한 줄 설명이나 장소 종류. 둘 다 없으면 undefined. */
export function kindKo(e: WikidataEntity, labels: Map<string, string>): string | undefined {
  const d = e.descriptions?.ko?.value;
  if (d && /[가-힣]/.test(d)) return d;
  return kindIds(e).flatMap((id) => labels.get(id) ?? [])[0];
}

/** "1929년", "13세기" 처럼 자료가 아는 만큼만 적는다. */
function yearOf(e: WikidataEntity, prop: string): string | undefined {
  const t = val<{ time: string; precision: number }>(best(e, prop)[0]);
  const m = t && /^([+-])0*(\d+)-/.exec(t.time);
  if (!m) return undefined;
  const y = Number(m[2]);
  const era = m[1] === "-" ? "기원전 " : "";
  if (t.precision >= 9) return `${era}${y}년`;
  if (t.precision === 7) return `${era}${Math.ceil(y / 100)}세기`;
  return undefined;
}

/** 왜 가 볼 만한지 보여 주는 짧은 사실들. */
export function entityFacts(e: WikidataEntity, labels: Map<string, string>): string[] {
  const out: string[] = [];
  const heritage = ids(e, HERITAGE);
  if (heritage.includes(WORLD_HERITAGE) || heritage.includes(PART_OF_WORLD_HERITAGE)) out.push("유네스코 세계유산");
  const opened = yearOf(e, OPENED);
  const built = yearOf(e, BUILT);
  if (opened) out.push(`${opened} 개장`);
  else if (built) out.push(`${built}에 만들어짐`);
  const architects = architectIds(e).flatMap((id) => labels.get(id) ?? []);
  if (architects.length > 0) out.push(`건축가 ${architects.join(", ")}`);
  const h = val<{ amount: string; unit: string }>(best(e, HEIGHT)[0]);
  if (h && METRE.test(h.unit) && Number(h.amount) >= 30) out.push(`높이 ${Math.round(Number(h.amount))}m`);
  const visitors = best(e, VISITORS)
    .flatMap((s) => {
      const at = s.qualifiers?.["P585"]?.[0]?.datavalue?.value as { time?: string } | undefined;
      const year = Number(/^\+(\d{4})/.exec(at?.time ?? "")?.[1]);
      const n = Number(val<{ amount: string }>(s)?.amount);
      return year && n >= 10_000 ? [{ year, n }] : [];
    })
    .sort((a, b) => b.year - a.year)[0];
  if (visitors) out.push(`${visitors.year}년 방문객 약 ${Math.round(visitors.n / 10_000).toLocaleString("ko-KR")}만 명`);
  return out;
}

/** 저작자와 이용 조건이 확인되는 사진만 쓴다. */
export function photoOf(i: ImageInfo | undefined): PlacePhoto | undefined {
  const license = i?.extmetadata?.LicenseShortName?.value;
  if (!i?.thumburl || !i.descriptionurl || !license || !/^image\/(jpeg|png|webp|tiff)$/.test(i.mime ?? "")) return undefined;
  const credit = (i.extmetadata?.Artist?.value ?? "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#?\w+;/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  return { url: i.thumburl, page: i.descriptionurl, license, ...(credit ? { credit } : {}) };
}
