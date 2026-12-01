import { formatDate } from "@/lib/dates";
import type { Hearing, OppositionDecision, PatentResult } from "@/lib/types";
import { spacedNumber, stampDate } from "@/lib/stampDate";
import { DocFields, DocHeading, DocSheet, Stamp, type StampTone } from "./LegalDocument";
import { OpponentTable } from "./OpponentTable";
import { EmptyNote, Section, type SectionTone } from "./Section";

const OUTCOME_LABEL: Record<OppositionDecision["outcome"], string> = {
  rejected: "Opposition rejected; patent maintained as granted",
  "maintained-amended": "Maintained in amended form",
  revoked: "Patent revoked",
  unknown: "Outcome not available",
};

export function hearingText(h: Hearing) {
  const state = { scheduled: "scheduled", held: "held", cancelled: "cancelled", unknown: "held status not confirmed" }[h.state];
  return `${formatDate(h.date)} (${state})`;
}

export function OppositionPanel({ result, number, tone }: { result: PatentResult; number?: string; tone?: SectionTone }) {
  const opp = result.oppositions;
  const p = result.patent;

  let body: React.ReactNode;
  if (!result.oppositionDataAvailable) {
    body = (
      <EmptyNote title="Opposition data not available" tone="warn">
        The Register data could not be retrieved. This does not mean that no opposition was filed.
      </EmptyNote>
    );
  } else if (!p.grantDate) {
    body = <EmptyNote title="Not applicable">No grant is recorded; oppositions require a granted patent (Art. 99 EPC).</EmptyNote>;
  } else if (!opp) {
    const open = result.status.code === "OPPOSITION_PERIOD_OPEN";
    body = (
      <EmptyNote title={open ? "No opposition recorded yet" : "No opposition proceedings"}>
        {open
          ? `The opposition period runs until ${formatDate(p.oppositionDeadline)}.`
          : result.status.verified
            ? "The Register records that no opposition was filed within the time limit."
            : "No opposition is recorded and the opposition period has expired."}
      </EmptyNote>
    );
  } else {
    const withdrawn = opp.opponents.filter((o) => o.epoStatus?.toUpperCase() === "WITHDRAWN").length;
    const statuses = new Set(opp.opponents.map((o) => o.epoStatus?.toUpperCase() ?? ""));
    const showStatus = statuses.size > 1 || withdrawn > 0;
    const decided = opp.decisions.filter((d) => d.date || d.outcome !== "unknown");
    const last = decided.at(-1);
    const stamp: { text: string; tone: StampTone } = !last
      ? { text: "Pending", tone: "ink" }
      : last.outcome === "maintained-amended"
        ? { text: "Maintained as amended", tone: "orange" }
        : last.outcome === "rejected"
          ? { text: "Opposition rejected", tone: "green" }
          : last.outcome === "revoked"
            ? { text: "Revoked", tone: "red" }
            : { text: "Decision recorded", tone: "ink" };
    body = (
      <DocSheet
        tab="Opposition"
        title="Opposition record"
        reference={
          <>
            File {spacedNumber(p.publicationNumber)}
            {p.applicationNumber ? ` · Application ${p.applicationNumber}` : ""}
          </>
        }
        note={`Compiled by PIT from the ${result.dataSource === "manual" ? "dates entered manually" : "European Patent Register"}. Not an official EPO document.`}
        stamp={<Stamp text={stamp.text} sub={last ? stampDate(last.date) : `${opp.opponents.length} opponent${opp.opponents.length === 1 ? "" : "s"}`} tone={stamp.tone} />}
        footer={
          <>
            <span>Proprietor: {p.proprietors.map((x) => x.name).join("; ") || "not recorded"}</span>
            {p.documentListUrl && (
              <a href={p.documentListUrl} target="_blank" rel="noopener noreferrer" className="underline decoration-dotted underline-offset-4 hover:text-[#2b2418]">
                Original documents in the Register ↗
              </a>
            )}
          </>
        }
      >
        <DocHeading n={1}>Proceedings</DocHeading>
        <DocFields
          items={[
            { label: "Opposition Division decision", value: decided.length ? decided.map((d) => OUTCOME_LABEL[d.outcome]).join("; ") : null },
            { label: "Date of decision", value: decided.some((d) => d.date) ? decided.map((d) => formatDate(d.date)).join("; ") : null },
            { label: "Oral proceedings", value: opp.oralProceedings.length ? opp.oralProceedings.map(hearingText).join("; ") : null },
            { label: "Proprietor's response", value: opp.proprietorResponseDate && formatDate(opp.proprietorResponseDate) },
            { label: "Preliminary opinion", value: opp.preliminaryOpinionDate && formatDate(opp.preliminaryOpinionDate) },
            { label: "Grounds for opposition", value: opp.grounds.length ? opp.grounds.join("; ") : null },
          ]}
          missingNote={opp.grounds.length ? undefined : "Grounds are set out in the notices of opposition"}
        />
        <DocHeading n={2}>
          Opponents ({opp.opponents.length}
          {withdrawn ? `, ${withdrawn} withdrawn` : ""})
        </DocHeading>
        <OpponentTable opponents={opp.opponents} withdrawn={withdrawn} showStatus={showStatus} />
      </DocSheet>
    );
  }

  return (
    <Section
      id="opposition"
      number={number}
      tone={tone}
      title="Opposition"
    >
      {body}
    </Section>
  );
}

