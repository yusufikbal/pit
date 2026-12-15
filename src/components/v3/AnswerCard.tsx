"use client";

import { MessageCircleQuestion } from "lucide-react";
import { formatDate } from "@/lib/dates";
import type { EntryRow, Fact } from "@/lib/library/entry";
import type { FocusCell } from "@/lib/library/focus";
import { TARGET_LABEL, type Intent, type Target } from "@/lib/search/router";

export interface AdvisorQuestion {
  text: string;
  intents: Intent[];
  targets: Target[];
}

const INTENT_LABEL: Record<Intent, string> = {
  expiry: "Worst case (generic entry)",
  molecule: "Molecule patent",
  spc: "SPC / extension",
  product: "Product on market",
  dataProtection: "Data protection",
  restrictive: "Restrictive patents",
};

const show = (d: string) => (/^\d{4}$/.test(d) ? d : formatDate(d));

function factText(f: Fact, today: string): { main: string; why: string } {
  if (f.state === "date" && f.date) {
    const past = (/^\d{4}$/.test(f.date) ? `${f.date}-12-31` : f.date) < today;
    return { main: past ? `Ended ${show(f.date)}` : `Until ${show(f.date)}`, why: f.source };
  }
  if (f.state === "ended") return { main: "Ended", why: f.source };
  if (f.state === "none") return { main: "None on record", why: f.source };
  return { main: "Not determined", why: f.source };
}


function answer(intent: Intent, row: EntryRow, focus: { extension: FocusCell; product: FocusCell } | undefined, today: string): { main: string; why: string; extra?: string } {
  switch (intent) {
    case "expiry": {
      const w = row.worstCase;
      if (!w.date) return { main: "Generic entry possible now", why: "Nothing found that would still block a generic (molecule patent, regulatory protection and every restrictive patent checked)." };
      const confirmed = row.worst.date && !row.worst.unknown && row.worst.date !== w.date ? `Counting confirmed rights only: ${show(row.worst.date)}.` : undefined;
      return { main: `Not before ${show(w.date)}`, why: `Worst case · longest-running right: ${w.by}`, extra: confirmed };
    }
    case "molecule":
      return factText(row.molecule, today);
    case "dataProtection": {
      const dp = factText(row.dataProtection, today);
      return row.marketProtection ? { ...dp, extra: `Market protection: ${factText(row.marketProtection, today).main}` } : dp;
    }
    case "spc":
      return focus ? { main: focus.extension.main + (focus.extension.sub ? ` (${focus.extension.sub})` : ""), why: focus.extension.detail.map(([k, v]) => `${k}: ${v}`).join(" · ") } : { main: "—", why: "" };
    case "product":
      return focus ? { main: focus.product.main + (focus.product.sub ? ` (${focus.product.sub})` : ""), why: focus.product.detail.map(([k, v]) => `${k}: ${v}`).join(" · ") } : { main: "—", why: "" };
    case "restrictive":
      return {
        main: row.blockers.length ? `${row.blockers.length} could block a generic` : "None",
        why: row.blockers.slice(0, 4).map((b) => `${b.id} (${b.what || "patent"}, ${show(b.end)})`).join(" · "),
      };
  }
}

/**
 * PIT Advisor: the question answered from the same rows as the overview (no separate logic, no
 * guess): one line per asked country and topic, with the reason behind each value.
 */
export function AnswerCard({
  question,
  rows,
  focus,
  today,
  loading,
  moleculeLabel,
}: {
  question: AdvisorQuestion;
  rows: EntryRow[];
  focus: Record<string, { extension: FocusCell; product: FocusCell }>;
  today: string;
  loading: boolean;
  moleculeLabel: string;
}) {
  const asked = rows.filter((r) => question.targets.includes((r.key.startsWith("LA-") ? "LA" : r.key) as Target));
  const missingLa = question.targets.includes("LA") && !rows.some((r) => r.key.startsWith("LA-"));
  // "When does it end?" is answered with the date and the two rights behind it.
  const intents: Intent[] = question.intents.includes("expiry")
    ? [...new Set<Intent>(["expiry", "molecule", "dataProtection", ...question.intents])]
    : question.intents;
  return (
    <section aria-label="Answer" className="rounded-[10px] border-2 border-orange/40 bg-[#FFF8F2] p-5">
      <p className="flex items-center gap-1.5 text-[12px] font-semibold tracking-[0.08em] text-orange-text uppercase">
        <MessageCircleQuestion className="size-4" aria-hidden />
        PIT Advisor
      </p>
      <h2 className="mt-1 text-[18px] font-semibold text-ink">“{question.text}”</h2>
      {loading && <p className="mt-2 animate-pulse text-[13px] text-mute">Sources still loading — the answer may change.</p>}
      <div className="mt-4 space-y-4">
        {asked.map((row) => (
          <div key={row.key}>
            <h3 className="text-[14px] font-semibold text-ink">{row.label}</h3>
            <dl className="mt-1 space-y-1.5">
              {intents.map((i) => {
                const a = answer(i, row, focus[row.key], today);
                return (
                  <div key={i} className="grid gap-x-4 sm:grid-cols-[200px_1fr]">
                    <dt className="text-[13px] text-mute">{i === "molecule" ? moleculeLabel[0].toUpperCase() + moleculeLabel.slice(1) : INTENT_LABEL[i]}</dt>
                    <dd className="min-w-0">
                      <span className="text-[17px] font-semibold text-ink tabular">{a.main}</span>
                      {a.why && <span className="block text-[12.5px] text-mute">{a.why}</span>}
                      {a.extra && <span className="block text-[12.5px] text-mute">{a.extra}</span>}
                      {i === "expiry" && row.blockers.length > 0 && (
                        <div className="mt-1 text-[12.5px] text-mute">
                          Patents that could block a generic:
                          <ul className="list-disc pl-5">
                            {row.blockers.map((b, n) => (
                              <li key={`${b.id}-${n}`}>
                                <span className="text-ink">{b.id}</span> · {b.what || "patent"} · {show(b.end)} — {b.note}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </div>
        ))}
        {missingLa && (
          <p className="text-[13px] text-mute">
            {TARGET_LABEL.LA}: {loading ? "patent families still loading." : "no member of these patent families found in the EPO data (national registers not searched). See Future risks for open filing routes."}
          </p>
        )}
      </div>
      <p className="mt-4 text-[12px] text-mute">Answer drawn from the drug library and the official sources below; open the overview for the evidence behind each value.</p>
    </section>
  );
}
