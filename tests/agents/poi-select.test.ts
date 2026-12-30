import { describe, it, expect } from "vitest";
import {
  conceptBuckets,
  classifyTags,
  notableFromTags,
  inferCategoriesFromTitle,
  isDefunctDescription,
  inferAllDay,
  isVisitorAttraction, isGenericIntro } from "@/agents/poi-select";
import { candidateScore, pickCandidates } from "@/agents/candidates";
import type { PoiSeed, WikiArticle } from "@/agents/poi-build";

const loc = { lat: 34.7, lng: 135.5 };
const opts = { center: loc, styles: [] as string[], children: 0, days: 3, limit: 1 };
const score = (s: PoiSeed) => candidateScore(s, opts);
const seed = (over: Partial<PoiSeed>): PoiSeed => ({
  name: "x",
  location: loc,
  categories: [],
  notable: false,
  ...over,
});

describe("classifyTags / notableFromTags", () => {
  it("OSM 태그를 카테고리로 분류", () => {
    expect(classifyTags({ historic: "castle" })).toContain("history");
    expect(classifyTags({ tourism: "museum" })).toContain("history");
    expect(classifyTags({ leisure: "park" })).toContain("nature");
    expect(classifyTags({ amenity: "place_of_worship" })).toContain("religious");
    expect(classifyTags({ tourism: "viewpoint" })).toContain("view");
  });
  it("위키데이터 태그 → 유명", () => {
    expect(notableFromTags({ wikidata: "Q123" })).toBe(true);
    expect(notableFromTags({})).toBe(false);
  });
});

describe("conceptBuckets", () => {
  it("자유 문구 키워드를 버킷으로", () => {
    expect(conceptBuckets("역사와 사찰 중심", [])).toContain("history");
    expect(conceptBuckets("역사와 사찰 중심", [])).toContain("religious");
    expect(conceptBuckets("미식 투어", [])).toContain("food");
    expect(conceptBuckets("자연 힐링", [])).toContain("nature");
  });
  it("스타일도 반영", () => {
    expect(conceptBuckets(undefined, ["food"])).toContain("food");
    expect(conceptBuckets(undefined, ["activity"])).toContain("activity");
  });
});

describe("Wikipedia 기반 POI (클라우드 안정 소스)", () => {
  it("inferCategoriesFromTitle: 제목에서 카테고리 추론", () => {
    expect(inferCategoriesFromTitle("Osaka Castle")).toContain("history");
    expect(inferCategoriesFromTitle("Shitennoji Temple")).toContain("religious");
    expect(inferCategoriesFromTitle("Tsutenkaku Tower")).toContain("view");
    expect(inferCategoriesFromTitle("Tennoji Zoo")).toContain("family");
  });

  it("isDefunctDescription: 폐관/철거 설명 감지", () => {
    expect(isDefunctDescription("A former museum, closed in 2014")).toBe(true);
    expect(isDefunctDescription("A famous castle in Osaka")).toBe(false);
    expect(isDefunctDescription(undefined)).toBe(false);
  });

  it("isDefunctDescription: 'was an ...' 철거 타워도 감지", () => {
    expect(
      isDefunctDescription("Osaka Tower was an observation and radio tower built beside the ABC headquarters."),
    ).toBe(true);
  });

  it("isVisitorAttraction: 아파트/주거 건물은 이름에 tower 가 있어도 제외", () => {
    expect(
      isVisitorAttraction({
        name: "The Tower Osaka",
        location: loc,
        origin: "wiki",
        description: "The Tower Osaka is a high rise apartment building situated at Fukushima-ku, Osaka.",
      }),
    ).toBe(false);
    expect(
      isVisitorAttraction({
        name: "City Tower Nishi-Umeda",
        location: loc,
        origin: "wiki",
        description: "City Tower Nishi-Umeda is a high rise apartment building.",
      }),
    ).toBe(false);
  });

  it("inferAllDay: 테마파크 종일 판별", () => {
    expect(inferAllDay("Universal Studios Japan", ["activity"])).toBe(true);
    expect(inferAllDay("Osaka Castle", ["history"])).toBe(false);
  });

  it("isVisitorAttraction: 관공서/기업만 제외, 기본 허용", () => {
    // 정부기관(설명에 government/agency) → 제외
    expect(
      isVisitorAttraction({
        name: "Small and Medium Enterprise Administration",
        location: loc,
        origin: "wiki",
        description: "a government agency of Taiwan",
      }),
    ).toBe(false);
    // 일본식 이름 사찰(설명·카테고리 없어도) → 포함(기본 허용)
    expect(isVisitorAttraction({ name: "Kinkaku-ji", location: loc, origin: "wiki" })).toBe(true);
    expect(isVisitorAttraction({ name: "Fushimi Inari-taisha", location: loc, origin: "wiki" })).toBe(true);
  });

  it("inferCategoriesFromTitle: 일본식 접미사(-ji/-dera/-taisha) 인식", () => {
    expect(inferCategoriesFromTitle("Kinkaku-ji")).toContain("religious");
    expect(inferCategoriesFromTitle("Kiyomizu-dera")).toContain("religious");
    expect(inferCategoriesFromTitle("Fushimi Inari-taisha")).toContain("religious");
    expect(inferCategoriesFromTitle("Nijo Castle")).toContain("history");
  });

  it("inferCategoriesFromTitle: 테마파크(유니버설/디즈니)를 activity·family 로 인식", () => {
    expect(inferCategoriesFromTitle("Universal Studios Japan")).toEqual(
      expect.arrayContaining(["activity", "family"]),
    );
    expect(inferCategoriesFromTitle("Tokyo Disneyland")).toEqual(
      expect.arrayContaining(["activity", "family"]),
    );
  });

  it("⭐ 마퀴 명소(유니버설)는 기본 컨셉에서도 무명 명소보다 훨씬 상위·선별된다", () => {
    const usj = seed({
      name: "Universal Studios Japan",
      categories: ["activity", "family"],
      notable: true,
    });
    const shrine = seed({ name: "작은 신사", categories: ["religious"], notable: true });
    expect(score(usj)).toBeGreaterThan(score(shrine));
    // 스타일/컨셉을 안 줘도 상위 선별에 포함
    const picked = pickCandidates([shrine, usj], opts);
    expect(picked.map((p) => p.name)).toContain("Universal Studios Japan");
  });

  it("⭐ 바르셀로나: 사그라다 파밀리아가 1순위로 정렬된다(아이코닉 랜드마크)", () => {
    // 바르셀로나 대표 후보들(현실적 설명 포함). 모두 유명·OSM 존재.
    const sagrada = seed({
      name: "Sagrada Família",
      name_en: "Sagrada Família",
      rank_en: 0,
      categories: ["religious", "history"],
      notable: true,
      on_osm: true,
      description:
        "The Sagrada Família is a large unfinished basilica and one of the most famous landmarks in Barcelona, a UNESCO World Heritage Site and the most visited monument in Spain.",
    });
    const parkGuell = seed({
      name: "Park Güell",
      rank_en: 6,
      categories: ["nature", "art"],
      notable: true,
      on_osm: true,
      description: "Park Güell is a famous public park designed by Antoni Gaudí, a popular landmark.",
    });
    const museum = seed({
      name: "Museu Picasso",
      categories: ["history", "art"],
      notable: true,
      on_osm: true,
      description: "An art museum dedicated to Pablo Picasso.",
    });
    const obscure = seed({ name: "작은 지역 성당", categories: ["religious"], notable: true, on_osm: false });

    // 최종 표시 순서는 점수순 — 사그라다가 1순위
    const ranked = [obscure, museum, parkGuell, sagrada].sort((a, b) => score(b) - score(a));
    expect(ranked[0]!.name).toBe("Sagrada Família");
    expect(score(sagrada)).toBeGreaterThan(score(parkGuell));

    // 후보 선별(컨셉/스타일 미지정)에도 반드시 포함(무명은 뒤로)
    const picked = pickCandidates([obscure, museum, parkGuell, sagrada], { ...opts, limit: 3 });
    expect(picked.map((p) => p.name)).toContain("Sagrada Família");
    expect(picked.map((p) => p.name)).not.toContain("작은 지역 성당");
  });

  it("⭐ 디즈니 '호텔·캠핑장'은 관광지가 아니라 제외된다(파크 본체만 인정)", () => {
    const campground: PoiSeed = {
      name: "Disney's Fort Wilderness Resort & Campground",
      location: loc,
      origin: "wiki",
      description:
        "Disney's Fort Wilderness Resort & Campground is a themed camping resort located at the Walt Disney World Resort.",
    };
    expect(isVisitorAttraction(campground)).toBe(false);
    // 파크 본체는 테마파크로 인식(액티비티·가족)
    expect(inferCategoriesFromTitle("Magic Kingdom")).toEqual(
      expect.arrayContaining(["activity", "family"]),
    );
    expect(inferCategoriesFromTitle("Epcot")).toEqual(expect.arrayContaining(["activity", "family"]));
    // 디즈니 호텔 이름은 테마파크로 분류되지 않음
    expect(inferCategoriesFromTitle("Disney's Contemporary Resort")).not.toContain("activity");
  });

  it("리스본 대표 명소(벨렝 탑·제로니무스)가 무명 성당·저택보다 상위", () => {
    const belem = seed({ name: "Belém Tower", categories: ["history"], notable: true, on_osm: true });
    const jeronimos = seed({ name: "Jerónimos Monastery", categories: ["religious", "history"], notable: true, on_osm: true });
    const madalena = seed({
      name: "Igreja da Madalena",
      categories: ["religious"],
      notable: true,
      on_osm: true,
      description: "Church of the Magdalene is a church in Lisbon, Portugal.",
    });
    const penafiel = seed({
      name: "Penafiel Palace",
      categories: ["history"],
      notable: true,
      on_osm: true,
      description: "The Palace of the Counts of Penafiel is a palace in Lisbon.",
    });
    const ranked = [madalena, penafiel, belem, jeronimos].sort((a, b) => score(b) - score(a));
    expect(ranked.slice(0, 2).map((r) => r.name)).toEqual(
      expect.arrayContaining(["Belém Tower", "Jerónimos Monastery"]),
    );
  });

  it("점수: 유명 명소(긴 설명·OSM·유명키워드)가 무명보다 상위", () => {
    const famous = {
      name: "Osaka Castle",
      location: loc,
      on_osm: true,
      notable: true,
      categories: ["history"],
      description:
        "Osaka Castle is one of Japan's most famous landmarks and a major tourist attraction, playing a major role in the unification of Japan.",
    };
    const obscure = {
      name: "Ikukunitama Shrine",
      location: loc,
      notable: true,
      categories: ["religious"],
      description: "A shrine in Osaka.",
    };
    expect(score(famous)).toBeGreaterThan(score(obscure));
  });
});

it("장소가 아니라 낱말을 풀이한 글을 가려낸다", () => {
  expect(isGenericIntro("Barbican is a type of fortified building.")).toBe(true);
  expect(isGenericIntro("Barbican may refer to:")).toBe(true);
  expect(isGenericIntro("The Nożyk Synagogue is the only surviving prewar synagogue in Warsaw.")).toBe(false);
  expect(isGenericIntro(undefined)).toBe(false);
});
