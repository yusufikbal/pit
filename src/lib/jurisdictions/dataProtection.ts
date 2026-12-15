/**
 * Regulatory data protection for new (small-molecule) human medicines in Latin America: the legal
 * rule and its basis. The start date (local marketing approval) is not in PIT's sources, so the
 * rule is shown, not a date. Countries PIT has no reliable rule for are left out (never guessed).
 */
export interface DataProtectionRule {
  years: number | null;
  rule: string;
  basis: string;
}

const CAFTA = "CAFTA-DR art. 15.10 (5 years for new pharmaceutical products)";

export const LA_DATA_PROTECTION: Record<string, DataProtectionRule> = {
  BR: { years: null, rule: "No regulatory data protection for human medicines", basis: "Law 10.603/2002 covers veterinary and agrochemical products only" },
  AR: { years: null, rule: "No data exclusivity period", basis: "Law 24.766: test data kept confidential; similar products may be approved" },
  MX: { years: 5, rule: "5 years from approval in Mexico", basis: "USMCA art. 20.48; COFEPRIS practice for new chemical entities" },
  CO: { years: 5, rule: "5 years from approval in Colombia", basis: "Decree 2085/2002" },
  CL: { years: 5, rule: "5 years from approval in Chile", basis: "Law 19.039 arts. 89–91" },
  PE: { years: 5, rule: "5 years from approval in Peru", basis: "Legislative Decree 1072 (2008)" },
  PA: { years: 5, rule: "5 years from approval in Panama", basis: "US–Panama TPA art. 15.10" },
  CR: { years: 5, rule: "5 years from approval in Costa Rica", basis: CAFTA },
  DO: { years: 5, rule: "5 years from approval in the Dominican Republic", basis: CAFTA },
  GT: { years: 5, rule: "5 years from approval in Guatemala", basis: CAFTA },
  HN: { years: 5, rule: "5 years from approval in Honduras", basis: CAFTA },
  SV: { years: 5, rule: "5 years from approval in El Salvador", basis: CAFTA },
  NI: { years: 5, rule: "5 years from approval in Nicaragua", basis: CAFTA },
};
