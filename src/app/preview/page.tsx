import type { Metadata } from "next";
import Link from "next/link";
import { formatDateTime } from "@/lib/dates";
import { cell } from "./cell";
import { checkTotals } from "@/lib/library/checkReport";
import { loadCheckReport } from "@/lib/library/checkService";
import { moleculeInfo } from "@/lib/library/entry";
import { loadLibrary } from "@/lib/library/store";

export const metadata: Metadata = { title: "Preview — PIT", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const th = "border border-line bg-sand px-2 py-1.5 text-left align-bottom text-[12px] font-semibold";
const td = "border border-line px-2 py-1.5 align-top";

/**
 * Plain, server-rendered view of the patent library and the last library check: readable without
 * JavaScript (by people and by tools that only read the page text). One row per medicine; each
 * links to its full record.
 */
export default async function PreviewPage() {
  const lib = await loadLibrary();
  const report = await loadCheckReport(lib).catch(() => null);
  const results = new Map((report?.results ?? []).map((x) => [x.title, x]));
  const t = report ? checkTotals(report.results) : null;

  return (
    <main className="mx-auto max-w-[1200px] px-4 py-8 text-[13.5px] text-ink">
      <h1 className="text-[26px] font-medium">PIT — patent library preview</h1>
      <p className="mt-1 max-w-[80ch] text-mute">
        Plain text view of the drug patent library (uploaded Excel) and of the last library check (the library compared with EPO, EMA and MRI
        data). Every medicine links to its full record. The interactive pages are at <Link href="/" className="underline">pitdata.vercel.app</Link>.
      </p>
      {!lib ? (
        <p className="mt-6">No library uploaded.</p>
      ) : (
        <>
          <dl className="mt-4 grid grid-cols-[180px_1fr] gap-x-3 gap-y-0.5">
            <dt className="text-mute">Library file</dt>
            <dd>{lib.meta.fileName}</dd>
            <dt className="text-mute">Library version</dt>
            <dd>
              {lib.meta.version} · {formatDateTime(lib.meta.updatedAt)}
            </dd>
            <dt className="text-mute">Medicines</dt>
            <dd>
              {lib.records.length} · {lib.meta.patents} patents
            </dd>
            <dt className="text-mute">Library check</dt>
            <dd>
              {t && t.checked
                ? `${t.checked} medicines checked · ${t.errors} ${t.errors === 1 ? "error" : "errors"} · ${t.warnings} to check${t.lastRun ? ` · last run ${formatDateTime(t.lastRun)}` : ""}`
                : "Not run for this library version."}
            </dd>
          </dl>

          <h2 className="mt-8 text-[18px] font-medium">Medicines</h2>
          <p className="text-mute">
            “Molecule patent” is the patent the library notes name as the molecule patent; “PIT match” means the library gives only the date and PIT
            matched it to a patent in the notes (not checked against the claims on this page).
          </p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className={th}>Row</th>
                  <th className={th}>Medicine</th>
                  <th className={th}>TR molecule patent</th>
                  <th className={th}>TR data protection</th>
                  <th className={th}>EU molecule patent</th>
                  <th className={th}>EU data protection</th>
                  <th className={th}>Molecule patent (number)</th>
                  <th className={th}>Patents</th>
                  <th className={th}>Library check</th>
                </tr>
              </thead>
              <tbody>
                {[...lib.records]
                  .sort((a, b) => a.row - b.row)
                  .map((r) => {
                    const info = moleculeInfo(r);
                    const c = results.get(r.title);
                    const errors = c?.issues.filter((i) => i.severity === "error").length ?? 0;
                    return (
                      <tr key={r.id}>
                        <td className={td}>{r.row}</td>
                        <td className={td}>
                          <Link href={`/preview/${encodeURIComponent(r.id)}`} className="font-medium underline">
                            {r.title}
                          </Link>
                        </td>
                        <td className={td}>{cell(r.tr.molecule)}</td>
                        <td className={td}>{cell(r.tr.dataProtection)}</td>
                        <td className={td}>{cell(r.eu.molecule)}</td>
                        <td className={td}>{cell(r.eu.dataProtection)}</td>
                        <td className={td}>
                          {info.patent?.ep ? `${info.patent.ep}${info.source === "library" ? "" : " (PIT match)"}` : "—"}
                        </td>
                        <td className={td}>{r.patents.length}</td>
                        <td className={td}>
                          {!c ? "not checked" : c.issues.length ? `${errors} ${errors === 1 ? "error" : "errors"} · ${c.issues.length - errors} to check` : "no differences"}
                          {c?.unchecked.length ? " · not fully checked" : ""}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="mt-8 text-[12px] text-mute">PIT calculation from public sources. Not legal advice.</p>
    </main>
  );
}
