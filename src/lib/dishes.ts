import type { PlacePhoto, Restaurant } from "@/core/types/domains";
import { cityKo, DESTINATIONS, findPlace } from "@/catalog";
import photos from "@/catalog/dish-photos.json";

/**
 * 식당의 대표 메뉴와 사진. 그 식당이 직접 올린 메뉴가 아니라 '이런 식당에서 흔히 먹는 음식'이다.
 * 사진은 위키미디어 공용에서 고른 음식 사진이고(2026-12-28 확인), 식당 사진이 아님을 화면에 밝힌다.
 */
export interface Dish {
  name: string;
  photo?: PlacePhoto;
}
export interface Signature {
  /** 무엇을 근거로 골랐는지: 식당 종류(상호 포함) / 지역 명물 / 나라 음식. */
  basis: "cuisine" | "city" | "country";
  dishes: Dish[];
}

const PHOTOS: Record<string, PlacePhoto | undefined> = photos;

/** 요리 종류(OSM cuisine) → 대표 메뉴. */
const BY_CUISINE: Record<string, string[]> = {
  ramen: ["돈코츠 라멘", "라멘"],
  sushi: ["모둠초밥", "사시미"],
  udon: ["우동", "덴푸라"],
  soba: ["소바", "덴푸라"],
  yakiniku: ["야키니쿠", "우설"],
  yakitori: ["야키토리", "카라아게", "에다마메"],
  tempura: ["덴푸라", "소바"],
  tonkatsu: ["돈카츠", "카츠동"],
  izakaya: ["카라아게", "야키토리", "에다마메"],
  okonomiyaki: ["오코노미야키", "야키소바"],
  monjayaki: ["몬자야키", "야키소바"],
  takoyaki: ["타코야키"],
  kushikatsu: ["쿠시카츠"],
  curry: ["카레라이스"],
  japanese_curry: ["카레라이스"],
  donburi: ["규동", "카츠동"],
  gyudon: ["규동"],
  unagi: ["장어덮밥"],
  eel: ["장어덮밥"],
  kaiseki: ["가이세키"],
  shabu: ["샤부샤부"],
  "shabu-shabu": ["샤부샤부"],
  sukiyaki: ["스키야키"],
  chinese: ["마파두부", "볶음밥", "딤섬"],
  dim_sum: ["딤섬", "하가우", "샤오마이"],
  dumpling: ["샤오롱바오", "하가우"],
  hot_pot: ["훠궈"],
  hotpot: ["훠궈"],
  shanghainese: ["샤오롱바오", "동파육"],
  cantonese: ["딤섬", "완탕면", "차슈"],
  sichuan: ["마파두부", "훠궈"],
  taiwanese: ["우육면", "루러우판", "샤오롱바오"],
  beef_noodle: ["우육면"],
  bubble_tea: ["버블티"],
  korean_barbecue: ["삼겹살", "갈비", "불고기"],
  bibimbap: ["비빔밥"],
  bulgogi: ["불고기"],
  italian: ["파스타", "피자", "리조또"],
  pasta: ["파스타", "까르보나라"],
  pizza: ["마르게리타", "피자"],
  ice_cream: ["젤라토"],
  french: ["스테이크 프리트", "푸아그라", "크레페"],
  bistro: ["스테이크 프리트", "크레페"],
  brasserie: ["스테이크 프리트", "크레페"],
  crepe: ["크레페"],
  belgian: ["홍합 요리", "와플"],
  seafood: ["해산물 모둠"],
  steak: ["스테이크"],
  steak_house: ["스테이크"],
  burger: ["버거"],
  american: ["버거", "스테이크", "바비큐"],
  barbecue: ["바비큐", "립"],
  thai: ["팟타이", "똠얌꿍", "그린커리"],
  indian: ["버터치킨", "탄두리", "비리야니"],
  vietnamese: ["쌀국수", "반미", "분짜"],
  pho: ["쌀국수"],
  spanish: ["파에야", "타파스", "감바스"],
  tapas: ["타파스", "하몽", "감바스"],
  paella: ["파에야"],
  catalan: ["판 콘 토마테", "파에야", "크레마 카탈라나"],
  portuguese: ["바칼라우", "에그타르트"],
  mexican: ["타코", "부리토", "과카몰리"],
  tex_mex: ["타코", "부리토", "과카몰리"],
  german: ["학센", "소시지", "슈니첼"],
  bavarian: ["학센", "소시지"],
  austrian: ["슈니첼"],
  turkish: ["케밥", "되네르", "바클라바"],
  kebab: ["되네르", "케밥"],
  greek: ["수블라키", "무사카", "그릭 샐러드"],
  malay: ["나시르막", "락사", "사테"],
  malaysian: ["나시르막", "락사", "사테"],
  singaporean: ["칠리크랩", "치킨라이스", "락사"],
  indonesian: ["나시고렝", "사테", "른당"],
  balinese: ["사테", "나시고렝"],
  filipino: ["아도보", "시니강"],
  british: ["피시앤칩스", "선데이 로스트"],
  english: ["피시앤칩스", "선데이 로스트"],
  pub: ["피시앤칩스", "버거"],
  fish_and_chips: ["피시앤칩스"],
  hungarian: ["굴라시"],
  polish: ["피에로기"],
  swiss: ["퐁뒤"],
  danish: ["스모브로"],
  burmese: ["모힝가"],
  lao: ["랍"],
  mongolian: ["보즈", "호르호그"],
  uzbek: ["플로프"],
  hawaiian: ["포케"],
  israeli: ["후무스", "샥슈카"],
  lebanese: ["후무스", "케밥"],
};

/** 상호에 메뉴가 드러나는 식당. 태그보다 구체적이라 먼저 본다. */
const BY_NAME: [RegExp, string][] = [
  [/ら[ーあ]?めん|ラーメン|らー麺|ら麺|拉麺|ramen|라멘/i, "ramen"],
  [/寿司|鮨|すし|sushi|스시|초밥/i, "sushi"],
  [/蕎麦|そば(?!か)|\bsoba\b|소바/i, "soba"],
  [/うどん|udon|우동/i, "udon"],
  [/とんかつ|かつ(?:屋|や)|tonkatsu|돈카츠|돈까스/i, "tonkatsu"],
  [/焼肉|yakiniku|야키니쿠/i, "yakiniku"],
  [/焼き?鳥|やきとり|yakitori/i, "yakitori"],
  [/お好み焼|okonomiyaki/i, "okonomiyaki"],
  [/うなぎ|鰻|unagi/i, "unagi"],
  [/天ぷら|天麩羅|tempura/i, "tempura"],
  [/pizz/i, "pizza"],
];
const KOREAN_BY_NAME: [RegExp, string[]][] = [
  [/돼지국밥/, ["돼지국밥"]],
  [/밀면/, ["밀면"]],
  [/냉면/, ["냉면"]],
  [/막국수/, ["막국수"]],
  [/칼국수/, ["칼국수"]],
  [/닭갈비/, ["닭갈비"]],
  [/찜닭/, ["찜닭"]],
  [/삼계탕/, ["삼계탕"]],
  [/순두부/, ["순두부찌개"]],
  [/비빔밥/, ["비빔밥"]],
  [/게장/, ["게장"]],
  [/횟집|회센터|수산/, ["회"]],
  [/삼겹살|흑돼지|돼지고기/, ["삼겹살"]],
  [/갈비/, ["갈비"]],
];

/** 도시 명물. 그 지역 이름이 붙어 알려진 음식만 적는다. */
const BY_CITY: [RegExp, string[]][] = [
  [/오사카|osaka/i, ["타코야키", "오코노미야키", "쿠시카츠"]],
  [/교토|kyoto/i, ["가이세키", "소바"]],
  [/도쿄|tokyo/i, ["모둠초밥", "장어덮밥", "소바"]],
  [/후쿠오카|fukuoka|hakata/i, ["돈코츠 라멘", "모츠나베"]],
  [/삿포로|sapporo|hokkaido/i, ["라멘", "징기스칸"]],
  [/나고야|nagoya/i, ["히츠마부시", "돈카츠"]],
  [/오키나와|okinawa|naha/i, ["오키나와 소바", "타코라이스"]],
  [/상하이|shanghai/i, ["샤오롱바오", "동파육"]],
  [/베이징|beijing/i, ["베이징덕", "자장면", "훠궈"]],
  [/충칭|chongqing|청두|chengdu/i, ["훠궈", "마파두부"]],
  [/다낭|da ?nang|호이안|hoi an/i, ["미꽝", "반쎄오"]],
  [/후에|\bhue\b|huế/i, ["분보후에", "반베오"]],
  [/하노이|hanoi/i, ["분짜", "쌀국수"]],
  [/치앙마이|chiang mai/i, ["카오소이", "망고밥"]],
  [/바르셀로나|barcelona/i, ["파에야", "타파스", "판 콘 토마테"]],
  [/로마|\brome\b/i, ["까르보나라", "피자", "젤라토"]],
  [/부산|busan/i, ["돼지국밥", "밀면", "회"]],
  [/제주|서귀포|jeju/i, ["삼겹살", "고기국수"]],
  [/전주/, ["비빔밥", "한정식"]],
  [/춘천/, ["닭갈비", "막국수"]],
  [/안동/, ["찜닭"]],
  [/수원/, ["갈비"]],
  [/통영/, ["충무김밥", "회"]],
  [/강릉/, ["순두부찌개", "막국수"]],
  [/여수/, ["게장", "회"]],
  [/속초|평창|봉평/, ["막국수", "회"]],
];

const BY_COUNTRY: Record<string, string[]> = {
  KR: ["비빔밥", "불고기", "된장찌개"],
  JP: ["모둠초밥", "덴푸라", "우동"],
  CN: ["마파두부", "볶음밥", "딤섬"],
  HK: ["딤섬", "완탕면", "차슈"],
  MO: ["딤섬", "에그타르트", "완탕면"],
  TW: ["우육면", "루러우판", "버블티"],
  VN: ["쌀국수", "반미", "분짜"],
  TH: ["팟타이", "똠얌꿍", "망고밥"],
  LA: ["랍"],
  MM: ["모힝가"],
  MY: ["나시르막", "락사", "사테"],
  SG: ["칠리크랩", "치킨라이스", "락사"],
  ID: ["나시고렝", "사테", "른당"],
  PH: ["아도보", "시니강"],
  IN: ["버터치킨", "탄두리", "비리야니"],
  MN: ["보즈", "호르호그"],
  UZ: ["플로프"],
  ES: ["파에야", "타파스", "하몽"],
  PT: ["바칼라우", "에그타르트"],
  FR: ["스테이크 프리트", "크레페", "푸아그라"],
  IT: ["파스타", "피자", "젤라토"],
  DE: ["학센", "소시지"],
  AT: ["슈니첼"],
  CH: ["퐁뒤"],
  GB: ["피시앤칩스", "선데이 로스트"],
  DK: ["스모브로"],
  HU: ["굴라시"],
  PL: ["피에로기"],
  GR: ["수블라키", "무사카", "그릭 샐러드"],
  TR: ["케밥", "되네르", "바클라바"],
  IL: ["후무스", "샥슈카"],
  MX: ["타코", "과카몰리"],
  US: ["버거", "스테이크", "바비큐"],
  CA: ["버거", "스테이크"],
};
/** 나라·지역 이름만 있는 종류는 도시 명물이 있으면 그것을 먼저 보여 준다. */
const NATIONAL: Record<string, string> = { korean: "KR", japanese: "JP", chinese: "CN", vietnamese: "VN", thai: "TH", spanish: "ES", italian: "IT" };
const LOCAL = /^(regional|local|traditional)$/;

/** 상세 안내가 있는 여행지는 나라 이름만 적혀 있다. */
const CC_OF: Record<string, string> = { Japan: "JP", Taiwan: "TW", China: "CN", Vietnam: "VN", Thailand: "TH", "South Korea": "KR", Korea: "KR" };

const toDishes = (names: string[]): Dish[] => names.map((name) => ({ name, ...(PHOTOS[name] ? { photo: PHOTOS[name] } : {}) }));

export function signatureDishes(r: Restaurant, city: string): Signature | null {
  const names = [r.name, r.name_ko, r.name_en].filter(Boolean).join(" ");
  const korean = KOREAN_BY_NAME.find(([re]) => re.test(names));
  if (korean) return { basis: "cuisine", dishes: toDishes(korean[1]) };
  const named = BY_NAME.find(([re]) => re.test(names));
  if (named) return { basis: "cuisine", dishes: toDishes(BY_CUISINE[named[1]]!) };

  const cc = findPlace(city)?.cc ?? CC_OF[DESTINATIONS.find((d) => d.cities.includes(city))?.country ?? ""];
  const local = BY_CITY.find(([re]) => re.test(`${city} ${cityKo(city)}`))?.[1];
  const kinds = (r.cuisine ?? "").toLowerCase().split(/[;,]/).map((c) => c.trim()).filter(Boolean);
  // "japanese;ramen" 처럼 섞여 있으면 구체적인 종류를 먼저 쓴다
  const specific = kinds.find((k) => BY_CUISINE[k] && !NATIONAL[k]);
  if (specific) return { basis: "cuisine", dishes: toDishes(BY_CUISINE[specific]!) };
  const national = kinds.find((k) => NATIONAL[k]);
  if (national && NATIONAL[national] !== cc)
    return { basis: "cuisine", dishes: toDishes(BY_CUISINE[national] ?? BY_COUNTRY[NATIONAL[national]!]!) };
  // 종류를 모르는 식당(예: "asian")에 지역 음식을 붙이지 않는다
  if (kinds.length > 0 && !national && !kinds.some((k) => LOCAL.test(k))) return null;
  if (local) return { basis: "city", dishes: toDishes(local) };
  return cc && BY_COUNTRY[cc] ? { basis: "country", dishes: toDishes(BY_COUNTRY[cc]) } : null;
}
