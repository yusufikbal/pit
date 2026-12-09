import "server-only";
import { readRaw, writeRaw } from "../library/store";
import type { HcPatentRegister } from "./patentRegister";

const CURRENT = "pit-library/hc-patent-register.json";
const PREVIOUS = "pit-library/hc-patent-register.previous.json";
let cache: { at: number; data: HcPatentRegister | null } | null = null;

export async function loadPatentRegister(): Promise<HcPatentRegister | null> {
  if (cache && Date.now() - cache.at < 30_000) return cache.data;
  const raw = await readRaw(CURRENT);
  const data = raw ? (JSON.parse(raw) as HcPatentRegister) : null;
  cache = { at: Date.now(), data };
  return data;
}

export async function savePatentRegister(data: HcPatentRegister): Promise<void> {
  const current = await readRaw(CURRENT);
  if (current) await writeRaw(PREVIOUS, current);
  await writeRaw(CURRENT, JSON.stringify(data));
  cache = { at: Date.now(), data };
}
