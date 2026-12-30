"use client";
import type { BudgetEstimate } from "@/core/types/itinerary";
import type { CurrencyInfo } from "@/core/types/domains";
import type { VerifiedFact } from "@/core/types/verified-fact";
import { ConfidenceBadge } from "./ConfidenceBadge";
import { krw } from "@/lib/format";
import { approxLocal, kst, rateText, roundWon } from "@/lib/currency";

const CATEGORY_LABEL: Record<string, string> = {
  flight: "항공",
  intercity: "도시간 이동",
  lodging: "숙박",
  food: "식사",
  admission: "입장료",
  local_transport: "현지 교통",
};

/** 예산 대시보드 (§8-4). 검증(입장료)·추정(가정) 항목을 신뢰도로 구분해 표기. */
export function BudgetBreakdown({
  budget,
  onSelect,
}: {
  budget: BudgetEstimate;
  onSelect: (f: VerifiedFact<unknown>, title: string) => void;
}) {
  const c = budget.currency?.value ?? null;

  return (
    <div className="panel p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-semibold">예산</h3>
        {budget.currency && (
          <button onClick={() => onSelect(budget.currency!, "환율")} className="text-xs underline opacity-70">
            환율 출처
          </button>
        )}
      </div>

      {/* 예산 대비 상태 배너 */}
      {budget.budget_krw !== undefined && budget.lines.length > 0 && (
        <div
          className={`mb-3 rounded-lg p-3 text-sm ${
            budget.over_budget
              ? "bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-300"
              : "bg-green-50 text-green-800 dark:bg-green-950/40 dark:text-green-300"
          }`}
        >
          {budget.over_budget ? (
            <>
              🔴 <b>예산 부족</b> · 예산 {krw(budget.budget_krw)} 대비{" "}
              <b>{krw(budget.shortfall_krw)} 초과</b> (총 {krw(budget.total_krw)})
              {budget.tier === "budget" && " — 이미 최소비용으로 구성했으나 초과합니다."}
            </>
          ) : (
            <>
              🟢 <b>예산 내</b> · 예산 {krw(budget.budget_krw)} 중 {krw(budget.total_krw)} 사용
              (여유 {krw(budget.budget_krw - budget.total_krw)})
              {budget.tier === "budget" && " · 최소비용 구성"}
            </>
          )}
        </div>
      )}

      {budget.lines.length === 0 ? (
        <p className="text-sm opacity-60">{budget.note}</p>
      ) : (
        <>
          <table className="w-full text-sm">
            <tbody>
              {budget.lines.map((line, i) => (
                <tr key={i} className="border-b border-black/5 last:border-0 dark:border-white/5">
                  <td className="py-2">{line.category === "flight" || line.label.startsWith("입장료 예상") ? line.label : (CATEGORY_LABEL[line.category] ?? line.category)}</td>
                  <td className="py-2 text-right tabular-nums whitespace-nowrap">
                    {/* 항공료는 한국에서 원화로 낸다 */}
                    <Amount value={line.amount_krw.value ?? 0} fx={line.category === "flight" ? null : c} />
                  </td>
                  <td className="py-2 pl-2 text-right whitespace-nowrap">
                    <button onClick={() => onSelect(line.amount_krw, line.label)}>
                      {line.amount_krw.confidence === "low" ? (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                          추정
                        </span>
                      ) : (
                        <ConfidenceBadge confidence={line.amount_krw.confidence} />
                      )}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-black/20 font-semibold dark:border-white/20">
                <td className="py-2">합계(추정 포함)</td>
                <td className="py-2 text-right tabular-nums whitespace-nowrap"><Amount value={budget.total_krw} fx={c} /></td>
                <td />
              </tr>
              <tr className="text-xs opacity-70">
                <td className="py-1">· 검증된 항목만</td>
                <td className="py-1 text-right tabular-nums whitespace-nowrap"><Amount value={budget.verified_krw} fx={c} /></td>
                <td />
              </tr>
              <tr className="text-xs opacity-70">
                <td className="py-1">· 1인당</td>
                <td className="py-1 text-right tabular-nums whitespace-nowrap"><Amount value={budget.per_person_krw} fx={c} /></td>
                <td />
              </tr>
            </tfoot>
          </table>
          {c && (
            <p className="mt-2 text-xs text-muted">
              환율 {rateText(c)} ({kst(budget.currency!.verification.checked_at)} 조회)로 계산했습니다.
            </p>
          )}
          <p className="mt-2 rounded bg-amber-50 p-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
            ⚠ {budget.note}
          </p>
        </>
      )}
    </div>
  );
}

/** 현지 돈을 먼저, 원화를 아래에. */
function Amount({ value, fx }: { value: number; fx: CurrencyInfo | null }) {
  if (!fx || value === 0) return <>{krw(value)}</>;
  return (
    <>
      {approxLocal(value, fx)}
      <span className="block text-xs font-normal text-muted">약 {krw(roundWon(value))}</span>
    </>
  );
}
