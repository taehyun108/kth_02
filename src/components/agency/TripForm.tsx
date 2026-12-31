"use client";
import type { ReactNode } from "react";
import type { TransportMode, TravelStyle } from "@/agents/types";

export interface TripFormState {
  origin: string;
  start: string;
  nights: number;
  adults: number;
  children: number;
  style: TravelStyle[];
  transport: TransportMode;
  /** 1인 왕복 항공료(원). 0 = 미정 */
  airfare: number;
  /** 총예산(원). 0 = 미정 */
  budget: number;
  arrival_time: string;
  departure_time: string;
  concept: string;
}

const STYLES: { v: TravelStyle; l: string }[] = [
  { v: "history", l: "역사" },
  { v: "food", l: "미식" },
  { v: "relax", l: "휴양" },
  { v: "activity", l: "액티비티" },
];
const TRANSPORTS: { v: TransportMode; l: string }[] = [
  { v: "transit", l: "대중교통" },
  { v: "walk", l: "도보" },
  { v: "car", l: "렌터카" },
];

/** 여행 조건 입력. minNights 는 도시 수에 따른 최소 박 수. */
export function TripForm({
  form,
  onChange,
  minNights,
  airfareHint,
  fares,
  domestic,
}: {
  form: TripFormState;
  onChange: (patch: Partial<TripFormState>) => void;
  minNights: number;
  airfareHint: string;
  /** 항공권 검색. 비행기로 가는 구간을 모르면 없다. */
  fares?: ReactNode;
  domestic: boolean;
}) {
  const toggleStyle = (v: TravelStyle) => {
    const next = form.style.includes(v) ? form.style.filter((s) => s !== v) : [...form.style, v];
    if (next.length > 0) onChange({ style: next });
  };
  return (
    <div className="space-y-4">
      <Field label="출발일">
        <input
          type="date"
          required
          className="input"
          value={form.start}
          onChange={(e) => e.target.value && onChange({ start: e.target.value })}
        />
      </Field>
      <div className="divide-y divide-line">
        <Stepper label="숙박" unit="박" value={form.nights} min={minNights} max={29} onChange={(nights) => onChange({ nights })} />
        <Stepper label="성인" unit="명" value={form.adults} min={1} max={20} onChange={(adults) => onChange({ adults })} />
        <Stepper label="아동" unit="명" value={form.children} min={0} max={20} onChange={(children) => onChange({ children })} />
      </div>
      <div>
        <p className="text-sm text-muted">여행 스타일</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {STYLES.map((s) => (
            <button
              key={s.v}
              type="button"
              aria-pressed={form.style.includes(s.v)}
              onClick={() => toggleStyle(s.v)}
              className={`min-h-10 rounded-full border px-3.5 text-sm ${
                form.style.includes(s.v) ? "border-brand bg-brand-soft font-semibold text-brand" : "border-line text-muted"
              }`}
            >
              {s.l}
            </button>
          ))}
        </div>
      </div>
      <Field label={domestic ? "1인 왕복 교통비 (원)" : "1인 왕복 항공료 (원)"} hint={airfareHint}>
        <MoneyInput value={form.airfare} onChange={(airfare) => onChange({ airfare })} placeholder="확인한 요금을 적어 주세요" />
      </Field>
      {fares}

      <details className="border-t border-line pt-3">
        <summary className="cursor-pointer py-1 text-sm font-semibold text-brand">출발지·이동수단·총예산·비행 시각</summary>
        <div className="mt-3 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="출발 공항">
              <input className="input" required value={form.origin} onChange={(e) => onChange({ origin: e.target.value })} />
            </Field>
            <Field label="현지 이동수단">
              <select
                className="input"
                value={form.transport}
                onChange={(e) => onChange({ transport: e.target.value as TransportMode })}
              >
                {TRANSPORTS.map((t) => (
                  <option key={t.v} value={t.v}>
                    {t.l}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="총예산 (원)" hint="넘으면 저렴한 숙박·식사 기준으로 다시 계산합니다.">
            <MoneyInput value={form.budget} onChange={(budget) => onChange({ budget })} placeholder="정하지 않음" />
          </Field>
          <div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="첫날 현지 도착">
                <input type="time" className="input" value={form.arrival_time} onChange={(e) => onChange({ arrival_time: e.target.value })} />
              </Field>
              <Field label="마지막 날 현지 출발">
                <input type="time" className="input" value={form.departure_time} onChange={(e) => onChange({ departure_time: e.target.value })} />
              </Field>
            </div>
            <p className="mt-1 text-xs text-muted">
              넣으면 첫날과 마지막 날 일정을 비행 시각에 맞춥니다. 다음 날 도착하는 편이면 출발일을 현지 도착일로 맞춰 주세요.
            </p>
          </div>
          <Field label="원하는 분위기">
            <textarea
              className="input"
              rows={2}
              maxLength={300}
              placeholder="예) 사찰과 시장 위주로 느긋하게"
              value={form.concept}
              onChange={(e) => onChange({ concept: e.target.value })}
            />
          </Field>
        </div>
      </details>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

function MoneyInput({ value, onChange, placeholder }: { value: number; onChange: (n: number) => void; placeholder: string }) {
  return (
    <input
      className="input tabular-nums"
      inputMode="numeric"
      placeholder={placeholder}
      value={value ? value.toLocaleString("ko-KR") : ""}
      onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, "").slice(0, 9)))}
    />
  );
}

export function Stepper({
  label,
  unit,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  const btn = "h-11 w-11 rounded-md border border-line text-lg disabled:opacity-35";
  return (
    <div className="flex items-center justify-between py-1.5" role="group" aria-label={label}>
      <span className="text-sm">{label}</span>
      <div className="flex items-center gap-1">
        <button type="button" className={btn} aria-label={`${label} 줄이기`} disabled={value <= min} onClick={() => onChange(value - 1)}>
          −
        </button>
        <span className="w-14 text-center font-semibold tabular-nums">
          {value}
          {unit}
        </span>
        <button type="button" className={btn} aria-label={`${label} 늘리기`} disabled={value >= max} onClick={() => onChange(value + 1)}>
          +
        </button>
      </div>
    </div>
  );
}
