"use client";
import { cityKo } from "@/catalog";
import type { Itinerary } from "@/core/types/itinerary";
import { conceptThemes } from "@/agents/poi-select";

/**
 * 여행 컨셉 설명 카드 — 사용자가 입력한 컨셉과, 그에 맞춰 강조된 테마를 보여준다.
 * 일정이 어떤 기준으로 구성됐는지 설명(§ 컨셉 설명 요청).
 */
export function ConceptSummary({ itinerary }: { itinerary: Itinerary }) {
  const { query } = itinerary;
  const themes = conceptThemes(query.concept, query.style);
  const cities = itinerary.cities.map((c) => cityKo(c.name)).join(" · ") || query.destinations.map(cityKo).join(" · ");
  const heads = query.party.adults + query.party.children;

  return (
    <div className="panel p-4">
      <h3 className="font-semibold">이 여행의 컨셉</h3>
      {query.concept ? (
        <p className="mt-1 text-sm italic opacity-90">“{query.concept}”</p>
      ) : (
        <p className="mt-1 text-sm opacity-70">원하는 분위기를 적지 않아 유명 명소 위주로 구성했습니다.</p>
      )}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {themes.map((t) => (
          <span key={t} className="rounded-full bg-brand-soft px-2 py-0.5 text-xs text-brand">
            #{t}
          </span>
        ))}
      </div>
      <p className="mt-2 text-xs opacity-70">
        {cities} · {query.start_date}~{query.end_date} · {heads}명
        {query.budget_krw ? ` · 예산 ${query.budget_krw.toLocaleString("ko-KR")}원` : ""}. 담은 곳을 먼저 넣고 남는
        시간은 위 테마에 맞는 장소로 채웠습니다.
      </p>
    </div>
  );
}
