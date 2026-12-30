import "server-only";
import type { GeoContext, TripQuery } from "@/agents/types";
import type { Poi } from "@/core/types/domains";
import type { VerifiedFact } from "@/core/types/verified-fact";
import { attachOsm, mergeCandidates, pickCandidates, stillOpen, type WikiPlace } from "@/agents/candidates";
import { discoverPois, osmByWikidata, tagRichness, wikiNearbyWide } from "@/agents/fetchers/osm-discovery";
import { fetchKoreanExtracts, wikiDescriptions, type KoreanPage, type WikiDesc } from "@/agents/fetchers/wiki-desc";
import { wikiPlacesByFame } from "@/agents/fetchers/wiki-fame";
import { voyageListings } from "@/agents/fetchers/wikivoyage";
import { closedOn } from "@/catalog/admissions";
import { isGenericIntro } from "@/agents/poi-select";
import { buildPoiFacts } from "@/agents/poi-build";
import type { VoyageListing } from "@/agents/wikivoyage-parse";
import { dayCount } from "@/agents/schema";

const orElse = <T>(p: Promise<T>, fallback: T, ms: number): Promise<T> =>
  Promise.race([p.catch(() => fallback), new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);

/**
 * 한 도시의 관광지 후보를 모아 검증 FACT 로 만든다.
 * 1) 위키백과(한·영) 언급 순위, 여행 안내, 지도에서 후보를 모으고 같은 장소끼리 합친다.
 * 2) 유명도와 여행 목적으로 고른 뒤, 고른 곳만 설명과 지도 정보를 더 가져온다.
 */
export async function collectPois(
  ctx: GeoContext,
  q: TripQuery,
  voyage: Promise<VoyageListing[]>,
): Promise<VerifiedFact<Poi>[]> {
  const days = Math.max(1, Math.round(dayCount(q.start_date, q.end_date) / Math.max(q.destinations.length, 1)));
  // 하루 5~6곳 + 휴무일·동선이 맞지 않을 때 바꿔 넣을 여유분
  const limit = Math.min(days * 6 + 6, 42);

  const [ko, en, listings, osm] = await Promise.all([
    orElse(wikiPlacesByFame("ko", ctx.center), [], 9_000),
    orElse(wikiPlacesByFame("en", ctx.center), [], 9_000),
    orElse(voyage, [], 10_000),
    orElse(discoverPois(ctx.center), [], 10_000),
  ]);
  let wiki: WikiPlace[] = en;
  if (ko.length === 0 && en.length === 0) {
    const near = await orElse(wikiNearbyWide(ctx.center), [], 4_000);
    wiki = near.map((w) => ({ title_en: w.title, location: w.location }));
  }

  osm.sort((a, b) => tagRichness(b.tags) - tagRichness(a.tags));
  const all = mergeCandidates({ ko, en: wiki, voyage: listings, osm });
  const picked = pickCandidates(all, {
    center: ctx.center,
    ...(q.concept ? { concept: q.concept } : {}),
    styles: q.style,
    children: q.party.children,
    days,
    limit: limit + 8,
  });

  const koTitles = picked.flatMap((s) => (s.title_ko ? [s.title_ko] : []));
  const enTitles = picked.flatMap((s) => (!s.title_ko && (s.title_en ?? s.name_en) ? [s.title_en ?? s.name_en!] : []));
  const unmapped = picked.flatMap((s) => (s.wikidata && !s.tags ? [s.wikidata] : []));
  const [koText, enText, more] = await Promise.all([
    orElse(fetchKoreanExtracts(koTitles), new Map<string, KoreanPage>(), 5_500),
    orElse(wikiDescriptions(enTitles), new Map<string, WikiDesc>(), 5_500),
    orElse(osmByWikidata(unmapped, ctx.center), [], 5_500),
  ]);
  more.sort((a, b) => tagRichness(b.tags) - tagRichness(a.tags));

  const final = picked
    .map((s) => {
      const o = s.wikidata ? more.find((m) => m.wikidata === s.wikidata) : undefined;
      if (o) attachOsm(s, o);
      const d = enText.get(s.title_en ?? s.name_en ?? "");
      const ko = s.title_ko ? koText.get(s.title_ko) : undefined;
      const description = ko?.extract || (isGenericIntro(d?.extract) ? undefined : d?.extract);
      const image = ko?.image ?? d?.image;
      if (image) s.image = image;
      if (description) s.description = description;
      if (d?.title_ko) Object.assign(s, { title_ko: d.title_ko, name_ko: s.name_ko ?? d.title_ko });
      return s;
    })
    .filter((s) => stillOpen(s) && !closedOn(s, ctx.country_code, q.start_date))
    .slice(0, limit);
  return buildPoiFacts(final, { date: q.start_date, currency: ctx.currency_code });
}
