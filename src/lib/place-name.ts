/** 이름 비교용: 발음 구별 기호·공백·기호를 지운다. */
export function nameKey(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\([^)]*\)/g, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
}

/** 너무 짧은 이름은 우연히 겹치므로 비교하지 않는다(한글·한자는 2자, 로마자는 4자부터). */
export function usableKey(k: string): boolean {
  return /[a-z]/.test(k) ? k.length >= 4 : k.length >= 2;
}

/** 두 장소의 여러 이름 중 하나라도 같거나, 한쪽이 다른 쪽에 들어 있으면 같은 이름으로 본다. */
export function sameName(a: (string | undefined)[], b: (string | undefined)[]): boolean {
  const ks = (v: (string | undefined)[]) => v.filter((x): x is string => !!x).map(nameKey).filter(usableKey);
  const bs = ks(b);
  return ks(a).some((x) => bs.some((y) => x.includes(y) || y.includes(x)));
}
