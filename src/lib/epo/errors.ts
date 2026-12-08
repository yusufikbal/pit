import type { ApiErrorCode } from "../types";

export class EpoError extends Error {
  constructor(
    public code: ApiErrorCode,
    message: string,
    public httpStatus: number,
    public retryAfterSeconds?: number,
    public details?: string,
  ) {
    super(message);
    this.name = "EpoError";
  }
}

export const ERROR_HTTP_STATUS: Record<ApiErrorCode, number> = {
  INVALID_PATENT_NUMBER: 400,
  PATENT_NOT_FOUND: 404,
  RATE_LIMIT_EXCEEDED: 429,
  AUTHENTICATION_ERROR: 502,
  CREDENTIALS_MISSING: 503,
  NOT_IN_DEMO: 404,
  DEMO_DISABLED: 403,
  CLAIMS_NOT_AVAILABLE: 404,
  AUTH_REQUIRED: 401,
  EPO_API_UNAVAILABLE: 503,
  TIMEOUT: 504,
  INTERNAL_ERROR: 500,
};

/** Extracts the OPS fault code/message from an XML error body, e.g. <fault><code>SERVER.EntityNotFound</code>... */
export function parseOpsFault(body: string): { code: string | null; message: string | null } {
  const code = /<code>([^<]+)<\/code>/i.exec(body)?.[1]?.trim() ?? null;
  const message = /<message>([^<]+)<\/message>/i.exec(body)?.[1]?.trim() ?? null;
  return { code, message };
}

/**
 * Maps an OPS HTTP response to a PIT error.
 * OPS documents: 400 (CLIENT.InvalidQuery…), 401/403 auth (CLIENT.InvalidAccessToken,
 * CLIENT.InvalidClientCredentials…), 403 throttling/quota (CLIENT.RobotDetected,
 * SERVER.QuotaPerWeek…), 404 (SERVER.EntityNotFound), 413, 500, 503.
 */
export function mapOpsHttpError(
  status: number,
  body: string,
  retryAfter: string | null,
  rejectionReason: string | null = null,
): EpoError {
  const fault = parseOpsFault(body);
  const faultCode = fault.code ?? "";
  const detail = [fault.code, fault.message].filter(Boolean).join(": ") || undefined;
  // OPS documents Retry-After in milliseconds (e.g. 60000); RFC 7231 uses seconds.
  const rawRetry = retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter) : undefined;
  const retry = rawRetry === undefined ? undefined : rawRetry > 3600 ? Math.ceil(rawRetry / 1000) : rawRetry;

  if (status === 404 || /EntityNotFound/i.test(faultCode)) {
    return new EpoError("PATENT_NOT_FOUND", "No European Patent Register record was found for this number.", 404, undefined, detail);
  }
  // Fair-use quota exhaustion: HTTP 403 + X-Rejection-Reason (e.g. RegisteredQuotaPerWeek, IndividualQuotaPerHour)
  const fairUse = !!rejectionReason || /fair use|quota/i.test(body);
  if (status === 429 || fairUse || /Quota|Throttl|RobotDetected|TooManyRequests|Overload/i.test(faultCode)) {
    return new EpoError(
      "RATE_LIMIT_EXCEEDED",
      "The EPO OPS usage limit has been reached. Please try again later.",
      429,
      retry,
      detail,
    );
  }
  if (status === 401 || /access_?token|ClientCredentials|Unauthorized|invalid_?client/i.test(`${faultCode} ${fault.message ?? ""}`)) {
    return new EpoError("AUTHENTICATION_ERROR", "Authentication with the EPO OPS API failed.", 502, undefined, detail);
  }
  if (status === 403) {
    return new EpoError("AUTHENTICATION_ERROR", "Access to the EPO OPS API was refused.", 502, undefined, detail);
  }
  if (status === 400 && /InvalidQuery|InvalidReference|BadRequest/i.test(faultCode)) {
    return new EpoError("PATENT_NOT_FOUND", "The EPO did not accept this publication number.", 404, undefined, detail);
  }
  if (status >= 500) {
    return new EpoError("EPO_API_UNAVAILABLE", "The EPO OPS service is currently unavailable.", 503, retry, detail);
  }
  return new EpoError("EPO_API_UNAVAILABLE", `Unexpected response from EPO OPS (HTTP ${status}).`, 502, undefined, detail);
}
