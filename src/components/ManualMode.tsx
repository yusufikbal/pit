"use client";

import { ArrowLeft, FilePlus2, PencilLine, Plus, Trash2 } from "lucide-react";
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
    <div className="rounded-md border border-line">
      <div className="flex items-center justify-between border-b border-line bg-[#F8FAFC] px-3 py-2">
        <p className="text-[12.5px] font-semibold text-slate-700">{title}</p>
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Remove ${title}`}
            className="rounded p-1 text-slate-400 hover:bg-white hover:text-[#A12F2F]"
          >
            <Trash2 className="size-3.5" aria-hidden />
          </button>
        )}
      </div>
      <div className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
    </div>
  );
}

function AddButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-slate-300 px-3 py-1.5 text-[13px] font-medium text-slate-600 hover:border-brand-blue hover:text-navy"
    >
      <Plus className="size-3.5" aria-hidden />
      {children}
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
    <div className="space-y-5 pit-fade-up">
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-md border border-line bg-[#F8FAFC] px-4 py-3">
        <div className="flex items-start gap-2.5">
          <PencilLine className="mt-0.5 size-4 shrink-0 text-slate-500" aria-hidden />
          <div className="text-[13px] text-slate-600">
            <p>
              <strong className="font-semibold text-navy">Manual mode.</strong> No data is retrieved from the EPO. Enter
              the dates from the Register or the EPO communications; time limits are calculated automatically.
            </p>
            <p className="mt-0.5 text-[12px] text-slate-500">
              Cases are saved automatically in this browser only. Results are not verified against the European Patent Register.
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              keyRef.current = null;
              fallbackId.current = newId("case");
              setC(emptyCase(""));
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-line bg-white px-3 py-1.5 text-[13px] font-medium text-slate-600 hover:text-navy"
          >
            <FilePlus2 className="size-3.5" aria-hidden />
            New case
          </button>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-md border border-line bg-white px-3 py-1.5 text-[13px] font-medium text-slate-600 hover:text-navy"
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            Search
          </button>
        </div>
      </div>

      <HistoryList title="Saved manual cases" filter={["manual"]} limit={5} onOpen={onOpenEntry} />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        {/* ── Form ── */}
        <div className="space-y-5">
          <Section id="manual-patent" eyebrow="Manual entry" title="Patent">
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

          <Section id="manual-opposition" eyebrow="Opposition Division" title="Oppositions">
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
              <p className="text-[12.5px] font-semibold text-slate-700">Opposition Division proceedings</p>
              {c.odRounds.map((r, i) => (
                <Group
                  key={r.id}
                  title={c.odRounds.length > 1 ? `Opposition Division — round ${i + 1}` : "Opposition Division"}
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

          <Section id="manual-appeal" eyebrow="Boards of Appeal" title="Appeals">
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

          <Section id="manual-limits" eyebrow="Optional" title="Other time limits set by the EPO">
            <p className="mb-3 text-[12.5px] text-slate-500">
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
          <section className="rounded-lg border border-line bg-white px-5 py-4" aria-label="Procedural status">
            <p className="mb-2 text-[11.5px] font-medium tracking-wide text-slate-500">Procedural Status</p>
            {hasGrant ? (
              <LegalStatus status={result.status} />
            ) : (
              <p className="text-[13px] text-slate-500">Enter the date of the mention of grant.</p>
            )}
          </section>
          <section className="rounded-lg border border-line bg-white px-5 py-4" aria-labelledby="deadlines-title">
            <p className="text-[11px] font-semibold tracking-[0.12em] text-slate-400 uppercase">Calculated</p>
            <h2 id="deadlines-title" className="mb-3 text-[16px] font-semibold text-navy">
              Critical Time Limits
            </h2>
            <DeadlinesPanel deadlines={result.deadlines ?? []} compact />
          </section>
        </aside>
      </div>

      {hasGrant && (
        <>
          <DataQualityNotice result={result} />
          <HorizontalTimeline result={result} />
          <Section id="manual-deadlines-detail" eyebrow="Calculated" title="Time Limits — Details">
            <DeadlinesPanel deadlines={result.deadlines ?? []} />
          </Section>
          <ResultFooter result={result} />
        </>
      )}
    </div>
  );
}
