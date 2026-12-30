import countryToCurrency from "country-to-currency";
import type { CurrencyInfo } from "@/core/types/domains";

/**
 * 나라의 통화와 금액 표기. 통화는 외부 조회 없이 앱에 들어 있는 표로만 정한다.
 * 모르는 나라는 null 이며, 다른 통화로 대신하지 않는다(엔 금액에 달러 환율이 곱해진 사고가 있었다).
 */
export function currencyOf(cc: string | undefined): string | null {
  return (cc && (countryToCurrency as Record<string, string>)[cc.toUpperCase()]) || null;
}

const NAME: Record<string, string> = {
  KRW: "원", JPY: "엔", CNY: "위안", HKD: "홍콩달러", MOP: "파타카", TWD: "대만달러", VND: "동", THB: "밧", LAK: "킵", KHR: "리엘",
  MMK: "짯", MYR: "링깃", SGD: "싱가포르달러", IDR: "루피아", PHP: "페소", BND: "브루나이달러", INR: "루피", NPR: "네팔루피",
  LKR: "스리랑카루피", BDT: "타카", MNT: "투그릭", KZT: "텡게", KGS: "솜", UZS: "숨", TMT: "마나트", TRY: "리라", AED: "디르함",
  QAR: "리얄", ILS: "셰켈", ETB: "비르", EUR: "유로", CHF: "스위스프랑", GBP: "파운드", DKK: "덴마크크로네", NOK: "노르웨이크로네",
  SEK: "스웨덴크로나", CZK: "코루나", HUF: "포린트", PLN: "즈워티", USD: "달러", CAD: "캐나다달러", MXN: "멕시코페소",
  AUD: "호주달러", NZD: "뉴질랜드달러",
};
/** 통화의 한국어 이름. 목록에 없으면 " ISK" 처럼 코드를 그대로 붙인다. */
export const unitOf = (code: string) => NAME[code] ?? ` ${code}`;

export const num = (n: number) => n.toLocaleString("ko-KR", { maximumFractionDigits: 2 });
/** "1,800엔", "29~45유로" */
export const money = (n: number | readonly number[], code: string) =>
  `${[...new Set([n].flat() as number[])].map(num).join("~")}${unitOf(code)}`;

/** 그 나라 돈의 환율일 때만 돌려준다. 통화가 다르면 원화로 바꾸지 않는다. */
export function rateOfCountry(fx: CurrencyInfo | null | undefined, cc: string | undefined): CurrencyInfo | null {
  return fx && fx.code !== "KRW" && fx.krw_per_unit > 0 && fx.code === currencyOf(cc) ? fx : null;
}

/** 원화 금액을 현지 돈 어림값으로. "약 950~1,700엔" */
export function approxLocal(krw: number | readonly number[], fx: CurrencyInfo): string {
  const step = (v: number) => {
    const s = v >= 1_000 ? 10 ** (Math.floor(Math.log10(v)) - 1) : v >= 100 ? 10 : 1;
    return Math.max(s, Math.round(v / s) * s);
  };
  return `약 ${money(([krw].flat() as number[]).map((k) => step(k / fx.krw_per_unit)), fx.code)}`;
}

/** "100엔 = 818.3원". 한 단위가 너무 작은 돈은 100, 1,000, 10,000 단위로 적는다. */
export function rateText({ code, krw_per_unit: r }: CurrencyInfo): string {
  const per = code !== "JPY" && r >= 10 ? 1 : ([100, 1_000].find((u) => u * r >= 100) ?? 10_000);
  return `${money(per, code)} = ${(per * r).toLocaleString("ko-KR", { maximumFractionDigits: 1 })}원`;
}

/** 시각을 한국 시간으로. "12월 30일 13:20" */
export function kst(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(t)
      .map((x) => [x.type, x.value]),
  );
  return `${p["month"]}월 ${p["day"]}일 ${p["hour"]}:${p["minute"]}`;
}

/** 어림한 합계는 천 원 단위까지만 적는다. */
export const roundWon = (n: number) => (n < 10_000 ? Math.round(n / 100) * 100 : Math.round(n / 1_000) * 1_000);
