/** 영어로만 있는 자료를 한국어 화면에 맞게 다루는 함수들. 뜻을 확실히 아는 표현만 옮긴다. */

export const hasKorean = (s: string | undefined): s is string => !!s && /[가-힣]/.test(s);

/** 원문을 구글 번역으로 여는 주소. */
export function translateLink(text: string): string {
  return `https://translate.google.com/?sl=auto&tl=ko&op=translate&text=${encodeURIComponent(text.slice(0, 1500))}`;
}

const KINDS: [RegExp, string][] = [
  [/\bcathedral\b|\bcatedral\b/i, "대성당"],
  [/\bbasilica\b|\bchurch\b|\biglesia\b|\bigreja\b|\bchapel\b/i, "성당·교회"],
  [/\bmosque\b/i, "모스크"],
  [/\bshrine\b/i, "신사"],
  [/\btemple\b|\bpagoda\b/i, "사원"],
  [/\bmuseum\b|\bmuseu\b|\bmuseo\b|\bmusée\b/i, "박물관"],
  [/\bart cent(?:er|re)\b|\bcentre d'art\b|\bgallery\b/i, "미술 전시관"],
  [/\bbotanic(?:al|\b)|jard[ií] bot[aà]nic|bot[aâ]nico\b/i, "식물원"],
  [/\bgardens?\b|\bjard[ií]n?\b|\bjardim\b/i, "정원"],
  [/\bpark\b|\bparc\b|\bparque\b/i, "공원"],
  [/\btheat(?:er|re)\b|\bteatre?o?\b|\bopera\b/i, "극장"],
  [/\bsquare\b|\bplaza\b|\bpla[çz]a\b|\bpraça\b|\bpiazza\b/i, "광장"],
  [/\bpalace\b|\bpalau\b|\bpal[aá]cio\b/i, "궁전"],
  [/\bcastle\b|\bcastell?o?\b|\bfort(?:ress)?\b/i, "성"],
  [/\bmarket\b|\bmercat\b|\bmercado\b/i, "시장"],
  [/\btowers?\b|\btorre\b/i, "탑"],
  [/\bbridge\b|\bponte\b/i, "다리"],
  [/\bbeach\b|\bplaya\b|\bpraia\b/i, "해변"],
  [/\baquarium\b/i, "수족관"],
  [/\bzoo\b/i, "동물원"],
  [/\bshopping|\bmall\b/i, "쇼핑몰"],
];

/** 이름에 드러난 장소 종류. */
export function kindFromName(...names: (string | undefined)[]): string | undefined {
  const all = names.filter(Boolean).join(" / ");
  return KINDS.find(([re]) => re.test(all))?.[1];
}
