/**
 * MOCK DATA — FOR DEVELOPMENT AND TESTING ONLY.
 *
 * Fictional patents (numbers EP9000001–EP9000007, far outside the range of
 * published EP numbers) covering the main procedural scenarios. They are only
 * served when PIT_USE_MOCK_DATA=true outside production, and every result
 * built from them carries dataSource="mock" and a visible "Mock data" label.
 * They are never used as a fallback for failed EPO requests.
 *
 * Dates are relative to "today" so each scenario stays in its intended state.
 */
import { addMonths, todayIso } from "../dates";
import { emptyRawRegister, type RawProceduralStep, type RawRegister } from "../epo/registerModel";

const PROPRIETOR = [{ name: "Example Proprietor GmbH (fictional)", address: "Musterstraße 1, Munich", country: "DE" }];

function rel(months: number, now = new Date()): string {
  return addMonths(todayIso(now), months);
}

function step(phase: string, text: string, dates: [string, string][], result: string | null = null): RawProceduralStep {
  return {
    id: `MOCK_${phase}_${text}_${dates[0]?.[1] ?? ""}`.replace(/\W+/g, "_"),
    code: null,
    phase,
    texts: [{ type: "STEP_DESCRIPTION", text }],
    dates: dates.map(([type, date]) => ({ type, date })),
    result,
    extras: {},
  };
}

function base(num: string, title: string, grantMonthsAgo: number): RawRegister {
  const r = emptyRawRegister();
  const grant = rel(-grantMonthsAgo);
  r.applicationRef = { country: "EP", docNumber: `9${num.slice(-6)}0`, kind: null, date: rel(-grantMonthsAgo - 40) };
  r.publications = [
    { country: "EP", docNumber: num.replace("EP", ""), kind: "A1", date: rel(-grantMonthsAgo - 22) },
    { country: "EP", docNumber: num.replace("EP", ""), kind: "B1", date: grant },
  ];
  r.titles = [{ lang: "en", text: `[MOCK] ${title}` }];
  r.applicants = PROPRIETOR;
  r.priorities = [{ country: "US", docNumber: "000000000P", kind: "national", date: rel(-grantMonthsAgo - 52) }];
  r.grantDate = grant;
  r.statuses = [{ code: "8", text: "The patent has been granted", date: grant }];
  r.constituentsPresent = { biblio: true, proceduralSteps: true, events: true };
  return r;
}

const opp = (seq: number, name: string, rep: string, filed: string, status = "ADMISSIBLE") => ({
  name,
  address: null,
  country: null,
  sequence: seq,
  status,
  statusDate: filed,
  filingDate: filed,
  representative: { name: rep },
});

export interface MockScenario {
  label: string;
  raw: RawRegister;
}

export function getMockScenarios(now = new Date()): Record<string, MockScenario> {
  const R = (m: number) => rel(m, now);

  // 1 — No opposition filed
  const s1 = base("EP9000001", "Heat exchanger with laminar flow guide", 30);
  s1.oppositionDataPresent = true;
  s1.oppositionNotFiledPresent = true;
  s1.oppositionNotFiledDate = addMonths(s1.grantDate!, 10);
  s1.statuses.unshift({ code: "7", text: "No opposition filed within time limit", date: addMonths(s1.grantDate!, 10) });

  // 2 — Opposition pending, oral proceedings scheduled
  const s2 = base("EP9000002", "Battery electrode coating composition", 16);
  s2.oppositionDataPresent = true;
  s2.opponents = [
    opp(1, "Opponent Alpha AG (fictional)", "Rep. Office One", addMonths(s2.grantDate!, 8)),
    opp(2, "Opponent Beta Ltd (fictional)", "Rep. Office Two", addMonths(s2.grantDate!, 9)),
  ];
  s2.proceduralSteps = [
    step("opposition", "Reply of the patent proprietor to the notice(s) of opposition", [["DATE_OF_REPLY", addMonths(s2.grantDate!, 13)]]),
    step("opposition", "Summons to oral proceedings with preliminary opinion (annex to the summons)", [["DATE_OF_DISPATCH", R(-1)]]),
    step("opposition", "Oral proceedings", [["DATE_OF_ORAL_PROCEEDINGS", R(4)]]),
  ];
  s2.statuses.unshift({ code: null, text: "Opposition filed", date: addMonths(s2.grantDate!, 8) });

  // 3 — Appeal pending after revocation by the OD
  const s3 = base("EP9000003", "Antibody formulation for subcutaneous delivery", 40);
  s3.oppositionDataPresent = true;
  s3.opponents = [opp(1, "Opponent Gamma SA (fictional)", "Rep. Office Three", addMonths(s3.grantDate!, 9))];
  s3.proceduralSteps = [
    step("opposition", "Oral proceedings", [["DATE_OF_ORAL_PROCEEDINGS", R(-14)]]),
    step("opposition", "Minutes of the oral proceedings", [["DATE_OF_DISPATCH", R(-13)]]),
    step("opposition", "Decision of the opposition division: patent revoked", [["DATE_OF_DISPATCH", R(-12)]]),
    step("appeal", "Communication of the Board of Appeal pursuant to Article 15(1) RPBA (preliminary opinion)", [["DATE_OF_DISPATCH", R(-1)]]),
    step("appeal", "Oral proceedings", [["DATE_OF_ORAL_PROCEEDINGS", R(3)]]),
  ];
  s3.appeals = [
    {
      caseNumber: "T9001/25-3304", phase: "opposition", filingDate: R(-10), statementOfGroundsDate: R(-8),
      decisionDispatchDate: null, interlocutoryRevisionDate: null, appealFeeDate: null, decisionDate: null, result: null, texts: [],
    },
  ];
  s3.statuses.unshift({ code: null, text: "Appeal pending", date: R(-10) });

  // 4 — Finally revoked (appeal dismissed)
  const s4 = base("EP9000004", "Wireless charging coil arrangement", 72);
  s4.oppositionDataPresent = true;
  s4.opponents = [
    opp(1, "Opponent Delta Inc. (fictional)", "Rep. Office Four", addMonths(s4.grantDate!, 7)),
    opp(2, "Opponent Epsilon BV (fictional)", "Rep. Office Five", addMonths(s4.grantDate!, 9), "WITHDRAWN"),
  ];
  s4.opponents[1].statusDate = addMonths(s4.grantDate!, 20);
  s4.proceduralSteps = [
    step("opposition", "Decision of the opposition division: patent revoked", [["DATE_OF_DISPATCH", R(-40)]]),
  ];
  s4.appeals = [
    {
      caseNumber: "T9002/22-3502", phase: "opposition", filingDate: R(-38), statementOfGroundsDate: R(-36),
      decisionDispatchDate: R(-11), interlocutoryRevisionDate: null, appealFeeDate: null, decisionDate: R(-12),
      result: "APPEAL OF PROPRIETOR REJECTED", texts: [],
    },
  ];
  s4.revocationDate = R(-12);
  s4.statuses.unshift({ code: "4", text: "Patent revoked", date: R(-11) });

  // 5 — Remitted to the Opposition Division
  const s5 = base("EP9000005", "Process for recycling polyester fibres", 60);
  s5.oppositionDataPresent = true;
  s5.opponents = [opp(1, "Opponent Zeta Oy (fictional)", "Rep. Office Six", addMonths(s5.grantDate!, 8))];
  s5.proceduralSteps = [
    step("opposition", "Decision of the opposition division: patent revoked", [["DATE_OF_DISPATCH", R(-34)]]),
  ];
  s5.appeals = [
    {
      caseNumber: "T9003/23-3205", phase: "opposition", filingDate: R(-32), statementOfGroundsDate: R(-30),
      decisionDispatchDate: null, interlocutoryRevisionDate: null, appealFeeDate: null, decisionDate: R(-6),
      result: "DECISION SET ASIDE - REMITTAL TO THE FIRST INSTANCE", texts: [],
    },
  ];

  // 6 — Opposition period open
  const s6 = base("EP9000006", "Low-latency video codec", 3);

  // 7 — Two appeals; Board maintains patent in amended form
  const s7 = base("EP9000007", "Catalyst for ammonia synthesis", 84);
  s7.oppositionDataPresent = true;
  s7.opponents = [opp(1, "Opponent Eta KG (fictional)", "Rep. Office Seven", addMonths(s7.grantDate!, 9))];
  s7.proceduralSteps = [
    step("opposition", "Interlocutory decision of the opposition division: patent maintained in amended form", [["DATE_OF_DISPATCH", R(-48)]]),
  ];
  s7.appeals = [
    {
      caseNumber: "T9004/21-3301", phase: "opposition", filingDate: R(-46), statementOfGroundsDate: R(-44),
      decisionDispatchDate: null, interlocutoryRevisionDate: null, appealFeeDate: null, decisionDate: R(-10),
      result: "PATENT MAINTAINED IN AMENDED FORM", texts: [],
    },
  ];
  s7.maintainedAmendedDate = R(-8);
  s7.statuses.unshift({ code: null, text: "Patent maintained as amended", date: R(-8) });

  return {
    EP9000001: { label: "No opposition filed", raw: s1 },
    EP9000002: { label: "Opposition pending", raw: s2 },
    EP9000003: { label: "Appeal pending", raw: s3 },
    EP9000004: { label: "Finally revoked", raw: s4 },
    EP9000005: { label: "Remitted to Opposition Division", raw: s5 },
    EP9000006: { label: "Opposition period open", raw: s6 },
    EP9000007: { label: "Maintained as amended after appeal", raw: s7 },
  };
}

export function getMockRegister(epodoc: string, now = new Date()): MockScenario | null {
  return getMockScenarios(now)[epodoc] ?? null;
}
