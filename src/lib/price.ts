import type { Admission } from "@/catalog/admissions";
import type { CurrencyInfo, Poi, Restaurant } from "@/core/types/domains";
import { isMuseum } from "@/planner/stay";

/**
 * 가격 표시. 자료에 적힌 금액은 그대로 원화와 함께 보이고, 자료가 없으면 어림값임을 밝혀 보인다.
 *
 * 나라별 물가 수준: 세계은행 PA.NUS.PPPC.RF(미국=1), 2024년 값. 2026-12-28 Our World in Data 에서 확인.
 * 대만은 이 자료에 없어 넣지 않는다. 괌·사이판은 미국 값을 쓴다.
 */
const PRICE_LEVEL: Record<string, number> = {
  KR: 0.594, JP: 0.624, CN: 0.491, HK: 0.719, MO: 0.567, VN: 0.288, TH: 0.297, LA: 0.217, KH: 0.33, MM: 0.227,
  MY: 0.306, SG: 0.602, ID: 0.299, PH: 0.338, BN: 0.369, IN: 0.241, NP: 0.252, LK: 0.289, BD: 0.269, MN: 0.353,
  KZ: 0.346, KG: 0.302, UZ: 0.266, TM: 0.323, TR: 0.348, AE: 0.635, QA: 0.608, IL: 0.947, ET: 0.345,
  ES: 0.608, PT: 0.559, FR: 0.737, IT: 0.649, DE: 0.759, AT: 0.769, CH: 1.078, GB: 0.849, NL: 0.792, DK: 0.878,
  NO: 0.851, FI: 0.816, CZ: 0.552, HU: 0.48, PL: 0.49, HR: 0.485, GR: 0.558,
  US: 1, GU: 1, MP: 1, CA: 0.84, MX: 0.542, AU: 0.896, NZ: 0.886,
};

export type Range = [number, number];

/** 한국에서 이 정도 음식을 먹을 때의 1인 값(원). 계획용 가정이며 나라 물가를 곱해 쓴다. */
const TIER = { snack: [3_000, 6_000], casual: [8_000, 14_000], main: [15_000, 28_000], premium: [35_000, 70_000] } satisfies Record<string, Range>;
const DISH_TIER: Record<string, keyof typeof TIER> = Object.fromEntries([
  ...["타코야키", "반미", "크레페", "와플", "에그타르트", "젤라토", "버블티", "에다마메", "망고밥", "바클라바", "반베오", "판 콘 토마테", "크레마 카탈라나", "후무스", "과카몰리", "충무김밥"].map((d) => [d, "snack"]),
  ...["야키니쿠", "우설", "장어덮밥", "히츠마부시", "모둠초밥", "사시미", "징기스칸", "모츠나베", "샤부샤부", "스키야키", "갈비", "삼겹살", "회", "게장", "찜닭", "한정식", "스테이크 프리트", "립", "바비큐", "파에야", "해산물 모둠", "퐁뒤", "학센", "홍합 요리", "슈니첼", "푸아그라", "훠궈", "선데이 로스트", "호르호그", "하몽", "동파육", "바칼라우"].map((d) => [d, "main"]),
  ...["스테이크", "가이세키", "베이징덕", "칠리크랩"].map((d) => [d, "premium"]),
]);

/** 서울 외식비 평균(원, 2026년 11월). 행정안전부 집계를 뉴시스 2026-12-21 보도에서 확인. */
const SEOUL_AVG: Record<string, number> = { 냉면: 12_692, 비빔밥: 12_077, 삼겹살: 21_509, 자장면: 7_808, 삼계탕: 18_192, 칼국수: 10_115 };

const nice = (n: number) => (n < 10_000 ? Math.round(n / 500) * 500 : Math.round(n / 1_000) * 1_000);

/** 음식 한 가지의 1인 예상 가격(원). 물가 자료가 없는 나라는 null. */
export function dishPrice(dish: string | undefined, cc: string | undefined): Range | null {
  const level = cc ? PRICE_LEVEL[cc] : undefined;
  if (!level) return null;
  const avg = cc === "KR" && dish ? SEOUL_AVG[dish] : undefined;
  if (avg) return [nice(avg), nice(avg)];
  const [lo, hi] = TIER[(dish && DISH_TIER[dish]) || "casual"];
  const k = level / PRICE_LEVEL["KR"]!;
  return [nice(lo * k), nice(hi * k)];
}

const won = (n: number) => n.toLocaleString("ko-KR");
export function rangeLabel([lo, hi]: Range): string {
  return lo === hi ? `약 ${won(lo)}원` : `약 ${won(lo)}~${won(hi)}원`;
}

/** 원화 어림값을 현지 돈으로. 환율을 모르거나 원화를 쓰는 곳이면 빈 문자열. */
export function localRange([lo, hi]: Range, fx: CurrencyInfo | null | undefined): string {
  if (!fx || fx.code === "KRW" || !(fx.krw_per_unit > 0)) return "";
  const f = (n: number) => {
    const v = n / fx.krw_per_unit;
    const step = v >= 10_000 ? 1_000 : v >= 1_000 ? 100 : v >= 100 ? 10 : 1;
    return won(Math.max(step, Math.round(v / step) * step));
  };
  return `${f(lo)}${f(lo) === f(hi) ? "" : `~${f(hi)}`} ${fx.code}`;
}

const NUM = String.raw`\d+(?:,\d{3})*(?:[.,]\d{1,2}(?!\d))?`;
/** "1,200" 과 유럽식 "2,50" 을 모두 읽는다. */
const numberIn = (t: string) => Number(new RegExp(NUM).exec(t)?.[0].replace(/,(?=\d{3})/g, "").replace(",", "."));
const MONEY = String.raw`(?:US\$|[€¥$£₩฿])\s?${NUM}|${NUM}\s?(?:[€₩฿]|(?:EUR|JPY|KRW|USD|GBP|THB|CNY|TWD|VND|SGD|HKD|MYR|IDR|PHP|CHF|AUD|CAD|NZD|CZK|HUF|PLN|DKK|NOK|TRY)\b)`;
/** 현지에서 쓰는 화폐 표기. */
const LOCAL_UNIT: Record<string, string> = { zł: "PLN", zl: "PLN", kč: "CZK", ft: "HUF" };
const SYMBOL: Record<string, string[]> = { "€": ["EUR"], "¥": ["JPY", "CNY"], "£": ["GBP"], "₩": ["KRW"], "฿": ["THB"], "US$": ["USD"], $: ["USD", "SGD", "HKD", "TWD", "AUD", "CAD", "NZD", "MXN"] };

function toKrw(text: string, fx: CurrencyInfo | null | undefined): number | null {
  const n = numberIn(text);
  const unit = text.replace(/[\d,.\s]/g, "");
  const code = fx?.code;
  if (!n || !fx || code === "KRW" || !(unit === code || SYMBOL[unit]?.includes(code!))) return null;
  const v = n * fx.krw_per_unit;
  return v < 1_000 ? Math.round(v / 10) * 10 : Math.round(v / 100) * 100;
}

/** 영어 요금 안내 → 대표 금액(어른 기준)과 뜻이 확실한 조건들. */
export function koreanPrice(raw: string, fx?: CurrencyInfo | null): { amount: string; krw: string; notes: string[]; partial: boolean } {
  const text = raw
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/(\d)\s?(zł|zl|Kč|Ft)(?![\p{L}])/giu, (_, n: string, u: string) => `${n} ${LOCAL_UNIT[u.toLowerCase()]}`);
  const english = /[a-z]{4,}/i.test(text.replace(new RegExp(MONEY, "g"), ""));
  const adult = new RegExp(String.raw`(?:adults?|general|regular)\b[^€¥$£₩฿\d]{0,20}(${MONEY})(?:\s?-\s?(${MONEY}))?`, "i").exec(text);
  const first = adult ?? new RegExp(`(${MONEY})(?:\\s?-\\s?(${MONEY}))?`).exec(text);
  const tidy = (m: string) => (/₩|KRW/.test(m) ? `${won(numberIn(m))}원` : m.trim());
  const notes: string[] = [];
  if (english) {
    const add = (re: RegExp, f: (m: RegExpExecArray) => string) => {
      const m = re.exec(text);
      if (m) notes.push(f(m));
    };
    add(/\bunder (?:age )?(\d{1,2})s?\b[^;.€¥£]{0,45}\bfree\b/i, (m) => `${m[1]}세 미만 무료`);
    add(/(?:\bchildren |\bkids )?(?:0-(\d{1,2})|(?:until|up to) (\d{1,2})|(\d{1,2}) ?(?:& ?under|and under|or under|and younger))\b[^;.€¥£\d]{0,12}\bfree\b/i, (m) => `${m[1] ?? m[2] ?? m[3]}세 이하 무료`);
    add(/first sunday(?: of| each| every| in)*(?: the)? month/i, () => (/free/i.test(text) ? "매달 첫째 일요일 무료" : "매달 첫째 일요일 혜택"));
    add(/\b(?:discounts?|reduced|concessions?|lower prices?|seniors?|less for)\b/i, () => "할인 대상 있음");
    add(/\bbook(?:ing)?\b[^.;]*\b(?:recommended|advis|required|advance)|\badvance booking/i, () => "예매 권장");
    add(/\bcheaper online|\bon-?line\b/i, () => "온라인 예매 요금 따로 있음");
  }
  const free = /^free\b/i.test(text);
  const krw = first ? [first[1]!, first[2]].flatMap((m) => (m ? (toKrw(m, fx) ?? []) : [])) : [];
  return {
    amount: first && !free ? [first[1], first[2]].filter((m): m is string => !!m).map(tidy).join("~") : free ? "무료" : english ? "" : raw,
    krw: krw.length > 0 ? `약 ${krw.map(won).join("~")}원` : "",
    notes: [...new Set(notes)],
    partial: english,
  };
}

/** 거리·시장·해변·매장처럼 표를 받는 곳이 아닌 장소. 공원·다리·유적은 유료인 곳이 있어 넣지 않는다. */
const NO_TICKET =
  /(?:시장|야시장|거리|대로|골목|광장|해변|해수욕장|해안|해안도로|백화점|쇼핑몰|쇼핑센터|마켓 오사카|로드|츠펑제)$|\b(?:market|street|road|avenue|boulevard|square|beach|shopping (?:mall|centre|center)|department store)$|^(?:차이나타운|place de |barri |el portal de |la boqueria|닌텐도 |포켓몬 센터|원 후쿠오카 빌딩|maremagnum)|기둥$|\b(?:column|bench)$/i;

/** 입장료라는 것이 없는 장소인지. 이름이나 종류로 분명할 때만 답한다. */
export function hasNoTicket(p: Poi): boolean {
  return [p.name_ko, p.name_en, p.name, p.kind_ko].some((n) => !!n && NO_TICKET.test(n.trim()));
}

/** 요금을 찾지 못한 유료 시설의 어림값(원). 어림하기 어려운 곳은 null 이며, 무료라고 짐작하지 않는다. */
export function admissionGuess(p: Poi, cc: string | undefined): number | null {
  const names = [p.name_ko, p.name_en, p.name, p.kind_ko].filter(Boolean).join(" / ");
  const level = cc ? PRICE_LEVEL[cc] : undefined;
  if (!level || hasNoTicket(p)) return null;
  const at = (krw: number) => nice((krw * level) / PRICE_LEVEL["KR"]!);
  if (/테마파크|놀이공원|theme park|amusement/i.test(names) || p.all_day) return at(50_000);
  if (/동물원|수족관|아쿠아리움|\bzoo\b|aquarium/i.test(names)) return at(25_000);
  if (/전망대|스카이트리|observation|observatory deck|sky ?tree/i.test(names)) return at(18_000);
  if (isMuseum(p)) return at(cc === "KR" ? 3_000 : 10_000);
  if (/궁전|고성|왕궁|palace|castle/i.test(names)) return at(cc === "KR" ? 3_000 : 12_000);
  return null;
}

const UNIT: Record<string, string> = {
  PL: "즈워티", KR: "원", JP: "엔", TW: "대만달러", VN: "동", TH: "밧", SG: "싱가포르달러", GB: "파운드", ES: "유로", FR: "유로", IT: "유로", NL: "유로", GR: "유로",
};

/** 확인한 입장료를 "18유로부터 (약 30,600원)" 꼴로. */
export function admissionLabel(a: Admission, cc: string, fx: CurrencyInfo | null | undefined): { amount: string; krw: string } {
  if (a.status) return { amount: a.status, krw: "" };
  if (a.amount === 0) return { amount: "무료", krw: "" };
  const unit = UNIT[cc.toUpperCase()] ?? "";
  const span = (f: (n: number) => string) => (a.upTo ? `${f(a.amount)}~${f(a.upTo)}` : f(a.amount));
  const rate = fx && fx.code !== "KRW" && unit !== "원" ? fx.krw_per_unit : 0;
  const krw = (n: number) => won(Math.round((n * rate) / 100) * 100);
  return { amount: `${span(won)}${unit}${a.from ? "부터" : ""}`, krw: rate > 0 ? `약 ${span(krw)}원` : "" };
}

/** 여행 안내나 지도에 가격 수준만 적힌 식당. */
export function levelPrice(r: Restaurant, cc: string | undefined): Range | null {
  const level = cc ? PRICE_LEVEL[cc] : undefined;
  if (!r.price_level || !level) return null;
  const [lo, hi] = [TIER.snack, TIER.casual, TIER.main, TIER.premium][r.price_level - 1]!;
  const k = level / PRICE_LEVEL["KR"]!;
  return [nice(lo! * k), nice(hi! * k)];
}
