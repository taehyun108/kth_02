import type { Poi } from "@/core/types/domains";
import type { VerifiedFact } from "@/core/types/verified-fact";
import { mapFact, verified } from "@/core/factory/make-fact";
import { corroborate } from "@/core/verification/verifier";
import { hasSourcedValue } from "@/core/types/verified-fact";
import { googleMapsPlaceAt } from "@/lib/format";
import { haversineMeters } from "@/lib/geo";
import { sameName } from "@/lib/place-name";
import { CATALOG_CHECKED_AT, DESTINATIONS } from "./destinations";
import type { Spot } from "./types";

/** 사용자가 담은 장소를 일정에 넣는 서버 쪽 함수들. 첫 화면 번들에 검증 코드가 섞이지 않게 목록과 나눠 둔다. */

const SPOTS = new Map(DESTINATIONS.flatMap((d) => d.spots).map((s) => [s.id, s] as const));

/** 이름이 같을 때 같은 장소로 볼 거리. 큰 유적·공원은 출처마다 대표 좌표가 다르다. */
const SAME_NAME_M = 500;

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
      details: {},
      ...(s.tip ? { tip: s.tip } : {}),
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
 * 사용자가 담은 장소를 앞에 두고 자동 추천을 뒤에 붙인다. 추천 중 담은 곳과 같은 곳(이름이 같고
 * 가까움)은 따로 넣지 않고, 거기서 확인한 영업시간·요금·출처를 담은 곳에 합친다.
 */
export function mergePicks(picks: VerifiedFact<Poi>[], discovered: VerifiedFact<Poi>[]): VerifiedFact<Poi>[] {
  const rest = new Set(discovered);
  const merged = picks.map((p) => {
    if (!hasSourcedValue(p)) return p;
    const pv = p.value;
    const twins = [...rest].filter(hasSourcedValue).filter((d) => samePlace(pv, d.value));
    const twin = twins.find((d) => sameName(namesOf(pv), namesOf(d.value)));
    twins.forEach((t) => rest.delete(t));
    if (!twin) return p;
    const t = twin.value;
    const value: Poi = {
      ...t,
      ...pv,
      ...(t.name_en ? { name_en: t.name_en } : {}),
      ...(t.description ? { description: `${pv.description}. ${t.description}` } : {}),
      ...(t.details ? { details: t.details } : {}),
    };
    return corroborate(mapFact(p, () => value), twin.sources);
  });
  return [...merged, ...rest];
}

const namesOf = (p: Poi) => [p.name, p.name_en, p.name_ko];

function samePlace(a: Poi, b: Poi): boolean {
  const m = haversineMeters(a.location, b.location);
  return m < 60 || (m < SAME_NAME_M && sameName(namesOf(a), namesOf(b)));
}
