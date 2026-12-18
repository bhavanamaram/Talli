export type Row = Record<string, string>;
export type Snapshot = {
  asOf: string;
  activity: Row[];
  terms: Row[];
  budgets: Row[];
  accounts?: Row[];
  requests?: Row[];
  dues?: Row[];
  unresolved?: Row[];
};
export const sum = (rows: Row[], k: string) =>
  rows.reduce((v, r) => v + BigInt(r[k]), 0n);
export const amounts = new Set([
  "income",
  "expenses",
  "net",
  "spent",
  "committed",
  "amount",
  "remaining",
  "balance",
  "paid",
  "waived",
  "outstanding",
]);
export function sections(data: Snapshot, handoff: boolean) {
  const budgets = data.budgets.map((b) => ({
    ...b,
    remaining: String(BigInt(b.amount) - BigInt(b.spent) - BigInt(b.committed)),
  }));
  const groups: { title: string; keys: string[]; rows: Row[] }[] = [];
  function add(title: string, keys: string, rows: Row[]) {
    groups.push({ title, keys: keys.split(" "), rows });
  }
  if (!handoff) {
    add(
      "Income and expenses",
      "month category income expenses net",
      data.activity,
    );
    add(
      "Academic terms",
      "term start_day end_day income expenses net",
      data.terms,
    );
  }
  if (handoff) add("Recorded balances", "name balance", data.accounts ?? []);
  add(
    "Budget utilization",
    "term scope category start_day end_day amount spent committed remaining",
    budgets,
  );
  if (data.accounts) {
    const requests = data.requests ?? [];
    if (handoff) {
      add(
        "Approved to pay",
        "day email memo amount",
        requests.filter((r) => r.state === "APPROVED"),
      );
      add(
        "Pending review",
        "day email memo state amount",
        requests.filter((r) =>
          ["SUBMITTED", "UNDER_REVIEW", "NEEDS_INFORMATION"].includes(r.state),
        ),
      );
    } else add("Reimbursements", "day email memo state amount", requests);
    add(
      handoff ? "Unpaid dues" : "Membership dues",
      "name email due amount paid waived outstanding",
      (data.dues ?? []).filter((r) => !handoff || BigInt(r.outstanding) > 0n),
    );
    add(
      "Unresolved items",
      "day name filename ordinal memo amount warning",
      data.unresolved ?? [],
    );
  }
  return groups;
}
export function packet(groups: ReturnType<typeof sections>, asOf: string) {
  const keys = [
    "snapshot",
    "section",
    ...new Set(groups.flatMap((g) => g.keys)),
  ];
  const rows = groups.flatMap((g) =>
    (g.rows.length ? g.rows : [{} as Row]).map((r) =>
      Object.fromEntries(
        keys.map((k) => [
          k,
          k === "snapshot"
            ? asOf
            : k === "section"
              ? g.title
              : g.keys.includes(k)
                ? (r[k] ?? "")
                : "",
        ]),
      ),
    ),
  );
  return { keys, rows };
}
