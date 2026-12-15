import type { Metadata } from "next";
import { SiteFooter } from "@/components/DataNotices";
import { Logo } from "@/components/Logo";
import { UsageMeter } from "@/components/UsageMeter";
import { JURISDICTIONS, REGISTRY_VERSION, SOURCES } from "@/lib/jurisdictions/registry";

export const metadata: Metadata = { title: "System status — PIT", robots: { index: false, follow: false } };

/** Technical information kept off the primary screens: API quota, rule registry version and sources. */
export default function StatusPage() {
  const unverified = Object.values(JURISDICTIONS).filter((j) => j.unverified.length);
  return (
    <div className="flex min-h-screen flex-col bg-sand">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex h-14 max-w-4xl items-center px-5 sm:px-8">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- PIT home */}
          <a href="/" aria-label="PIT home">
            <Logo height={24} />
          </a>
        </div>
      </header>
      <main className="mx-auto w-full max-w-4xl flex-1 space-y-6 px-5 py-10 sm:px-8">
        <h1 className="text-[24px] font-medium text-ink">System status</h1>
        <section className="rounded-[6px] border border-line bg-white p-5">
          <h2 className="text-[14px] font-semibold text-ink">EPO Open Patent Services</h2>
          <div className="mt-3">
            <UsageMeter />
          </div>
        </section>
        <section className="rounded-[6px] border border-line bg-white p-5 text-[13.5px]">
          <h2 className="text-[14px] font-semibold text-ink">Jurisdiction registry · version {REGISTRY_VERSION}</h2>
          <p className="mt-1 text-mute">{Object.keys(JURISDICTIONS).length} countries. Sources:</p>
          <ul className="mt-1 list-disc pl-5 text-mute">
            {Object.values(SOURCES).map((s) => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:underline">
                  {s.name}
                </a>
              </li>
            ))}
          </ul>
          {unverified.length > 0 && (
            <>
              <p className="mt-3 font-medium text-[#8a5a00]">Fields not verified in this version</p>
              <ul className="list-disc pl-5 text-mute">
                {unverified.map((j) => (
                  <li key={j.code}>
                    {j.name}: {j.unverified.join("; ")}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
