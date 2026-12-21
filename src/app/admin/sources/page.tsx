import type { Metadata } from "next";
import { SiteFooter } from "@/components/DataNotices";
import { Logo } from "@/components/Logo";
import { DataSourcesPage } from "@/components/v3/DataSourcesPage";

export const metadata: Metadata = { title: "Data sources — PIT", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Data sources (signed-in users): official national datasets kept by PIT — import, history, matches. */
export default function SourcesAdminPage() {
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
        <h1 className="text-[32px] font-medium tracking-[-0.02em] text-ink">Data sources</h1>
        <p className="mt-1 max-w-3xl text-[14px] text-mute">
          Official national datasets PIT keeps in its own database: imported from the authority&apos;s export where automated access is not allowed, or
          fetched on a schedule where it is. Drug pages read these copies; connection problems are shown here, not on drug pages.
        </p>
        <p className="mt-1 text-[13px]">
          <a href="/admin/coverage" className="text-mute underline underline-offset-2 hover:text-ink">
            Data coverage and source health
          </a>
        </p>
        <div className="mt-8">
          <DataSourcesPage />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
