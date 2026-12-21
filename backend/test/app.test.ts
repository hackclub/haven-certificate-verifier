import { expect, test } from "bun:test";
import { createApp } from "../src/app";
import { ClientLimiter } from "../src/clientLimit";
import { fakeAirtable, makeVerifier } from "./helpers";

function app(opts: { limit?: number; status?: number } = {}) {
  const { verifier } = makeVerifier(fakeAirtable({ users: [{ first: "Ada", last: "Lovelace", trusted: true }] }, { status: opts.status }).fetch);
  return createApp({
    verifier,
    clientLimiter: new ClientLimiter(opts.limit ?? 10, 60_000),
    corsOrigin: "*",
    log: () => {},
  });
}

const get = (path: string) => new Request(`http://localhost${path}`);

test("GET /api/verify", async () => {
  const res = await app()(get("/api/verify?name=ada%20lovelace"), "1.1.1.1");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ verified: true, name: "Ada Lovelace" });
  expect(res.headers.get("access-control-allow-origin")).toBe("*");
});

test("POST /api/verify", async () => {
  const req = new Request("http://localhost/api/verify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Grace Hopper" }),
  });
  const res = await app()(req, "1.1.1.1");
  expect(await res.json()).toEqual({ verified: false });
});

test("missing name is a 400", async () => {
  expect((await app()(get("/api/verify"), "1.1.1.1")).status).toBe(400);
});

test("each client gets a limited number of lookups", async () => {
  const handle = app({ limit: 2 });
  const statuses = [];
  for (let i = 0; i < 3; i++) statuses.push((await handle(get("/api/verify?name=Ada+Lovelace"), "1.1.1.1")).status);
  expect(statuses).toEqual([200, 200, 429]);
  expect((await handle(get("/api/verify?name=Ada+Lovelace"), "2.2.2.2")).status).toBe(200);
});

test("Airtable rate limiting becomes a 503 with Retry-After", async () => {
  const res = await app({ status: 429 })(get("/api/verify?name=Ada+Lovelace"), "1.1.1.1");
  expect(res.status).toBe(503);
  expect(res.headers.get("retry-after")).toBe("30");
});

test("health and 404", async () => {
  expect((await app()(get("/health"), "x")).status).toBe(200);
  expect((await app()(get("/nope"), "x")).status).toBe(404);
});
