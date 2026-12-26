// Local test issuer only. Never expose this process or trust it with production data.
import { createServer } from "node:http";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
const port = Number(process.env.TEST_ISSUER_PORT ?? 9099);
const issuer = "http://127.0.0.1:" + port;
const redirect = process.env.TEST_REDIRECT ?? "http://127.0.0.1:5187/login/oauth2/code/talli";
const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const codes = new Map();
const encode = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
createServer(async (req, res) => {
  const url = new URL(req.url, issuer),
    q = url.searchParams;
  const json = (x) => {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(x));
  };
  res.setHeader("Cache-Control", "no-store");
  if (url.pathname === "/.well-known/openid-configuration")
    return json({
      issuer,
      authorization_endpoint: issuer + "/authorize",
      token_endpoint: issuer + "/token",
      jwks_uri: issuer + "/keys",
      response_types_supported: ["code"],
      subject_types_supported: ["public"],
      id_token_signing_alg_values_supported: ["RS256"],
    });
  if (url.pathname === "/keys")
    return json({
      keys: [
        {
          ...publicKey.export({ format: "jwk" }),
          kid: "demo",
          alg: "RS256",
          use: "sig",
        },
      ],
    });
  const accounts = ["maya", "leo", "zoe"];
  if (
    url.pathname === "/authorize" &&
    q.get("redirect_uri") === redirect &&
    q.get("client_id") === "demo"
  ) {
    const sub = q.get("account");
    if (!accounts.includes(sub)) {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.end(
        '<body style="margin:12vh auto;padding:20px;max-width:460px;font:16px system-ui;background:#f7f8fa;color:#18202f"><h1>Talli · Demo</h1>Choose a fictional account to continue.' +
          accounts
            .map((a) => {
              q.set("account", a);
              return (
                '<p><a style="display:block;padding:18px;background:white;border:1px solid #dae1ee;color:#254fc9;text-decoration:none;font-weight:600;border-radius:10px" href="?' +
                q.toString() +
                '">' +
                a +
                "@example.test</a></p>"
              );
            })
            .join(""),
      );
    }
    const code = randomUUID();
    codes.set(code, { sub, nonce: q.get("nonce") });
    setTimeout(() => codes.delete(code), 60000).unref();
    res.writeHead(302, {
      Location:
        redirect + "?" + new URLSearchParams({ code, state: q.get("state") }),
    });
    return res.end();
  }
  if (url.pathname === "/token" && req.method === "POST") {
    let body = "";
    for await (const chunk of req) body += chunk;
    const code = new URLSearchParams(body).get("code"),
      identity = codes.get(code);
    if (
      identity &&
      req.headers.authorization ===
        "Basic " + Buffer.from("demo:local").toString("base64")
    ) {
      codes.delete(code);
      const now = Math.floor(Date.now() / 1000);
      const payload =
        encode({ alg: "RS256", kid: "demo" }) +
        "." +
        encode({
          ...identity,
          iss: issuer,
          aud: "demo",
          iat: now,
          exp: now + 600,
          email: identity.sub + "@example.test",
          email_verified: true,
        });
      return json({
        access_token: randomUUID(),
        token_type: "Bearer",
        expires_in: 600,
        id_token:
          payload +
          "." +
          sign("sha256", Buffer.from(payload), privateKey).toString(
            "base64url",
          ),
      });
    }
  }
  res.writeHead(400);
  res.end();
}).listen(port, "127.0.0.1");
