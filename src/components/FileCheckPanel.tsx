"use client";

import { useRef, useState } from "react";
import type { LibraryRecord } from "@/lib/library/model";
import { LibraryCheckPanel } from "./LibraryCheckPanel";

/**
 * Check a library Excel without publishing it: the file is read on the server with the library's
 * own reader, each medicine is checked against the official data, and nothing is saved — PIT's
 * library and its stored check stay as they are.
 */
export function FileCheckPanel() {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; records: LibraryRecord[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  const read = async (f: File) => {
    setBusy(true);
    setError(null);
    setWarnings([]);
    try {
      const form = new FormData();
      form.append("file", f);
      const res = await fetch("/api/library-check/file", { method: "POST", body: form });
      const body = (await res.json()) as
        | { ok: true; data: { fileName: string; records: LibraryRecord[]; warnings: string[] } }
        | { ok: false; error: { message: string } };
      if (!body.ok) throw new Error(body.error.message);
      setFile({ name: body.data.fileName, records: body.data.records });
      setWarnings(body.data.warnings);
    } catch (e) {
      setError((e as Error).message);
      setFile(null);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <section aria-label="Check a file" className="rounded-[10px] border border-line bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-[240px] flex-1">
          <p className="text-[15px] font-medium text-ink">Check a file</p>
          <p className="mt-0.5 max-w-[60ch] text-[13px] text-mute">
            Upload a library Excel (all or a few medicines, same columns) to check it against the official data. The file is not saved: PIT&apos;s library does not change.
          </p>
        </div>
        <span className="flex gap-2">
          <input ref={input} type="file" accept=".xlsx" className="hidden" onChange={(e) => e.target.files?.[0] && void read(e.target.files[0])} />
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={busy}
            className="h-10 rounded-[8px] border border-line px-4 text-[14px] font-medium text-ink hover:border-ink/40 disabled:opacity-50"
          >
            {busy ? "Reading…" : file ? "Choose another file" : "Choose an Excel file"}
          </button>
          {file && (
            <button type="button" onClick={() => setFile(null)} className="h-10 rounded-[8px] px-3 text-[14px] text-mute hover:text-ink">
              Clear
            </button>
          )}
        </span>
      </div>
      {error && <p className="mt-3 text-[13px] text-[#A12F2F]">{error}</p>}
      {warnings.length > 0 && (
        <p className="mt-2 text-[12.5px] text-mute">
          {warnings.length} reading {warnings.length === 1 ? "note" : "notes"}: {warnings.slice(0, 3).join(" · ")}
        </p>
      )}
      {file && (
        <div className="mt-4">
          <LibraryCheckPanel key={file.name + file.records.length} library={null} file={file} />
        </div>
      )}
    </section>
  );
}
