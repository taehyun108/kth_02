import { describe, it, expect } from "vitest";
import { DESTINATIONS } from "@/catalog";
import { mergePicks, pickedSpots, spotFact } from "@/catalog/picks";
import { resolveContextOffline } from "@/agents/offline/geocode";
import type { TripQuery } from "@/agents/types";
import { hasSourcedValue } from "@/core/types/verified-fact";
import { haversineMeters } from "@/lib/geo";

const spots = DESTINATIONS.flatMap((d) => d.spots);
const names = (fs: ReturnType<typeof mergePicks>) => fs.map((f) => (hasSourcedValue(f) ? f.value.name : null));

describe("여행지 카탈로그", () => {
  it("장소 id 는 겹치지 않고, 장소마다 소속 도시·출처가 있다", () => {
    expect(new Set(spots.map((s) => s.id)).size).toBe(spots.length);
    for (const d of DESTINATIONS) {
      for (const s of d.spots) {
        expect(d.cities).toContain(s.city);
        expect(s.source.url).toMatch(/^https:\/\//);
      }
    }
  });

  it("여행지마다 전통 명소와 이유가 적힌 요즘 뜨는 곳이 모두 있다", () => {
    for (const d of DESTINATIONS) {
      expect(d.spots.some((s) => s.kind === "classic")).toBe(true);
      expect(d.spots.some((s) => s.kind === "hot")).toBe(true);
    }
    for (const s of spots.filter((x) => x.kind === "hot")) expect(s.why, s.id).toBeTruthy();
  });

  it("모든 도시가 지오코딩되고, 장소 좌표는 그 도시에서 60km 안이다", async () => {
    for (const d of DESTINATIONS) {
      for (const city of d.cities) {
        const ctx = await resolveContextOffline(city, { country: d.country } as TripQuery);
        for (const s of d.spots.filter((x) => x.city === city)) {
          expect(haversineMeters(ctx.center, s.location), s.id).toBeLessThan(60_000);
        }
      }
    }
  });
});

describe("담은 장소 병합", () => {
  const osaka = DESTINATIONS[0]!.spots.filter((s) => s.city === "Osaka");

  it("다른 도시의 장소와 모르는 id 는 무시하고 중복은 한 번만 센다", () => {
    const id = osaka[0]!.id;
    expect(pickedSpots([id, id, "nope", "marble-mountains"], "Osaka").map((s) => s.id)).toEqual([id]);
  });

  it("담은 곳이 먼저 오고, 같은 곳으로 보이는 추천은 빠진다", () => {
    const [a, b, c] = osaka;
    const same = spotFact({ ...a!, name: "이름만 다른 같은 곳" });
    const far = spotFact({ ...b!, name: "추천1" });
    const over = spotFact({ ...c!, name: "추천2" });
    expect(names(mergePicks([spotFact(a!)], [same, far, over]))).toEqual([a!.name, "추천1", "추천2"]);
  });

  it("담은 곳이 없으면 추천을 그대로 쓴다", () => {
    const found = [spotFact(osaka[0]!)];
    expect(mergePicks([], found)).toEqual(found);
  });
});
