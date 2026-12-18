export const money = (v: bigint | string) => {
  const n = BigInt(v),
    a = n < 0n ? -n : n;
  return (
    (n < 0n ? "−" : "") +
    "$" +
    (a / 100n).toLocaleString("en-US") +
    "." +
    String(a % 100n).padStart(2, "0")
  );
};
export function cents(v: string) {
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(v))
    throw Error("Use a dollar amount with up to two decimal places.");
  const [whole, part = ""] = v.split(".");
  return String(BigInt(whole) * 100n + BigInt(part.padEnd(2, "0")));
}
export const remaining = (b: {
  amount: string;
  spent: string;
  committed: string;
}) => BigInt(b.amount) - BigInt(b.spent) - BigInt(b.committed);
export const unpaid = (d: { amount: string; paid: string; waiver: string }) =>
  d.waiver ? 0n : BigInt(d.amount) - BigInt(d.paid);
