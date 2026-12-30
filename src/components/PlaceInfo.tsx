import type { CurrencyInfo, Poi, Restaurant } from "@/core/types/domains";
import { closedDaysKo, hoursLabel, koreanHours } from "@/lib/opening-hours";
import { hasKorean, translateLink } from "@/lib/korean";
import { ADMISSIONS_CHECKED_AT, knownAdmission } from "@/catalog/admissions";
import { currencyOf } from "@/lib/currency";
import { admissionGuess, admissionLabel, estimateLabel, hasNoTicket, koreanPrice, levelPrice, type Range } from "@/lib/price";

/** 방문 정보: 그날 영업시간, 요금, 공식 사이트, 전화. 값마다 출처를 적고, 없는 값은 확인할 곳으로 잇는다. */
export function PlaceInfo({
  place,
  weekday,
  kind,
  mapUrl,
  fx,
  countryCode,
  mealPrice,
}: {
  place: Poi | Restaurant;
  weekday: number;
  kind: "poi" | "food";
  mapUrl: string;
  fx: CurrencyInfo | null;
  countryCode: string | undefined;
  /** 대표 메뉴로 어림한 1인 식사값. */
  mealPrice: Range | null;
}) {
  const d = place.details ?? {};
  const week = place.opening_hours?.length === 7 ? place.opening_hours : undefined;
  const other = d.hours_other ? hoursLabel(d.hours_other.week[weekday]) : "";
  const site = d.website;
  const hoursKo = d.hours_raw ? koreanHours(d.hours_raw) : "";
  const closed = week ? week.flatMap((h, i) => (h === null ? [DAYS[i]!] : [])) : [];
  return (
    <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
      <dt className="text-muted">영업시간</dt>
      <dd>
        {week ? (
          <>
            <span className="tabular-nums">{hoursLabel(week[weekday])}</span>
            {closed.length > 0 && closed.length < 7 && <span className="text-muted"> ({closed.join("·")} 휴무)</span>}
            <Src>{[d.hours_source, d.hours_agree].filter(Boolean).join(", ")}</Src>
            {other && (
              <span className="block text-xs text-muted">
                {d.hours_other!.source}에는 {other}(으)로 적혀 있어요. 가기 전에 확인하세요.
              </span>
            )}
          </>
        ) : d.hours_raw ? (
          <>
            {hoursKo === d.hours_raw && /[a-z]{3,}/i.test(hoursKo) ? (
              <>
                {closedDaysKo(d.hours_raw) || "시기나 요일에 따라 달라요."} <Original text={d.hours_raw} />
              </>
            ) : (
              hoursKo
            )}
            <Src>{d.hours_source}</Src>
          </>
        ) : d.hours_note ? (
          d.hours_note
        ) : (
          <Elsewhere site={site} mapUrl={mapUrl} />
        )}
      </dd>
      <dt className="text-muted">{kind === "poi" ? "입장료" : "가격"}</dt>
      <dd>
        <Price place={place} kind={kind} site={site} mapUrl={mapUrl} fx={fx} cc={countryCode} meal={mealPrice} />
      </dd>
      {(site || d.phone) && (
        <>
          <dt className="text-muted">연락처</dt>
          <dd className="flex flex-wrap gap-x-3">
            {site && (
              <a href={site} target="_blank" rel="noreferrer" className="text-brand underline">
                공식 사이트
              </a>
            )}
            {d.phone && (
              <a href={`tel:${d.phone.split(/[;,]/)[0]!.replace(/[^\d+]/g, "")}`} className="tabular-nums underline">
                {d.phone.split(/[;,]/)[0]}
              </a>
            )}
          </dd>
        </>
      )}
    </dl>
  );
}

/** 자료에 적힌 금액, 없으면 어림값(추정이라고 적는다), 그것도 어려우면 확인할 곳. */
function Price({
  place,
  kind,
  site,
  mapUrl,
  fx,
  cc,
  meal,
}: {
  place: Poi | Restaurant;
  kind: "poi" | "food";
  site: string | undefined;
  mapUrl: string;
  fx: CurrencyInfo | null;
  cc: string | undefined;
  meal: Range | null;
}) {
  const d = place.details ?? {};
  const poi = kind === "poi" ? (place as Poi) : null;
  const known = poi ? knownAdmission(poi, cc) : null;
  if (known) {
    const { amount, krw } = admissionLabel(known, cc!, fx);
    return (
      <>
        <span className="tabular-nums">{amount}</span>
        {krw && <span className="text-muted tabular-nums"> ({krw})</span>}
        {known.note && <span className="block text-xs text-muted">{known.note}</span>}
        <span className="block text-xs text-muted">
          {known.amount > 0 && "어른 1인, "}
          <a href={known.source.url} target="_blank" rel="noreferrer" className="text-brand underline">
            {known.source.name}
          </a>{" "}
          ({ADMISSIONS_CHECKED_AT.slice(0, 7).replace("-", "년 ")}월 확인)
        </span>
      </>
    );
  }
  const listed = d.price && d.price !== "유료" ? koreanPrice(d.price, fx, currencyOf(cc) ?? undefined) : null;
  if (listed && (listed.amount || listed.notes.length > 0)) {
    return (
      <>
        {listed.amount && <span className="tabular-nums">{listed.amount}</span>}
        {listed.krw && <span className="text-muted tabular-nums"> ({listed.krw})</span>}
        <Src>{d.price_source}</Src>
        {listed.notes.length > 0 && <span className="block text-xs text-muted">{listed.notes.join(", ")}</span>}
        {listed.partial && d.price && !hasKorean(d.price) && (
          <span className="block text-xs">
            <Original text={d.price} />
          </span>
        )}
      </>
    );
  }
  if (poi && d.price !== "유료" && hasNoTicket(poi)) return <>입장료 없음</>;
  const guess = poi ? admissionGuess(poi, cc) : null;
  const range: Range | null = poi ? (guess ? [guess, guess] : null) : (levelPrice(place as Restaurant, cc) ?? meal);
  if (!range) {
    return (
      <>
        {d.price === "유료" ? "유료, " : poi ? "요금을 찾지 못했어요. " : ""}
        <Elsewhere site={site} mapUrl={mapUrl} />
      </>
    );
  }
  const est = estimateLabel(range, fx);
  return (
    <>
      <span className="tabular-nums">
        {poi ? "추정 " : "1인 "}
        {est.main}
        {est.krw && <span className="text-muted"> ({est.krw})</span>}
      </span>
      <span className="block text-xs text-muted">
        {poi ? "실제 요금을 찾지 못해 시설 종류와" : "음식 종류와"} 나라 물가로 어림한 값이에요.{" "}
        <a href={site ?? mapUrl} target="_blank" rel="noreferrer" className="text-brand underline">
          {poi ? "실제 요금 확인" : "실제 메뉴판 확인"}
        </a>
      </span>
    </>
  );
}

function Original({ text }: { text: string }) {
  return (
    <a href={translateLink(text)} target="_blank" rel="noreferrer" className="text-brand underline">
      자세한 안내 번역해서 보기
    </a>
  );
}

/** 우리 자료에 없는 값은 바로 확인할 수 있는 곳으로 잇는다. */
function Elsewhere({ site, mapUrl }: { site: string | undefined; mapUrl: string }) {
  return (
    <a href={site ?? mapUrl} target="_blank" rel="noreferrer" className="text-brand underline">
      {site ? "공식 사이트에서 확인" : "구글지도에서 확인"}
    </a>
  );
}

const DAYS = ["일", "월", "화", "수", "목", "금", "토"];

function Src({ children }: { children: React.ReactNode }) {
  return children ? <span className="ml-1.5 text-xs text-muted">{children}</span> : null;
}
