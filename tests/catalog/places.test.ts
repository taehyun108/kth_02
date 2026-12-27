import { describe, it, expect } from "vitest";
import { cityKo, DESTINATIONS, matchPlace, PLACES, searchCatalog } from "@/catalog";
import { resolveContextFromCatalog } from "@/agents/offline/geocode";
import type { TripQuery } from "@/agents/types";

const q = (country?: string) => (country ? { country } : {}) as TripQuery;

describe("여행지 목록", () => {
  it("도시명이 겹치지 않고 추천 여행지와도 겹치지 않는다", () => {
    const cities = PLACES.map((p) => p.city);
    expect(new Set(cities).size).toBe(cities.length);
    const featured = new Set(DESTINATIONS.flatMap((d) => d.cities));
    expect(cities.filter((c) => featured.has(c))).toEqual([]);
  });

  it("국내 좌표는 한국 안에 있고, 해외는 모두 직항 출발 공항이 있다", () => {
    for (const p of PLACES) {
      const [lat, lng] = p.loc;
      if (p.cc === "KR") {
        expect(lat > 33 && lat < 38.7 && lng > 125 && lng < 131.5, p.ko).toBe(true);
      } else {
        expect(p.air?.from.length, p.ko).toBeGreaterThan(0);
      }
    }
  });

  it("한글·영문·괄호 앞 이름으로 찾고, 나라가 다르면 찾지 않는다", () => {
    expect(matchPlace("보라카이")?.city).toBe("Boracay");
    expect(matchPlace("lisbon", "포르투갈")?.ko).toBe("리스본");
    expect(matchPlace("Barcelona", "Venezuela")).toBeUndefined();
    expect(matchPlace("광주", "한국")?.area).toBe("광주");
    expect(cityKo("Lisbon")).toBe("리스본");
  });

  it("이름이 같은 고성·광주를 좌표로 구분한다", () => {
    const a = resolveContextFromCatalog("강원 고성", q("South Korea"))!;
    const b = resolveContextFromCatalog("경남 고성", q("South Korea"))!;
    expect(a.center.lat).toBeGreaterThan(38);
    expect(b.center.lat).toBeLessThan(35.5);
    expect(a.currency_code).toBe("KRW");
  });

  it("도시·나라·명소 이름으로 검색된다", () => {
    expect(searchCatalog("스페인").places.map((p) => p.ko)).toEqual(expect.arrayContaining(["바르셀로나", "마드리드"]));
    expect(searchCatalog("불국사").places.map((p) => p.ko)).toContain("경주");
    expect(searchCatalog("교토").dests.map((d) => d.id)).toContain("osaka-kyoto");
    expect(searchCatalog("  ").places).toEqual([]);
  });
});
