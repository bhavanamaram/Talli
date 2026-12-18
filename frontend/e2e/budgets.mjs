import { login } from "./session.mjs";
import assert from "node:assert/strict";
const a = await login("leo"),
  b = await login("maya");
const list = await a("GET", "/organizations");
const org = list.filter((o) => o.name === "Robotics Society");
assert.equal(org.length, 1, "Run finance.mjs once on a fresh demo database");
const path = "/organizations/" + org[0].id + "/finance";
const get = () => a("GET", path);
const write = (who, action, data, status = 200) =>
  who("POST", path + "/" + action, data, status);
const budget = {
  term: "Fall 2026",
  amount: "100000",
  start: "2026-08-01",
  end: "2026-12-31",
};
const event = await write(a, "budget", {
  ...budget,
  scope: "Event",
  category: "Regional finals",
});
await write(a, "budget", {
  ...budget,
  scope: "Committee",
  category: "Outreach",
});
await write(a, "amend", {
  id: event,
  previous: "100000",
  amount: "120000",
  note: "Transport allowance",
});
await write(
  a,
  "amend",
  { id: event, previous: "100000", amount: "150000", note: "Stale" },
  409,
);
const data = {
  day: "2026-11-15",
  event: "Regional finals",
  committee: "Outreach",
  category: "Travel",
  memo: "Van rental",
  amount: "41000",
};
const id = await write(b, "request", data);
await write(b, "transition", { id, version: 0, state: "SUBMITTED" });
await write(a, "transition", { id, version: 1, state: "UNDER_REVIEW" });
await write(a, "transition", { id, version: 2, state: "APPROVED" });
const s = await get();
for (const scope of ["Committee", "Event", "Category"])
  assert.equal(
    s.budgets.find((b) => b.scope === scope && b.category !== "Supplies")
      .committed,
    "41000",
  );
assert.equal(s.summary.cash, "1284050");
const prior = s.entries.find((r) => r.memo === "Circuit boards");
const second = await write(b, "request", {
  memo: "Circuit boards",
  category: "Supplies",
  amount: "71310",
  day: prior.day,
});
for (const [version, state] of [
  "SUBMITTED",
  "UNDER_REVIEW",
  "APPROVED",
  "PAID",
].entries()) {
  await write(version ? a : b, "transition", {
    id: second,
    state,
    version,
    existing: prior.id,
  });
}
await write(a, "reverse", { id: prior.id, note: "Already linked" }, 409);
const after = await get();
assert.equal(after.summary.cash, s.summary.cash);
assert.equal(after.entries.length, s.entries.length);
const pending = await write(b, "request", {
  ...data,
  amount: "9500",
  memo: "Team lunch",
});
await write(b, "transition", { id: pending, state: "SUBMITTED", version: 0 });
console.log(
  "Passed event, committee, amendment conflict and payment linking checks",
);
