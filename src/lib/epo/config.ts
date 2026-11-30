import "server-only";

export const OPS_BASE_URL = process.env.EPO_OPS_BASE_URL?.replace(/\/$/, "") || "https://ops.epo.org/3.2";
export const OPS_AUTH_URL = `${OPS_BASE_URL}/auth/accesstoken`;

export const OPS_TIMEOUT_MS = Number(process.env.EPO_TIMEOUT_MS || 15000);
export const REGISTER_CACHE_TTL_MS = Number(process.env.PIT_CACHE_TTL_SECONDS || 3600) * 1000;

export function getCredentials(): { key: string; secret: string } | null {
  const key = process.env.EPO_CONSUMER_KEY?.trim();
  const secret = process.env.EPO_CONSUMER_SECRET?.trim();
  if (!key || !secret) return null;
  return { key, secret };
}

/**
 * Mock data is a development aid only. It is used exclusively when
 * PIT_USE_MOCK_DATA=true AND the app is not running in production. It is
 * never used as a fallback when the EPO API fails.
 */
export function mockModeEnabled(): boolean {
  return process.env.PIT_USE_MOCK_DATA === "true" && process.env.NODE_ENV !== "production";
}
