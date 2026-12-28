import { describe, it, expect } from "vitest";
import { cuisineDishes, foodReason, slotHint } from "@/lib/recommend";
import { timePrefFromCategories } from "@/agents/poi-select";
import type { Poi, Restaurant } from "@/core/types/domains";

describe("cuisineDishes", () => {
  it("cuisine 태그 → 대표 요리 종류", () => {
    expect(cuisineDishes("ramen")).toBe("라멘");
    expect(cuisineDishes("sushi;ramen")).toBe("스시·사시미, 라멘");
    expect(cuisineDishes("")).toBe("");
    expect(cuisineDishes("unknown_xyz")).toBe("");
  });
});

describe("장소 소개", () => {
  const poi = (over: Partial<Poi>): Poi => ({ name: "타워", location: { lat: 0, lng: 0 }, ...over });
  it("식당: 대표 요리와 가격대", () => {
    const r: Restaurant = { name: "라멘집", location: { lat: 0, lng: 0 }, cuisine: "ramen", price_level: 2 };
    expect(foodReason(r)).toBe("라멘 · 중간 가격대");
  });
  it("시간대 안내는 실제로 그 시간에 넣었을 때만 나온다", () => {
    expect(slotHint(poi({ time_pref: "evening" }), "19:30")).toContain("야경");
    expect(slotHint(poi({ time_pref: "evening" }), "12:13")).toBeNull();
    expect(slotHint(poi({ time_pref: "morning" }), "14:00")).toBeNull();
  });
});

describe("timePrefFromCategories", () => {
  it("전망 명소만 저녁으로 권한다", () => {
    expect(timePrefFromCategories(["view"])).toBe("evening");
    expect(timePrefFromCategories(["shopping"])).toBe("day");
    expect(timePrefFromCategories([])).toBe("day");
  });
});
