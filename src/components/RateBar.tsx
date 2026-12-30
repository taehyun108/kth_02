"use client";
import { useCallback, useEffect, useState } from "react";
import type { CurrencyInfo } from "@/core/types/domains";
import type { Itinerary } from "@/core/types/itinerary";
import type { VerifiedFact } from "@/core/types/verified-fact";
import { kst, rateText, unitOf } from "@/lib/currency";
import { neededCodes, ratesOf } from "@/lib/rates";

const STALE_MS = 10 * 60_000;

/** 지금 환율. 오래된 일정을 열거나 환율이 빠져 있으면 스스로 다시 조회해 원화 금액을 고친다. */
export function RateBar({
  itinerary,
  onSelect,
  onRates,
}: {
  itinerary: Itinerary;
  onSelect: (f: VerifiedFact<unknown>, title: string) => void;
  onRates: (fresh: VerifiedFact<CurrencyInfo>[]) => void;
}) {
  const need = neededCodes(itinerary);
  const rates = ratesOf(itinerary);
  const missing = need.filter((c) => !rates.some((f) => f.value!.code === c));
  const [state, setState] = useState<"idle" | "pending" | "error">("idle");

  const refresh = async () => {
    setState("pending");
    try {
      const res = await fetch(`/api/rates?${new URLSearchParams(need.map((c) => ["code", c]))}`);
      if (!res.ok) throw new Error();
      onRates(((await res.json()) as { rates: VerifiedFact<CurrencyInfo>[] }).rates);
      setState("idle");
    } catch {
      setState("error");
    }
  };
  const oldest = Math.min(...rates.map((f) => Date.parse(f.verification.checked_at)));
  const stale = need.length > 0 && (missing.length > 0 || Date.now() - oldest > STALE_MS);
  const first = useCallback(() => {
    if (stale) void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 화면을 열 때 한 번만 확인한다
  }, []);
  useEffect(first, [first]);

  if (need.length === 0) return null;
  return (
    <div className="panel p-4 text-sm" aria-live="polite">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <b>현재 환율</b>
        {rates.map((f) => (
          <button key={f.value!.code} type="button" onClick={() => onSelect(f, "환율")} className="text-base font-bold tabular-nums text-brand underline underline-offset-4">
            {rateText(f.value!)}
          </button>
        ))}
        <button type="button" disabled={state === "pending"} onClick={() => void refresh()} className="ml-auto min-h-10 rounded-md border border-line px-3 disabled:opacity-60">
          {state === "pending" ? "조회 중" : "다시 조회"}
        </button>
      </div>
      {rates.length > 0 && (
        <p className="mt-1 text-xs text-muted">
          한국 시간 {kst(new Date(oldest).toISOString())} 조회, 출처 {[...new Set(rates.flatMap((f) => f.sources.map((s) => s.name)))].join(", ")}. 하루 한 번쯤
          바뀌는 기준 환율이라 카드 결제나 환전 금액과는 조금 다릅니다.
        </p>
      )}
      {state !== "pending" && (state === "error" || missing.length > 0) && (
        <p className="mt-1 text-xs text-hot">
          {rates.length > 0 && missing.length === 0
            ? "새 환율을 불러오지 못해 위 시각의 환율을 그대로 씁니다."
            : `${missing.map((c) => unitOf(c).trim()).join(", ")} 환율을 불러오지 못해 원화 금액을 적지 않았습니다.`}
        </p>
      )}
    </div>
  );
}
