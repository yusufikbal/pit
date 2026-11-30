/**
 * Demo mode catalogue. Demo data is served only when the user explicitly
 * selects Demo mode; Live mode never returns demo data.
 */
import { formatDate } from "../dates";
import type { RawRegister } from "../epo/registerModel";
import type { PatentResult } from "../types";
import { ep2962690, EP2962690_SNAPSHOT_DATE } from "./ep2962690";
import { getFictionalDemos } from "./fictional";

export interface DemoEntry {
  number: string; // epodoc, e.g. EP2962690
  label: string;
  meta: NonNullable<PatentResult["demo"]>;
  raw: () => RawRegister;
}

export function listDemos(now = new Date()): DemoEntry[] {
  const fictional = getFictionalDemos(now);
  return [
    {
      number: "EP2962690",
      label: "Register extract — 15 oppositions, 12 appeals, revoked by the Board, petition for review",
      meta: {
        kind: "register-extract",
        label: `Register extract · snapshot ${formatDate(EP2962690_SNAPSHOT_DATE)}`,
        note: `Transcribed by hand from European Patent Register printouts dated ${formatDate(
          EP2962690_SNAPSHOT_DATE,
        )}. Static demo data — not retrieved live from the EPO and not updated.`,
      },
      raw: ep2962690,
    },
    ...Object.entries(fictional).map(([number, s]) => ({
      number,
      label: `Fictional — ${s.label}`,
      meta: {
        kind: "fictional" as const,
        label: "Fictional demo",
        note: "Fictional patent and parties created to demonstrate a procedural scenario. Not real data.",
      },
      raw: () => s.raw,
    })),
  ];
}

export function getDemo(epodoc: string, now = new Date()): DemoEntry | null {
  return listDemos(now).find((d) => d.number === epodoc) ?? null;
}
