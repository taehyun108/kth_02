import { countryOf } from "@/catalog";
import type { CurrencyInfo } from "@/core/types/domains";
import type { Itinerary } from "@/core/types/itinerary";
import type { VerifiedFact } from "@/core/types/verified-fact";
import { currencyOf } from "./currency";

/** 일정의 도시가 속한 나라. */
export function cityCountry(it: Itinerary, city: string): string | undefined {
  return it.cities.find((c) => c.name === city)?.country_code ?? countryOf(city) ?? it.country_code;
}

/** 일정에 필요한 외화 코드(원화 제외). */
export function neededCodes(it: Itinerary): string[] {
  const all = it.days.map((d) => currencyOf(cityCountry(it, d.city)));
  return [...new Set(all.filter((c): c is string => !!c && c !== "KRW"))];
}

/** 일정에 쓰는 통화의 환율만. 다른 나라 돈의 환율이 저장돼 있으면 버린다. */
export function ratesOf(it: Itinerary): VerifiedFact<CurrencyInfo>[] {
  const need = neededCodes(it);
  return [it.currency, ...(it.currencies ?? [])].filter(
    (f, i, all): f is VerifiedFact<CurrencyInfo> => !!f?.value && need.includes(f.value.code) && all.findIndex((o) => o?.value?.code === f.value!.code) === i,
  );
}

export function rateFor(it: Itinerary, city: string): CurrencyInfo | null {
  const code = currencyOf(cityCountry(it, city));
  return ratesOf(it).find((f) => f.value!.code === code)?.value ?? null;
}
