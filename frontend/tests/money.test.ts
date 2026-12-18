import { test, expect } from "vitest";
import { money, cents, remaining, unpaid } from "../src/money";
test("exact USD", () => {
  expect(cents("9.1")).toBe("910");
  expect(money("-100001")).toBe("−$1,000.01");
  expect(() => cents("1.005")).toThrow();
});
test("paying a commitment preserves availability", () => {
  expect(remaining({ amount: "5000", spent: "1500", committed: "500" })).toBe(
    3000n,
  );
  expect(remaining({ amount: "5000", spent: "2000", committed: "0" })).toBe(
    3000n,
  );
});
test("dues partial and waiver", () => {
  expect(unpaid({ amount: "5000", paid: "300", waiver: "" })).toBe(4700n);
  expect(unpaid({ amount: "5000", paid: "300", waiver: "Grant" })).toBe(0n);
});
