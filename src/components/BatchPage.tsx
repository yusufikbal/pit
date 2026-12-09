"use client";

import { useMemo, useRef, useState } from "react";
import { extractNumbers } from "@/lib/batchNumbers";
import { formatDate } from "@/lib/dates";
import type { LatinApplication, LatinResult, LatinTone } from "@/lib/latin/buildLatin";
import { SiteFooter } from "./DataNotices";
import { Flag } from "./Flag";
import { newTab, pageUrl } from "./links";
import { Logo } from "./Logo";
import { SessionWatcher } from "./SessionWatcher";
import { OPS_ACTIVITY_EVENT } from "./UsageMeter";

type Region = "latin" | "canada" | "us";
interface Row {
  source: string;
  app: LatinApplication | null;
  note: string | null;
}

const TONE: Record<LatinTone, string> = { positive: "#256B42", negative: "#A12F2F", pending: "#B8540B", neutral: "#5E5A55" };
const COUNTRIES: { value: string; label: string; region: Region }[] = [
  { value: "BR", label: "Brazil", region: "latin" },
  { value: "MX", label: "Mexico", region: "latin" },
  { value: "AR", label: "Argentina", region: "latin" },
  { value: "CO", label: "Colombia", region: "latin" },
  { value: "CL", label: "Chile", region: "latin" },
  { value: "PE", label: "Peru", region: "latin" },
  { value: "LATIN", label: "All Latin America", region: "latin" },
  { value: "CA", label: "Canada", region: "canada" },
  { value: "US", label: "United States", region: "us" },
];

/** Batch lookup: many EP / WO / PCT numbers at once, one country's family members and their status. */
export function BatchPage() {
  const [text, setText] = useState("");
  const [country, setCountry] = useState("BR");
  const [rows, setRows] = useState<Row[]>([]);
  const [done, setDone] = useState(0);
  const [running, setRunning] = useState(false);
  const stop = useRef(false);
  const parsed = useMemo(() => extractNumbers(text), [text]);
  const target = COUNTRIES.find((c) => c.value === country)!;

  const run = async () => {
    stop.current = false;
    setRunning(true);
    setRows([]);
    setDone(0);
    const out: Row[] = [];
    for (const n of parsed.numbers) {
      if (stop.current) break;
      try {
        const res = await fetch(`/api/latin?number=${encodeURIComponent(n)}&region=${target.region}`);
        window.dispatchEvent(new Event(OPS_ACTIVITY_EVENT));
        const body = (await res.json()) as { ok: true; data: LatinResult } | { ok: false; error: { message: string } };
        if (!body.ok) out.push({ source: n, app: null, note: body.error.message });
        else {
          const apps = [...body.data.direct, ...body.data.related].filter((a) => country === "LATIN" || a.country === country);
          if (!apps.length) out.push({ source: n, app: null, note: `No ${country === "LATIN" ? "Latin American" : target.label} member in the family` });
          for (const a of apps) out.push({ source: n, app: a, note: null });
        }
      } catch {
        out.push({ source: n, app: null, note: "The PIT server could not be reached." });
      }
      setRows([...out]);
      setDone((d) => d + 1);
    }
    setRunning(false);
  };

  const csv = () => {
    const head = ["Source patent", "Country", "Application", "Publications", "Relation", "Status", "Status date", "Flags", "Term ends (filing + 20 y)", "Note"];
    const lines = [head];
    for (const r of rows) {
      const a = r.app;
      lines.push([
        r.source,
        a?.country ?? "",
        a?.applicationNumber ?? "",
        a?.publications.map((p) => p.number).join(", ") ?? "",
        a ? (a.relation === "direct" ? "Direct" : "Related") : "",
        a?.status.label ?? "",
        a?.status.date ?? "",
        a?.flags.map((f) => f.label).join(", ") ?? "",
        a?.termEnd ?? "",
        r.note ?? "",
      ]);
    }
    const body = "﻿" + lines.map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([body], { type: "text/csv;charset=utf-8" }));
    link.download = `pit-${country.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const pct = parsed.numbers.length ? Math.round((done / parsed.numbers.length) * 100) : 0;

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <SessionWatcher />
      <header className="border-b border-black/[0.06]">
        <div className="mx-auto flex h-16 max-w-6xl items-center px-5 sm:px-8">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- PIT home */}
          <a href="/" aria-label="PIT home">
            <Logo height={26} />
          </a>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-12 sm:px-8">
        <h1 className="text-[36px] font-medium tracking-[-0.02em] text-ink">Batch lookup</h1>
        <p className="mt-2 text-[15px] text-mute">Paste patent numbers (EP, WO, PCT; any text around them is fine) and get one country&apos;s family members and their status.</p>

        <div className="mt-8 grid gap-5 lg:grid-cols-[1fr_280px]">
          <label className="block">
            <span className="text-[13px] font-medium text-ink">Patent numbers</span>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={9}
              placeholder={"EP3174875B1\nEP3784668A1\nWO2024213163A1\n…"}
              className="mt-1.5 w-full rounded-[10px] border border-line bg-white px-4 py-3 font-mono text-[13.5px] text-ink outline-none focus:border-orange"
            />
            <span className="mt-1 block text-[12.5px] text-mute">
              {parsed.numbers.length} number{parsed.numbers.length === 1 ? "" : "s"} found
              {parsed.skipped.length > 0 && ` · ${parsed.skipped.length} TR number(s) skipped (their EP patent is used)`}
            </span>
          </label>
          <div className="space-y-4">
            <label className="block">
              <span className="text-[13px] font-medium text-ink">Country</span>
              <select
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                disabled={running}
                className="mt-1.5 h-11 w-full rounded-[10px] border border-line bg-white px-3 text-[14px] text-ink outline-none focus:border-orange"
              >
                {COUNTRIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            {running ? (
              <button type="button" onClick={() => (stop.current = true)} className="h-11 w-full rounded-[10px] border border-line text-[14px] font-medium text-ink hover:border-ink/40">
                Stop
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void run()}
                disabled={!parsed.numbers.length}
                className="h-11 w-full rounded-[10px] bg-orange text-[14px] font-medium text-white hover:bg-orange-strong disabled:opacity-50"
              >
                Look up {parsed.numbers.length || ""}
              </button>
            )}
            {rows.length > 0 && !running && (
              <button type="button" onClick={csv} className="h-11 w-full rounded-[10px] border border-line text-[14px] font-medium text-ink hover:border-ink/40">
                Download CSV
              </button>
            )}
          </div>
        </div>

        {(running || rows.length > 0) && (
          <section className="mt-10">
            <div className="flex items-center gap-3">
              <span className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-black/[0.07]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                <span className="absolute inset-y-0 left-0 rounded-full bg-orange transition-[width] duration-500" style={{ width: `${pct}%` }} />
              </span>
              <span className="text-[13px] text-mute tabular">
                {done} / {parsed.numbers.length}
              </span>
              {running && <span className="size-5 animate-spin rounded-full border-[3px] border-orange/25 border-t-orange" aria-hidden />}
            </div>

            <div className="mt-5 overflow-x-auto rounded-[12px] border border-line">
              <table className="w-full min-w-[860px] text-left text-[14px]">
                <thead>
                  <tr className="bg-sand/50 text-[11.5px] font-semibold tracking-[0.1em] text-mute uppercase">
                    <th className="px-4 py-2.5">Source patent</th>
                    <th className="py-2.5 pr-4">{country === "LATIN" ? "Member" : `${target.label} member`}</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 pr-4">Term ends</th>
                    <th className="py-2.5 pr-4">Relation</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => {
                    const a = r.app;
                    const first = i === 0 || rows[i - 1].source !== r.source;
                    return (
                      <tr key={i} className={`align-top ${first ? "border-t border-line" : ""}`}>
                        <td className="px-4 py-2.5 font-medium whitespace-nowrap">
                          {first && (
                            <a href={pageUrl.latin(r.source)} {...newTab} className="underline decoration-black/20 underline-offset-4 hover:decoration-orange">
                              {r.source}
                            </a>
                          )}
                        </td>
                        {a ? (
                          <>
                            <td className="py-2.5 pr-4">
                              <span className="inline-flex items-center gap-2">
                                <Flag code={a.country} title={a.countryName} />
                                <a href={a.espacenetUrl} {...newTab} className="font-medium underline decoration-black/20 underline-offset-4 hover:decoration-orange">
                                  {a.applicationNumber}
                                </a>
                              </span>
                              {a.publications.length > 0 && <span className="ml-[26px] block text-[12px] text-mute">{a.publications.map((p) => p.number).join(", ")}</span>}
                            </td>
                            <td className="py-2.5 pr-4" style={{ color: TONE[a.status.tone] }}>
                              {a.status.label}
                              {a.status.date && <span className="text-[12.5px] opacity-80"> · {formatDate(a.status.date)}</span>}
                              {a.flags.map((f) => (
                                <span key={f.kind} className="block text-[12px] text-[#A12F2F]">
                                  {f.label}
                                </span>
                              ))}
                            </td>
                            <td className="py-2.5 pr-4 tabular">{a.termEnd ? formatDate(a.termEnd) : "—"}</td>
                            <td className="py-2.5 pr-4 text-[13px] text-mute">{a.relation === "direct" ? "Direct" : "Related"}</td>
                          </>
                        ) : (
                          <td colSpan={4} className="py-2.5 pr-4 text-[13.5px] text-mute">
                            {r.note}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-[12.5px] text-mute">
              Data source: EPO INPADOC family and legal events · status derived by PIT · term = filing date + 20 years · verify at the national
              office before relying on a status.
            </p>
          </section>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
