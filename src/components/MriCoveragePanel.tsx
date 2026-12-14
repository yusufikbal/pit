"use client";

import { useEffect, useMemo, useState } from "react";
import { formatDate } from "@/lib/dates";
import { euProtection } from "@/lib/ema/medicines";
import type { Library, LibraryRecord } from "@/lib/library/model";
import { mriFirstAuthorisation, mriProductsFor, type MriData } from "@/lib/mri/model";
import { useEma } from "./useEma";

const MRI_SEARCH = "https://mri-production.cts-mrp.eu/product-search";
const NONE_KEY = "pit.mri.none.v1";

type Row = { record: LibraryRecord; term: string; ema: string | null; mri: string | null };
type View = "missing" | "ema" | "none";

/** The substance to type into the MRI search: a combination's products also show up under its first substance. */
const searchTerm = (r: LibraryRecord) => (r.ingredients.length > 1 ? [...r.ingredients].sort((a, b) => a.localeCompare(b))[0] : r.ingredients[0]) ?? r.title;

function loadNone(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(NONE_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

/**
 * Which library medicines still need MRI data. The MRI product index exports only the rows on
 * screen, so its data comes in one search per substance: this list says which searches are left.
 * EU data protection runs from the first EU authorisation; without an EMA (centralised) one, the
 * first decentralised / mutual-recognition authorisation is needed.
 */
export function MriCoveragePanel({ library, mri }: { library: Library | null; mri: MriData | null }) {
  const ema = useEma(true);
  const [view, setView] = useState<View>("missing");
  const [none, setNone] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState<string | null>(null);
  useEffect(() => setNone(loadNone()), []);

  const rows = useMemo<Row[] | null>(() => {
    if (!library || !ema.data) return null;
    const seen = new Set<string>();
    const out: Row[] = [];
    for (const r of library.records) {
      const key = r.ingredients.map((i) => i.toLowerCase()).sort().join("+");
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push({
        record: r,
        term: searchTerm(r),
        ema: euProtection(r.ingredients, ema.data)?.reference?.authorised ?? null,
        mri: mriFirstAuthorisation(mriProductsFor(r.ingredients, mri))?.date ?? null,
      });
    }
    return out.sort((a, b) => a.record.title.localeCompare(b.record.title));
  }, [library, ema.data, mri]);

  const toggleNone = (title: string) => {
    const next = new Set(none);
    if (next.has(title)) next.delete(title);
    else next.add(title);
    setNone(next);
    try {
      localStorage.setItem(NONE_KEY, JSON.stringify([...next]));
    } catch {
      /* not kept in this browser */
    }
  };
  const copy = async (term: string) => {
    try {
      await navigator.clipboard.writeText(term);
      setCopied(term);
      setTimeout(() => setCopied((c) => (c === term ? null : c)), 1500);
    } catch {
      /* clipboard not available: the name is shown next to the button */
    }
  };

  if (!rows) {
    return (
      <section aria-label="MRI coverage" className="rounded-[10px] border border-line bg-white p-5 text-[13px] text-mute">
        {ema.error ? `EMA medicines data not reachable: ${ema.error}` : "Checking which medicines need MRI data…"}
      </section>
    );
  }
  const withMri = rows.filter((x) => x.mri).length;
  const missing = rows.filter((x) => !x.mri && !x.ema && !none.has(x.record.title));
  const emaOnly = rows.filter((x) => !x.mri && x.ema && !none.has(x.record.title));
  const marked = rows.filter((x) => !x.mri && none.has(x.record.title));
  const list = view === "missing" ? missing : view === "ema" ? emaOnly : marked;

  return (
    <section aria-label="MRI coverage" className="rounded-[10px] border border-line bg-white p-5">
      <p className="text-[15px] font-medium text-ink">MRI data per medicine</p>
      <p className="mt-0.5 max-w-[64ch] text-[13px] text-mute">
        The MRI product index exports only the rows on screen. Search one substance at a time, show all its rows, export and upload: PIT adds every
        export to the ones before. This list shows which searches are still needed.
      </p>
      <p className="mt-3 text-[13.5px]">
        <span className="font-medium text-[#256B42]">{withMri} with MRI data</span> ·{" "}
        <span className="font-medium text-[#A12F2F]">{missing.length} need an MRI search</span> (no EMA authorisation either) ·{" "}
        <span className="text-mute">
          {emaOnly.length} EMA only · {rows.length} medicines
        </span>
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        {(
          [
            ["missing", `Need a search (${missing.length})`],
            ["ema", `EMA only (${emaOnly.length})`],
            ["none", `None in MRI (${marked.length})`],
          ] as const
        ).map(([v, label]) => (
          <button
            key={v}
            type="button"
            onClick={() => setView(v)}
            className={`h-8 rounded-full border px-3 text-[13px] font-medium ${view === v ? "border-ink bg-ink text-white" : "border-line text-ink hover:border-ink/40"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {view === "ema" && (
        <p className="mt-2 text-[12.5px] text-mute">
          These have a centralised (EMA) authorisation. An older decentralised or mutual-recognition authorisation would start data protection earlier,
          so a search is optional.
        </p>
      )}
      {view === "none" && <p className="mt-2 text-[12.5px] text-mute">Marked in this browser as searched with no MRI product.</p>}

      <ul className="mt-3 max-h-[420px] divide-y divide-line overflow-auto rounded-[8px] border border-line">
        {list.length === 0 && <li className="px-3 py-3 text-[13px] text-mute">Nothing here.</li>}
        {list.map((x) => (
          <li key={x.record.title} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-3 py-2 text-[13px]">
            <span className="min-w-0">
              <span className="text-ink">{x.record.title}</span>
              {x.ema && <span className="ml-2 text-mute">EMA {formatDate(x.ema)}</span>}
            </span>
            <span className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void copy(x.term)}
                className="h-7 rounded-full border border-line px-2.5 text-[12.5px] text-ink hover:border-ink/40"
                title="Copy the substance name for the MRI search"
              >
                {copied === x.term ? "Copied" : `Copy “${x.term}”`}
              </button>
              <a
                href={MRI_SEARCH}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => void copy(x.term)}
                className="h-7 rounded-full bg-ink px-2.5 text-[12.5px] leading-7 font-medium text-white hover:bg-black"
              >
                Search in MRI ↗
              </a>
              <button type="button" onClick={() => toggleNone(x.record.title)} className="text-[12.5px] text-mute underline underline-offset-2 hover:text-ink">
                {none.has(x.record.title) ? "Undo" : "None in MRI"}
              </button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
