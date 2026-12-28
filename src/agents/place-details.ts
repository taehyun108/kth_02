import type { PlaceDetails } from "@/core/types/domains";
import { parseOpeningHours, type WeekHours } from "@/lib/opening-hours";
import type { VoyageListing } from "./wikivoyage-parse";

export type OsmTags = Record<string, string>;

const OSM = "OpenStreetMap";
const VOYAGE = "Wikivoyage";
const SYMBOL: Record<string, string[]> = { "¥": ["JPY", "CNY"], "€": ["EUR"], "₩": ["KRW"], "฿": ["THB"], "£": ["GBP"] };

export interface PracticalInfo {
  details: PlaceDetails;
  hours?: WeekHours;
  fee?: number;
}

/**
 * 지도 태그와 여행 안내 글에서 영업시간·요금·연락처를 모은다. 값마다 어디서 왔는지 남기고,
 * 두 출처의 영업시간이 다르면 둘 다 보여준다.
 */
export function practicalInfo(
  tags: OsmTags | undefined,
  voyage: VoyageListing | undefined,
  date: string | undefined,
  currency: string | undefined,
): PracticalInfo {
  const osmRaw = tags?.["opening_hours"];
  const osmWeek = parseOpeningHours(osmRaw, date);
  const voyWeek = parseOpeningHours(voyage?.hours, date);
  const hours = osmWeek ?? voyWeek;
  const details: PlaceDetails = {};
  if (hours) {
    details.hours_source = osmWeek ? OSM : VOYAGE;
    if (osmWeek && voyWeek) {
      if (JSON.stringify(osmWeek) === JSON.stringify(voyWeek)) details.hours_agree = VOYAGE;
      else details.hours_other = { source: VOYAGE, week: voyWeek };
    }
  } else if (osmRaw || voyage?.hours) {
    details.hours_raw = osmRaw ?? voyage!.hours!;
    details.hours_source = osmRaw ? OSM : VOYAGE;
  }

  const charge = tags?.["charge"];
  let fee: number | undefined;
  if (charge) {
    details.price = charge;
    details.price_source = OSM;
    const m = /^([\d,.]+)\s*([A-Z]{3})$/.exec(charge.trim());
    if (m && m[2] === currency) fee = Number(m[1]!.replace(/,/g, ""));
  } else if (tags?.["fee"] === "no") {
    details.price = "무료";
    details.price_source = OSM;
    fee = 0;
  } else if (voyage?.price && voyage.price.length <= 220) {
    const free = /^free\b/i.test(voyage.price);
    details.price = free && voyage.price.length <= 6 ? "무료" : voyage.price;
    details.price_source = VOYAGE;
    const m = /([¥€₩฿£])\s?([\d,]+)/.exec(voyage.price);
    if (free) fee = 0;
    else if (m && currency && SYMBOL[m[1]!]?.includes(currency)) fee = Number(m[2]!.replace(/,/g, ""));
  } else if (tags?.["fee"] === "yes") {
    details.price = "유료";
    details.price_source = OSM;
  }

  const site = [tags?.["website"], tags?.["contact:website"], voyage?.url].find((u) => u && /^https?:\/\//.test(u));
  const phone = tags?.["phone"] ?? tags?.["contact:phone"] ?? voyage?.phone;
  if (site) details.website = site;
  if (phone) details.phone = phone;
  if (voyage?.directions) details.directions = voyage.directions;
  if (voyage?.content) {
    details.guide = sentences(voyage.content, 320);
    details.guide_source = VOYAGE;
    details.guide_url = `https://en.wikivoyage.org/wiki/${encodeURIComponent(voyage.page.replace(/ /g, "_"))}`;
  }
  return { details, ...(hours ? { hours } : {}), ...(fee !== undefined ? { fee } : {}) };
}

/** 누구나 드나드는 야외 장소면 그 종류. 지도 표시, 한 줄 설명, 이름 순으로 확실할 때만 답한다. */
export function openAccessKind(p: {
  name: string;
  name_en?: string;
  name_ko?: string;
  short_desc?: string;
  tags?: OsmTags;
}): string | null {
  const t = p.tags ?? {};
  if (t["fee"] === "yes" || t["charge"] || t["access"] === "private" || t["building"] || t["barrier"]) return null;
  if (t["place"] === "square") return "광장";
  if (/^(pedestrian|footway|living_street|residential|primary|secondary|tertiary)$/.test(t["highway"] ?? "")) return "거리";
  if (/^(neighbourhood|quarter|suburb)$/.test(t["place"] ?? "")) return "동네";
  if (t["natural"] === "beach") return "해변";
  // 지도가 건물·시설로 표시한 곳은 이름만 보고 판단하지 않는다
  if (/^(museum|gallery|zoo|aquarium|theme_park)$/.test(t["tourism"] ?? "") || t["amenity"] || t["shop"]) return null;
  const desc = (p.short_desc ?? "").toLowerCase();
  if (/\b(museum|building|station|market|theatre|theater|church|palace|mall|park|garden|fountain|show)\b/.test(desc)) return null;
  const kinds: [RegExp, string][] = [
    [/\b(public |town |city )?(square|plaza)\b/, "광장"],
    [/\b(street|avenue|boulevard|promenade|pedestrian mall)\b/, "거리"],
    [/\b(neighbou?rhood|quarter|district)\b/, "동네"],
    [/\bbeach\b/, "해변"],
  ];
  for (const [re, kind] of kinds) if (re.test(desc)) return kind;
  const names = [p.name_ko, p.name_en, p.name].filter((n): n is string => !!n);
  if (names.some((n) => /광장$|^(pla[cçz]a|piazza|praça|place) |\bsquare$/i.test(n))) return "광장";
  if (names.some((n) => /(거리|대로|골목)$|\b(street|avenue|boulevard)$|^(rambla|la rambla|passeig) ?/i.test(n))) return "거리";
  if (names.some((n) => /해변$|해수욕장$|\bbeach$/i.test(n))) return "해변";
  return null;
}

/** 문장 중간에서 끊지 않고 max 자 안에 들어가는 만큼만 남긴다. 첫 문장은 길어도 남긴다. */
export function sentences(text: string, max: number): string {
  const parts = text.replace(/\s+/g, " ").trim().match(/.+?(?:[.!?。](?=\s|$)|$)/g) ?? [];
  let out = "";
  for (const p of parts) {
    if (out && (out + p).length > max) break;
    out += p;
  }
  return out.trim();
}
