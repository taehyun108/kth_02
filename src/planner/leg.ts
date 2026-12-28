import type { GeoPoint } from "@/core/types/domains";
import type { TransportMode } from "@/agents/types";
import { haversineMeters } from "@/lib/geo";

export interface Leg {
  minutes: number;
  mode: TransportMode;
  estimated: boolean;
  source_name: string;
}
export type LegFn = (from: GeoPoint, to: GeoPoint) => Leg;

const DETOUR = 1.3; // 직선거리 대비 실제 길이
const WALK_MAX_M = 1200; // 이 거리까지는 걸어가는 편이 낫다
const CAR_WALK_MAX_M = 700;

/**
 * 거리로 추정한 이동시간. 대중교통은 역까지 걷기·대기·환승을 포함한다(도심 기준).
 * 무료 대중교통 길찾기 API 가 없어 실제 시간은 지도 길찾기 링크로 확인하게 한다.
 */
export function estimateLeg(from: GeoPoint, to: GeoPoint, preferred: TransportMode): Leg {
  const m = haversineMeters(from, to) * DETOUR;
  const base = { estimated: true, source_name: "거리로 추정" };
  const walkMax = preferred === "car" ? CAR_WALK_MAX_M : preferred === "walk" ? 2500 : WALK_MAX_M;
  if (m <= walkMax) return { ...base, mode: "walk", minutes: m < 60 ? 0 : Math.max(1, Math.round(m / 70)) };
  const mode = preferred === "car" ? "car" : "transit";
  const near = Math.min(m, 20_000);
  const far = m - near;
  const min = mode === "car" ? 8 + near / 400 + far / 900 : 12 + near / 400 + far / 750;
  return { ...base, mode, minutes: Math.ceil(min / 5) * 5 };
}
