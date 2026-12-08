"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  claimsNotice,
  claimVersions,
  defaultClaimVersion,
  espacenetUrl,
  LANG_NAME,
  type ClaimVersion,
} from "@/lib/claimVersions";
import { formatDate, formatDateTime } from "@/lib/dates";
import { spacedNumber, stampDate } from "@/lib/stampDate";
import type { DocumentPages } from "@/lib/epo/imageInquiryParser";
import type { ApiErrorBody, ClaimImage, ClaimsApiResponse, ClaimsDocument, PatentResult } from "@/lib/types";
import { DocHeading, DocSheet, Stamp, type StampTone } from "./LegalDocument";
import { EmptyNote, Section, type SectionTone } from "./Section";
import { OPS_ACTIVITY_EVENT } from "./UsageMeter";

/** Claims already retrieved in this browser session (published claims do not change). */
const loaded = new Map<string, ClaimsDocument>();

const STATE_TEXT: Record<ClaimVersion["state"], { text: string; color: string }> = {
  latest: { text: "Latest published", color: "#1F6B3E" },
  superseded: { text: "Superseded", color: "#7a6a4f" },
  application: { text: "Pre-grant", color: "#2F3B66" },
  revoked: { text: "Revoked", color: "#B3261E" },
};

function versionStamp(v: ClaimVersion): { text: string; tone: StampTone } {
  if (v.state === "revoked") return { text: "Revoked", tone: "red" };
  if (v.state === "superseded") return { text: "Superseded", tone: "ink" };
  if (v.state === "application") return { text: "Application", tone: "ink" };
  if (v.kind === "B2") return { text: "As amended", tone: "orange" };
  if (v.kind === "B3") return { text: "As limited", tone: "orange" };
  return { text: "As granted", tone: "green" };
}

export function ClaimsPanel({ result, number, tone }: { result: PatentResult; number?: string; tone?: SectionTone }) {
  const versions = useMemo(
    () => claimVersions(result.patent.publications ?? [], result.status.code),
    [result.patent.publications, result.status.code],
  );
  const [selected, setSelected] = useState<string | null>(() => defaultClaimVersion(versions)?.number ?? null);
  const [open, setOpen] = useState(false);
  const bodyId = useId();

  const live = result.dataSource === "epo-ops";
  const version = versions.find((v) => v.number === selected) ?? null;
  const notice = claimsNotice(versions, result.status.code);

  return (
    <Section id="claims" title="Claims" number={number} tone={tone}>
      {!live ? (
        <EmptyNote title="Claims are retrieved in PIT Europe">
          The text of the claims comes from the EPO full-text database and is not part of manual entries.
        </EmptyNote>
      ) : versions.length === 0 || !version ? (
        <EmptyNote title="No published claims">
          The Register lists no EP publication with claims (A1, A2, B1, B2, B3) for this file.
        </EmptyNote>
      ) : (
        <DocSheet
          tab="Annex"
          title="Claims"
          reference={
            <>
              {versions.length === 1 ? "1 published version" : `${versions.length} published versions`}
              <span className="block text-[13px] text-[#7a6a4f]">re {spacedNumber(result.patent.publicationNumber)}</span>
            </>
          }
          note="English text as published by the EPO (full-text database). Independent / dependent marking derived by PIT from the claim wording."
          stamp={(() => {
            const st = versionStamp(version);
            return <Stamp text={st.text} sub={`${version.kind} · ${stampDate(version.date) ?? "date n/a"}`} tone={st.tone} rotate={-5} />;
          })()}
          footer={
            <>
              <span>Source: EPO OPS published-data · full text</span>
              <a
                href={espacenetUrl(version.number)}
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-dotted underline-offset-4 hover:text-[#2b2418]"
              >
                {version.number} on Espacenet ↗
              </a>
            </>
          }
        >
          <DocHeading n={1}>Published versions</DocHeading>
          <VersionLedger versions={versions} selected={version.number} onSelect={setSelected} />
          {notice && (
            <p className="font-type mt-5 border-l-[3px] border-[#C2540A] bg-[#C2540A]/[0.06] py-2.5 pr-3 pl-4 text-[13.5px] leading-relaxed text-[#4a3f2c]">
              <span className="font-bold text-[#C2540A]">NOTE. </span>
              {notice}
            </p>
          )}

          <DocHeading n={2}>Text of the claims</DocHeading>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls={bodyId}
            className="group flex w-full items-center justify-between gap-4 rounded-[3px] border border-dashed border-[#2b2418]/35 bg-white/40 px-5 py-4 text-left transition-colors hover:border-[#C2540A] hover:bg-[#C2540A]/[0.05] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange"
          >
            <span>
              <span className="font-type block text-[16px] font-bold tracking-[0.03em] text-[#1f1a10]">
                {open ? "Close the claims" : "Open the claims"} of {spacedNumber(version.number)}
              </span>
              <span className="mt-0.5 block text-[12.5px] text-[#7a6a4f]">
                {version.label} · published {formatDate(version.date)}
                {version.bulletin ? ` · Bulletin ${version.bulletin}` : ""}
              </span>
            </span>
            <span
              aria-hidden
              className={`font-type grid size-9 shrink-0 place-items-center rounded-full border border-[#2b2418]/30 text-[15px] text-[#2b2418] transition-transform duration-300 group-hover:border-[#C2540A] group-hover:text-[#C2540A] ${open ? "rotate-180" : ""}`}
            >
              ▼
            </span>
          </button>
          <div id={bodyId} hidden={!open}>
            {open && <ClaimsText key={version.number} version={version} onClose={() => setOpen(false)} />}
          </div>
        </DocSheet>
      )}
    </Section>
  );
}

function VersionLedger({
  versions,
  selected,
  onSelect,
}: {
  versions: ClaimVersion[];
  selected: string;
  onSelect: (n: string) => void;
}) {
  return (
    <fieldset>
      <legend className="sr-only">Choose the published version of the claims</legend>
      <ol className="font-type divide-y divide-dashed divide-[#2b2418]/20 border-y border-[#2b2418]/25">
        {versions.map((v) => {
          const on = v.number === selected;
          const st = STATE_TEXT[v.state];
          return (
            <li key={v.number}>
              <label
                className={`grid cursor-pointer grid-cols-[22px_56px_1fr] items-baseline gap-x-3 gap-y-1 py-3 pr-2 pl-2 transition-colors sm:grid-cols-[22px_56px_minmax(0,1fr)_110px_120px_130px] ${
                  on ? "bg-[#C2540A]/[0.07]" : "hover:bg-[#2b2418]/[0.04]"
                }`}
              >
                <input
                  type="radio"
                  name="claims-version"
                  value={v.number}
                  checked={on}
                  onChange={() => onSelect(v.number)}
                  className="size-3.5 translate-y-[1px] accent-[#C2540A]"
                />
                <span className="text-[17px] font-bold text-[#1f1a10]">{v.kind}</span>
                <span className="min-w-0 text-[14.5px] text-[#1f1a10]">
                  {v.label}
                  {v.legalBasis && <span className="ml-2 text-[12px] text-[#8a7a5e]">{v.legalBasis}</span>}
                </span>
                <span className="col-start-3 text-[14px] tabular text-[#1f1a10] sm:col-start-auto">
                  <span className="text-[11px] tracking-[0.12em] text-[#8a7a5e] uppercase sm:hidden">Published </span>
                  {formatDate(v.date)}
                </span>
                <span className="col-start-3 text-[13px] whitespace-nowrap text-[#4a3f2c] sm:col-start-auto">
                  {v.bulletin ? `Bull. ${v.bulletin}` : "—"}
                </span>
                <span
                  className="col-start-3 text-[11.5px] font-bold tracking-[0.14em] uppercase sm:col-start-auto sm:text-right"
                  style={{ color: st.color }}
                >
                  {st.text}
                </span>
              </label>
            </li>
          );
        })}
      </ol>
    </fieldset>
  );
}

type LoadState =
  | { phase: "loading" }
  | { phase: "ready"; doc: ClaimsDocument }
  | { phase: "error"; error: ApiErrorBody };

const IMG_MARKER = /\[\[IMG:(\d+)\]\]/g;

const IMAGE_KIND: Record<string, string> = { chem: "Chemical formula", math: "Formula", table: "Table", drawing: "Figure" };

function imageLabel(img: ClaimImage | undefined) {
  return (img?.content && IMAGE_KIND[img.content]) || "Image";
}

function plainText(text: string, images: ClaimImage[]) {
  return text.replace(IMG_MARKER, (_m, i: string) => `[${imageLabel(images[Number(i)]).toLowerCase()}: ${images[Number(i)]?.file ?? "image"}]`);
}

/** Claim text with inline images (formulas, tables) as labelled placeholders that open the original pages. */
function ClaimBody({ text, images, onShowImage }: { text: string; images: ClaimImage[]; onShowImage: () => void }) {
  const parts = text.split(IMG_MARKER);
  return (
    <>
      {parts.map((part, i) => {
        if (i % 2 === 0) return part ? <span key={i}>{part}</span> : null;
        const img = images[Number(part)];
        return (
          <button
            key={i}
            type="button"
            onClick={onShowImage}
            title="Shown as an image in the EPO publication — open the original pages"
            className="mx-0.5 my-1 inline-flex items-center gap-2 rounded-[3px] border border-dashed border-[#C2540A]/60 bg-[#C2540A]/[0.06] px-2.5 py-1 align-middle text-[12.5px] leading-tight font-bold text-[#C2540A] hover:bg-[#C2540A]/[0.12]"
          >
            <span aria-hidden>▣</span>
            {imageLabel(img)}
            {img?.file && <span className="font-normal text-[#8a7a5e]">{img.file.replace(/\.(tif|tiff|gif|png|jpg)$/i, "")}</span>}
            <span className="font-normal underline decoration-dotted underline-offset-2">view page</span>
          </button>
        );
      })}
    </>
  );
}

function ClaimsText({ version, onClose }: { version: ClaimVersion; onClose: () => void }) {
  const [state, setState] = useState<LoadState>(() => {
    const hit = loaded.get(version.number);
    return hit ? { phase: "ready", doc: hit } : { phase: "loading" };
  });
  const [attempt, setAttempt] = useState(0);
  const [onlyIndependent, setOnlyIndependent] = useState(false);
  const [pagesOpen, setPagesOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const pagesRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (loaded.has(version.number)) return;
    const ctrl = new AbortController();
    setState({ phase: "loading" });
    const number = version.number.replace(/[AB]\d$/, "");
    fetch(`/api/claims?number=${encodeURIComponent(number)}&kind=${version.kind}`, { signal: ctrl.signal })
      .then(async (res) => {
        window.dispatchEvent(new Event(OPS_ACTIVITY_EVENT));
        const body = (await res.json()) as ClaimsApiResponse;
        if (body.ok) {
          loaded.set(version.number, body.data);
          setState({ phase: "ready", doc: body.data });
        } else setState({ phase: "error", error: body.error });
      })
      .catch((e: Error) => {
        if (e.name !== "AbortError") {
          setState({ phase: "error", error: { code: "EPO_API_UNAVAILABLE", message: "The claims could not be retrieved." } });
        }
      });
    return () => ctrl.abort();
  }, [version.number, version.kind, attempt]);

  const showPages = () => {
    setPagesOpen(true);
    window.setTimeout(() => pagesRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
  };

  if (state.phase === "loading") {
    return (
      <p className="font-type mt-6 animate-pulse text-[14px] text-[#7a6a4f]" role="status">
        Retrieving the claims of {spacedNumber(version.number)} from the EPO full-text database…
      </p>
    );
  }
  if (state.phase === "error") {
    return (
      <div className="font-type mt-6 text-[14px] text-[#4a3f2c]" role="alert">
        <p>
          <span className="font-bold text-[#B3261E]">NOT AVAILABLE. </span>
          {state.error.message}
          {state.error.retryAfterSeconds ? ` Try again in ${state.error.retryAfterSeconds} s.` : ""}
        </p>
        <div className="mt-3 flex flex-wrap gap-5">
          {state.error.code !== "CLAIMS_NOT_AVAILABLE" && (
            <button
              type="button"
              onClick={() => setAttempt((a) => a + 1)}
              className="font-bold text-[#C2540A] underline decoration-dotted underline-offset-4 hover:text-[#2b2418]"
            >
              ↻ Try again
            </button>
          )}
          <button
            type="button"
            onClick={showPages}
            className="font-bold text-[#4a3f2c] underline decoration-dotted underline-offset-4 hover:text-[#2b2418]"
          >
            View the original pages instead
          </button>
        </div>
        {pagesOpen && (
          <div ref={pagesRef} className="scroll-mt-28">
            <OriginalPages version={version} />
          </div>
        )}
      </div>
    );
  }

  const { doc } = state;
  const set = doc.set;
  const english = set.lang === "EN";
  const independent = set.claims.filter((c) => c.independent);
  const shown = onlyIndependent ? independent : set.claims;
  const anchor = (n: number) => `claim-${doc.publicationNumber}-${n}`;

  const jumpTo = (n: number) => {
    setOnlyIndependent(false);
    window.setTimeout(() => {
      const el = document.getElementById(anchor(n));
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.classList.add("pit-claim-flash");
      window.setTimeout(() => el?.classList.remove("pit-claim-flash"), 1600);
    }, 30);
  };

  const copy = async () => {
    const text = `${doc.publicationNumber} — claims\n\n${set.claims.map((c) => `${c.number}. ${plainText(c.text, set.images)}`).join("\n\n")}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard not available */
    }
  };

  return (
    <div className="pit-rise mt-6">
      {!english && (
        <p className="font-type mb-4 text-[13px] text-[#4a3f2c]">
          <span className="font-bold text-[#C2540A]">NOTE. </span>
          The EPO publishes no English text of these claims. Shown in {LANG_NAME[set.lang] ?? set.lang}, the language of the publication.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-[#2b2418]/25 pb-3">
        <p className="text-[12.5px] text-[#7a6a4f]">
          <span className="font-type mr-2 rounded-[3px] border border-[#2b2418] bg-[#2b2418] px-2 py-0.5 text-[12px] font-bold tracking-[0.08em] text-[#fbf8f1]">
            {set.lang}
          </span>
          {set.claims.length} claims · {independent.length} independent
          {set.images.length > 0 && ` · ${set.images.length} ${set.images.length === 1 ? "image" : "images"} in the text`}
        </p>
        <div className="font-type flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]">
          <button
            type="button"
            onClick={() => setOnlyIndependent((x) => !x)}
            aria-pressed={onlyIndependent}
            className="font-bold text-[#C2540A] underline decoration-dotted underline-offset-4 hover:text-[#2b2418]"
          >
            {onlyIndependent ? "Show all claims" : "Independent claims only"}
          </button>
          <button
            type="button"
            onClick={() => (pagesOpen ? setPagesOpen(false) : showPages())}
            aria-expanded={pagesOpen}
            className="text-[#4a3f2c] underline decoration-dotted underline-offset-4 hover:text-[#2b2418]"
          >
            {pagesOpen ? "Hide original pages" : "Original pages"}
          </button>
          <button
            type="button"
            onClick={() => void copy()}
            className="text-[#4a3f2c] underline decoration-dotted underline-offset-4 hover:text-[#2b2418]"
          >
            {copied ? "Copied ✓" : "Copy text"}
          </button>
        </div>
      </div>

      <ol className="divide-y divide-dashed divide-[#2b2418]/20" lang={set.lang.toLowerCase()}>
        {shown.map((c) => (
          <li
            key={c.number}
            id={anchor(c.number)}
            className={`grid scroll-mt-28 grid-cols-[34px_1fr] gap-x-3 py-5 transition-colors sm:grid-cols-[52px_1fr] sm:gap-x-5 ${
              c.independent ? "relative before:absolute before:top-5 before:bottom-5 before:-left-3 before:w-[3px] before:bg-[#C2540A] sm:before:-left-5" : ""
            }`}
          >
            <span
              className={`font-type text-right tabular ${c.independent ? "text-[22px] font-bold text-[#1f1a10]" : "text-[17px] text-[#7a6a4f]"}`}
            >
              {c.number}.
            </span>
            <div className="min-w-0">
              <p className="mb-2 text-[10.5px] font-semibold tracking-[0.16em] uppercase">
                {c.independent ? (
                  <span className="text-[#C2540A]">Independent claim</span>
                ) : (
                  <span className="text-[#8a7a5e]">
                    Refers to {c.refersTo.length > 1 ? "claims" : "claim"}{" "}
                    {c.refersTo.map((r, i) => (
                      <span key={r}>
                        {i > 0 && ", "}
                        <button
                          type="button"
                          onClick={() => jumpTo(r)}
                          className="font-type text-[12px] font-bold tracking-normal text-[#4a3f2c] underline decoration-dotted underline-offset-2 hover:text-[#C2540A]"
                        >
                          {r}
                        </button>
                      </span>
                    ))}
                  </span>
                )}
              </p>
              <p
                className={`font-type break-words whitespace-pre-line ${
                  c.independent ? "text-[15.5px] leading-[1.75] text-[#1f1a10]" : "text-[14.5px] leading-[1.7] text-[#2b2418]"
                }`}
              >
                <ClaimBody text={c.text} images={set.images} onShowImage={showPages} />
              </p>
            </div>
          </li>
        ))}
      </ol>

      {pagesOpen && (
        <div ref={pagesRef} className="scroll-mt-28">
          <OriginalPages version={version} />
        </div>
      )}

      <div className="font-type mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[#2b2418]/25 pt-4 text-[12.5px] text-[#7a6a4f]">
        <span>
          {doc.publicationNumber} · {LANG_NAME[set.lang] ?? set.lang} · retrieved {formatDateTime(doc.retrievedAt)}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="font-bold text-[#4a3f2c] underline decoration-dotted underline-offset-4 hover:text-[#2b2418]"
        >
          ▲ Close the claims
        </button>
      </div>
    </div>
  );
}

type PagesState =
  | { phase: "loading" }
  | { phase: "ready"; pages: DocumentPages | null }
  | { phase: "error"; message: string };

const pagesLoaded = new Map<string, DocumentPages | null>();

/** The claims pages of the original publication (OPS page images), one page at a time. */
function OriginalPages({ version }: { version: ClaimVersion }) {
  const number = version.number.replace(/[AB]\d$/, "");
  const [state, setState] = useState<PagesState>(() =>
    pagesLoaded.has(version.number) ? { phase: "ready", pages: pagesLoaded.get(version.number) ?? null } : { phase: "loading" },
  );
  const [page, setPage] = useState<number | null>(null);
  const [imgResult, setImgResult] = useState<{ page: number; ok: boolean } | null>(null);

  useEffect(() => {
    if (pagesLoaded.has(version.number)) return;
    const ctrl = new AbortController();
    fetch(`/api/claims/pages?number=${encodeURIComponent(number)}&kind=${version.kind}`, { signal: ctrl.signal })
      .then(async (res) => {
        window.dispatchEvent(new Event(OPS_ACTIVITY_EVENT));
        const body = (await res.json()) as { ok: boolean; data?: DocumentPages | null; error?: ApiErrorBody };
        if (body.ok) {
          pagesLoaded.set(version.number, body.data ?? null);
          setState({ phase: "ready", pages: body.data ?? null });
        } else setState({ phase: "error", message: body.error?.message ?? "The original pages could not be retrieved." });
      })
      .catch((e: Error) => {
        if (e.name !== "AbortError") setState({ phase: "error", message: "The original pages could not be retrieved." });
      });
    return () => ctrl.abort();
  }, [number, version.kind, version.number]);

  const pages = state.phase === "ready" ? state.pages : null;
  const from = pages?.claims?.from ?? 1;
  const to = pages?.claims?.to ?? pages?.totalPages ?? 1;
  const current = page ?? from;

  const imgState = imgResult?.page !== current ? "loading" : imgResult.ok ? "ok" : "error";

  let content: React.ReactNode;
  if (state.phase === "loading") {
    content = <p className="animate-pulse text-[13.5px] text-[#7a6a4f]">Retrieving the page index of {spacedNumber(version.number)}…</p>;
  } else if (state.phase === "error") {
    content = <p className="text-[13.5px] text-[#4a3f2c]">{state.message}</p>;
  } else if (!pages) {
    content = <p className="text-[13.5px] text-[#4a3f2c]">The EPO has no page images of {spacedNumber(version.number)}.</p>;
  } else {
    const src = (fmt: "png" | "pdf") =>
      `/api/claims/page?number=${encodeURIComponent(number)}&kind=${version.kind}&page=${current}${fmt === "pdf" ? "&format=pdf" : ""}`;
    content = (
      <>
        <div className="flex flex-wrap items-center justify-between gap-3 text-[13px] text-[#4a3f2c]">
          <span>
            {pages.claims ? `Claims: pages ${from}–${to} of ${pages.totalPages}` : `Pages 1–${pages.totalPages}`}
            {version.kind.startsWith("B") ? " · all three languages" : ""}
          </span>
          <span className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage(Math.max(from, current - 1))}
              disabled={current <= from}
              aria-label="Previous page"
              className="rounded-[3px] border border-[#2b2418]/30 px-2.5 py-1 font-bold disabled:opacity-30 enabled:hover:border-[#2b2418]"
            >
              ◀
            </button>
            <span className="min-w-[92px] text-center tabular">
              Page {current} / {pages.totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage(Math.min(to, current + 1))}
              disabled={current >= to}
              aria-label="Next page"
              className="rounded-[3px] border border-[#2b2418]/30 px-2.5 py-1 font-bold disabled:opacity-30 enabled:hover:border-[#2b2418]"
            >
              ▶
            </button>
            <a
              href={src("pdf")}
              target="_blank"
              rel="noopener noreferrer"
              className="ml-2 underline decoration-dotted underline-offset-4 hover:text-[#2b2418]"
            >
              PDF ↗
            </a>
          </span>
        </div>
        <div className="relative mx-auto mt-4 aspect-[210/297] w-full max-w-[640px] overflow-hidden rounded-[2px] bg-white shadow-[0_1px_2px_rgba(60,40,10,0.15),0_8px_24px_-8px_rgba(60,40,10,0.25)]">
          {imgState !== "ok" && (
            <p className="absolute inset-0 grid place-items-center px-6 text-center text-[13px] text-[#7a6a4f]">
              {imgState === "loading" ? (
                <span className="animate-pulse">Loading page {current}…</span>
              ) : (
                <span>
                  This page could not be shown as an image.{" "}
                  <a href={src("pdf")} target="_blank" rel="noopener noreferrer" className="font-bold underline decoration-dotted underline-offset-4">
                    Open it as PDF ↗
                  </a>
                </span>
              )}
            </p>
          )}
          {/* eslint-disable-next-line @next/next/no-img-element -- page images come from PIT's own API */}
          <img
            key={current}
            src={src("png")}
            alt={`Page ${current} of ${version.number} (original publication)`}
            onLoad={() => setImgResult({ page: current, ok: true })}
            onError={() => setImgResult({ page: current, ok: false })}
            className={`h-full w-full object-contain transition-opacity duration-300 ${imgState === "ok" ? "opacity-100" : "opacity-0"}`}
          />
        </div>
      </>
    );
  }

  return (
    <section aria-label="Original pages" className="font-type mt-6 rounded-[3px] border border-[#2b2418]/20 bg-[#2b2418]/[0.03] p-4 sm:p-5">
      <h5 className="mb-3 text-[10.5px] font-semibold tracking-[0.2em] text-[#7a6a4f] uppercase">
        Original publication · {spacedNumber(version.number)}
      </h5>
      {content}
    </section>
  );
}
