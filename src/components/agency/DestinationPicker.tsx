"use client";
import { useState, type ReactNode } from "react";
import { countryOf, DESTINATIONS, PLACES, searchCatalog, type Destination, type Place, type Region } from "@/catalog";
import { minutesLabel } from "@/lib/format";
import { manwon, previewBudget } from "@/lib/trip";
import { Poster } from "./Poster";

const TABS: { v: Region | "pick"; l: string }[] = [
  { v: "pick", l: "추천" },
  { v: "korea", l: "국내" },
  { v: "japan", l: "일본" },
  { v: "china", l: "중국·대만·홍콩" },
  { v: "seasia", l: "동남아" },
  { v: "casia", l: "중앙아시아·인도·중동" },
  { v: "europe", l: "유럽" },
  { v: "america", l: "미주" },
  { v: "oceania", l: "괌·호주·뉴질랜드" },
];

function perPerson(d: Destination): number {
  return previewBudget({
    nights: d.recommended_nights,
    party: { adults: 1, children: 0 },
    airfare_krw: d.flight.fare_mid_krw,
    country_code: countryOf(d.cities[0]!),
  }).total_krw;
}

/** 여행지 고르기: 추천 카드, 지역별 목록, 검색. 목록에 없는 도시는 직접 입력으로 넘긴다. */
export function DestinationPicker({
  selected,
  onSelect,
  onCustom,
}: {
  selected: string;
  onSelect: (id: string) => void;
  onCustom: (city: string) => void;
}) {
  const [tab, setTab] = useState<Region | "pick">("pick");
  const [query, setQuery] = useState("");
  const q = query.trim();
  const found = q ? searchCatalog(q) : null;
  const dests = found?.dests ?? DESTINATIONS.filter((d) => tab === "pick" || d.region === tab);
  const places = found?.places ?? PLACES.filter((p) => p.region === tab);

  return (
    <section id="destinations" className="scroll-mt-4">
      <h2 className="text-2xl font-bold tracking-tight">여행지 고르기</h2>
      <p className="mt-1 text-sm text-muted">
        국내 모든 시·군과 한국에서 직항이 있는 해외 도시, 모두 {DESTINATIONS.length + PLACES.length}곳입니다.
      </p>
      <input
        type="search"
        className="input mt-4 sm:max-w-md"
        aria-label="여행지 검색"
        placeholder="도시, 나라, 명소 이름으로 찾기"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {!q && (
        <div className="-mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="지역">
          {TABS.map((r) => (
            <button
              key={r.v}
              type="button"
              aria-pressed={tab === r.v}
              onClick={() => setTab(r.v)}
              className={`min-h-10 shrink-0 rounded-full border px-3.5 text-sm ${
                tab === r.v ? "border-brand bg-brand font-semibold text-on-brand" : "border-line bg-surface text-muted"
              }`}
            >
              {r.l}
            </button>
          ))}
        </div>
      )}

      {(dests.length > 0 || tab === "pick") && (
        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-4">
          {dests.map((d) => (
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
          {!q && tab === "pick" && (
            <Card id="custom" title="다른 도시" active={selected === "custom"} onSelect={onSelect}>
              <span className="mt-1 block text-sm leading-snug text-muted">
                직항이 없는 도시나 여러 도시를 직접 적어 주세요. 최대 6곳까지 이어서 짤 수 있습니다.
              </span>
            </Card>
          )}
        </div>
      )}
      {dests.length > 0 && (
        <p className="mt-3 text-xs text-muted">
          금액은 항공료 참고가에 숙박·식사·현지 교통 가정치를 더한 예상값이며, 판매 가격이 아닙니다.
        </p>
      )}

      {byArea(places).map(([area, list]) => (
        <div key={area} className="mt-6">
          <h3 className="font-bold">
            {area || "도시"} <span className="text-sm font-normal text-muted">{list.length}곳</span>
          </h3>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((p) => (
              <li key={p.city}>
                <button
                  type="button"
                  aria-pressed={selected === p.city}
                  onClick={() => onSelect(p.city)}
                  className={`h-full w-full rounded-md border bg-surface p-3 text-left ${
                    selected === p.city ? "border-brand" : "border-line hover:border-brand"
                  }`}
                >
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold">
                      {p.ko}
                      {!area && <span className="ml-1.5 text-xs font-normal text-muted">{p.area}</span>}
                    </span>
                    <span className="shrink-0 text-xs text-muted">{accessShort(p)}</span>
                  </span>
                  <span className="mt-0.5 block text-sm leading-snug text-muted">{p.intro}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}

      {q && (
        <button type="button" onClick={() => onCustom(q)} className="mt-4 min-h-11 text-left text-sm font-semibold text-brand underline underline-offset-4">
          {dests.length + places.length === 0 ? "목록에 없는 곳입니다. " : "찾는 곳이 없나요? "}‘{q}’ 직접 입력해서 짜기
        </button>
      )}
    </section>
  );
}

const METRO = ["서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종"];

/** 나라(국내는 시·도)별로 묶는다. 한두 곳짜리 묶음이 대부분이면 나누지 않고 한 목록("")으로 둔다. */
function byArea(places: Place[]): [string, Place[]][] {
  const m = new Map<string, Place[]>();
  for (const p of places) {
    const area = p.cc === "KR" && METRO.includes(p.area) ? "특별시·광역시" : p.area;
    m.set(area, [...(m.get(area) ?? []), p]);
  }
  return places.length > 0 && places.length / m.size < 3 ? [["", places]] : [...m];
}

function accessShort(p: Place): string {
  if (p.cc === "KR") return p.ktx ? "KTX" : p.air ? "공항" : "";
  if (p.air?.note) return p.air.note;
  return p.air?.minutes ? `직항 ${minutesLabel(p.air.minutes)}` : "직항";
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
