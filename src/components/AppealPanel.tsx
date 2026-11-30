import { formatDate } from "@/lib/dates";
import type { Appeal, PatentResult } from "@/lib/types";
import { Facts } from "./Facts";
import { hearingText } from "./OppositionPanel";
import { EmptyNote, Section } from "./Section";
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
  pending: { label: "Pending", color: "#2F5F9E" },
  decided: { label: "Decided", color: "#334155" },
  withdrawn: { label: "Withdrawn", color: "#475569" },
  unknown: { label: "Status could not be verified", color: "#64748B" },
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
    <article className="rounded-md border border-line">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h3 className="text-[17px] font-bold text-navy tabular">{appeal.caseNumber ?? "Appeal"}</h3>
          {appeal.board && <span className="text-[12.5px] text-slate-500">Board {appeal.board}</span>}
          {many && <span className="text-[12.5px] text-slate-500">{appeal.filings.length} appeals</span>}
        </div>
        <span className="text-[13px] font-semibold" style={{ color: s.color }}>
          {s.label}
        </span>
      </header>
      <div className="px-4 py-4">
        <Facts
          items={[
            { label: "Board of Appeal Decision", value: decision },
            { label: "Date of Decision", value: (appeal.decision?.date ?? appeal.withdrawnDate) && formatDate(appeal.decision?.date ?? appeal.withdrawnDate) },
            { label: "Oral Proceedings", value: appeal.oralProceedings.length ? appeal.oralProceedings.map(hearingText).join("; ") : null },
            { label: many ? "First Notice of Appeal" : "Notice of Appeal", value: appeal.dateOfFiling && formatDate(appeal.dateOfFiling) },
            { label: many ? "First Statement of Grounds" : "Statement of Grounds", value: appeal.statementOfGroundsDate && formatDate(appeal.statementOfGroundsDate) },
            {
              label: "Appellant",
              value: names(appeal.appellants) && `${names(appeal.appellants)}${appeal.appellantRole ? ` (${appeal.appellantRole})` : ""}`,
            },
            {
              label: "Respondent",
              value: names(appeal.respondents),
              hint: appeal.partiesDerived && appeal.respondents.length ? "derived" : undefined,
            },
            { label: "Board Communications", value: appeal.communications.length ? appeal.communications.map((c) => formatDate(c.date)).join("; ") : null },
            { label: "Preliminary Opinion", value: appeal.preliminaryOpinionDate && formatDate(appeal.preliminaryOpinionDate) },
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
                  <tr className="border-b border-line text-[12px] text-slate-500">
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
                        <td className="py-1.5 pr-4 text-slate-400">{i + 1}</td>
                        <td className="py-1.5 pr-4">{formatDate(f.noticeDate)}</td>
                        <td className={`py-1.5 pr-4 ${f.feeDate ? "" : "text-slate-300"}`}>{f.feeDate ? formatDate(f.feeDate) : "—"}</td>
                        <td className={`py-1.5 ${f.groundsDate ? "" : "text-slate-300"}`}>{f.groundsDate ? formatDate(f.groundsDate) : "—"}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
              <p className="mt-1.5 text-[11.5px] text-slate-400">The Register does not name the appellant of each appeal.</p>
            </div>
          </details>
        )}
      </div>
      {appeal.decisionSearchUrl && (
        <footer className="border-t border-line px-4 py-2.5 text-[12.5px]">
          <SourceLink href={appeal.decisionSearchUrl} title={`Search ${appeal.caseNumber} in the Boards of Appeal decisions`}>
            Boards of Appeal decisions
          </SourceLink>
        </footer>
      )}
    </article>
  );
}

export function AppealPanel({ result }: { result: PatentResult }) {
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
      <div className="space-y-4">
        {result.appeals.map((a, i) => (
          <AppealCard key={`${a.rawCaseNumber}-${i}`} appeal={a} />
        ))}
        {result.petitions.map((p, i) => (
          <article key={`${p.number}-${i}`} className="rounded-md border border-line">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
              <div className="flex flex-wrap items-baseline gap-x-3">
                <h3 className="text-[17px] font-bold text-navy tabular">{p.number ?? "Petition for review"}</h3>
                <span className="text-[12.5px] text-slate-500">Petition for review (Art. 112a EPC)</span>
              </div>
              <span className="text-[13px] font-semibold" style={{ color: p.status === "pending" ? "#2F5F9E" : "#334155" }}>
                {p.status === "pending" ? "Pending" : "Decided"}
              </span>
            </header>
            <div className="px-4 py-4">
              <Facts
                items={[
                  { label: "Decision", value: p.decisionText, wide: true },
                  { label: "Date of Decision", value: p.decisionDate && formatDate(p.decisionDate) },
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
    <Section id="appeal" eyebrow="Boards of Appeal" title="Appeal Proceedings">
      {body}
    </Section>
  );
}
