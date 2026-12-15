import { formatDate } from "@/lib/dates";
import type { Appeal, PatentResult } from "@/lib/types";
import { spacedNumber, stampDate } from "@/lib/stampDate";
import { DocFields, DocHeading, DocSheet, Stamp, type StampTone } from "./LegalDocument";
import { hearingText } from "./OppositionPanel";
import { EmptyNote, Section, type SectionTone } from "./Section";

const OUTCOME: Record<string, string> = {
  dismissed: "Appeal dismissed",
  remitted: "Remitted to the Opposition Division",
  revoked: "Patent revoked by the Board",
  "maintained-amended": "Maintained as amended",
  "maintained-granted": "Maintained as granted",
  "set-aside": "Decision under appeal set aside",
  withdrawn: "Appeal withdrawn",
  unknown: "Outcome not available",
};

const STATUS: Record<Appeal["status"], { label: string; color: string }> = {
  pending: { label: "Pending", color: "#B8540B" },
  decided: { label: "Decided", color: "#44403C" },
  withdrawn: { label: "Withdrawn", color: "#57534E" },
  unknown: { label: "Status could not be verified", color: "#78716C" },
};

function names(list: { name: string }[]) {
  return list.length ? list.map((p) => p.name).join("; ") : null;
}

const APPEAL_STAMP: Record<string, { text: string; tone: StampTone }> = {
  dismissed: { text: "Appeal dismissed", tone: "ink" },
  remitted: { text: "Remitted", tone: "orange" },
  revoked: { text: "Patent revoked", tone: "red" },
  "maintained-amended": { text: "Maintained as amended", tone: "orange" },
  "maintained-granted": { text: "Maintained", tone: "green" },
  "set-aside": { text: "Set aside", tone: "ink" },
  unknown: { text: "Decided", tone: "ink" },
};

function appealStamp(a: Appeal) {
  if (a.status === "withdrawn") return { text: "Withdrawn", tone: "ink" as StampTone, sub: stampDate(a.withdrawnDate) };
  if (a.status === "pending") return { text: "Pending", tone: "ink" as StampTone, sub: "Art. 106(1) EPC" };
  const st = APPEAL_STAMP[a.decision?.outcome ?? "unknown"];
  return { ...st, sub: stampDate(a.decision?.date ?? null) };
}

function AppealCard({ appeal, result }: { appeal: Appeal; result: PatentResult }) {
  const many = appeal.filings.length > 1;
  const decision =
    appeal.status === "withdrawn" ? OUTCOME.withdrawn : appeal.decision ? OUTCOME[appeal.decision.outcome] : null;
  const st = appealStamp(appeal);
  return (
    <DocSheet
      tab="Appeal"
      title="Appeal file"
      reference={
        <>
          Case {appeal.caseNumber ?? "number not recorded"}
          {appeal.board ? ` · Board ${appeal.board}` : ""}
          {many ? ` · ${appeal.filings.length} appeals` : ""}
          <span className="block text-[13px] text-[#7a6a4f]">re {spacedNumber(result.patent.publicationNumber)}</span>
        </>
      }
      note="Compiled by PIT from the European Patent Register. Not an official EPO document."
      stamp={<Stamp text={st.text} sub={st.sub} tone={st.tone} rotate={-6} />}
      footer={
        appeal.decisionSearchUrl ? (
          <>
            <span>Status: {STATUS[appeal.status].label}</span>
            <a
              href={appeal.decisionSearchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-dotted underline-offset-4 hover:text-[#2b2418]"
            >
              Boards of Appeal decisions ↗
            </a>
          </>
        ) : undefined
      }
    >
      <DocHeading n={1}>Decision</DocHeading>
      <DocFields
        items={[
          { label: "Board of Appeal decision", value: decision },
          { label: "Date of decision", value: (appeal.decision?.date ?? appeal.withdrawnDate) && formatDate(appeal.decision?.date ?? appeal.withdrawnDate) },
          { label: "Oral proceedings", value: appeal.oralProceedings.length ? appeal.oralProceedings.map(hearingText).join("; ") : null },
        ]}
      />
      <DocHeading n={2}>Filing</DocHeading>
      <DocFields
        items={[
          { label: many ? "First notice of appeal" : "Notice of appeal", value: appeal.dateOfFiling && formatDate(appeal.dateOfFiling) },
          { label: many ? "First statement of grounds" : "Statement of grounds", value: appeal.statementOfGroundsDate && formatDate(appeal.statementOfGroundsDate) },
          {
            label: "Appellant",
            value: names(appeal.appellants) && `${names(appeal.appellants)}${appeal.appellantRole ? ` (${appeal.appellantRole})` : ""}`,
          },
          { label: "Respondent", value: names(appeal.respondents) && `${names(appeal.respondents)}${appeal.partiesDerived ? " (derived)" : ""}` },
          { label: "Board communications", value: appeal.communications.length ? appeal.communications.map((c) => formatDate(c.date)).join("; ") : null },
          { label: "Preliminary opinion", value: appeal.preliminaryOpinionDate && formatDate(appeal.preliminaryOpinionDate) },
        ]}
      />
      {many && (
        <>
          <DocHeading n={3}>Schedule of appeals</DocHeading>
          <details className="group">
            <summary className="font-type cursor-pointer list-none text-[13px] font-bold text-[#C2540A] underline decoration-dotted underline-offset-4 hover:text-[#2b2418]">
              <span className="group-open:hidden">▼ Show all {appeal.filings.length} appeals</span>
              <span className="hidden group-open:inline">▲ Hide</span>
            </summary>
            <div className="mt-3 overflow-x-auto pit-scroll">
              <table className="font-type w-full min-w-[480px] border-collapse text-left text-[14px] text-[#1f1a10] tabular">
                <thead>
                  <tr className="border-b-2 border-[#2b2418]/30 font-sans text-[10.5px] font-semibold tracking-[0.16em] text-[#7a6a4f] uppercase">
                    <th className="w-12 py-2 pr-4">No.</th>
                    <th className="py-2 pr-4">Notice of appeal</th>
                    <th className="py-2 pr-4">Fee paid</th>
                    <th className="py-2">Statement of grounds</th>
                  </tr>
                </thead>
                <tbody>
                  {[...appeal.filings]
                    .sort((a, b) => (a.noticeDate ?? "").localeCompare(b.noticeDate ?? ""))
                    .map((f, i) => (
                      <tr key={i} className="border-b border-dashed border-[#2b2418]/20">
                        <td className="py-2 pr-4 text-[#7a6a4f]">{String(i + 1).padStart(2, "0")}</td>
                        <td className="py-2 pr-4">{formatDate(f.noticeDate)}</td>
                        <td className={`py-2 pr-4 ${f.feeDate ? "" : "text-[#a8987a]"}`}>{f.feeDate ? formatDate(f.feeDate) : "—"}</td>
                        <td className={`py-2 ${f.groundsDate ? "" : "text-[#a8987a]"}`}>{f.groundsDate ? formatDate(f.groundsDate) : "—"}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
              <p className="mt-2 text-[11.5px] text-[#8a7a5e] italic">The Register does not name the appellant of each appeal.</p>
            </div>
          </details>
        </>
      )}
    </DocSheet>
  );
}

/** Petition for review, shown as a slip attached to the appeal file. */
function PetitionSlip({ p }: { p: PatentResult["petitions"][number] }) {
  const rejected = /inadmissible|unallowable|unsubstantiated|rejected/i.test(p.decisionText ?? "");
  return (
    <div className="relative z-10 mx-auto -mt-6 max-w-3xl rotate-[0.8deg] sm:mr-6 sm:-mt-14 sm:ml-auto">
      {/* paper clip */}
      <svg aria-hidden viewBox="0 0 24 64" className="absolute -top-7 left-10 z-20 h-16 w-6 drop-shadow-[0_1px_1px_rgba(0,0,0,0.25)]">
        <path
          d="M8 22 V50 a5 5 0 0 0 10 0 V12 a8 8 0 0 0 -16 0 V48"
          fill="none"
          stroke="#8f959c"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      </svg>
      <DocSheet
        stacked={false}
        title="Petition for review"
        reference={
          <>
            {p.number ?? "Number not recorded"} · Art. 112a EPC
            {p.appealCaseNumber ? ` · against ${p.appealCaseNumber}` : ""}
          </>
        }
        stamp={
          p.status === "pending" ? (
            <Stamp text="Pending" sub="No suspensive effect" tone="ink" rotate={5} />
          ) : (
            <Stamp text={rejected ? "Rejected" : "Decided"} sub={stampDate(p.decisionDate)} tone={rejected ? "red" : "ink"} rotate={5} />
          )
        }
      >
        <DocFields
          items={[
            { label: "Decision of the Enlarged Board", value: p.decisionText, wide: true },
            { label: "Filed", value: p.filingDate && formatDate(p.filingDate) },
            { label: "Date of decision", value: p.decisionDate && formatDate(p.decisionDate) },
            { label: "Petitioner", value: p.petitioner },
          ]}
        />
      </DocSheet>
    </div>
  );
}

export function AppealPanel({ result, number, tone }: { result: PatentResult; number?: string; tone?: SectionTone }) {
  let body: React.ReactNode;
  if (!result.appealDataAvailable) {
    body = (
      <EmptyNote title="Appeal data not available" tone="warn">
        The Register data could not be retrieved. This does not mean that no appeal was filed.
      </EmptyNote>
    );
  } else if (result.appeals.length === 0) {
    body = <EmptyNote title="No appeal proceedings">No appeal is recorded in the European Patent Register.</EmptyNote>;
  } else {
    body = (
      <div className="space-y-12 sm:space-y-0">
        {result.appeals.map((a, i) => (
          <AppealCard key={`${a.rawCaseNumber}-${i}`} appeal={a} result={result} />
        ))}
        {result.petitions.map((p, i) => (
          <PetitionSlip key={`${p.number}-${i}`} p={p} />
        ))}
      </div>
    );
  }
  return (
    <Section id="appeal" title="Appeal" number={number} tone={tone}>
      {body}
    </Section>
  );
}
