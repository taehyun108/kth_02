import { afterEach, describe, it, expect, vi } from "vitest";
import { entityFacts, photoOf, type WikidataEntity } from "@/agents/place-extras";
import { addExtras, bodyText } from "@/agents/fetchers/place-extras";
import { openAccessKind, practicalInfo } from "@/agents/place-details";
import { buildPoiFacts } from "@/agents/poi-build";
import { mergeCandidates } from "@/agents/candidates";
import { parseListings } from "@/agents/wikivoyage-parse";

const claim = (value: unknown, rest = {}) => ({ mainsnak: { datavalue: { value } }, ...rest });
const thumb = { thumburl: "https://upload.wikimedia.org/x/960px-a.jpg", descriptionurl: "https://commons.wikimedia.org/wiki/File:A.jpg", mime: "image/jpeg" };
afterEach(() => vi.unstubAllGlobals());

describe("위키데이터 사실", () => {
  const sagrada: WikidataEntity = {
    claims: {
      P1435: [claim({ id: "Q9259" })],
      P571: [claim({ time: "+1882-03-19T00:00:00Z", precision: 11 })],
      P84: [claim({ id: "Q25328" })],
      P2048: [claim({ amount: "+172.5", unit: "http://www.wikidata.org/entity/Q11573" })],
      P1174: [
        claim({ amount: "+4500000" }, { qualifiers: { P585: [{ datavalue: { value: { time: "+2017-00-00T00:00:00Z" } } }] } }),
        claim({ amount: "+4833658" }, { qualifiers: { P585: [{ datavalue: { value: { time: "+2024-00-00T00:00:00Z" } } }] } }),
      ],
    },
  };
  it("확인되는 값만 한국어 문장으로 만든다", () => {
    expect(entityFacts(sagrada, new Map([["Q25328", "안토니 가우디"]]))).toEqual([
      "유네스코 세계유산", "1882년에 만들어짐", "건축가 안토니 가우디", "높이 173m", "2024년 방문객 약 483만 명",
    ]);
    expect(entityFacts({ claims: { P571: [claim({ time: "+1300-00-00T00:00:00Z", precision: 7 })] } }, new Map())).toEqual(["13세기에 만들어짐"]);
    expect(entityFacts({ claims: { P571: [claim({ time: "+1900-00-00T00:00:00Z", precision: 6 })] } }, new Map())).toEqual([]);
  });
});

describe("사진", () => {
  it("이용 조건이 적힌 사진만 쓰고 저작자 표기에서 태그를 뺀다", () => {
    const meta = { Artist: { value: '<a href="//x">Kim &amp; Lee</a>' }, LicenseShortName: { value: "CC BY-SA 4.0" } };
    expect(photoOf({ ...thumb, extmetadata: meta })).toEqual({
      url: thumb.thumburl, page: thumb.descriptionurl, license: "CC BY-SA 4.0", credit: "Kim & Lee",
    });
    expect(photoOf(thumb)).toBeUndefined();
    expect(photoOf({ ...thumb, mime: "video/webm", extmetadata: meta })).toBeUndefined();
  });

  it("조회가 모두 실패해도 장소는 그대로 돌려준다", async () => {
    vi.stubGlobal("fetch", async () => new Response("", { status: 500 }));
    const p = { name: "카사 밀라", location: { lat: 41.4, lng: 2.16 }, image_file: "A.jpg", wikidata: "Q1" };
    expect(await addExtras([p])).toEqual([{ ...p, details: {} }]);
  });

  it("사진과 사실을 장소에 붙인다", async () => {
    vi.stubGlobal("fetch", async (u: string) =>
      Response.json(
        u.includes("commons")
          ? { query: { pages: [{ title: "File:A b.jpg", imageinfo: [{ ...thumb, extmetadata: { LicenseShortName: { value: "CC0" } } }] }] } }
          : { entities: { Q1: { claims: { P571: [claim({ time: "+1912-00-00T00:00:00Z", precision: 9 })] }, labels: { ko: { value: "카사 밀라" } } } } },
      ),
    );
    const [p] = await addExtras([{ name: "La Pedrera", location: { lat: 41.4, lng: 2.16 }, image_file: "A_b.jpg", wikidata: "Q1" }]);
    expect(p).toMatchObject({ name_ko: "카사 밀라", facts: ["1912년에 만들어짐"], photo: { license: "CC0" } });
  });
});

describe("bodyText", () => {
  it("제목 줄과 참고 문헌을 빼고 문장만 남긴다", () => {
    expect(bodyText("분수는 1929년에 만들어졌다.\n\n\n== 역사 ==\n박람회를 위해 지었다.\n== 각주 ==\n버릴 문장이다.")).toBe(
      "분수는 1929년에 만들어졌다. 박람회를 위해 지었다.",
    );
  });
});

describe("영업시간·입장료 빈칸", () => {
  const at = { lat: 41.375, lng: 2.149 };
  it("광장·거리는 정해진 시간이 없다고 알리고, 시설이면 그러지 않는다", () => {
    const [f] = buildPoiFacts([{ name: "Plaça d'Espanya", location: at, short_desc: "Square in Barcelona, Spain" }]);
    expect(f!.value!.details).toMatchObject({ hours_note: "누구나 드나드는 광장, 정해진 시간 없음", price: "무료" });
    expect(openAccessKind({ name: "Place Museum", short_desc: "Museum in Paris" })).toBeNull();
    expect(openAccessKind({ name: "Market Square", tags: { fee: "yes" } })).toBeNull();
    expect(openAccessKind({ name: "Madison Square Garden", short_desc: "Indoor arena" })).toBeNull();
  });

  it("여행 안내의 통화 틀을 금액으로 읽는다", () => {
    const [v] = parseListings("{{see | name=Go to Sé | lat=38.7 | long=-9.1 | price={{EUR|5}}, children {{EUR|2.50}} | image=Se.jpg }}", "Lisbon");
    expect(v).toMatchObject({ name: "Sé", price: "€5, children €2.50", image: "Se.jpg" });
    expect(practicalInfo(undefined, v, undefined, "EUR").fee).toBe(5);
  });
});

describe("엉뚱한 장소 거르기", () => {
  const w = (title_en: string, description: string, wikidata: string, title_ko?: string) => ({
    title_en, description, wikidata, location: { lat: 41.37, lng: 2.15 + Number(wikidata.slice(1)) / 100 }, ...(title_ko ? { title_ko } : {}),
  });
  it("사건·역·행정구역은 빼고, 지도가 명소라고 한 곳은 언급 순위를 살린다", () => {
    const seeds = mergeCandidates({
      ko: [],
      en: [
        w("Battle of Montjuïc", "1641 battle", "Q1"),
        w("Sagrada Família station", "Metro station in Barcelona", "Q2"),
        w("Casa Example", "Building in Barcelona, Spain", "Q3", "카사 예시"),
      ],
      voyage: parseListings("{{see | name=Battle of Montjuïc | lat=41.37 | long=2.16 | wikidata=Q1 }}", "Barcelona"),
      osm: [{ name: "Casa Example", location: { lat: 41.37, lng: 2.18 }, wikidata: "Q3", tags: { tourism: "attraction" } }],
    });
    expect(seeds).toHaveLength(1);
    expect(seeds[0]).toMatchObject({ name_ko: "카사 예시", rank_en: 0, origin: "wiki" });
  });
});

describe("느린 응답", () => {
  it("한 조회가 멈춰도 먼저 온 사진은 6초 안에 돌려준다", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", (u: string) =>
      u.includes("commons")
        ? Promise.resolve(
            Response.json({ query: { pages: [{ title: "File:A.jpg", imageinfo: [{ ...thumb, extmetadata: { LicenseShortName: { value: "CC0" } } }] }] } }),
          )
        : new Promise(() => {}),
    );
    const done = addExtras([{ name: "x", location: { lat: 0, lng: 0 }, image_file: "A.jpg", wikidata: "Q1" }]);
    await vi.advanceTimersByTimeAsync(6_000);
    expect((await done)[0]!.photo?.license).toBe("CC0");
    vi.useRealTimers();
  });
});
