import { NextResponse } from "next/server";
import { liveRate } from "@/agents/live-currency";
import { clientKey, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/rates?code=JPY — 보던 일정의 환율을 지금 값으로 바꿀 때 쓴다. code 는 여러 번 적을 수 있다. */
export async function GET(req: Request) {
  const rl = rateLimit(`rates:${clientKey(req)}`);
  if (!rl.ok) return NextResponse.json({ error: "rate limited" }, { status: 429, headers: { "retry-after": String(rl.retryAfterSec) } });
  const codes = [...new Set(new URL(req.url).searchParams.getAll("code"))];
  if (codes.length === 0 || codes.length > 5 || codes.some((c) => !/^[A-Z]{3}$/.test(c))) {
    return NextResponse.json({ error: "invalid code" }, { status: 422 });
  }
  const rates = (await Promise.all(codes.map(liveRate))).filter((f) => f.value !== null);
  return NextResponse.json({ rates }, { status: rates.length > 0 ? 200 : 502, headers: { "cache-control": "no-store" } });
}
