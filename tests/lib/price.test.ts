import { describe, it, expect } from "vitest";
import { closedOn, knownAdmission } from "@/catalog/admissions";
import { admissionGuess, admissionLabel, hasNoTicket, dishPrice, estimateLabel, koreanPrice, rangeLabel } from "@/lib/price";
import { kindFromName } from "@/lib/korean";
import { closedDaysKo } from "@/lib/opening-hours";
import { countryOf } from "@/catalog";
import type { CurrencyInfo, Poi } from "@/core/types/domains";

const eur: CurrencyInfo = { code: "EUR", krw_per_unit: 1700, base: "KRW" };
const poi = (name: string): Poi => ({ name, location: { lat: 0, lng: 0 } });

describe("koreanPrice", () => {
  it.each([
    ["Adult €12, under 16 or over 65 (EU resident) free, including two visits within 30 days. First Sunday each month is free for everyone.", "12유로", "약 20,400원", ["16세 미만 무료", "매달 첫째 일요일 무료"]],
    ["from €29, children 0-6 free, discounts for older children, students & 65+.", "29유로", "약 49,300원", ["6세 이하 무료", "할인 대상 있음"]],
    ["€5, children 7–12 €2.50, children 6 & under free", "5유로", "약 8,500원", ["6세 이하 무료"]],
    ["Adult €29-€45 (online) discounts for residents", "29~45유로", "약 49,300~76,500원", ["할인 대상 있음", "온라인 예매 요금 따로 있음"]],
    ["€2.23", "2.23유로", "약 3,800원", []],
    ["€2,50", "2.5유로", "약 4,300원", []],
    ["3000 KRW", "3,000원", "", []],
    ["무료", "무료", "", []],
  ])("%s", (raw, amount, krw, notes) => {
    expect(koreanPrice(raw, eur)).toMatchObject({ amount, krw, notes });
  });

  it("어른 요금을 앞의 다른 요금보다 먼저 보고, 통화가 다르면 원화로 바꾸지 않는다", () => {
    expect(koreanPrice("Child ¥300, adult ¥600", eur)).toMatchObject({ amount: "600엔", krw: "" });
  });

  it("금액에 어린이 무료만 있어도 전체 무료로 적지 않는다", () => {
    expect(koreanPrice("Children free, see website", eur).amount).toBe("");
  });
});

describe("어림값", () => {
  it("나라 물가를 반영하고, 자료가 없는 나라는 비운다", () => {
    expect(dishPrice("쌀국수", "VN")![1]).toBeLessThan(dishPrice("쌀국수", "KR")![0]);
    expect(dishPrice("냉면", "KR")).toEqual([13_000, 13_000]);
    expect(dishPrice("우육면", "ZZ")).toBeNull();
    expect(dishPrice("우육면", "TW")![1]).toBeLessThan(dishPrice("쌀국수", "KR")![1]);
    expect(rangeLabel([8_000, 14_000])).toBe("약 8,000~14,000원");
    expect(estimateLabel([8_500, 17_000], eur)).toEqual({ main: "약 5~10유로", krw: "약 8,500~17,000원" });
  });

  it("입장료는 종류가 분명한 곳만 어림한다", () => {
    expect(admissionGuess(poi("City Museum"), "ES")).toBeGreaterThan(0);
    expect(admissionGuess(poi("황성공원"), "KR")).toBeNull(); // 공원은 유료인 곳도 있어 무료라고 짐작하지 않는다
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

describe("확인한 입장료", () => {
  const at = { lat: 0, lng: 0 };
  it("이름과 나라가 같은 곳만 답한다", () => {
    expect(knownAdmission({ name: "Park Güell" }, "ES")?.amount).toBe(18);
    expect(knownAdmission({ name: "x", name_ko: "구엘 공원" }, "ES")?.amount).toBe(18);
    expect(knownAdmission({ name: "Park Güell" }, "FR")).toBeNull();
    expect(knownAdmission({ name: "Barcelona Cathedral Museum" }, "ES")).toBeNull();
  });
  it("현지 돈과 원화를 함께 적는다", () => {
    const fee = knownAdmission({ name: "Park Güell" }, "ES")!;
    expect(admissionLabel(fee, "ES", eur)).toEqual({ amount: "18유로", krw: expect.stringMatching(/^약 [\d,]+원$/) });
    expect(admissionLabel(knownAdmission({ name: "성산일출봉" }, "KR")!, "KR", null)).toEqual({ amount: "5,000원", krw: "" });
  });
  it("표를 살 수 없는 곳은 무료가 아니라 상태를 적는다", () => {
    const liceu = knownAdmission({ name: "Teatre del Liceu" }, "ES")!;
    expect(admissionLabel(liceu, "ES", eur)).toEqual({ amount: "내부 투어 없음", krw: "" });
  });
  it("휴관 중인 곳은 다시 여는 날까지만 뺀다", () => {
    const chopin = { name: "Fryderyk Chopin Museum" };
    expect(closedOn(chopin, "PL", "2027-01-29")).toBe(true);
    expect(closedOn(chopin, "PL", "2027-07-01")).toBe(false);
    expect(closedOn({ name: "Barbakan" }, "PL", "2027-01-29")).toBe(false);
  });
  it("현지 화폐 표기도 원화로 바꾼다", () => {
    const pln = { ...eur, code: "PLN", krw_per_unit: 400 };
    expect(koreanPrice("Adult: 30 zl; Students: 20 zl", pln)).toMatchObject({ amount: "30즈워티", krw: "약 12,000원" });
  });
  it("표를 받지 않는 곳만 입장료가 없다고 한다", () => {
    expect(hasNoTicket({ name: "La Boqueria", location: at })).toBe(true);
    expect(hasNoTicket({ name: "Dihua Street", location: at })).toBe(true);
    expect(hasNoTicket({ name: "Parc Güell", name_ko: "구엘 공원", location: at })).toBe(false);
    expect(hasNoTicket({ name: "Tower Bridge", location: at })).toBe(false);
  });
});
