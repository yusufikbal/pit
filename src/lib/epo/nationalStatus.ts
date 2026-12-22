import type { PatentFamily } from "./familyParser";

/**
 * Status of a granted EP patent in one designated country, read from the INPADOC events that the
 * national office reports to the EPO: PGFP (annual fee paid to the national office) and PG25
 * (lapsed in a contracting state). Nothing else is inferred.
 */
export type NationalState = "in-force" | "lapsed" | "no-report";

export interface NationalStatus {
  country: string;
  state: NationalState;
  /** in-force: last fee payment date; lapsed: effective date of the lapse. */
  date: string | null;
  /** Year of the last annual fee paid (in-force). */
  feeYear: number | null;
  /** A lapse within a year of grant: the translation or the first fee was not filed (not validated). */
  neverValidated: boolean;
  basis: string;
}

const iso = (s: string | undefined) => (s && /^\d{8}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}` : null);

export function nationalStatus(fam: PatentFamily, epDocNumber: string, country: string, grantDate: string | null): NationalStatus {
  const ref = new RegExp(`Ref Country Code\\s+${country}\\b`);
  const fees: { date: string | null; year: number | null }[] = [];
  const lapses: { date: string | null; text: string }[] = [];
  const seen = new Set<string>();
  for (const m of fam.members) {
    if (m.publication.country !== "EP" || m.publication.docNumber !== epDocNumber) continue;
    for (const e of m.legal) {
      const all = e.text.join(" ");
      if (!ref.test(all)) continue;
      const key = `${e.code}|${e.date}|${all}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const desc = (e.description ?? "").toUpperCase();
      // Validation states (e.g. Moldova before June 2026) report with codes of their own: read by description too.
      if (e.code === "PGFP" || /^ANNUAL FEE PAID\b/.test(desc)) {
        const year = /Year of Fee Payment\s+(\d+)/i.exec(all)?.[1];
        fees.push({ date: iso(/Payment DATE\s+(\d{8})/i.exec(all)?.[1]) ?? e.date, year: year ? Number(year) : null });
      } else if (e.code === "PG25" || /^LAPSED IN A (CONTRACTING|VALIDATION|EXTENSION) STATE\b/.test(desc)) {
        lapses.push({ date: iso(/Effective DATE\s+(\d{8})/i.exec(all)?.[1]) ?? e.date, text: all });
      }
    }
  }
  const lastFee = fees.sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "")).at(-1) ?? null;
  const lastLapse = lapses.sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "")).at(-1) ?? null;
  if (lastLapse && (!lastFee || (lastLapse.date ?? "") >= (lastFee.date ?? ""))) {
    const early = !!(grantDate && lastLapse.date && lastLapse.date <= addDays(grantDate, 366));
    return {
      country,
      state: "lapsed",
      date: lastLapse.date,
      feeYear: lastFee?.year ?? null,
      neverValidated: early && !lastFee,
      basis: `INPADOC PG25 (${country}): lapsed${lastLapse.date ? ` with effect from ${lastLapse.date}` : ""}${/TRANSLATION/i.test(lastLapse.text) ? " — translation not filed or fee not paid" : /NON-PAYMENT|FEE/i.test(lastLapse.text) ? " — annual fee not paid" : ""}`,
    };
  }
  if (lastFee)
    return {
      country,
      state: "in-force",
      date: lastFee.date,
      feeYear: lastFee.year,
      neverValidated: false,
      basis: `INPADOC PGFP (${country}): annual fee${lastFee.year ? ` for year ${lastFee.year}` : ""} paid${lastFee.date ? ` on ${lastFee.date}` : ""}`,
    };
  return { country, state: "no-report", date: null, feeYear: null, neverValidated: false, basis: `No ${country} fee or lapse event reported to the EPO (INPADOC)` };
}

function addDays(d: string, n: number) {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
