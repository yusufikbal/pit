"use client";

import { inPage, pageUrl } from "./links";
import { useEffect, useState } from "react";
import { HISTORY_EVENT, loadHistory, migrateLegacyDraft, removeHistory, type HistoryEntry, type HistorySource } from "@/lib/history";
import { statusColor } from "./LegalStatus";

const SOURCE: Record<HistorySource, { label: string; title: string }> = {
  live: { label: "Patent Search", title: "Patent number searched in PIT Patent Search" },
  drug: { label: "Drug Search", title: "Medicine opened in PIT Drug Search" },
  demo: { label: "Demo", title: "Demo data" },
  manual: { label: "PIT Manual", title: "Entered manually" },
};

function relative(iso: string) {
  const d = new Date(iso);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} h ago`;
  return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`;
}

export function useHistory() {
  const [items, setItems] = useState<HistoryEntry[]>([]);
  useEffect(() => {
    migrateLegacyDraft();
    const update = () => setItems(loadHistory());
    update();
    window.addEventListener(HISTORY_EVENT, update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener(HISTORY_EVENT, update);
      window.removeEventListener("storage", update);
    };
  }, []);
  return items;
}

export function HistoryList({
  onOpen,
  filter,
  limit = 8,
  title = "Recently viewed",
}: {
  onOpen: (entry: HistoryEntry) => void;
  filter?: HistorySource[];
  limit?: number;
  title?: string;
}) {
  const all = useHistory();
  const [expanded, setExpanded] = useState(false);
  const items = all.filter((e) => e.source !== "demo" && (!filter || filter.includes(e.source)));
  if (items.length === 0) return null;
  const shown = expanded ? items : items.slice(0, limit);

  return (
    <section aria-label={title} className="w-full">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-[13px] font-medium tracking-[0.02em] text-mute">{title}</h2>
        {items.length > limit && (
          <button type="button" onClick={() => setExpanded((x) => !x)} className="text-[12.5px] text-stone-500 hover:text-navy">
            {expanded ? "Show fewer" : `Show all ${items.length}`}
          </button>
        )}
      </div>
      <ul className="divide-y divide-line border-y border-line">
        {shown.map((e) => {
          const s = SOURCE[e.source];
          const c = e.statusCode ? statusColor(e.statusCode) : null;
          return (
            <li key={e.key} className="group flex items-center">
              <a
                href={e.source === "manual" ? "/?manual=1" : e.source === "drug" ? pageUrl.drug(e.number) : pageUrl.patent(e.number)}
                onClick={inPage(() => onOpen(e))}
                className="flex min-w-0 flex-1 items-baseline gap-4 py-2.5 text-left hover:bg-[#FAF9F7] focus-visible:outline-2 focus-visible:outline-navy"
              >
                <span className="w-[118px] shrink-0 text-[14.5px] font-medium text-ink tabular">{e.number}</span>
                <span className="hidden min-w-0 flex-1 truncate text-[13px] text-stone-600 sm:block">{e.title ?? ""}</span>
                {e.statusLabel && c && (
                  <span className="hidden shrink-0 text-[12.5px] md:inline" style={{ color: c.text }}>
                    {e.statusLabel}
                  </span>
                )}
                <span title={s.title} className="w-[64px] shrink-0 text-right text-[11.5px] text-stone-400">
                  {s.label}
                </span>
                <span className="w-[70px] shrink-0 text-right text-[11.5px] text-stone-400 tabular">{relative(e.savedAt)}</span>
              </a>
              <button
                type="button"
                onClick={() => removeHistory(e.key)}
                aria-label={`Remove ${e.number} from the list`}
                className="ml-2 px-1 text-[16px] leading-none text-stone-300 opacity-0 transition-opacity group-hover:opacity-100 hover:text-[#A12F2F] focus-visible:opacity-100"
              >
                ×
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
