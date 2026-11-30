import { formatDate } from "@/lib/dates";
import type { Deadline, DeadlineState } from "@/lib/types";

const STATE: Record<DeadlineState, { label: (d: Deadline) => string; color: string }> = {
  upcoming: { label: (d) => `${d.daysRemaining} days remaining`, color: "#1C1C1C" },
  "due-soon": {
    label: (d) => (d.daysRemaining === 0 ? "Due today" : `Due in ${d.daysRemaining} day${d.daysRemaining === 1 ? "" : "s"}`),
    color: "#B8540B",
  },
  ended: { label: (d) => (d.period ? "Expired, no act recorded" : "Expired"), color: "#8A8580" },
  met: { label: (d) => `Complied with on ${formatDate(d.metBy?.date)}`, color: "#256B42" },
  late: { label: (d) => `Act on ${formatDate(d.metBy?.date)}, after the time limit`, color: "#A12F2F" },
};

export function DeadlinesPanel({
  deadlines,
  compact = false,
  hideFootnote = false,
  narrow = false,
}: {
  deadlines: Deadline[];
  compact?: boolean;
  hideFootnote?: boolean;
  /** Single-column layout for side panels. */
  narrow?: boolean;
}) {
  if (deadlines.length === 0) {
    return (
      <p className="text-[14px] text-stone-500">
        Enter the date of the mention of grant and the procedural dates to calculate the time limits.
      </p>
    );
  }
  return (
    <div>
      <ol className="divide-y divide-line border-y border-line">
        {deadlines.map((d) => {
          const s = STATE[d.state];
          const urgent = d.state === "due-soon" || d.state === "late";
          return (
            <li key={d.id} className={`grid gap-x-6 gap-y-1 py-3.5 ${narrow ? "" : "sm:grid-cols-[120px_minmax(0,1fr)_auto]"}`}>
              <span className={`text-[17px] font-semibold tabular ${urgent ? "" : "text-navy"}`} style={urgent ? { color: s.color } : undefined}>
                {formatDate(d.dueDate)}
              </span>
              <div className="min-w-0">
                <p className="text-[15px] text-stone-900">{d.label}</p>
                <p className="mt-1 text-[12.5px] text-stone-500">
                  <span className="font-mono text-[12px] text-ink/80">{d.legalBasis}</span>
                  {d.period ? `, ${d.period} from ${d.trigger.label.toLowerCase()} (${formatDate(d.trigger.date)})` : `, ${d.trigger.label.toLowerCase()}`}
                  {d.extended ? `. Extended from ${formatDate(d.rawDate)} (weekend, Rule 134(1) EPC)` : ""}
                </p>
                {!compact && d.startBasis && <p className="mt-0.5 text-[12px] text-stone-400">{d.startBasis}</p>}
                {!compact && d.note && <p className="mt-0.5 text-[12px] text-stone-400">{d.note}</p>}
              </div>
              <span className={`text-[13px] font-medium ${narrow ? "" : "sm:text-right"}`} style={{ color: s.color }}>
                {s.label(d)}
              </span>
            </li>
          );
        })}
      </ol>
      {!hideFootnote && !narrow && (
        <p className="mt-4 text-[12.5px] leading-relaxed text-stone-500">
          Calculated by PIT from the dates entered. Weekends are taken into account (Rule 134(1) EPC); EPO closing days are
          not. Please check each time limit against the official communication.
        </p>
      )}
    </div>
  );
}
