import "server-only";

/**
 * Server-side verification of Cloudflare Turnstile tokens.
 * https://developers.cloudflare.com/turnstile/get-started/server-side-validation/
 *
 * Status meanings:
 * - verified        Cloudflare confirmed the token, hostname and action.
 * - missing         No token was sent.
 * - failed          Cloudflare rejected the token, or hostname/action didn't match.
 * - unverified      Cloudflare couldn't be reached (timeout / 5xx). We couldn't check.
 * - not_configured  TURNSTILE_SECRET_KEY is not set on the server.
 */
export type TurnstileStatus = "verified" | "missing" | "failed" | "unverified" | "not_configured";

export interface TurnstileResult {
  status: TurnstileStatus;
  errors: string[];
}

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TIMEOUT_MS = 5000;

/** Hostnames (no scheme or port) from a website's allowed origins, e.g. "https://www.acme.com" -> "www.acme.com". */
export function hostnamesFromOrigins(origins: string[] | null | undefined): string[] {
  const hosts = new Set<string>();
  for (const o of origins ?? []) {
    try {
      hosts.add(new URL(o.includes("://") ? o : `https://${o}`).hostname.toLowerCase());
    } catch {
      // ignore malformed entries
    }
  }
  return [...hosts];
}

export async function verifyTurnstile(opts: {
  token: string | null | undefined;
  remoteIp?: string | null;
  /** Accept only tokens issued on these hostnames. Empty = don't check. */
  hostnames?: string[];
  /** Accept only tokens with this action. Empty = don't check. */
  action?: string | null;
}): Promise<TurnstileResult> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return { status: "not_configured", errors: [] };

  const token = opts.token?.trim();
  if (!token) return { status: "missing", errors: [] };
  // Tokens are at most 2048 characters; anything longer is not a real token.
  if (token.length > 2048) return { status: "failed", errors: ["invalid-input-response"] };

  let reply: {
    success?: boolean;
    hostname?: string;
    action?: string;
    "error-codes"?: string[];
    metadata?: { result_with_testing_key?: boolean };
  };
  try {
    const res = await fetch(SITEVERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        secret,
        response: token,
        ...(opts.remoteIp && opts.remoteIp !== "unknown" ? { remoteip: opts.remoteIp } : {}),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (res.status >= 500) return { status: "unverified", errors: [`siteverify-http-${res.status}`] };
    reply = await res.json();
  } catch (e) {
    return { status: "unverified", errors: [e instanceof Error ? e.name : "network-error"] };
  }

  const errors = reply["error-codes"] ?? [];
  if (errors.includes("internal-error")) return { status: "unverified", errors };
  if (!reply.success) return { status: "failed", errors };

  // Cloudflare's public test secrets (1x000…AA) only accept dummy tokens and always report
  // hostname "example.com" with no action, so skip those two checks for them.
  if (reply.metadata?.result_with_testing_key) {
    console.warn("[turnstile] TURNSTILE_SECRET_KEY is a Cloudflare test key. Use your real secret key in production.");
    return { status: "verified", errors: [] };
  }

  const hostnames = (opts.hostnames ?? []).map((h) => h.toLowerCase());
  if (hostnames.length && !hostnames.includes((reply.hostname ?? "").toLowerCase())) {
    return { status: "failed", errors: [`hostname-mismatch:${reply.hostname ?? ""}`] };
  }
  if (opts.action && reply.action !== opts.action) {
    return { status: "failed", errors: [`action-mismatch:${reply.action ?? ""}`] };
  }
  return { status: "verified", errors: [] };
}
