"use client";

import { useRef, useState } from "react";
import { formatDate, formatDateTime } from "@/lib/dates";
import { HC_PATENT_REGISTER_PAGE, HC_PATENT_REGISTER_ZIP, parsePatentRegisterZip, type HcPatentRegister, type RegisterParse } from "@/lib/canada/patentRegister";
import { BusyOverlay } from "./BusyOverlay";

type Step =
  | { s: "idle" }
  | { s: "reading" }
  | { s: "fetching" }
  | { s: "preview"; fileName: string; parsed: RegisterParse }
  | { s: "saving"; fileName: string; parsed: RegisterParse }
  | { s: "done"; meta: HcPatentRegister["meta"] }
  | { s: "error"; message: string };

/**
 * Health Canada Patent Register: Patent.zip (downloaded in the browser from Health Canada) is read
 * here in the page; only the drug and patent tables are sent to PIT.
 */
export function HcPatentPanel({ meta, storageReady, onPublished }: { meta: HcPatentRegister["meta"] | null; storageReady: boolean; onPublished: () => void }) {
  const [step, setStep] = useState<Step>({ s: "idle" });
  const input = useRef<HTMLInputElement>(null);

  const read = async (file: File) => {
    setStep({ s: "reading" });
    await new Promise((r) => setTimeout(r, 30)); // let the indicator paint
    try {
      const parsed = parsePatentRegisterZip(new Uint8Array(await file.arrayBuffer()));
      if (parsed.errors.length) setStep({ s: "error", message: parsed.errors.join(" ") });
      else setStep({ s: "preview", fileName: file.name, parsed });
    } catch (e) {
      setStep({ s: "error", message: `The file could not be read: ${(e as Error).message}` });
    }
  };
  const save = async () => {
    if (step.s !== "preview") return;
    setStep({ s: "saving", fileName: step.fileName, parsed: step.parsed });
    try {
      const res = await fetch("/api/hc-patents/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ fileName: step.fileName, drugs: step.parsed.drugs, patents: step.parsed.patents }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; data?: HcPatentRegister["meta"]; error?: { message: string } };
      if (!res.ok || !body.ok || !body.data) throw new Error(body.error?.message ?? `Upload failed (HTTP ${res.status}).`);
      setStep({ s: "done", meta: body.data });
      onPublished();
    } catch (e) {
      setStep({ s: "error", message: (e as Error).message });
    }
  };
  const fetchNow = async () => {
    setStep({ s: "fetching" });
    try {
      const res = await fetch("/api/hc-patents/refresh", { method: "POST", credentials: "same-origin" });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; data?: HcPatentRegister["meta"]; error?: { message: string } };
      if (!res.ok || !body.ok || !body.data) throw new Error(body.error?.message ?? `Download failed (HTTP ${res.status}).`);
      setStep({ s: "done", meta: body.data });
      onPublished();
    } catch (e) {
      setStep({ s: "error", message: (e as Error).message });
    }
  };
  const reset = () => {
    setStep({ s: "idle" });
    if (input.current) input.current.value = "";
  };
  const busy = step.s === "reading" || step.s === "saving" || step.s === "fetching";

  return (
    <section aria-label="Health Canada Patent Register" className="relative min-h-[132px] rounded-[10px] border border-line bg-white p-5">
      {step.s === "reading" && <BusyOverlay label="Reading Patent.zip…" detail="The archive is read in this page." />}
      {step.s === "saving" && <BusyOverlay label="Saving the Patent Register…" />}
      {step.s === "fetching" && <BusyOverlay label="Downloading Patent.zip from Health Canada…" detail="This can take up to a minute." />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[15px] font-medium text-ink">Health Canada · Patent Register</p>
          <p className="mt-0.5 text-[13px] text-mute">
            {meta
              ? `Version ${meta.version} · ${meta.drugs} drug products · ${meta.patents} patent listings · ${meta.fileName} · ${formatDateTime(meta.updatedAt)} · ${meta.updatedBy}`
              : "Not loaded yet. PIT downloads Patent.zip from Health Canada itself (daily); you can also fetch it now or upload it."}
          </p>
        </div>
        <span className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void fetchNow()}
          disabled={!storageReady || busy}
          className="inline-flex h-10 items-center rounded-[8px] bg-orange px-4 text-[14px] font-medium text-white hover:bg-orange-strong disabled:opacity-50"
        >
          Fetch now from Health Canada
        </button>
        <label
          className={`inline-flex h-10 cursor-pointer items-center rounded-[8px] border border-line px-4 text-[14px] font-medium text-ink hover:border-ink/40 ${
            !storageReady || busy ? "pointer-events-none opacity-50" : ""
          }`}
        >
          Upload Patent.zip
          <input
            ref={input}
            type="file"
            accept=".zip,application/zip"
            className="sr-only"
            disabled={!storageReady}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void read(f);
            }}
          />
        </label>
        </span>
      </div>
      <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-mute">
        <span>Updated automatically once a day when PIT Drug uses it.</span>
        <a href={HC_PATENT_REGISTER_ZIP} className="underline underline-offset-4 hover:text-ink">
          Download Patent.zip ↓
        </a>
        <a href={HC_PATENT_REGISTER_PAGE} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-ink">
          Health Canada download page ↗
        </a>
      </p>

      {step.s === "error" && (
        <div className="mt-4 rounded-[8px] bg-[#FDF4F4] px-3.5 py-2.5 text-[13.5px] text-[#A12F2F]" role="alert">
          {step.message}{" "}
          <button type="button" onClick={reset} className="font-medium underline underline-offset-4">
            OK
          </button>
        </div>
      )}
      {step.s === "done" && <p className="mt-4 text-[14px] font-medium text-[#256B42]">Saved as version {step.meta.version}.</p>}
      {(step.s === "preview" || step.s === "saving") && (
        <div className="mt-4 border-t border-line pt-4 text-[14px]">
          <p>
            <span className="font-medium">{step.parsed.drugs.length}</span> human-use drug products ·{" "}
            <span className="font-medium">{step.parsed.patents.length}</span> patent listings
          </p>
          <ul className="mt-2 space-y-0.5 text-[13px] text-mute">
            {step.parsed.files.map((f) => (
              <li key={f.name}>
                {f.name} → {f.table} · {f.rows} rows
              </li>
            ))}
          </ul>
          {step.parsed.patents.length > 0 && (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-[13px]">
                <thead>
                  <tr className="text-[11.5px] font-semibold tracking-[0.1em] text-mute uppercase">
                    <th className="pb-1.5">Patent</th>
                    <th className="pb-1.5">Product</th>
                    <th className="pb-1.5">Category</th>
                    <th className="pb-1.5">Granted</th>
                    <th className="pb-1.5">Expires</th>
                  </tr>
                </thead>
                <tbody>
                  {step.parsed.patents.slice(0, 6).map((p, i) => (
                    <tr key={i} className="border-t border-line">
                      <td className="py-1.5 pr-3">CA {p.patent}</td>
                      <td className="py-1.5 pr-3">{step.parsed.drugs.find((d) => d.drugId === p.drugId)?.brand ?? "—"}</td>
                      <td className="py-1.5 pr-3">{p.category ?? "—"}</td>
                      <td className="py-1.5 pr-3 tabular">{p.granted ? formatDate(p.granted) : "—"}</td>
                      <td className="py-1.5 tabular">{p.expires ? formatDate(p.expires) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {step.parsed.warnings.map((w) => (
            <p key={w} className="mt-2 text-[13px] text-[#B8540B]">
              {w}
            </p>
          ))}
          <div className="mt-4 flex gap-3">
            <button
              type="button"
              onClick={() => void save()}
              disabled={step.s === "saving"}
              className="h-10 rounded-[8px] bg-orange px-5 text-[14px] font-medium text-white hover:bg-orange-strong disabled:opacity-60"
            >
              Save
            </button>
            <button type="button" onClick={reset} className="h-10 rounded-[8px] px-4 text-[14px] text-ink hover:bg-black/[0.05]">
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
