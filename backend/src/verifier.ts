// The core question: "is this name on the trusted organizer list?"

import { AirtableClient, formulaField, formulaString } from "./airtable/client";
import { TtlCache } from "./cache";

export const MAX_NAME_LENGTH = 100;

export interface VerifyResult {
  verified: boolean;
  /** The name exactly as it appears on the certificate, when verified. */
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
  nameFields: string[];
  extraFilter?: string;
  hitTtlMs: number;
  missTtlMs: number;
  maxEntries: number;
}

export class Verifier {
  private readonly cache: TtlCache<VerifyResult>;
  // Identical lookups that arrive at the same time share one Airtable request.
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
    const { nameFields, extraFilter } = this.options;
    // Join the name fields with spaces ({First Name} & " " & {Last Name}). `& ""` turns
    // empty and lookup fields into text. REGEX_REPLACE collapses double spaces.
    const joined = nameFields.map((f) => `${formulaField(f)} & ""`).join(` & " " & `);
    const match = `LOWER(TRIM(REGEX_REPLACE(${joined}, " +", " "))) = ${formulaString(name)}`;
    const formula = extraFilter ? `AND(${match}, ${extraFilter})` : match;

    const records = await this.airtable.find(formula, nameFields, 1);

    // Check again on our side, so a surprising formula result can never verify the wrong person.
    const listed = records
      .map((fields) => fullName(fields, nameFields))
      .find((full) => normalizeName(full) === name);

    const result: VerifyResult = listed ? { verified: true, name: listed } : { verified: false };
    this.cache.set(name, result, result.verified ? this.options.hitTtlMs : this.options.missTtlMs);
    return result;
  }
}

/** Build the full name from a record. Lookup fields come back as arrays, text fields as strings. */
function fullName(fields: Record<string, unknown>, nameFields: string[]): string {
  return nameFields
    .flatMap((f) => [fields[f]].flat())
    .filter((v): v is string => typeof v === "string")
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}
