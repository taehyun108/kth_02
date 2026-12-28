import { NextResponse } from "next/server";
import { z } from "zod";
import { searchPlace } from "@/agents/fetchers/place-search";
import { clientKey, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Query = z.object({
  q: z.string().trim().min(2).max(80),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});

/** GET /api/place?q=&lat=&lng= — 일정에 직접 더할 장소를 이름으로 찾는다. */
export async function GET(req: Request) {
  const rl = rateLimit(`place:${clientKey(req)}`, 30);
  if (!rl.ok) return NextResponse.json({ error: "rate limited" }, { status: 429, headers: { "retry-after": String(rl.retryAfterSec) } });
  const parsed = Query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return NextResponse.json({ error: "invalid query" }, { status: 422 });
  const { q, lat, lng } = parsed.data;
  const found = await searchPlace(q, { lat, lng });
  // 찾는 곳이 모두 응답하지 않은 것과 결과가 없는 것을 구분한다
  return found ? NextResponse.json({ places: found }) : NextResponse.json({ error: "unavailable" }, { status: 502 });
}
