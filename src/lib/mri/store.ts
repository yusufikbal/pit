import "server-only";
import { readRaw, writeRaw } from "../library/store";
import type { MriData } from "./model";

/** Uploaded MRI products, next to the drug library (same private storage). */
const CURRENT = "pit-library/mri.json";
const PREVIOUS = "pit-library/mri.previous.json";

let cache: { at: number; data: MriData | null } | null = null;

export async function loadMri(): Promise<MriData | null> {
  if (cache && Date.now() - cache.at < 30_000) return cache.data;
  const raw = await readRaw(CURRENT);
  const data = raw ? (JSON.parse(raw) as MriData) : null;
  cache = { at: Date.now(), data };
  return data;
}

export async function saveMri(data: MriData): Promise<void> {
  const current = await readRaw(CURRENT);
  if (current) await writeRaw(PREVIOUS, current);
  await writeRaw(CURRENT, JSON.stringify(data));
  cache = { at: Date.now(), data };
}
