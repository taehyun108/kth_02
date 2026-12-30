/**
 * 나라별 물가 수준: 세계은행 PA.NUS.PPPC.RF(미국=1), 2024년 값. 2026-12-28 Our World in Data 에서 확인.
 * 대만은 이 자료에 없어 IMF 2026년 추정의 명목 GDP ÷ 구매력 GDP 비율(대만 0.424, 한국 0.619)로 한국과 견주어 넣었다.
 * 2026-12-30 영어 위키백과의 IMF 표에서 확인. 괌·사이판은 미국 값을 쓴다.
 */
const PRICE_LEVEL: Record<string, number> = {
  KR: 0.594, JP: 0.624, CN: 0.491, HK: 0.719, MO: 0.567, TW: 0.406, VN: 0.288, TH: 0.297, LA: 0.217, KH: 0.33, MM: 0.227,
  MY: 0.306, SG: 0.602, ID: 0.299, PH: 0.338, BN: 0.369, IN: 0.241, NP: 0.252, LK: 0.289, BD: 0.269, MN: 0.353,
  KZ: 0.346, KG: 0.302, UZ: 0.266, TM: 0.323, TR: 0.348, AE: 0.635, QA: 0.608, IL: 0.947, ET: 0.345,
  ES: 0.608, PT: 0.559, FR: 0.737, IT: 0.649, DE: 0.759, AT: 0.769, CH: 1.078, GB: 0.849, NL: 0.792, DK: 0.878,
  NO: 0.851, FI: 0.816, CZ: 0.552, HU: 0.48, PL: 0.49, HR: 0.485, GR: 0.558,
  US: 1, GU: 1, MP: 1, CA: 0.84, MX: 0.542, AU: 0.896, NZ: 0.886,
};

/** 한국을 1로 본 그 나라의 물가. 자료가 없으면 undefined. */
export function priceLevel(cc: string | undefined): number | undefined {
  const v = cc ? PRICE_LEVEL[cc.toUpperCase()] : undefined;
  return v && v / PRICE_LEVEL["KR"]!;
}

/** 하루하루 머무는 나라들의 평균 물가. 자료가 없는 나라는 한국과 같다고 본다. */
export function averageLevel(countries: (string | undefined)[]): number {
  return countries.length > 0 ? countries.reduce((n, cc) => n + (priceLevel(cc) ?? 1), 0) / countries.length : 1;
}

/** 한국 기준 어림값을 그 나라 물가로. 1인 기준 금액이라 백 원 단위로 맞춘다. */
export const atLevel = (krw: number, level: number) => Math.round((krw * level) / 100) * 100;
