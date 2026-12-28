import "server-only";
import type { GeoPoint } from "@/core/types/domains";
import type { WikiPlace } from "../candidates";
import { fetchJson } from "@/lib/http";

interface Resp {
  query?: {
    pages?: {
      title: string;
      index: number;
      pageprops?: { wikibase_item?: string };
      description?: string;
      coordinates?: { lat: number; lon: number }[];
      langlinks?: { title: string }[];
    }[];
  };
}

/**
 * 도시 주변 위키백과 문서를 '다른 문서에서 많이 언급된 순'으로 받는다. 좌표 검색(geosearch)은
 * 중심에서 가까운 500건만 돌려줘 큰 도시에서는 유명한 곳이 통째로 빠진다.
 */
export async function wikiPlacesByFame(lang: "ko" | "en", center: GeoPoint, radiusKm = 15): Promise<WikiPlace[]> {
  const search = `nearcoord:${radiusKm}km,${center.lat},${center.lng}`;
  const url =
    `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&generator=search` +
    `&gsrsearch=${encodeURIComponent(search)}&gsrsort=incoming_links_desc&gsrlimit=400` +
    `&prop=pageprops%7Cdescription%7Ccoordinates%7Clanglinks&ppprop=wikibase_item&colimit=max` +
    `&lllang=${lang === "ko" ? "en" : "ko"}&lllimit=max`;
  const data = await fetchJson<Resp>(url, { timeoutMs: 8_000 });
  return (data.query?.pages ?? [])
    .sort((a, b) => a.index - b.index)
    .flatMap((p) => {
      const at = p.coordinates?.[0];
      if (!at) return [];
      const other = p.langlinks?.[0]?.title;
      const ko = lang === "ko" ? p.title : other;
      const en = lang === "en" ? p.title : other;
      return [
        {
          location: { lat: at.lat, lng: at.lon },
          ...(ko ? { title_ko: ko } : {}),
          ...(en ? { title_en: en } : {}),
          ...(p.pageprops?.wikibase_item ? { wikidata: p.pageprops.wikibase_item } : {}),
          ...(p.description ? { description: p.description } : {}),
        },
      ];
    });
}
