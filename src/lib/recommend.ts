import type { Poi, Restaurant } from "@/core/types/domains";
import { BUCKET_LABEL, type Bucket } from "@/agents/poi-select";

/**
 * 추천 사유·메뉴를 '실제 태그'에서 도출한다(지어내지 않음, §0).
 * POI: 카테고리 + 감수성(시간대) + 교차검증 여부.
 * 식당: OSM cuisine 태그 → 대표 요리(요리 종류) + 가격대.
 */

const PRICE_LABEL: Record<number, string> = {
  1: "저렴한 가격대",
  2: "중간 가격대",
  3: "다소 높은 가격대",
  4: "고급",
};

/** OSM cuisine 값 → 한국어 대표 요리(그 요리 종류의 통상 메뉴). */
const CUISINE_DISH: Record<string, string> = {
  ramen: "라멘",
  sushi: "스시·사시미",
  udon: "우동",
  soba: "소바",
  yakiniku: "야키니쿠(고기구이)",
  yakitori: "야키토리(닭꼬치)",
  tempura: "덴푸라(튀김)",
  tonkatsu: "돈카츠",
  japanese: "일식",
  izakaya: "이자카야 안주",
  okonomiyaki: "오코노미야키",
  takoyaki: "타코야키",
  curry: "카레",
  donburi: "덮밥(돈부리)",
  chinese: "중식",
  korean: "한식",
  italian: "파스타·피자",
  pizza: "피자",
  french: "프렌치",
  seafood: "해산물",
  steak: "스테이크",
  burger: "버거",
  thai: "태국음식",
  indian: "인도음식",
  vietnamese: "베트남음식",
  noodle: "면요리",
  barbecue: "바비큐",
  regional: "현지 향토요리",
  asian: "아시안",
};

/** cuisine 태그(';'로 다중 가능) → 대표 요리 문자열. 없으면 "". */
export function cuisineDishes(cuisine?: string): string {
  if (!cuisine) return "";
  const parts = cuisine
    .split(/[;,]/)
    .map((c) => CUISINE_DISH[c.trim().toLowerCase()])
    .filter((v): v is string => !!v);
  return [...new Set(parts)].slice(0, 3).join(", ");
}

/** 식당 한 줄 소개: 요리 종류와 가격대. */
export function foodReason(r: Restaurant): string {
  const dishes = cuisineDishes(r.cuisine);
  return [dishes, r.price_level ? PRICE_LABEL[r.price_level] : ""].filter(Boolean).join(" · ");
}

/** 장소 종류 표시(역사·전망 등). */
export function categoryLabels(p: Poi): string[] {
  return (p.categories ?? []).map((c) => BUCKET_LABEL[c as Bucket]).filter(Boolean).slice(0, 2);
}

/** 실제로 잡힌 시각에 맞는 안내만 준다. 낮에 넣고 야경을 권하는 일이 없게 한다. */
export function slotHint(p: Poi, start: string): string | null {
  if (p.all_day) return "종일 코스";
  if (p.time_pref === "evening") return start >= "16:30" ? "야경 시간에 맞췄어요" : null;
  if (p.time_pref === "morning") return start < "11:00" ? "붐비기 전 오전에 넣었어요" : null;
  return null;
}
