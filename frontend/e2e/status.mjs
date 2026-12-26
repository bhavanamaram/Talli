import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  await page.goto(process.env.TEST_ORIGIN ?? "http://127.0.0.1:5187");
  async function capture(name, width) {
    await page.setViewportSize({ width, height: 980 });
    await page.evaluate(() => document.fonts.ready);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      name,
    );
    await page.screenshot({
      path: `screenshots/${name}-${width}.jpg`,
      quality: 95,
      animations: "disabled",
    });
  }
  await page.getByRole("link", { name: "Continue to sign in" }).waitFor();
  await capture("welcome", 390);
  await capture("welcome", 1440);
  await page.getByText("Continue to sign in").click();
  await page.getByText("leo@example.test").click();
  await page
    .getByLabel("Switch organization")
    .selectOption({ label: "Robotics Society" });
  await page.getByText("Cash flow", { exact: true }).waitFor();
  await page.getByText("Recent activity", { exact: true }).waitFor();
  await capture("overview", 390);
  await capture("overview", 1440);
  await page
    .getByRole("button", { name: "Reconciliation", exact: true })
    .click();
  const status = page.locator(".runStatus");
  await status.waitFor();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert.ok((await status.innerText()).length);
    await capture("reconciliation", width);
  }
  await page.getByRole("button", { name: "Reports", exact: true }).click();
  await page.getByRole("button", { name: "Treasurer handoff" }).click();
  await page.getByRole("table", { name: "Recorded balances" }).waitFor();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /Handoff CSV/ }).click();
  const file = await download;
  assert.equal(file.suggestedFilename(), "talli-handoff.csv");
  assert.equal(await file.failure(), null);
  console.log(
    "Passed desktop and mobile reconciliation status, handoff and export",
  );
} finally {
  await browser.close();
}
