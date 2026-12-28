import type { GeoPoint } from "@/core/types/domains";

/** Wikivoyage 여행 안내에 실린 장소 한 곳. */
export interface VoyageListing {
  type: "see" | "do" | "buy" | "eat" | "drink";
  page: string;
  name: string;
  alt?: string;
  location?: GeoPoint;
  wikidata?: string;
  url?: string;
  phone?: string;
  hours?: string;
  price?: string;
  directions?: string;
  content?: string;
  /** 위키미디어 공용 사진 파일 이름. */
  image?: string;
}

const TYPES = new Set(["see", "do", "buy", "eat", "drink"]);

/** 위키 문서 원문에서 {{see|…}}·{{eat|…}} 같은 장소 항목을 뽑는다. 링크가 끊긴 항목은 뺀다. */
export function parseListings(wikitext: string, page: string): VoyageListing[] {
  const out: VoyageListing[] = [];
  const re = /\{\{\s*(see|do|buy|eat|drink|listing)\s*\|/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(wikitext))) {
    const end = closing(wikitext, m.index);
    if (end < 0) break;
    const f = fields(wikitext.slice(m.index + m[0].length, end - 2));
    re.lastIndex = end;
    const type = (m[1]!.toLowerCase() === "listing" ? f["type"] : m[1]!.toLowerCase()) ?? "";
    const name = clean(f["name"]).replace(/^(?:go to|wander(?: around| through)?|visit|walk (?:along|around|through)|take a walk in|see) (?:the )?/i, "");
    if (!TYPES.has(type) || !name) continue;
    const dead = /^\s*\{\{\s*dead link/i.test(wikitext.slice(end, end + 40));
    const lat = Number(f["lat"]);
    const lng = Number(f["long"]);
    const q = /^Q\d+$/.exec(f["wikidata"] ?? "")?.[0];
    const opt = (k: string, v: string | undefined) => (v ? { [k]: v } : {});
    out.push({
      type: type as VoyageListing["type"],
      page,
      name,
      ...opt("alt", clean(f["alt"])),
      ...(f["lat"] && f["long"] && Number.isFinite(lat) && Number.isFinite(lng) ? { location: { lat, lng } } : {}),
      ...opt("wikidata", q),
      ...(dead ? {} : opt("url", /^https?:\/\/\S+$/.exec(f["url"] ?? "")?.[0])),
      ...opt("phone", clean(f["phone"])),
      ...opt("hours", clean(f["hours"])),
      ...opt("price", clean(f["price"])),
      ...opt("directions", clean(f["directions"])),
      ...opt("content", clean(f["content"])),
      ...opt("image", clean(f["image"]).replace(/^(?:File|Image):/i, "")),
    });
  }
  return out;
}

/** open 위치의 "{{" 와 짝이 맞는 "}}" 다음 위치. */
function closing(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length - 1; i++) {
    const two = s.slice(i, i + 2);
    if (two === "{{") (depth++, i++);
    else if (two === "}}") {
      depth--;
      i++;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

/** 안쪽 틀·링크의 "|" 는 건드리지 않고 최상위 "|" 로만 나눈다. */
function fields(body: string): Record<string, string> {
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  for (let i = 0; i < body.length; i++) {
    const two = body.slice(i, i + 2);
    if (two === "{{" || two === "[[" || two === "}}" || two === "]]") {
      depth += two === "{{" || two === "[[" ? 1 : -1;
      cur += two;
      i++;
    } else if (body[i] === "|" && depth === 0) {
      parts.push(cur);
      cur = "";
    } else cur += body[i];
  }
  parts.push(cur);
  const out: Record<string, string> = {};
  for (const p of parts) {
    const eq = p.indexOf("=");
    if (eq > 0) out[p.slice(0, eq).trim().toLowerCase()] = p.slice(eq + 1).trim();
  }
  return out;
}

const ENTITY: Record<string, string> = {
  yen: "¥", euro: "€", pound: "£", mdash: "—", ndash: "–", nbsp: " ", amp: "&", quot: '"', rsquo: "’", lsquo: "‘",
};

const SYMBOL: Record<string, string> = { EUR: "€", JPY: "¥", CNY: "¥", USD: "US$", GBP: "£", KRW: "₩", THB: "฿" };

function clean(s: string | undefined): string {
  if (!s) return "";
  return s
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<ref[\s\S]*?(<\/ref>|\/>)/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\{\{\s*([A-Z]{3})\s*\|\s*([\d.,]+(?:\s*[-–]\s*[\d.,]+)?)[^{}]*\}\}/g, (_, c: string, n: string) =>
      SYMBOL[c] ? `${SYMBOL[c]}${n}` : `${n} ${c}`,
    )
    .replace(/\{\{[^{}]*\}\}/g, "")
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
    .replace(/\[https?:\/\/\S+\s+([^\]]+)\]/g, "$1")
    .replace(/\[https?:\/\/\S+\]/g, "")
    .replace(/'{2,}/g, "")
    .replace(/&([a-z]+);/gi, (all, e: string) => ENTITY[e.toLowerCase()] ?? all)
    .replace(/\\(?=\d)/g, "¥") // 일본식 자판의 엔 표시
    .replace(/\s+/g, " ")
    .trim();
}
