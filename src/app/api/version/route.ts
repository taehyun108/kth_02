import { NextResponse } from "next/server";
import { APP_VERSION } from "@/lib/app-version";

export const dynamic = "force-dynamic";

/** GET /api/version — 지금 배포된 버전. 오래 열어 둔 화면이 새 버전을 불러올지 정하는 데 쓴다. */
export function GET() {
  return NextResponse.json({ version: APP_VERSION }, { headers: { "cache-control": "no-store" } });
}
