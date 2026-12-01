"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  deleteManualCase,
  historyKey,
  loadManualCase,
  manualCaseKey,
  recordHistory,
  removeHistory,
  saveManualCase,
  type HistoryEntry,
} from "@/lib/history";
import { buildManualResult } from "@/lib/manual/buildManualResult";
import {
  emptyAppeal,
  emptyCase,
  emptyCustomLimit,
  emptyOdRound,
  emptyOpposition,
  newId,
  type AppellantRole,
  type BoardOutcome,
  type ManualCase,
  type OdOutcome,
} from "@/lib/manual/model";
import { CheckInput, DateInput, SelectInput, TextInput } from "./DateInput";
import { DataQualityNotice, ResultFooter } from "./DataNotices";
import { DeadlinesPanel } from "./DeadlinesPanel";
import { HistoryList } from "./HistoryList";
import { HorizontalTimeline } from "./HorizontalTimeline";
import { LegalStatus } from "./LegalStatus";
import { Section } from "./Section";

const OD_OUTCOMES: { value: OdOutcome; label: string }[] = [
  { value: "", label: "No decision yet" },
  { value: "rejected", label: "Opposition rejected (Art. 101(2))" },
  { value: "maintained-amended", label: "Maintained as amended (Art. 101(3)(a))" },
  { value: "revoked", label: "Patent revoked (Art. 101(2)/(3)(b))" },
];
const BOARD_OUTCOMES: { value: BoardOutcome; label: string }[] = [
  { value: "", label: "Pending" },
  { value: "dismissed", label: "Appeal dismissed" },
  { value: "remitted", label: "Remitted to the Opposition Division" },
  { value: "revoked", label: "Patent revoked by the Board" },
  { value: "maintained-amended", label: "Maintained as amended" },
  { value: "maintained-granted", label: "Maintained as granted" },
  { value: "withdrawn", label: "Appeal withdrawn" },
];
const ROLES: { value: AppellantRole; label: string }[] = [
  { value: "", label: "Not specified" },
  { value: "proprietor", label: "Proprietor" },
  { value: "opponent", label: "Opponent" },
];

function Group({ title, children, onRemove }: { title: string; children: React.ReactNode; onRemove?: () => void }) {
  return (
    <div className="border-l-2 border-stone-200 pl-4">
      <div className="mb-3 flex items-baseline justify-between">
        <p className="text-[13.5px] font-semibold text-stone-800">{title}</p>
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Remove ${title}`}
            className="text-[12.5px] text-stone-400 hover:text-[#A12F2F]"
          >
            Remove
          </button>
        )}
      </div>
      <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
    </div>
  );
}

function AddButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-[13.5px] font-medium text-brand-blue underline decoration-stone-300 underline-offset-4 hover:text-navy"
    >
      + {children}
    </button>
  );
}

export function ManualMode({
  prefill,
  initialCase,
  caseKey: initialKey,
  onBack,
  onOpenEntry,
}: {
  prefill: string;
  initialCase?: ManualCase | null;
  caseKey?: string | null;
  onBack: () => void;
  onOpenEntry: (e: HistoryEntry) => void;
}) {
  const [c, setC] = useState<ManualCase>(() => initialCase ?? emptyCase(prefill));
  const [loaded, setLoaded] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const keyRef = useRef<string | null>(null);
  const fallbackId = useRef(newId("case"));

  useEffect(() => {
    let start: ManualCase | null = initialCase ?? null;
    if (!start && initialKey) start = loadManualCase(initialKey);
    if (!start && prefill) start = loadManualCase(historyKey("manual", prefill));
    const chosen = start ?? emptyCase(prefill);
    setC(chosen);
    keyRef.current = initialKey ?? (start ? manualCaseKey(chosen, fallbackId.current) : null);
    setLoaded(true);
  }, [prefill, initialCase, initialKey]);

  // Keep "days left" current if the page stays open overnight.
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60 * 60 * 1000);
    return () => clearInterval(t);
  }, []);

  const result = useMemo(() => buildManualResult(c, now), [c, now]);

  // Auto-save the case and list it in the history (only once it has content).
  useEffect(() => {
    if (!loaded) return;
    if (!c.publicationNumber.trim() && !c.grantDate.trim()) return;
    const t = setTimeout(() => {
      const key = manualCaseKey(c, fallbackId.current);
      if (keyRef.current && keyRef.current !== key) {
        // The patent number was changed: move the case to its new key.
        deleteManualCase(keyRef.current);
        removeHistory(keyRef.current);
      }
      keyRef.current = key;
      saveManualCase(key, c);
      recordHistory({
        key,
        source: "manual",
        number: result.patent.publicationNumber !== "Manual entry" ? result.patent.publicationNumber : c.publicationNumber || "Untitled case",
        title: c.title.trim() || null,
        statusCode: result.patent.grantDate ? result.status.code : null,
        statusLabel: result.patent.grantDate ? result.status.label : null,
      });
    }, 500);
    return () => clearTimeout(t);
  }, [c, loaded, result]);
  const set = <K extends keyof ManualCase>(k: K, v: ManualCase[K]) => setC((p) => ({ ...p, [k]: v }));
  const update = <K extends "oppositions" | "odRounds" | "appeals" | "customLimits">(
    k: K,
    id: string,
    patch: Partial<ManualCase[K][number]>,
  ) => setC((p) => ({ ...p, [k]: (p[k] as { id: string }[]).map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  const remove = (k: "oppositions" | "odRounds" | "appeals" | "customLimits", id: string) =>
    setC((p) => ({ ...p, [k]: (p[k] as { id: string }[]).filter((x) => x.id !== id) }));

  const hasGrant = !!result.patent.grantDate;

  return (
    <div>
      <section className="relative isolate overflow-hidden bg-ink text-white">
        <div className="pointer-events-none absolute -top-40 -right-40 -z-10 size-[520px] rounded-full bg-orange/20 blur-[120px]" aria-hidden />
        <div className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-8 px-5 pt-14 pb-14 sm:px-8">
          <div className="pit-rise max-w-2xl">
            <p className="flex items-center gap-3 text-[13px] font-medium tracking-[0.08em] text-orange uppercase">
              <span className="h-px w-8 bg-orange" aria-hidden />
              PIT Manual
            </p>
            <h1 className="mt-5 text-[44px] leading-[1.05] font-medium tracking-[-0.02em]">Manual entry</h1>
            <p className="mt-4 text-[15px] leading-relaxed text-white/65">
              Enter the dates from the Register or from the EPO communications. PIT calculates the opposition and appeal
              time limits as you type. Nothing is retrieved from the EPO; cases are stored in this browser only.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => {
                keyRef.current = null;
                fallbackId.current = newId("case");
                setC(emptyCase(""));
              }}
              className="h-10 rounded-[4px] bg-orange px-6 text-[14px] font-medium text-white transition-colors hover:bg-orange-strong"
            >
              New case
            </button>
            <button
              type="button"
              onClick={onBack}
              className="h-10 rounded-[4px] bg-white/10 px-6 text-[14px] font-medium text-white transition-colors hover:bg-white/20"
            >
              Back to search
            </button>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-10 px-5 pt-12 sm:px-8">
      <HistoryList title="Saved manual cases" filter={["manual"]} limit={5} onOpen={onOpenEntry} />

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        {/* ── Form ── */}
        <div className="space-y-5">
          <Section id="manual-patent" title="Patent">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextInput label="Publication number" value={c.publicationNumber} onChange={(v) => set("publicationNumber", v)} placeholder="EP3689365B1" />
              <DateInput
                label="Mention of grant (B1 publication)"
                value={c.grantDate}
                onChange={(v) => set("grantDate", v)}
                required
                hint="Starts the 9-month opposition period"
              />
              <TextInput label="Title of invention" value={c.title} onChange={(v) => set("title", v)} className="sm:col-span-2" />
              <TextInput
                label="Patent proprietor(s)"
                value={c.proprietor}
                onChange={(v) => set("proprietor", v)}
                placeholder="Separate multiple proprietors with ;"
                className="sm:col-span-2"
              />
            </div>
          </Section>

          <Section id="manual-opposition" title="Opposition">
            <div className="space-y-3">
              {c.oppositions.map((o, i) => (
                <Group key={o.id} title={`Opponent ${i + 1}`} onRemove={() => remove("oppositions", o.id)}>
                  <TextInput label="Opponent" value={o.opponent} onChange={(v) => update("oppositions", o.id, { opponent: v })} />
                  <TextInput label="Representative" value={o.representative} onChange={(v) => update("oppositions", o.id, { representative: v })} />
                  <DateInput label="Date of opposition" value={o.filingDate} onChange={(v) => update("oppositions", o.id, { filingDate: v })} />
                </Group>
              ))}
              <AddButton onClick={() => set("oppositions", [...c.oppositions, emptyOpposition()])}>Add opponent</AddButton>
            </div>

            <div className="mt-6 space-y-3">
              <p className="text-[12.5px] font-semibold text-stone-700">Opposition Division proceedings</p>
              {c.odRounds.map((r, i) => (
                <Group
                  key={r.id}
                  title={c.odRounds.length > 1 ? `Opposition Division, round ${i + 1}` : "Opposition Division"}
                  onRemove={() => remove("odRounds", r.id)}
                >
                  <DateInput label="Summons dispatched" value={r.summonsDispatchDate} onChange={(v) => update("odRounds", r.id, { summonsDispatchDate: v })} />
                  <DateInput
                    label="Final date for submissions"
                    value={r.rule116Date}
                    onChange={(v) => update("odRounds", r.id, { rule116Date: v })}
                    hint="Rule 116(1), as set in the summons"
                  />
                  <DateInput label="Oral proceedings (hearing)" value={r.hearingDate} onChange={(v) => update("odRounds", r.id, { hearingDate: v })} />
                  <CheckInput label="Hearing has taken place" checked={r.hearingHeld} onChange={(v) => update("odRounds", r.id, { hearingHeld: v })} />
                  <SelectInput label="Decision" value={r.outcome} onChange={(v) => update("odRounds", r.id, { outcome: v })} options={OD_OUTCOMES} />
                  <DateInput
                    label="Date of the written decision"
                    value={r.decisionDate}
                    onChange={(v) => update("odRounds", r.id, { decisionDate: v })}
                    hint="Date the decision bears (dispatch)"
                  />
                  <DateInput
                    label="Actual notification (optional)"
                    value={r.notificationDate}
                    onChange={(v) => update("odRounds", r.id, { notificationDate: v })}
                    hint="Overrides the deemed notification date"
                  />
                  {r.outcome === "maintained-amended" && (
                    <DateInput
                      label="Rule 82(2) communication"
                      value={r.rule82Date}
                      onChange={(v) => update("odRounds", r.id, { rule82Date: v })}
                      hint="Publishing fee and translations"
                    />
                  )}
                </Group>
              ))}
              <AddButton onClick={() => set("odRounds", [...c.odRounds, emptyOdRound()])}>
                {c.odRounds.length ? "Add further round (e.g. after remittal)" : "Add Opposition Division proceedings"}
              </AddButton>
            </div>
          </Section>

          <Section id="manual-appeal" title="Appeal">
            <div className="space-y-3">
              {c.appeals.map((a, i) => (
                <Group key={a.id} title={a.caseNumber.trim() || `Appeal ${i + 1}`} onRemove={() => remove("appeals", a.id)}>
                  <TextInput label="Case number" value={a.caseNumber} onChange={(v) => update("appeals", a.id, { caseNumber: v })} placeholder="T 1234/25" />
                  <SelectInput label="Appellant" value={a.appellantRole} onChange={(v) => update("appeals", a.id, { appellantRole: v })} options={ROLES} />
                  <TextInput label="Appellant name (optional)" value={a.appellantName} onChange={(v) => update("appeals", a.id, { appellantName: v })} />
                  <DateInput label="Notice of appeal filed" value={a.noticeDate} onChange={(v) => update("appeals", a.id, { noticeDate: v })} />
                  <DateInput label="Statement of grounds filed" value={a.groundsDate} onChange={(v) => update("appeals", a.id, { groundsDate: v })} />
                  <DateInput
                    label="Grounds notified to respondent"
                    value={a.groundsNotifiedDate}
                    onChange={(v) => update("appeals", a.id, { groundsNotifiedDate: v })}
                    hint="Starts the 4-month reply period"
                  />
                  <DateInput label="Board summons dispatched" value={a.summonsDispatchDate} onChange={(v) => update("appeals", a.id, { summonsDispatchDate: v })} />
                  <DateInput label="Oral proceedings (hearing)" value={a.hearingDate} onChange={(v) => update("appeals", a.id, { hearingDate: v })} />
                  <CheckInput label="Hearing has taken place" checked={a.hearingHeld} onChange={(v) => update("appeals", a.id, { hearingHeld: v })} />
                  <SelectInput label="Outcome" value={a.outcome} onChange={(v) => update("appeals", a.id, { outcome: v })} options={BOARD_OUTCOMES} />
                  <DateInput
                    label={a.outcome === "withdrawn" ? "Date of withdrawal" : "Date of decision"}
                    value={a.decisionDate}
                    onChange={(v) => update("appeals", a.id, { decisionDate: v })}
                  />
                  {a.outcome && a.outcome !== "withdrawn" && (
                    <>
                      <DateInput
                        label="Written decision dispatched"
                        value={a.dispatchDate ?? ""}
                        onChange={(v) => update("appeals", a.id, { dispatchDate: v })}
                        hint="Starts the petition-for-review period"
                      />
                      <DateInput
                        label="Actual notification (optional)"
                        value={a.notificationDate}
                        onChange={(v) => update("appeals", a.id, { notificationDate: v })}
                      />
                      <DateInput
                        label="Petition for review filed"
                        value={a.petitionDate ?? ""}
                        onChange={(v) => update("appeals", a.id, { petitionDate: v })}
                        hint="Art. 112a EPC, if any"
                      />
                    </>
                  )}
                </Group>
              ))}
              <AddButton onClick={() => set("appeals", [...c.appeals, emptyAppeal()])}>Add appeal</AddButton>
            </div>
          </Section>

          <Section id="manual-limits" title="Other time limits (optional)">
            <p className="mb-3 text-[12.5px] text-stone-500">
              E.g. the proprietor&apos;s reply to the notices of opposition (Rule 79(1) EPC, usually 4 months) or a
              communication under Rule 81(2) EPC. The period is set in the communication.
            </p>
            <div className="space-y-3">
              {c.customLimits.map((l, i) => (
                <Group key={l.id} title={l.label.trim() || `Time limit ${i + 1}`} onRemove={() => remove("customLimits", l.id)}>
                  <TextInput label="Description" value={l.label} onChange={(v) => update("customLimits", l.id, { label: v })} placeholder="Reply to notice of opposition" />
                  <DateInput label="Date of the communication" value={l.communicationDate} onChange={(v) => update("customLimits", l.id, { communicationDate: v })} />
                  <SelectInput
                    label="Period"
                    value={l.months}
                    onChange={(v) => update("customLimits", l.id, { months: v })}
                    options={["1", "2", "3", "4", "5", "6"].map((m) => ({ value: m, label: `${m} month${m === "1" ? "" : "s"}` }))}
                  />
                  <DateInput label="Act performed on (optional)" value={l.doneDate} onChange={(v) => update("customLimits", l.id, { doneDate: v })} />
                </Group>
              ))}
              <AddButton onClick={() => set("customLimits", [...c.customLimits, emptyCustomLimit()])}>Add time limit</AddButton>
            </div>
          </Section>
        </div>

        {/* ── Live results ── */}
        <aside className="space-y-5 lg:sticky lg:top-4">
          <section className="border-t border-stone-300 pt-6" aria-label="Procedural status">
            {hasGrant ? (
              <LegalStatus status={result.status} large />
            ) : (
              <p className="text-[14px] text-stone-500">Enter the date of the mention of grant to start.</p>
            )}
          </section>
          <section aria-labelledby="deadlines-title">
            <h2 id="deadlines-title" className="mb-3 font-serif text-[19px] font-semibold text-navy">
              Time limits
            </h2>
            <DeadlinesPanel deadlines={result.deadlines ?? []} compact narrow />
          </section>
        </aside>
      </div>

      {hasGrant && (
        <>
          <DataQualityNotice result={result} />
          <HorizontalTimeline result={result} />
          <Section id="manual-deadlines-detail" title="Time limits in detail">
            <DeadlinesPanel deadlines={result.deadlines ?? []} />
          </Section>
          <ResultFooter result={result} />
        </>
      )}
      </div>
    </div>
  );
}
