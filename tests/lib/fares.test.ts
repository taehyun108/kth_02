import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findDestination, findPlace } from "@/catalog";
import { parseFares, type RawFares } from "@/lib/fares";
import { flightRoute, flightSearchLinks, originCode } from "@/lib/flight-links";
import { GET } from "@/app/api/fares/route";
import { __resetRateLimit } from "@/lib/rate-limit";

const seg = (from: string, to: string, no: string) => ({ from, to, carrier: no.slice(0, 2), carrierName: "Some Air", flightNumber: no });
const back = { departureTime: "2027-02-19T11:20:00", arrivalTime: "2027-02-19T14:15:00", durationSeconds: 10_500, segments: [seg("NRT", "ICN", "ZE606")] };
const direct = (price: number) => ({
  price,
  bookingUrl: "https://kiwi.com/u/abc",
  outbound: { departureTime: "2027-02-16T07:15:00", arrivalTime: "2027-02-16T10:10:00", durationSeconds: 10_500, segments: [seg("ICN", "NRT", "ZE605")] },
  inbound: back,
});
const viaPus = (price: number) => ({
  ...direct(price),
  outbound: { ...direct(price).outbound, segments: [seg("ICN", "PUS", "XX1"), seg("PUS", "NRT", "XX2")] },
});

describe("parseFares", () => {
  it("직항만 싼 순서로 세 개까지 고른다", () => {
    const fares = parseFares({ itineraries: [direct(300_000), viaPus(100_000), direct(200_000.4), direct(400_000), direct(500_000)] }, true);
    expect(fares.map((f) => f.price_krw)).toEqual([200_000, 300_000, 400_000]);
    expect(fares[0]!.out).toEqual({ from: "ICN", to: "NRT", depart: "2027-02-16 07:15", arrive: "2027-02-16 10:10", airline: "이스타항공", flight_no: "ZE605", minutes: 175, via: [] });
  });

  it("경유를 허용하면 갈아타는 공항을 함께 준다", () => {
    expect(parseFares({ itineraries: [direct(300_000), viaPus(100_000)] }, false)[0]).toMatchObject({ price_krw: 100_000, out: { via: ["PUS"], airline: "Some Air" } });
  });

  it("가격이나 오는 편이 없거나 예약 주소가 다른 사이트면 버린다", () => {
    const { price: _p, ...noPrice } = direct(1);
    const { inbound: _i, ...noBack } = direct(5);
    expect(parseFares({ itineraries: [noPrice, noBack, { ...direct(5), bookingUrl: "https://kiwi.com.evil.test/u/1" }] }, true)).toEqual([]);
    expect(parseFares({}, true)).toEqual([]);
  });
});

describe("flightRoute", () => {
  const base = { dest: undefined, place: undefined, cities: [], origin: "ICN", depart: "2027-03-09", back: "2027-03-19" };

  it("서울 출발은 인천과 김포를 함께 찾는다", () => {
    expect(["ICN", " gmp ", "서울", "인천공항"].map(originCode)).toEqual(["SEL", "SEL", "SEL", "SEL"]);
    expect([originCode("부산"), originCode("LAX"), originCode("우리집")]).toEqual(["PUS", "LAX", null]);
  });

  it("고른 여행지와 직접 적은 도시의 공항을 찾는다", () => {
    expect(flightRoute({ ...base, place: findPlace("Warsaw") })).toMatchObject({ from: "SEL", to: "WAW", domestic: false });
    expect(flightRoute({ ...base, cities: ["바르샤바"] })).toMatchObject({ to: "WAW" });
    expect(flightRoute({ ...base, dest: findDestination("osaka-kyoto") })).toMatchObject({ to: "KIX" });
    expect(flightRoute({ ...base, cities: ["없는도시"] })).toBeNull();
  });

  it("그 공항에서 뜨지 않는 국내선은 찾지 않는다", () => {
    expect(flightRoute({ ...base, place: findPlace("원주") })).toBeNull();
    expect(flightRoute({ ...base, origin: "제주", place: findPlace("원주") })).toMatchObject({ from: "CJU", to: "WJU", domestic: true });
  });

  it("검색 링크에 날짜와 직행 조건을 채운다", () => {
    const [naver, google, sky] = flightSearchLinks(flightRoute({ ...base, place: findPlace("Warsaw") })!).map((l) => l.href);
    expect(naver).toBe("https://flight.naver.com/flights/international/SEL:city-WAW:airport-20270309/WAW:airport-SEL:city-20270319?adult=1&isDirect=true&fareType=Y");
    expect(decodeURIComponent(google!)).toContain("nonstop flights from SEL to WAW on 2027-03-09 through 2027-03-19");
    expect(sky).toContain("/sela/waw/270309/270319/");
  });
});

describe("GET /api/fares", () => {
  const url = "http://x/api/fares?from=SEL&to=NRT&depart=2027-02-16&back=2027-02-19&stops=nonstop";
  const reply = (itineraries: unknown[], extra = {}) =>
    new Response(`event: message\ndata: ${JSON.stringify({ result: { content: [{ text: JSON.stringify({ currency: "KRW", itineraries, error: null, ...extra }) }] } })}\n\n`);
  const args = (call: unknown[]) => JSON.parse((call[1] as RequestInit).body as string).params.arguments;
  beforeEach(() => __resetRateLimit());
  afterEach(() => vi.unstubAllGlobals());

  it("직항이 있으면 한 번만 조회한다", async () => {
    const f = vi.fn(async (..._: unknown[]) => reply([direct(200_000)]));
    vi.stubGlobal("fetch", f);
    const res = await GET(new Request(url));
    expect(await res.json()).toMatchObject({ nonstop: true, fares: [{ price_krw: 200_000, booking_url: "https://kiwi.com/u/abc" }] });
    expect(f).toHaveBeenCalledTimes(1);
    expect(args(f.mock.calls[0]!)).toMatchObject({ flyFrom: "Seoul", flyTo: "NRT", departureDate: "16/02/2027", returnDate: "19/02/2027", currency: "KRW", max_sector_stopovers: 0 });
  });

  it("직항이 없으면 경유편으로 넓힌다", async () => {
    const f = vi.fn(async (..._: unknown[]) => reply(f.mock.calls.length === 1 ? [] : [viaPus(100_000)]));
    vi.stubGlobal("fetch", f);
    expect(await (await GET(new Request(url))).json()).toMatchObject({ nonstop: false, fares: [{ price_krw: 100_000 }] });
    expect(args(f.mock.calls[1]!)).not.toHaveProperty("max_sector_stopovers");
  });

  it("조회에 실패하거나 원화가 아니면 502", async () => {
    for (const make of [() => new Response("busy", { status: 503 }), () => reply([direct(300)], { currency: "EUR" }), () => reply([], { error: "bad" })]) {
      vi.stubGlobal("fetch", vi.fn(async () => make()));
      expect((await GET(new Request(url))).status).toBe(502);
    }
  });

  it("날짜가 뒤바뀌거나 공항 코드가 아니면 422", async () => {
    expect((await GET(new Request(url.replace("back=2027-02-19", "back=2027-01-05")))).status).toBe(422);
    expect((await GET(new Request(url.replace("to=NRT", "to=NRT%26x")))).status).toBe(422);
  });
});
