"use client";

import { useMemo, useRef, useState } from "react";
import { moleculeInfo } from "@/lib/library/entry";
import type { Library } from "@/lib/library/model";
import type { MoleculeFind } from "@/lib/library/moleculeFinder";
import { OPS_ACTIVITY_EVENT } from "./UsageMeter";

type Result = { title: string; find: MoleculeFind | null; error: string | null };

const LABEL: Record<MoleculeFind["confidence"], string> = {
  library: "In the library",
  high: "Found · dates agree",
  medium: "Found · dates fit",
  low: "Year only",
  none: "Not found",
};

/**
 * Finds the molecule patent number for every library record that gives only the molecule-patent
 * date. One record at a time; results are kept by PIT and used on the drug pages.
 */
export function MoleculeBatchPanel({ library }: { library: Library | null }) {
  const todo = useMemo(
    () =>
      (library?.records ?? []).filter(
        (r) => moleculeInfo(r).source !== "library" && (r.eu.molecule.kind === "date" || r.tr.molecule.kind === "date"),
      ),
    [library],
  );
  const [results, setResults] = useState<Result[]>([]);
  const [running, setRunning] = useState(false);
  const stop = useRef(false);

  const run = async () => {
    setRunning(true);
    stop.current = false;
    const done: Result[] = [];
    setResults([]);
    for (const r of todo) {
      if (stop.current) break;
      try {
        const res = await fetch(`/api/molecule-patent?title=${encodeURIComponent(r.title)}`);
        const body = (await res.json()) as { ok: true; data: MoleculeFind } | { ok: false; error: { message: string } };
        done.push({ title: r.title, find: body.ok ? body.data : null, error: body.ok ? null : body.error.message });
      } catch (e) {
        done.push({ title: r.title, find: null, error: (e as Error).message });
      }
      setResults([...done]);
      window.dispatchEvent(new Event(OPS_ACTIVITY_EVENT));
    }
    setRunning(false);
  };

  const count = (c: MoleculeFind["confidence"]) => results.filter((x) => x.find?.confidence === c).length;
  const csv = () => {
    const rows = [["Medicine", "Molecule patent (EP)", "Result", "Check", "Term (filing + 20 y)", "Found via"]];
    for (const x of results)
      rows.push([x.title, x.find?.ep ?? "", x.find ? LABEL[x.find.confidence] : `Error: ${x.error}`, x.find?.check ?? "", x.find?.termEnd ?? "", x.find?.via ?? ""]);
    const text = "﻿" + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
    a.download = `pit-molecule-patents-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const pct = todo.length ? Math.round((results.length / todo.length) * 100) : 0;

  return (
    <section aria-label="Molecule patents" className="rounded-[10px] border border-line bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[15px] font-medium text-ink">Molecule patent numbers</p>
          <p className="mt-0.5 text-[13px] text-mute">
            {library
              ? `${todo.length} medicines have a molecule-patent date but no patent number in the library. PIT looks them up in the Orange Book, the Health Canada Patent Register and the EPO families, and checks the dates.`
              : "Loading the library…"}
          </p>
        </div>
        <span className="flex gap-2">
          {running ? (
            <button type="button" onClick={() => (stop.current = true)} className="h-10 rounded-[8px] border border-line px-4 text-[14px] font-medium text-ink hover:border-ink/40">
              Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void run()}
              disabled={!todo.length}
              className="h-10 rounded-[8px] bg-orange px-4 text-[14px] font-medium text-white hover:bg-orange-strong disabled:opacity-50"
            >
              Find molecule patents
            </button>
          )}
          {results.length > 0 && !running && (
            <button type="button" onClick={csv} className="h-10 rounded-[8px] border border-line px-4 text-[14px] font-medium text-ink hover:border-ink/40">
              Download CSV
            </button>
          )}
        </span>
      </div>

      {(running || results.length > 0) && (
        <div className="mt-4 border-t border-line pt-4">
          <div className="flex items-center gap-3">
            <span className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-black/[0.07]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <span className="absolute inset-y-0 left-0 rounded-full bg-orange transition-[width] duration-500" style={{ width: `${pct}%` }} />
            </span>
            <span className="text-[13px] text-mute tabular">
              {results.length} / {todo.length}
            </span>
            {running && <span className="size-4 animate-spin rounded-full border-2 border-orange/25 border-t-orange" aria-hidden />}
          </div>
          <p className="mt-2 text-[13.5px]">
            <span className="text-[#256B42]">{count("high")} dates agree</span> · <span className="text-orange-text">{count("medium")} dates fit</span> ·{" "}
            <span className="text-mute">
              {count("low")} year only · {count("none")} not found · {results.filter((x) => x.error).length} errors
            </span>
          </p>
          <ul className="mt-3 max-h-72 divide-y divide-line overflow-auto text-[13px]">
            {[...results].reverse().map((x) => (
              <li key={x.title} className="flex flex-wrap items-baseline justify-between gap-x-4 py-1.5">
                <span className="text-ink">{x.title}</span>
                <span className="text-mute">
                  {x.find?.ep && <span className="mr-2 font-medium text-ink">{x.find.ep}</span>}
                  {x.find ? LABEL[x.find.confidence] : `Error: ${x.error}`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
