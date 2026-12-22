// Entry point: read config, wire the pieces together, start the server.

import { AirtableClient } from "./airtable/client";
import { RateLimiter } from "./airtable/rateLimiter";
import { createApp } from "./app";
import { ClientLimiter } from "./clientLimit";
import { loadConfig } from "./config";
import { normalizeName, validateName, Verifier } from "./verifier";

const config = loadConfig();
if (!config.airtable.token && process.env.NODE_ENV === "production") {
  throw new Error("AIRTABLE_TOKEN and AIRTABLE_BASE_ID are required in production");
}

const verifier = config.airtable.token && config.airtable.baseId
  ? new Verifier(
      new AirtableClient(
        { ...config.airtable, token: config.airtable.token, baseId: config.airtable.baseId },
        new RateLimiter(config.airtable.requestsPerSecond, config.airtable.maxQueue),
      ),
      config.cache,
    )
  : createMockVerifier(process.env.DEV_VERIFIED_NAMES);

if (!config.airtable.token) {
  console.log("Airtable credentials not set; using local mock mode (see DEV_VERIFIED_NAMES in backend/.env.example).");
}
const clientLimiter = new ClientLimiter(config.clientLimit.max, config.clientLimit.windowMs);
const handle = createApp({ verifier, clientLimiter, corsOrigin: config.corsOrigin });

function clientId(req: Request, server: Bun.Server<undefined>): string {
  if (config.clientLimit.trustProxy) {
    const forwarded =
      req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    if (forwarded) return forwarded;
  }
  return server.requestIP(req)?.address ?? "unknown";
}

const server = Bun.serve({
  port: config.port,
  hostname: config.hostname,
  fetch: (req, server) => handle(req, clientId(req, server)),
});

console.log(`Haven certificate verifier listening on ${server.url}`);

function createMockVerifier(names: string | undefined): Pick<Verifier, "verify"> {
  const verifiedNames = new Set(
    (names || "Ada Lovelace,Alan Turing")
      .split(",")
      .map((name) => normalizeName(name))
      .filter(Boolean),
  );

  return {
    async verify(rawName) {
      const name = validateName(rawName);
      const match = verifiedNames.has(name);
      return match ? { verified: true, name } : { verified: false };
    },
  };
}
