import "server-only";
import { persistent } from "../persistentCache";
import { blaQuery, DRUGSFDA_API } from "./drugsFda";

type Raw = Parameters<typeof import("./drugsFda").parseApplications>[0];

/** BLA applications for exactly these ingredients (raw Drugs@FDA results, cached half a day). */
export async function getBlaApplications(ingredients: string[]): Promise<Raw> {
  const key = ingredients.map((i) => i.trim().toUpperCase()).sort().join("+");
  return persistent(["drugsfda-bla-v1", key], 12 * 3600, async () => {
    const res = await fetch(`${DRUGSFDA_API}?search=${blaQuery(ingredients)}&limit=100`, { cache: "no-store" });
    if (res.status === 404) return [];
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return ((await res.json()) as { results?: Raw }).results ?? [];
  });
}
