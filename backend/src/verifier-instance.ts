import { AirtableClient } from "./airtable/client";
import { RateLimiter } from "./airtable/rateLimiter";
import { loadConfig } from "./config";
import { normalizeName, validateName, Verifier } from "./verifier";

let instance: Pick<Verifier, "verify"> | undefined;

export const verifier: Pick<Verifier, "verify"> = {
  async verify(name) {
    if (!instance) {
      const config = loadConfig();
      const { token, baseId } = config.airtable;

      if (!token && process.env.NODE_ENV === "production") {
        throw new Error("AIRTABLE_TOKEN and AIRTABLE_BASE_ID are required in production");
      }

      instance = token && baseId
        ? new Verifier(
            new AirtableClient(
              { token, baseId, timeoutMs: config.airtable.timeoutMs },
              new RateLimiter(config.airtable.requestsPerSecond, config.airtable.maxQueue),
            ),
            config.cache,
          )
        : createMockVerifier(process.env.DEV_VERIFIED_NAMES);
    }

    return instance.verify(name);
  },
};

function createMockVerifier(names: string | undefined): Pick<Verifier, "verify"> {
  const verifiedNames = new Set(
    (names || "Ada Lovelace,Alan Turing")
      .split(",")
      .map((name) => normalizeName(name))
      .filter(Boolean),
  );

  return {
    async verify(rawName) {
      const name = validateName(rawName);
      const match = verifiedNames.has(name);
      return match ? { verified: true, name } : { verified: false };
    },
  };
}
