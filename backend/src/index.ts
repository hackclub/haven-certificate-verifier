// Entry point: read config, wire the pieces together, start the server.

import { createApp } from "./app";
import { ClientLimiter } from "./clientLimit";
import { loadConfig } from "./config";
import { verifier } from "./verifier-instance";

const config = loadConfig();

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
