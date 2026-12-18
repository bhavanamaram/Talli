import { login } from "./session.mjs";
import assert from "node:assert/strict";
const a = await login("leo"),
  b = await login("maya"),
  z = await login("zoe");
const org = await a("POST", "/organizations", { name: "Robotics Society" });
const root = "/organizations/" + org,
  path = root + "/finance";
const get = (who = a) => who("GET", path);
const write = (who, action, data, status, key) =>
  who("POST", path + "/" + action, data, status, key);
const invite = await a("POST", root + "/invitations", {
  email: "maya@example.test",
  role: "MEMBER",
});
await b("POST", "/invitations/accept", invite);
await z("GET", path, undefined, 404);
const day = "2026-11-12",
  category = "Supplies",
  key = crypto.randomUUID();
const initial = { name: "Club checking", amount: "750000", day: "2026-08-01" };
const account = await write(a, "account", initial, 200, key);
assert.equal(await write(a, "account", initial, 200, key), account);
await write(a, "account", { ...initial, name: "Second" }, 409, key);
await write(b, "account", initial, 403);
await write(a, "budget", {
  category,
  amount: "200000",
  term: "Fall 2026",
  start: "2026-08-01",
  end: "2026-12-31",
});
const id = await write(b, "request", {
  memo: "Soldering kits",
  category,
  day,
  amount: "8640",
});
const file = {
  name: "receipt.pdf",
  mimeType: "application/pdf",
  buffer: Buffer.from("%PDF-1.4\n%%EOF"),
};
const doc = await b("POST", root + "/documents/" + id + "?entry=false", {
  file,
});
assert.deepEqual(await a("GET", root + "/documents/" + doc), file.buffer);
await z("GET", root + "/documents/" + doc, undefined, 404);
const step = (who, state, version, status = 200) =>
  write(
    who,
    "transition",
    { id, state, version, day, account, reference: "Demo-123" },
    status,
  );
await step(b, "SUBMITTED", 0);
await step(b, "UNDER_REVIEW", 1, 403);
await step(a, "UNDER_REVIEW", 1);
await step(a, "APPROVED", 2);
await step(a, "APPROVED", 2, 409);
let s = await get();
assert.equal(s.summary.cash, "750000");
assert.equal(s.budgets[0].committed, "8640");
await step(a, "PAID", 3);
await step(a, "PAID", 3, 409);
s = await get();
assert.equal(s.summary.cash, "741360");
assert.equal(s.budgets[0].committed, "0");
assert.equal(s.budgets[0].spent, "8640");
assert.equal((await get(b)).entries, undefined);
await write(a, "campaign", {
  members: "leo@example.test,maya@example.test",
  due: day,
  name: "Fall dues",
  amount: "8000",
});
const dues = (await get(b)).dues;
assert.equal(dues.length, 1);
const payment = { id: dues[0].id, account, amount: "3000", day };
await write(a, "collect", payment);
await write(a, "collect", { ...payment, amount: "5001" }, 409);
assert.equal((await get()).summary.cash, "744360");
await write(a, "waive", { id: payment.id, note: "Scholarship" });
await write(a, "collect", payment, 409);
const manual = await write(a, "entry", {
  day,
  account,
  category,
  amount: "99",
  kind: "Expense",
  memo: "Correction example",
});
await write(a, "reverse", { id: manual, note: "Incorrect invoice" });
await write(a, "reverse", { id: manual, note: "Duplicate" }, 409);
assert.equal((await get()).summary.cash, "744360");
console.log(
  "Passed ledger, replay, authorization, private attachments, approval, payment, budget, dues and reversal checks",
);
for (const [month, amount, expense] of [
  ["08", "240000", "80000"],
  ["09", "288000", "100000"],
  ["10", "160000", "70000"],
  ["11", "173000", "71310"],
]) {
  const date = "2026-" + month + "-07";
  await write(a, "entry", {
    day: date,
    account,
    category: "Fundraising",
    kind: "Income",
    amount,
    memo: "Alumni sponsorship",
  });
  await write(a, "entry", {
    day: date,
    account,
    category: month === "11" ? "Supplies" : "Travel",
    kind: "Expense",
    amount: expense,
    memo: month === "11" ? "Circuit boards" : "Competition travel",
  });
}
await write(a, "budget", {
  category: "Travel",
  amount: "400000",
  term: "Fall 2026",
  start: "2026-08-01",
  end: "2026-12-31",
});
assert.equal((await get()).summary.cash, "1284050");
