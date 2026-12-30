import "server-only";
import { CurrencyInfoSchema } from "@/core/schema/domains.schema";
import type { CurrencyInfo } from "@/core/types/domains";
import type { VerifiedFact } from "@/core/types/verified-fact";
import { cachedVerify } from "@/db/repo";
import { currencyAgent } from "./currency-agent";
import { liveCurrencyReaders } from "./fetchers/currency";

/** 지금 받을 수 있는 가장 최근 환율. 10분 안에 받은 값이 있으면 그대로 쓴다. */
export function liveRate(code: string): Promise<VerifiedFact<CurrencyInfo>> {
  return cachedVerify({
    key: `currency:${code}`,
    domain: "currency",
    agent: "currency-agent",
    valueSchema: CurrencyInfoSchema,
    produce: () => currencyAgent({ code }, liveCurrencyReaders),
  }) as Promise<VerifiedFact<CurrencyInfo>>;
}
