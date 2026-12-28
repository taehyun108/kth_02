import type { Itinerary } from "@/core/types/itinerary";

/** 마지막 일정을 이 기기에만 보관한다. 새로고침해도 고친 일정이 남는다. */
const KEY = "tripverify:last:v1";

export interface SavedTrip {
  itinerary: Itinerary;
  original: Itinerary;
  /** 고른 여행지(목록의 id 또는 도시명). */
  destId?: string;
}

export function saveTrip(t: SavedTrip): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(t));
  } catch {
    // 저장 공간이 없거나 막혀 있으면 보관하지 않는다
  }
}

export function loadTrip(): SavedTrip | null {
  try {
    const t = JSON.parse(localStorage.getItem(KEY) ?? "null") as SavedTrip | null;
    return t?.itinerary?.days?.length && t.original?.days ? t : null;
  } catch {
    return null;
  }
}
