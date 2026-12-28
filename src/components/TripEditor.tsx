"use client";
import { useState } from "react";
import type { Itinerary, ItineraryItem } from "@/core/types/itinerary";
import type { Poi, Restaurant } from "@/core/types/domains";
import { cityKo } from "@/catalog";
import { foundFact, type FoundPlace } from "@/lib/found-place";
import { displayName, minutesLabel, weekdayKo } from "@/lib/format";
import { kindFromName } from "@/lib/korean";
import { applyEdit, issuesOf, stayOf, type EditAction } from "@/planner/edit";

const BTN = "min-h-11 rounded-md border border-line px-3 text-sm disabled:opacity-35";
const FIELD = "h-11 rounded-md border border-line bg-surface px-2 text-sm";
const STAYS = [30, 45, 60, 75, 90, 120, 150, 180, 240, 300, 360, 480];

/** 일정 고치기: 순서, 시각, 머무는 시간, 날짜, 빼기, 더하기. */
export function TripEditor({ itinerary: it, onChange }: { itinerary: Itinerary; onChange: (next: Itinerary) => void }) {
  const [error, setError] = useState<{ day: number; text: string } | null>(null);
  const edit = (a: EditAction) => {
    const next = applyEdit(it, a);
    if (next) onChange(next);
    setError(next ? null : { day: a.type === "toDay" ? a.toDay : a.day, text: "하루가 넘어가서 바꾸지 못했어요. 다른 곳을 빼거나 시간을 줄여 주세요." });
    return next !== null;
  };
  return (
    <div className="space-y-4">
      {it.days.map((day, d) => (
        <section key={day.date} className="panel" aria-label={`${d + 1}일차 편집`}>
          <h3 className="rounded-t-lg bg-brand-soft px-4 py-3 font-bold text-brand">
            {d + 1}일차 {cityKo(day.city)}
            <span className="ml-2 text-sm font-normal text-muted">
              {day.date.slice(5).replace("-", ".")} ({weekdayKo(day.weekday)})
            </span>
          </h3>
          {error?.day === d && (
            <p role="alert" className="px-4 pt-3 text-sm text-cta">
              {error.text}
            </p>
          )}
          {day.items.length === 0 && <p className="px-4 py-3 text-sm text-muted">비어 있는 날입니다. 아래에서 장소를 더해 보세요.</p>}
          <ol className="divide-y divide-line">
            {day.items.map((item, i) => (
              <Row key={`${item.name}-${i}`} it={it} item={item} day={d} index={i} edit={edit} />
            ))}
          </ol>
          <AddPlace it={it} day={d} edit={edit} />
        </section>
      ))}
    </div>
  );
}

function Row({
  it,
  item,
  day,
  index,
  edit,
}: {
  it: Itinerary;
  item: ItineraryItem;
  day: number;
  index: number;
  edit: (a: EditAction) => boolean;
}) {
  const at = { day, index };
  const v = item.place.value;
  const name = v?.name_ko || displayName(v) || item.name;
  const stay = stayOf(item);
  const issues = issuesOf(it, day, index);
  const last = it.days[day]!.items.length - 1;
  return (
    <li className="space-y-2 px-4 py-3">
      <p className="font-bold">
        {item.kind === "food" ? "🍽" : "📍"} {name}
        <span className="ml-2 text-sm font-normal text-muted tabular-nums">
          {item.start}~{item.end}
        </span>
      </p>
      {issues.map((t) => (
        <p key={t} className="text-sm text-cta">
          {t}
        </p>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="time"
          aria-label={`${name} 시작 시각`}
          className={FIELD}
          value={item.start}
          onChange={(e) => e.target.value && edit({ type: "time", ...at, start: e.target.value })}
        />
        <select aria-label={`${name} 머무는 시간`} className={FIELD} value={stay} onChange={(e) => edit({ type: "stay", ...at, minutes: Number(e.target.value) })}>
          {[...new Set([...STAYS, stay])]
            .sort((a, b) => a - b)
            .map((m) => (
              <option key={m} value={m}>
                {minutesLabel(m)}
              </option>
            ))}
        </select>
        {it.days.length > 1 && (
          <select aria-label={`${name} 날짜`} className={FIELD} value={day} onChange={(e) => edit({ type: "toDay", ...at, toDay: Number(e.target.value) })}>
            {it.days.map((d, k) => (
              <option key={d.date} value={k}>
                {k + 1}일차
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="flex gap-2">
        <button type="button" className={BTN} disabled={index === 0} aria-label={`${name} 앞으로`} onClick={() => edit({ type: "move", ...at, to: index - 1 })}>
          ↑ 앞으로
        </button>
        <button type="button" className={BTN} disabled={index === last} aria-label={`${name} 뒤로`} onClick={() => edit({ type: "move", ...at, to: index + 1 })}>
          ↓ 뒤로
        </button>
        <button type="button" className={`${BTN} ml-auto text-cta`} aria-label={`${name} 일정에서 빼기`} onClick={() => edit({ type: "remove", ...at })}>
          빼기
        </button>
      </div>
    </li>
  );
}

type Kind = ItineraryItem["kind"];

/** 추천 후보에서 고르거나 이름으로 찾아 더한다. */
function AddPlace({ it, day, edit }: { it: Itinerary; day: number; edit: (a: EditAction) => boolean }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>("poi");
  const [q, setQ] = useState("");
  const [found, setFound] = useState<FoundPlace[] | string | null>(null);
  const [busy, setBusy] = useState(false);
  const city = it.days[day]!.city;
  const used = new Set(it.days.flatMap((d) => d.items.map((i) => i.name)));
  const more = it.alternatives?.find((a) => a.city === city);
  const options = (kind === "poi" ? (more?.pois ?? []) : (more?.foods ?? [])).filter((f) => f.value && !used.has(f.value.name));
  const center = it.cities.find((c) => c.name === city)?.center ?? it.destination_center;

  const search = async () => {
    if (q.trim().length < 2) return setFound("두 글자 이상 적어 주세요.");
    setBusy(true);
    try {
      const res = await fetch(`/api/place?${new URLSearchParams({ q: q.trim(), lat: String(center.lat), lng: String(center.lng) })}`);
      const body = (await res.json().catch(() => ({}))) as { places?: FoundPlace[] };
      setFound(!res.ok ? "지금은 장소를 찾을 수 없어요. 잠시 뒤 다시 해 주세요." : body.places?.length ? body.places : `${cityKo(city)} 근처에서 찾지 못했어요. 다른 이름으로 찾아보세요.`);
    } catch {
      setFound("인터넷 연결을 확인해 주세요.");
    }
    setBusy(false);
  };
  const add = (place: Extract<EditAction, { type: "add" }>["place"]) => {
    if (!edit({ type: "add", day, kind, place })) return;
    setOpen(false);
    setFound(null);
    setQ("");
  };

  if (!open)
    return (
      <div className="border-t border-line p-3">
        <button type="button" className={`${BTN} w-full text-brand`} aria-label={`${day + 1}일차에 장소 더하기`} onClick={() => setOpen(true)}>
          + 장소 더하기
        </button>
      </div>
    );
  return (
    <div className="space-y-3 border-t border-line p-4">
      <div className="flex gap-2">
        {(["poi", "food"] as const).map((k) => (
          <button key={k} type="button" aria-pressed={kind === k} className={`${BTN} ${kind === k ? "border-brand font-bold text-brand" : ""}`} onClick={() => setKind(k)}>
            {k === "poi" ? "가 볼 곳" : "식당"}
          </button>
        ))}
        <button type="button" className={`${BTN} ml-auto`} onClick={() => setOpen(false)}>
          닫기
        </button>
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
      >
        <input aria-label="장소 이름" placeholder="이름으로 찾기" className={`${FIELD} min-w-0 flex-1`} value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="submit" disabled={busy} className={BTN}>
          {busy ? "찾는 중" : "찾기"}
        </button>
      </form>
      {typeof found === "string" && <p className="text-sm text-muted">{found}</p>}
      {Array.isArray(found) && (
        <ul className="space-y-2">
          {found.map((p) => (
            <Option key={`${p.name}${p.location.lat}`} title={p.name} note={p.address ?? p.source.name} onAdd={() => add(foundFact(p))} />
          ))}
        </ul>
      )}
      {options.length > 0 && (
        <>
          <p className="text-sm font-medium">일정에 넣지 않은 추천 {kind === "poi" ? "장소" : "식당"}</p>
          <ul className="max-h-80 space-y-2 overflow-y-auto">
            {options.map((f) => {
              const v = f.value as Poi | Restaurant;
              return <Option key={v.name} title={displayName(v)} note={noteOf(v)} onAdd={() => add(f)} />;
            })}
          </ul>
        </>
      )}
    </div>
  );
}

function noteOf(v: Poi | Restaurant): string {
  if ("kind_ko" in v && v.kind_ko) return v.kind_ko;
  const text = v.description && /[가-힣]/.test(v.description) ? v.description : "";
  return text ? text.slice(0, 60) : (kindFromName(v.name_en, v.name) ?? "");
}

function Option({ title, note, onAdd }: { title: string; note: string; onAdd: () => void }) {
  return (
    <li className="flex items-center gap-3">
      <span className="min-w-0 flex-1 text-sm">
        {title}
        {note && <span className="block truncate text-xs text-muted">{note}</span>}
      </span>
      <button type="button" className={`${BTN} shrink-0`} aria-label={`${title} 더하기`} onClick={onAdd}>
        더하기
      </button>
    </li>
  );
}
