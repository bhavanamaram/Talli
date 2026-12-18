import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  await page.goto("http://127.0.0.1:5187");
  await page.getByText("Continue to sign in").click();
  await page.getByText("zoe@example.test").click();
  await page.getByText("Sign out").waitFor();
  for (const name of ["Debate Union", "Campus Radio"]) {
    if (await page.getByText("New organization").count())
      await page.getByText("New organization").click();
    await page.getByLabel("Organization name").fill(name);
    await page.getByText("Create organization", { exact: true }).last().click();
    await page
      .locator("header h2")
      .getByText(name)
      .or(page.locator("header h2", { hasText: name }))
      .first()
      .waitFor();
  }
  await page
    .getByLabel("Switch organization")
    .selectOption({ label: "Debate Union" });
  await page.getByRole("button", { name: "Members", exact: true }).click();
  await page.locator("header h2", { hasText: "Debate Union" }).waitFor();
  await page.getByText("Invite member").click();
  await page.getByLabel("Email address").fill("student@example.test");
  await page.getByText("Create invitation link").click();
  await page.getByLabel("Invitation link").waitFor();
  await page.getByLabel("Close").click();
  await page.setViewportSize({ width: 390, height: 844 });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.getByText("Sign out").click();
  await page.getByText("Continue to sign in").waitFor();
  console.log(
    "Passed browser onboarding, switching, invitation, mobile width and logout",
  );
} finally {
  await browser.close();
}
