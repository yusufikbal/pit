/**
 * Converts a retrieved result (Live or Demo) into a ManualCase, so that the
 * same time-limit calculation can run on Register data, and so that the user
 * can continue editing it in manual mode.
 */
import { formatDate } from "../dates";
import type { PatentResult } from "../types";
import { newId, type BoardOutcome, type ManualCase } from "./model";

const fmt = (iso: string | null | undefined) => (iso ? formatDate(iso) : "");

export function resultToManualCase(r: PatentResult): ManualCase {
  const o = r.oppositions;
  const odHearing = o?.oralProceedings[0];
  const decisions = (o?.decisions ?? []).filter((d) => d.date && d.outcome !== "unknown");
  return {
    publicationNumber: r.patent.publicationNumber,
    title: r.patent.title ?? "",
    proprietor: r.patent.proprietors.map((p) => p.name).join("; "),
    grantDate: fmt(r.patent.grantDate),
    oppositions: (o?.opponents ?? []).map((op) => ({
      id: newId("opp"),
      opponent: op.name,
      representative: op.representative?.name ?? "",
      filingDate: fmt(op.dateOfOpposition),
    })),
    odRounds: decisions.map((d, i) => ({
      id: newId("od"),
      summonsDispatchDate: "",
      rule116Date: "",
      hearingDate: i === 0 && odHearing ? fmt(odHearing.date) : "",
      hearingHeld: i === 0 && odHearing?.state === "held",
      outcome: d.outcome as "rejected" | "maintained-amended" | "revoked",
      decisionDate: fmt(d.date),
      notificationDate: "",
      rule82Date: "",
    })),
    appeals: r.appeals.flatMap((a) => {
      const petition = r.petitions.find((p) => p.appealCaseNumber && p.appealCaseNumber === a.caseNumber);
      const filings = a.filings.length ? a.filings : [{ noticeDate: a.dateOfFiling, feeDate: null, groundsDate: a.statementOfGroundsDate }];
      return filings.map((f, i) => ({
        id: newId("app"),
        caseNumber: a.caseNumber ?? "",
        appellantRole: (a.appellantRole === "applicant" ? "proprietor" : a.appellantRole ?? "") as "" | "proprietor" | "opponent",
        appellantName: "",
        noticeDate: fmt(f.noticeDate),
        groundsDate: fmt(f.groundsDate),
        groundsNotifiedDate: "",
        summonsDispatchDate: "",
        hearingDate: i === 0 && a.oralProceedings[0] ? fmt(a.oralProceedings[0].date) : "",
        hearingHeld: i === 0 && a.oralProceedings[0]?.state === "held",
        // Outcome and decision dates are kept on the first filing only (one decision per case).
        outcome: (i === 0 ? (a.status === "withdrawn" ? "withdrawn" : a.decision?.outcome === "set-aside" || a.decision?.outcome === "unknown" ? "" : (a.decision?.outcome ?? "")) : "") as BoardOutcome,
        decisionDate: i === 0 ? fmt(a.decision?.date ?? a.withdrawnDate) : "",
        dispatchDate: i === 0 ? fmt(a.decisionDispatchDate) : "",
        notificationDate: "",
        petitionDate: i === 0 ? fmt(petition?.filingDate) : "",
      }));
    }),
    customLimits: [],
  };
}
