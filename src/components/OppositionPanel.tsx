import { formatDate } from "@/lib/dates";
import { LEGAL_STATUS_LABELS } from "@/lib/services/legalStatus";
import type { Hearing, OppositionDecision, PatentResult } from "@/lib/types";
import { Field } from "./Field";
import { StatusBadge } from "./LegalStatus";
import { EmptyNote, Section } from "./Section";
import { SourceLink } from "./SourceLink";

const OUTCOME_LABEL: Record<OppositionDecision["outcome"], string> = {
  rejected: "Opposition rejected — patent maintained as granted",
  "maintained-amended": "Patent maintained in amended form",
  revoked: "Patent revoked",
  unknown: "Outcome not available",
};

export function hearingText(h: Hearing) {
  const state = { scheduled: "scheduled", held: "held", cancelled: "cancelled", unknown: "held status not confirmed" }[h.state];
  return `${formatDate(h.date)} (${state})`;
}

export function OppositionPanel({ result }: { result: PatentResult }) {
  const opp = result.oppositions;
  const p = result.patent;
  const docLinks = (
    <div className="flex flex-wrap gap-4 text-[13px]">
      <SourceLink href={p.documentListUrl}>Original EPO documents</SourceLink>
      <SourceLink href={p.registerUrl}>Register</SourceLink>
    </div>
  );

  let body: React.ReactNode;
  if (!result.oppositionDataAvailable) {
    body = (
      <EmptyNote title="Opposition data not available" tone="warn">
        The Register data needed to determine opposition proceedings could not be retrieved. This does not mean that no
        opposition was filed.
      </EmptyNote>
    );
  } else if (!p.grantDate) {
    body = (
      <EmptyNote title="Not applicable">
        No grant is recorded for this publication. Oppositions can only be filed against granted European patents (Art. 99 EPC).
      </EmptyNote>
    );
  } else if (!opp) {
    const open = result.status.code === "OPPOSITION_PERIOD_OPEN";
    body = (
      <EmptyNote title={open ? "No opposition recorded yet" : "No opposition proceedings"}>
        {open
          ? `The opposition period runs until ${formatDate(p.oppositionDeadline)} (calculated). Oppositions filed recently may not yet be recorded.`
          : result.status.verified
            ? "The European Patent Register records that no opposition was filed within the time limit."
            : "No opposition is recorded in the retrieved Register data, and the opposition period has expired."}
      </EmptyNote>
    );
  } else {
    const active = opp.opponents.filter((o) => o.epoStatus?.toUpperCase() !== "WITHDRAWN").length;
    body = (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge code={opp.status} label={LEGAL_STATUS_LABELS[opp.status]} />
          <span className="text-[13px] text-slate-500">
            {opp.opponents.length} opponent{opp.opponents.length === 1 ? "" : "s"} in one opposition proceedings
            {opp.opponents.length !== active ? ` · ${opp.opponents.length - active} withdrawn` : ""}
          </span>
        </div>

        <div className="overflow-x-auto pit-scroll">
          <table className="w-full min-w-[640px] border-collapse text-left text-[13.5px]">
            <thead>
              <tr className="border-b border-line text-[11.5px] font-medium tracking-wide text-slate-500">
                <th className="py-2 pr-4 font-medium">#</th>
                <th className="py-2 pr-4 font-medium">Opponent</th>
                <th className="py-2 pr-4 font-medium">Representative</th>
                <th className="py-2 pr-4 font-medium">Date of Opposition</th>
                <th className="py-2 font-medium">Status (EPO)</th>
              </tr>
            </thead>
            <tbody>
              {opp.opponents.map((o, i) => (
                <tr key={`${o.sequence}-${i}`} className="border-b border-line/70 align-top last:border-0">
                  <td className="py-2.5 pr-4 text-slate-400 tabular">{o.sequence ?? i + 1}</td>
                  <td className="py-2.5 pr-4 text-slate-900">
                    {o.name}
                    {o.country && <span className="ml-1.5 text-[12px] text-slate-400">{o.country}</span>}
                  </td>
                  <td className={`py-2.5 pr-4 ${o.representative ? "text-slate-700" : "text-slate-400"}`}>
                    {o.representative?.name ?? "Not available"}
                  </td>
                  <td className="py-2.5 pr-4 tabular text-slate-700">{formatDate(o.dateOfOpposition)}</td>
                  <td className="py-2.5 text-[12.5px]">
                    {o.epoStatus ? (
                      <span className={o.epoStatus.toUpperCase() === "WITHDRAWN" ? "text-slate-500" : "text-slate-700"}>
                        {o.epoStatus.charAt(0) + o.epoStatus.slice(1).toLowerCase()}
                      </span>
                    ) : (
                      <span className="text-slate-400">Not available</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <dl className="grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
          <Field
            label="Grounds for Opposition"
            value={opp.grounds.length ? opp.grounds.join("; ") : null}
          />
          <Field label="Proprietor's Response" value={opp.proprietorResponseDate && formatDate(opp.proprietorResponseDate)} />
          <Field label="Preliminary Opinion" value={opp.preliminaryOpinionDate && formatDate(opp.preliminaryOpinionDate)} />
          <Field
            label="Oral Proceedings Date"
            value={opp.oralProceedings.length ? opp.oralProceedings.map(hearingText).join("; ") : null}
          />
          <Field
            label="Opposition Division Decision"
            value={opp.decisions.length ? opp.decisions.map((d) => OUTCOME_LABEL[d.outcome]).join("; ") : null}
          />
          <Field
            label="Date of Decision"
            value={opp.decisions.some((d) => d.date) ? opp.decisions.map((d) => formatDate(d.date)).join("; ") : null}
          />
        </dl>
        {opp.decisions.some((d) => !d.date && d.sourceText) && (
          <p className="text-[12.5px] text-slate-500">{opp.decisions.find((d) => !d.date)?.sourceText}</p>
        )}
        {!opp.grounds.length && (
          <p className="text-[12.5px] text-slate-500">
            Grounds for opposition (Art. 100 EPC) are not provided as structured data by the EPO Register service. They
            are set out in the notices of opposition in the Register document list.
          </p>
        )}
      </div>
    );
  }

  return (
    <Section id="opposition" eyebrow="Opposition Division" title="Opposition Proceedings" actions={docLinks}>
      {body}
    </Section>
  );
}
