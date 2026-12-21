// The core question: "is this name a Haven trusted organizer?"
// The rules and the Airtable fields they use are in ./airtable/schema.ts.

import { AirtableClient, formulaField as f, formulaString } from "./airtable/client";
import { ATTENDEES, EVENTS, USERS } from "./airtable/schema";
import { TtlCache } from "./cache";

export const MAX_NAME_LENGTH = 100;
const MAX_MATCHES = 10; // people can share a name; look at a few records, not one

export interface VerifyResult {
  verified: boolean;
  /** The name as it is stored in Airtable, when verified. */
  name?: string;
}

export class InvalidNameError extends Error {}

/**
 * Normalize a name so small differences don't matter:
 * Unicode NFC, trimmed, runs of spaces collapsed, lowercase.
 * "  ada   LOVELACE " and "Ada Lovelace" are the same name.
 */
export function normalizeName(input: string): string {
  return input.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
}

/** Check user input before it gets anywhere near Airtable. */
export function validateName(input: unknown): string {
  if (typeof input !== "string") throw new InvalidNameError("name is required");
  // Control characters have no place in a name.
  if (/[\u0000-\u001f\u007f]/.test(input)) throw new InvalidNameError("name contains invalid characters");
  const name = normalizeName(input);
  if (name.length < 2) throw new InvalidNameError("name is too short");
  if (name.length > MAX_NAME_LENGTH) throw new InvalidNameError(`name is longer than ${MAX_NAME_LENGTH} characters`);
  return name;
}

export interface VerifierOptions {
  hitTtlMs: number;
  missTtlMs: number;
  maxEntries: number;
}

type Fields = Record<string, unknown>;

export class Verifier {
  private readonly cache: TtlCache<VerifyResult>;
  // Identical lookups that arrive at the same time share one set of Airtable requests.
  private readonly inFlight = new Map<string, Promise<VerifyResult>>();

  constructor(
    private readonly airtable: AirtableClient,
    private readonly options: VerifierOptions,
  ) {
    this.cache = new TtlCache(options.maxEntries);
  }

  async verify(rawName: unknown): Promise<VerifyResult> {
    const name = validateName(rawName);

    const cached = this.cache.get(name);
    if (cached) return cached;

    const pending = this.inFlight.get(name);
    if (pending) return pending;

    const lookup = this.lookup(name).finally(() => this.inFlight.delete(name));
    this.inFlight.set(name, lookup);
    return lookup;
  }

  private async lookup(name: string): Promise<VerifyResult> {
    const listed = (await this.flaggedUser(name)) ?? (await this.eventOrganizer(name));
    const result: VerifyResult = listed ? { verified: true, name: listed } : { verified: false };
    this.cache.set(name, result, result.verified ? this.options.hitTtlMs : this.options.missTtlMs);
    return result;
  }

  /** Rule 1: a Users record with this name and "Is Trusted Organizer" ticked. */
  private async flaggedUser(name: string): Promise<string | undefined> {
    const formula = `AND(${nameMatches(USERS.firstName, USERS.lastName, name)}, ${f(USERS.isTrusted)}, NOT(${f(USERS.isTest)}))`;
    const records = await this.airtable.find(
      USERS.table,
      formula,
      [USERS.firstName, USERS.lastName, USERS.isTrusted, USERS.isTest],
      MAX_MATCHES,
    );
    // Check everything again on our side, so a surprising formula result can't verify the wrong person.
    return records
      .filter((r) => r.fields[USERS.isTrusted] === true && r.fields[USERS.isTest] !== true)
      .map((r) => fullName(r.fields, USERS.firstName, USERS.lastName))
      .find((full) => normalizeName(full) === name);
  }

  /** Rule 2: an organizer of an Active event whose PoC is a trusted organizer. */
  private async eventOrganizer(name: string): Promise<string | undefined> {
    const a = ATTENDEES;
    const formula =
      `AND(${nameMatches(a.firstName, a.lastName, name)}, ${f(a.role)} = ${formulaString(a.organizerRole)}, ` +
      `NOT(${f(a.softDeleted)}), ${f(a.eventStatus)} & "" = ${formulaString(EVENTS.activeStatus)})`;
    const rows = await this.airtable.find(
      a.table,
      formula,
      [a.firstName, a.lastName, a.role, a.softDeleted, a.event],
      MAX_MATCHES,
    );

    const matches = rows
      .filter((r) => r.fields[a.role] === a.organizerRole && r.fields[a.softDeleted] !== true)
      .map((r) => ({ full: fullName(r.fields, a.firstName, a.lastName), events: strings(r.fields[a.event]) }))
      .filter((m) => normalizeName(m.full) === name && m.events.length > 0);
    if (matches.length === 0) return undefined;

    const eventIds = [...new Set(matches.flatMap((m) => m.events))].filter((id) => /^rec[A-Za-z0-9]+$/.test(id));
    const byId = `OR(${eventIds.map((id) => `RECORD_ID() = ${formulaString(id)}`).join(", ")})`;
    const events = await this.airtable.find(
      EVENTS.table,
      `AND(${byId}, ${f(EVENTS.status)} = ${formulaString(EVENTS.activeStatus)})`,
      [EVENTS.status, EVENTS.pocIsTrusted],
      eventIds.length,
    );
    const qualifying = new Set(
      events
        .filter((e) => e.fields[EVENTS.status] === EVENTS.activeStatus && [e.fields[EVENTS.pocIsTrusted]].flat().includes(true))
        .map((e) => e.id),
    );
    return matches.find((m) => m.events.some((id) => qualifying.has(id)))?.full;
  }
}

/** Formula: the first and last name fields, joined like "First Last", equal `name` (case and spacing ignored). */
function nameMatches(firstField: string, lastField: string, name: string): string {
  // `& ""` turns empty and lookup fields into text. REGEX_REPLACE collapses double spaces.
  const joined = `${f(firstField)} & " " & ${f(lastField)} & ""`;
  return `LOWER(TRIM(REGEX_REPLACE(${joined}, " +", " "))) = ${formulaString(name)}`;
}

/** Build "First Last" from a record. Lookup fields come back as arrays, text fields as strings. */
function fullName(fields: Fields, firstField: string, lastField: string): string {
  return [...strings(fields[firstField]), ...strings(fields[lastField])].join(" ").replace(/\s+/g, " ").trim();
}

function strings(value: unknown): string[] {
  return [value].flat().filter((v): v is string => typeof v === "string");
}
