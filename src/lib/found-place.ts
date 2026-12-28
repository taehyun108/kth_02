import { verified } from "@/core/factory/make-fact";
import type { GeoPoint, Poi, Restaurant } from "@/core/types/domains";
import type { VerifiedFact } from "@/core/types/verified-fact";

/** 이름으로 찾은 장소. */
export interface FoundPlace {
  name: string;
  address?: string;
  location: GeoPoint;
  source: { name: string; url: string };
}

/** 사용자가 더한 장소. 위치만 한 곳에서 확인했으므로 낮은 등급으로 둔다. */
export function foundFact(p: FoundPlace): VerifiedFact<Poi> | VerifiedFact<Restaurant> {
  const at = new Date().toISOString();
  return verified<Poi | Restaurant>({
    value: { name: p.name, location: p.location, details: {} },
    confidence: "low",
    sources: [{ ...p.source, tier: 2, retrieved_at: at }],
    verification: { passes_completed: 1, agree_count: 1, checked_at: at },
  }) as VerifiedFact<Poi>;
}
