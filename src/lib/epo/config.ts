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
 * Demo data (API parameter mode=demo) is switched off. It is kept only for
 * development and tests and can be re-enabled with PIT_DEMO_MODE=true.
 * The user interface offers PIT Europe, PIT Canada, PIT Latin, PIT Global and PIT Manual.
 */
export function demoModeEnabled(): boolean {
  return process.env.PIT_DEMO_MODE === "true";
}
