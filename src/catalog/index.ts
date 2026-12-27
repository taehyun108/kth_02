import type { Poi } from "@/core/types/domains";
import type { VerifiedFact } from "@/core/types/verified-fact";
import { verified } from "@/core/factory/make-fact";
import { haversineMeters } from "@/lib/geo";
import { hasSourcedValue } from "@/core/types/verified-fact";
import { googleMapsPlaceAt } from "@/lib/format";
import { CATALOG_CHECKED_AT, DESTINATIONS } from "./destinations";
import type { Destination, Spot } from "./types";

export * from "./types";
export { CATALOG_CHECKED_AT, DESTINATIONS };

const SPOTS = new Map(DESTINATIONS.flatMap((d) => d.spots).map((s) => [s.id, s] as const));

/** 같은 장소로 볼 거리. 큰 유적·공원은 출처마다 대표 좌표가 달라 넉넉히 잡는다. */
const SAME_PLACE_M = 250;

export function findDestination(id: string): Destination | undefined {
  return DESTINATIONS.find((d) => d.id === id);
}

const CITY_KO: Record<string, string> = {
  Osaka: "오사카",
  Kyoto: "교토",
  Tokyo: "도쿄",
  Fukuoka: "후쿠오카",
  Taipei: "타이베이",
  "Da Nang": "다낭",
  Bangkok: "방콕",
  Paris: "파리",
  "Jeju City": "제주",
};

/** 화면 표시용 도시명. 카탈로그에 없는 도시는 입력한 그대로 돌려준다. */
export function cityKo(city: string): string {
  return CITY_KO[city] ?? city;
}

/** 담은 장소 중 이 도시에 속한 곳들. 모르는 id 는 무시한다. */
export function pickedSpots(ids: string[] | undefined, city: string): Spot[] {
  return [...new Set(ids ?? [])].flatMap((id) => {
    const s = SPOTS.get(id);
    return s && s.city === city ? [s] : [];
  });
}

/** 카탈로그 장소 → FACT. 소개 출처와 지도 등록, 두 곳에서 실재를 확인했으므로 medium. */
export function spotFact(s: Spot): VerifiedFact<Poi> {
  const at = `${CATALOG_CHECKED_AT}T00:00:00Z`;
  return verified<Poi>({
    value: {
      name: s.name,
      name_ko: s.name_ko,
      location: s.location,
      description: s.summary,
      pick: s.kind,
      ...(s.time_pref ? { time_pref: s.time_pref } : {}),
      ...(s.not_before ? { not_before: s.not_before } : {}),
      ...(s.closed_days ? { closed_days: s.closed_days } : {}),
    },
    confidence: "medium",
    sources: [
      { ...s.source, tier: 2, retrieved_at: at },
      { name: "Google 지도", url: googleMapsPlaceAt(s.name, s.location), tier: 2, retrieved_at: at },
    ],
    verification: { passes_completed: 2, agree_count: 2, checked_at: at },
  });
}

/**
 * 사용자가 담은 장소를 앞에 두고, 자동 추천 장소로 하루 perDay 곳까지 채운다.
 * 담은 장소와 같은 곳으로 보이는 추천은 뺀다.
 */
export function mergePicks(
  picks: VerifiedFact<Poi>[],
  discovered: VerifiedFact<Poi>[],
  days: number,
  perDay = 4,
): VerifiedFact<Poi>[] {
  if (picks.length === 0) return discovered;
  const fresh = discovered.filter(
    (d) =>
      hasSourcedValue(d) &&
      !picks.some((p) => hasSourcedValue(p) && haversineMeters(p.value.location, d.value.location) < SAME_PLACE_M),
  );
  return [...picks, ...fresh.slice(0, Math.max(0, days * perDay - picks.length))];
}
