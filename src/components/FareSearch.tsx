"use client";
import { useCallback, useEffect, useState } from "react";
import { Chip } from "@/components/HotspotLinks";
import { krw, minutesLabel } from "@/lib/format";
import type { Fare, FareLeg, FareResult } from "@/lib/fares";
import { flightSearchLinks, type RoundTrip } from "@/lib/flight-links";

type State = { status: "idle" | "pending" | "error" } | { status: "done"; result: FareResult };

async function load(t: Omit<RoundTrip, "domestic">, stops: "nonstop" | "any"): Promise<State> {
  const q = new URLSearchParams({ from: t.from, to: t.to, depart: t.depart, back: t.back, stops });
  try {
    const res = await fetch(`/api/fares?${q}`);
    return res.ok ? { status: "done", result: (await res.json()) as FareResult } : { status: "error" };
  } catch {
    return { status: "error" };
  }
}

/**
 * 직항 우선 왕복 최저가. auto 면 화면에 나오자마자 찾고, 아니면 버튼을 눌러 찾는다.
 * 구간이나 날짜가 바뀌면 다시 찾아야 하므로 부모가 key 로 구분해 새로 띄운다.
 */
export function FareSearch({
  trip,
  auto = false,
  usual,
  onApply,
}: {
  trip: RoundTrip;
  auto?: boolean;
  /** 실시간 요금을 못 보여줄 때 대신 알려 줄 평소 직항 요금(1인 왕복)과 조회한 날. */
  usual?: { krw: number; checked_at: string } | undefined;
  onApply?: (fare: Fare) => void;
}) {
  const [main, setMain] = useState<State>({ status: auto ? "pending" : "idle" });
  const [any, setAny] = useState<State>({ status: "idle" });
  const { from, to, depart, back, domestic } = trip;
  const find = useCallback(
    async (stops: "nonstop" | "any", set: (s: State) => void) => {
      set({ status: "pending" });
      set(await load({ from, to, depart, back }, stops));
    },
    [from, to, depart, back],
  );
  useEffect(() => {
    if (auto) void find("nonstop", setMain);
  }, [auto, find]);

  const result = main.status === "done" ? main.result : null;
  return (
    <div className="text-sm">
      {main.status === "idle" && (
        <button type="button" onClick={() => void find("nonstop", setMain)} className="min-h-11 w-full rounded-md border border-brand px-4 font-bold text-brand">
          이 날짜 최저가 항공권 찾기
        </button>
      )}
      <div aria-live="polite" className="space-y-2">
        {main.status === "pending" && <p className="text-muted">직항 최저가를 찾고 있습니다.</p>}
        {main.status === "error" && usual && (
          <p>
            평소 직항 왕복 1인 <b className="tabular-nums">{krw(usual.krw)}</b> 안팎{" "}
            <span className="text-xs text-muted">(인천 출발, {usual.checked_at} 조회)</span>
          </p>
        )}
        {main.status === "error" && (
          <p className="text-muted">
            지금은 요금을 불러오지 못했습니다. 아래 검색에는 날짜와 직항 조건을 채워 두었습니다.{" "}
            <button type="button" onClick={() => void find("nonstop", setMain)} className="text-brand underline underline-offset-4">
              다시 찾기
            </button>
          </p>
        )}
        {result && (
          <>
            <p className="font-bold">
              {result.fares.length === 0
                ? "이 날짜에 파는 항공권을 찾지 못했습니다"
                : result.nonstop
                  ? "직항 최저가"
                  : "이 날짜에는 직항이 없어 경유편을 찾았습니다"}
            </p>
            <FareList fares={result.fares} onApply={onApply} />
            {result.nonstop && result.fares.length > 0 && !domestic && (
              <>
                {any.status === "idle" && (
                  <button type="button" onClick={() => void find("any", setAny)} className="min-h-11 text-brand underline underline-offset-4">
                    경유편까지 넣어 더 싼 표 찾기
                  </button>
                )}
                {any.status === "pending" && <p className="text-muted">경유편을 찾고 있습니다.</p>}
                {any.status === "error" && <p className="text-muted">경유편 요금을 불러오지 못했습니다.</p>}
                {any.status === "done" && <Cheaper fares={any.result.fares} than={result.fares[0]!.price_krw} onApply={onApply} />}
              </>
            )}
            <p className="text-xs text-muted">
              <a href="https://www.kiwi.com/ko/" target="_blank" rel="noreferrer" className="underline underline-offset-2">Kiwi.com</a>에서 파는 성인 1명 왕복 요금이며 {new Date(result.checked_at).toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" })}에 조회했습니다. 시각은 모두
              현지 시각입니다. 결제할 때 요금이 달라질 수 있으니 아래 검색과도 비교해 보세요.
              {(!result.nonstop || any.status === "done") && " 경유편은 표를 따로 끊어 잇는 경우가 있어, 갈아탈 때 짐을 찾고 다시 수속할 수 있습니다."}
            </p>
          </>
        )}
      </div>
      {main.status !== "idle" && main.status !== "pending" && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {flightSearchLinks(trip).map((l) => (
            <Chip key={l.label} href={l.href} label={l.label} />
          ))}
        </div>
      )}
    </div>
  );
}

function Cheaper({ fares, than, onApply }: { fares: Fare[]; than: number; onApply: ((f: Fare) => void) | undefined }) {
  const list = fares.filter((f) => f.price_krw < than && (f.out.via.length > 0 || f.back.via.length > 0));
  if (list.length === 0) return <p className="text-muted">직항보다 싼 경유편이 없습니다.</p>;
  return (
    <>
      <p className="font-bold">직항보다 싼 경유편</p>
      <FareList fares={list} onApply={onApply} />
    </>
  );
}

function FareList({ fares, onApply }: { fares: Fare[]; onApply: ((f: Fare) => void) | undefined }) {
  if (fares.length === 0) return null;
  return (
    <ul className="divide-y divide-line rounded-md border border-line">
      {fares.map((f) => (
        <li key={`${f.out.flight_no}/${f.back.flight_no}/${f.out.depart}/${f.price_krw}`} className="space-y-1 p-3">
          <div className="flex items-center justify-between gap-2">
            <b className="text-lg tabular-nums">{krw(f.price_krw)}</b>
            {onApply && (
              <button type="button" onClick={() => onApply(f)} className="min-h-10 rounded-md border border-brand px-3 font-semibold text-brand">
                이 편으로 계산
              </button>
            )}
          </div>
          <Leg label="가는 편" leg={f.out} />
          <Leg label="오는 편" leg={f.back} />
          <a href={f.booking_url} target="_blank" rel="noreferrer" className="inline-block py-1 text-brand underline underline-offset-4">
            예약 페이지 보기
          </a>
        </li>
      ))}
    </ul>
  );
}

/** "2027-03-09 13:05" → "13:05", 출발일과 날짜가 다르면 "3/10 05:20" */
function clock(at: string, base: string): string {
  const [date = "", time = ""] = at.split(" ");
  return date === base.slice(0, 10) ? time : `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))} ${time}`;
}

function Leg({ label, leg }: { label: string; leg: FareLeg }) {
  return (
    <p>
      <span className="text-muted">{label}</span>{" "}
      <span className="tabular-nums">
        {leg.from} {clock(leg.depart, leg.depart)} → {leg.to} {clock(leg.arrive, leg.depart)}
      </span>
      <span className="block text-xs text-muted">
        {leg.airline} {leg.flight_no}, {leg.via.length === 0 ? "직항" : `${leg.via.join(", ")} 경유`}
        {leg.minutes > 0 && ` ${minutesLabel(leg.minutes)}`}
      </span>
    </p>
  );
}
