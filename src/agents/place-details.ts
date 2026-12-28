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
  } else if (voyage?.price && voyage.price.length <= 80) {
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
    details.guide_url = `https://en.wikivoyage.org/wiki/${encodeURIComponent(voyage.page.replace(/ /g, "_"))}`;
  }
  return { details, ...(hours ? { hours } : {}), ...(fee !== undefined ? { fee } : {}) };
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
