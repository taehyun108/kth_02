"use client";
import type { Itinerary, ItineraryDay, ItineraryItem } from "@/core/types/itinerary";
import type { VerifiedFact } from "@/core/types/verified-fact";
import type { LatLng } from "@/lib/format";
import { ConfidenceBadge } from "./ConfidenceBadge";
import { PlaceInfo } from "./PlaceInfo";
import {
  minutesLabel,
  weekdayKo,
  googleMapsLeg,
  googleMapsPlaceAt,
  naverBlogSearch,
  displayName,
  searchName,
  bookingSearch,
} from "@/lib/format";
import { hasKorean, kindFromName, translateLink } from "@/lib/korean";
import { dishPrice, rangeLabel } from "@/lib/price";
import { categoryLabels, foodReason, slotHint } from "@/lib/recommend";
import { signatureDishes, type Signature } from "@/lib/dishes";
import type { CurrencyInfo, Poi, Restaurant } from "@/core/types/domains";
import { cityKo, countryOf } from "@/catalog";

const MODE_KO: Record<string, string> = { walk: "도보", transit: "대중교통", car: "차량" };
const DAY_COLORS = ["#2563eb", "#db2777", "#059669", "#d97706", "#7c3aed", "#0891b2", "#dc2626"];

/** 일정 타임라인 (§8-1). 일자별 카드 + 항목별 신뢰도 배지 + 클릭 시 출처. */
export function Timeline({
  itinerary,
  onSelect,
}: {
  itinerary: Itinerary;
  onSelect: (f: VerifiedFact<unknown>, title: string) => void;
}) {
  const days = itinerary.days;
  const adults = itinerary.query.party.adults;
  const fx = itinerary.currency?.value ?? null;
  const cityCenter = new Map(itinerary.cities.map((c) => [c.name, c.center] as const));
  const lodgingByCity = new Map(itinerary.lodging.map((l) => [l.city, l.options] as const));
  return (
    <div className="space-y-4">
      {days.map((day, di) => (
        <div key={di} className="panel">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 rounded-t-lg bg-brand-soft px-4 py-3">
            <h3 className="font-bold text-brand">
              {di + 1}일차 {cityKo(day.city)}
              <span className="ml-2 text-sm font-normal text-muted">
                {day.date.slice(5).replace("-", ".")} ({weekdayKo(day.weekday)})
              </span>
            </h3>
            <span className="text-xs text-muted">
              활동 {minutesLabel(day.total_activity_minutes)} · 이동{" "}
              {minutesLabel(day.total_travel_minutes)} ({Math.round(day.travel_ratio * 100)}%)
            </span>
          </div>

          <ol className="divide-y divide-black/5 dark:divide-white/5">
            {day.items.length === 0 && (
              <li className="px-4 py-3 text-sm text-muted">
                검증된 일정 항목이 없습니다.
              </li>
            )}
            {day.items.map((item, ii) => (
              <Stop
                key={ii}
                item={item}
                prev={day.items[ii - 1]}
                day={day}
                fx={fx}
                countryCode={countryOf(day.city) ?? itinerary.country_code}
                onSelect={onSelect}
              />
            ))}
            {(() => {
              // 동선 마지막: 그날 방문지 중심(동선 중심) 근처 '실존' 호텔(OSM) 추천 + 요금검색
              const pts = day.items.map((it) => it.place.value?.location).filter((l): l is LatLng => !!l);
              const center = centroid(pts) ?? cityCenter.get(day.city);
              const checkin = day.date;
              const checkout = addDay(day.date);
              const searchHref = bookingSearch(day.city, checkin, checkout, adults, center);
              // 그날 동선 중심에 가까운 순으로 실존 호텔 상위 3곳
              const all = lodgingByCity.get(day.city) ?? [];
              const picks = center
                ? [...all]
                    .filter((h) => h.value)
                    .sort(
                      (a, b) =>
                        distM(a.value!.location, center) - distM(b.value!.location, center),
                    )
                    .slice(0, 3)
                : all.slice(0, 3);
              return (
                <li className="px-4 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium">🏨 숙소 (동선 근처 추천)</span>
                    <a
                      href={searchHref}
                      target="_blank"
                      rel="noreferrer"
                      className="shrink-0 rounded-full bg-black/5 px-2 py-0.5 text-[11px] opacity-70 hover:opacity-100 dark:bg-white/10"
                      title="이 동선 근처·리뷰 좋은 순 숙소 요금 검색"
                    >
                      전체 요금비교 ↗
                    </a>
                  </div>
                  {picks.length > 0 ? (
                    <ul className="mt-2 space-y-1.5">
                      {picks.map((h, hi) => {
                        const hv = h.value!;
                        const nm = displayName(hv) || hv.name;
                        const sname = searchName(hv) || hv.name;
                        return (
                          <li key={hi} className="flex items-center justify-between gap-2 text-sm">
                            <a
                              href={googleMapsPlaceAt(sname, hv.location)}
                              target="_blank"
                              rel="noreferrer"
                              className="min-w-0 truncate hover:underline"
                              title="구글지도에서 위치·리뷰 보기"
                            >
                              📍 {nm}
                              {hv.stars ? ` · ${"★".repeat(hv.stars)}` : ""}
                              {hv.kind === "hostel" ? " · 호스텔" : hv.kind === "guest_house" ? " · 게스트하우스" : ""}
                            </a>
                            <div className="flex shrink-0 items-center gap-2">
                              <a
                                href={naverBlogSearch(`${sname} ${day.city} 후기`)}
                                target="_blank"
                                rel="noreferrer"
                                className="text-xs opacity-60 hover:opacity-100"
                                title="네이버 후기"
                              >
                                후기
                              </a>
                              <a
                                href={bookingSearch(`${sname} ${day.city}`, checkin, checkout, adults)}
                                target="_blank"
                                rel="noreferrer"
                                className="text-xs opacity-60 hover:opacity-100"
                                title="이 숙소 요금 검색"
                              >
                                💰요금
                              </a>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <div className="mt-1 text-xs opacity-60">
                      가까운 숙소 정보를 불러오지 못했습니다. 전체 요금비교에서 찾아보세요.
                    </div>
                  )}
                  {picks.length > 0 && (
                    <div className="mt-1 text-xs text-muted">그날 동선에서 가까운 순서입니다. 요금과 평점은 링크에서 확인하세요.</div>
                  )}
                </li>
              );
            })()}
          </ol>

          {day.warnings.length > 0 && (
            <ul className="rounded-b-lg bg-amber-50 px-4 py-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
              {day.warnings.map((w, wi) => (
                <li key={wi}>⚠ {w}</li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** 일정 한 곳: 앞 장소에서 오는 길, 시각, 소개, 방문 정보, 확인한 출처. */
function Stop({
  item,
  prev,
  day,
  fx,
  countryCode,
  onSelect,
}: {
  item: ItineraryItem;
  prev: ItineraryItem | undefined;
  day: ItineraryDay;
  fx: CurrencyInfo | null;
  countryCode: string | undefined;
  onSelect: (f: VerifiedFact<unknown>, title: string) => void;
}) {
  const v = item.place.value;
  if (!v) return null;
  const poi = item.kind === "poi" ? (v as Poi) : null;
  const food = item.kind === "food" ? (v as Restaurant) : null;
  const leg = item.travel_from_prev;
  const from = prev?.place.value?.location;
  const free = prev && leg ? toMin(item.start) - toMin(prev.end) - leg.minutes : 0;
  const title = v.name_ko || v.name_en || v.name;
  const subtitle = [v.name_en, v.name].filter((n, i, all) => n && n !== title && all.indexOf(n) === i).join(" · ");
  const sname = searchName(v) || item.name;
  const hint = poi && slotHint(poi, item.start);
  // 한국어로 된 소개만 본문에 쓰고, 영어뿐이면 종류를 한국어로 적고 번역 링크를 단다
  const intro = hasKorean(poi?.description) ? poi.description : undefined;
  const kind = poi ? (poi.kind_ko ?? kindFromName(poi.name_en, poi.name)) : undefined;
  const menu = food && signatureDishes(food, day.city);
  const seen = [...new Set(item.place.sources.map((s) => s.name))].join(", ");
  const d = v.details ?? {};
  const english = [d.guide ?? (intro ? undefined : poi?.description), d.directions && `Getting there: ${d.directions}`].filter(Boolean).join("\n\n");
  return (
    <li className="px-4 py-4">
      {free >= 45 && (
        <p className="mb-3 rounded bg-brand-soft px-3 py-2 text-sm text-brand">
          자유 시간 {minutesLabel(free)}. 근처를 둘러보거나 카페에서 쉬어 가세요.
        </p>
      )}
      {leg && leg.minutes > 0 && (
        <p className="mb-2 text-sm text-muted">
          ↓ {MODE_KO[leg.mode] ?? leg.mode} 약 {minutesLabel(leg.minutes)}
          {leg.estimated ? " (거리로 추정)" : ""}
          {from && (
            <a
              href={googleMapsLeg(from, v.location, leg.mode)}
              target="_blank"
              rel="noreferrer"
              className="ml-2 text-brand underline"
            >
              길찾기
            </a>
          )}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <span className="tabular-nums text-muted">
          {item.start}~{item.end}
        </span>
        {food && <span className="text-muted">{item.start < "16:00" ? "점심" : "저녁"}</span>}
        {poi?.pick && (
          <span
            className={`rounded px-1.5 py-0.5 text-xs ${
              poi.pick === "hot" ? "bg-hot-soft text-hot" : "bg-brand-soft text-brand"
            }`}
          >
            {poi.pick === "hot" ? "요즘 뜨는 곳" : "전통 명소"}
          </span>
        )}
        {hint && <span className="text-xs text-brand">{hint}</span>}
      </div>
      <a
        href={googleMapsPlaceAt(sname, v.location)}
        target="_blank"
        rel="noreferrer"
        className="mt-0.5 block font-bold hover:underline"
        title="구글지도에서 보기(정확한 위치)"
      >
        {food ? "🍽 " : "📍 "}
        {title}
        {!hasKorean(title) && kind && <span className="ml-1.5 text-sm font-normal text-muted">{kind}</span>}
      </a>
      {subtitle && <p className="text-xs text-muted">{subtitle}</p>}

      {v.photo && (
        <figure className="mt-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- 위키미디어가 크기를 맞춰 주는 사진 */}
          <img
            src={v.photo.url}
            srcSet={`${thumb(v.photo.url, 500)} 500w, ${v.photo.url} 960w`}
            sizes="(min-width: 640px) 28rem, 90vw"
            alt={title}
            loading="lazy"
            decoding="async"
            className="aspect-[3/2] w-full rounded-lg bg-black/5 object-cover sm:max-w-md"
            onError={(e) => {
              // 큰 사진을 못 받으면 작은 사진으로 한 번 더 시도하고, 그래도 안 되면 자리를 비운다
              const img = e.currentTarget;
              if (!img.srcset) return img.parentElement?.setAttribute("hidden", "");
              img.removeAttribute("srcset");
              img.src = thumb(v.photo!.url, 330);
            }}
          />
          <figcaption className="mt-1 text-xs text-muted">
            <a href={v.photo.page} target="_blank" rel="noreferrer" className="underline">
              사진 {[v.photo.credit, v.photo.license].filter(Boolean).join(", ")}
            </a>
          </figcaption>
        </figure>
      )}

      {intro ? (
        <p className="mt-2 text-sm leading-relaxed">{intro}</p>
      ) : (
        poi && (kind || categoryLabels(poi).length > 0) && (
          <p className="mt-2 text-sm">
            {cityKo(day.city)}의 {kind ?? `${categoryLabels(poi).join("·")} 명소`}
          </p>
        )
      )}
      {v.facts && v.facts.length > 0 && (
        <p className="mt-1 text-sm">
          {v.facts.join(" · ")} <span className="text-xs text-muted">위키데이터</span>
        </p>
      )}
      {poi?.tip && <p className="mt-1 text-sm">💡 {poi.tip}</p>}
      {food && foodReason(food) && <p className="mt-2 text-sm">{foodReason(food)}</p>}
      {menu && <DishPhotos menu={menu} city={cityKo(day.city)} countryCode={countryCode} />}

      <PlaceInfo
        place={v}
        weekday={day.weekday}
        kind={item.kind}
        mapUrl={googleMapsPlaceAt(sname, v.location)}
        fx={fx}
        countryCode={countryCode}
        mealPrice={food && dishPrice(menu?.dishes[0]?.name, countryCode)}
      />

      {english && (
        <p className="mt-2 flex flex-wrap gap-x-3 text-sm">
          <a href={translateLink(english)} target="_blank" rel="noreferrer" className="text-brand underline">
            {d.directions ? "여행 안내와 가는 길" : "여행 안내"} 번역해서 보기
          </a>
          {d.guide_url && (
            <a href={d.guide_url} target="_blank" rel="noreferrer" className="text-muted underline">
              {d.guide_source ?? "Wikivoyage"} 원문
            </a>
          )}
        </p>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        <button onClick={() => onSelect(item.place, displayName(v))} title="출처·검증 보기" className="text-left">
          <ConfidenceBadge
            confidence={item.place.confidence}
            label={`${item.place.verification.agree_count}곳에서 확인`}
          />{" "}
          {seen}
        </button>
        <a
          href={naverBlogSearch(`${sname} ${cityKo(day.city)}`)}
          target="_blank"
          rel="noreferrer"
          className="underline"
        >
          네이버 후기 검색
        </a>
      </div>
    </li>
  );
}

/** 위키미디어 사진 주소를 정해진 다른 너비로 바꾼다. 원본이 작아 줄임 주소가 아닌 사진은 그대로 둔다. */
const thumb = (url: string, width: 330 | 500) => url.replace(/\/\d+px-(?=[^/]+$)/, `/${width}px-`);

const MENU_TITLE: Record<Signature["basis"], (city: string) => string> = {
  cuisine: () => "이런 식당의 대표 메뉴",
  city: (city) => `${city}에서 많이 찾는 음식`,
  country: () => "현지 대표 음식",
};

/** 대표 메뉴 사진. 식당 사진이 아니라 음식 예시임을 밝힌다. */
function DishPhotos({ menu, city, countryCode }: { menu: Signature; city: string; countryCode: string | undefined }) {
  return (
    <div className="mt-3">
      <p className="text-sm font-medium">{MENU_TITLE[menu.basis](city)}</p>
      <ul className="mt-1.5 grid grid-cols-3 gap-2 sm:max-w-md">
        {menu.dishes.map((d) => (
          <li key={d.name} className="min-w-0 text-sm">
            {d.photo && (
              // eslint-disable-next-line @next/next/no-img-element -- 위키미디어가 크기를 맞춰 주는 사진
              <img
                src={thumb(d.photo.url, 330)}
                alt=""
                loading="lazy"
                decoding="async"
                className="mb-1 aspect-square w-full rounded-lg bg-black/5 object-cover"
                onError={(e) => e.currentTarget.setAttribute("hidden", "")}
              />
            )}
            {d.name}
            {dishPrice(d.name, countryCode) && (
              <span className="block text-xs text-muted tabular-nums">{rangeLabel(dishPrice(d.name, countryCode)!).slice(2)}</span>
            )}
          </li>
        ))}
      </ul>
      <details className="mt-1 text-xs text-muted">
        <summary className="cursor-pointer">음식 예시 사진과 어림한 값이며 이 식당의 메뉴판이 아니에요 (사진 출처)</summary>
        <ul className="mt-1 space-y-0.5">
          {menu.dishes.map(
            (d) =>
              d.photo && (
                <li key={d.name}>
                  <a href={d.photo.page} target="_blank" rel="noreferrer" className="underline">
                    {d.name}: {[d.photo.credit, d.photo.license].filter(Boolean).join(", ")}
                  </a>
                </li>
              ),
          )}
        </ul>
      </details>
    </div>
  );
}

/** 방문지 좌표 평균(동선 중심). 없으면 null. */
function centroid(pts: LatLng[]): LatLng | null {
  if (pts.length === 0) return null;
  const s = pts.reduce((a, p) => ({ lat: a.lat + p.lat, lng: a.lng + p.lng }), { lat: 0, lng: 0 });
  return { lat: s.lat / pts.length, lng: s.lng / pts.length };
}

function addDay(date: string): string {
  return new Date(Date.parse(date) + 86_400_000).toISOString().slice(0, 10);
}

/** 근사 거리(제곱미터 비교용, 정렬 전용이라 하버사인 없이 충분). */
function distM(a: LatLng, b: LatLng): number {
  const dLat = a.lat - b.lat;
  const dLng = (a.lng - b.lng) * Math.cos((a.lat * Math.PI) / 180);
  return dLat * dLat + dLng * dLng;
}

export { DAY_COLORS };
