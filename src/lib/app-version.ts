import type { TripFormState } from "@/components/agency/TripForm";

/** 이 화면이 만들어진 배포. 휴대폰 브라우저는 탭을 며칠씩 그대로 두므로 서버와 다를 수 있다. */
export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? "dev";
export const VERSION_HEADER = "x-app-version";

const DRAFT = "tripverify:draft:v1";
const RELOADED = "tripverify:reloaded";

/** 새로 불러온 뒤 이어 갈 입력값. */
export interface Draft {
  destId: string;
  spots: string[];
  custom: { country: string; cities: string[] };
  form: TripFormState;
  /** 일정 만들기를 누른 상태였는지, 완성된 일정을 보고 있었는지. */
  submit: boolean;
  viewing: boolean;
}

/** 서버에 더 새로운 버전이 있으면 그 버전. 확인하지 못했거나 이미 한 번 불러온 버전이면 null. */
export async function newerVersion(): Promise<string | null> {
  try {
    const res = await fetch("/api/version", { cache: "no-store", signal: AbortSignal.timeout(3_000) });
    const { version } = (await res.json()) as { version?: string };
    if (!res.ok || !version || version === APP_VERSION) return null;
    return sessionStorage.getItem(RELOADED) === version ? null : version;
  } catch {
    return null;
  }
}

/** 입력값을 맡겨 두고 새 버전을 불러온다. 맡길 수 없으면 불러오지 않는다. */
export function reloadTo(version: string, draft: Draft): boolean {
  try {
    sessionStorage.setItem(DRAFT, JSON.stringify(draft));
    sessionStorage.setItem(RELOADED, version);
  } catch {
    return false;
  }
  location.reload();
  return true;
}

export function takeDraft(): Draft | null {
  try {
    const d = JSON.parse(sessionStorage.getItem(DRAFT) ?? "null") as Draft | null;
    sessionStorage.removeItem(DRAFT);
    return d?.form && d.destId ? d : null;
  } catch {
    return null;
  }
}
