import "server-only";
import { ProxyAgent, Agent, setGlobalDispatcher } from "undici";

/**
 * 프록시 인지 HTTP 계층.
 * 이 실행 환경의 아웃바운드 HTTPS 는 HTTPS_PROXY 를 경유한다. Node 의 전역 fetch(undici)
 * 는 프록시 환경변수를 자동 인식하지 않으므로 전역 디스패처를 명시적으로 설정한다.
 * TLS 신뢰는 NODE_EXTRA_CA_CERTS(프록시 CA 번들)로 이미 구성되어 있다.
 */
let configured = false;
export function ensureDispatcher(): void {
  if (configured) return;
  const proxy = process.env.HTTPS_PROXY ?? process.env.https_proxy;
  if (proxy) {
    setGlobalDispatcher(new ProxyAgent({ uri: proxy }));
  } else {
    setGlobalDispatcher(new Agent());
  }
  configured = true;
}

export interface FetchJsonOptions {
  timeoutMs?: number;
  headers?: Record<string, string>;
  /** 이 시간(초) 동안 같은 주소를 다시 묻지 않는다. 성공한 응답만 보관된다. */
  cacheSec?: number;
  /** 답이 더 필요 없을 때 요청을 끊는다. */
  signal?: AbortSignal;
}

/** 위키미디어는 한 번에 3건 이하로 요청해 달라고 한다. 넘치는 요청은 차례를 기다린다. */
const WIKIMEDIA = /^https:\/\/[\w.-]+\.(wikipedia|wikidata|wikivoyage|wikimedia)\.org\//;
const MAX_WIKIMEDIA = 3;
let active = 0;
const waiting: (() => void)[] = [];
async function inTurn<T>(run: () => Promise<T>): Promise<T> {
  if (active >= MAX_WIKIMEDIA) await new Promise<void>((r) => waiting.push(r));
  else active++;
  try {
    return await run();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else active--;
  }
}

/** JSON GET. 실패 시 throw. retrieved_at 은 호출부에서 기록. */
export async function fetchJson<T = unknown>(
  url: string,
  opts: FetchJsonOptions = {},
): Promise<T> {
  return WIKIMEDIA.test(url) ? inTurn(() => getJson<T>(url, opts, true)) : getJson<T>(url, opts, false);
}

async function getJson<T>(url: string, opts: FetchJsonOptions, wikimedia: boolean): Promise<T> {
  ensureDispatcher();
  const limit = opts.timeoutMs ?? 12_000;
  const until = Date.now() + limit;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), limit);
  // 백과사전 자료는 따로 정하지 않아도 하루 동안 다시 묻지 않는다(요청 제한을 아끼고 빨라진다)
  const cacheSec = opts.cacheSec ?? (wikimedia ? 86_400 : 0);
  const get = () =>
    fetch(url, {
      signal: opts.signal ? AbortSignal.any([ctrl.signal, opts.signal]) : ctrl.signal,
      headers: {
        accept: "application/json",
        "user-agent": "TripVerify/1.0 (https://github.com/taehyun108/kth_02)",
        ...opts.headers,
      },
      ...(cacheSec ? { next: { revalidate: cacheSec } } : {}),
    });
  try {
    let res = await get();
    if (res.status === 429 || res.status === 503) {
      // 서버가 기다리라고 한 만큼 기다렸다가 한 번만 다시 묻는다. 제한 시간을 넘기면 포기한다.
      const wait = (Number(res.headers.get("retry-after")) || 5) * 1000;
      if (Date.now() + wait < until - 500) {
        await res.body?.cancel();
        await new Promise((r) => setTimeout(r, wait));
        res = await get();
      }
    }
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export interface FetchTextOptions {
  timeoutMs: number;
  maxBytes: number;
  /** 요청할 주소와 이동한 주소를 매번 검사한다(외부 데이터에 적힌 주소라 그대로 믿지 않는다). */
  allow: (url: string) => boolean;
}

/** 웹페이지 앞부분을 글자로 읽는다. 열리지 않으면 null. */
export async function fetchText(url: string, opts: FetchTextOptions): Promise<{ url: string; text: string } | null> {
  ensureDispatcher();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs);
  try {
    let at = url;
    for (let hop = 0; hop < 4; hop++) {
      if (!opts.allow(at)) return null;
      const res = await fetch(at, {
        signal: ctrl.signal,
        redirect: "manual",
        headers: { accept: "text/html", "user-agent": "Mozilla/5.0 (compatible; TripVerify/0.1)" },
      });
      const next = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
      if (next) {
        await res.body?.cancel();
        at = new URL(next, at).href;
        continue;
      }
      const type = res.headers.get("content-type") ?? "";
      if (!res.ok || !res.body || !/html|text/.test(type)) return null;
      const chunks: Uint8Array[] = [];
      let size = 0;
      const reader = res.body.getReader();
      while (size < opts.maxBytes) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        size += value.length;
      }
      await reader.cancel().catch(() => {});
      return { url: at, text: decode(Buffer.concat(chunks), type) };
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function decode(buf: Uint8Array, contentType: string): string {
  const head = new TextDecoder("latin1").decode(buf.subarray(0, 2048));
  const charset = /charset=["']?([\w-]+)/i.exec(contentType)?.[1] ?? /charset=["']?([\w-]+)/i.exec(head)?.[1] ?? "utf-8";
  try {
    return new TextDecoder(charset).decode(buf);
  } catch {
    return new TextDecoder().decode(buf);
  }
}

export function nowISO(): string {
  return new Date().toISOString();
}
