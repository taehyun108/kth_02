"use client";
import { cityKo } from "@/catalog";
import type { Hotel } from "@/core/types/domains";
import type { Itinerary } from "@/core/types/itinerary";
import { approxLocal, roundWon } from "@/lib/currency";
import { agodaSearch, bookingSearch, googleHotels, googleMapsPlaceAt, krw, naverBlogSearch, searchName, tripComSearch, type LatLng } from "@/lib/format";
import { haversineMeters } from "@/lib/geo";
import { HOTEL_CLASS_KO, HOTEL_CLASSES, hotelClass, isCapsule } from "@/lib/lodging";
import { cityStays, type Stay } from "@/lib/stays";
import { rateFor } from "@/lib/rates";

/**
 * 추천 숙소: 지도에 실제로 있는 숙소를 방문지와 가까운 순으로. 요금과 평점은 확인한 자료가 없어 적지 않고,
 * 묵는 날짜를 채운 예약 사이트로 잇는다. limit 를 주면 도시마다 등급별 한 곳씩 줄여 보인다.
 */
export function LodgingPicks({ itinerary, limit, onMore }: { itinerary: Itinerary; limit?: number; onMore?: () => void }) {
  const stays = cityStays(itinerary);
  if (stays.length === 0) return null;
  const { adults, children } = itinerary.query.party;
  const line = itinerary.budget.lines.find((l) => l.category === "lodging")?.amount_krw.value ?? 0;
  const perNight = line / Math.max(1, itinerary.days.length - 1);
  return (
    <section className="panel p-4">
      <h3 className="font-bold">추천 숙소</h3>
      <p className="mt-1 text-sm text-muted">방문지와 가까운 곳으로 골랐습니다. 요금과 후기 점수는 날짜마다 달라 예약 사이트에서 확인하세요.</p>
      {stays.map((s) => {
        const all = itinerary.lodging.find((l) => l.city === s.city)?.options.flatMap((o) => o.value ?? []) ?? [];
        const firsts = HOTEL_CLASSES.flatMap((c) => all.filter((h) => hotelClass(h) === c).slice(0, 1));
        const list = limit ? [...firsts, ...all.filter((h) => !firsts.includes(h))].slice(0, limit) : all;
        const fx = rateFor(itinerary, s.city);
        return (
          <div key={s.checkin} className="mt-4">
            <p className="text-sm font-semibold">
              {cityKo(s.city)}{" "}
              <span className="font-normal text-muted">
                {s.checkin.slice(5).replace("-", ".")}~{s.checkout.slice(5).replace("-", ".")}, {s.nights}박
              </span>
            </p>
            {list.length > 0 ? (
              <ul className="mt-2 divide-y divide-line rounded-md border border-line">
                {list.map((h) => (
                  <HotelRow key={`${h.name}${h.location.lat}`} hotel={h} stay={s} adults={adults} />
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-muted">지도에서 숙소를 불러오지 못했습니다. 아래에서 날짜를 채워 둔 검색으로 찾아보세요.</p>
            )}
            {!limit && perNight > 0 && (
              <p className="mt-2 text-xs text-muted">
                예산에는 1박에 {fx ? `${approxLocal(perNight, fx)} (약 ${krw(roundWon(perNight))})` : `약 ${krw(roundWon(perNight))}`}, {adults + children}명으로 어림해 넣었습니다.
              </p>
            )}
            {(!limit || list.length === 0) && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Chip href={bookingSearch(s.city, s.checkin, s.checkout, adults, s.center)} label="부킹닷컴 후기 좋은 순" />
                <Chip href={tripComSearch(s.city, s.checkin, s.checkout)} label="트립닷컴" />
                <Chip href={agodaSearch(s.city)} label="아고다" />
                <Chip href={googleHotels(s.city, s.checkin)} label="구글 호텔" />
              </div>
            )}
          </div>
        );
      })}
      {onMore && (
        <button type="button" onClick={onMore} className="mt-3 min-h-11 w-full rounded-md border border-brand px-4 font-bold text-brand">
          숙소 더 보기
        </button>
      )}
    </section>
  );
}

const KIND_KO = { hostel: "호스텔", guest_house: "게스트하우스", hotel: "호텔" } as const;

function HotelRow({ hotel: h, stay, adults }: { hotel: Hotel; stay: Stay; adults: number }) {
  const title = h.name_ko || h.name_en || h.name;
  const q = searchName(h);
  const km = averageKm(h.location, stay.visits);
  return (
    <li className="p-3">
      <p className="font-semibold">{title}</p>
      {h.name !== title && <p className="text-xs text-muted">{h.name}</p>}
      <p className="mt-0.5 text-sm text-muted">
        {[HOTEL_CLASS_KO[hotelClass(h)], isCapsule(h) ? "캡슐호텔" : h.stars ? `지도에 ${h.stars}성급으로 등록` : KIND_KO[h.kind ?? "hotel"], km !== null && `방문지까지 평균 ${km.toFixed(1)}km`]
          .filter((x, i, all) => x && all.indexOf(x) === i)
          .join(" · ")}
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Chip href={bookingSearch(`${q} ${stay.city}`, stay.checkin, stay.checkout, adults)} label="이 날짜 요금 보기" strong />
        <Chip href={googleMapsPlaceAt(q, h.location)} label="위치·평점" />
        <Chip href={naverBlogSearch(`${q} ${cityKo(stay.city)} 후기`)} label="네이버 후기" />
        {h.website && <Chip href={h.website} label="공식 사이트" />}
      </div>
    </li>
  );
}

function averageKm(at: LatLng, visits: LatLng[]): number | null {
  return visits.length > 0 ? visits.reduce((n, v) => n + haversineMeters(at, v), 0) / visits.length / 1000 : null;
}

function Chip({ href, label, strong = false }: { href: string; label: string; strong?: boolean }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={`inline-flex min-h-9 items-center rounded-full border px-3 text-xs ${strong ? "border-brand font-semibold text-brand" : "border-line"}`}
    >
      {label}
    </a>
  );
}
