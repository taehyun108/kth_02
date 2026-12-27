"use client";
import { CATALOG_CHECKED_AT, cityKo, type Destination, type Spot, type SpotKind } from "@/catalog";
import { googleFlights, googleMapsPlaceAt, krw, minutesLabel, naverBlogSearch } from "@/lib/format";
import { Poster } from "./Poster";

/** 고른 여행지 안내: 전통 명소 · 요즘 뜨는 곳 · 가는 방법. */
export function DestinationDetail({
  dest,
  spots,
  onToggle,
  origin,
  startDate,
}: {
  dest: Destination;
  spots: string[];
  onToggle: (id: string) => void;
  origin: string;
  startDate: string;
}) {
  return (
    <div className="space-y-8">
      <div className="overflow-hidden rounded-lg bg-surface sm:flex sm:items-center">
        <Poster id={dest.id} className="aspect-[2/1] w-full sm:aspect-[8/5] sm:w-72 sm:shrink-0" />
        <div className="p-4 sm:p-6">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{dest.title}</h2>
          <p className="mt-1.5 text-muted">{dest.tagline}</p>
        </div>
      </div>

      <SpotList kind="classic" dest={dest} spots={spots} onToggle={onToggle} />
      <SpotList kind="hot" dest={dest} spots={spots} onToggle={onToggle} />
      <HowToGo dest={dest} origin={origin} startDate={startDate} />
    </div>
  );
}

const HEAD: Record<SpotKind, { title: string; sub: string }> = {
  classic: { title: "전통 명소", sub: "오래도록 사랑받은 대표 명소입니다." },
  hot: { title: "요즘 뜨는 곳", sub: "최근 문을 열었거나 새로 단장한 곳, 최근 매체가 추천한 곳입니다." },
};

function SpotList({
  kind,
  dest,
  spots,
  onToggle,
}: {
  kind: SpotKind;
  dest: Destination;
  spots: string[];
  onToggle: (id: string) => void;
}) {
  const list = dest.spots.filter((s) => s.kind === kind);
  return (
    <section>
      <h3 className={`text-xl font-bold ${kind === "hot" ? "text-hot" : "text-brand"}`}>{HEAD[kind].title}</h3>
      <p className="mt-0.5 text-sm text-muted">{HEAD[kind].sub} 가고 싶은 곳을 담으면 일정에 먼저 넣습니다.</p>
      <ul className="panel mt-3 divide-y divide-line">
        {list.map((s) => (
          <SpotRow key={s.id} spot={s} showCity={dest.cities.length > 1} picked={spots.includes(s.id)} onToggle={onToggle} />
        ))}
      </ul>
    </section>
  );
}

function SpotRow({
  spot,
  showCity,
  picked,
  onToggle,
}: {
  spot: Spot;
  showCity: boolean;
  picked: boolean;
  onToggle: (id: string) => void;
}) {
  return (
    <li className="flex gap-3 p-4">
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          {spot.name_ko}
          {showCity && <span className="ml-2 text-sm font-normal text-muted">{cityKo(spot.city)}</span>}
        </p>
        <p className="mt-0.5 text-sm leading-relaxed">{spot.summary}</p>
        {spot.why && <p className="mt-1 inline-block rounded bg-hot-soft px-1.5 py-0.5 text-xs text-hot">{spot.why}</p>}
        {spot.tip && <p className="mt-1 text-sm text-muted">{spot.tip}</p>}
        <p className="mt-1.5 flex flex-wrap gap-x-4 text-sm">
          <Ext href={googleMapsPlaceAt(spot.name, spot.location)}>지도</Ext>
          <Ext href={naverBlogSearch(`${spot.name_ko} 후기`)}>후기</Ext>
          <Ext href={spot.source.url}>출처: {spot.source.name}</Ext>
        </p>
      </div>
      <button
        type="button"
        aria-pressed={picked}
        aria-label={`${spot.name_ko} ${picked ? "빼기" : "담기"}`}
        onClick={() => onToggle(spot.id)}
        className={`h-11 w-16 shrink-0 rounded-md border text-sm font-semibold ${
          picked ? "border-brand bg-brand text-on-brand" : "border-line text-brand"
        }`}
      >
        {picked ? "담김" : "담기"}
      </button>
    </li>
  );
}

export function HowToGo({ dest, origin, startDate }: { dest: Destination; origin: string; startDate: string }) {
  const f = dest.flight;
  const [min, max] = f.minutes;
  return (
    <section>
      <h3 className="text-xl font-bold">가는 방법</h3>
      <div className="panel mt-3 divide-y divide-line">
        <div className="p-4">
          <p className="text-sm text-muted">비행기</p>
          <p className="mt-1 flex flex-wrap items-baseline gap-x-3 text-lg font-bold">
            <span>
              {f.from} → {f.to}
            </span>
            <span className="text-base font-semibold">
              직항 {minutesLabel(min)}
              {max !== min && ` ~ ${minutesLabel(max)}`}
            </span>
          </p>
          <p className="mt-1 text-sm">
            왕복 1인 <b className="tabular-nums">{krw(f.fare_low_krw)}</b>부터
          </p>
          <p className="mt-1 text-xs text-muted">
            구글 항공권에서 {CATALOG_CHECKED_AT}에 조회한 {f.sample_dates} 직항 요금입니다. 날짜에 따라 크게 달라집니다.
          </p>
          <p className="mt-2 text-sm">
            <Ext href={googleFlights(origin, f.to, startDate)}>내 출발일 항공권 조회</Ext>
          </p>
        </div>
        {dest.airport_access.map((a) => (
          <div key={`${a.mode}-${a.to}`} className="grid grid-cols-[1fr_auto] items-center gap-x-4 p-4">
            <div>
              <p className="font-semibold">{a.mode}</p>
              <p className="text-sm text-muted">공항 → {a.to}</p>
            </div>
            <div className="text-right text-sm tabular-nums">
              <p className="font-semibold">{a.time}</p>
              <p className="text-muted">{a.fare}</p>
            </div>
          </div>
        ))}
        <p className="p-4 text-xs text-muted">
          {dest.access_note && <>{dest.access_note} </>}
          <Ext href={dest.access_source.url}>출처: {dest.access_source.name}</Ext>
        </p>
      </div>
    </section>
  );
}

export function Ext({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="inline-block py-1 text-brand underline underline-offset-4">
      {children}
    </a>
  );
}
