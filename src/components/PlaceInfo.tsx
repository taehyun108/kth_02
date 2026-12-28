import type { Poi, Restaurant } from "@/core/types/domains";
import { hoursLabel } from "@/lib/opening-hours";

/** 방문 정보: 그날 영업시간, 요금, 공식 사이트, 전화. 값마다 출처를 적고 없는 값은 없다고 적는다. */
export function PlaceInfo({ place, weekday, kind }: { place: Poi | Restaurant; weekday: number; kind: "poi" | "food" }) {
  const d = place.details ?? {};
  const week = place.opening_hours?.length === 7 ? place.opening_hours : undefined;
  const other = d.hours_other ? hoursLabel(d.hours_other.week[weekday]) : "";
  const site = d.website;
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
            {d.hours_raw}
            <Src>{d.hours_source}</Src>
          </>
        ) : (
          <span className="text-muted">{site ? "공식 사이트에서 확인하세요" : "확인된 정보 없음"}</span>
        )}
      </dd>
      {(kind === "poi" || d.price) && (
        <>
          <dt className="text-muted">{kind === "poi" ? "입장료" : "가격"}</dt>
          <dd>
            {d.price ? (
              <>
                {d.price}
                <Src>{d.price_source}</Src>
              </>
            ) : (
              <span className="text-muted">{site ? "공식 사이트에서 확인하세요" : "확인된 정보 없음"}</span>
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

const DAYS = ["일", "월", "화", "수", "목", "금", "토"];

function Src({ children }: { children: React.ReactNode }) {
  return children ? <span className="ml-1.5 text-xs text-muted">{children}</span> : null;
}
