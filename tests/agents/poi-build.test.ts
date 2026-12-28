import { describe, it, expect } from "vitest";
import { attachVoyageFood, buildPoiFacts, buildRestaurantFacts, type PoiSeed } from "@/agents/poi-build";
import type { VoyageListing } from "@/agents/wikivoyage-parse";

const ctx = { now: Date.parse("2026-08-03T00:00:00Z"), date: "2027-01-22", currency: "JPY" };
const tower = { lat: 35.65861, lng: 139.74556 };
const voyage: VoyageListing = {
  type: "see",
  page: "Tokyo/Minato",
  name: "Tokyo Tower",
  location: tower,
  hours: "Daily 09:00-22:00",
  content: "A bit more modern-looking and 9 m taller.",
};

describe("buildPoiFacts", () => {
  const osm: PoiSeed = {
    name: "東京タワー",
    name_en: "Tokyo Tower",
    location: tower,
    tags: { opening_hours: "Mo-Su 09:00-23:00", fee: "yes", website: "https://www.tokyotower.co.jp/" },
  };

  it("지도에만 있으면 한 곳에서 확인한 것으로 남긴다", () => {
    const [f] = buildPoiFacts([osm], ctx);
    expect(f).toMatchObject({ confidence: "low", verification: { agree_count: 1 } });
    expect(f!.value!.opening_hours).toEqual(Array(7).fill("09:00-23:00"));
  });

  it("위키백과와 지도에서 같은 장소면 두 곳, 여행 안내는 위키와 같은 재단이라 더 세지 않는다", () => {
    const [f] = buildPoiFacts(
      [{ ...osm, origin: "wiki", wikidata: "Q183536", title_ko: "도쿄 타워", osm_location: { lat: 35.65856, lng: 139.74544 }, voyage }],
      ctx,
    );
    expect(f).toMatchObject({ confidence: "medium", verification: { agree_count: 2 } });
    expect(f!.sources.map((s) => s.name)).toEqual(["위키백과", "OpenStreetMap", "Wikivoyage 여행 안내"]);
    // 두 출처의 영업시간이 다르면 다른 값도 남긴다
    expect(f!.value!.details).toMatchObject({
      hours_source: "OpenStreetMap",
      hours_other: { source: "Wikivoyage", week: Array(7).fill("09:00-22:00") },
      price: "유료",
      website: "https://www.tokyotower.co.jp/",
    });
  });

  it("번호가 같아도 위치가 크게 다르면 동의로 세지 않는다", () => {
    const [f] = buildPoiFacts(
      [{ ...osm, origin: "wiki", wikidata: "Q183536", title_ko: "도쿄 타워", osm_location: { lat: 35.7, lng: 139.8 } }],
      ctx,
    );
    expect(f!.confidence).toBe("low");
  });
});

describe("식당", () => {
  it("여행 안내의 같은 이름·가까운 식당만 짝짓고 두 출처로 센다", () => {
    const eat = (name: string, lat: number): VoyageListing => ({
      type: "eat",
      page: "Tokyo/Chiyoda",
      name,
      location: { lat, lng: 139.768 },
      price: "¥1000 lunch/dinner",
    });
    const seeds = attachVoyageFood(
      [
        { name: "神田藪蕎麦 (Yabusoba)", name_en: "Kanda Yabu Soba", location: { lat: 35.6965, lng: 139.768 } },
        { name: "다른 집", location: { lat: 35.6965, lng: 139.768 }, price_level: 2 },
      ],
      [eat("Yabu Soba", 35.6964), eat("다른 집", 35.8)],
    );
    const [soba, other] = buildRestaurantFacts(seeds, ctx);
    expect(soba).toMatchObject({ confidence: "medium", value: { details: { price: "¥1000 lunch/dinner" } } });
    expect(other).toMatchObject({ confidence: "low", value: { price_level: 2 } });
  });
});
