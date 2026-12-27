"use client";
import type { VerifiedFact } from "@/core/types/verified-fact";
import type { WeatherDay } from "@/core/types/domains";
import { ConfidenceBadge } from "./ConfidenceBadge";

/** 날씨 스트립 (§8-5). 일자별 기온·강수확률 + 예보/과거 평균 라벨. */
export function WeatherStrip({
  weather,
  onSelect,
}: {
  weather: VerifiedFact<WeatherDay>[];
  onSelect: (f: VerifiedFact<WeatherDay>, title: string) => void;
}) {
  if (weather.length === 0) return null;
  const hasClimatology = weather.some((f) => f.value?.kind === "climatology");
  return (
    <div>
      <div className="flex gap-2 overflow-x-auto pb-2">
        {weather.map((f, i) => {
          const w = f.value;
          return (
            <button
              key={i}
              onClick={() => onSelect(f, `날씨 ${w?.date ?? ""}`)}
              className="min-w-28 shrink-0 rounded-lg border border-black/10 p-3 text-left text-sm hover:bg-black/5 dark:border-white/10 dark:hover:bg-white/5"
            >
              <div className="flex items-center justify-between">
                <span className="font-medium">{w?.date?.slice(5) ?? "?"}</span>
                <ConfidenceBadge confidence={f.confidence} />
              </div>
              {w ? (
                <>
                  <div className="mt-1 text-lg">
                    {Math.round(w.temp_max_c)}° / {Math.round(w.temp_min_c)}°
                  </div>
                  <div className="text-xs opacity-70">
                    {w.kind === "forecast"
                      ? `예보 · 강수 ${w.precipitation_probability ?? "-"}%`
                      : `예보 아님 · ${w.climatology_years ? `과거 ${w.climatology_years}년 평균` : "과거 평균"}`}
                  </div>
                </>
              ) : (
                <div className="mt-1 text-xs opacity-60">확인 필요</div>
              )}
            </button>
          );
        })}
      </div>
      {hasClimatology && (
        <p className="text-xs opacity-70">
          예보는 오늘부터 최대 16일까지만 제공됩니다. ‘예보 아님’으로 표시된 날짜는 예보가 아니라
          같은 시기의 지난 기온을 평균한 값입니다.
        </p>
      )}
    </div>
  );
}
