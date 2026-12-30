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

test("완성된 일정을 고치고 되돌리며, 새로고침해도 남는다", async ({ page }) => {
  test.setTimeout(90_000); // 외부 조회가 막힌 환경에서는 일정 생성에만 25초쯤 걸린다
  await page.route("**/api/place?**", (r) =>
    r.fulfill({ json: { places: [{ name: "내가 찾은 가게", location: { lat: 16.06, lng: 108.22 }, source: { name: "OpenStreetMap", url: "https://www.openstreetmap.org/node/1" } }] } }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: /^다낭/ }).click();
  await page.getByRole("button", { name: "일정 만들기" }).click();
  await page.getByRole("button", { name: "일정 바꾸기" }).click({ timeout: 60_000 });

  await page.getByRole("button", { name: /^오행산.* 일정에서 빼기/ }).click();
  await expect(page.getByRole("button", { name: /^오행산.* 일정에서 빼기/ })).toHaveCount(0);
  await page.getByRole("button", { name: "한 번 되돌리기" }).click();
  await expect(page.getByRole("button", { name: /^오행산.* 일정에서 빼기/ })).toHaveCount(1);

  const day = page.getByRole("region", { name: "1일차 편집" });
  await day.getByRole("button", { name: "1일차에 장소 더하기" }).click();
  await day.getByLabel("장소 이름").fill("가게");
  await day.getByRole("button", { name: "찾기", exact: true }).click();
  await day.getByRole("button", { name: "내가 찾은 가게 더하기" }).click();
  await page.getByLabel("내가 찾은 가게 날짜").selectOption({ label: "2일차" });
  await page.getByLabel("내가 찾은 가게 시작 시각").fill("20:10");
  await page.getByRole("button", { name: "편집 마치기" }).click();
  await expect(page.getByRole("link", { name: /내가 찾은 가게/ })).toBeVisible();

  await page.reload();
  await page.getByRole("button", { name: "이어서 보기" }).click();
  await expect(page.getByRole("link", { name: /내가 찾은 가게/ })).toBeVisible();
  await expect(page.getByText(/20:10~/)).toBeVisible();
  await page.getByRole("button", { name: "처음 일정으로" }).click();
  await expect(page.getByRole("link", { name: /내가 찾은 가게/ })).toHaveCount(0);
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

test("오래 열어 둔 화면은 새 버전을 불러온 뒤 하던 일을 이어 간다", async ({ page }) => {
  await page.route("**/api/version", (r) => r.fulfill({ json: { version: "next" } }));
  let asked = 0;
  await page.route("**/api/plan", (r) => {
    asked++;
    return r.fulfill({ status: 504, json: { error: "시험용 응답", timeout: true } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: /^다낭/ }).click();
  await page.getByRole("button", { name: "영응사 빼기" }).click();
  await page.evaluate(() => Object.assign(window, { stale: true }));
  await page.getByRole("button", { name: "일정 만들기" }).click();

  await expect(page.getByText("시험용 응답")).toBeVisible();
  expect(await page.evaluate(() => "stale" in window)).toBe(false);
  expect(asked).toBe(1);
  await expect(page.getByRole("button", { name: "영응사 담기" })).toBeVisible();
});

test("버전을 보내지 않는 예전 화면에는 새로고침을 안내한다", async ({ request }) => {
  const res = await request.post("/api/plan", {
    data: { origin: "ICN", destinations: ["Warsaw"], start_date: "2027-01-29", end_date: "2027-01-30", party: { adults: 1, children: 0 }, style: ["food"], transport: ["transit"] },
  });
  expect(res.status()).toBe(409);
  expect(await res.json()).toMatchObject({ timeout: true, error: expect.stringContaining("새로고침") });
});
