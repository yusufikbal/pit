import { describe, expect, it } from "vitest";
import { designationsFor, parseOrphanRows } from "../orphan";

const rows = [
  ["Content type:", "Orphan designation"],
  [],
  ["Medicine name", "Related EMA product number", "Active substance", "Date of designation / refusal", "Intended use", "EU designation number", "Status", "First published date", "Last updated date", "Orphan designation URL"],
  [null, null, "risdiplam", "26/02/2019", "Treatment of spinal muscular atrophy", "EU/3/19/2145", "Withdrawn", "09/04/2019", "12/09/2023", "https://www.ema.europa.eu/en/medicines/human/orphan-designations/eu-3-19-2145"],
  ["Voxzogo", "EMEA/H/C/005475", "vosoritide", "26/05/2015", "Treatment of achondroplasia", "EU/3/15/1493", "Positive", null, null, null],
];

describe("EMA orphan designations", () => {
  const all = parseOrphanRows(rows);
  it("reads the report", () => {
    expect(all).toHaveLength(2);
    expect(all[0]).toMatchObject({ substance: "risdiplam", date: "2019-02-26", number: "EU/3/19/2145", status: "Withdrawn" });
    expect(all[1]).toMatchObject({ medicine: "Voxzogo", status: "Positive" });
  });
  it("finds the designations of a medicine's substances", () => {
    expect(designationsFor(["Vosoritide"], all).map((d) => d.number)).toEqual(["EU/3/15/1493"]);
    expect(designationsFor(["Dolutegravir"], all)).toEqual([]);
  });
});
