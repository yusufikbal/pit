import "server-only";
import { getCredentials, OPS_AUTH_URL, OPS_TIMEOUT_MS } from "./config";
import { EpoError, mapOpsHttpError } from "./errors";

/**
 * OPS OAuth 2.0 client-credentials token manager (server-side only).
 *  - POST {base}/auth/accesstoken, Basic base64(key:secret), grant_type=client_credentials
 *  - Response JSON includes access_token and expires_in (seconds, ~20 min).
 *  - Tokens are cached and refreshed 60 s before expiry; concurrent callers
 *    share a single in-flight refresh.
 */
interface CachedToken {
  token: string;
  expiresAt: number;
}

let cached: CachedToken | null = null;
let inflight: Promise<string> | null = null;

const REFRESH_MARGIN_MS = 60_000;

export function invalidateToken() {
  cached = null;
}

export async function getAccessToken(fetchImpl: typeof fetch = fetch): Promise<string> {
  if (cached && cached.expiresAt - REFRESH_MARGIN_MS > Date.now()) return cached.token;
  if (inflight) return inflight;

  inflight = requestToken(fetchImpl).finally(() => {
    inflight = null;
  });
  return inflight;
}

async function requestToken(fetchImpl: typeof fetch): Promise<string> {
  const creds = getCredentials();
  if (!creds) {
    throw new EpoError(
      "CREDENTIALS_MISSING",
      "EPO OPS credentials are not configured on the server (EPO_CONSUMER_KEY / EPO_CONSUMER_SECRET).",
      503,
    );
  }

  const basic = Buffer.from(`${creds.key}:${creds.secret}`).toString("base64");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OPS_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetchImpl(OPS_AUTH_URL, {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: "grant_type=client_credentials",
      signal: controller.signal,
      cache: "no-store",
    });
  } catch (err) {
    if ((err as Error).name === "AbortError") {
      throw new EpoError("TIMEOUT", "The EPO authentication service did not respond in time.", 504);
    }
    throw new EpoError("EPO_API_UNAVAILABLE", "The EPO authentication service could not be reached.", 503);
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text();
  if (!res.ok) {
    const mapped = mapOpsHttpError(res.status, text, res.headers.get("retry-after"));
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      throw new EpoError("AUTHENTICATION_ERROR", "EPO OPS rejected the configured credentials.", 502, undefined, mapped.details);
    }
    throw mapped;
  }

  let json: { access_token?: string; expires_in?: string | number };
  try {
    json = JSON.parse(text);
  } catch {
    throw new EpoError("AUTHENTICATION_ERROR", "Unexpected response from the EPO authentication service.", 502);
  }
  if (!json.access_token) {
    throw new EpoError("AUTHENTICATION_ERROR", "The EPO authentication service returned no access token.", 502);
  }
  const ttlSeconds = Number(json.expires_in) > 0 ? Number(json.expires_in) : 1200;
  cached = { token: json.access_token, expiresAt: Date.now() + ttlSeconds * 1000 };
  return cached.token;
}
