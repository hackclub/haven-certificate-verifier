import { describe, expect, test } from "bun:test";
import { AirtableConfigError, AirtableUnavailableError, formulaString } from "../src/airtable/client";
import { InvalidNameError, normalizeName } from "../src/verifier";
import { fakeAirtable, makeVerifier } from "./helpers";

describe("normalizeName", () => {
  test("ignores case, outer spaces and repeated spaces", () => {
    expect(normalizeName("  Ada   LOVELACE ")).toBe("ada lovelace");
  });
});

describe("formulaString", () => {
  test("escapes quotes and backslashes", () => {
    expect(formulaString(`a"b\\c`)).toBe(`"a\\"b\\\\c"`);
  });
});

describe("Verifier", () => {
  test("verifies a listed name and returns it as written", async () => {
    const air = fakeAirtable(["Ada Lovelace"]);
    const { verifier } = makeVerifier(air.fetch);
    expect(await verifier.verify("  ada lovelace ")).toEqual({ verified: true, name: "Ada Lovelace" });
  });

  test("rejects a name that is not listed", async () => {
    const { verifier } = makeVerifier(fakeAirtable(["Ada Lovelace"]).fetch);
    expect(await verifier.verify("Grace Hopper")).toEqual({ verified: false });
  });

  test("handles apostrophes and quotes in names", async () => {
    const { verifier } = makeVerifier(fakeAirtable([`Conan O'Brien`, `Dwayne "The Rock" Johnson`]).fetch);
    expect((await verifier.verify("conan o'brien")).verified).toBe(true);
    expect((await verifier.verify(`dwayne "the rock" johnson`)).verified).toBe(true);
  });

  test("asks Airtable only for the name field and one record", async () => {
    const air = fakeAirtable(["Ada Lovelace"]);
    const { verifier } = makeVerifier(air.fetch);
    await verifier.verify("Ada Lovelace");
    expect(air.calls[0]!.searchParams.getAll("fields[]")).toEqual(["Name"]);
    expect(air.calls[0]!.searchParams.get("maxRecords")).toBe("1");
  });

  test("caches answers, and shares one request between identical lookups", async () => {
    const air = fakeAirtable(["Ada Lovelace"]);
    const { verifier } = makeVerifier(air.fetch);
    await Promise.all([verifier.verify("Ada Lovelace"), verifier.verify("ada lovelace")]);
    await verifier.verify("ADA LOVELACE");
    expect(air.calls.length).toBe(1);
  });

  test("rejects empty, too long and control-character names without calling Airtable", async () => {
    const air = fakeAirtable([]);
    const { verifier } = makeVerifier(air.fetch);
    for (const bad of [undefined, "", " a ", "x".repeat(101), "Ada\nLovelace"]) {
      await expect(verifier.verify(bad)).rejects.toBeInstanceOf(InvalidNameError);
    }
    expect(air.calls.length).toBe(0);
  });

  test("a 429 pauses all lookups for 30 seconds", async () => {
    const { verifier, limiter } = makeVerifier(fakeAirtable([], { status: 429 }).fetch);
    await expect(verifier.verify("Ada Lovelace")).rejects.toBeInstanceOf(AirtableUnavailableError);
    await Bun.sleep(5);
    expect(limiter.pausedFor()).toBeGreaterThan(29_000);
    await expect(verifier.verify("Grace Hopper")).rejects.toBeInstanceOf(AirtableUnavailableError);
  });

  test("a bad token is reported as a setup problem", async () => {
    const { verifier } = makeVerifier(fakeAirtable([], { status: 401 }).fetch);
    await expect(verifier.verify("Ada Lovelace")).rejects.toBeInstanceOf(AirtableConfigError);
  });
});

test("joins several name fields (first + last)", async () => {
  const calls: URL[] = [];
  const fetchFn = (async (input: URL | string) => {
    const url = new URL(input.toString());
    calls.push(url);
    return Response.json({ records: [{ id: "rec1", fields: { "First Name": "Ada", "Last Name": " Lovelace" } }] });
  }) as typeof fetch;
  const { verifier } = makeVerifier(fetchFn, 100, ["First Name", "Last Name"]);
  expect(await verifier.verify("ada lovelace")).toEqual({ verified: true, name: "Ada Lovelace" });
  expect(calls[0]!.searchParams.get("filterByFormula")).toBe(
    `LOWER(TRIM(REGEX_REPLACE({First Name} & "" & " " & {Last Name} & "", " +", " "))) = "ada lovelace"`,
  );
  expect(calls[0]!.searchParams.getAll("fields[]")).toEqual(["First Name", "Last Name"]);
});
