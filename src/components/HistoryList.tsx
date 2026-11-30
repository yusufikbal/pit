"use client";

import { FlaskConical, Globe, PencilLine, X } from "lucide-react";
import { useEffect, useState } from "react";
import { HISTORY_EVENT, loadHistory, migrateLegacyDraft, removeHistory, type HistoryEntry, type HistorySource } from "@/lib/history";
import { statusColor } from "./LegalStatus";

const SOURCE: Record<HistorySource, { label: string; Icon: typeof Globe; title: string }> = {
  live: { label: "Live", Icon: Globe, title: "Retrieved from the European Patent Register (Live mode)" },
  demo: { label: "Demo", Icon: FlaskConical, title: "Demo data" },
  manual: { label: "Manual", Icon: PencilLine, title: "Entered manually" },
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
  title = "Recent",
}: {
  onOpen: (entry: HistoryEntry) => void;
  filter?: HistorySource[];
  limit?: number;
  title?: string;
}) {
  const all = useHistory();
  const [expanded, setExpanded] = useState(false);
  const items = all.filter((e) => !filter || filter.includes(e.source));
  if (items.length === 0) return null;
  const shown = expanded ? items : items.slice(0, limit);

  return (
    <section aria-label={title} className="w-full">
      <div className="mb-1.5 flex items-baseline justify-between px-1">
        <h2 className="text-[11px] font-semibold tracking-[0.12em] text-slate-400 uppercase">{title}</h2>
        {items.length > limit && (
          <button type="button" onClick={() => setExpanded((x) => !x)} className="text-[12px] text-slate-400 hover:text-navy">
            {expanded ? "Show less" : `Show all ${items.length}`}
          </button>
        )}
      </div>
      <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-white">
        {shown.map((e) => {
          const s = SOURCE[e.source];
          const c = e.statusCode ? statusColor(e.statusCode) : null;
          return (
            <li key={e.key} className="group flex items-center gap-1">
              <button
                type="button"
                onClick={() => onOpen(e)}
                className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2 text-left hover:bg-[#F8FAFC] focus-visible:outline-2 focus-visible:outline-brand-blue"
              >
                <span
                  title={s.title}
                  className="inline-flex w-[66px] shrink-0 items-center gap-1 text-[11px] font-medium text-slate-500"
                >
                  <s.Icon className="size-3" aria-hidden />
                  {s.label}
                </span>
                <span className="w-[112px] shrink-0 truncate text-[13px] font-semibold text-navy tabular">{e.number}</span>
                <span className="hidden min-w-0 flex-1 truncate text-[12.5px] text-slate-500 sm:block">{e.title ?? ""}</span>
                {e.statusLabel && c && (
                  <span className="hidden shrink-0 items-center gap-1.5 text-[12px] md:inline-flex" style={{ color: c.text }}>
                    <span className="size-1.5 rounded-full" style={{ background: c.dot }} aria-hidden />
                    {e.statusLabel}
                  </span>
                )}
                <span className="ml-auto shrink-0 pl-2 text-[11.5px] text-slate-400 sm:ml-0">{relative(e.savedAt)}</span>
              </button>
              <button
                type="button"
                onClick={() => removeHistory(e.key)}
                aria-label={`Remove ${e.number} from the list`}
                className="mr-1.5 rounded p-1 text-slate-300 opacity-0 transition-opacity group-hover:opacity-100 hover:text-[#A12F2F] focus-visible:opacity-100"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
