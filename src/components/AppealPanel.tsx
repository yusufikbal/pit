import { formatDate } from "@/lib/dates";
import type { Appeal, PatentResult } from "@/lib/types";
import { Field } from "./Field";
import { hearingText } from "./OppositionPanel";
import { EmptyNote, Section } from "./Section";
import { SourceLink } from "./SourceLink";

const OUTCOME: Record<string, string> = {
  dismissed: "Appeal dismissed",
  remitted: "Decision set aside — case remitted",
  revoked: "Patent revoked by the Board",
  "maintained-amended": "Patent maintained as amended",
  "maintained-granted": "Patent maintained as granted",
  "set-aside": "Decision under appeal set aside",
  withdrawn: "Appeal withdrawn",
  unknown: "Outcome not available",
};

const STATUS: Record<Appeal["status"], { label: string; color: string }> = {
  pending: { label: "Appeal pending", color: "#2F5F9E" },
  decided: { label: "Decided", color: "#334155" },
  withdrawn: { label: "Withdrawn", color: "#475569" },
  unknown: { label: "Status could not be verified", color: "#64748B" },
};

const PHASE: Record<string, string> = {
  opposition: "Appeal against an Opposition Division decision",
  examination: "Appeal against an Examining Division decision",
  limitation: "Appeal in limitation proceedings",
  revocation: "Appeal in revocation proceedings",
};

function names(list: { name: string }[]) {
  return list.length ? list.map((p) => p.name).join("; ") : null;
}

function AppealCard({ appeal, result }: { appeal: Appeal; result: PatentResult }) {
  const s = STATUS[appeal.status];
  return (
    <article className="rounded-md border border-line">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-[#F8FAFC] px-4 py-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h3 className="text-[15px] font-semibold text-navy tabular">{appeal.caseNumber ?? "Case number not available"}</h3>
          {appeal.board && <span className="text-[12.5px] text-slate-500">Board {appeal.board}</span>}
          {appeal.phase && <span className="text-[12.5px] text-slate-500">{PHASE[appeal.phase] ?? appeal.phase}</span>}
        </div>
        <span className="text-[12.5px] font-medium" style={{ color: s.color }}>
          {s.label}
        </span>
      </header>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-5 px-4 py-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field
          label="Appellant"
          value={
            names(appeal.appellants) &&
            `${names(appeal.appellants)}${appeal.appellantRole ? ` (${appeal.appellantRole})` : ""}`
          }
        />
        <Field label="Respondent" value={names(appeal.respondents)} hint={appeal.partiesDerived && appeal.respondents.length ? "parties as of right, derived" : undefined} />
        <Field
          label={appeal.filings.length > 1 ? `Date of Filing of Appeal (first of ${appeal.filings.length})` : "Date of Filing of Appeal"}
          value={appeal.dateOfFiling && formatDate(appeal.dateOfFiling)}
        />
        <Field
          label={appeal.filings.length > 1 ? "Statement of Grounds of Appeal (first)" : "Statement of Grounds of Appeal"}
          value={appeal.statementOfGroundsDate && formatDate(appeal.statementOfGroundsDate)}
        />
        <Field
          label="Board of Appeal Communications"
          value={appeal.communications.length ? appeal.communications.map((c) => formatDate(c.date)).join("; ") : null}
        />
        <Field label="Preliminary Opinion" value={appeal.preliminaryOpinionDate && formatDate(appeal.preliminaryOpinionDate)} />
        <Field label="Oral Proceedings Date" value={appeal.oralProceedings.length ? appeal.oralProceedings.map(hearingText).join("; ") : null} />
        <Field
          label="Board of Appeal Decision"
          value={
            appeal.status === "withdrawn"
              ? OUTCOME.withdrawn
              : appeal.decision
                ? `${OUTCOME[appeal.decision.outcome]}${appeal.decision.sourceText ? ` — “${appeal.decision.sourceText}”` : ""}`
                : null
          }
        />
        <Field label="Date of Decision" value={(appeal.decision?.date ?? appeal.withdrawnDate) && formatDate(appeal.decision?.date ?? appeal.withdrawnDate)} />
      </dl>
      {appeal.filings.length > 1 && (
        <div className="border-t border-line px-4 py-3">
          <p className="mb-2 text-[12px] font-medium text-slate-600">
            {appeal.filings.length} appeals filed under {appeal.caseNumber ?? "this case number"}
          </p>
          <div className="overflow-x-auto pit-scroll">
            <table className="w-full min-w-[480px] border-collapse text-left text-[13px] tabular">
              <thead>
                <tr className="border-b border-line text-[11.5px] text-slate-500">
                  <th className="py-1.5 pr-4 font-medium">#</th>
                  <th className="py-1.5 pr-4 font-medium">Notice of appeal</th>
                  <th className="py-1.5 pr-4 font-medium">Appeal fee paid</th>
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
                      <td className={`py-1.5 pr-4 ${f.feeDate ? "" : "text-slate-400"}`}>{formatDate(f.feeDate)}</td>
                      <td className={`py-1.5 ${f.groundsDate ? "" : "text-slate-400"}`}>{formatDate(f.groundsDate)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11.5px] text-slate-400">The Register does not name the appellant of each appeal.</p>
        </div>
      )}
      <footer className="flex flex-wrap gap-4 border-t border-line px-4 py-3 text-[13px]">
        {appeal.decisionSearchUrl && (
          <SourceLink href={appeal.decisionSearchUrl} title={`Search for ${appeal.caseNumber} in the Boards of Appeal decisions`}>
            Boards of Appeal decisions{appeal.caseNumber ? ` (search ${appeal.caseNumber})` : ""}
          </SourceLink>
        )}
        <SourceLink href={result.patent.documentListUrl}>Appeal documents in the Register</SourceLink>
      </footer>
    </article>
  );
}

export function AppealPanel({ result }: { result: PatentResult }) {
  let body: React.ReactNode;
  if (!result.appealDataAvailable) {
    body = (
      <EmptyNote title="Appeal data not available" tone="warn">
        The Register data needed to determine appeal proceedings could not be retrieved. This does not mean that no appeal was filed.
      </EmptyNote>
    );
  } else if (result.appeals.length === 0) {
    body = (
      <EmptyNote title="No appeal proceedings">
        No appeal is recorded for this patent in the European Patent Register.
      </EmptyNote>
    );
  } else {
    body = (
      <div className="space-y-4">
        {result.appeals.length > 1 && (
          <p className="text-[13px] text-slate-500">{result.appeals.length} appeal proceedings recorded.</p>
        )}
        {result.appeals.map((a, i) => (
          <AppealCard key={`${a.rawCaseNumber}-${i}`} appeal={a} result={result} />
        ))}
        {result.petitions.map((p, i) => (
          <article key={`${p.number}-${i}`} className="rounded-md border border-line">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-[#F8FAFC] px-4 py-3">
              <div className="flex flex-wrap items-baseline gap-x-3">
                <h3 className="text-[15px] font-semibold text-navy tabular">{p.number ?? "Petition for review"}</h3>
                <span className="text-[12.5px] text-slate-500">
                  Petition for review (Art. 112a EPC){p.appealCaseNumber ? ` against ${p.appealCaseNumber}` : ""}
                </span>
              </div>
              <span className="text-[12.5px] font-medium" style={{ color: p.status === "pending" ? "#2F5F9E" : "#334155" }}>
                {p.status === "pending" ? "Pending" : "Decided"}
              </span>
            </header>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-5 px-4 py-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Petitioner" value={p.petitioner} />
              <Field label="Date of Filing" value={p.filingDate && formatDate(p.filingDate)} />
              <Field label="Date of Decision" value={p.decisionDate && formatDate(p.decisionDate)} />
              <Field label="Decision of the Enlarged Board" value={p.decisionText} className="sm:col-span-2 lg:col-span-3" />
            </dl>
            <p className="border-t border-line px-4 py-2.5 text-[12px] text-slate-500">
              A petition for review has no suspensive effect (Art. 112a(3) EPC).
            </p>
          </article>
        ))}
        <p className="text-[12.5px] text-slate-500">
          Appeals have suspensive effect (Art. 106(1) EPC). Exact decision page links cannot be derived reliably from the
          case number; use the case number to search the Boards of Appeal decisions database.
        </p>
      </div>
    );
  }
  return (
    <Section id="appeal" eyebrow="Boards of Appeal" title="Appeal Proceedings">
      {body}
    </Section>
  );
}
