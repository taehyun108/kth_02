import { expect, test } from "@playwright/test";

const leg = (from: string, to: string, depart: string, arrive: string, via: string[] = []) => ({ from, to, depart, arrive, airline: "LOT 폴란드항공", flight_no: "LO 2002", minutes: 785, via });

test("직항 최저가를 찾아 예산에 넣고, 날짜를 바꾸면 비운다", async ({ page }) => {
  await page.route("**/api/fares?**", (r) => {
    const q = new URL(r.request().url()).searchParams;
    const [d, b] = [q.get("depart")!, q.get("back")!];
    const any = q.get("stops") === "any";
    const via = any ? ["PEK"] : [];
    return r.fulfill({
      json: {
        nonstop: !any,
        checked_at: "2026-12-30T02:00:00Z",
        fares: [{ price_krw: any ? 790_000 : 1_043_200, booking_url: "https://kiwi.com/u/abc", out: leg("ICN", "WAW", `${d} 10:40`, `${d} 15:45`, via), back: leg("WAW", "ICN", `${b} 14:30`, `${b} 23:50`, via) }],
      },
    });
  });
  await page.goto("/");
  await page.getByRole("searchbox", { name: "여행지 검색" }).fill("바르샤바");
  await page.getByRole("button", { name: /^바르샤바/ }).click();
  await page.getByRole("button", { name: "이 날짜 최저가 항공권 찾기" }).click();
  await expect(page.getByText("직항 최저가", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /경유편까지/ }).click();
  await expect(page.getByText("직항보다 싼 경유편")).toBeVisible();
  await expect(page.getByText(/PEK 경유/).first()).toBeVisible();

  await page.getByRole("button", { name: "이 편으로 계산" }).first().click();
  const fare = page.getByLabel(/1인 왕복 항공료/);
  await expect(fare).toHaveValue("1,043,200");
  await expect(page.getByLabel("첫날 현지 도착")).toHaveValue("15:45");

  await page.getByRole("button", { name: "숙박 늘리기" }).click();
  await expect(fare).not.toHaveValue("1,043,200");
  await expect(page.getByLabel("첫날 현지 도착")).toHaveValue("");
  await expect(page.getByRole("button", { name: "이 날짜 최저가 항공권 찾기" })).toBeVisible();
});

test("요금을 불러오지 못하면 직행 검색 링크를 보여준다", async ({ page }) => {
  await page.route("**/api/fares?**", (r) => r.fulfill({ status: 502, json: { error: "unavailable" } }));
  await page.goto("/");
  await page.getByRole("button", { name: "이 날짜 최저가 항공권 찾기" }).click();
  await expect(page.getByRole("link", { name: /네이버항공권/ })).toHaveAttribute("href", /isDirect=true/);
});

test("요금을 불러오지 못해도 완성된 일정 위에 평소 직항 요금과 검색 링크가 나온다", async ({ page }) => {
  await page.route("**/api/fares?**", (r) => r.fulfill({ status: 502, json: { error: "unavailable" } }));
  await page.goto("/");
  await page.getByRole("button", { name: /^다낭/ }).click();
  await page.getByRole("button", { name: "일정 만들기" }).click();
  const flights = page.locator("section", { has: page.getByRole("heading", { name: "최저가 항공권" }) }).last();
  await expect(flights.getByText(/평소 직항 왕복 1인/)).toBeVisible({ timeout: 60_000 });
  await expect(flights.getByRole("link", { name: /네이버항공권/ })).toBeVisible();
});
