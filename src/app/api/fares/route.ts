import { NextResponse } from "next/server";
import { z } from "zod";
import { FARE_CACHE_SEC, searchFares } from "@/agents/fetchers/fares";
import { clientKey, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 60;

const Iata = z.string().regex(/^[A-Z]{3}$/);
const Query = z
  .object({
    from: Iata,
    to: Iata,
    depart: z.iso.date(),
    back: z.iso.date(),
    stops: z.enum(["nonstop", "any"]),
  })
  .refine((q) => q.from !== q.to && q.depart <= q.back);

/** GET /api/fares — 직항을 우선해 왕복 최저가를 찾는다. */
export async function GET(req: Request) {
  const parsed = Query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return NextResponse.json({ error: "invalid query" }, { status: 422 });
  const rl = rateLimit(`fares:${clientKey(req)}`, 10);
  if (!rl.ok) return NextResponse.json({ error: "rate limited" }, { status: 429, headers: { "retry-after": String(rl.retryAfterSec) } });
  const { stops, ...trip } = parsed.data;
  const found = await searchFares(trip, stops);
  if (!found) return NextResponse.json({ error: "unavailable" }, { status: 502 });
  return NextResponse.json(found, { headers: { "cache-control": `public, max-age=600, s-maxage=${FARE_CACHE_SEC}` } });
}
