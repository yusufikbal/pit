"use client";

import { useRef, useState } from "react";
import type { LibraryMeta } from "@/lib/library/model";
import { formatDateTime } from "@/lib/dates";
import { BusyOverlay } from "./BusyOverlay";

interface Summary {
  records: number;
  patents: number;
  warnings: string[];
  diff: { added: string[]; removed: string[]; changed: string[] } | null;
  meta: LibraryMeta;
}

type Step =
  | { s: "idle" }
  | { s: "checking" }
  | { s: "preview"; file: File; summary: Summary }
  | { s: "publishing"; file: File; summary: Summary }
  | { s: "done"; summary: Summary }
  | { s: "error"; message: string; warnings?: string[] };

async function send(file: File, mode: "preview" | "publish") {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch(`/api/library/upload?mode=${mode}`, { method: "POST", body: fd, credentials: "same-origin" });
  const body = (await res.json().catch(() => ({}))) as { ok?: boolean; data?: Summary; error?: { message: string }; warnings?: string[] };
  if (!res.ok || !body.ok || !body.data) {
    throw Object.assign(new Error(body.error?.message ?? `Upload failed (HTTP ${res.status}).`), { warnings: body.warnings });
  }
  return body.data;
}

function List({ label, items, tone }: { label: string; items: string[]; tone: string }) {
  if (!items.length) return null;
  return (
    <details className="mt-2">
      <summary className="cursor-pointer text-[13.5px]">
        <span className="font-medium" style={{ color: tone }}>
          {label} ({items.length})
        </span>
      </summary>
      <ul className="mt-1.5 max-h-48 overflow-auto pl-4 text-[13px] text-ink/80">
        {items.map((t) => (
          <li key={t} className="list-disc">
            {t}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Upload a new version of the drug patent library (.xlsx): check first, then publish. */
export function LibraryPanel({
  meta,
  storageReady,
  storageProblem,
  checking = false,
  onPublished,
}: {
  /** The library and storage state are still being loaded. */
  checking?: boolean;
  meta: LibraryMeta | null;
  storageReady: boolean;
  storageProblem?: string | null;
  onPublished: () => void;
}) {
  const [step, setStep] = useState<Step>({ s: "idle" });
  const input = useRef<HTMLInputElement>(null);

  const check = async (file: File) => {
    setStep({ s: "checking" });
    try {
      setStep({ s: "preview", file, summary: await send(file, "preview") });
    } catch (e) {
      setStep({ s: "error", message: (e as Error).message, warnings: (e as { warnings?: string[] }).warnings });
    }
  };

  const publish = async () => {
    if (step.s !== "preview") return;
    setStep({ s: "publishing", file: step.file, summary: step.summary });
    try {
      const summary = await send(step.file, "publish");
      setStep({ s: "done", summary });
      onPublished();
    } catch (e) {
      setStep({ s: "error", message: (e as Error).message });
    }
  };

  const reset = () => {
    setStep({ s: "idle" });
    if (input.current) input.current.value = "";
  };

  return (
    <section aria-label="Library" className="relative min-h-[132px] rounded-[10px] border border-line bg-white p-5">
      {step.s === "checking" && <BusyOverlay label="Uploading and checking the Excel…" detail={undefined} />}
      {step.s === "publishing" && <BusyOverlay label="Publishing the library…" detail="The new version replaces the current one." />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[15px] font-medium text-ink">Drug patent library</p>
          <p className="mt-0.5 text-[13px] text-mute">
            {checking
              ? "Loading…"
              : meta
              ? `Version ${meta.version} · ${meta.records} records · ${meta.patents} patents · ${meta.fileName} · ${formatDateTime(meta.updatedAt)} · ${meta.updatedBy}`
              : "No library uploaded yet. Upload the library Excel once; it covers all molecules."}
          </p>
        </div>
        <label
          className={`inline-flex h-10 cursor-pointer items-center rounded-[8px] bg-ink px-4 text-[14px] font-medium text-white hover:bg-black ${
            !storageReady || step.s === "checking" || step.s === "publishing" ? "pointer-events-none opacity-50" : ""
          }`}
        >
          Upload Excel
          <input
            ref={input}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="sr-only"
            disabled={!storageReady}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void check(f);
            }}
          />
        </label>
      </div>

      {!checking && (!storageReady || storageProblem) && (
        <p className="mt-3 rounded-[8px] bg-[#FFF6EE] px-3.5 py-2.5 text-[13px] text-[#B8540B]">
          {storageProblem ?? "Library storage is not set up on this server."}
        </p>
      )}
      {step.s === "error" && (
        <div className="mt-4 rounded-[8px] bg-[#FDF4F4] px-3.5 py-2.5 text-[13.5px] text-[#A12F2F]" role="alert">
          {step.message}
          {step.warnings?.length ? <List label="Warnings" items={step.warnings} tone="#A12F2F" /> : null}
          <button type="button" onClick={reset} className="ml-3 font-medium underline underline-offset-4">
            OK
          </button>
        </div>
      )}
      {(step.s === "preview" || step.s === "publishing" || step.s === "done") && (
        <div className="mt-4 border-t border-line pt-4">
          <p className="text-[14px] text-ink">
            <span className="font-medium">{step.summary.records}</span> records ·{" "}
            <span className="font-medium">{step.summary.patents}</span> patents
            {step.summary.diff && (
              <span className="text-mute">
                {" "}
                · {step.summary.diff.added.length} added · {step.summary.diff.removed.length} removed · {step.summary.diff.changed.length} changed
              </span>
            )}
          </p>
          {step.summary.diff && (
            <>
              <List label="Added" items={step.summary.diff.added} tone="#256B42" />
              <List label="Removed" items={step.summary.diff.removed} tone="#A12F2F" />
              <List label="Changed" items={step.summary.diff.changed} tone="#B8540B" />
            </>
          )}
          <List label="Warnings" items={step.summary.warnings} tone="#5E5A55" />
          <div className="mt-4 flex gap-3">
            {step.s === "done" ? (
              <p className="text-[14px] font-medium text-[#256B42]">Published as version {step.summary.meta.version}.</p>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void publish()}
                  disabled={step.s === "publishing"}
                  className="h-10 rounded-[8px] bg-orange px-5 text-[14px] font-medium text-white hover:bg-orange-strong disabled:opacity-60"
                >
                  {step.s === "publishing" ? "Publishing…" : "Publish"}
                </button>
                <button type="button" onClick={reset} className="h-10 rounded-[8px] px-4 text-[14px] text-ink hover:bg-black/[0.05]">
                  Cancel
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
