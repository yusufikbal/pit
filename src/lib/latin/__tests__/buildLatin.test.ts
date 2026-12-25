import { describe, expect, it } from "vitest";
import type { DocRef, FamilyMember, LegalEvent, PatentFamily } from "../../epo/familyParser";
import { buildLatinResult, deriveStatus } from "../buildLatin";

/** Abridged from the live OPS family response for EP2922553 (events as returned by INPADOC). */
const doc = (country: string, docNumber: string, kind: string | null, date: string | null): DocRef => ({ country, docNumber, kind, date });
const ev = (date: string, code: string, description: string, text: string[] = []): LegalEvent => ({ date, code, description, influence: null, text });
const PCT = doc("WO", "2014IB01234", "W", "2014-09-04");
const PRIO = doc("IN", "3200MUM2013", "A", "2013-10-04");
const member = (pub: DocRef, app: DocRef, priorities: DocRef[], legal: LegalEvent[] = []): FamilyMember => ({
  familyId: "1",
  publication: pub,
  application: app,
  priorities,
  legal,
});

const family: PatentFamily = {
  totalResultCount: 7,
  legalRequested: true,
  members: [
    member(doc("EP", "2922553", "B1", "2026-05-06"), doc("EP", "14802944", "A", "2014-09-04"), [PRIO, PCT]),
    member(doc("BR", "112015018252", "A2", "2017-07-18"), doc("BR", "112015018252", "A", "2014-09-04"), [PRIO, PCT], [
      ev("2018-01-23", "B07D", "TECHNICAL EXAMINATION (OPINION) RELATED TO ARTICLE 229 OF INDUSTRIAL PROPERTY LAW [CHAPTER 7.4 PATENT GAZETTE]"),
      ev("2022-12-06", "B09A", "DECISION: INTENTION TO GRANT [CHAPTER 9.1 PATENT GAZETTE]"),
      ev("2023-01-10", "B16A", "PATENT OR CERTIFICATE OF ADDITION OF INVENTION GRANTED [CHAPTER 16.1 PATENT GAZETTE]"),
      ev("2023-07-18", "B17A", "NOTIFICATION OF ADMINISTRATIVE NULLITY (PATENTEE HAS 60 DAYS TIME TO REPLY TO THIS NOTIFICATION)"),
      ev("2024-10-15", "B22O", "OTHER MATTERS RELATED TO PATENTS AND CERTIFICATES OF ADDITION OF INVENTION: LEGAL ACTION CONCERNING PATENT"),
    ]),
    member(doc("BR", "112015018252", "B1", "2023-01-10"), doc("BR", "112015018252", "A", "2014-09-04"), [PRIO, PCT]),
    member(doc("BR", "112020016817", "A2", "2020-12-15"), doc("BR", "112020016817", "A", "2019-02-22"), [doc("IN", "201821006999", "A", "2018-02-23")], [
      ev("2026-05-05", "B09B", "PATENT APPLICATION REFUSED [CHAPTER 9.2 PATENT GAZETTE]"),
      ev("2026-07-07", "B12B", "APPEAL AGAINST REFUSAL [CHAPTER 12.2 PATENT GAZETTE]"),
    ]),
    member(doc("MX", "2015013965", "A", "2016-02-10"), doc("MX", "2015013965", "A", "2014-09-04"), [PRIO, PCT], [
      ev("2016-11-14", "GB", "TRANSFER OR RIGHTS"),
      ev("2019-08-30", "FG", "CONCESION"),
    ]),
    member(doc("MX", "367674", "B", "2019-08-30"), doc("MX", "2015013965", "A", "2014-09-04"), [PRIO, PCT]),
    member(doc("CO", "2020010335", "A2", "2020-11-10"), doc("CO", "2020010335", "A", "2020-08-21"), [doc("IN", "201821006999", "A", "2018-02-23")]),
  ],
};

describe("buildLatinResult", () => {
  const r = buildLatinResult(family, "EP2922553B1", "2922553");

  it("groups publications per national application and separates direct counterparts", () => {
    expect(r.familySize).toBe(7);
    expect(r.countries).toEqual(["BR", "CO", "MX"]);
    expect(r.direct.map((a) => a.applicationNumber)).toEqual(["BR 112015018252", "MX 2015013965"]);
    expect(r.related.map((a) => a.applicationNumber)).toEqual(["BR 112020016817", "CO 2020010335"]);
    const br = r.direct[0];
    expect(br.publications.map((p) => p.number)).toEqual(["BR112015018252A2", "BR112015018252B1"]);
  });

  it("Brazil: granted, with nullity and legal action flags; term from the filing date", () => {
    const br = r.direct[0];
    expect(br.status).toMatchObject({ code: "granted", date: "2023-01-10", verified: true });
    expect(br.status.basis).toMatch(/B16A/);
    expect(br.flags).toMatchObject([
      { kind: "nullity", label: "Administrative nullity requested", date: "2023-07-18" },
      { kind: "litigation", label: "Court action recorded", date: "2024-10-15" },
    ]);
    expect(br.termEnd).toBe("2034-09-04");
    expect(br.office?.name).toBe("INPI Brasil");
  });

  it("Mexico: grant from the CONCESION event", () => {
    expect(r.direct[1].status).toMatchObject({ code: "granted", date: "2019-08-30" });
  });

  it("refusal followed by an appeal → appeal pending", () => {
    const br2 = r.related.find((a) => a.country === "BR")!;
    expect(br2.status.code).toBe("refusal-appealed");
    // still pending, so the term end is kept
    expect(br2.termEnd).toBe("2039-02-22");
  });

  it("no events and no grant publication → status not available", () => {
    const co = r.related.find((a) => a.country === "CO")!;
    expect(co.status).toMatchObject({ code: "published", verified: false });
  });
});

describe("deriveStatus", () => {
  it("the latest status event wins (grant cancelled, then re-granted)", () => {
    const s = deriveStatus(
      [
        ev("2025-07-15", "B16A", "PATENT OR CERTIFICATE OF ADDITION OF INVENTION GRANTED [CHAPTER 16.1 PATENT GAZETTE]"),
        ev("2026-03-10", "B16D", "GRANT OF PATENT OR CERTIFICATE OF ADDITION OF INVENTION CANCELLED"),
        ev("2026-05-05", "B09X", "REPUBLICATION OF THE DECISION TO GRANT [CHAPTER 9.1.3 PATENT GAZETTE]"),
        ev("2026-05-26", "B16A", "PATENT OR CERTIFICATE OF ADDITION OF INVENTION GRANTED [CHAPTER 16.1 PATENT GAZETTE]"),
      ],
      [],
    );
    expect(s).toMatchObject({ code: "granted", date: "2026-05-26" });
    expect(deriveStatus([ev("2026-03-10", "B16D", "GRANT OF PATENT OR CERTIFICATE OF ADDITION OF INVENTION CANCELLED")], []).code).toBe("grant-cancelled");
  });

  it("grant publication (kind B) counts when no event decides", () => {
    expect(deriveStatus([], [{ number: "MX384555B", kind: "B", date: "2025-03-14" }])).toMatchObject({ code: "granted", basis: "grant publication MX384555B" });
  });

  it("events without a decision → status not determined, not verified", () => {
    expect(deriveStatus([ev("2022-07-12", "B06A", "PATENT APPLICATION PROCEDURE SUSPENDED [CHAPTER 6.1 PATENT GAZETTE]")], [])).toMatchObject({
      code: "undetermined",
      verified: false,
    });
  });
});

describe("PIT Canada", () => {
  const withCa: PatentFamily = {
    ...family,
    members: [
      ...family.members,
      member(doc("CA", "2926129", "A1", "2015-04-09"), doc("CA", "2926129", "A", "2014-09-04"), [PRIO, PCT]),
      member(doc("CA", "2926129", "C", "2023-03-21"), doc("CA", "2926129", "A", "2014-09-04"), [PRIO, PCT]),
    ],
  };

  it("lists only Canadian members; an issued patent (kind C) counts as grant", () => {
    const r = buildLatinResult(withCa, "EP2922553B1", "2922553", new Date(), "canada");
    expect(r.region).toBe("canada");
    expect(r.countries).toEqual(["CA"]);
    expect(r.related).toHaveLength(0);
    expect(r.direct).toHaveLength(1);
    const ca = r.direct[0];
    expect(ca.publications.map((p) => p.number)).toEqual(["CA2926129A1", "CA2926129C"]);
    expect(ca.status).toMatchObject({ code: "granted", date: "2023-03-21", basis: "grant publication CA2926129C" });
    expect(ca.termEnd).toBe("2034-09-04");
    expect(ca.office?.name).toBe("CIPO");
  });

  it("the Latin region does not include Canada", () => {
    expect(buildLatinResult(withCa, "EP2922553B1", "2922553").countries).toEqual(["BR", "CO", "MX"]);
  });
});

describe("Canadian events (CA3023355: CIPO 'Deemed Abandoned and Beyond the Period of Reinstatement')", () => {
  it("FZDE counts as abandoned even when its description is unknown; no term end; CIPO number search linked", () => {
    const fam: PatentFamily = {
      ...family,
      members: [
        ...family.members,
        member(doc("CA", "3023355", "A1", "2019-01-03"), doc("CA", "3023355", "A", "2018-06-28"), [doc("IN", "201621022071", "A", "2016-06-28")], [
          ev("2018-11-07", "EEER", "EXAMINATION REQUEST"),
          ev("2022-08-11", "FZDE", ""),
        ]),
      ],
    };
    const r = buildLatinResult(fam, "EP2922553B1", "2922553", new Date(), "canada");
    const ca = [...r.direct, ...r.related].find((a) => a.applicationNumber === "CA 3023355")!;
    expect(ca.status).toMatchObject({ code: "withdrawn", label: "Withdrawn / abandoned", date: "2022-08-11", verified: true });
    expect(ca.termEnd).toBeNull();
    expect(ca.office?.url).toBe("https://www.ic.gc.ca/opic-cipo/cpd/eng/search/number.html");
  });

  it.each([
    ["DEEMED ABANDONED AND BEYOND THE PERIOD OF REINSTATEMENT", "withdrawn"],
    ["DISCONTINUED", "withdrawn"],
    ["DEAD APPLICATION", "withdrawn"],
    ["LAPSED - FEES NOT PAID", "lapsed"],
    ["EXPIRED", "lapsed"],
    ["DISCONTINUED APPLICATION REINSTATED", "undetermined"],
  ])("%s → %s", (description, code) => {
    expect(deriveStatus([ev("2022-08-11", "X", description)], [], "CA").code).toBe(code);
  });
});
