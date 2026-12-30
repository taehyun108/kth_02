/**
 * 1단위의 원화 값(2026-12-29, currency-api 공개 자료). 화면에는 쓰지 않는다. 새로 받은 환율이 이 값과 세 배 넘게
 * 다르면 다른 통화이거나 거꾸로 된 환율로 보고 버리는 데만 쓴다.
 */
export const REFERENCE_KRW: Record<string, number> = {
  JPY: 8.183, CNY: 199.5, HKD: 169.9, MOP: 165, TWD: 40.27, PHP: 20.7, VND: 0.05128, THB: 39.09, LAK: 0.05894, KHR: 0.326,
  MMK: 0.6344, MYR: 319.8, SGD: 1024, BND: 1024, IDR: 0.07206, MNT: 0.3672, KZT: 2.935, KGS: 15.23, UZS: 0.1102, TMT: 379.5,
  INR: 14.23, NPR: 8.888, BDT: 10.61, LKR: 3.987, AED: 362.6, QAR: 365.9, ILS: 401, TRY: 25.78, ETB: 8.253, GBP: 1701,
  EUR: 1420, CHF: 1538, CZK: 57.89, HUF: 3.884, PLN: 320, DKK: 190, NOK: 134, USD: 1332, CAD: 927, MXN: 67.06, AUD: 867.1, NZD: 715.8,
};

export function plausibleRate(code: string, krw: number): boolean {
  const ref = REFERENCE_KRW[code];
  return krw > 0 && (!ref || (krw < ref * 3 && krw > ref / 3));
}
