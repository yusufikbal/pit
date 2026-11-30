/**
 * DEMO DATA — EP2962690 (EP15177140), transcribed by hand from European Patent
 * Register extracts ("About this file", "Event history", "Legal status")
 * printed on 30.11.2026 and provided by the user.
 *
 * This is a static snapshot, NOT live EPO data. It is only served in Demo
 * mode and is always labelled as such. Values are copied as printed; nothing
 * is inferred. Where the printout gives no value, the field is left empty.
 *
 * Note on dates: for opponents the Register shows two dates per opponent
 * ("01 03.10.2019 07.10.2019 ADMISSIBLE"): the first is used as the filing
 * date, the second as the date of the status entry.
 */
import { emptyRawRegister, type RawAppeal, type RawProceduralStep, type RawRegister } from "../epo/registerModel";

export const EP2962690_SNAPSHOT_DATE = "2026-11-30";

const opp = (
  seq: number,
  name: string,
  country: string,
  filingDate: string,
  statusDate: string,
  representative: string,
) => ({
  name,
  address: null,
  country,
  sequence: seq,
  status: "ADMISSIBLE",
  statusDate,
  filingDate,
  representative: { name: representative },
});

const step = (phase: string, text: string, dateType: string, date: string): RawProceduralStep => ({
  id: `SNAPSHOT_${phase}_${date}_${text}`.replace(/\W+/g, "_"),
  code: null,
  phase,
  texts: [{ type: "STEP_DESCRIPTION", text }],
  dates: [{ type: dateType, date }],
  result: null,
  extras: {},
});

const appeal = (filingDate: string, feeDate: string | null, groundsDate: string | null): RawAppeal => ({
  caseNumber: "T0295/22-3307",
  phase: "opposition",
  filingDate,
  appealFeeDate: feeDate,
  statementOfGroundsDate: groundsDate,
  decisionDate: "2024-11-20",
  decisionDispatchDate: "2025-01-20",
  interlocutoryRevisionDate: null,
  result: "REVOCATION OF THE PATENT",
  texts: [],
});

export function ep2962690(): RawRegister {
  const r = emptyRawRegister();
  r.applicationRef = { country: "EP", docNumber: "15177140", kind: null, date: "2003-03-20" };
  r.publications = [
    { country: "EP", docNumber: "2962690", kind: "A1", date: "2016-01-06" },
    { country: "EP", docNumber: "2962690", kind: "B1", date: "2019-01-16" },
  ];
  r.titles = [
    {
      lang: "en",
      text: "(+)-2-[1-(3-ETHOXY-4-METHOXYPHENYL)-2-METHYLSULFONYLETHYL]-4-ACETYLAMINOISOINDOLINE-1,3-DIONE: METHODS OF USING AND COMPOSITIONS THEREOF",
    },
    {
      lang: "de",
      text: "(+)-2-[1-(3-ETHOXY-4-METHOXYPHENYL)-2-METHYLSULFONYLETHYL]-4-ACETYLAMINOISOINDOLIN-1,3-DION: ZUGEHÖRIGE VERWENDUNGSVERFAHREN UND ZUSAMMENSETZUNGEN",
    },
  ];
  r.applicants = [{ name: "Amgen (Europe) GmbH", address: "Floor 6-8, Suurstoffi 22, 6343 Risch-Rotkreuz", country: "CH" }];
  r.priorities = [
    { country: "US", docNumber: "20020366515P", kind: "national", date: "2002-03-20" },
    { country: "US", docNumber: "20030438450P", kind: "national", date: "2003-01-07" },
  ];
  r.grantDate = "2019-01-16";
  r.statuses = [{ code: "4", text: "Patent revoked", date: "2025-01-22" }];

  r.oppositionDataPresent = true;
  r.opponents = [
    opp(1, "Teva Pharmaceutical Industries Ltd.", "IL", "2019-10-03", "2019-10-07", "D Young & Co LLP"),
    opp(2, "Hoffmann Eitle Patent- und Rechtsanwälte Partnerschaftsgesellschaft mbB", "DE", "2019-10-10", "2019-10-14", "Hoffmann Eitle Patent- und Rechtsanwälte PartmbB"),
    opp(3, "Accord Healthcare Ltd", "GB", "2019-10-10", "2019-10-14", "Hoffmann Eitle Patent- und Rechtsanwälte PartmbB"),
    opp(4, "ZAKLADY FARMACEUTYCZNE POLPHARMA S.A.", "PL", "2019-10-11", "2019-10-17", "Isarpatent Patent- und Rechtsanwälte Barth Charles Hassa Peckmann & Partner mbB"),
    opp(5, "Generics (UK) Ltd", "GB", "2019-10-11", "2019-10-18", "Elkington and Fife LLP"),
    opp(6, "Sanovel Ilaç Sanayi Ve Ticaret Anonim Sirketi", "TR", "2019-10-15", "2019-10-23", "Wuesthoff & Wuesthoff (Sonnenhauser, Thomas Martin)"),
    opp(7, "Hexal AG", "DE", "2019-10-15", "2019-10-23", "TER MEER und Partner mbB"),
    opp(8, "Química Sintética, S.A.", "ES", "2019-10-15", "2019-10-23", "Dr. Schön, Neymeyr & Partner mbB (Schön, Christoph)"),
    opp(9, "Cipla Ltd", "IN", "2019-10-16", "2019-10-23", "dompatent Partnerschaft von Patentanwälten und Rechtsanwälten mbB"),
    opp(10, "Zentiva k.s.", "CZ", "2019-10-16", "2019-10-23", "Hoffmann Eitle Patent- und Rechtsanwälte PartmbB"),
    opp(11, "KRKA, d.d., Novo mesto", "SI", "2019-10-16", "2019-10-23", "Hoefer & Partner Patentanwälte mbB"),
    opp(12, "Dr. Reddy's Laboratories Limited", "IN", "2019-10-16", "2019-10-23", "Hamm&Wittkopp Patentanwälte PartmbB"),
    opp(13, "Alfred E. Tiefenbacher (GmbH & Co. KG)", "DE", "2019-10-16", "2019-10-23", "Hamm&Wittkopp Patentanwälte PartmbB"),
    opp(14, "STADA Arzneimittel AG", "DE", "2019-10-16", "2019-10-23", "Hamm&Wittkopp Patentanwälte PartmbB"),
    opp(15, "Galenicum Health S.L.U.", "ES", "2019-10-16", "2019-10-23", "Galenicum Health S.L.U."),
  ];

  // Revocation: "Legal effect of revocation of patent 20.11.2024 [2025/09]"
  r.revocationDate = "2024-11-20";

  // Twelve appeals filed under one case number (Register: "Appeal following opposition").
  r.appeals = [
    appeal("2022-02-01", "2022-02-01", "2022-05-25"),
    appeal("2022-02-08", "2022-02-08", "2022-05-26"),
    appeal("2022-02-10", "2022-02-10", "2022-05-30"),
    appeal("2022-02-17", "2022-02-17", "2022-05-30"),
    appeal("2022-03-03", "2022-03-03", "2022-05-24"),
    appeal("2022-03-03", "2022-03-03", "2022-05-23"),
    appeal("2022-03-09", "2022-03-09", "2022-04-27"),
    appeal("2022-03-14", "2022-03-14", "2022-05-30"),
    appeal("2022-03-16", "2022-03-16", "2022-05-27"),
    appeal("2022-03-18", "2022-03-18", "2022-05-30"),
    appeal("2022-03-21", "2022-03-21", "2022-05-30"),
    appeal("2022-03-29", null, null), // printout lists no fee payment or statement of grounds for this appeal
  ];

  r.petitions = [
    {
      number: "R0006/25",
      appealNumber: "T0295/22-3307",
      petitioner: "APPR",
      filingDate: "2025-03-20",
      decisionDate: "2025-09-12",
      decisionText:
        "Petition for review obviously inadmissible (not deemed to be filed) or simultaneously obviously inadmissible and obviously unsubstantiated.",
    },
  ];

  r.proceduralSteps = [
    step("opposition", "Invitation to proprietor to file observations on the notice of opposition", "DATE_OF_DISPATCH", "2019-12-10"),
    step("opposition", "Reply of patent proprietor to notice(s) of opposition", "DATE_OF_REPLY", "2020-08-19"),
    step("opposition", "Date of oral proceedings", "DATE_OF_ORAL_PROCEEDINGS", "2021-12-01"),
    step("opposition", "Despatch of minutes of oral proceedings", "DATE_OF_DISPATCH", "2022-01-19"),
    step("opposition", "Despatch of interlocutory decision in opposition", "DATE_OF_DISPATCH", "2022-01-19"),
    step("opposition", "Despatch of communication that the patent will be revoked", "DATE_OF_DISPATCH", "2025-01-20"),
    step("appeal", "Date of oral proceedings", "DATE_OF_ORAL_PROCEEDINGS", "2024-11-19"),
  ];

  // Bulletin events from the "Event history" printout (opposition/appeal related).
  const ev = (date: string, text: string, gazetteNumber: string | null = null, gazetteDate: string | null = null) => ({
    id: `SNAPSHOT_EV_${date}_${text}`.replace(/\W+/g, "_"),
    code: null,
    date,
    text,
    gazetteNumber,
    gazetteDate,
  });
  r.events = [
    ev("2018-12-14", "(Expected) grant", "2019/03", "2019-01-16"),
    ev("2019-10-11", "Opposition filed", "2019/46", "2019-11-13"),
    ev("2019-10-18", "Opposition filed", "2019/47", "2019-11-20"),
    ev("2019-10-25", "Opposition filed", "2019/48", "2019-11-27"),
    ev("2022-01-20", "New entry: Despatch of interlocutory decision"),
    ev("2024-11-22", "New entry: Decision (+date) in appeal procedure"),
    ev("2025-01-24", "Revocation of patent", "2025/09", "2025-02-26"),
    ev("2025-11-14", "Petition for review: decision", "2025/51", "2025-12-17"),
  ];

  r.constituentsPresent = { biblio: true, proceduralSteps: true, events: true };
  return r;
}
