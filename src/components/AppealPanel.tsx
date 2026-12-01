import { formatDate } from "@/lib/dates";
import type { Appeal, PatentResult } from "@/lib/types";
import { Facts } from "./Facts";
import { hearingText } from "./OppositionPanel";
import { EmptyNote, Section, type SectionTone } from "./Section";
import { SourceLink } from "./SourceLink";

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

function AppealCard({ appeal }: { appeal: Appeal }) {
  const s = STATUS[appeal.status];
  const many = appeal.filings.length > 1;
  const decision =
    appeal.status === "withdrawn" ? OUTCOME.withdrawn : appeal.decision ? OUTCOME[appeal.decision.outcome] : null;
  return (
    <article className="rounded-[12px] bg-white px-6 shadow-[0_1px_2px_rgba(0,0,0,0.05),0_10px_30px_rgba(0,0,0,0.04)]">
      <header className="flex flex-wrap items-baseline justify-between gap-3 border-b border-line pt-5 pb-4">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h3 className="font-mono text-[19px] font-medium text-ink">{appeal.caseNumber ?? "Appeal"}</h3>
          {appeal.board && <span className="text-[12.5px] text-stone-500">Board {appeal.board}</span>}
          {many && <span className="text-[12.5px] text-stone-500">{appeal.filings.length} appeals</span>}
        </div>
        <span className="text-[13px] font-semibold" style={{ color: s.color }}>
          {s.label}
        </span>
      </header>
      <div className="py-5">
        <Facts
          items={[
            { label: "Board of Appeal decision", value: decision },
            { label: "Date of decision", value: (appeal.decision?.date ?? appeal.withdrawnDate) && formatDate(appeal.decision?.date ?? appeal.withdrawnDate) },
            { label: "Oral proceedings", value: appeal.oralProceedings.length ? appeal.oralProceedings.map(hearingText).join("; ") : null },
            { label: many ? "First notice of appeal" : "Notice of appeal", value: appeal.dateOfFiling && formatDate(appeal.dateOfFiling) },
            { label: many ? "First statement of grounds" : "Statement of grounds", value: appeal.statementOfGroundsDate && formatDate(appeal.statementOfGroundsDate) },
            {
              label: "Appellant",
              value: names(appeal.appellants) && `${names(appeal.appellants)}${appeal.appellantRole ? ` (${appeal.appellantRole})` : ""}`,
            },
            {
              label: "Respondent",
              value: names(appeal.respondents),
              hint: appeal.partiesDerived && appeal.respondents.length ? "derived" : undefined,
            },
            { label: "Board communications", value: appeal.communications.length ? appeal.communications.map((c) => formatDate(c.date)).join("; ") : null },
            { label: "Preliminary opinion", value: appeal.preliminaryOpinionDate && formatDate(appeal.preliminaryOpinionDate) },
          ]}
        />
        {many && (
          <details className="group mt-4">
            <summary className="cursor-pointer list-none text-[13px] font-medium text-brand-blue hover:text-navy">
              <span className="group-open:hidden">Show all {appeal.filings.length} appeals</span>
              <span className="hidden group-open:inline">Hide appeals</span>
            </summary>
            <div className="mt-2 overflow-x-auto pit-scroll">
              <table className="w-full min-w-[440px] border-collapse text-left text-[13px] tabular">
                <thead>
                  <tr className="border-b border-line text-[12px] text-stone-500">
                    <th className="py-1.5 pr-4 font-medium">#</th>
                    <th className="py-1.5 pr-4 font-medium">Notice of appeal</th>
                    <th className="py-1.5 pr-4 font-medium">Fee paid</th>
                    <th className="py-1.5 font-medium">Statement of grounds</th>
                  </tr>
                </thead>
                <tbody>
                  {[...appeal.filings]
                    .sort((a, b) => (a.noticeDate ?? "").localeCompare(b.noticeDate ?? ""))
                    .map((f, i) => (
                      <tr key={i} className="border-b border-line/60 last:border-0">
                        <td className="py-1.5 pr-4 text-stone-400">{i + 1}</td>
                        <td className="py-1.5 pr-4">{formatDate(f.noticeDate)}</td>
                        <td className={`py-1.5 pr-4 ${f.feeDate ? "" : "text-stone-300"}`}>{f.feeDate ? formatDate(f.feeDate) : "—"}</td>
                        <td className={`py-1.5 ${f.groundsDate ? "" : "text-stone-300"}`}>{f.groundsDate ? formatDate(f.groundsDate) : "—"}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
              <p className="mt-1.5 text-[11.5px] text-stone-400">The Register does not name the appellant of each appeal.</p>
            </div>
          </details>
        )}
      </div>
      {appeal.decisionSearchUrl && (
        <footer className="pb-5 text-[13px]">
          <SourceLink href={appeal.decisionSearchUrl} title={`Search ${appeal.caseNumber} in the Boards of Appeal decisions`}>
            Boards of Appeal decisions
          </SourceLink>
        </footer>
      )}
    </article>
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
      <div className="space-y-5">
        {result.appeals.map((a, i) => (
          <AppealCard key={`${a.rawCaseNumber}-${i}`} appeal={a} />
        ))}
        {result.petitions.map((p, i) => (
          <article key={`${p.number}-${i}`} className="rounded-[12px] bg-white px-6 shadow-[0_1px_2px_rgba(0,0,0,0.05),0_10px_30px_rgba(0,0,0,0.04)]">
            <header className="flex flex-wrap items-baseline justify-between gap-3 border-b border-line pt-5 pb-4">
              <div className="flex flex-wrap items-baseline gap-x-3">
                <h3 className="font-mono text-[19px] font-medium text-ink">{p.number ?? "Petition for review"}</h3>
                <span className="text-[12.5px] text-stone-500">Petition for review (Art. 112a EPC)</span>
              </div>
              <span className="text-[13px] font-semibold" style={{ color: p.status === "pending" ? "#B8540B" : "#3D3D3D" }}>
                {p.status === "pending" ? "Pending" : "Decided"}
              </span>
            </header>
            <div className="py-5">
              <Facts
                items={[
                  { label: "Decision", value: p.decisionText, wide: true },
                  { label: "Date of decision", value: p.decisionDate && formatDate(p.decisionDate) },
                  { label: "Filed", value: p.filingDate && formatDate(p.filingDate) },
                  { label: "Petitioner", value: p.petitioner },
                ]}
              />
            </div>
          </article>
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
