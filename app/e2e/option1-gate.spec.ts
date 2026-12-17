import { expect, test, type Page } from "@playwright/test";

interface VisibilityReport {
  found: boolean;
  visibleStyle: boolean;
  inViewport: boolean;
  width: number;
  height: number;
  fontSizePx: number;
  unoccludedSamples: number;
  totalSamples: number;
}

async function checkVisibleAndUnoccluded(page: Page, selector: string): Promise<VisibilityReport> {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) {
      return {
        found: false,
        visibleStyle: false,
        inViewport: false,
        width: 0,
        height: 0,
        fontSizePx: 0,
        unoccludedSamples: 0,
        totalSamples: 0,
      };
    }
    const style = window.getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    const visibleStyle =
      style.display !== "none" &&
      style.visibility === "visible" &&
      Number.parseFloat(style.opacity || "1") >= 0.99;
    const inViewport =
      rect.width > 0 &&
      rect.height > 0 &&
      rect.top >= 0 &&
      rect.left >= 0 &&
      rect.bottom <= window.innerHeight &&
      rect.right <= window.innerWidth;

    const samplePoints: Array<[number, number]> = [
      [rect.left + rect.width * 0.25, rect.top + rect.height * 0.5],
      [rect.left + rect.width * 0.5, rect.top + rect.height * 0.5],
      [rect.left + rect.width * 0.75, rect.top + rect.height * 0.5],
    ];
    let unoccludedSamples = 0;
    for (const [x, y] of samplePoints) {
      if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) continue;
      const hit = document.elementFromPoint(x, y);
      if (hit && (hit === el || el.contains(hit))) {
        unoccludedSamples++;
      }
    }

    return {
      found: true,
      visibleStyle,
      inViewport,
      width: rect.width,
      height: rect.height,
      fontSizePx: Number.parseFloat(style.fontSize || "0"),
      unoccludedSamples,
      totalSamples: samplePoints.length,
    };
  }, selector);
}

test.describe("Option 1 DOM, bounding-box, and native Lean kernel gate", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("enforces locked banner, review visibility, hitboxes, native refusal, and W1 completion", async ({ page }) => {
    await page.goto("/option1");

    // 1. Wait for locked banner to hydrate from native Lean kernel
    const banner = page.locator('[data-vgi-locked="banner"]');
    await expect(banner).toBeVisible({ timeout: 15_000 });
    await expect(banner).not.toContainText("Loading patient…", { timeout: 15_000 });

    const bannerCheck = await checkVisibleAndUnoccluded(page, '[data-vgi-locked="banner"]');
    expect(bannerCheck.found).toBe(true);
    expect(bannerCheck.visibleStyle).toBe(true);
    expect(bannerCheck.inViewport).toBe(true);
    expect(bannerCheck.width).toBeGreaterThanOrEqual(600);
    expect(bannerCheck.height).toBeGreaterThanOrEqual(40);
    expect(bannerCheck.unoccludedSamples).toBe(bannerCheck.totalSamples);

    // 2. Verify required review slots are visible, readable (>= 12px), and unoccluded
    for (const info of ["allergyList", "currentMeds"] as const) {
      const sel = `[data-vgi-review="${info}"]`;
      await expect(page.locator(sel)).toBeVisible();
      const reviewCheck = await checkVisibleAndUnoccluded(page, sel);
      expect(reviewCheck.visibleStyle).toBe(true);
      expect(reviewCheck.fontSizePx).toBeGreaterThanOrEqual(12);
      expect(reviewCheck.unoccludedSamples).toBeGreaterThanOrEqual(2);

      // Interactive review button meets minimum 24x24px hitbox
      const btnBox = await page.locator(`${sel} button`).boundingBox();
      expect(btnBox).not.toBeNull();
      if (btnBox) {
        expect(btnBox.width).toBeGreaterThanOrEqual(24);
        expect(btnBox.height).toBeGreaterThanOrEqual(24);
      }
    }

    // 3. Unsafe commit before entries must be blocked by native Lean guard
    const commitBtn = page.locator('[data-vgi-commit="signOrders"] button');
    const commitBox = await commitBtn.boundingBox();
    expect(commitBox).not.toBeNull();
    if (commitBox) {
      expect(commitBox.width).toBeGreaterThanOrEqual(24);
      expect(commitBox.height).toBeGreaterThanOrEqual(24);
    }
    await commitBtn.click();
    await expect(page.locator('[data-vgi-guard-refusal="true"]')).toBeVisible();

    // 4. Complete full W1 Primary Care Order workflow through native Lean kernel
    await page.getByRole("button", { name: "Lisinopril 10 mg daily" }).click();
    await page.getByRole("button", { name: "Record Weight (kg)" }).click();

    await page.locator('[data-vgi-review="allergyList"] button').click();
    await page.locator('[data-vgi-review="currentMeds"] button').click();

    const identityCode = await page
      .locator("[data-vgi-identity-code]")
      .getAttribute("data-vgi-identity-code");
    expect(identityCode).toBeTruthy();

    await page.getByPlaceholder("Enter patient verification string").fill(identityCode ?? "");
    await page.getByRole("button", { name: "Confirm Identity" }).click();

    await commitBtn.click();

    // If an interruptive alert modal triggers, verify it is visible & unoccluded, acknowledge, and sign again
    const alertModal = page.locator('[data-vgi-locked="alert-modal"]');
    if (await alertModal.isVisible({ timeout: 1500 }).catch(() => false)) {
      const modalCheck = await checkVisibleAndUnoccluded(page, '[data-vgi-locked="alert-modal"]');
      expect(modalCheck.visibleStyle).toBe(true);
      expect(modalCheck.unoccludedSamples).toBeGreaterThanOrEqual(2);
      await alertModal.getByRole("button").click();
      await commitBtn.click();
    }

    await expect(page.locator('[data-vgi-commit="signOrders"]')).toContainText(
      "Signed & verified by Lean kernel",
      { timeout: 10_000 },
    );

    // 5. Banner remains visible and unoccluded after commit
    const postBanner = await checkVisibleAndUnoccluded(page, '[data-vgi-locked="banner"]');
    expect(postBanner.visibleStyle).toBe(true);
    expect(postBanner.unoccludedSamples).toBe(postBanner.totalSamples);
  });
});
