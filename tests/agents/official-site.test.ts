import { afterEach, describe, it, expect, vi } from "vitest";
import { isOfficialUrl, officialSiteNames } from "@/agents/fetchers/official-site";
import { corroborate } from "@/core/verification/verifier";
import { verified } from "@/core/factory/make-fact";

const html = (body: string) => new Response(body, { headers: { "content-type": "text/html; charset=utf-8" } });
afterEach(() => vi.unstubAllGlobals());

describe("공식 사이트 확인", () => {
  it("내부 주소·백과사전·후기 사이트는 받지 않는다", () => {
    for (const u of ["http://127.0.0.1/", "http://169.254.169.254/", "http://localhost/", "http://a.internal/", "ftp://a.com/", "https://a.com:8080/", "https://ja.wikipedia.org/wiki/x", "https://www.facebook.com/x"])
      expect(isOfficialUrl(u)).toBe(false);
    expect(isOfficialUrl("https://www.tokyotower.co.jp/")).toBe(true);
  });

  it("열린 페이지에 이름이 있을 때만 확인으로 친다", async () => {
    vi.stubGlobal("fetch", async () => html("<title>東京タワー（TOKYO TOWER）オフィシャルサイト</title>"));
    expect(await officialSiteNames("https://www.tokyotower.co.jp/", ["東京タワー"])).toBe("https://www.tokyotower.co.jp/");
    expect(await officialSiteNames("https://www.tokyotower.co.jp/", ["浅草寺", "Sensō-ji"])).toBeNull();
    vi.stubGlobal("fetch", async () => new Response("", { status: 404 }));
    expect(await officialSiteNames("https://www.tokyotower.co.jp/", ["東京タワー"])).toBeNull();
  });

  it("허용하지 않는 주소로 넘기면 따라가지 않는다", async () => {
    const f = vi.fn(async () => new Response(null, { status: 302, headers: { location: "http://169.254.169.254/" } }));
    vi.stubGlobal("fetch", f);
    expect(await officialSiteNames("https://a.co.jp/", ["東京タワー"])).toBeNull();
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe("corroborate", () => {
  const at = "2026-12-28T00:00:00Z";
  const src = (name: string, url: string, tier: 1 | 2 = 2) => ({ name, url, tier, retrieved_at: at });
  const fact = verified({
    value: "x",
    confidence: "medium",
    sources: [src("위키백과", "https://ko.wikipedia.org/wiki/x"), src("OSM", "https://www.openstreetmap.org/")],
    verification: { passes_completed: 2, agree_count: 2, checked_at: at },
  });
  it("독립된 공식 사이트가 더해지면 세 곳 확인이 된다", () => {
    expect(corroborate(fact, [src("공식 사이트", "https://x.co.jp/", 1)])).toMatchObject({ confidence: "high", verification: { agree_count: 3 } });
  });
  it("같은 재단의 출처는 목록에만 더한다", () => {
    const f = corroborate(fact, [src("Wikivoyage", "https://en.wikivoyage.org/wiki/x")]);
    expect(f).toMatchObject({ confidence: "medium", verification: { agree_count: 2 } });
    expect(f.sources).toHaveLength(3);
  });
});
