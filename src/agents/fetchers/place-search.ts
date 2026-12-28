import "server-only";
import type { GeoPoint } from "@/core/types/domains";
import type { FoundPlace } from "@/lib/found-place";
import { fetchJson } from "@/lib/http";
import { haversineMeters } from "@/lib/geo";

/** 이 거리 안의 결과만 같은 여행지로 본다. */
const NEAR_M = 60_000;
const MS = 5_000;

interface WikiPage {
  title: string;
  index?: number;
  coordinates?: { lat: number; lon: number }[];
}

/** 한국어·영어 위키백과와 지도에서 이름으로 장소를 찾는다. 모두 실패하면 null. */
export async function searchPlace(q: string, center: GeoPoint): Promise<FoundPlace[] | null> {
  const answers = await Promise.all(
    [wiki("ko", q), wiki("en", q), osm(q, center)].map((p) => p.catch(() => null)),
  );
  if (answers.every((a) => a === null)) return null;
  const out: FoundPlace[] = [];
  for (const p of answers.flatMap((a) => a ?? [])) {
    if (haversineMeters(p.location, center) > NEAR_M) continue;
    if (out.some((o) => o.name === p.name || haversineMeters(o.location, p.location) < 40)) continue;
    out.push(p);
  }
  return out.slice(0, 6);
}

async function wiki(lang: "ko" | "en", q: string): Promise<FoundPlace[]> {
  const url =
    `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&generator=search&gsrlimit=10` +
    `&prop=coordinates&colimit=max&gsrsearch=${encodeURIComponent(q)}`;
  const r = await fetchJson<{ query?: { pages?: WikiPage[] } }>(url, { timeoutMs: MS });
  return (r.query?.pages ?? [])
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .flatMap((p) => {
      const at = p.coordinates?.[0];
      if (!at) return [];
      return [
        {
          name: p.title,
          location: { lat: at.lat, lng: at.lon },
          source: { name: lang === "ko" ? "위키백과" : "영어 위키백과", url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, "_"))}` },
        },
      ];
    });
}

async function osm(q: string, c: GeoPoint): Promise<FoundPlace[]> {
  const box = [c.lng - 0.6, c.lat + 0.5, c.lng + 0.6, c.lat - 0.5].join(",");
  const r = await fetchJson<{ name?: string; display_name: string; lat: string; lon: string; osm_type: string; osm_id: number }[]>(
    `https://nominatim.openstreetmap.org/search?format=json&limit=5&accept-language=ko&bounded=1&viewbox=${box}&q=${encodeURIComponent(q)}`,
    { timeoutMs: MS },
  );
  return r.map((p) => ({
    name: p.name || p.display_name.split(",")[0]!,
    address: p.display_name,
    location: { lat: Number(p.lat), lng: Number(p.lon) },
    source: { name: "OpenStreetMap", url: `https://www.openstreetmap.org/${p.osm_type}/${p.osm_id}` },
  }));
}
