import "server-only";
import type { GeoPoint } from "@/core/types/domains";
import { fetchJson } from "@/lib/http";
import { parseListings, type VoyageListing } from "../wikivoyage-parse";

interface Resp {
  query?: { pages?: Record<string, { title: string; revisions?: { slots?: { main?: { "*"?: string } } }[] }> };
}

/** 도시와 그 안의 구역별 여행 안내(영문 Wikivoyage)를 한 번에 받아 장소 항목으로 푼다. */
export async function voyageListings(center: GeoPoint): Promise<VoyageListing[]> {
  const url =
    `https://en.wikivoyage.org/w/api.php?action=query&format=json&generator=geosearch` +
    `&ggscoord=${center.lat}%7C${center.lng}&ggsradius=10000&ggslimit=30` +
    `&prop=revisions&rvprop=content&rvslots=main`;
  const data = await fetchJson<Resp>(url, { timeoutMs: 9_000 });
  return Object.values(data.query?.pages ?? {}).flatMap((p) =>
    parseListings(p.revisions?.[0]?.slots?.main?.["*"] ?? "", p.title),
  );
}
