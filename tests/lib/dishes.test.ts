import { describe, it, expect } from "vitest";
import { signatureDishes } from "@/lib/dishes";
import { DESTINATIONS, PLACES } from "@/catalog";
import type { Restaurant } from "@/core/types/domains";

const r = (name: string, cuisine?: string): Restaurant => ({ name, location: { lat: 0, lng: 0 }, ...(cuisine ? { cuisine } : {}) });
const pick = (x: Restaurant, city: string) => {
  const s = signatureDishes(x, city);
  return s && [s.basis, ...s.dishes.map((d) => d.name)];
};

describe("signatureDishes", () => {
  it("상호, 요리 종류, 지역 명물, 나라 음식 순으로 고른다", () => {
    expect(pick(r("ら麺亭", "japanese"), "Tokyo")).toEqual(["cuisine", "돈코츠 라멘", "라멘"]);
    expect(pick(r("부산 돼지국밥"), "부산")).toEqual(["cuisine", "돼지국밥"]);
    expect(pick(r("Can Sol", "spanish;paella"), "Barcelona")).toEqual(["cuisine", "파에야"]);
    expect(pick(r("Can Sol", "spanish"), "Barcelona")![0]).toBe("city");
    expect(pick(r("식당", "korean"), "경주")).toEqual(["country", "비빔밥", "불고기", "된장찌개"]);
  });

  it("다른 나라 요리 식당에 현지 음식을 붙이지 않는다", () => {
    expect(pick(r("Trattoria", "italian"), "Tokyo")).toEqual(["cuisine", "파스타", "피자", "리조또"]);
    expect(pick(r("X", "asian"), "Barcelona")).toBeNull();
  });

  it("고르는 음식에는 모두 출처가 적힌 사진이 있다", () => {
    const cities = [...PLACES.map((p) => p.city), ...DESTINATIONS.flatMap((d) => d.cities)];
    for (const c of cities)
      for (const d of signatureDishes(r("x"), c)?.dishes ?? [])
        expect(d.photo, d.name).toMatchObject({ url: expect.stringMatching(/^https:\/\/(upload|thumb)\.wikimedia\.org\//), license: expect.any(String) });
  });
});
