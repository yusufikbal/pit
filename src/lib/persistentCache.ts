import "server-only";
import { unstable_cache } from "next/cache";

/**
 * A result kept in Next.js' data cache (on Vercel: shared by all server instances and kept across
 * deployments) for `seconds`. Failures are not cached. Outside the Next.js server (tests, scripts)
 * the value is computed directly. Entries above the data cache's size limit are simply not kept.
 */
export async function persistent<T>(key: string[], seconds: number, compute: () => Promise<T>): Promise<T> {
  let cached: (() => Promise<T>) | null = null;
  try {
    cached = unstable_cache(compute, key, { revalidate: seconds, tags: [key[0]] });
  } catch {
    cached = null;
  }
  if (!cached) return compute();
  try {
    return await cached();
  } catch (e) {
    // No data cache in this environment (e.g. tests): compute directly; real errors surface from compute.
    if (/incrementalCache|static generation store|Invariant/i.test((e as Error).message ?? "")) return compute();
    throw e;
  }
}
