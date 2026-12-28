import { describe, it, expect } from "vitest";
import { mergeCandidates, pickCandidates, type WikiPlace } from "@/agents/candidates";
import { parseListings } from "@/agents/wikivoyage-parse";

// 2026-12-28 에 받은 실제 응답에서 옮긴 값
const w = (en: string, ko: string, description: string, lat: number, lng: number, wikidata?: string): WikiPlace => ({
  title_en: en,
  title_ko: ko,
  description,
  location: { lat, lng },
  ...(wikidata ? { wikidata } : {}),
});
const en = [
  w("Tokyo", "도쿄도", "Capital and most populous city of Japan", 35.69, 139.69, "Q1490"),
  w("University of Tokyo", "도쿄 대학", "Public research university in Japan", 35.713, 139.762, "Q7842"),
  w("Shibuya", "시부야구", "Special ward in Tokyo, Japan", 35.659, 139.698, "Q193638"),
  w("Tokyo Tower", "도쿄 타워", "Communications and observation tower in Japan", 35.6586, 139.7456, "Q183536"),
  w("Yasukuni Shrine", "야스쿠니 신사", "Shinto shrine in Tokyo, Japan", 35.694, 139.7434, "Q242803"),
  w("Tokyo Disneyland", "도쿄 디즈니랜드", "Theme park in Chiba, Japan", 35.6328, 139.8806, "Q843997"),
  w("National Stadium (Tokyo)", "도쿄 국립 경기장 (1958년)", "Demolished stadium in Tokyo, Japan", 35.678, 139.7145, "Q1200000"),
  w("Meiji Shrine", "메이지 신궁", "Shinto shrine in Tokyo, Japan", 35.6761, 139.6992, "Q287165"),
];
const wikitext = `==See==
* {{see
| name=Tokyo Tower | alt=東京タワー Tōkyō Tawā | url=http://www.tokyotower.co.jp/ | email=
| address= | lat=35.658611 | long=139.745556 | directions=the nearest station is Akabanebashi (5-min walk)
| hours=Daily 09:00-22:00 | price=
| wikipedia=Tokyo Tower | wikidata=Q183536
| content=This was Japan's 1958 answer to [[Paris]]'s Eiffel Tower &mdash; 9 m taller. Entry is &yen;820.
}}
==Eat==
* {{eat | name=Worldstar Cafe | url=https://worldstarcafe.jp/ | lat=35.65633 | long=139.73383 | hours=Daily 11:00-06:00 | content=Popular.
}} {{Dead link|date=November 2026 |bot=InternetArchiveBot }}`;

describe("parseListings", () => {
  it("장소 항목을 풀고 위키 문법을 걷어 낸다", () => {
    const [tower, cafe] = parseListings(wikitext, "Tokyo/Minato");
    expect(tower).toMatchObject({
      type: "see",
      name: "Tokyo Tower",
      wikidata: "Q183536",
      hours: "Daily 09:00-22:00",
      content: "This was Japan's 1958 answer to Paris's Eiffel Tower — 9 m taller. Entry is ¥820.",
    });
    expect(tower!.price).toBeUndefined();
    expect(cafe!.url).toBeUndefined(); // 끊긴 링크
  });
});

describe("mergeCandidates / pickCandidates", () => {
  const seeds = mergeCandidates({
    ko: [],
    en,
    voyage: parseListings(wikitext, "Tokyo/Minato"),
    osm: [
      { name: "東京タワー", location: { lat: 35.65856, lng: 139.74544 }, wikidata: "Q183536", tags: { tourism: "attraction" } },
      // 도쿄 타워 바로 옆의 다른 가게: 가깝다는 이유로 합치지 않는다
      { name: "蝋人形館", location: { lat: 35.6587, lng: 139.7457 }, tags: { tourism: "museum" } },
    ],
  });
  const opts = { center: { lat: 35.68, lng: 139.76 }, styles: ["history"], children: 0, days: 3, limit: 10 };

  it("행정구역·학교·없어진 곳·야스쿠니는 후보에 넣지 않는다", () => {
    expect(seeds.map((s) => s.name_en ?? s.name)).toEqual(["Tokyo Tower", "Tokyo Disneyland", "Meiji Shrine", "蝋人形館"]);
  });

  it("같은 장소의 위키·여행 안내·지도 정보를 하나로 모은다", () => {
    expect(seeds[0]).toMatchObject({ name: "東京タワー", name_ko: "도쿄 타워", on_osm: true, voyage: { page: "Tokyo/Minato" } });
  });

  it("종일 테마파크는 이틀 어른 여행에는 넣지 않고, 아이가 있거나 사흘 이상이면서 대표 명소면 넣는다", () => {
    const has = (children: number, days: number) =>
      pickCandidates(seeds, { ...opts, children, days }).some((s) => s.name_en === "Tokyo Disneyland");
    expect(has(0, 2)).toBe(false);
    expect(has(1, 2)).toBe(true);
    expect(has(0, 3)).toBe(true);
    expect(pickCandidates(seeds, opts)[0]!.name_ko).toBe("도쿄 타워");
  });
});
