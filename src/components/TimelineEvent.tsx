import { formatDate } from "@/lib/dates";
import { TONE } from "@/lib/timeline/theme";
import type { TimelineEvent as TEvent } from "@/lib/types";
import { SourceLink } from "./SourceLink";

/** Detail card for a timeline event (shown on hover/focus/click). */
export function TimelineEventDetail({
  event,
  pinned,
  onClose,
}: {
  event: TEvent;
  pinned: boolean;
  onClose: () => void;
}) {
  const tone = TONE[event.tone];
  return (
    <div className="w-[300px] rounded-md border border-slate-300 bg-white p-4 text-left shadow-[0_6px_20px_rgba(16,34,56,0.10)]">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[10.5px] font-semibold tracking-[0.1em] uppercase" style={{ color: tone.text }}>
          {event.phase === "appeal" ? `Appeal${event.group ? ` ${event.group}` : ""}` : event.phase === "opposition" ? "Opposition" : event.phase === "grant" ? "Grant" : "Procedure"}
        </p>
        {pinned && (
          <button type="button" onClick={onClose} aria-label="Close details" className="-m-1 rounded p-1 text-slate-400 hover:text-navy">
            <span aria-hidden className="text-[16px] leading-none">×</span>
          </button>
        )}
      </div>
      <p className="mt-1 font-serif text-[16px] font-semibold leading-snug text-slate-900">{event.title}</p>
      <p className="mt-1 text-[12.5px] text-slate-600 tabular">
        {formatDate(event.date)} <span className="text-slate-400">· {event.dateKind}</span>
      </p>
      {event.scheduled && <p className="mt-1 text-[12px] font-medium text-slate-600">Scheduled; has not yet taken place.</p>}
      {event.party && <p className="mt-2 text-[12.5px] text-slate-700">{event.party}</p>}
      {event.description && (
        <p className="mt-2 max-h-40 overflow-y-auto whitespace-pre-line text-[12.5px] leading-relaxed text-slate-600">{event.description}</p>
      )}
      <div className="mt-2.5 border-t border-line pt-2 text-[11.5px] text-slate-500">
        <p>{event.provenance === "pit-derived" ? "Calculated by PIT" : event.source?.recordId === "manual" ? "Manual entry" : "European Patent Register"}</p>
        {event.source && (
          <p className="mt-0.5">
            <SourceLink href={event.source.url}>{event.source.label.replace("European Patent Register: ", "Register: ")}</SourceLink>
          </p>
        )}
      </div>
    </div>
  );
}
