import { request } from "@playwright/test";
import assert from "node:assert/strict";
const baseURL = process.env.TEST_ORIGIN ?? "http://127.0.0.1:5187";
const api = "/api/v1";
export async function login(name) {
  const c = await request.newContext({ baseURL });
  assert.equal((await c.get(api + "/me")).status(), 401);
  const redirect = await c.get("/oauth2/authorization/talli", {
    maxRedirects: 0,
  });
  const auth = await c.get(redirect.headers().location + "&account=" + name);
  assert.equal(auth.url(), baseURL + "/");
  const me = await c.get(api + "/me");
  assert.equal(me.status(), 200, auth.url().split("?")[0]);
  const { csrf, email } = await me.json();
  assert.equal(email, name + "@example.test");
  assert.equal(
    (
      await c.post(api + "/organizations", { data: { name: "blocked" } })
    ).status(),
    403,
  );
  return async (
    method,
    path,
    data,
    status = 200,
    key = crypto.randomUUID(),
  ) => {
    const r = await c.fetch(api + path, {
      method,
      ...(data?.file ? { multipart: data } : { data }),
      headers: { "X-CSRF-TOKEN": csrf, "Idempotency-Key": key },
    });
    if (status === "raw") return r.status();
    assert.equal(
      r.status(),
      status,
      method + " " + path + " " + (await r.text()),
    );
    if (status === 200 && path.includes("/documents/") && method === "GET")
      return r.body();
    if (status === 200 && (await r.text())) return r.json();
  };
}
