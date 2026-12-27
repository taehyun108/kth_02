"use client";
import { PLACES_CHECKED_AT, type Place } from "@/catalog";
import { Chip } from "@/components/HotspotLinks";
import { googleFlights, instagramTag, krw, minutesLabel, naverSearch } from "@/lib/format";
import { Ext } from "./DestinationDetail";

const shortName = (p: Place) => p.ko.replace(/\(.*\)/, "");

/** 목록 여행지 안내. 명소는 일정을 만들 때 자동으로 찾고, 여기서는 소개·검색·가는 방법을 보여준다. */
export function PlaceDetail({ place, origin, startDate }: { place: Place; origin: string; startDate: string }) {
  const name = shortName(place);
  return (
    <div className="space-y-8">
      <div className="panel p-4 sm:p-6">
        <p className="text-sm text-muted">{place.area}</p>
        <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{place.ko}</h2>
        <p className="mt-1.5">{place.intro}</p>
        <p className="mt-3 text-sm text-muted">
          일정을 만들면 {name}의 명소와 식당을 자동으로 찾아 날짜별로 넣습니다. 아래에서 미리 둘러보세요.
        </p>
        <div className="mt-4 space-y-3 text-sm">
          <Links label="전통 명소" items={[["명소", `${name} 가볼만한곳`], ["문화유산", `${name} 문화유산`], ["전통시장", `${name} 전통시장`]]} />
          <div>
            <Links label="요즘 뜨는 곳" items={[["핫플", `${name} 핫플`], ["새로 생긴 곳", `${name} 신상 카페`], ["맛집", `${name} 맛집`]]}>
              <Chip href={instagramTag(`${name}여행`)} label="인스타 사진" />
            </Links>
          </div>
        </div>
      </div>
      <PlaceAccess place={place} origin={origin} startDate={startDate} />
    </div>
  );
}

function Links({ label, items, children }: { label: string; items: [string, string][]; children?: React.ReactNode }) {
  return (
    <div>
      <p className="font-semibold">{label}</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {items.map(([l, q]) => (
          <Chip key={l} href={naverSearch(q)} label={l} />
        ))}
        {children}
      </div>
    </div>
  );
}

export function PlaceAccess({ place, origin, startDate }: { place: Place; origin: string; startDate: string }) {
  const { air, ktx } = place;
  const name = shortName(place);
  const domestic = place.cc === "KR";
  return (
    <section>
      <h3 className="text-xl font-bold">가는 방법</h3>
      <div className="panel mt-3 divide-y divide-line">
        {ktx && (
          <div className="p-4">
            <p className="text-sm text-muted">KTX·SRT 정차역</p>
            <p className="mt-1 font-semibold">{ktx.replaceAll("·", ", ")}</p>
            <p className="mt-1 flex flex-wrap gap-x-4 text-sm">
              <Ext href="https://www.letskorail.com/">코레일에서 시각·요금 조회</Ext>
              <Ext href="https://ko.wikipedia.org/wiki/한국고속철도">출처: 위키백과</Ext>
            </p>
          </div>
        )}
        {air && (
          <div className="p-4">
            <p className="text-sm text-muted">비행기 ({air.iata})</p>
            <p className="mt-1 font-semibold">
              {air.from.join(", ")}에서 직항
              {air.minutes && `, ${minutesLabel(air.minutes)}${air.from.length > 1 ? " (인천 기준)" : ""}`}
            </p>
            {air.note && <p className="mt-0.5 text-sm text-hot">{air.note}</p>}
            {air.fare_krw && (
              <>
                <p className="mt-1 text-sm">
                  평소 왕복 1인 <b className="tabular-nums">{krw(air.fare_krw)}</b> 안팎
                </p>
                <p className="mt-1 text-xs text-muted">
                  구글 항공권이 {PLACES_CHECKED_AT}에 보여준 인천 출발 직항의 평소 요금입니다. 날짜에 따라 크게 달라집니다.
                </p>
              </>
            )}
            <p className="mt-1 flex flex-wrap gap-x-4 text-sm">
              <Ext href={googleFlights(origin, air.iata, startDate)}>내 출발일 항공권 조회</Ext>
              <Ext href="https://en.wikipedia.org/wiki/Incheon_International_Airport#Airlines_and_destinations">취항지 출처: 위키백과</Ext>
            </p>
          </div>
        )}
        <div className="p-4">
          <p className="text-sm text-muted">{domestic ? "버스·자동차" : "공항에서 시내까지"}</p>
          <p className="mt-1 flex flex-wrap gap-x-4 text-sm">
            {domestic ? (
              <>
                <Ext href="https://www.kobus.co.kr/">고속버스 조회</Ext>
                <Ext href="https://txbus.t-money.co.kr/">시외버스 조회</Ext>
                <Ext href={naverSearch(`${name} 가는 법`)}>가는 법 검색</Ext>
              </>
            ) : (
              <Ext href={naverSearch(`${name} 공항에서 시내 가는 법`)}>교통편과 요금 검색</Ext>
            )}
          </p>
        </div>
      </div>
    </section>
  );
}
