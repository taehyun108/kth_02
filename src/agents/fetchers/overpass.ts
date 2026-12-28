import "server-only";
import { unstable_cache } from "next/cache";
import { fetchJson } from "@/lib/http";
import { firstAnswer } from "@/lib/hedge";

export interface OverpassEl {
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}
interface OverpassResp {
  elements: OverpassEl[];
  /** 시간 초과 등 오류가 나면 채워진다. */
  remark?: string;
}

/** Overpass 공개 서버들. 앞 서버가 늦거나 실패하면 다음 서버에도 물어 먼저 온 답을 쓴다. */
const MIRRORS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];
const HEDGE_MS = 2_500;
const TIMEOUT_MS = 9_000;
/** 세 서버가 모두 실패한 직후에는 이만큼만 기다린다. 일정 생성 시간을 빈 응답에 쓰지 않기 위해서다. */
const TIMEOUT_DOWN_MS = 4_000;
const DOWN_FOR_MS = 30_000;
const CACHE_SEC = 86_400;
let downUntil = 0;

/** 여러 조건의 합집합 조회. 모든 서버가 실패하면 null. 성공한 답은 하루 동안 다시 묻지 않는다. */
export async function overpassUnion(statements: string[], limit: number): Promise<OverpassEl[] | null> {
  const q = `[out:json][timeout:10];(${statements.join("")});out center tags ${limit};`;
  try {
    return await cached(q);
  } catch {
    return null;
  }
}

async function ask(q: string): Promise<OverpassEl[]> {
  const down = Date.now() < downUntil;
  try {
    const els = await firstAnswer(
      MIRRORS.map((mirror) => async (signal: AbortSignal) => {
        const data = await fetchJson<OverpassResp>(`${mirror}?data=${encodeURIComponent(q)}`, {
          timeoutMs: down ? TIMEOUT_DOWN_MS : TIMEOUT_MS,
          signal,
        });
        if (!data.elements || (data.elements.length === 0 && data.remark)) throw new Error("overpass error");
        return data.elements;
      }),
      down ? 500 : HEDGE_MS,
    );
    downUntil = 0;
    return els.map(slim);
  } catch (e) {
    downUntil = Date.now() + DOWN_FOR_MS;
    throw e;
  }
}

// 실패(예외)는 보관되지 않는다
const inNext = unstable_cache(ask, ["overpass-v1"], { revalidate: CACHE_SEC });
const cached = (q: string) => (process.env.NEXT_RUNTIME ? inNext(q) : ask(q));

/** 쓰지 않는 다른 언어 이름을 빼서 보관 용량(한 건 2MB)을 넘지 않게 한다. */
export function slim(el: OverpassEl): OverpassEl {
  if (!el.tags) return el;
  const tags = Object.fromEntries(Object.entries(el.tags).filter(([k]) => !/^(?:\w+_)?name:(?!en$|ko$)/.test(k)));
  return { ...el, tags };
}
