import { formatDate } from "@/lib/dates";
import type { Hearing, OppositionDecision, PatentResult } from "@/lib/types";
import { Facts } from "./Facts";
import { OpponentTable } from "./OpponentTable";
import { EmptyNote, Section } from "./Section";
import { SourceLink } from "./SourceLink";

const OUTCOME_LABEL: Record<OppositionDecision["outcome"], string> = {
  rejected: "Opposition rejected — maintained as granted",
  "maintained-amended": "Maintained in amended form",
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
    body = (
      <div className="space-y-6">
        <Facts
          items={[
            {
              label: "Opposition Division Decision",
              value: decided.length ? decided.map((d) => OUTCOME_LABEL[d.outcome]).join("; ") : null,
            },
            {
              label: "Date of Decision",
              value: decided.some((d) => d.date) ? decided.map((d) => formatDate(d.date)).join("; ") : null,
            },
            { label: "Oral Proceedings", value: opp.oralProceedings.length ? opp.oralProceedings.map(hearingText).join("; ") : null },
            { label: "Proprietor's Response", value: opp.proprietorResponseDate && formatDate(opp.proprietorResponseDate) },
            { label: "Preliminary Opinion", value: opp.preliminaryOpinionDate && formatDate(opp.preliminaryOpinionDate) },
            { label: "Grounds for Opposition", value: opp.grounds.length ? opp.grounds.join("; ") : null },
          ]}
          missingNote={opp.grounds.length ? undefined : "Grounds are set out in the notices of opposition (Register documents)"}
        />

        <OpponentTable opponents={opp.opponents} withdrawn={withdrawn} showStatus={showStatus} />
      </div>
    );
  }

  return (
    <Section
      id="opposition"
      eyebrow="Opposition Division"
      title="Opposition Proceedings"
      actions={<SourceLink href={p.documentListUrl}>EPO documents</SourceLink>}
    >
      {body}
    </Section>
  );
}

