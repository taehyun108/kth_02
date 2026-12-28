import "server-only";
import type { GeoPoint } from "@/core/types/domains";
import type { TransportMode } from "../types";
import type { Source } from "@/core/types/verified-fact";
import type { Matrix } from "@/planner/tsp";
import { fetchJson, nowISO } from "@/lib/http";
import { estimateLeg } from "@/planner/leg";

export interface MatrixResult {
  durations: Matrix; // 초
  source: Source;
  estimated: boolean; // 실측(OSRM) vs 추정(하버사인)
}

export type MatrixProvider = (
  points: GeoPoint[],
  mode: TransportMode,
) => Promise<MatrixResult>;

/** OSRM table 서비스(키 불필요). 공개 서버는 자동차 경로만 계산하므로 차량 이동에만 쓴다. */
export const osrmMatrix: MatrixProvider = async (points) => {
  const coords = points.map((p) => `${p.lng},${p.lat}`).join(";");
  const url = `https://router.project-osrm.org/table/v1/driving/${coords}?annotations=duration`;
  // 짧은 타임아웃(5s) — 라우팅은 보강이므로 느리면 즉시 추정으로 폴백(서버리스 시간예산 보호)
  const data = await fetchJson<{ durations: number[][] }>(url, { timeoutMs: 5_000 });
  return {
    durations: data.durations,
    source: {
      name: "OSRM",
      url: "https://router.project-osrm.org/",
      tier: 2,
      retrieved_at: nowISO(),
    },
    estimated: false,
  };
};

/** 거리 기반 추정(걷기·대중교통, 그리고 OSRM 이 응답하지 않을 때의 차량). */
export const haversineMatrix: MatrixProvider = async (points, mode) => ({
  durations: points.map((a) => points.map((b) => (a === b ? 0 : estimateLeg(a, b, mode).minutes * 60))),
  source: {
    name: "거리로 추정",
    url: "https://tripverify.local/estimate",
    tier: 3,
    retrieved_at: nowISO(),
  },
  estimated: true,
});

/**
 * 차량은 OSRM, 나머지와 OSRM 실패 시에는 추정을 쓰는 결합 프로바이더.
 * '스티키' — 한 번 실패하면 같은 요청 내 이후 호출은 곧장 추정을 쓴다(재시도로
 * 인한 시간낭비 방지 → 서버리스 60s 예산 보호).
 */
export function matrixWithFallback(primary: MatrixProvider = osrmMatrix): MatrixProvider {
  let primaryDead = false;
  return async (points, mode) => {
    if (primaryDead || mode !== "car") return haversineMatrix(points, mode);
    try {
      return await primary(points, mode);
    } catch {
      primaryDead = true;
      return haversineMatrix(points, mode);
    }
  };
}
