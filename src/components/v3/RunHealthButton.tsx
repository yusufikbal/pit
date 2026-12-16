"use client";

import { useState } from "react";

/** Runs every source check now and reloads the page with the new snapshot. */
export function RunHealthButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="flex items-center gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            const res = await fetch("/api/admin/source-health", { method: "POST" });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            window.location.reload();
          } catch (e) {
            setError((e as Error).message);
            setBusy(false);
          }
        }}
        className="rounded-[8px] border-2 border-orange px-3.5 py-1.5 text-[14px] font-semibold text-orange-text hover:bg-orange hover:text-white disabled:opacity-50"
      >
        {busy ? "Checking every source…" : "Check sources now"}
      </button>
      {error && <span className="text-[12.5px] text-[#A12F2F]">{error}</span>}
    </span>
  );
}
