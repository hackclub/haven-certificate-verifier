import { AirtableClient } from "../src/airtable/client";
import { RateLimiter } from "../src/airtable/rateLimiter";
import { Verifier } from "../src/verifier";

/**
 * A fake Airtable: `names` are the trusted organizers. It understands just enough
 * of our filter formula to pull the searched name back out. `calls` records each request.
 */
export function fakeAirtable(names: string[], opts: { status?: number } = {}) {
  const calls: URL[] = [];
  const fetchFn = (async (input: URL | string) => {
    const url = new URL(input.toString());
    calls.push(url);
    if (opts.status && opts.status !== 200) return new Response("{}", { status: opts.status });

    const formula = url.searchParams.get("filterByFormula") ?? "";
    const quoted = formula.match(/= "((?:[^"\\]|\\.)*)"/)?.[1] ?? "";
    const wanted = quoted.replace(/\\(.)/g, "$1");
    const records = names
      .filter((n) => n.replace(/ +/g, " ").trim().toLowerCase() === wanted)
      .map((n, i) => ({ id: `rec${i}`, fields: { Name: n } }));
    return Response.json({ records });
  }) as typeof fetch;
  return { fetch: fetchFn, calls };
}

export function makeVerifier(fetchFn: typeof fetch, requestsPerSecond = 100, nameFields = ["Name"]) {
  const limiter = new RateLimiter(requestsPerSecond, 50);
  const client = new AirtableClient(
    { token: "test", baseId: "appTEST", table: "Organizers", timeoutMs: 1000, fetch: fetchFn },
    limiter,
  );
  const verifier = new Verifier(client, { nameFields, hitTtlMs: 60_000, missTtlMs: 60_000, maxEntries: 100 });
  return { verifier, limiter };
}
