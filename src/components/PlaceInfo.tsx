import type { Poi, Restaurant } from "@/core/types/domains";
import { hoursLabel, koreanHours } from "@/lib/opening-hours";

/** 방문 정보: 그날 영업시간, 요금, 공식 사이트, 전화. 값마다 출처를 적고, 없는 값은 확인할 곳으로 잇는다. */
export function PlaceInfo({
  place,
  weekday,
  kind,
  mapUrl,
}: {
  place: Poi | Restaurant;
  weekday: number;
  kind: "poi" | "food";
  mapUrl: string;
}) {
  const d = place.details ?? {};
  const week = place.opening_hours?.length === 7 ? place.opening_hours : undefined;
  const other = d.hours_other ? hoursLabel(d.hours_other.week[weekday]) : "";
  const site = d.website;
  // 긴 영문 요금 안내는 첫 금액을 앞에 보이고 원문을 아래에 둔다
  const first = d.price && d.price.length > 12 ? /[€¥$£₩฿]\s?\d[\d.,]*\d|[€¥$£₩฿]\s?\d|\d[\d.,]*\s?€/.exec(d.price)?.[0] : undefined;
  const amount = first && first;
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
            {koreanHours(d.hours_raw)}
            <Src>{d.hours_source}</Src>
          </>
        ) : d.hours_note ? (
          d.hours_note
        ) : (
          <Elsewhere site={site} mapUrl={mapUrl} />
        )}
      </dd>
      {(kind === "poi" || d.price) && (
        <>
          <dt className="text-muted">{kind === "poi" ? "입장료" : "가격"}</dt>
          <dd>
            {d.price ? (
              <>
                {amount ?? d.price}
                {d.price === "유료" && site && (
                  <a href={site} target="_blank" rel="noreferrer" className="ml-1.5 text-brand underline">
                    금액 보기
                  </a>
                )}
                <Src>{d.price_source}</Src>
                {amount && <span className="block text-xs text-muted">{d.price}</span>}
              </>
            ) : (
              <Elsewhere site={site} mapUrl={mapUrl} />
            )}
          </dd>
        </>
      )}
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
