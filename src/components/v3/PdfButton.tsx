"use client";

import { FileDown } from "lucide-react";
import { useState } from "react";
import { downloadReport, type Report } from "@/lib/pdf/report";

/** "Download PDF": builds the report from the data on the page and saves it as a PDF file. */
export function PdfButton({ build, disabled = false }: { build: () => Report; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={disabled || busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await downloadReport(build());
          } catch (e) {
            setError("The PDF could not be created.");
            console.error("[PIT] PDF", e);
          } finally {
            setBusy(false);
          }
        }}
        className="inline-flex items-center gap-1.5 rounded-[8px] border-2 border-orange px-3.5 py-1.5 text-[14px] font-semibold text-orange-text transition-colors hover:bg-orange hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
      >
        <FileDown className="size-4" aria-hidden />
        {busy ? "Creating PDF…" : "Download PDF"}
      </button>
      {error && <span className="text-[12.5px] text-[#A12F2F]">{error}</span>}
    </span>
  );
}
