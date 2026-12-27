import { test, expect } from "@playwright/test";

/**
 * E2E (§8). 외부 API 가 차단된 환경에서도 담은 장소는 카탈로그(오프라인)에서 오므로
 * 여행지 선택 → 일정·예산까지 확인할 수 있다.
 */
test("여행지를 고르면 담은 곳으로 일정과 예산을 만든다", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^다낭/ }).click();
  await expect(page.getByRole("heading", { name: "전통 명소", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "요즘 뜨는 곳", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "가는 방법" })).toBeVisible();

  await page.getByRole("button", { name: "영응사 빼기" }).click();
  await page.getByRole("button", { name: "일정 만들기" }).click();

  await expect(page.getByRole("heading", { name: /다낭 · 호이안 3박 4일/ })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("link", { name: /오행산/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /영응사/ })).toHaveCount(0);

  await page.getByRole("button", { name: "예산", exact: true }).click();
  await expect(page.getByRole("cell", { name: "항공(왕복)", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "검증 리포트" }).click();
  await expect(page.getByText("검증 등급 분포")).toBeVisible();
});

test("다른 도시는 이름을 적어야 일정을 만들 수 있고, 항공료 참고가를 쓰지 않는다", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^다른 도시/ }).click();
  const make = page.getByRole("button", { name: "일정 만들기" });
  await expect(make).toBeDisabled();
  await page.getByLabel("도시 1").fill("Lisbon");
  await expect(make).toBeEnabled();
  await expect(page.getByLabel(/항공료/)).toHaveValue("");
});

test("검색과 지역 목록에서 해외·국내 여행지를 골라 일정을 만든다", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("searchbox", { name: "여행지 검색" });
  await search.fill("리스본");
  await page.getByRole("button", { name: /^리스본/ }).click();
  await expect(page.getByRole("heading", { name: "리스본", exact: true })).toBeVisible();
  await expect(page.getByText(/인천에서 직항/)).toBeVisible();

  await search.fill("");
  await page.getByRole("button", { name: "국내", exact: true }).click();
  await page.getByRole("button", { name: /^안동/ }).click();
  await expect(page.getByText("KTX·SRT 정차역")).toBeVisible();
  await page.getByRole("button", { name: "일정 만들기" }).click();
  await expect(page.getByRole("heading", { name: /^안동 2박 3일/ })).toBeVisible({ timeout: 60_000 });

  await search.fill("레이캬비크");
  await page.getByRole("button", { name: /직접 입력/ }).click();
  await expect(page.getByLabel("도시 1")).toHaveValue("레이캬비크");
});

test("잘못된 입력은 서버가 422 로 거절한다", async ({ request }) => {
  const res = await request.post("/api/plan", { data: { origin: "ICN" } });
  expect(res.status()).toBe(422);
});

test("헬스체크는 200 을 반환한다", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.ok).toBe(true);
});
