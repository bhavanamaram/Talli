type Row = Record<string, string>;
export function encodeCsv(rows: Row[], keys: string[]) {
  const quote = (raw: string) => {
    const s = String(raw ?? "");
    if (/^-?[0-9]+$/.test(s)) return '"' + s + '"';
    const safe =
      /^[\s\p{Cf}]*[=+@\-＝＋－＠]/u.test(s) || /^[\t\r\n]/.test(s)
        ? "'" + s
        : s;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  return [keys, ...rows.map((r) => keys.map((k) => r[k]))]
    .map((values) => values.map(quote).join(","))
    .join("\r\n");
}
export function csv(rows: Row[], keys: string[], name = "talli") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([encodeCsv(rows, keys)], { type: "text/csv;charset=utf-8" }),
  );
  a.download = name + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
