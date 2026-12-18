// @vitest-environment jsdom
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import Reconciliation from "../src/Reconciliation";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
test.each(["example.csv", "example.xlsx"])(
  "preview and validate %s before confirmation",
  async (name) => {
    const requests: FormData[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      if (init.method === "GET")
        return Response.json(
          _url.endsWith("/b")
            ? { run: { state: "QUEUED" } }
            : requests.length === 3
              ? [{ id: "b", created: "2026-01-02", state: "QUEUED" }]
              : [],
        );
      const data = init.body as FormData;
      requests.push(data);
      const opts = JSON.parse(String(data.get("options")));
      return Response.json(
        opts.confirm
          ? { batch: "b" }
          : opts.columns
            ? {
                preview: "reviewed",
                rows: [
                  { ordinal: 2, cents: "4200", memo: "Supplies" },
                  { ordinal: 3, error: "Missing description" },
                ],
              }
            : {
                headers: ["Date", "Amount", "Description"],
                total: 2,
                sample: [["12/1/2026", "42.00", "Supplies"]],
              },
      );
    });
    render(
      <Reconciliation
        base="/organizations/demo"
        accounts={[{ name: "Checking", id: "a" }]}
        csrf="test"
        go={() => {}}
      />,
    );
    await screen.findByText("Start with a statement");
    fireEvent.click(screen.getByText("New import"));
    const file = new File(["test"], name);
    await userEvent.upload(screen.getByLabelText(/CSV or XLSX/), file);
    fireEvent.click(screen.getByText("Preview file"));
    await screen.findByText("Validate rows");
    expect((requests[0].get("file") as File).name).toBe(name);
    fireEvent.click(screen.getByText("Validate rows"));
    await screen.findByText("Missing description");
    expect(screen.getByText("$42.00")).toBeTruthy();
    expect(requests).toHaveLength(2);
    expect(JSON.parse(String(requests[1].get("options")))).toMatchObject({
      confirm: false,
      columns: { date: 0, amount: 1, memo: 2 },
    });
    fireEvent.click(screen.getByText("Confirm import"));
    await screen.findByText(/Import saved/);
    expect(JSON.parse(String(requests[2].get("options")))).toMatchObject({
      confirm: true,
      preview: "reviewed",
    });
  },
);
