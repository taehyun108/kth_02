import { describe, expect, it, vi } from "vitest";
import { DESTINATIONS, PLACES } from "@/catalog";
import { ALL_ADMISSIONS, knownAdmission } from "@/catalog/admissions";
import { resolveContextLive } from "@/agents/fetchers/context";
import { REFERENCE_KRW } from "@/core/verification/rate-reference";
import { verified } from "@/core/factory/make-fact";
import type { CurrencyInfo, Poi } from "@/core/types/domains";
import type { Itinerary } from "@/core/types/itinerary";
import { currencyOf, kst, rateText, unitOf } from "@/lib/currency";
import { admissionGuess, admissionLabel, amountIn, dishPrice, estimateLabel, koreanPrice } from "@/lib/price";
import { hotelClass } from "@/lib/lodging";
import { cityStays } from "@/lib/stays";
import { estimateBudget } from "@/planner/budget";
import { withRates } from "@/planner/edit";

const rate = (code: string): CurrencyInfo => ({ code, krw_per_unit: REFERENCE_KRW[code]!, base: "KRW" });
const at = "2026-12-30T04:20:00Z";
const fact = <T,>(value: T) =>
  verified<T>({
    value, confidence: "medium",
    sources: [{ name: "a", url: "https://a.com/", tier: 2, retrieved_at: at }, { name: "b", url: "https://b.com/", tier: 2, retrieved_at: at }],
    verification: { passes_completed: 2, agree_count: 2, checked_at: at },
  });
const wonIn = (s: string) => (s.match(/[\d,]+/g) ?? []).map((n) => Number(n.replace(/,/g, "")));
const countries = [...new Set(PLACES.map((p) => p.cc))];

describe("모든 여행지의 통화", () => {
  it("목록의 모든 나라에 통화, 한국어 단위, 점검용 환율이 있다", () => {
    expect(countries.length).toBeGreaterThan(40);
    for (const cc of countries) {
      const code = currencyOf(cc);
      expect(code, cc).toBeTruthy();
      expect(unitOf(code!), cc).not.toContain(" ");
      if (code !== "KRW") expect(REFERENCE_KRW[code!], cc).toBeGreaterThan(0);
    }
    expect([currencyOf("JP"), currencyOf("TW"), currencyOf("PL"), currencyOf("HR"), currencyOf("GU")]).toEqual(["JPY", "TWD", "PLN", "EUR", "USD"]);
    expect(currencyOf("ZZ")).toBeNull();
    expect(DESTINATIONS.length).toBeGreaterThan(0);
  });

  it("확인한 요금 전부가 한 사람 입장료로 말이 되는 원화 값이 된다", () => {
    for (const { key, cc, fee } of ALL_ADMISSIONS) {
      if (fee.status || fee.amount === 0) continue;
      const code = currencyOf(cc)!;
      const label = admissionLabel(fee, cc, code === "KRW" ? null : rate(code));
      expect(label.amount, key).toMatch(new RegExp(`${unitOf(code)}(부터)?$`));
      const won = code === "KRW" ? [fee.amount, fee.upTo ?? fee.amount] : wonIn(label.krw);
      expect(Math.min(...won), key).toBeGreaterThanOrEqual(200);
      expect(Math.max(...won), key).toBeLessThanOrEqual(250_000);
    }
  });

  it("모든 나라의 어림값도 그 나라 돈으로 적힌다", () => {
    const zoo: Poi = { name: "City Zoo", location: { lat: 0, lng: 0 } };
    for (const cc of countries.filter((c) => c !== "KR" && c !== "TW" && c !== "ET")) {
      const code = currencyOf(cc)!;
      const guess = admissionGuess(zoo, cc)!;
      const { main, krw } = estimateLabel([guess, guess], rate(code));
      expect(main, cc).toMatch(new RegExp(`${unitOf(code)}$`));
      expect(wonIn(krw)[0], cc).toBe(guess);
      expect(Math.abs(wonIn(main)[0]! * REFERENCE_KRW[code]! - guess) / guess, cc).toBeLessThan(0.1);
      expect(dishPrice("쌀국수", cc), cc).not.toBeNull();
    }
  });
});

describe("다른 나라 환율은 곱하지 않는다", () => {
  const skytree = knownAdmission({ name: "Tokyo Skytree" }, "JP")!;
  it("1,800엔에 달러 환율이 들어와도 230만원이 되지 않는다", () => {
    expect(admissionLabel(skytree, "JP", rate("USD"))).toEqual({ amount: "1,800엔부터", krw: "" });
    expect(admissionLabel(skytree, "JP", rate("JPY")).krw).toBe("약 14,700원");
  });

  it("예산도 그 나라 환율로만 센다", () => {
    const poi = fact<Poi>({ name: "Tokyo Skytree", location: { lat: 35.7, lng: 139.8 } });
    const base = { pois: [poi], food: [], transfers: [], flights: [], days: 2, nights: 1, party: { adults: 2, children: 0 }, country_code: "JP" };
    const admission = (b: ReturnType<typeof estimateBudget>) => b.lines.find((l) => l.category === "admission")?.amount_krw.value;
    expect(admission(estimateBudget({ ...base, currency: fact(rate("USD")) }))).toBeUndefined();
    expect(admission(estimateBudget({ ...base, currency: fact(rate("USD")), currencies: [fact(rate("JPY"))] }))).toBeLessThan(200_000);
  });

  it("국가 정보 조회가 막혀도 통화를 달러로 대신하지 않는다", async () => {
    const answer = (cc: string) =>
      vi.stubGlobal("fetch", async (url: string) => {
        if (!url.includes("nominatim")) throw new Error("blocked");
        return Response.json([{ lat: "35.7", lon: "139.7", address: { country_code: cc } }]);
      });
    const q = { origin: "ICN", destinations: ["Tokyo"], start_date: "2027-01-01", end_date: "2027-01-02", party: { adults: 1, children: 0 }, style: [], transport: [] } as never;
    answer("jp");
    expect((await resolveContextLive("Tokyo", q)).currency_code).toBe("JPY");
    answer("zz");
    await expect(resolveContextLive("Nowhere", q)).rejects.toThrow("통화");
    vi.unstubAllGlobals();
  });
});

describe("여행 안내 글의 금액", () => {
  it.each([
    ["Adults ¥2,400 to the main deck, additional ¥1,100 to the upper deck", "JPY", [2400], "JPY"],
    ["50,000 dong", "VND", [50000], "VND"],
    ["40000 VND", "VND", [40000], "VND"],
    ["Adult 30,000 dong; student 15,000 dong; child under 15 free", "VND", [30000], "VND"],
    ["200–300,000 dong per person", "VND", [200000, 300000], "VND"],
    ["NT$350 for adults, free for under 18s. NT$150 for students", "TWD", [350], "TWD"],
    ["NT$150 on weekdays and NT$200 on weekends", "TWD", [150], "TWD"],
    ["$12", "SGD", [12], "SGD"],
    ["US$10", "VND", [10], "USD"],
    ["HK$120-180", "HKD", [120, 180], "HKD"],
    ["200 baht", "THB", [200], "THB"],
    ["Rp 50,000", "IDR", [50000], "IDR"],
    ["Adult: 30 zl; Students: 20 zl", "PLN", [30], "PLN"],
    ["12 euros", "EUR", [12], "EUR"],
  ])("%s", (raw, local, values, code) => expect(amountIn(raw, local)).toEqual({ values, code }));

  it("금액이 아닌 숫자는 읽지 않는다", () => {
    expect(amountIn("Open 9:30-17:00, 2 floors", "JPY")).toBeNull();
    expect(amountIn("Bus 12 from the farm", "MYR")).toBeNull();
  });

  it("다른 돈으로 적힌 요금은 그 돈으로 적고 원화는 비운다", () => {
    expect(koreanPrice("US$10", rate("VND"), "VND")).toMatchObject({ amount: "10달러", krw: "" });
    expect(koreanPrice("50,000 dong", rate("VND"), "VND")).toMatchObject({ amount: "50,000동", krw: "약 2,600원" });
  });
});

it("환율은 읽기 쉬운 단위로, 시각은 한국 시간으로 적는다", () => {
  expect(rateText(rate("JPY"))).toBe("100엔 = 818.3원");
  expect(rateText(rate("TWD"))).toBe("1대만달러 = 40.3원");
  expect(rateText(rate("VND"))).toBe("10,000동 = 512.8원");
  expect(rateText(rate("EUR"))).toBe("1유로 = 1,420원");
  expect(kst("2026-12-30T04:20:00Z")).toBe("12월 30일 13:20");
  expect(kst("2026-12-30T15:05:00Z")).toBe("12월 31일 00:05");
});

describe("저장된 일정", () => {
  const poi = fact<Poi>({ name: "Tokyo Skytree", location: { lat: 35.7, lng: 139.8 } });
  const day = (date: string, city: string, items: unknown[] = []) => ({ date, weekday: 1, city, items, total_activity_minutes: 0, total_travel_minutes: 0, travel_ratio: 0, warnings: [] });
  const trip = {
    query: { origin: "ICN", destinations: ["Tokyo", "Osaka"], start_date: "2027-01-01", end_date: "2027-01-04", party: { adults: 2, children: 0 }, style: [], transport: ["transit"] },
    country_code: "JP", destination_center: { lat: 35.7, lng: 139.7 }, cities: [],
    days: [day("2027-01-01", "Tokyo", [{ kind: "poi", name: "Tokyo Skytree", place: poi, start: "10:00", end: "11:00" }]), day("2027-01-02", "Tokyo"), day("2027-01-03", "Osaka"), day("2027-01-04", "Osaka")],
    lodging: [], transfers: [], currency: fact(rate("USD")), weather: [], logistics: null, flights: [], notes: [],
    budget: { domestic: false, tier: "standard" }, verification_summary: {},
  } as unknown as Itinerary;

  it("잘못 저장된 달러 환율을 버리고 새 환율로 예산을 다시 센다", () => {
    const bare = withRates(trip, []);
    expect(bare.currency).toBeNull();
    expect(bare.budget.lines.some((l) => l.category === "admission")).toBe(false);
    const fixed = withRates(trip, [fact(rate("JPY"))]);
    expect(fixed.currency?.value?.code).toBe("JPY");
    expect(fixed.budget.lines.find((l) => l.category === "admission")!.amount_krw.value).toBeLessThan(200_000);
  });

  it("숙소는 도시마다 묵는 밤만큼만 잡는다", () => {
    expect(cityStays(trip).map((s) => [s.city, s.checkin, s.checkout, s.nights])).toEqual([
      ["Tokyo", "2027-01-01", "2027-01-03", 2],
      ["Osaka", "2027-01-03", "2027-01-04", 1],
    ]);
  });
});

it("캡슐호텔은 지도에 5성급으로 적혀 있어도 실속으로 둔다", () => {
  expect(hotelClass({ name: "ファーストキャビン愛宕山", stars: 5, kind: "hotel" })).toBe("value");
  expect(hotelClass({ name: "Conrad Tokyo", stars: 5, kind: "hotel" })).toBe("high");
});
