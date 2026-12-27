"use client";
import { useState, type ReactNode } from "react";
import { DESTINATIONS, type Destination, type Region } from "@/catalog";
import { minutesLabel } from "@/lib/format";
import { manwon, previewBudget } from "@/lib/trip";
import { Poster } from "./Poster";

const REGIONS: { v: Region | "all"; l: string }[] = [
  { v: "all", l: "전체" },
  { v: "japan", l: "일본" },
  { v: "asia", l: "동남아·대만" },
  { v: "europe", l: "유럽" },
  { v: "korea", l: "국내" },
];

function perPerson(d: Destination): number {
  return previewBudget({
    nights: d.recommended_nights,
    party: { adults: 1, children: 0 },
    airfare_krw: d.flight.fare_mid_krw,
    domestic: d.region === "korea",
  }).per_person_krw;
}

/** 여행지 고르기. "다른 도시"를 고르면 직접 입력으로 넘어간다. */
export function DestinationPicker({ selected, onSelect }: { selected: string; onSelect: (id: string) => void }) {
  const [region, setRegion] = useState<Region | "all">("all");
  const list = DESTINATIONS.filter((d) => region === "all" || d.region === region);

  return (
    <section id="destinations" className="scroll-mt-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-2xl font-bold tracking-tight">여행지 고르기</h2>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="지역">
          {REGIONS.map((r) => (
            <button
              key={r.v}
              type="button"
              aria-pressed={region === r.v}
              onClick={() => setRegion(r.v)}
              className={`min-h-10 rounded-full border px-3.5 text-sm ${
                region === r.v ? "border-brand bg-brand font-semibold text-on-brand" : "border-line bg-surface text-muted"
              }`}
            >
              {r.l}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-4">
        {list.map((d) => (
          <Card key={d.id} id={d.id} title={d.title} active={selected === d.id} onSelect={onSelect}>
            <span className="mt-1 hidden text-sm leading-snug text-muted sm:block">{d.tagline}</span>
            <span className="mt-2 block text-xs text-muted sm:text-sm">비행 {minutesLabel(d.flight.minutes[0])}부터</span>
            <span className="mt-0.5 block text-sm">
              <span className="text-muted">
                {d.recommended_nights}박 {d.recommended_nights + 1}일
              </span>{" "}
              <b className="tabular-nums">1인 {manwon(perPerson(d))}</b>
            </span>
          </Card>
        ))}
        <Card id="custom" title="다른 도시" active={selected === "custom"} onSelect={onSelect}>
          <span className="mt-1 block text-sm leading-snug text-muted">가고 싶은 도시를 직접 적어 주세요. 최대 6곳까지 이어서 짤 수 있습니다.</span>
        </Card>
      </div>
      <p className="mt-3 text-xs text-muted">
        금액은 항공료 참고가에 숙박·식사·현지 교통 가정치를 더한 예상값이며, 판매 가격이 아닙니다.
      </p>
    </section>
  );
}

function Card({
  id,
  title,
  active,
  onSelect,
  children,
}: {
  id: string;
  title: string;
  active: boolean;
  onSelect: (id: string) => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => onSelect(id)}
      className={`flex flex-col overflow-hidden rounded-lg border-2 bg-surface text-left transition-colors ${
        active ? "border-brand" : "border-transparent hover:border-line"
      }`}
    >
      <Poster id={id} className="aspect-[8/5] w-full" />
      <span className="block p-3 sm:p-4">
        <span className="flex items-center justify-between gap-2">
          <span className="text-base font-bold sm:text-lg">{title}</span>
          {active && <span className="shrink-0 rounded bg-brand px-1.5 py-0.5 text-xs text-on-brand">선택</span>}
        </span>
        {children}
      </span>
    </button>
  );
}
