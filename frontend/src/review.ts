export type External = {
  id: string;
  ordinal: number;
  memo: string;
  party: string;
  reference: string;
  day: string;
  cents: string;
  raw: string;
  linked: string;
  warning: string;
  error: string;
  member: boolean;
};
export type Target = {
  id: string;
  kind: string;
  memo: string;
  party: string;
  day: string;
  cents: string;
  missing: boolean;
};
export type Candidate = {
  external: string;
  target: string;
  score: number;
  suggested: boolean;
  ambiguous: boolean;
  explanation: string;
  rejected: boolean;
};
export const fields: Record<string, string> = {
  date: "Date",
  memo: "Description",
  amount: "Amount",
  party: "Counterparty",
  reference: "Source ID",
  direction: "Direction",
  currency: "Currency",
};
const aliases: Record<string, string[]> = {
  date: ["date", "posteddate", "transactiondate"],
  memo: ["memo", "description", "details", "narrative"],
  amount: ["amount", "net", "transactionamount"],
  party: ["name", "counterparty", "payee", "email", "memberemail"],
  reference: ["sourceid", "id", "reference", "transactionid"],
  direction: ["direction", "debitcredit"],
  currency: ["currency"],
};
export function guess(headers: string[]) {
  const result: Record<string, number> = {};
  for (const [key, names] of Object.entries(aliases)) {
    const i = headers.findIndex((h) =>
      names.includes(h.toLowerCase().replace(/[^a-z]/g, "")),
    );
    if (i !== -1) result[key] = i;
  }
  return result;
}
export function status(
  r: External,
  c: Candidate[],
  targets: Map<string, Target>,
) {
  if (r.error) return "Excluded";
  if (!r.day) return r.member ? "Active member" : "Unknown member";
  if (r.linked) return r.linked === "Duplicate" ? "Duplicate" : "Confirmed";
  if (r.warning) return "Possible duplicate";
  const best = c.find(
    (x) => x.suggested && !x.rejected && targets.has(x.target),
  );
  if (best) return best.ambiguous ? "Ambiguous" : "Suggested";
  const available = c.filter((x) => !x.rejected && targets.has(x.target));
  if (!available.length) return "Unmatched";
  return available.some((x) => targets.get(x.target)?.cents === r.cents)
    ? "Review"
    : "Amount differs";
}
