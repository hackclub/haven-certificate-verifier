// HTTP routes. Kept separate from the server so tests can call `handle` directly.
//
//   GET  /health                   -> { ok: true }
//   GET  /api/verify?name=Ada+Lovelace
//   POST /api/verify  { "name": "Ada Lovelace" }
//        -> 200 { verified: true, name: "Ada Lovelace" } | { verified: false }
//        -> 400 bad name, 429 too many lookups, 503 Airtable busy, 500 setup problem

import { AirtableConfigError, AirtableUnavailableError } from "./airtable/client";
import { QueueFullError } from "./airtable/rateLimiter";
import type { ClientLimiter } from "./clientLimit";
import { InvalidNameError, type Verifier } from "./verifier";

export interface AppDeps {
  verifier: Pick<Verifier, "verify">;
  clientLimiter: ClientLimiter;
  corsOrigin: string;
  log?: (message: string) => void;
}

export function createApp({ verifier, clientLimiter, corsOrigin, log = console.error }: AppDeps) {
  const allowedOrigins = corsOrigin.split(",").map((o) => o.trim());

  function corsHeaders(req: Request): Record<string, string> {
    const origin = req.headers.get("origin");
    let allow: string | null = null;
    if (allowedOrigins.includes("*")) allow = "*";
    else if (origin && allowedOrigins.includes(origin)) allow = origin;
    if (!allow) return {};
    return {
      "Access-Control-Allow-Origin": allow,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      Vary: "Origin",
    };
  }

  function json(req: Request, status: number, body: unknown, headers: Record<string, string> = {}): Response {
    return Response.json(body, {
      status,
      headers: { ...corsHeaders(req), "Cache-Control": "no-store", ...headers },
    });
  }

  async function readName(req: Request): Promise<unknown> {
    if (req.method === "GET") return new URL(req.url).searchParams.get("name");
    const body = (await req.json().catch(() => null)) as { name?: unknown } | null;
    return body?.name;
  }

  async function verify(req: Request, clientId: string): Promise<Response> {
    const limit = clientLimiter.hit(clientId);
    const limitHeaders = {
      "RateLimit-Remaining": String(limit.remaining),
      "RateLimit-Reset": String(limit.resetSeconds),
    };
    if (!limit.allowed) {
      return json(
        req,
        429,
        { error: "Too many lookups. Try again in a minute." },
        { ...limitHeaders, "Retry-After": String(limit.resetSeconds) },
      );
    }

    try {
      const result = await verifier.verify(await readName(req));
      return json(req, 200, result, limitHeaders);
    } catch (error) {
      if (error instanceof InvalidNameError) return json(req, 400, { error: error.message }, limitHeaders);
      if (error instanceof AirtableUnavailableError || error instanceof QueueFullError) {
        const retryAfter = error instanceof AirtableUnavailableError ? error.retryAfterSeconds : 5;
        log(`verify: ${error.message}`);
        return json(
          req,
          503,
          { error: "The verifier is busy. Try again shortly." },
          { ...limitHeaders, "Retry-After": String(retryAfter) },
        );
      }
      if (error instanceof AirtableConfigError) log(`verify: setup problem: ${error.message}`);
      else log(`verify: unexpected error: ${(error as Error)?.stack ?? error}`);
      return json(req, 500, { error: "Something went wrong on our side." }, limitHeaders);
    }
  }

  return async function handle(req: Request, clientId: string): Promise<Response> {
    const { pathname } = new URL(req.url);

    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(req) });

    if (pathname === "/health" && req.method === "GET") return json(req, 200, { ok: true });

    if (pathname === "/api/verify") {
      if (req.method === "GET" || req.method === "POST") return verify(req, clientId);
      return json(req, 405, { error: "Use GET or POST" }, { Allow: "GET, POST, OPTIONS" });
    }

    return json(req, 404, { error: "Not found" });
  };
}
