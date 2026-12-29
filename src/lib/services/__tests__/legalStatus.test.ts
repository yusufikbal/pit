import { describe, expect, it } from "vitest";
import { classifyLegalStatus, type ClassificationInput } from "../legalStatus";
import type { Appeal } from "../../types";

const base: ClassificationInput = {
  today: "2026-11-30",
  grantDate: "2022-01-12",
  oppositionDeadline: "2022-10-12",
  oppositionFiled: true,
  noOppositionEvidence: false,
  odDecisions: [],
  appeals: [],
  epoStatusText: null,
  revocationDate: null,
};

function appeal(p: Partial<Appeal>): Appeal {
  return {
    caseNumber: "T 1/23", rawCaseNumber: "T0001/23", board: null, phase: "opposition", appellantRole: null,
    appellants: [], respondents: [], partiesDerived: false, interlocutoryRevisionDate: null, decisionDispatchDate: null, filings: [],
    dateOfFiling: "2023-06-01", statementOfGroundsDate: null, communications: [], preliminaryOpinionDate: null,
    oralProceedings: [], decision: null, withdrawnDate: null, status: "pending", decisionSearchUrl: null, sources: [],
    ...p,
  };
}

const revokedOD = { date: "2023-04-01", outcome: "revoked" as const, sourceText: null, source: null };

describe("classifyLegalStatus", () => {
  it("no opposition filed — explicit EPO evidence → verified", () => {
    const s = classifyLegalStatus({ ...base, oppositionFiled: false, noOppositionEvidence: true });
    expect(s.code).toBe("NO_OPPOSITION_FILED");
    expect(s.verified).toBe(true);
    expect(s.provenance).toBe("pit-derived");
  });

  it("no opposition filed — only absence of data → not verified", () => {
    const s = classifyLegalStatus({ ...base, oppositionFiled: false });
    expect(s.code).toBe("NO_OPPOSITION_FILED");
    expect(s.verified).toBe(false);
  });

  it("opposition period open while within 9 months of grant", () => {
    const s = classifyLegalStatus({ ...base, grantDate: "2026-06-03", oppositionDeadline: "2027-03-03", oppositionFiled: false });
    expect(s.code).toBe("OPPOSITION_PERIOD_OPEN");
  });

  it("opposition data not retrievable → unknown, not 'no opposition'", () => {
    const s = classifyLegalStatus({ ...base, oppositionFiled: null });
    expect(s.code).toBe("UNKNOWN");
    expect(s.detail).toMatch(/^Status could not be verified\. Opposition data could not be retrieved/);
  });

  it("not granted → unknown", () => {
    expect(classifyLegalStatus({ ...base, grantDate: null }).code).toBe("UNKNOWN");
  });

  it("Register says revoked, no decision outcome recorded → finally revoked, not pending", () => {
    const s = classifyLegalStatus({ ...base, epoStatusText: "Patent revoked", revocationDate: "2026-10-14" });
    expect(s.code).toBe("FINALLY_REVOKED");
    expect(s.verified).toBe(true);
    expect(s.reasoning[0]).toContain("2026-10-14");
  });

  it("Register says revoked while an appeal is pending → not final", () => {
    expect(classifyLegalStatus({ ...base, epoStatusText: "Patent revoked", appeals: [appeal({})] }).code).toBe("APPEAL_PENDING");
  });

  it("revoked by the proprietor after the opposition was rejected → finally revoked", () => {
    const s = classifyLegalStatus({ ...base, epoStatusText: "Patent revoked by proprietor", odDecisions: [{ ...revokedOD, outcome: "rejected" }] });
    expect(s.code).toBe("FINALLY_REVOKED");
    expect(s.detail).toMatch(/proprietor/);
  });

  it("opposition terminated without a decision, patent still granted → maintained as granted", () => {
    const s = classifyLegalStatus({ ...base, epoStatusText: "The patent has been granted", oppositionClosedWithoutDecision: { date: "2023-03-10", text: "Opposition procedure terminated" } });
    expect(s.code).toBe("MAINTAINED_AS_GRANTED");
  });

  it("opposition pending without decision", () => {
    expect(classifyLegalStatus(base).code).toBe("OPPOSITION_PENDING");
  });

  it("OD revocation with pending appeal is NOT final (Art. 106(1) EPC)", () => {
    const s = classifyLegalStatus({ ...base, odDecisions: [revokedOD], appeals: [appeal({})], epoStatusText: "Patent revoked" });
    expect(s.code).toBe("APPEAL_PENDING");
    expect(s.code).not.toBe("FINALLY_REVOKED");
    expect(s.reasoning.join(" ")).toMatch(/106\(1\)/);
    expect(s.detail).toMatch(/not final/);
    expect(s.breakdown).toEqual({
      oppositionOutcome: "Patent revoked",
      decisionDate: revokedOD.date,
      appealStatus: "Appeal proceedings ongoing",
    });
  });

  it("OD revocation, no appeal yet, within appeal window → appeal period open", () => {
    const s = classifyLegalStatus({ ...base, today: "2023-05-15", odDecisions: [revokedOD] });
    expect(s.code).toBe("REVOKED_APPEAL_PERIOD_OPEN");
  });

  it("OD revocation, no appeal, window passed, Register confirms → finally revoked", () => {
    const s = classifyLegalStatus({ ...base, odDecisions: [revokedOD], epoStatusText: "Patent revoked" });
    expect(s.code).toBe("FINALLY_REVOKED");
  });

  it("OD revocation, no appeal, window passed, Register does not confirm → unknown", () => {
    const s = classifyLegalStatus({ ...base, odDecisions: [revokedOD], epoStatusText: "Opposition filed" });
    expect(s.code).toBe("UNKNOWN");
  });

  it("dismissed appeal is not automatically a revocation", () => {
    const rejectedOD = { ...revokedOD, outcome: "rejected" as const };
    const s = classifyLegalStatus({
      ...base,
      odDecisions: [rejectedOD],
      appeals: [appeal({ status: "decided", decision: { date: "2025-01-10", outcome: "dismissed", sourceText: "APPEAL OF OPPONENT REJECTED", source: null } })],
    });
    expect(s.code).toBe("APPEAL_DISMISSED");
    expect(s.detail).toMatch(/opposition rejected/);
  });

  it("dismissed appeal against revocation + Register revoked → finally revoked", () => {
    const s = classifyLegalStatus({
      ...base,
      odDecisions: [revokedOD],
      epoStatusText: "Patent revoked",
      appeals: [appeal({ status: "decided", decision: { date: "2025-01-10", outcome: "dismissed", sourceText: null, source: null } })],
    });
    expect(s.code).toBe("FINALLY_REVOKED");
  });

  it("dismissed appeal against revocation without Register confirmation → appeal dismissed", () => {
    const s = classifyLegalStatus({
      ...base,
      odDecisions: [revokedOD],
      appeals: [appeal({ status: "decided", decision: { date: "2025-01-10", outcome: "dismissed", sourceText: null, source: null } })],
    });
    expect(s.code).toBe("APPEAL_DISMISSED");
  });

  it("appeal withdrawn", () => {
    const s = classifyLegalStatus({
      ...base,
      odDecisions: [{ ...revokedOD, outcome: "maintained-amended" }],
      appeals: [appeal({ status: "withdrawn", withdrawnDate: "2024-02-01" })],
    });
    expect(s.code).toBe("APPEAL_WITHDRAWN");
  });

  it("remittal after the last OD decision → remitted", () => {
    const s = classifyLegalStatus({
      ...base,
      odDecisions: [revokedOD],
      appeals: [appeal({ status: "decided", decision: { date: "2025-06-01", outcome: "remitted", sourceText: null, source: null } })],
    });
    expect(s.code).toBe("REMITTED_TO_OPPOSITION_DIVISION");
  });

  it("new OD decision after remittal is classified from the new decision", () => {
    const s = classifyLegalStatus({
      ...base,
      today: "2026-11-30",
      odDecisions: [revokedOD, { date: "2026-01-15", outcome: "maintained-amended", sourceText: null, source: null }],
      appeals: [appeal({ status: "decided", decision: { date: "2025-06-01", outcome: "remitted", sourceText: null, source: null } })],
    });
    expect(s.code).toBe("MAINTAINED_AS_AMENDED");
  });

  it("multiple appeals: one pending keeps status pending", () => {
    const s = classifyLegalStatus({
      ...base,
      odDecisions: [{ ...revokedOD, outcome: "maintained-amended" }],
      appeals: [
        appeal({ caseNumber: "T 1/23", status: "withdrawn", withdrawnDate: "2024-01-01" }),
        appeal({ caseNumber: "T 1/23", dateOfFiling: "2023-06-03", status: "pending" }),
      ],
    });
    expect(s.code).toBe("APPEAL_PENDING");
    expect(s.breakdown?.oppositionOutcome).toBe("Patent maintained in amended form");
  });

  it("no breakdown once the appeal is decided", () => {
    const s = classifyLegalStatus({
      ...base,
      odDecisions: [revokedOD],
      appeals: [appeal({ status: "decided", decision: { date: "2024-05-01", outcome: "revoked", sourceText: null, source: null } })],
    });
    expect(s.breakdown ?? null).toBeNull();
  });

  it("board revokes patent → finally revoked", () => {
    const s = classifyLegalStatus({
      ...base,
      odDecisions: [{ ...revokedOD, outcome: "rejected" }],
      appeals: [appeal({ status: "decided", decision: { date: "2025-06-01", outcome: "revoked", sourceText: null, source: null } })],
    });
    expect(s.code).toBe("FINALLY_REVOKED");
  });

  it("OD rejects opposition, window open → opposition rejected; later → maintained as granted", () => {
    const d = { date: "2026-10-01", outcome: "rejected" as const, sourceText: null, source: null };
    expect(classifyLegalStatus({ ...base, odDecisions: [d] }).code).toBe("OPPOSITION_REJECTED");
    expect(classifyLegalStatus({ ...base, odDecisions: [{ ...d, date: "2024-01-01" }] }).code).toBe("MAINTAINED_AS_GRANTED");
  });

  it("set-aside without order → unknown", () => {
    const s = classifyLegalStatus({
      ...base,
      odDecisions: [revokedOD],
      appeals: [appeal({ status: "decided", decision: { date: "2025-06-01", outcome: "set-aside", sourceText: null, source: null } })],
    });
    expect(s.code).toBe("UNKNOWN");
  });
});

describe("pre-grant status (no European patent yet)", () => {
  const pre = { ...base, grantDate: null, oppositionDeadline: null, oppositionFiled: null };
  it.each([
    ["The application has been refused", "APPLICATION_REFUSED"], // EP3429595, live 01.12.2026
    ["The application is deemed to be withdrawn", "APPLICATION_WITHDRAWN"],
    ["The application has been withdrawn", "APPLICATION_WITHDRAWN"],
    ["Grant of patent is intended", "GRANT_INTENDED"],
    ["Examination is in progress", "UNDER_EXAMINATION"],
    ["Request for examination was made", "UNDER_EXAMINATION"],
    ["The application has been published", "APPLICATION_PUBLISHED"],
  ])("%s → %s", (text, code) => {
    const s = classifyLegalStatus({ ...pre, epoStatusText: text });
    expect(s.code).toBe(code);
    expect(s.verified).toBe(true);
    expect(s.reasoning[0]).toMatch(/only possible after grant/);
  });

  it("a refusal is not presented as final", () => {
    const s = classifyLegalStatus({ ...pre, epoStatusText: "The application has been refused" });
    expect(s.reasoning.join(" ")).toMatch(/does not determine whether the refusal has become final/);
  });

  it("pending appeal against an Examining Division decision → appeal pending", () => {
    const s = classifyLegalStatus({
      ...pre,
      epoStatusText: "The application has been refused",
      examinationAppeals: [appeal({ phase: "examination", status: "pending" })],
    });
    expect(s.code).toBe("APPEAL_PENDING");
    expect(s.detail).toMatch(/Examining Division/);
  });

  it("unrecognised Register text stays unknown, with the reason", () => {
    const s = classifyLegalStatus({ ...pre, epoStatusText: "Something new" });
    expect(s.code).toBe("UNKNOWN");
    expect(s.detail).toMatch(/not one PIT classifies/);
  });
});
