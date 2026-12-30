import type { Hotel } from "@/core/types/domains";

export const HOTEL_CLASSES = ["high", "standard", "value"] as const;
export type HotelClass = (typeof HOTEL_CLASSES)[number];
export const HOTEL_CLASS_KO: Record<HotelClass, string> = { high: "고급", standard: "일반 호텔", value: "실속" };

/** 캡슐호텔. 지도에 5성급으로 잘못 적힌 곳이 있어 성급을 쓰지 않는다. */
export const isCapsule = (h: Pick<Hotel, "name" | "name_en">) => /capsule|カプセル|캡슐|first cabin|ファーストキャビン/i.test(`${h.name} ${h.name_en ?? ""}`);

/** 지도에 적힌 성급과 유형으로만 나눈다. 성급이 없는 호텔은 일반으로 둔다. */
export function hotelClass(h: Pick<Hotel, "name" | "name_en" | "stars" | "kind">): HotelClass {
  if (h.kind === "hostel" || h.kind === "guest_house" || isCapsule(h)) return "value";
  return h.stars && h.stars >= 4 ? "high" : h.stars && h.stars <= 2 ? "value" : "standard";
}
