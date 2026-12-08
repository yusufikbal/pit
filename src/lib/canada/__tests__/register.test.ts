import { describe, expect, it } from "vitest";
import snapshot from "../snapshot.json";
import {
  canadaRegulatory,
  parseCspHtml,
  parseInnovativeDrugsHtml,
  registerIngredients,
  validRegisters,
  type CspEntry,
  type HcRegisters,
  type InnovativeDrug,
} from "../register";

const reg: HcRegisters = {
  innovativeDrugs: { asOf: snapshot.innovativeDrugs.asOf, rows: snapshot.innovativeDrugs.rows as InnovativeDrug[] },
  csp: { asOf: snapshot.csp.asOf, rows: snapshot.csp.rows as CspEntry[] },
  source: "snapshot",
  retrievedAt: null,
};

// Shaped like the canada.ca pages: headings before tables, <br> in cells, footnote links.
const RICD_HTML = `
<h2 id="a3">Products for Human Use - Active Data Protection Period</h2>
<table class="table"><thead><tr>
<th>Medicinal<br>Ingredient(s) <sup id="fn1-rf"><a href="#fn1">Footnote 1</a></sup></th><th>Submission Number</th><th>Innovative Drug</th>
<th>Manufacturer</th><th>Drug(s) Containing<br>the Medicinal Ingredient / Variations</th><th>Notice of Compliance Date yyyy-mm-dd</th>
<th>6 Year<br>"No File"<br>Date</th><th>Pediatric Extension Yes/No</th><th>Data Protection Ends</th></tr></thead>
<tbody>
<tr><td>abemaciclib</td><td>215268</td><td>Verzenio</td><td>Eli Lilly Canada Inc.</td><td>N/A</td><td>2019-04-05</td><td>2025-04-05</td><td>N/A</td><td>2027-04-05</td></tr>
<tr><td>doravirine</td><td>212360</td><td>Pifeltro</td><td>Merck Canada Inc.</td><td>Delstrigo<br>Idvynso</td><td>2018-10-17</td><td>2024-10-17</td><td>Yes</td><td>2027-04-17</td></tr>
</tbody></table>
<h2>Products for Human Use - Expired Data Protection Period</h2>
<table><tr><th>Medicinal Ingredient(s)</th><th>Submission Number</th><th>Innovative Drug</th><th>Manufacturer</th><th>Drug(s) Containing the Medicinal Ingredient / Variations</th><th>Notice of Compliance Date yyyy-mm-dd</th><th>6 Year "No File" Date</th><th>Pediatric Extension Yes/No</th><th>Data Protection Ends</th></tr>
<tr><td>dolutegravir sodium</td><td>161084</td><td>Tivicay</td><td>ViiV Healthcare ULC</td><td>Triumeq<br>Juluca<br>Dovato</td><td>2013-10-31</td><td>2019-10-31</td><td>Yes</td><td>2022-05-01</td></tr>
</table>
<h2>Products for Veterinary Use - Active Data Protection Period</h2>
<table><tr><th>Medicinal Ingredient(s)</th><th>Submission Number</th><th>Innovative Drug</th><th>Manufacturer</th><th>Drug(s) Containing the Medicinal Ingredient / Variations</th><th>Notice of Compliance Date</th><th>6 Year "No File" Date</th><th>Data Protection Ends</th></tr>
<tr><td>vatinoxan hydrochloride</td><td>256567</td><td>Zenalpha</td><td>Dechra</td><td>N/A</td><td>2023-05-01</td><td>2029-05-01</td><td>2031-05-01</td></tr>
</table>`;

const CSP_HTML = `
<h2>Certificates of Supplementary Protection and Applications - Human Use</h2>
<table><thead><tr><th>Certificate of Supplementary Protection (CSP) and/or Application Number</th><th>Medicinal Ingredient(s)</th>
<th>New Drug Submission (NDS) Number</th><th>Patent Number</th><th>Patent Expiry Date<br>yyyy-mm-dd</th><th>Application Status</th>
<th>CSP Term Begins<br>yyyy-mm-dd</th><th>CSP Term Ends<br>yyyy-mm-dd</th></tr></thead><tbody>
<tr><td>900051</td><td>dolutegravir (dolutegravir sodium) / lamivudine</td><td>220275</td><td>3003988</td><td>2031-01-24</td><td>Issued</td><td>2031-01-25</td><td>2033-01-24</td></tr>
<tr><td>900031</td><td>rivaroxaban</td><td>211611</td><td>2451258</td><td>2022-06-07</td><td>Refused</td><td></td><td></td></tr>
</tbody></table>
<h2>Certificates of Supplementary Protection and Applications - Veterinary Use</h2>
<table><tr><th>CSP and/or<br>Application Number</th><th>Medicinal Ingredient(s)</th><th>New Drug Submission (NDS) Number</th><th>Patent Number</th><th>Patent Expiry Date</th><th>Application Status</th><th>CSP Term Begins</th><th>CSP Term Ends</th></tr>
<tr><td>900123</td><td>velagliflozin</td><td>265785</td><td>2930034</td><td>2034-12-15</td><td>Issued</td><td>2034-12-16</td><td>2036-12-15</td></tr></table>`;

describe("Health Canada registers", () => {
  it("reads the human-use data protection tables (active and expired), not veterinary", () => {
    const rows = parseInnovativeDrugsHtml(RICD_HTML);
    expect(rows.map((r) => r.ingredients)).toEqual(["abemaciclib", "doravirine", "dolutegravir sodium"]);
    expect(rows[1]).toMatchObject({ variations: "Delstrigo, Idvynso", pediatric: true, ends: "2027-04-17", active: true, noFile: "2024-10-17" });
    expect(rows[2]).toMatchObject({ active: false, drug: "Tivicay", noc: "2013-10-31" });
  });

  it("reads the human-use CSP table", () => {
    const rows = parseCspHtml(CSP_HTML);
    expect(rows.map((r) => r.csp)).toEqual(["900051", "900031"]);
    expect(rows[0]).toMatchObject({ patent: "3003988", status: "Issued", ends: "2033-01-24" });
    expect(rows[1]).toMatchObject({ status: "Refused", begins: null, ends: null });
  });

  it("splits register ingredients and drops salts in parentheses", () => {
    expect(registerIngredients("dolutegravir (dolutegravir sodium) / lamivudine")).toEqual(["dolutegravir", "lamivudine"]);
    expect(registerIngredients("elvitegravir, cobicistat")).toEqual(["elvitegravir", "cobicistat"]);
  });

  it("snapshot is complete and well-formed", () => {
    expect(validRegisters(reg.innovativeDrugs.rows, reg.csp.rows)).toBe(true);
    expect(reg.innovativeDrugs.rows.length).toBeGreaterThan(600);
  });

  it("matches a combination: data protection per ingredient, CSP for the combination", () => {
    const c = canadaRegulatory(["Dolutegravir", "Lamivudine"], reg);
    expect(c.dataProtection.map((m) => m.row.drug)).toContain("Tivicay");
    expect(c.notListed).toEqual(["Lamivudine"]);
    expect(c.csp[0]).toMatchObject({ exact: true, row: { csp: "900051", ends: "2033-01-24" } });
  });

  it("does not match a different molecule of the same class", () => {
    const c = canadaRegulatory(["empagliflozin"], reg);
    expect(c.dataProtection.every((m) => /empagliflozin/i.test(m.row.ingredients))).toBe(true);
    expect(c.csp).toEqual([]);
  });
});
