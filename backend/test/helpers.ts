import { AirtableClient, type AirtableRecord } from "../src/airtable/client";
import { RateLimiter } from "../src/airtable/rateLimiter";
import { ATTENDEES, EVENTS, USERS } from "../src/airtable/schema";
import { Verifier } from "../src/verifier";

export interface FakeBase {
  users?: { first: string; last: string; trusted?: boolean; test?: boolean }[];
  events?: { id: string; status: string; pocTrusted: boolean }[];
  attendees?: { first: string; last: string; event: string; role?: string; softDeleted?: boolean }[];
}

/**
 * A fake Airtable base. It only understands the name and record ID parts of our formulas;
 * flags like "Is Trusted Organizer" are left for the verifier to check, which it does anyway.
 * `calls` records every request.
 */
export function fakeAirtable(base: FakeBase, opts: { status?: number } = {}) {
  const tables: Record<string, AirtableRecord[]> = {
    [USERS.table]: (base.users ?? []).map((u, i) => ({
      id: `recUser${i}`,
      fields: {
        [USERS.firstName]: u.first,
        [USERS.lastName]: u.last,
        ...(u.trusted ? { [USERS.isTrusted]: true } : {}),
        ...(u.test ? { [USERS.isTest]: true } : {}),
      },
    })),
    [ATTENDEES.table]: (base.attendees ?? []).map((a, i) => ({
      id: `recAtt${i}`,
      fields: {
        [ATTENDEES.firstName]: [a.first], // lookups come back as arrays
        [ATTENDEES.lastName]: [a.last],
        [ATTENDEES.role]: a.role ?? "Organizer",
        [ATTENDEES.event]: [a.event],
        ...(a.softDeleted ? { [ATTENDEES.softDeleted]: true } : {}),
      },
    })),
    [EVENTS.table]: (base.events ?? []).map((e) => ({
      id: e.id,
      fields: { [EVENTS.status]: e.status, [EVENTS.pocIsTrusted]: [e.pocTrusted] },
    })),
  };

  const calls: URL[] = [];
  const fetchFn = (async (input: URL | string) => {
    const url = new URL(input.toString());
    calls.push(url);
    if (opts.status && opts.status !== 200) return new Response("{}", { status: opts.status });

    const table = decodeURIComponent(url.pathname.split("/").pop()!);
    const formula = url.searchParams.get("filterByFormula") ?? "";
    let records = tables[table] ?? [];

    const quotedName = formula.match(/" \+", " "\)\)\) = "((?:[^"\\]|\\.)*)"/)?.[1];
    if (quotedName !== undefined) {
      const wanted = quotedName.replace(/\\(.)/g, "$1");
      records = records.filter((r) => {
        const full = [r.fields["First Name"], r.fields["Last Name"]].flat().join(" ");
        return full.replace(/ +/g, " ").trim().toLowerCase() === wanted;
      });
    }
    const ids = [...formula.matchAll(/RECORD_ID\(\) = "(rec\w+)"/g)].map((m) => m[1]);
    if (ids.length) records = records.filter((r) => ids.includes(r.id));

    return Response.json({ records });
  }) as typeof fetch;
  return { fetch: fetchFn, calls };
}

export function makeVerifier(fetchFn: typeof fetch, requestsPerSecond = 100) {
  const limiter = new RateLimiter(requestsPerSecond, 50);
  const client = new AirtableClient({ token: "test", baseId: "appTEST", timeoutMs: 1000, fetch: fetchFn }, limiter);
  const verifier = new Verifier(client, { hitTtlMs: 60_000, missTtlMs: 60_000, maxEntries: 100 });
  return { verifier, limiter };
}
