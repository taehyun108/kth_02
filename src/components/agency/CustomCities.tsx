"use client";

/** 카탈로그에 없는 도시를 직접 적는 칸. */
export function CustomCities({
  country,
  cities,
  onChange,
}: {
  country: string;
  cities: string[];
  onChange: (next: { country: string; cities: string[] }) => void;
}) {
  const setCity = (i: number, v: string) => onChange({ country, cities: cities.map((c, k) => (k === i ? v : c)) });
  return (
    <section className="panel space-y-4 p-4 sm:p-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">어느 도시로 갈까요?</h2>
        <p className="mt-1 text-sm text-muted">
          해외 도시는 영문으로 적으면 정확하게 찾습니다. 명소는 자동으로 추천하고, 요즘 뜨는 곳은 최신 검색 결과로 이어 드립니다.
        </p>
      </div>
      <label className="block text-sm">
        <span className="text-muted">국가</span>
        <input
          className="input mt-1"
          placeholder="예) Portugal"
          value={country}
          onChange={(e) => onChange({ country: e.target.value, cities })}
        />
      </label>
      <div className="space-y-2">
        <p className="text-sm text-muted">방문 도시 (순서대로)</p>
        {cities.map((c, i) => (
          <div key={i} className="flex gap-2">
            <input
              className="input"
              aria-label={`도시 ${i + 1}`}
              placeholder={i === 0 ? "예) Lisbon" : "다음 도시"}
              value={c}
              onChange={(e) => setCity(i, e.target.value)}
            />
            {cities.length > 1 && (
              <button
                type="button"
                className="h-11 shrink-0 rounded-md border border-line px-3 text-sm"
                onClick={() => onChange({ country, cities: cities.filter((_, k) => k !== i) })}
              >
                삭제
              </button>
            )}
          </div>
        ))}
        {cities.length < 6 && (
          <button
            type="button"
            className="min-h-11 text-sm font-semibold text-brand"
            onClick={() => onChange({ country, cities: [...cities, ""] })}
          >
            + 도시 추가
          </button>
        )}
      </div>
    </section>
  );
}
