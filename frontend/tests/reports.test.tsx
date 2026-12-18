// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { encodeCsv } from "../src/export";
import { sections, packet } from "../src/reportData";
import Reports from "../src/Reports";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const data = {
  asOf: "2026-12-01T00:00:00Z",
  accounts: [{ name: "Reserve", balance: "900" }],
  activity: [],
  terms: [],
  budgets: [{ amount: "500", spent: "300", committed: "220", id: "private" }],
  requests: ["SUBMITTED", "APPROVED", "PAID", "REJECTED"].map((state) => ({
    state,
    amount: "10",
  })),
  dues: [{ outstanding: "0" }, { outstanding: "100" }],
  unresolved: [],
};
test("handoff separates liabilities, requests, unpaid dues and historical budgets", () => {
  const groups = sections(data, true);
  expect(groups.map((g) => g.rows.length)).toEqual([1, 1, 1, 1, 1, 0]);
  expect(groups[1].rows[0].remaining).toBe("-20");
  const file = packet(groups, data.asOf);
  expect(file.keys).not.toContain("id");
  expect(file.rows.every((r) => r.snapshot === data.asOf)).toBe(true);
  expect(file.rows.at(-1)?.section).toBe("Unresolved items");
  expect(file.rows.find((r) => r.section === "Pending review")?.state).toBe(
    "SUBMITTED",
  );
});
test("CSV preserves signed cents, quotes and multiline fields and escapes formula prefixes", () => {
  for (const text of [
    "=1",
    " +SUM(A1)",
    "@eval",
    "\t=1",
    "-1+5",
    "\u200b=1",
    "＝1",
  ]) {
    expect(encodeCsv([{ text }], ["text"])).toContain("\"'" + text + '"');
  }
  expect(
    encodeCsv([{ text: 'a,"b"\nc', amount: "-213" }], ["text", "amount"]),
  ).toBe('"text","amount"\r\n"a,""b""\nc","-213"');
});
const props = {
  base: "/organizations/test",
  owner: true,
  busy: false,
  name: "Demo",
  go: vi.fn(),
  handoff: vi.fn(),
  members: [
    { id: "old", role: "TREASURER", email: "first@example.test" },
    { id: "new", role: "MEMBER", email: "second@example.test" },
  ],
};
test("role change requires confirmation and a selected successor", async () => {
  vi.stubGlobal("fetch", async () => Response.json(data));
  const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
  vi.stubGlobal("confirm", confirm);
  render(<Reports {...props} />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Treasurer handoff" }),
  );
  expect(screen.getByRole("table", { name: "Recorded balances" })).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Outgoing treasurer"), {
    target: { value: "old" },
  });
  fireEvent.change(screen.getByLabelText("Incoming treasurer"), {
    target: { value: "new" },
  });
  const button = screen.getByRole("button", { name: "Review change" });
  fireEvent.click(button);
  expect(props.handoff).not.toHaveBeenCalled();
  fireEvent.click(button);
  expect(props.handoff).toHaveBeenCalledWith("old", "new");
});
test("summary viewers receive no download or handoff control", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({ asOf: data.asOf, activity: [], terms: [], budgets: [] }),
  );
  render(<Reports {...props} owner={false} />);
  await screen.findByText("No records in this section.");
  expect(screen.queryByText(/Export CSV|Treasurer handoff/)).toBeNull();
});
