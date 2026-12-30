import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findDestination, findPlace } from "@/catalog";
import { parseFares, type RawFares } from "@/lib/fares";
import { flightRoute, flightSearchLinks, originCode } from "@/lib/flight-links";
import { GET } from "@/app/api/fares/route";
import { __resetRateLimit } from "@/lib/rate-limit";

const seg = (from: string, dep: string, to: string, arr: string, no: string) => ({
  departure_airport: { id: from, time: dep },
  arrival_airport: { id: to, time: arr },
  airline: "항공사",
  flight_number: no,
});
const direct = (price: number, no = "ZG 46") => ({
  price,
  journeys: [
    { flights: [seg("ICN", "2027-02-01 13:05", "NRT", "2027-02-01 15:30", no)], total_duration: 145 },
    { flights: [seg("NRT", "2027-02-05 10:00", "ICN", "2027-02-05 12:40", "ZG 41")], total_duration: 160 },
  ],
});
const viaPus = (price: number) => ({
  price,
  journeys: [
    {
      flights: [seg("ICN", "2027-02-01 08:00", "PUS", "2027-02-01 09:00", "KE 1"), seg("PUS", "2027-02-01 11:00", "NRT", "2027-02-01 13:00", "KE 2")],
      layovers: [{ id: "PUS" }],
      total_duration: 300,
    },
    direct(0).journeys[1]!,
  ],
});
const intl = { domestic: false, nonstop: true };

describe("parseFares", () => {
  it("직항만 싼 순서로 세 개까지 고른다", () => {
    const fares = parseFares({ flights: [direct(300_000), viaPus(100_000), direct(200_000), direct(400_000), direct(500_000)] }, intl);
    expect(fares.map((f) => f.price_krw)).toEqual([200_000, 300_000, 400_000]);
    expect(fares[0]!.out).toMatchObject({ from: "ICN", to: "NRT", via: [], minutes: 145, flight_no: "ZG 46" });
  });

  it("경유를 허용하면 갈아타는 공항을 함께 준다", () => {
    const [f] = parseFares({ flights: [direct(300_000), viaPus(100_000)] }, { domestic: false, nonstop: false });
    expect(f).toMatchObject({ price_krw: 100_000, out: { via: ["PUS"], arrive: "2027-02-01 13:00" } });
  });

  it("편명이 하나여도 중간 기착이 있으면 직항으로 치지 않는다", () => {
    const o = direct(100_000);
    Object.assign(o.journeys[0]!.flights[0]!, { hidden_stops: [{ id: "TPE" }] });
    expect(parseFares({ flights: [o] }, intl)).toEqual([]);
  });

  it("가격이나 오는 편이 없는 항목은 버린다", () => {
    const { price: _price, ...noPrice } = direct(1);
    expect(parseFares({ flights: [noPrice, { ...direct(5), journeys: direct(5).journeys.slice(0, 1) }] }, intl)).toEqual([]);
    expect(parseFares({}, intl)).toEqual([]);
  });

  it("국내선은 편도 요금을 더하고, 도착하기 전에 뜨는 편과는 묶지 않는다", () => {
    const one = (price: number, from: string, dep: string, to: string, arr: string) => ({ price, journeys: [{ flights: [seg(from, dep, to, arr, "7C 1")] }] });
    const raw: RawFares = {
      flights: [one(50_000, "GMP", "2027-02-01 15:00", "CJU", "2027-02-01 16:10"), one(70_000, "GMP", "2027-02-01 07:00", "CJU", "2027-02-01 08:10")],
      return_flights: [one(40_000, "CJU", "2027-02-01 12:00", "GMP", "2027-02-01 13:10")],
    };
    const fares = parseFares(raw, { domestic: true, nonstop: true });
    expect(fares.map((f) => f.price_krw)).toEqual([110_000]);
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
  const url = "http://x/api/fares?from=SEL&to=NRT&depart=2027-02-01&back=2027-02-05&domestic=0&stops=nonstop";
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  beforeEach(() => {
    __resetRateLimit();
    vi.stubEnv("SERPAPI_KEY", "secret-key");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("키가 없으면 501", async () => {
    vi.stubEnv("SERPAPI_KEY", "");
    expect((await GET(new Request(url))).status).toBe(501);
  });

  it("직항이 있으면 한 번만 조회한다", async () => {
    const f = vi.fn(async () => reply({ search_metadata: { status: "Success" }, flights: [direct(200_000)] }));
    vi.stubGlobal("fetch", f);
    const res = await GET(new Request(url));
    expect(await res.json()).toMatchObject({ nonstop: true, fares: [{ price_krw: 200_000 }] });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("직항이 없으면 경유편으로 넓힌다", async () => {
    const f = vi
      .fn()
      .mockImplementationOnce(async () => reply({ search_metadata: { status: "Success" }, error: "no results" }))
      .mockImplementationOnce(async () => reply({ search_metadata: { status: "Success" }, flights: [viaPus(100_000)] }));
    vi.stubGlobal("fetch", f);
    expect(await (await GET(new Request(url))).json()).toMatchObject({ nonstop: false, fares: [{ price_krw: 100_000 }] });
    expect(f.mock.calls.map((c) => new URL(c[0] as string).searchParams.get("stops"))).toEqual(["1", "0"]);
  });

  it("조회에 실패하면 502 이고 키를 내보내지 않는다", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ error: "Invalid API key" }, 401)));
    const res = await GET(new Request(url));
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain("secret-key");
  });

  it("날짜가 뒤바뀌거나 공항 코드가 아니면 422", async () => {
    expect((await GET(new Request(url.replace("back=2027-02-05", "back=2027-01-05")))).status).toBe(422);
    expect((await GET(new Request(url.replace("to=NRT", "to=NRT%26x")))).status).toBe(422);
  });
});
