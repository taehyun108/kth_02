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
  for (const rule of splitRules(text)) {
    if (/^(ph|sh)\b/.test(rule)) continue; // 공휴일 규칙은 일반 요일에 영향이 없다
    const season = splitSeason(rule);
    if (!season) return undefined;
    if (season.ranges.length > 0) {
      if (!date) return undefined;
      // 특정한 하루만 쉬는 규칙은 요일표로 옮길 수 없다. 그날이 여행 날짜일 때만 적용한다.
      if (!season.ranges.some((r) => inSeason(r, date))) {
        if (parseTimes(season.rest.replace(DAYS_PREFIX, "").trim()) === undefined) return undefined;
        matched = true; // 읽은 규칙이 모두 다른 계절이면 이 날짜에는 열지 않는다
        continue;
      }
    }
    const m = DAYS_PREFIX.exec(season.rest)!;
    const days = m[1]!.trim() ? parseDays(m[1]!) : [0, 1, 2, 3, 4, 5, 6];
    const hours = parseTimes(season.rest.slice(m[0].length).trim());
    if (!days || hours === undefined) return undefined;
    for (const d of days) week[d] = hours;
    matched = true;
  }
  // 규칙에 없는 요일은 쉬는 날이다(OSM 규약).
  return matched ? week.map((h) => h ?? null) : undefined;
}

const DAYS_PREFIX = /^((?:(?:su|mo|tu|we|th|fr|sa|ph|sh)(?![a-z])[\s,:-]*)*)/;

/** 규칙 나누기. "20:00-21:00, PH off" 나 "…-17:00, Sa 10:00-14:00" 처럼 쉼표로 이은 규칙도 가른다. */
function splitRules(text: string): string[] {
  return text
    .replace(/[\s,]+;/g, ";")
    .replace(new RegExp(`(\\d:\\d\\d|off|closed)\\s*,\\s*(?=(?:su|mo|tu|we|th|fr|sa|ph|sh|${MON})\\b)`, "g"), "$1;")
    .split(";")
    .map((r) => r.trim())
    .filter(Boolean);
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
    .replace(/\b(\d{1,2})\.(\d{2})\b/g, "$1:$2")
    .replace(/\bfrom (\d{1,2}:\d{2}) (?:to|until|till) (?=\d{1,2}:\d{2})/g, "$1-")
    .replace(/\b(daily|every day|everyday)\b:?/g, "")
    // 입장 마감·예외 안내는 시간표가 아니므로 뗀다
    .replace(/\([^()]*\)/g, " ")
    .replace(/(\d:\d{2})\s*(?:&|and)\s*(?=\d{1,2}:\d{2})/g, "$1,")
    .replace(/\b(su|mo|tu|we|th|fr|sa) (?:to|through) (?=(?:su|mo|tu|we|th|fr|sa)\b)/g, "$1-")
    .replace(/\b(\d{1,2}:\d{2} ?- ?\d{1,2})(?![\d:])/g, "$1:00")
    // "closed 1 jan, easter sun, 25 dec" 는 하루짜리 규칙으로, "closed tu" 는 "tu closed" 로 바꾼다
    .replace(new RegExp(`\\bclosed ((?:(?:easter(?: su)?|\\d{1,2} (?:${MON})|(?:${MON}) \\d{1,2}|and|&)[\\s,]*)+)`, "g"), (_, list: string) =>
      [...list.matchAll(new RegExp(`(\\d{1,2}) (${MON})|(${MON}) (\\d{1,2})`, "g"))]
        .map((m) => `;${m[2] ?? m[3]} ${m[1] ?? m[4]} off;`)
        .join(""),
    )
    .replace(/\bclosed ((?:(?:su|mo|tu|we|th|fr|sa)\b[\s,-]*)+)/g, "; $1 closed;")
    .replace(/[,;.]?\s*\b(last (?:entry|admission|entrance))\b[^;]*/g, "")
    .replace(/\bclosed except public holidays\b/g, "closed")
    .replace(/\.$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

interface Season {
  from: number; // MMDD
  to: number;
}

/** 앞의 기간을 떼어 낸다: "Nov-Feb 09:00-16:00", "Apr 01-Sep 30: …", "Nov 01-Jan 06,Mar Th-Sa …". */
function splitSeason(rule: string): { ranges: Season[]; rest: string } | null {
  const one = `(${MON})(?: (\\d{1,2})(?!\\d|:))?(?: ?- ?(?:(${MON})(?: (\\d{1,2})(?!\\d|:))?|(\\d{1,2})(?!\\d|:)))?`;
  const ranges: Season[] = [];
  let rest = rule;
  for (;;) {
    const m = new RegExp(`^${one}(?:\\s*,\\s*(?=(?:${MON})\\b)|\\s*:\\s*|\\s+|$)`).exec(rest);
    if (!m) break;
    const from = MONTHS.indexOf(m[1]!) + 1;
    const to = m[3] ? MONTHS.indexOf(m[3]) + 1 : from;
    const lastDay = m[4] ?? m[5] ?? (m[2] && !m[3] ? m[2] : 31);
    ranges.push({ from: from * 100 + Number(m[2] ?? 1), to: to * 100 + Number(lastDay) });
    rest = rest.slice(m[0].length);
  }
  // 문장 중간에 월 이름이 있거나 연도로 시작하면 읽지 않는다
  return new RegExp(`\\b(${MON})\\b|^\\d{4}\\b`).test(rest) ? null : { ranges, rest: rest.trim() };
}

function inSeason(r: Season, date: string): boolean {
  const d = Number(date.slice(5, 7)) * 100 + Number(date.slice(8, 10));
  return r.from <= r.to ? d >= r.from && d <= r.to : d >= r.from || d <= r.to;
}

function parseDays(text: string): number[] | null {
  const out: number[] = [];
  for (const part of text.replace(/[\s,:]+$/, "").split(/\s*,\s*|\s+/).filter(Boolean)) {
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

const KO: Record<string, string> = {
  su: "일", mo: "월", tu: "화", we: "수", th: "목", fr: "금", sa: "토",
  ph: "공휴일", sh: "방학", off: "휴무", closed: "휴무", sunrise: "해 뜰 때", sunset: "해 질 때", dawn: "새벽", dusk: "해 질 녘",
  daily: "매일", easter: "부활절",
};

/** 요일표로 풀지 못한 원문을 한국어 표기로 바꾼다. 뜻은 그대로 두고 낱말만 옮긴다. */
export function koreanHours(raw: string): string {
  const ko = raw
    .replace(/\b(Sun|Mon|Tue|Wed|Thu|Fri|Sat)(?:s|rs|[a-z]*day)?\b/gi, (d) => d.slice(0, 2))
    .replace(new RegExp(`\\b(${MON})[a-z]*\\b(?: (\\d{1,2})(?!\\d|:))?`, "gi"), (_, m: string, d: string | undefined) =>
      `${MONTHS.indexOf(m.toLowerCase()) + 1}월${d ? ` ${Number(d)}일` : ""}`,
    )
    .replace(/\b[a-z]{2,7}\b/gi, (w) => KO[w.toLowerCase()] ?? w)
    .replace(/(\S)\s*-\s*(?=\S)/g, "$1~")
    .replace(/\s*;\s*/g, " / ");
  // 영어 문장이면 반만 옮긴 글이 되므로 원문을 그대로 둔다
  return /[a-z]{2,}/i.test(ko) ? raw : ko;
}

/** 영어 문장에서 쉬는 요일만 확실히 읽는다: "closed Mon" → "월요일 휴무". */
export function closedDaysKo(raw: string): string {
  const m = /\bclosed (?:on )?(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b(?!\s*(?:-|–|to|and|&|,\s*(?:sun|mon|tue|wed|thu|fri|sat)))/i.exec(raw);
  return m ? `${KO[m[1]!.slice(0, 2).toLowerCase()]}요일 휴무.` : "";
}
