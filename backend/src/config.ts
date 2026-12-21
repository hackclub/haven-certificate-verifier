// All settings come from environment variables. Bun loads `.env` automatically.
// See `.env.example` for what each one does.

export interface Config {
  port: number;
  hostname: string;

  airtable: {
    token: string;
    baseId: string;
    table: string; // table name or ID (tbl...)
    nameFields: string[]; // field(s) that, joined with spaces, give the name on the certificate
    extraFilter?: string; // optional formula, e.g. {Status} = "Active"
    requestsPerSecond: number; // Airtable allows 5/s per base; stay under it
    maxQueue: number; // lookups allowed to wait for a slot before we answer 503
    timeoutMs: number;
  };

  cache: {
    hitTtlMs: number; // how long a "verified" answer is reused
    missTtlMs: number; // how long a "not found" answer is reused
    maxEntries: number;
  };

  clientLimit: {
    max: number; // lookups per client per window
    windowMs: number;
    trustProxy: boolean; // read the client IP from X-Forwarded-For / CF-Connecting-IP
  };

  corsOrigin: string; // "*" or a comma-separated list of origins
}

function required(env: Record<string, string | undefined>, key: string): string {
  const value = env[key]?.trim();
  if (!value) throw new Error(`Missing required environment variable ${key} (see .env.example)`);
  return value;
}

function num(env: Record<string, string | undefined>, key: string, fallback: number): number {
  const raw = env[key]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${key} must be a positive number, got "${raw}"`);
  return value;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  return {
    port: num(env, "PORT", 3000),
    hostname: env.HOST?.trim() || "127.0.0.1",

    airtable: {
      token: required(env, "AIRTABLE_TOKEN"),
      baseId: required(env, "AIRTABLE_BASE_ID"),
      table: required(env, "AIRTABLE_TABLE"),
      nameFields: required(env, "AIRTABLE_NAME_FIELDS")
        .split(",")
        .map((f) => f.trim())
        .filter(Boolean),
      extraFilter: env.AIRTABLE_EXTRA_FILTER?.trim() || undefined,
      requestsPerSecond: Math.min(num(env, "AIRTABLE_REQUESTS_PER_SECOND", 4), 5),
      maxQueue: num(env, "AIRTABLE_MAX_QUEUE", 50),
      timeoutMs: num(env, "AIRTABLE_TIMEOUT_MS", 10_000),
    },

    cache: {
      hitTtlMs: num(env, "CACHE_HIT_TTL_SECONDS", 600) * 1000,
      missTtlMs: num(env, "CACHE_MISS_TTL_SECONDS", 60) * 1000,
      maxEntries: num(env, "CACHE_MAX_ENTRIES", 5000),
    },

    clientLimit: {
      max: num(env, "CLIENT_RATE_LIMIT", 10),
      windowMs: num(env, "CLIENT_RATE_WINDOW_SECONDS", 60) * 1000,
      trustProxy: env.TRUST_PROXY === "true",
    },

    corsOrigin: env.CORS_ORIGIN?.trim() || "*",
  };
}
