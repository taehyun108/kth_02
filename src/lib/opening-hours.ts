/**
 * OSM opening_hours 와 여행 안내 글의 영업시간 → 요일별 시간표 [0=일 … 6=토].
 * 값은 "HH:MM-HH:MM"(여러 구간은 쉼표로 구분) 또는 null(휴무).
 * 확실히 읽을 수 있는 형식만 받는다. 모르는 표현이 하나라도 있으면 undefined 를 돌려주고
 * 추정하지 않는다(§0).
 */
export type WeekHours = (string | null)[];

const DAY: Record<string, number> = { su: 0, mo: 1, tu: 2, we: 3, th: 4, fr: 5, sa: 6 };
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MON = MONTHS.join("|");

export function parseOpeningHours(raw: string | undefined, date?: string): WeekHours | undefined {
  if (!raw) return undefined;
  const text = normalize(raw);
  if (text === "24/7") return Array(7).fill("00:00-24:00");
  const week: (string | null | undefined)[] = Array(7).fill(undefined);
  let matched = false;
  for (const rule of text.split(";").map((r) => r.trim()).filter(Boolean)) {
    if (/^(ph|sh)\b/.test(rule)) continue; // 공휴일 규칙은 일반 요일에 영향이 없다
    const season = splitSeason(rule);
    if (!season) return undefined;
    if (season.range) {
      if (!date) return undefined;
      if (!inSeason(season.range, date)) continue;
    }
    const m = /^((?:(?:su|mo|tu|we|th|fr|sa|ph|sh)[\s,-]*)*)(.*)$/.exec(season.rest)!;
    const days = m[1]!.trim() ? parseDays(m[1]!) : [0, 1, 2, 3, 4, 5, 6];
    const hours = parseTimes(m[2]!.trim());
    if (!days || hours === undefined) return undefined;
    for (const d of days) week[d] = hours;
    matched = true;
  }
  // 규칙에 없는 요일은 쉬는 날이다(OSM 규약).
  return matched ? week.map((h) => h ?? null) : undefined;
}

function normalize(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[–—~〜]/g, "-")
    .replace(/&ndash;/g, "-")
    .replace(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/g, (d) => d.slice(0, 2))
    .replace(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/g, (_, h: string, m: string | undefined, ap: string) => {
      const hour = (Number(h) % 12) + (ap === "pm" ? 12 : 0);
      return `${hour}:${m ?? "00"}`;
    })
    .replace(/\b(daily|every day|everyday)\b/g, "")
    .replace(/\.$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

interface Season {
  from: number; // MMDD
  to: number;
}

/** "Nov-Feb 09:00-16:00", "Dec 06:40-16:00", "Apr 01-Sep 30: ..." 앞의 기간을 떼어 낸다. */
function splitSeason(rule: string): { range?: Season; rest: string } | null {
  if (!new RegExp(`^(${MON})\\b`).test(rule)) {
    // 문장 중간에 월 이름이 있거나 날짜로 시작하면 읽지 않는다
    return new RegExp(`\\b(${MON})\\b|^\\d{4}\\b`).test(rule) ? null : { rest: rule };
  }
  const m = new RegExp(`^(${MON})(?: (\\d{1,2})(?!\\d|:))?(?: ?- ?(${MON})?(?: ?(\\d{1,2})(?!\\d|:))?)?:? (.*)$`).exec(rule);
  if (!m || new RegExp(`\\b(${MON})\\b`).test(m[5]!)) return null;
  const from = MONTHS.indexOf(m[1]!) + 1;
  const to = m[3] ? MONTHS.indexOf(m[3]) + 1 : from;
  return {
    range: { from: from * 100 + Number(m[2] ?? 1), to: to * 100 + Number(m[4] ?? (m[2] && !m[3] ? m[2] : 31)) },
    rest: m[5]!.trim(),
  };
}

function inSeason(r: Season, date: string): boolean {
  const d = Number(date.slice(5, 7)) * 100 + Number(date.slice(8, 10));
  return r.from <= r.to ? d >= r.from && d <= r.to : d >= r.from || d <= r.to;
}

function parseDays(text: string): number[] | null {
  const out: number[] = [];
  for (const part of text.replace(/[\s,]+$/, "").split(/\s*,\s*|\s+/).filter(Boolean)) {
    const m = /^([a-z]{2})(?:-([a-z]{2}))?$/.exec(part);
    if (!m) return null;
    if (m[1] === "ph" || m[1] === "sh") continue;
    const a = DAY[m[1]!];
    const b = m[2] ? DAY[m[2]] : a;
    if (a === undefined || b === undefined) return null;
    for (let d = a; ; d = (d + 1) % 7) {
      out.push(d);
      if (d === b) break;
    }
  }
  return out;
}

function parseTimes(text: string): string | null | undefined {
  if (/^(off|closed)$/.test(text)) return null;
  const parts = text.split(/\s*,\s*/).map((t) => {
    const m = /^(\d{1,2}):(\d{2}) ?- ?(\d{1,2}):(\d{2})$/.exec(t);
    if (!m) return null;
    const open = Number(m[1]) * 60 + Number(m[2]);
    let close = Number(m[3]) * 60 + Number(m[4]);
    if (close <= open) close += 24 * 60; // 자정을 넘겨 닫는 곳
    if (open >= 24 * 60 || close > 48 * 60) return null;
    return `${fmt(open)}-${fmt(close)}`;
  });
  return parts.every((p) => p !== null) ? parts.join(",") : undefined;
}

function fmt(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

/** 하루치 시간표 → 분 단위 구간들. */
export function openWindows(day: string | null | undefined): [number, number][] {
  if (!day) return [];
  return day.split(",").flatMap((w): [number, number][] => {
    const m = /^(\d{2}):(\d{2})-(\d{2}):(\d{2})$/.exec(w);
    return m ? [[Number(m[1]) * 60 + Number(m[2]), Number(m[3]) * 60 + Number(m[4])]] : [];
  });
}

/** 화면 표시용. 자정을 넘기면 "다음 날 02:00". */
export function hoursLabel(day: string | null | undefined): string {
  if (day === null) return "휴무";
  if (day === "00:00-24:00") return "24시간";
  return openWindows(day)
    .map(([o, c]) => `${fmt(o)}~${c > 24 * 60 ? `다음 날 ${fmt(c - 24 * 60)}` : fmt(c)}`)
    .join(", ");
}
