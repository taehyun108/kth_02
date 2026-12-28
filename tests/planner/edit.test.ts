import { describe, it, expect } from "vitest";
import { verified } from "@/core/factory/make-fact";
import type { Poi } from "@/core/types/domains";
import type { VerifiedFact } from "@/core/types/verified-fact";
import type { Itinerary, ItineraryItem } from "@/core/types/itinerary";
import { applyEdit, issuesOf } from "@/planner/edit";
import { foundFact } from "@/lib/found-place";
import { estimateBudget } from "@/planner/budget";

const at = "2026-12-28T00:00:00Z";
const fact = (name: string, lng: number, extra: Partial<Poi> = {}): VerifiedFact<Poi> =>
  verified<Poi>({
    value: { name, location: { lat: 41.38, lng }, ...extra },
    confidence: "low",
    sources: [{ name: "a", url: "https://a.com/", tier: 2, retrieved_at: at }],
    verification: { passes_completed: 1, agree_count: 1, checked_at: at },
  });
const item = (kind: ItineraryItem["kind"], f: VerifiedFact<Poi>, start: string, end: string): ItineraryItem => ({ kind, name: f.value!.name, place: f, start, end });

function trip(): Itinerary {
  const day = (date: string, weekday: number, items: ItineraryItem[]) => ({
    date, weekday, city: "Barcelona", items, total_activity_minutes: 0, total_travel_minutes: 0, travel_ratio: 0, warnings: [],
  });
  const party = { adults: 2, children: 0 };
  return {
    query: { origin: "ICN", destinations: ["Barcelona"], start_date: "2027-01-22", end_date: "2027-01-23", departure_time: "20:00", party, style: [], transport: ["transit"] },
    country_code: "ES",
    destination_center: { lat: 41.38, lng: 2.17 },
    cities: [],
    days: [
      day("2027-01-22", 5, [
        item("poi", fact("A", 2.17), "09:30", "10:30"),
        item("poi", fact("B", 2.175), "10:45", "11:45"),
        item("food", fact("점심집", 2.176), "12:00", "13:00"),
        item("poi", fact("C", 2.18, { admission_fee_local: 10 }), "13:10", "14:10"),
        item("food", fact("저녁집", 2.181), "18:00", "19:15"),
      ]),
      day("2027-01-23", 6, []),
    ],
    lodging: [], transfers: [], currency: null, weather: [], logistics: null, flights: [], notes: [],
    budget: estimateBudget({ currency: null, pois: [], food: [], transfers: [], flights: [], days: 2, nights: 1, party }),
    verification_summary: { high: 0, medium: 0, low: 0, total: 0, high_ratio: 0 },
  };
}
const names = (t: Itinerary, d = 0) => t.days[d]!.items.map((i) => i.name);
const times = (t: Itinerary, d = 0) => t.days[d]!.items.map((i) => i.start);

describe("applyEdit", () => {
  it("빼면 뒤를 당기되 끼니는 제때 두고, 원래 일정은 그대로 둔다", () => {
    const t = trip();
    const n = applyEdit(t, { type: "remove", day: 0, index: 0 })!;
    expect(names(n)).toEqual(["B", "점심집", "C", "저녁집"]);
    expect(times(n)[0]).toBe("09:30");
    expect(times(n)[1]! >= "11:20").toBe(true);
    expect(times(n)[3]).toBe("18:00");
    expect(n.days[0]!.items[0]!.travel_from_prev).toBeUndefined();
    expect(names(t)).toHaveLength(5);
    expect(n.verification_summary.total).toBe(4);
  });

  it("순서를 바꾸면 고친 자리부터 시각을 다시 잡는다", () => {
    const n = applyEdit(trip(), { type: "move", day: 0, index: 1, to: 0 })!;
    expect(names(n).slice(0, 2)).toEqual(["B", "A"]);
    expect(times(n)[0]).toBe("09:30");
    expect(times(n)[1]! > "10:30").toBe(true);
  });

  it("직접 정한 시각은 다른 곳을 고쳐도 지키고, 겹치면 알린다", () => {
    let n = applyEdit(trip(), { type: "time", day: 0, index: 3, start: "15:00" })!;
    expect(n.days[0]!.items[3]).toMatchObject({ start: "15:00", end: "16:00", pinned: true });
    n = applyEdit(n, { type: "remove", day: 0, index: 0 })!;
    expect(times(n)[2]).toBe("15:00");
    n = applyEdit(n, { type: "stay", day: 0, index: 1, minutes: 240 })!;
    expect(issuesOf(n, 0, 2).join()).toMatch(/겹쳐요/);
  });

  it("다른 날로 옮기고, 찾은 장소를 더하고, 공항 갈 시각을 넘기면 알린다", () => {
    let n = applyEdit(trip(), { type: "toDay", day: 0, index: 3, toDay: 1 })!;
    expect([names(n), names(n, 1)]).toEqual([["A", "B", "점심집", "저녁집"], ["C"]]);
    expect(times(n, 1)).toEqual(["09:00"]);
    const place = foundFact({ name: "내 가게", location: { lat: 41.38, lng: 2.17 }, source: { name: "OpenStreetMap", url: "https://www.openstreetmap.org/node/1" } });
    n = applyEdit(n, { type: "add", day: 1, kind: "food", place })!;
    expect(n.days[1]!.items[1]).toMatchObject({ name: "내 가게", kind: "food", start: "11:20" });
    n = applyEdit(n, { type: "time", day: 1, index: 1, start: "18:30" })!;
    expect(issuesOf(n, 1, 1).join()).toMatch(/공항으로 떠날 시각\(17:00\)/);
  });

  it("저장했다가 다시 읽은 일정도 고칠 수 있고, 하루를 넘기는 변경은 거절한다", () => {
    const t = JSON.parse(JSON.stringify(trip())) as Itinerary;
    expect(applyEdit(t, { type: "remove", day: 0, index: 1 })).not.toBeNull();
    expect(applyEdit(t, { type: "time", day: 0, index: 4, start: "23:30" })).toBeNull();
    expect(applyEdit(t, { type: "stay", day: 0, index: 3, minutes: 660 })).toBeNull();
  });
});
