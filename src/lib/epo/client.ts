import "server-only";
import { getAccessToken, invalidateToken } from "./auth";
import { OPS_BASE_URL, OPS_TIMEOUT_MS } from "./config";
import { EpoError, mapOpsHttpError } from "./errors";
import { observeQuotaHeaders } from "./quota";
import { RateLimiter } from "./rateLimiter";

// ~2 requests/second sustained, short bursts of 6. Well below OPS fair-use limits.
const limiter = new RateLimiter(6, 2);

export interface OpsResponse {
  status: number;
  body: string;
  throttling: string | null;
}

export interface OpsBinaryResponse {
  status: number;
  body: Buffer;
  contentType: string | null;
  throttling: string | null;
}

/**
 * GET an OPS resource (path relative to the OPS base URL) with OAuth,
 * timeout, local rate limiting, one retry on expired token, and mapped errors.
 */
export async function opsGet(path: string, accept = "application/xml"): Promise<OpsResponse> {
  let r = await opsRequest(path, accept, false);
  // OPS sometimes answers with JSON although XML was asked for: ask once more, for plain XML only.
  if (/xml/.test(accept) && r.text.trimStart().startsWith("{")) r = await opsRequest(path, "application/xml", false);
  return { status: r.status, body: r.text, throttling: r.throttling };
}

/** GET a binary OPS resource (page images). */
export async function opsGetBinary(path: string, accept: string): Promise<OpsBinaryResponse> {
  const r = await opsRequest(path, accept, true);
  return { status: r.status, body: r.bytes, contentType: r.contentType, throttling: r.throttling };
}

async function opsRequest(
  path: string,
  accept: string,
  binary: boolean,
): Promise<{ status: number; text: string; bytes: Buffer; contentType: string | null; throttling: string | null }> {
  const wait = limiter.tryAcquire();
  if (wait > 0) {
    throw new EpoError(
      "RATE_LIMIT_EXCEEDED",
      "Too many requests to the EPO OPS API. Please wait a moment and try again.",
      429,
      wait,
    );
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    const token = await getAccessToken();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), OPS_TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetch(`${OPS_BASE_URL}${path}`, {
        headers: { Authorization: `Bearer ${token}`, Accept: accept },
        signal: controller.signal,
        cache: "no-store",
      });
    } catch (err) {
      if ((err as Error).name === "AbortError") {
        throw new EpoError("TIMEOUT", "The EPO OPS API did not respond in time.", 504);
      }
      throw new EpoError("EPO_API_UNAVAILABLE", "The EPO OPS API could not be reached.", 503);
    } finally {
      clearTimeout(timer);
    }

    const throttling = res.headers.get("x-throttling-control");
    limiter.observeThrottlingHeader(throttling);
    observeQuotaHeaders(res.headers);

    if (res.ok) {
      if (binary) {
        const bytes = Buffer.from(await res.arrayBuffer());
        return { status: res.status, text: "", bytes, contentType: res.headers.get("content-type"), throttling };
      }
      return { status: res.status, text: await res.text(), bytes: Buffer.alloc(0), contentType: res.headers.get("content-type"), throttling };
    }
    const body = await res.text();

    const error = mapOpsHttpError(
      res.status,
      body,
      res.headers.get("retry-after"),
      res.headers.get("x-rejection-reason"),
    );
    // Expired/invalid token: refresh once.
    if (attempt === 0 && (res.status === 401 || /access_?token/i.test(error.details ?? ""))) {
      invalidateToken();
      continue;
    }
    if (error.code === "RATE_LIMIT_EXCEEDED") limiter.blockFor(error.retryAfterSeconds ?? 30);
    throw error;
  }
  throw new EpoError("AUTHENTICATION_ERROR", "Authentication with the EPO OPS API failed.", 502);
}
