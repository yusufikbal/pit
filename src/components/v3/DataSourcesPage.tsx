"use client";

import { useEffect, useRef, useState } from "react";
import { formatDate, formatDateTime } from "@/lib/dates";
import type { ImportRun, OfficialProduct } from "@/lib/official/model";
import type { MatchResult } from "@/lib/official/match";
import { RULES } from "@/lib/jurisdictions/rules";

interface SourceStatus {
  country: string;
  countryName: string;
  id: string;
  authority: string;
  name: string;
  sourceUrl: string;
  access: { automated: false; reason: string } | { automated: true; schedule: string };
  exportHowTo: string[];
  meta: { updatedAt: string | null; updatedBy: string | null; file: string | null; records: number } | null;
  counts: { records: number; withIngredient: number; withDate: number } | null;
  history: ImportRun[];
  changes: { at: string; kind: string; id: string; name: string | null }[];
}

interface PreviewView {
  file: string;
  columns: string[];
  mapping: Record<string, number>;
  unknownColumns: string[];
  issues: { row: number | null; message: string }[];
  issueCount: number;
  sample: OfficialProduct[];
  preview: {
    mode: "replace" | "merge";
    records: number;
    current: number;
    diff: { added: number; changed: number; unchanged: number; removed: number; duplicates: number };
    dropWarning: string | null;
    schemaChange: { added: string[]; missing: string[] } | null;
  };
  run?: ImportRun;
}

/** Vercel functions accept request bodies up to 4.5 MB. */
const MAX_UPLOAD = 4.4 * 1024 * 1024;

export function DataSourcesPage() {
  const [sources, setSources] = useState<SourceStatus[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () =>
    fetch("/api/official/status", { cache: "no-store" })
      .then((r) => r.json())
      .then((b: { ok: boolean; data?: SourceStatus[]; error?: { message: string } }) => (b.ok ? setSources(b.data ?? []) : setError(b.error?.message ?? "Not available")))
      .catch((e: Error) => setError(e.message));
  useEffect(() => {
    void load();
  }, []);
  if (error) return <p className="text-[14px] text-[#A12F2F]">{error}</p>;
  if (!sources) return <p className="animate-pulse text-[14px] text-mute">Loading…</p>;
  const countries = [...new Set(sources.map((s) => s.countryName))];
  return (
    <div className="space-y-10">
      {countries.map((c) => (
        <section key={c}>
          <h2 className="text-[22px] font-semibold text-ink">{c}</h2>
          <div className="mt-3 space-y-5">
            {sources
              .filter((s) => s.countryName === c)
              .map((s) => (
                <SourceCard key={s.country + s.id} s={s} onChange={load} />
              ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function SourceCard({ s, onChange }: { s: SourceStatus; onChange: () => void }) {
  const last = s.history.find((h) => h.ok);
  const lastFail = s.history.find((h) => !h.ok);
  return (
    <div className="rounded-[10px] border border-line bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[15px] font-medium text-ink">
            {s.authority} · {s.name}
          </p>
          <a href={s.sourceUrl} target="_blank" rel="noopener" className="text-[13px] text-mute underline-offset-2 hover:underline">
            {s.sourceUrl} ↗
          </a>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-[12px] font-medium ${s.access.automated ? "bg-[#E8F3EC] text-[#256B42]" : "bg-[#FFF3DC] text-[#8a5a00]"}`}>
          {s.access.automated ? `Automatic · ${s.access.schedule}` : "Official export → import"}
        </span>
      </div>
      {!s.access.automated && <p className="mt-2 max-w-[80ch] text-[13px] text-mute">{s.access.reason}</p>}

      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 text-[13.5px] sm:grid-cols-4">
        <Stat label="Records in PIT" value={s.counts ? s.counts.records.toLocaleString("en") : "none yet"} />
        <Stat label="With active ingredient" value={s.counts ? `${s.counts.withIngredient.toLocaleString("en")}${s.counts.records ? ` (${Math.round((s.counts.withIngredient / s.counts.records) * 100)} %)` : ""}` : "—"} />
        <Stat label="With registration date" value={s.counts ? `${s.counts.withDate.toLocaleString("en")}${s.counts.records ? ` (${Math.round((s.counts.withDate / s.counts.records) * 100)} %)` : ""}` : "—"} />
        <Stat label="Last successful import" value={last ? `${formatDateTime(last.at)} · ${last.by}` : "never"} />
      </dl>
      {lastFail && (!last || lastFail.at > last.at) && (
        <p className="mt-2 text-[12.5px] text-[#A12F2F]">
          Last failed attempt {formatDateTime(lastFail.at)}: {lastFail.message}
        </p>
      )}

      <RulesBox country={s.country} />
      <ImportBox s={s} onDone={onChange} />
      <MatchBox s={s} />

      {s.history.length > 0 && (
        <details className="mt-4">
          <summary className="cursor-pointer text-[13.5px] font-medium text-ink">History ({s.history.length})</summary>
          <ul className="mt-2 divide-y divide-line rounded-[8px] border border-line text-[12.5px]">
            {s.history.map((h, i) => (
              <li key={i} className="px-3 py-2">
                <span className={h.ok ? "text-[#256B42]" : "text-[#A12F2F]"}>{h.ok ? "OK" : "Failed"}</span> · {formatDateTime(h.at)} · {h.by} · {h.method} · {h.file ?? ""}
                {h.diff && ` · ${h.records} records: +${h.diff.added} new, ${h.diff.changed} changed, ${h.diff.removed} removed, ${h.diff.duplicates} duplicates`}
                {h.message && ` · ${h.message}`}
              </li>
            ))}
          </ul>
        </details>
      )}
      {s.changes.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer text-[13.5px] font-medium text-ink">Recent record changes</summary>
          <ul className="mt-2 max-h-64 overflow-auto rounded-[8px] border border-line text-[12.5px]">
            {s.changes.map((c, i) => (
              <li key={i} className="border-b border-line px-3 py-1.5">
                {formatDate(c.at.slice(0, 10))} · {c.kind} · {c.name ?? c.id}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[12px] text-mute">{label}</dt>
      <dd className="text-ink">{value}</dd>
    </div>
  );
}

function ImportBox({ s, onDone }: { s: SourceStatus; onDone: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [merge, setMerge] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState<"preview" | "publish" | null>(null);
  const [view, setView] = useState<PreviewView | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const send = async (mode: "preview" | "publish", f = file, m = merge) => {
    if (!f) return;
    if (f.size > MAX_UPLOAD) {
      setNote({ ok: false, text: "The file is larger than 4.4 MB: export as .xlsx (smaller than CSV), or import filtered parts with “partial file”." });
      return;
    }
    setBusy(mode);
    setNote(null);
    try {
      const form = new FormData();
      form.append("file", f);
      const url = `/api/official/import?country=${s.country}&source=${s.id}&mode=${mode}${m ? "&merge=1" : ""}${confirm ? "&confirm=1" : ""}`;
      const res = await fetch(url, { method: "POST", body: form });
      const b = (await res.json()) as { ok: true; data: PreviewView } | { ok: false; error: { message: string } };
      if (!b.ok) throw new Error(b.error.message);
      setView(b.data);
      if (mode === "publish") {
        setNote({ ok: true, text: `Saved: ${b.data.run?.records.toLocaleString("en")} records in PIT.` });
        onDone();
      }
    } catch (e) {
      setNote({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  const p = view?.preview;
  return (
    <div className="mt-5 rounded-[8px] border border-line p-4">
      <p className="text-[14px] font-medium text-ink">Import official data</p>
      <ol className="mt-1 list-decimal pl-5 text-[12.5px] text-mute">
        {s.exportHowTo.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ol>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <input
          ref={input}
          type="file"
          accept=".xlsx,.csv,.json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            setFile(f);
            setView(null);
            setConfirm(false);
            if (f) void send("preview", f);
          }}
        />
        <button type="button" onClick={() => input.current?.click()} disabled={!!busy} className="h-9 rounded-[8px] border border-line px-4 text-[13.5px] font-medium text-ink hover:border-ink/40 disabled:opacity-50">
          {busy === "preview" ? "Reading…" : file ? "Choose another file" : "Choose the official file (XLSX, CSV, JSON)"}
        </button>
        <label className="inline-flex items-center gap-2 text-[13px] text-ink">
          <input
            type="checkbox"
            checked={merge}
            onChange={(e) => {
              setMerge(e.target.checked);
              if (file) void send("preview", file, e.target.checked);
            }}
          />
          Partial file (filtered export): keep records the file does not contain
        </label>
      </div>
      {view && p && (
        <div className="mt-4 text-[13px]">
          <p className="text-ink">
            <b>{view.file}</b>: {p.records.toLocaleString("en")} records ({p.mode === "merge" ? "partial file, merged" : "full replacement"}) · now in PIT {p.current.toLocaleString("en")}
          </p>
          <p className="mt-1">
            <span className="text-[#256B42]">+{p.diff.added} new</span> · <span className="text-[#8a5a00]">{p.diff.changed} changed</span> · {p.diff.unchanged} unchanged ·{" "}
            <span className="text-[#A12F2F]">{p.diff.removed} removed</span> · {p.diff.duplicates} duplicates skipped · {view.issueCount} row notes
          </p>
          <p className="mt-1 text-mute">
            Columns recognised: {Object.keys(view.mapping).join(", ")}
            {view.unknownColumns.length ? ` · not used: ${view.unknownColumns.join(", ")}` : ""}
          </p>
          {p.schemaChange && (
            <p className="mt-1 text-[#8a5a00]">
              Columns changed since the last import: {p.schemaChange.added.length ? `new ${p.schemaChange.added.join(", ")}` : ""} {p.schemaChange.missing.length ? `missing ${p.schemaChange.missing.join(", ")}` : ""}
            </p>
          )}
          {view.issues.length > 0 && (
            <details className="mt-1">
              <summary className="cursor-pointer text-mute">Row notes</summary>
              <ul className="mt-1 max-h-40 overflow-auto text-[12px] text-mute">
                {view.issues.map((i, n) => (
                  <li key={n}>
                    {i.row ? `Row ${i.row}: ` : ""}
                    {i.message}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-[12px]">
              <thead>
                <tr className="text-left text-mute">
                  {["Product", "Active ingredient", "Strength", "Form", "Holder / manufacturer", "Registered", "Status"].map((h) => (
                    <th key={h} className="border-b border-line px-2 py-1 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {view.sample.map((r) => (
                  <tr key={r.internal_id}>
                    <td className="border-b border-line px-2 py-1">{r.product_name}</td>
                    <td className="border-b border-line px-2 py-1">{r.active_ingredient_raw ?? "—"}</td>
                    <td className="border-b border-line px-2 py-1">{r.strength ?? "—"}</td>
                    <td className="border-b border-line px-2 py-1">{r.dosage_form ?? "—"}</td>
                    <td className="border-b border-line px-2 py-1">{r.marketing_authorisation_holder ?? r.manufacturer ?? "—"}</td>
                    <td className="border-b border-line px-2 py-1">{r.registration_date ? formatDate(r.registration_date) : "—"}</td>
                    <td className="border-b border-line px-2 py-1">{r.registration_status ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {p.dropWarning && (
            <label className="mt-3 flex items-start gap-2 rounded-[6px] bg-[#FFF8E8] px-3 py-2 text-[#8a5a00]">
              <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} className="mt-0.5" />
              <span>{p.dropWarning} Replace anyway.</span>
            </label>
          )}
          <button
            type="button"
            onClick={() => void send("publish")}
            disabled={!!busy || (!!p.dropWarning && !confirm) || !p.records}
            className="mt-3 h-9 rounded-[8px] bg-orange px-4 text-[13.5px] font-medium text-white hover:bg-orange-strong disabled:opacity-50"
          >
            {busy === "publish" ? "Saving…" : "Save to PIT"}
          </button>
        </div>
      )}
      {note && <p className={`mt-2 text-[13px] ${note.ok ? "text-[#256B42]" : "text-[#A12F2F]"}`}>{note.text}</p>}
    </div>
  );
}

function MatchBox({ s }: { s: SourceStatus }) {
  const [q, setQ] = useState("");
  const [form, setForm] = useState("");
  const [res, setRes] = useState<MatchResult | null>(null);
  const [busy, setBusy] = useState(false);
  if (!s.counts?.records) return null;
  const run = async () => {
    setBusy(true);
    try {
      const b = (await (await fetch(`/api/official/products?country=${s.country}&source=${s.id}&ingredients=${encodeURIComponent(q)}${form ? `&form=${form}` : ""}`)).json()) as {
        data?: { result: MatchResult | null };
      };
      setRes(b.data?.result ?? null);
    } finally {
      setBusy(false);
    }
  };
  const line = (p: OfficialProduct) => `${p.product_name} · ${p.active_ingredient_raw ?? "?"} · ${p.strength ?? ""} · ${p.dosage_form ?? ""} · ${p.registration_date ? formatDate(p.registration_date) : "no date"} · ${p.registration_status ?? ""}`;
  return (
    <div className="mt-4 rounded-[8px] border border-line p-4">
      <p className="text-[14px] font-medium text-ink">Review matches</p>
      <p className="text-[12.5px] text-mute">Active ingredients separated by commas (a combination is matched only as that combination). Near spellings are listed for review, never counted.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. empagliflozin, metformin" className="h-9 min-w-[240px] flex-1 rounded-[8px] border border-line px-3 text-[13px]" />
        <select value={form} onChange={(e) => setForm(e.target.value)} className="h-9 rounded-[8px] border border-line px-2 text-[13px]">
          <option value="">any form</option>
          {["oral", "injectable", "topical", "inhalation", "ophthalmic", "nasal", "rectal-vaginal", "transdermal"].map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <button type="button" onClick={() => void run()} disabled={!q.trim() || busy} className="h-9 rounded-[8px] border border-line px-4 text-[13px] font-medium text-ink disabled:opacity-50">
          {busy ? "…" : "Match"}
        </button>
      </div>
      {res && (
        <div className="mt-2 space-y-2 text-[12.5px]">
          {(
            [
              ["Matched products", res.products],
              ["Same ingredients, other route", res.otherForms],
              ["Combinations containing them (not this product)", res.combinations],
              ["Near spellings — to review", res.candidates],
            ] as [string, OfficialProduct[]][]
          ).map(([t, l]) => (
            <div key={t}>
              <p className="font-medium text-ink">
                {t} ({l.length})
              </p>
              <ul className="text-mute">
                {l.slice(0, 30).map((p) => (
                  <li key={p.internal_id}>{line(p)}</li>
                ))}
              </ul>
            </div>
          ))}
          {res.unmatchedNoIngredient > 0 && <p className="text-mute">{res.unmatchedNoIngredient} records have no active ingredient in the file.</p>}
        </div>
      )}
    </div>
  );
}

/** The country's reviewed regulatory rules (versioned table), with what PIT read and where. */
function RulesBox({ country }: { country: string }) {
  const rules = RULES.filter((r) => r.jurisdiction === country);
  if (!rules.length) return null;
  return (
    <details className="mt-4 rounded-[8px] border border-line p-4">
      <summary className="cursor-pointer text-[14px] font-medium text-ink">Data-protection rules ({rules.length}) — last reviewed {rules.map((r) => r.last_reviewed_at).sort().at(-1)}</summary>
      <ul className="mt-2 space-y-3 text-[12.5px]">
        {rules.map((r) => (
          <li key={r.id}>
            <p className="font-medium text-ink">
              {r.legal_basis} <span className="text-mute">· {r.protection_type} · {r.verification_status}</span>
            </p>
            <p className="text-ink">
              {r.duration_text} · trigger: {r.triggering_event}
              {r.effective_from ? ` · in force from ${formatDate(r.effective_from)}` : ""}
            </p>
            <p className="text-mute">Eligible: {r.eligible_product_type}</p>
            {r.application_window && <p className="text-mute">Generic application: {r.application_window}</p>}
            {r.transitional_provisions && <p className="text-mute">Transitional: {r.transitional_provisions}</p>}
            <p className="text-mute">
              Evidence: {r.evidence}
              {r.official_source_url && (
                <>
                  {" "}
                  <a href={r.official_source_url} target="_blank" rel="noopener" className="underline underline-offset-2">
                    official text ↗
                  </a>
                </>
              )}
            </p>
          </li>
        ))}
      </ul>
    </details>
  );
}
