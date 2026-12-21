// Entry point: read config, wire the pieces together, start the server.

import { AirtableClient } from "./airtable/client";
import { RateLimiter } from "./airtable/rateLimiter";
import { createApp } from "./app";
import { ClientLimiter } from "./clientLimit";
import { loadConfig } from "./config";
import { Verifier } from "./verifier";

const config = loadConfig();

const limiter = new RateLimiter(config.airtable.requestsPerSecond, config.airtable.maxQueue);
const airtable = new AirtableClient(config.airtable, limiter);
const verifier = new Verifier(airtable, {
  nameFields: config.airtable.nameFields,
  extraFilter: config.airtable.extraFilter,
  ...config.cache,
});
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
