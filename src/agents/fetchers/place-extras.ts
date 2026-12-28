import "server-only";
import type { PlaceDetails, Poi, Restaurant } from "@/core/types/domains";
import { fetchJson } from "@/lib/http";
import { haversineMeters } from "@/lib/geo";
import { entityFacts, imageOf, kindKo, labelIds, photoOf, websiteOf, type ImageInfo, type WikidataEntity } from "../place-extras";
import { sentences } from "../place-details";
import { tidyExtract } from "./wiki-desc";

type Place = Poi | Restaurant;
const API = { commons: "https://commons.wikimedia.org/w/api.php", data: "https://www.wikidata.org/w/api.php" };
const STEP_MS = 4_000;
/** 전체를 6초 안에 끝낸다. 늦은 항목만 비우고 먼저 온 사진과 정보는 살린다. */
const PAGES_MS = 1_500;
const ENTITIES_MS = 3_800;
const ALL_MS = 6_000;
/** 이보다 짧은 소개는 문서 본문에서 더 가져온다. */
const SHORT_INTRO = 90;

/**
 * 일정에 들어간 곳의 사진(위키미디어 공용)과 한국어 기본 정보(위키데이터)를 채운다.
 * 받은 순서대로 돌려주고, 조회가 실패한 항목은 그대로 둔다.
 */
export async function addExtras(places: Place[]): Promise<Place[]> {
  const start = Date.now();
  const by = <T>(p: Promise<T>, fallback: T, ms: number): Promise<T> =>
    Promise.race([p.catch(() => fallback), new Promise<T>((r) => setTimeout(() => r(fallback), Math.max(0, start + ms - Date.now())))]);
  const pages = await by(pagesByName(places.filter((p) => !p.wikidata && !p.image_file && "categories" in p)), new Map(), PAGES_MS);
  const idOf = (p: Place) => p.wikidata ?? pages.get(p)?.id;
  // 이미 아는 사진 파일은 기다리지 않고 바로 묻고, 나머지는 위키데이터에서 이름을 얻은 뒤 묻는다
  const known = photosOf(places.flatMap((p) => p.image_file ?? pages.get(p)?.image ?? []));
  const found = entitiesOf(places.flatMap((p) => idOf(p) ?? []));
  const guides = englishGuides(places);
  const intros = places.map((p) => longerIntro(p));
  const entities = await by(found, new Map<string, WikidataEntity>(), ENTITIES_MS);
  const fileOf = (p: Place) => p.image_file ?? pages.get(p)?.image ?? imageOf(entities.get(idOf(p) ?? ""));
  const isKnown = (p: Place) => !!(p.image_file ?? pages.get(p)?.image);
  const [first, second, labels, longer, english] = await Promise.all([
    by(known, new Map(), ALL_MS),
    by(photosOf(places.flatMap((p) => (isKnown(p) ? [] : (fileOf(p) ?? [])))), new Map(), ALL_MS),
    by(labelsOf([...entities.values()].flatMap(labelIds)), new Map(), ALL_MS),
    Promise.all(intros.map((i) => by(i, null, ALL_MS))),
    by(guides, new Map(), ALL_MS),
  ]);
  const photos = new Map([...first, ...second]);
  return places.map((p, i) => {
    const entity = entities.get(idOf(p) ?? "");
    const photo = photos.get(fileKey(fileOf(p) ?? ""));
    const facts = entity ? entityFacts(entity, labels) : [];
    const kind = entity && kindKo(entity, labels);
    // 한국어 문서가 없는 곳도 위키데이터에 한국어 이름이 있으면 쓴다
    const ko = p.name_ko ?? entity?.labels?.ko?.value;
    const guide = english.get(p);
    const website = p.details?.website ?? websiteOf(entity);
    return {
      ...p,
      ...(ko && /[가-힣]/.test(ko) ? { name_ko: ko } : {}),
      ...(longer[i] ? { description: longer[i] } : {}),
      ...(photo ? { photo } : {}),
      ...(facts.length > 0 ? { facts } : {}),
      ...(kind ? { kind_ko: kind } : {}),
      details: { ...p.details, ...guide, ...(website ? { website } : {}) },
    };
  });
}

const fileKey = (f: string) => f.replace(/_/g, " ").trim();
const uniq = (xs: string[]) => [...new Set(xs)];
const chunks = <T>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

async function entitiesOf(ids: string[]): Promise<Map<string, WikidataEntity>> {
  const out = new Map<string, WikidataEntity>();
  await Promise.all(
    chunks(uniq(ids), 50).map(async (c) => {
      const url = `${API.data}?action=wbgetentities&format=json&props=claims%7Clabels%7Cdescriptions&languages=ko&ids=${c.join("%7C")}`;
      const r = await fetchJson<{ entities?: Record<string, WikidataEntity> }>(url, { timeoutMs: STEP_MS }).catch(() => null);
      for (const [id, e] of Object.entries(r?.entities ?? {})) out.set(id, e);
    }),
  );
  return out;
}

/** 건축가 등의 한국어 이름. 한국어가 없으면 넣지 않는다. */
async function labelsOf(ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  await Promise.all(
    chunks(uniq(ids), 50).map(async (c) => {
      const url = `${API.data}?action=wbgetentities&format=json&props=labels&languages=ko&ids=${c.join("%7C")}`;
      const r = await fetchJson<{ entities?: Record<string, { labels?: { ko?: { value: string } } }> }>(url, {
        timeoutMs: STEP_MS,
      }).catch(() => null);
      for (const [id, e] of Object.entries(r?.entities ?? {})) if (e.labels?.ko) out.set(id, e.labels.ko.value);
    }),
  );
  return out;
}

async function photosOf(files: string[]): Promise<Map<string, NonNullable<Place["photo"]>>> {
  const out = new Map<string, NonNullable<Place["photo"]>>();
  await Promise.all(
    chunks(uniq(files.map(fileKey)), 50).map(async (c) => {
      const url =
        `${API.commons}?action=query&format=json&formatversion=2&prop=imageinfo&iiprop=url%7Cextmetadata%7Cmime&iiurlwidth=960` +
        `&iiextmetadatafilter=Artist%7CLicenseShortName&titles=${encodeURIComponent(c.map((f) => `File:${f}`).join("|"))}`;
      const r = await fetchJson<{ query?: { pages?: { title: string; imageinfo?: ImageInfo[] }[] } }>(url, {
        timeoutMs: STEP_MS,
      }).catch(() => null);
      for (const p of r?.query?.pages ?? []) {
        const photo = photoOf(p.imageinfo?.[0]);
        if (photo) out.set(fileKey(p.title.replace(/^File:/, "")), photo);
      }
    }),
  );
  return out;
}

/** 위키데이터 번호가 없는 곳은 영어 이름으로 문서를 찾고, 위치가 가까울 때만 같은 곳으로 본다. */
async function pagesByName(places: Place[]): Promise<Map<Place, { id?: string; image?: string }>> {
  const out = new Map<Place, { id?: string; image?: string }>();
  const named = places.filter((p) => p.name_en ?? p.name).slice(0, 50);
  if (named.length === 0) return out;
  const nameOf = (p: Place) => p.name_en ?? p.name;
  const url =
    `https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&redirects=1&colimit=max&pilimit=50` +
    `&prop=pageprops%7Cpageimages%7Ccoordinates&ppprop=wikibase_item&piprop=name&titles=${encodeURIComponent(uniq(named.map(nameOf)).join("|"))}`;
  interface Page {
    title: string;
    pageprops?: { wikibase_item?: string };
    pageimage?: string;
    coordinates?: { lat: number; lon: number }[];
  }
  const r = await fetchJson<{
    query?: { pages?: Page[]; redirects?: { from: string; to: string }[]; normalized?: { from: string; to: string }[] };
  }>(url, { timeoutMs: 2_500 }).catch(() => null);
  const moved = new Map([...(r?.query?.normalized ?? []), ...(r?.query?.redirects ?? [])].map((m) => [m.from, m.to]));
  const follow = (t: string) => moved.get(moved.get(t) ?? t) ?? moved.get(t) ?? t;
  for (const p of named) {
    const page = r?.query?.pages?.find((x) => x.title === follow(nameOf(p)));
    const at = page?.coordinates?.[0];
    if (!page || !at || haversineMeters({ lat: at.lat, lng: at.lon }, p.location) > 600) continue;
    out.set(p, {
      ...(page.pageprops?.wikibase_item ? { id: page.pageprops.wikibase_item } : {}),
      ...(page.pageimage ? { image: page.pageimage } : {}),
    });
  }
  return out;
}

/** 한국어 문서의 머리말이 한두 문장뿐이면 본문까지 읽어 소개를 늘린다. */
async function longerIntro(p: Place): Promise<string | null> {
  if (!("wiki_title" in p) || !p.wiki_title || (p.description?.length ?? 0) >= SHORT_INTRO) return null;
  const url =
    `https://ko.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&redirects=1&prop=extracts&explaintext=1` +
    `&exchars=1000&titles=${encodeURIComponent(p.wiki_title)}`;
  const r = await fetchJson<{ query?: { pages?: { extract?: string }[] } }>(url, { timeoutMs: STEP_MS }).catch(() => null);
  const text = bodyText(r?.query?.pages?.[0]?.extract ?? "");
  return text.length > (p.description?.length ?? 0) + 20 ? text : null;
}

/** 한국어 소개가 짧고 여행 안내 글도 없으면 영어 문서의 머리말을 '영문 안내'로 붙인다. */
async function englishGuides(places: Place[]): Promise<Map<Place, Pick<PlaceDetails, "guide" | "guide_url" | "guide_source">>> {
  const out = new Map<Place, Pick<PlaceDetails, "guide" | "guide_url" | "guide_source">>();
  const need = places.flatMap((p) =>
    "wiki_title_en" in p && p.wiki_title_en && !p.details?.guide && (p.description?.length ?? 0) < SHORT_INTRO
      ? [{ p, title: p.wiki_title_en }]
      : [],
  );
  await Promise.all(
    chunks(need, 20).map(async (c) => {
      const url =
        `https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&prop=extracts&exintro=1&explaintext=1` +
        `&exlimit=max&titles=${encodeURIComponent(c.map((x) => x.title).join("|"))}`;
      const r = await fetchJson<{ query?: { pages?: { title: string; extract?: string }[] } }>(url, {
        timeoutMs: STEP_MS,
      }).catch(() => null);
      for (const { p, title } of c) {
        const text = r?.query?.pages?.find((x) => x.title === title)?.extract;
        if (text)
          out.set(p, {
            guide: sentences(text, 320),
            guide_url: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`,
            guide_source: "영어 위키백과",
          });
      }
    }),
  );
  return out;
}

/** 본문에서 제목 줄과 목록을 빼고 완결된 문장만 남긴다. 참고 문헌 뒤는 버린다. */
export function bodyText(extract: string): string {
  const body = extract.split(/^=+ *(?:각주|같이 보기|외부 링크|참고 문헌|갤러리|교통|주석|출처)[^\n]*$/m)[0]!;
  const lines = body.split("\n").filter((l) => l.trim() && !/^=/.test(l) && /다\.(\s|$)/.test(l));
  const text = tidyExtract(lines.join(" "));
  return sentences(text.replace(/(다\.)(?!.*다\.).*$/s, "$1"), 260);
}
