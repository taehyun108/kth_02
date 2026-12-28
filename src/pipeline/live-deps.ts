import "server-only";
import type { PipelineDeps } from "./run";
import type { GeoContext, TripQuery } from "@/agents/types";
import { resolveContextLive } from "@/agents/fetchers/context";
import { resolveContextFromCatalog, resolveContextOffline } from "@/agents/offline/geocode";
import { dateHolidaysReader } from "@/agents/offline/holidays";
import { discoverRestaurants, discoverHotels, restaurantScore } from "@/agents/fetchers/osm-discovery";
import { attachVoyageFood, buildRestaurantFacts, buildHotelFacts, type RestaurantSeed } from "@/agents/poi-build";
import { addExtras } from "@/agents/fetchers/place-extras";
import { officialSiteNames } from "@/agents/fetchers/official-site";
import { voyageListings } from "@/agents/fetchers/wikivoyage";
import type { VoyageListing } from "@/agents/wikivoyage-parse";
import { corroborate } from "@/core/verification/verifier";
import { haversineMeters } from "@/lib/geo";
import { collectPois } from "./collect-pois";
import { liveCurrencyReaders } from "@/agents/fetchers/currency";
import { liveWeatherReaders } from "@/agents/fetchers/weather";
import { liveLogisticsReaders } from "@/agents/fetchers/logistics";
import { matrixWithFallback } from "@/agents/fetchers/routing";
import { currencyAgent } from "@/agents/currency-agent";
import { weatherAgent } from "@/agents/weather-agent";
import { logisticsAgent } from "@/agents/logistics-agent";
import { routeAgent } from "@/agents/route-agent";
import { cachedVerify } from "@/db/repo";
import { mapFact, unverified } from "@/core/factory/make-fact";
import type { VerifiedFact } from "@/core/types/verified-fact";
import type { CurrencyInfo as CurrencyInfoType, GeoPoint, Poi, Restaurant } from "@/core/types/domains";
import { CurrencyInfoSchema, LogisticsInfoSchema } from "@/core/schema/domains.schema";

/**
 * 실 소스로 구성한 파이프라인 의존성 (§5 폴백 조합, 키 불필요).
 * 최적화: 안정적 도메인(환율/입국정보)은 cachedVerify 로 도메인별 TTL 캐시 + 감사 로그.
 * 네트워크 차단 환경에서는 각 collect 가 예외/빈값을 반환하고 파이프라인이 정직히 표기.
 */
/**
 * 온라인 지오코딩 우선, 실패/지연 시 오프라인(GeoNames 번들) 폴백.
 * Nominatim 이 클라우드에서 느리거나 막혀도, 6초 안에 오프라인으로 확실히 컨텍스트를
 * 확보한다(느린 Nominatim 때문에 상위 safe(8s) 캡에 걸려 빈 일정이 나오던 문제 해결).
 */
async function resolveContextResilient(city: string, q: TripQuery): Promise<GeoContext> {
  const known = resolveContextFromCatalog(city, q);
  if (known) return known;
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 6_000));
  try {
    const live = await Promise.race([resolveContextLive(city, q), timeout]);
    if (live) return live;
  } catch {
    // 온라인 실패 → 오프라인
  }
  return resolveContextOffline(city, q); // 번들 데이터(무네트워크) — 주요 도시 즉시 확보
}

/** 나라별로 현지에서 먹을 만한 요리(OSM cuisine 값). 다른 나라 요리보다 먼저 권한다. */
const LOCAL_CUISINE: Record<string, RegExp> = {
  JP: /japanese|sushi|ramen|soba|udon|tempura|tonkatsu|izakaya|yakitori|yakiniku|okonomiyaki|takoyaki|donburi|unagi|eel|kaiseki|shabu|sukiyaki|monja|curry_rice|seafood|gyudon|teppanyaki/,
  KR: /korean|barbecue|seafood|noodle|bibimbap|bulgogi|chicken/,
  TW: /taiwanese|chinese|dumpling|noodle|hotpot|hot_pot|beef_noodle|dim_sum/,
  CN: /chinese|dumpling|noodle|hotpot|hot_pot|dim_sum|cantonese|sichuan|shanghai/,
  HK: /chinese|cantonese|dim_sum|noodle|seafood/,
  VN: /vietnamese|pho|noodle|seafood/,
  TH: /thai|noodle|seafood/,
  SG: /singaporean|chinese|malay|indian|seafood|noodle|asian/,
  MY: /malay|chinese|indian|seafood|asian/,
  ID: /indonesian|balinese|seafood|asian/,
  PH: /filipino|seafood|barbecue/,
  FR: /french|crepe|bistro|brasserie/,
  IT: /italian|pizza|pasta/,
  ES: /spanish|tapas|catalan|paella|basque|seafood/,
  PT: /portuguese|seafood/,
  DE: /german|bavarian/,
  GB: /british|english|fish_and_chips|pub/,
  TR: /turkish|kebab/,
  GR: /greek|seafood/,
};

/** 현지 요리만 파는 식당인지. 요리 종류가 여럿이면 모두 현지 요리여야 한다. */
function isLocal(s: RestaurantSeed, country: string): boolean {
  const re = LOCAL_CUISINE[country];
  return !!re && !!s.cuisine && s.cuisine.toLowerCase().split(/[;,]/).every((c) => re.test(c.trim()));
}

/** 서로 가까운 지점은 하나로 줄여 조회할 곳을 n 개 이내로 만든다. */
function spread(points: GeoPoint[], n: number): GeoPoint[] {
  const out: GeoPoint[] = [];
  for (const p of points) if (out.length < n && out.every((o) => haversineMeters(o, p) > 600)) out.push(p);
  return out;
}

export function liveDeps(): PipelineDeps {
  // 여행 안내는 관광지와 식당이 함께 쓰므로 도시마다 한 번만 받는다.
  const voyage = new Map<string, Promise<VoyageListing[]>>();
  const voyageOf = (ctx: GeoContext) => {
    const key = `${ctx.center.lat},${ctx.center.lng}`;
    const p = voyage.get(key) ?? voyageListings(ctx.center);
    p.catch(() => {}); // 기다리는 쪽에서 각자 처리한다
    voyage.set(key, p);
    return p;
  };
  return {
    resolveContext: resolveContextResilient,

    collectPois: (ctx, q) => collectPois(ctx, q, voyageOf(ctx)),

    collectFood: async (ctx, q, near) => {
      // 방문지에서 걸어갈 만한 식당을 먼저 찾고, 너무 적으면 도심 전체로 넓힌다.
      const spots = spread(near, 14);
      const [close, listings] = await Promise.all([
        spots.length > 0 ? discoverRestaurants(spots, 700, true) : [],
        voyageOf(ctx).catch(() => []),
      ]);
      let seeds = close;
      if (seeds.length < 12) {
        const wide = await discoverRestaurants([ctx.center], 5000, false);
        seeds = [...close, ...wide.filter((w) => !close.some((c) => c.name === w.name))];
      }
      const all = attachVoyageFood(seeds, listings).sort((a, b) => restaurantScore(b) - restaurantScore(a));
      const local = all.filter((s) => isLocal(s, ctx.country_code));
      const ranked = local.length >= 25 ? local : [...local, ...all.filter((s) => !local.includes(s))];
      return buildRestaurantFacts(ranked.slice(0, 160), { date: q.start_date, currency: ctx.currency_code });
    },

    confirmPlaces: async (facts) => {
      const at = new Date().toISOString();
      const extras = addExtras(facts.map((f) => f.value!)).catch(() => facts.map((f) => f.value!));
      const checked = await Promise.all(
        facts.map(async (f) => {
          const v = f.value;
          const url = v?.details?.website;
          if (!v || !url) return f;
          const names = [v.name, v.name_en, v.name_ko].filter((n): n is string => !!n);
          const found = await officialSiteNames(url, names);
          return found
            ? corroborate(f, [
                { name: "공식 사이트", url: found, tier: 1, retrieved_at: at, excerpt: "사이트가 열리고 장소 이름이 있음" },
              ])
            : f;
        }),
      );
      const values = await extras;
      return checked.map((f, i) => mapFact(f as VerifiedFact<Poi | Restaurant>, () => values[i]!) as typeof f);
    },

    collectHotels: async (ctx) => {
      const seeds = await discoverHotels(ctx.center).catch(() => []);
      return buildHotelFacts(seeds);
    },

    collectCurrency: async (ctx) => {
      // 국내여행(원화)은 환전이 없으므로 환율 조회를 생략.
      if (ctx.currency_code === "KRW") {
        return unverified<CurrencyInfoType>("국내여행 — 원화 기준(환전 불필요)");
      }
      return cachedVerify({
        key: `currency:${ctx.currency_code}`,
        domain: "currency",
        agent: "currency-agent",
        valueSchema: CurrencyInfoSchema,
        produce: () => currencyAgent({ code: ctx.currency_code }, liveCurrencyReaders),
      }) as ReturnType<PipelineDeps["collectCurrency"]>;
    },

    collectWeather: (ctx, start, end) =>
      weatherAgent({ center: ctx.center, start_date: start, end_date: end }, liveWeatherReaders),

    // 항공: 키 없이 쓸 수 있는 스케줄 소스가 없어 조회하지 않는다. 도착·출발 시각은
    // 사용자 입력(TripQuery.arrival_time/departure_time)으로 일정에 반영한다.
    collectFlights: async () => [],

    collectLogistics: async (ctx, q) =>
      cachedVerify({
        key: `logistics:${ctx.country_code}:${q.start_date}:${q.end_date}`,
        domain: "logistics",
        agent: "logistics-agent",
        valueSchema: LogisticsInfoSchema,
        produce: () =>
          logisticsAgent(
            {
              country_code: ctx.country_code,
              year: Number(q.start_date.slice(0, 4)),
              start_date: q.start_date,
              end_date: q.end_date,
            },
            // 온라인 2소스 + 오프라인 date-holidays → 독립 3소스 교차검증 가능
            [...liveLogisticsReaders, dateHolidaysReader],
          ),
      }) as ReturnType<PipelineDeps["collectLogistics"]>,

    buildRoute: (places, days, mode) =>
      routeAgent({ places, days, mode }, matrixWithFallback()),
  };
}
