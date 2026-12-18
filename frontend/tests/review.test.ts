import { expect, test } from "vitest";
import {
  guess,
  status,
  type External,
  type Target,
  type Candidate,
} from "../src/review";
test("mapping includes optional reference and party", () => {
  expect(
    guess(["Transaction Date", "Amount", "Details", "Name", "Source ID"]),
  ).toEqual({ date: 0, amount: 1, memo: 2, party: 3, reference: 4 });
});
test("unavailable and rejected candidates cannot appear as suggestions", () => {
  const row = { day: "2026-03-01", cents: "500" } as External;
  const c = { suggested: true, target: "t" } as Candidate;
  const t = new Map([["t", { cents: "500" } as Target]]);
  expect(status(row, [c], t)).toBe("Suggested");
  expect(status(row, [c], new Map())).toBe("Unmatched");
  expect(status(row, [{ ...c, rejected: true }], t)).toBe("Unmatched");
  expect(status(row, [{ ...c, ambiguous: true }], t)).toBe("Ambiguous");
  expect(status({ ...row, warning: "Same details" }, [c], t)).toBe(
    "Possible duplicate",
  );
  expect(status({ ...row, linked: "Ledger" }, [c], t)).toBe("Confirmed");
});
