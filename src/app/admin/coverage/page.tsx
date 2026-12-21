import type { Metadata } from "next";
import { SiteFooter } from "@/components/DataNotices";
import { Logo } from "@/components/Logo";
import { RunHealthButton } from "@/components/v3/RunHealthButton";
import { formatDateTime } from "@/lib/dates";
import { readHealth } from "@/lib/sources/health";
import { COUNTRY_NAME, SOURCES, type Automation, type DataType } from "@/lib/sources/registry";

export const metadata: Metadata = { title: "Data coverage — PIT", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const TYPES: { key: DataType; label: string }[] = [
  { key: "patent-status", label: "Patent status" },
  { key: "patent-family", label: "Families" },
  { key: "patent-claims", label: "Claims" },
  { key: "spc", label: "SPC / extension" },
  { key: "products", label: "Products" },
  { key: "data-protection", label: "Data protection" },
  { key: "linkage", label: "Linkage" },
];

const AUTO_LABEL: Record<Automation, { label: string; tone: string }> = {
  auto: { label: "Automatic", tone: "bg-[#E8F3EC] text-[#256B42]" },
  scheduled: { label: "Scheduled", tone: "bg-[#E8F3EC] text-[#256B42]" },
  copy: { label: "Copy", tone: "bg-[#FFF3DC] text-[#8a5a00]" },
  rule: { label: "Rule", tone: "bg-[#E9EEF3] text-ink" },
  import: { label: "Import", tone: "bg-[#FFF3DC] text-[#8a5a00]" },
  none: { label: "None", tone: "bg-sand text-mute" },
};

/**
 * Data coverage (signed-in users only): every source with its automation level and its real
 * health — a source counts as working only after a successful check against real data.
 */
export default async function CoveragePage() {
  const health = await readHealth();
  const countries = [...new Set(SOURCES.map((s) => s.country))];
  const state = (id: string) => health?.sources[id];

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="border-b border-black/[0.06]">
        <div className="mx-auto flex h-16 max-w-6xl items-center px-5 sm:px-8">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- PIT home */}
          <a href="/" aria-label="PIT home">
            <Logo height={26} />
          </a>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-10 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[32px] font-medium tracking-[-0.02em] text-ink">Data coverage</h1>
            <p className="mt-1 text-[14px] text-mute">
              Last health check: {health?.updatedAt ? formatDateTime(health.updatedAt) : "never"} · checked daily by the scheduled job
            </p>
          </div>
          <span className="flex items-center gap-3">
            { }
            <a href="/admin/sources" className="text-[13.5px] font-medium text-orange-text hover:underline">
              Data sources · import official data →
            </a>
            <RunHealthButton />
          </span>
        </div>

        <h2 className="mt-8 text-[16px] font-semibold text-ink">By country and data type</h2>
        <div className="mt-2 overflow-x-auto rounded-[10px] border border-line">
          <table className="w-full min-w-[900px] text-left text-[12.5px]">
            <thead className="bg-sand text-[11px] font-semibold tracking-[0.05em] text-mute uppercase">
              <tr>
                <th className="px-3 py-2">Country</th>
                {TYPES.map((t) => (
                  <th key={t.key} className="px-3 py-2">
                    {t.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {countries.map((c) => (
                <tr key={c} className="border-t border-line align-top">
                  <th className="px-3 py-2 text-[13px] font-semibold text-ink">{COUNTRY_NAME[c] ?? c}</th>
                  {TYPES.map((t) => {
                    const list = SOURCES.filter((s) => s.country === c && s.dataTypes.includes(t.key));
                    return (
                      <td key={t.key} className="px-3 py-2">
                        {list.length ? (
                          list.map((s) => {
                            const h = state(s.id);
                            const dot = !s.check && s.id !== "epo-ops" && s.id !== "us-uspto-odp" ? "bg-black/20" : !h ? "bg-black/20" : h.last.ok ? "bg-[#256B42]" : "bg-[#A12F2F]";
                            return (
                              <span key={s.id} className="mb-1 flex items-center gap-1.5">
                                <span className={`inline-block size-2 shrink-0 rounded-full ${dot}`} />
                                <span className={`rounded-full px-1.5 text-[10.5px] font-semibold ${AUTO_LABEL[s.automation].tone}`}>{AUTO_LABEL[s.automation].label}</span>
                                <span className="text-ink">{s.authority}</span>
                              </span>
                            );
                          })
                        ) : (
                          <span className="text-mute">—</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2 className="mt-10 text-[16px] font-semibold text-ink">Sources</h2>
        <div className="mt-2 overflow-x-auto rounded-[10px] border border-line">
          <table className="w-full min-w-[980px] text-left text-[12.5px]">
            <thead className="bg-sand text-[11px] font-semibold tracking-[0.05em] text-mute uppercase">
              <tr>
                <th className="px-3 py-2">Source</th>
                <th className="px-3 py-2">Access</th>
                <th className="px-3 py-2">Automation</th>
                <th className="px-3 py-2">Last check</th>
                <th className="px-3 py-2">Last success</th>
                <th className="px-3 py-2">Limitations</th>
              </tr>
            </thead>
            <tbody>
              {SOURCES.map((s) => {
                const h = state(s.id);
                return (
                  <tr key={s.id} className="border-t border-line align-top">
                    <td className="px-3 py-2">
                      <a href={s.url} target="_blank" rel="noopener" className="font-medium text-ink hover:underline">
                        {COUNTRY_NAME[s.country] ?? s.country} · {s.authority}
                      </a>
                      <span className="block text-mute">{s.name}</span>
                    </td>
                    <td className="px-3 py-2 text-mute">
                      {s.access}
                      {s.auth !== "none" ? ` · ${s.auth}` : ""}
                      {s.env?.length ? <span className="block">env: {s.env.join(", ")}</span> : null}
                    </td>
                    <td className="px-3 py-2">
                      <span className={`rounded-full px-1.5 text-[10.5px] font-semibold ${AUTO_LABEL[s.automation].tone}`}>{AUTO_LABEL[s.automation].label}</span>
                    </td>
                    <td className="px-3 py-2">
                      {!s.check && s.id !== "epo-ops" && s.id !== "us-uspto-odp" ? (
                        <span className="text-mute">not checkable</span>
                      ) : h ? (
                        <span className={h.last.ok ? "text-[#256B42]" : "text-[#A12F2F]"}>
                          {h.last.ok ? "OK" : "Failed"} · {formatDateTime(h.last.at)}
                          <span className="block text-mute">{h.last.detail}</span>
                        </span>
                      ) : (
                        <span className="text-mute">not run yet</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-mute">{h?.lastOk ? formatDateTime(h.lastOk) : "—"}</td>
                    <td className="px-3 py-2 text-mute">{s.limitations}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
