// @vitest-environment jsdom
import { expect, test } from "vitest";
import { render } from "@testing-library/react";
import { RunStatus } from "../src/RunStatus";

test("retry, terminal failure and completed review have distinct accessible states", () => {
  const view = (state: string, attempts: number, pending = 1) => (
    <RunStatus
      run={{ state, attempts, failure: "Check settings" }}
      pending={pending}
      roster={false}
    />
  );
  const screen = render(view("QUEUED", 1));
  const text = () => screen.getByRole("status").textContent;
  expect(text()).toContain("Retry scheduled");
  screen.rerender(view("PROCESSING", 2));
  expect(text()).toContain("Attempt 2 of 3");
  screen.rerender(view("FAILED", 3));
  expect(text()).toContain("Check settings");
  screen.rerender(view("COMPLETED", 1));
  expect(text()).toContain("1 row needs a decision");
  screen.rerender(view("COMPLETED", 1, 0));
  expect(text()).toContain("Review complete");
});
