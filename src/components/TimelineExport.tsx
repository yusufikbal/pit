"use client";

import { ChevronDown, Download, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { downloadTimelinePng, type ExportBackground, type ExportScale } from "@/lib/timeline/exportPng";
import type { PatentResult, TimelineEvent } from "@/lib/types";

export function TimelineExport({
  result,
  events,
  mode,
}: {
  result: PatentResult;
  events: TimelineEvent[];
  mode: "key" | "all";
}) {
  const [open, setOpen] = useState(false);
  const [scale, setScale] = useState<ExportScale>(2);
  const [background, setBackground] = useState<ExportBackground>("white");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const run = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const { scaleUsed } = await downloadTimelinePng(result, events, { scale, background, mode });
      if (scaleUsed !== scale) {
        setMessage(`The timeline is very wide; exported at ${scaleUsed}× to stay within browser image limits.`);
      }
    } catch (e) {
      setMessage(`Export failed: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const radio = <T extends string | number>(
    name: string,
    value: T,
    current: T,
    set: (v: T) => void,
    label: string,
    hint?: string,
  ) => (
    <label className="flex cursor-pointer items-center gap-2.5 rounded px-2 py-1.5 text-[13px] text-stone-700 hover:bg-surface">
      <input type="radio" name={name} checked={current === value} onChange={() => set(value)} className="accent-[#F07F22]" />
      <span>{label}</span>
      {hint && <span className="ml-auto text-[11.5px] text-stone-400">{hint}</span>}
    </label>
  );

  return (
    <div ref={ref} className="relative">
      <div className="inline-flex rounded-md border border-stone-300 bg-white">
        <button
          type="button"
          onClick={run}
          disabled={busy || events.length === 0}
          className="inline-flex items-center gap-2 rounded-l-md px-3 py-1.5 text-[13px] font-medium text-navy hover:bg-surface disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-brand-blue"
        >
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Download className="size-4" strokeWidth={1.75} aria-hidden />}
          Download PNG
        </button>
        <button
          type="button"
          aria-label="PNG export options"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="border-l border-stone-300 px-2 text-stone-500 hover:bg-surface hover:text-navy focus-visible:outline-2 focus-visible:outline-brand-blue"
        >
          <ChevronDown className="size-4" aria-hidden />
        </button>
      </div>
      {open && (
        <div className="absolute right-0 z-30 mt-2 w-64 rounded-md border border-line bg-white p-2 shadow-[0_8px_24px_rgba(16,34,56,0.08)]">
          <fieldset>
            <legend className="px-2 pb-1 text-[11px] font-semibold tracking-[0.1em] text-stone-400 uppercase">Resolution</legend>
            {radio("scale", 1 as ExportScale, scale, setScale, "Standard Resolution", "1×")}
            {radio("scale", 2 as ExportScale, scale, setScale, "High Resolution", "2×")}
            {radio("scale", 4 as ExportScale, scale, setScale, "Ultra High Resolution", "4×")}
          </fieldset>
          <fieldset className="mt-2 border-t border-line pt-2">
            <legend className="px-2 pb-1 text-[11px] font-semibold tracking-[0.1em] text-stone-400 uppercase">Background</legend>
            {radio("bg", "white" as ExportBackground, background, setBackground, "White Background")}
            {radio("bg", "transparent" as ExportBackground, background, setBackground, "Transparent Background")}
          </fieldset>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              void run();
            }}
            className="mt-2 w-full rounded-sm bg-orange px-3 py-2 text-[13px] font-semibold text-white hover:bg-orange-strong"
          >
            Download PNG
          </button>
        </div>
      )}
      {message && (
        <p role="status" className="absolute right-0 mt-2 w-72 rounded border border-line bg-white px-3 py-2 text-[12px] text-stone-600 shadow-sm">
          {message}
        </p>
      )}
    </div>
  );
}
