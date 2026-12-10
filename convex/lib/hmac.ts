/**
 * HMAC helpers for Convex ↔ n8n webhook trust.
 * Secrets live in Convex environment variables — never in client code.
 */

function toHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function signPayload(
  secret: string,
  body: string,
  timestamp: string,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const data = new TextEncoder().encode(`${timestamp}.${body}`);
  const sig = await crypto.subtle.sign("HMAC", key, data);
  return toHex(sig);
}

export async function verifySignature(
  secret: string,
  body: string,
  timestamp: string,
  signature: string,
): Promise<boolean> {
  const expected = await signPayload(secret, body, timestamp);
  if (expected.length !== signature.length) return false;
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++) {
    mismatch |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  }
  return mismatch === 0;
}

/** Reject stale webhooks (default 5 minutes). */
export function isTimestampFresh(timestamp: string, maxAgeMs = 5 * 60 * 1000) {
  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) return false;
  return Math.abs(Date.now() - ts) <= maxAgeMs;
}
