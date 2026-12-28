import { describe, it, expect } from "vitest";
import { admissionGuess, dishPrice, koreanPrice, localRange, rangeLabel } from "@/lib/price";
import { kindFromName } from "@/lib/korean";
import { closedDaysKo } from "@/lib/opening-hours";
import { countryOf } from "@/catalog";
import type { CurrencyInfo, Poi } from "@/core/types/domains";

const eur: CurrencyInfo = { code: "EUR", krw_per_unit: 1700, base: "KRW" };
const poi = (name: string): Poi => ({ name, location: { lat: 0, lng: 0 } });

describe("koreanPrice", () => {
  it.each([
    ["Adult €12, under 16 or over 65 (EU resident) free, including two visits within 30 days. First Sunday each month is free for everyone.", "€12", "약 20,400원", ["16세 미만 무료", "매달 첫째 일요일 무료"]],
    ["from €29, children 0-6 free, discounts for older children, students & 65+.", "€29", "약 49,300원", ["6세 이하 무료", "할인 대상 있음"]],
    ["€5, children 7–12 €2.50, children 6 & under free", "€5", "약 8,500원", ["6세 이하 무료"]],
    ["Adult €29-€45 (online) discounts for residents", "€29~€45", "약 49,300~76,500원", ["할인 대상 있음", "온라인 예매 요금 따로 있음"]],
    ["€2.23", "€2.23", "약 3,800원", []],
    ["€2,50", "€2,50", "약 4,300원", []],
    ["3000 KRW", "3,000원", "", []],
    ["무료", "무료", "", []],
  ])("%s", (raw, amount, krw, notes) => {
    expect(koreanPrice(raw, eur)).toMatchObject({ amount, krw, notes });
  });

  it("어른 요금을 앞의 다른 요금보다 먼저 보고, 통화가 다르면 원화로 바꾸지 않는다", () => {
    expect(koreanPrice("Child ¥300, adult ¥600", eur)).toMatchObject({ amount: "¥600", krw: "" });
  });

  it("금액에 어린이 무료만 있어도 전체 무료로 적지 않는다", () => {
    expect(koreanPrice("Children free, see website", eur).amount).toBe("");
  });
});

describe("어림값", () => {
  it("나라 물가를 반영하고, 자료가 없는 나라는 비운다", () => {
    expect(dishPrice("쌀국수", "VN")![1]).toBeLessThan(dishPrice("쌀국수", "KR")![0]);
    expect(dishPrice("냉면", "KR")).toEqual([13_000, 13_000]);
    expect(dishPrice("우육면", "TW")).toBeNull();
    expect(rangeLabel([8_000, 14_000])).toBe("약 8,000~14,000원");
    expect(localRange([8_500, 17_000], eur)).toBe("5~10 EUR");
  });

  it("입장료는 종류가 분명한 곳만 어림한다", () => {
    expect(admissionGuess(poi("City Museum"), "ES")).toBeGreaterThan(0);
    expect(admissionGuess(poi("황성공원"), "KR")).toBe(0);
    expect(admissionGuess(poi("Barcelona Cathedral"), "ES")).toBeNull();
  });
});

it("영어 이름의 종류와 휴무일", () => {
  expect(kindFromName("Barcelona Cathedral")).toBe("대성당");
  expect(kindFromName("Jardí Botànic de Barcelona")).toBe("식물원");
  expect(closedDaysKo("closed Mon, see website for variations")).toBe("월요일 휴무.");
  expect(closedDaysKo("closed Mon-Wed")).toBe("");
});

it("상세 안내가 있는 여행지도 나라를 안다", () => {
  expect(["Tokyo", "Jeju City", "Barcelona"].map(countryOf)).toEqual(["JP", "KR", "ES"]);
});
