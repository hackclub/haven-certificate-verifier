export class VerificationUnavailableError extends Error {}
export class InvalidVerificationNameError extends Error {}

export async function verifyByName(name: string): Promise<boolean> {
  const baseUrl = process.env.BACKEND_API_URL ||
    (process.env.NODE_ENV === "development"
      ? `http://127.0.0.1:${process.env.BACKEND_PORT || "3001"}`
      : undefined);

  if (!baseUrl) throw new VerificationUnavailableError("BACKEND_API_URL is not configured");

  try {
    const response = await fetch(new URL("/api/verify", baseUrl), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });

    if (response.status === 400) throw new InvalidVerificationNameError("Please enter a valid name.");
    if (response.status === 429) throw new VerificationUnavailableError("Too many lookups. Please try again later.");
    if (!response.ok) {
      throw new Error(`Verification backend returned HTTP ${response.status}`);
    }

    const result: unknown = await response.json();
    if (!result || typeof result !== "object" || !("verified" in result) || typeof result.verified !== "boolean") {
      throw new Error("Invalid response from verification backend");
    }
    return result.verified;
  } catch (error) {
    if (error instanceof InvalidVerificationNameError || error instanceof VerificationUnavailableError) throw error;
    console.error("Verification backend request failed", error);
    throw new VerificationUnavailableError("Verification is temporarily unavailable");
  }
}
