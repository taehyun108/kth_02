import type { Itinerary } from "@/core/types/itinerary";
import type { LatLng } from "@/lib/format";
import { addDays } from "@/lib/trip";

export interface Stay {
  city: string;
  checkin: string;
  checkout: string;
  nights: number;
  /** 그 도시에서 들르는 곳들. */
  visits: LatLng[];
  center: LatLng;
}

/** 이어지는 날끼리 묶은 숙박. 마지막 날은 떠나는 날이라 묵지 않는다. */
export function cityStays(it: Itinerary): Stay[] {
  const out: Stay[] = [];
  it.days.forEach((d, i) => {
    const at = d.items.flatMap((x) => x.place.value?.location ?? []);
    const last = out.at(-1);
    if (last?.city === d.city) {
      last.visits.push(...at);
      if (i < it.days.length - 1) last.nights++;
    } else out.push({ city: d.city, checkin: d.date, checkout: d.date, nights: i < it.days.length - 1 ? 1 : 0, visits: at, center: it.destination_center });
  });
  return out
    .filter((s) => s.nights > 0)
    .map((s) => ({
      ...s,
      checkout: addDays(s.checkin, s.nights),
      center: s.visits.length > 0
        ? { lat: s.visits.reduce((n, p) => n + p.lat, 0) / s.visits.length, lng: s.visits.reduce((n, p) => n + p.lng, 0) / s.visits.length }
        : (it.cities.find((c) => c.name === s.city)?.center ?? s.center),
    }));
}
