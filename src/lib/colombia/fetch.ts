import "server-only";
import { persistent } from "../persistentCache";
import { CO_DATASETS, coProducts, coStem, type CoProduct, type CoRow } from "./invima";

/** Current (and in-renewal) INVIMA registrations whose active ingredient starts like the first ingredient. */
async function fetchCo(ingredients: string[]): Promise<CoProduct[]> {
  const stem = coStem(ingredients[0]);
  const rows: CoRow[] = [];
  for (const d of CO_DATASETS) {
    const where = encodeURIComponent(`upper(principioactivo) like '%${stem.replace(/'/g, "")}%'`);
    const url = `https://www.datos.gov.co/resource/${d.id}.json?$where=${where}&$limit=5000`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 25_000);
    try {
      const res = await fetch(url, { signal: ctrl.signal, cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      rows.push(...((await res.json()) as CoRow[]));
    } finally {
      clearTimeout(timer);
    }
  }
  // Combinations: the other ingredients' rows of the same files.
  const files = [...new Set(rows.map((r) => r.expediente).filter((x): x is string => !!x))];
  if (ingredients.length > 1 && files.length) {
    for (let i = 0; i < files.length; i += 80) {
      const list = files.slice(i, i + 80).map((f) => `'${f.replace(/'/g, "")}'`).join(",");
      const res = await fetch(`https://www.datos.gov.co/resource/${CO_DATASETS[0].id}.json?$where=${encodeURIComponent(`expediente in (${list})`)}&$limit=5000`, { cache: "no-store" });
      if (res.ok) rows.push(...((await res.json()) as CoRow[]));
    }
  }
  return coProducts(rows);
}

export async function getCoProducts(ingredients: string[]): Promise<CoProduct[]> {
  const key = ingredients.map((i) => i.trim().toLowerCase()).sort().join("+");
  return persistent(["invima-cum-v2", key], 24 * 3600, () => fetchCo(ingredients));
}
