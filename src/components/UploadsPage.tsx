"use client";

import type { MriData } from "@/lib/mri/model";
import type { HcPatentRegister } from "@/lib/canada/patentRegister";
import { HcPatentPanel } from "./HcPatentPanel";
import { MoleculeBatchPanel } from "./MoleculeBatchPanel";
import { SiteFooter } from "./DataNotices";
import { LibraryCheckPanel } from "./LibraryCheckPanel";
import { LibraryPanel } from "./LibraryPanel";
import { Logo } from "./Logo";
import { MriCoveragePanel } from "./MriCoveragePanel";
import { MriPanel } from "./MriPanel";
import { SessionWatcher } from "./SessionWatcher";
import { useLibrary } from "./useLibrary";
import { useEffect, useState } from "react";

/** Uploads: the data PIT takes from files (drug patent library, MRI exports), in one place. */
export function UploadsPage() {
  const lib = useLibrary();
  const [mri, setMri] = useState<{ data: MriData | null; loaded: boolean }>({ data: null, loaded: false });
  const loadMri = () =>
    fetch("/api/mri", { cache: "no-store" })
      .then((r) => r.json())
      .then((b: { ok: boolean; data?: MriData | null }) => setMri({ data: b.ok ? (b.data ?? null) : null, loaded: true }))
      .catch(() => setMri({ data: null, loaded: true }));
  const [hc, setHc] = useState<HcPatentRegister["meta"] | null>(null);
  const loadHc = () =>
    fetch("/api/hc-patents", { cache: "no-store" })
      .then((r) => r.json())
      .then((b: { ok: boolean; data?: { meta: HcPatentRegister["meta"] } | null }) => setHc(b.ok ? (b.data?.meta ?? null) : null))
      .catch(() => setHc(null));
  useEffect(() => {
    void loadMri();
    void loadHc();
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <SessionWatcher />
      <header className="border-b border-black/[0.06]">
        <div className="mx-auto flex h-16 max-w-4xl items-center px-5 sm:px-8">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- PIT home */}
          <a href="/" aria-label="PIT home">
            <Logo height={26} />
          </a>
        </div>
      </header>
      <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-12 sm:px-8">
        <h1 className="text-[36px] font-medium tracking-[-0.02em] text-ink">Uploads</h1>
        <p className="mt-2 text-[15px] text-mute">Files PIT reads: check what was read before saving.</p>
        <div className="mt-10 space-y-6">
          <LibraryPanel
            meta={lib.library?.meta ?? null}
            storageReady={!!lib.storage}
            storageProblem={lib.storageProblem}
            checking={lib.loading}
            onPublished={() => void lib.reload()}
          />
          <LibraryCheckPanel library={lib.library} />
          <MriPanel meta={mri.data?.meta ?? null} storageReady={!!lib.storage} onPublished={() => void loadMri()} />
          <MriCoveragePanel library={lib.library} mri={mri.data} />
          <HcPatentPanel meta={hc} storageReady={!!lib.storage} onPublished={() => void loadHc()} />
          <MoleculeBatchPanel library={lib.library} />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
