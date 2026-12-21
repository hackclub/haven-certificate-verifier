import { describe, expect, test } from "bun:test";
import { AirtableConfigError, AirtableUnavailableError, formulaString } from "../src/airtable/client";
import { USERS } from "../src/airtable/schema";
import { InvalidNameError, normalizeName } from "../src/verifier";
import { type FakeBase, fakeAirtable, makeVerifier } from "./helpers";

// Lyon is Active with a trusted PoC (qualifies). Auckland is Cancelled.
// Oslo is Active but its PoC isn't trusted.
const base: FakeBase = {
  users: [
    { first: "Ada", last: "Lovelace", trusted: true }, // a PoC
    { first: "Grace", last: "Hopper" }, // signed up, not trusted
    { first: "Test", last: "Account", trusted: true, test: true },
    { first: "Conan", last: "O'Brien", trusted: true },
    { first: "Dwayne", last: `"The Rock" Johnson`, trusted: true },
  ],
  events: [
    { id: "recLyon", status: "Active", pocTrusted: true },
    { id: "recAuckland", status: "Cancelled", pocTrusted: true },
    { id: "recOslo", status: "Active", pocTrusted: false },
  ],
  attendees: [
    { first: "Alan", last: "Turing", event: "recLyon" }, // co-organizer of a qualifying event
    { first: "Katherine", last: "Johnson", event: "recAuckland" },
    { first: "Linus", last: "Torvalds", event: "recOslo" },
    { first: "Hedy", last: "Lamarr", event: "recLyon", role: "Volunteer" },
    { first: "Edsger", last: "Dijkstra", event: "recLyon", role: "Participant" },
    { first: "Barbara", last: "Liskov", event: "recLyon", softDeleted: true },
  ],
};

const verified = async (name: string) => (await makeVerifier(fakeAirtable(base).fetch).verifier.verify(name)).verified;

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

describe("who counts as a trusted organizer", () => {
  test("a user with Is Trusted Organizer ticked, returned as stored", async () => {
    const { verifier } = makeVerifier(fakeAirtable(base).fetch);
    expect(await verifier.verify("  ada   LOVELACE ")).toEqual({ verified: true, name: "Ada Lovelace" });
  });

  test("an organizer of an Active event whose PoC is trusted", async () => {
    const { verifier } = makeVerifier(fakeAirtable(base).fetch);
    expect(await verifier.verify("alan turing")).toEqual({ verified: true, name: "Alan Turing" });
  });

  test("not: a user who isn't ticked, or a test account", async () => {
    expect(await verified("Grace Hopper")).toBe(false);
    expect(await verified("Test Account")).toBe(false);
  });

  test("not: organizers of a cancelled event or of an event with an untrusted PoC", async () => {
    expect(await verified("Katherine Johnson")).toBe(false);
    expect(await verified("Linus Torvalds")).toBe(false);
  });

  test("not: volunteers, participants or soft-deleted organizers of a qualifying event", async () => {
    expect(await verified("Hedy Lamarr")).toBe(false);
    expect(await verified("Edsger Dijkstra")).toBe(false);
    expect(await verified("Barbara Liskov")).toBe(false);
  });

  test("not: unknown names", async () => {
    expect(await verified("Nobody Atall")).toBe(false);
  });

  test("names with apostrophes and quotes", async () => {
    expect(await verified("conan o'brien")).toBe(true);
    expect(await verified(`dwayne "the rock" johnson`)).toBe(true);
  });
});

describe("Airtable usage", () => {
  test("never asks for email or other personal fields", async () => {
    const air = fakeAirtable(base);
    await makeVerifier(air.fetch).verifier.verify("Alan Turing");
    const fields = air.calls.flatMap((u) => u.searchParams.getAll("fields[]"));
    expect(fields).not.toContain("Email");
    expect(air.calls[0]!.searchParams.getAll("fields[]")).toContain(USERS.firstName);
  });

  test("caches answers, and shares requests between identical lookups", async () => {
    const air = fakeAirtable(base);
    const { verifier } = makeVerifier(air.fetch);
    await Promise.all([verifier.verify("Alan Turing"), verifier.verify("alan turing")]);
    expect(air.calls.length).toBe(3); // Users, Attendees, Events
    await verifier.verify("ALAN TURING");
    expect(air.calls.length).toBe(3);
  });

  test("a trusted user is answered with one request", async () => {
    const air = fakeAirtable(base);
    await makeVerifier(air.fetch).verifier.verify("Ada Lovelace");
    expect(air.calls.length).toBe(1);
  });

  test("rejects empty, too long and control-character names without calling Airtable", async () => {
    const air = fakeAirtable(base);
    const { verifier } = makeVerifier(air.fetch);
    for (const bad of [undefined, "", " a ", "x".repeat(101), "Ada\nLovelace"]) {
      await expect(verifier.verify(bad)).rejects.toBeInstanceOf(InvalidNameError);
    }
    expect(air.calls.length).toBe(0);
  });

  test("a 429 pauses all lookups for 30 seconds", async () => {
    const { verifier, limiter } = makeVerifier(fakeAirtable(base, { status: 429 }).fetch);
    await expect(verifier.verify("Ada Lovelace")).rejects.toBeInstanceOf(AirtableUnavailableError);
    expect(limiter.pausedFor()).toBeGreaterThan(29_000);
    await expect(verifier.verify("Grace Hopper")).rejects.toBeInstanceOf(AirtableUnavailableError);
  });

  test("a bad token is reported as a setup problem", async () => {
    const { verifier } = makeVerifier(fakeAirtable(base, { status: 401 }).fetch);
    await expect(verifier.verify("Ada Lovelace")).rejects.toBeInstanceOf(AirtableConfigError);
  });
});
