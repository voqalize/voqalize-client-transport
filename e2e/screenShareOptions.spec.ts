/**
 * `screenShare` in a real engine: the constraints it sends are accepted, and a
 * raised `maxFrameRate` is what the capture runs at.
 *
 * Each case is its own page: WebKit grants one gesture-free `getDisplayMedia`
 * per page (see `screenShareSupport.ts`).
 */
import { test, expect } from "@playwright/test";

import type { Factory } from "../lab/factory";
import { screenShareSupport } from "./screenShareSupport";

declare global {
  interface Window {
    __factory: Factory;
  }
}

test.beforeEach(async ({ browser, baseURL, page }) => {
  test.skip(
    !(await screenShareSupport(browser, baseURL!)),
    "this engine cannot capture a screen headlessly here",
  );
  await page.goto("/factory.html");
});

for (const [label, screenShare] of [
  ["the default", undefined],
  ["maxFrameRate 15", { maxFrameRate: 15 }],
  ["maxFrameRate 30 at 1280 × 720", { maxFrameRate: 30, maxWidth: 1280, maxHeight: 720 }],
] as const) {
  test(`screenShare: ${label} is accepted, and the capture honours it`, async ({
    page,
  }, testInfo) => {
    const result = await page.evaluate(
      (options) => window.__factory.screenShareAt(options),
      screenShare,
    );
    const fps = (result.frames * 1000) / result.ms;
    testInfo.annotations.push({
      type: "measured",
      description: `[${testInfo.project.name}] ${label}: settings ${JSON.stringify(result.settings)}, ${fps.toFixed(1)} fps delivered`,
    });
    console.log(
      `[${testInfo.project.name}] ${label}: settings ${JSON.stringify(result.settings)}, ${fps.toFixed(1)} fps delivered`,
    );
    expect(result.outcome).toBe("started");
    expect(result.settings).not.toBeNull();
    const ceiling = screenShare?.maxFrameRate ?? 5;
    // Delivered frames never exceed the ceiling (a little slack for timer edges).
    expect(fps).toBeLessThanOrEqual(ceiling * 1.2 + 1);
    // A raised ceiling is used: well above the default's 5, with room for a
    // busy machine (chromium delivered 20 of 30 under the full parallel run).
    if (screenShare?.maxFrameRate) expect(fps).toBeGreaterThan(8);
    if (screenShare?.maxWidth)
      expect(result.settings!.width).toBeLessThanOrEqual(screenShare.maxWidth);
    if (screenShare?.maxHeight)
      expect(result.settings!.height).toBeLessThanOrEqual(screenShare.maxHeight);
  });
}
