"use client";

import { useRef, useState } from "react";
import { formatDate, formatDateTime } from "@/lib/dates";
import type { MriField, MriMeta, MriProduct } from "@/lib/mri/model";
import { BusyOverlay } from "./BusyOverlay";

interface Summary {
  rows: number;
  headerRow: number;
  mapping: Partial<Record<MriField, string>>;
  sample: MriProduct[];
  withDate: number;
  withSubstance: number;
  warnings: string[];
  added: number;
  updated: number;
  total: number;
  replace: boolean;
  meta: MriMeta;
}

type Step =
  | { s: "idle" }
  | { s: "checking" }
  | { s: "preview"; files: File[]; summaries: Summary[] }
  | { s: "publishing"; files: File[]; summaries: Summary[]; done: number }
  | { s: "done"; files: File[]; summaries: Summary[] }
  | { s: "error"; message: string; warnings?: string[] };

const FIELD_LABEL: Record<MriField, string> = {
  name: "Product name",
  inn: "Active substance",
  procedure: "Procedure number",
  type: "Procedure type",
  outcome: "Outcome",
  date: "Date",
  rms: "RMS",
  cms: "CMS",
  holder: "MA holder",
  legalBasis: "Legal basis",
  atc: "ATC",
};

async function send(file: File, mode: "preview" | "publish", replace: boolean) {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch(`/api/mri/upload?mode=${mode}${replace ? "&replace=1" : ""}`, { method: "POST", body: fd, credentials: "same-origin" });
  const body = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    data?: Summary;
    error?: { message: string };
    warnings?: string[];
  };
  if (!res.ok || !body.ok || !body.data) {
    throw Object.assign(new Error(body.error?.message ?? `Upload failed (HTTP ${res.status}).`), { warnings: body.warnings });
  }
  return body.data;
}

/** Upload MRI product search exports (.xlsx / .csv): check the columns read, then add them. */
export function MriPanel({ meta, storageReady, onPublished }: { meta: MriMeta | null; storageReady: boolean; onPublished: () => void }) {
  const [step, setStep] = useState<Step>({ s: "idle" });
  const [replace, setReplace] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  /** Several exports can be chosen at once (one per search); each is read, then all are added in turn. */
  const check = async (files: File[]) => {
    setStep({ s: "checking" });
    const summaries: Summary[] = [];
    for (const file of files) {
      try {
        summaries.push(await send(file, "preview", replace && !summaries.length));
      } catch (e) {
        setStep({
          s: "error",
          message: `${files.length > 1 ? `${file.name}: ` : ""}${(e as Error).message}`,
          warnings: (e as { warnings?: string[] }).warnings,
        });
        return;
      }
    }
    setStep({ s: "preview", files, summaries });
  };
  const publish = async () => {
    if (step.s !== "preview") return;
    const { files } = step;
    const saved: Summary[] = [];
    for (const [i, file] of files.entries()) {
      setStep({ s: "publishing", files, summaries: step.summaries, done: i });
      try {
        // "Replace" applies to the first file only; the others are added to it.
        saved.push(await send(file, "publish", replace && i === 0));
      } catch (e) {
        setStep({
          s: "error",
          message: `${file.name}: ${(e as Error).message}${saved.length ? ` (${saved.length} file(s) before it were saved)` : ""}`,
        });
        if (saved.length) onPublished();
        return;
      }
    }
    setStep({ s: "done", files, summaries: saved });
    onPublished();
  };
  const reset = () => {
    setStep({ s: "idle" });
    if (input.current) input.current.value = "";
  };
  const busy = step.s === "checking" || step.s === "publishing";

  return (
    <section aria-label="MRI products" className="relative min-h-[132px] rounded-[10px] border border-line bg-white p-5">
      {step.s === "checking" && <BusyOverlay label="Uploading and reading the MRI export…" />}
      {step.s === "publishing" && (
        <BusyOverlay label={step.files.length > 1 ? `Saving file ${step.done + 1} of ${step.files.length}…` : "Saving the MRI products…"} />
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[15px] font-medium text-ink">MRI products · decentralised and mutual recognition</p>
          <p className="mt-0.5 text-[13px] text-mute">
            {meta
              ? `Version ${meta.version} · ${meta.products} products · ${meta.files.length} file(s) · ${formatDateTime(meta.updatedAt)} · ${meta.updatedBy}`
              : "Nothing uploaded yet. Export searches from the MRI product index and upload them here (several files at once)."}
          </p>
        </div>
        <label
          className={`inline-flex h-10 cursor-pointer items-center rounded-[8px] bg-ink px-4 text-[14px] font-medium text-white hover:bg-black ${
            !storageReady || busy ? "pointer-events-none opacity-50" : ""
          }`}
        >
          Upload .xlsx / .csv
          <input
            ref={input}
            type="file"
            multiple
            accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="sr-only"
            disabled={!storageReady}
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              if (files.length) void check(files);
            }}
          />
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-mute">
        <a
          href="https://mri-production.cts-mrp.eu/product-search"
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-4 hover:text-ink"
        >
          Open the MRI product index ↗
        </a>
        <label className="inline-flex items-center gap-2">
          <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} disabled={busy} />
          Replace everything uploaded so far
        </label>
      </div>

      {step.s === "error" && (
        <div className="mt-4 rounded-[8px] bg-[#FDF4F4] px-3.5 py-2.5 text-[13.5px] text-[#A12F2F]" role="alert">
          {step.message}
          {step.warnings?.map((w) => (
            <span key={w} className="block">
              {w}
            </span>
          ))}
          <button type="button" onClick={reset} className="mt-1 font-medium underline underline-offset-4">
            OK
          </button>
        </div>
      )}

      {(step.s === "preview" || step.s === "publishing" || step.s === "done") && <SummaryView step={step} onSave={() => void publish()} onCancel={reset} />}
    </section>
  );
}

function SummaryView({
  step: st,
  onSave,
  onCancel,
}: {
  step: Extract<Step, { s: "preview" | "publishing" | "done" }>;
  onSave: () => void;
  onCancel: () => void;
}) {
  const many = st.files.length > 1;
  const sum = (k: "rows" | "withSubstance" | "withDate") => st.summaries.reduce((n, x) => n + x[k], 0);
  const last = st.summaries[st.summaries.length - 1];
  const step = {
    s: st.s,
    summary: {
      ...st.summaries[0],
      rows: sum("rows"),
      withSubstance: sum("withSubstance"),
      withDate: sum("withDate"),
      total: last.total,
      meta: last.meta,
    },
  };
  return (
    <div className="mt-4 border-t border-line pt-4 text-[14px]">
      {many && (
        <ul className="mb-3 space-y-0.5 text-[13px] text-mute">
          {st.files.map((f, i) => (
            <li key={i}>
              {f.name} · {st.summaries[i]?.rows ?? 0} {st.summaries[i]?.rows === 1 ? "product" : "products"}
            </li>
          ))}
        </ul>
      )}
      <p>
        <span className="font-medium">{step.summary.rows}</span> products read (header in row {step.summary.headerRow}) · {step.summary.withSubstance} with an
        active substance · {step.summary.withDate} with a date
        <span className="text-mute">
          {" "}
          {st.s === "done" || !many ? (
            <>
              {" "}
              · {st.summaries.reduce((n, x) => n + x.added, 0)} new · {st.summaries.reduce((n, x) => n + x.updated, 0)} updated · {step.summary.total} in total
            </>
          ) : (
            ` · ${st.files.length} files`
          )}
          {st.summaries[0].replace ? " (replaces the previous uploads)" : ""}
        </span>
      </p>

      <p className="mt-4 text-[12px] font-semibold tracking-[0.12em] text-mute uppercase">Columns read</p>
      <dl className="mt-2 grid grid-cols-[150px_1fr] gap-x-3 gap-y-1 text-[13.5px]">
        {(Object.keys(FIELD_LABEL) as MriField[]).map((f) => (
          <div key={f} className="contents">
            <dt className="text-mute">{FIELD_LABEL[f]}</dt>
            <dd className={step.summary.mapping[f] ? "text-ink" : "text-mute"}>{step.summary.mapping[f] ?? "— not found"}</dd>
          </div>
        ))}
      </dl>

      {step.summary.sample.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-[13px]">
            <thead>
              <tr className="text-[11.5px] font-semibold tracking-[0.1em] text-mute uppercase">
                <th className="pb-1.5">Product</th>
                <th className="pb-1.5">Substance</th>
                <th className="pb-1.5">Procedure</th>
                <th className="pb-1.5">Date</th>
                <th className="pb-1.5">Legal basis</th>
              </tr>
            </thead>
            <tbody>
              {step.summary.sample.map((p, i) => (
                <tr key={i} className="border-t border-line align-top">
                  <td className="py-1.5 pr-3">{p.name}</td>
                  <td className="py-1.5 pr-3">{p.inn.join(" + ") || "—"}</td>
                  <td className="py-1.5 pr-3">{[p.procedure, p.type].filter(Boolean).join(" · ") || "—"}</td>
                  <td className="py-1.5 pr-3 tabular">{p.date ? formatDate(p.date) : "—"}</td>
                  <td className="py-1.5">{p.legalBasis ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {step.summary.warnings.map((w) => (
        <p key={w} className="mt-2 text-[13px] text-[#B8540B]">
          {w}
        </p>
      ))}

      <div className="mt-4 flex gap-3">
        {step.s === "done" ? (
          <p className="font-medium text-[#256B42]">
            {many ? `${st.files.length} files saved` : "Saved"} as version {step.summary.meta.version}.
          </p>
        ) : (
          <>
            <button
              type="button"
              onClick={onSave}
              disabled={step.s === "publishing"}
              className="h-10 rounded-[8px] bg-orange px-5 text-[14px] font-medium text-white hover:bg-orange-strong disabled:opacity-60"
            >
              Save
            </button>
            <button type="button" onClick={onCancel} className="h-10 rounded-[8px] px-4 text-[14px] text-ink hover:bg-black/[0.05]">
              Cancel
            </button>
          </>
        )}
      </div>
    </div>
  );
}
