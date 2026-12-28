import "server-only";
import { isIP } from "node:net";
import { fetchText } from "@/lib/http";
import { nameKey, usableKey } from "@/lib/place-name";

/** 그 장소가 직접 운영하지 않는 사이트. 공식 확인으로 치지 않는다. */
const NOT_OFFICIAL =
  /(^|\.)(wikipedia|wikidata|wikivoyage|openstreetmap|tripadvisor|facebook|instagram|twitter|x|youtube|tiktok|google|naver|tabelog|yelp|booking|agoda|gnavi|hotpepper|goo|line|linktr)\.[a-z.]+$/i;

export function isOfficialUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return (
      /^https?:$/.test(u.protocol) &&
      (u.port === "" || u.port === "80" || u.port === "443") &&
      isIP(u.hostname.replace(/^\[|\]$/g, "")) === 0 &&
      u.hostname.includes(".") &&
      !/\.(local|localhost|internal|lan|home|test)$/i.test(u.hostname) &&
      !NOT_OFFICIAL.test(u.hostname)
    );
  } catch {
    return false;
  }
}

/** 공식 사이트가 지금 열리고 그 안에 장소 이름이 적혀 있으면 최종 주소를, 아니면 null 을 준다. */
export async function officialSiteNames(url: string, names: string[]): Promise<string | null> {
  if (!isOfficialUrl(url)) return null;
  const page = await fetchText(url, { timeoutMs: 4_500, maxBytes: 400_000, allow: isOfficialUrl });
  if (!page) return null;
  const text = nameKey(
    page.text
      .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
      .replace(/\(/g, " ")
      .replace(/\)/g, " "),
  );
  return names.map(nameKey).filter(usableKey).some((k) => text.includes(k)) ? page.url : null;
}
