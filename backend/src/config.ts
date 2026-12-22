// All settings come from environment variables. Bun loads `.env` automatically.
// See `.env.example` for what each one does.

export interface Config {
  port: number;
  hostname: string;

  airtable: {
    token?: string;
    baseId?: string;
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

function num(env: Record<string, string | undefined>, key: string, fallback: number): number {
  const raw = env[key]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${key} must be a positive number, got "${raw}"`);
  return value;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const token = env.AIRTABLE_TOKEN?.trim();
  const baseId = env.AIRTABLE_BASE_ID?.trim();
  if (Boolean(token) !== Boolean(baseId)) {
    throw new Error("Set both AIRTABLE_TOKEN and AIRTABLE_BASE_ID, or leave both empty for local mock mode");
  }

  return {
    port: num(env, "PORT", 3000),
    hostname: env.HOST?.trim() || "127.0.0.1",

    airtable: {
      token,
      baseId,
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
