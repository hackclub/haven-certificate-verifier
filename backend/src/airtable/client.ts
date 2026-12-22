// A tiny Airtable client that only does what the verifier needs: find at most
// one record whose name matches. Every request goes through the RateLimiter.

import { RateLimiter } from "./rateLimiter";

const AIRTABLE_API = "https://api.airtable.com/v0";
const RATE_LIMIT_PENALTY_MS = 30_000; // Airtable's documented wait after a 429

/** Airtable is rate limiting us or is down: the caller should retry later. */
export class AirtableUnavailableError extends Error {
  constructor(
    message: string,
    readonly retryAfterSeconds: number,
  ) {
    super(message);
  }
}

/** Airtable refused the request for a reason retrying won't fix (bad token, wrong table...). */
export class AirtableConfigError extends Error {}

export interface AirtableOptions {
  token: string;
  baseId: string;
  timeoutMs: number;
  fetch?: typeof fetch; // swappable for tests
}

export interface AirtableRecord {
  id: string;
  fields: Record<string, unknown>;
}

interface ListResponse {
  records: AirtableRecord[];
}

export class AirtableClient {
  private readonly fetch: typeof fetch;

  constructor(
    private readonly options: AirtableOptions,
    private readonly limiter: RateLimiter,
  ) {
    this.fetch = options.fetch ?? fetch;
  }

  /**
   * Return up to `maxRecords` records of `table` matching `formula`,
   * fetching only `fields` (so we never pull emails or other personal data).
   */
  async find(table: string, formula: string, fields: string[], maxRecords = 1): Promise<AirtableRecord[]> {
    // If Airtable told us to back off, fail fast instead of piling up requests.
    const paused = this.limiter.pausedFor();
    if (paused > 0) {
      throw new AirtableUnavailableError("Airtable rate limit cooldown", Math.ceil(paused / 1000));
    }

    const url = new URL(`${AIRTABLE_API}/${this.options.baseId}/${encodeURIComponent(table)}`);
    url.searchParams.set("filterByFormula", formula);
    url.searchParams.set("maxRecords", String(maxRecords));
    url.searchParams.set("pageSize", String(maxRecords));
    for (const field of fields) url.searchParams.append("fields[]", field);

    return this.limiter.schedule(() => this.request(url, 1));
  }

  private async request(url: URL, retriesLeft: number): Promise<AirtableRecord[]> {
    let res: Response;
    try {
      res = await this.fetch(url, {
        headers: { Authorization: `Bearer ${this.options.token}` },
        signal: AbortSignal.timeout(this.options.timeoutMs),
      });
    } catch (error) {
      throw new AirtableUnavailableError(`Could not reach Airtable: ${(error as Error).message}`, 5);
    }

    if (res.ok) {
      const body = (await res.json()) as ListResponse;
      return body.records;
    }

    if (res.status === 429) {
      this.limiter.pause(RATE_LIMIT_PENALTY_MS);
      throw new AirtableUnavailableError("Airtable rate limit hit", RATE_LIMIT_PENALTY_MS / 1000);
    }

    if (res.status >= 500) {
      if (retriesLeft > 0) {
        // One retry, still through the limiter so it counts against the budget.
        await new Promise<void>((resolve) => setTimeout(resolve, 500));
        return this.limiter.schedule(() => this.request(url, retriesLeft - 1));
      }
      throw new AirtableUnavailableError(`Airtable returned ${res.status}`, 10);
    }

    // 401, 403, 404, 422: our setup is wrong. Log the details, don't show them to visitors.
    const detail = await res.text().catch(() => "");
    throw new AirtableConfigError(`Airtable returned ${res.status}: ${detail.slice(0, 500)}`);
  }
}

/** Quote a value as an Airtable formula string literal. */
export function formulaString(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/** Reference a field by name in a formula. */
export function formulaField(name: string): string {
  if (/[{}]/.test(name)) throw new Error(`Field names with { or } are not supported: ${name}`);
  return `{${name}}`;
}
