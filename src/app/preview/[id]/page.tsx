import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatDate, formatDateTime } from "@/lib/dates";
import { loadCheckReport } from "@/lib/library/checkService";
import { moleculeInfo, restrictive } from "@/lib/library/entry";
import { loadLibrary } from "@/lib/library/store";
import { patentTrLabel } from "@/lib/library/status";
import { cell } from "../cell";

export const metadata: Metadata = { title: "Preview — PIT", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const th = "border border-line bg-sand px-2 py-1.5 text-left align-bottom text-[12px] font-semibold";
const td = "border border-line px-2 py-1.5 align-top";

/** One library record in full, as plain server-rendered text, with its last library check. */
export default async function PreviewRecord({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const lib = await loadLibrary();
  const r = lib?.records.find((x) => x.id === decodeURIComponent(id));
  if (!lib || !r) notFound();
  const check = (await loadCheckReport(lib).catch(() => null))?.results.find((x) => x.title === r.title) ?? null;
  const info = moleculeInfo(r);

  return (
    <main className="mx-auto max-w-[1100px] px-4 py-8 text-[13.5px] text-ink">
      <p>
        <Link href="/preview" className="underline">
          ← All medicines
        </Link>{" "}
        ·{" "}
        <Link href={`/?drug=${encodeURIComponent(r.title)}&rec=${encodeURIComponent(r.id)}`} className="underline">
          Interactive page
        </Link>
      </p>
      <h1 className="mt-3 text-[26px] font-medium">{r.title}</h1>
      <p className="text-mute">
        Excel row {r.row} · active ingredients: {r.ingredients.join(", ")}
        {r.aliases.length ? ` · also: ${r.aliases.join(", ")}` : ""}
      </p>

      <h2 className="mt-6 text-[18px] font-medium">Library values</h2>
      <table className="mt-2 border-collapse">
        <thead>
          <tr>
            <th className={th}></th>
            <th className={th}>Türkiye</th>
            <th className={th}>Europe</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th className={th}>Molecule patent</th>
            <td className={td}>{cell(r.tr.molecule)}</td>
            <td className={td}>{cell(r.eu.molecule)}</td>
          </tr>
          <tr>
            <th className={th}>Data protection</th>
            <td className={td}>{cell(r.tr.dataProtection)}</td>
            <td className={td}>{cell(r.eu.dataProtection)}</td>
          </tr>
          <tr>
            <th className={th}>Earliest launch</th>
            <td className={td} colSpan={2}>
              {cell(r.earliestLaunch)}
            </td>
          </tr>
        </tbody>
      </table>
      <p className="mt-2">
        <span className="text-mute">Molecule patent number: </span>
        {info.patent?.ep
          ? `${info.patent.ep} — ${info.source === "library" ? "named in the library notes" : "PIT match (the library gives only the date)"}`
          : "not named in the library"}
      </p>

      <h2 className="mt-6 text-[18px] font-medium">Patents in the notes ({r.patents.length})</h2>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={th}>EP</th>
              <th className={th}>TR</th>
              <th className={th}>WO</th>
              <th className={th}>Türkiye</th>
              <th className={th}>End as written</th>
              <th className={th}>Status</th>
              <th className={th}>Subject</th>
              <th className={th}>Restrictive</th>
            </tr>
          </thead>
          <tbody>
            {r.patents.map((p, i) => (
              <tr key={i}>
                <td className={td}>{p.ep ?? "—"}</td>
                <td className={td}>{p.tr ?? "—"}</td>
                <td className={td}>{p.wo ?? "—"}</td>
                <td className={td}>{patentTrLabel(p)}</td>
                <td className={td}>{p.expiry.text ?? "—"}</td>
                <td className={td}>{p.flag ?? "—"}</td>
                <td className={td}>{p.subject ?? "—"}</td>
                <td className={td}>{restrictive(p) ? "yes" : "no (out of scope / not infringed / ended)"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="mt-6 text-[18px] font-medium">Last library check</h2>
      {!check ? (
        <p>Not checked for this library version.</p>
      ) : (
        <>
          <p className="text-mute">
            Checked {formatDateTime(check.at)} · {check.issues.length ? `${check.issues.length} differences` : "no differences"}
            {check.unchecked.length ? ` · not fully checked: ${check.unchecked.join("; ")}` : ""}
          </p>
          {check.issues.length > 0 && (
            <table className="mt-2 w-full border-collapse">
              <thead>
                <tr>
                  <th className={th}>Severity</th>
                  <th className={th}>Region</th>
                  <th className={th}>Field</th>
                  <th className={th}>Library</th>
                  <th className={th}>Official data</th>
                  <th className={th}>Problem</th>
                  <th className={th}>Source</th>
                </tr>
              </thead>
              <tbody>
                {check.issues.map((x, i) => (
                  <tr key={i}>
                    <td className={td}>{x.severity === "error" ? "Error" : "Check"}</td>
                    <td className={td}>{x.region ?? "—"}</td>
                    <td className={td}>{x.field}</td>
                    <td className={td}>{x.library}</td>
                    <td className={td}>{x.official}</td>
                    <td className={td}>{x.message}</td>
                    <td className={td}>{x.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}

      <h2 className="mt-6 text-[18px] font-medium">Notes as written in the library</h2>
      <pre className="mt-2 whitespace-pre-wrap rounded border border-line bg-sand/50 p-3 font-sans text-[13px]">{r.notes || "—"}</pre>
      {r.reportDate && <p className="mt-2 text-mute">Report date: {formatDate(r.reportDate)}</p>}
      <p className="mt-8 text-[12px] text-mute">PIT calculation from public sources. Not legal advice.</p>
    </main>
  );
}
