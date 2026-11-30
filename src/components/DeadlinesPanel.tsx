import { AlertTriangle, CheckCircle2, Clock, MinusCircle } from "lucide-react";
import { formatDate } from "@/lib/dates";
import type { Deadline, DeadlineState } from "@/lib/types";

const STATE: Record<
  DeadlineState,
  {
    label: (d: Deadline) => string;
    color: string;
    bg: string;
    Icon: typeof Clock;
  }
> = {
  upcoming: {
    label: (d) => `${d.daysRemaining} days left`,
    color: "#2F5F9E",
    bg: "#F3F7FC",
    Icon: Clock,
  },
  "due-soon": {
    label: (d) =>
      d.daysRemaining === 0
        ? "Due today"
        : `Due in ${d.daysRemaining} day${d.daysRemaining === 1 ? "" : "s"}`,
    color: "#8A5A16",
    bg: "#FCF4E6",
    Icon: AlertTriangle,
  },
  ended: {
    label: (d) => (d.period ? "Expired — no act entered" : "Expired"),
    color: "#64748B",
    bg: "#F1F5F9",
    Icon: MinusCircle,
  },
  met: {
    label: (d) => `Met · ${formatDate(d.metBy?.date)}`,
    color: "#256B42",
    bg: "#F3FAF5",
    Icon: CheckCircle2,
  },
  late: {
    label: (d) => `After time limit · ${formatDate(d.metBy?.date)}`,
    color: "#A12F2F",
    bg: "#FDF4F4",
    Icon: AlertTriangle,
  },
};

export function DeadlinesPanel({
  deadlines,
  compact = false,
  hideFootnote = false,
}: {
  deadlines: Deadline[];
  compact?: boolean;
  hideFootnote?: boolean;
}) {
  if (deadlines.length === 0) {
    return (
      <p className="text-[13px] text-slate-500">
        Enter the date of the mention of grant and the procedural dates to
        calculate time limits.
      </p>
    );
  }
  const open = deadlines.filter(
    (d) => d.state === "upcoming" || d.state === "due-soon",
  );
  return (
    <div>
      {!compact && open.length > 0 && (
        <p className="mb-3 text-[13px] text-slate-600">
          Next:{" "}
          <strong className="font-semibold text-navy">{open[0].label}</strong>{" "}
          on{" "}
          <span className="tabular font-semibold text-navy">
            {formatDate(open[0].dueDate)}
          </span>
        </p>
      )}
      <ol className="divide-y divide-line">
        {deadlines.map((d) => {
          const s = STATE[d.state];
          return (
            <li key={d.id} className="py-3 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <span className="text-[16px] font-bold text-navy tabular">
                  {formatDate(d.dueDate)}
                </span>
                <span
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11.5px] font-medium"
                  style={{ color: s.color, background: s.bg }}
                >
                  <s.Icon className="size-3" aria-hidden />
                  {s.label(d)}
                </span>
              </div>
              <p className="mt-0.5 text-[14px] font-semibold text-slate-900">
                {d.label}
              </p>
              <p className="mt-0.5 text-[12px] text-slate-500">
                {d.legalBasis}
                {d.period
                  ? ` · ${d.period} from ${d.trigger.label.toLowerCase()} (${formatDate(d.trigger.date)})`
                  : ` · ${d.trigger.label}`}
              </p>
              {!compact && d.startBasis && (
                <p className="mt-0.5 text-[11.5px] text-slate-400">
                  {d.startBasis}
                </p>
              )}
              {d.extended && (
                <p className="mt-0.5 text-[11.5px] text-slate-500">
                  Falls on a weekend ({formatDate(d.rawDate)}); extended under
                  Rule 134(1) EPC.
                </p>
              )}
              {!compact && d.note && (
                <p className="mt-0.5 text-[11.5px] text-slate-400">{d.note}</p>
              )}
            </li>
          );
        })}
      </ol>
      {!hideFootnote && (
        <p className="mt-4 border-t border-line pt-3 text-[11.5px] leading-relaxed text-slate-400">
          Calculated by PIT from the dates entered. Weekends are taken into
          account (Rule 134(1) EPC); EPO closing days (public holidays) are not
          — check the Official Journal. Verify every time limit against the
          official communication before relying on it.
        </p>
      )}
    </div>
  );
}
