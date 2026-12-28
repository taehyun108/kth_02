import "server-only";
import { fetchJson } from "@/lib/http";
import { sentences } from "../place-details";

/**
 * Wikipedia 요약 설명 배치 조회 — 추천 사유의 실제 근거(§0).
 * 한국인 사용자를 위해 '한국어 위키백과' 설명을 우선 사용한다. 영어 제목의 문서에
 * 연결된 한국어판(langlinks)이 있으면 그 한국어 요약을 쓰고, 없으면 영어 요약으로
 * 폴백한다(번역을 지어내지 않음 — 실제 한국어 문서가 있을 때만 한국어).
 */
interface WikiQueryResp {
  query?: {
    normalized?: { from: string; to: string }[];
    redirects?: { from: string; to: string }[];
    pages?: Record<
      string,
      {
        title: string;
        extract?: string;
        description?: string;
        pageimage?: string;
        missing?: string;
        langlinks?: { lang: string; "*": string }[];
      }
    >;
  };
}

export interface WikiDesc {
  description?: string; // 짧은 설명(위키데이터)
  extract?: string; // 첫 문단 요약(한국어 우선)
  image?: string; // 문서 대표 사진(위키미디어 공용 파일 이름)
  title_ko?: string; // 한국어 위키백과 표제어(장소명 한국어 표기용)
}

export interface KoreanPage {
  extract: string;
  image?: string;
}

/** 제목 목록 → 제목별 설명 맵(한국어 우선, 없으면 영어). 배치(20개씩, 병렬). */
export async function wikiDescriptions(titles: string[]): Promise<Map<string, WikiDesc>> {
  const out = new Map<string, WikiDesc>();
  // 최대 60개(3배치)만 조회 — 서버리스 시간예산 보호
  const uniq = [...new Set(titles)].filter(Boolean).slice(0, 60);

  // 원제목 → { en 요약, description, 한국어판 제목 }
  interface EnRow {
    en?: string;
    description?: string;
    image?: string;
    koTitle?: string;
  }
  const enByOrig = new Map<string, EnRow>();
  const koTitles = new Set<string>();

  // 배치를 병렬로 — 순차 조회는 서버리스 시간예산을 넘겨 한국어 단계까지 못 가게 한다.
  const chunks: string[][] = [];
  for (let i = 0; i < uniq.length; i += 20) chunks.push(uniq.slice(i, i + 20));

  await Promise.all(
    chunks.map(async (chunk) => {
      try {
        // ⚠️ lllimit 은 '쿼리 전체'의 langlinks 총 개수 상한이다(문서당 아님).
        // lllimit=1 이면 20개 중 1개만 한국어 링크를 받아 나머지가 영어로 폴백된다 → max 필수.
        const url =
          `https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1` +
          `&prop=extracts|description|langlinks|pageimages&piprop=name&pilimit=50&lllang=ko&lllimit=max` +
          `&exintro=1&explaintext=1&exlimit=max` +
          `&titles=${encodeURIComponent(chunk.join("|"))}`;
        const data = await fetchJson<WikiQueryResp>(url, { timeoutMs: 6_000 });
        const alias = new Map<string, string>();
        for (const n of data.query?.normalized ?? []) alias.set(n.from, n.to);
        for (const r of data.query?.redirects ?? []) alias.set(r.from, r.to);
        const byTitle = new Map<string, EnRow>();
        for (const p of Object.values(data.query?.pages ?? {})) {
          if (p.missing !== undefined) continue;
          const koTitle = p.langlinks?.find((l) => l.lang === "ko")?.["*"];
          byTitle.set(p.title, {
            ...(p.extract ? { en: tidyExtract(p.extract) } : {}),
            ...(p.description ? { description: p.description } : {}),
            ...(p.pageimage ? { image: p.pageimage } : {}),
            ...(koTitle ? { koTitle } : {}),
          });
          if (koTitle) koTitles.add(koTitle);
        }
        for (const orig of chunk) {
          const finalTitle = resolveAlias(orig, alias);
          const row = byTitle.get(finalTitle) ?? byTitle.get(orig);
          if (row) enByOrig.set(orig, row);
        }
      } catch {
        // 조회 실패는 무시(사유가 없을 뿐)
      }
    }),
  );

  // 한국어 위키백과에서 요약을 배치 조회
  const koExtract = await fetchKoreanExtracts([...koTitles]);

  // 조립: 한국어 요약이 있으면 우선, 없으면 영어 요약. 한국어 표제어도 함께 전달.
  for (const [orig, row] of enByOrig.entries()) {
    const ko = row.koTitle ? koExtract.get(row.koTitle) : undefined;
    const extract = ko?.extract ?? row.en;
    const image = row.image ?? ko?.image;
    const desc: WikiDesc = {
      ...(extract ? { extract } : {}),
      ...(row.description ? { description: row.description } : {}),
      ...(image ? { image } : {}),
      ...(row.koTitle ? { title_ko: row.koTitle } : {}),
    };
    if (desc.extract || desc.description || desc.title_ko) out.set(orig, desc);
  }
  return out;
}

/** 한국어 위키백과 제목들 → 한국어 요약과 대표 사진(배치 병렬). */
export async function fetchKoreanExtracts(koTitles: string[]): Promise<Map<string, KoreanPage>> {
  const out = new Map<string, KoreanPage>();
  const uniq = [...new Set(koTitles)].filter(Boolean).slice(0, 60);
  const chunks: string[][] = [];
  for (let i = 0; i < uniq.length; i += 20) chunks.push(uniq.slice(i, i + 20));
  await Promise.all(
    chunks.map(async (chunk) => {
    try {
      const url =
        `https://ko.wikipedia.org/w/api.php?action=query&format=json&redirects=1` +
        `&prop=extracts%7Cpageimages&piprop=name&pilimit=50&exintro=1&explaintext=1&exlimit=max` +
        `&titles=${encodeURIComponent(chunk.join("|"))}`;
      const data = await fetchJson<WikiQueryResp>(url, { timeoutMs: 6_000 });
      const alias = new Map<string, string>();
      for (const n of data.query?.normalized ?? []) alias.set(n.from, n.to);
      for (const r of data.query?.redirects ?? []) alias.set(r.from, r.to);
      const byTitle = new Map<string, KoreanPage>();
      for (const p of Object.values(data.query?.pages ?? {})) {
        if (p.missing !== undefined || !p.extract) continue;
        byTitle.set(p.title, { extract: tidyExtract(p.extract), ...(p.pageimage ? { image: p.pageimage } : {}) });
      }
      for (const orig of chunk) {
        const finalTitle = resolveAlias(orig, alias);
        const ex = byTitle.get(finalTitle) ?? byTitle.get(orig);
        if (ex) out.set(orig, ex);
      }
    } catch {
      // 한국어 조회 실패 → 해당 항목은 영어 폴백
    }
    }),
  );
  return out;
}

function resolveAlias(title: string, alias: Map<string, string>): string {
  let t = title;
  for (let i = 0; i < 3 && alias.has(t); i++) t = alias.get(t)!;
  return t;
}

const MAX_CHARS = 260;

/**
 * 소개 글 다듬기: 첫 문장에 끼어 있는 원어·발음 괄호를 빼고, 문장이 끝나는 곳에서 자른다.
 */
export function tidyExtract(raw: string): string {
  let s = raw.replace(/\s+/g, " ").trim();
  // 겹친 괄호는 한 겹으로 펴고, 원어 표기·발음이 들어 있는 괄호만 뺀다.
  for (let prev = ""; prev !== s; ) {
    prev = s;
    s = s.replace(/\(([^()]*)\(([^()]*)\)/g, "($1 $2");
  }
  s = s.replace(/\s*\(([^()]*)\)/g, (all, inner: string) =>
    /[\u3040-\u30ff\u3400-\u9fff\u0e00-\u0e7f\u0400-\u04ff]|어:|\[|pronounced|발음|;|^\s*$/.test(inner) ? "" : all,
  );
  // 괄호 안 발음에 맞춰 붙은 조사를 표제어에 맞춘다: "메이지 신궁는" → "메이지 신궁은"
  s = s.replace(/^([^.]{0,40}?[가-힣])(은|는) /, (_, head: string) =>
    `${head}${(head.charCodeAt(head.length - 1) - 0xac00) % 28 ? "은" : "는"} `,
  );
  return sentences(s.replace(/\[[^\]]*\]/g, "").replace(/\s+([,.])/g, "$1"), MAX_CHARS);
}
