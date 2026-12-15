import { describe, expect, it } from "vitest";
import { jurisdiction, JURISDICTIONS, nationalPhaseDeadline, parisPriorityDeadline, pctAvailable } from "../registry";

describe("jurisdiction registry (WIPO data of 15.12.2026)", () => {
  it("covers every country PIT shows, Nicaragua included", () => {
    for (const c of ["TR", "US", "CA", "AR", "BO", "BR", "CL", "CO", "CR", "CU", "DO", "EC", "GT", "HN", "MX", "NI", "PA", "PE", "PY", "SV", "UY", "VE"])
      expect(JURISDICTIONS[c], c).toBeDefined();
  });

  it("national phase time limits differ by country (no universal 30 months)", () => {
    expect(nationalPhaseDeadline("BR", "2020-02-17", "2021-02-17")!.date).toBe("2022-08-17");
    expect(nationalPhaseDeadline("NI", "2020-02-17", "2021-02-17")!.date).toBe("2022-08-17");
    expect(nationalPhaseDeadline("CO", "2020-02-17", "2021-02-17")!.date).toBe("2022-09-17");
    expect(nationalPhaseDeadline("CR", "2020-02-17", "2021-02-17")!.months).toBe(31);
    expect(nationalPhaseDeadline("TR", "2020-02-17", "2021-02-17")!.lateEntry).toBe("2022-11-17");
  });

  it("test 27: no PCT route where the country was not bound on the international filing date", () => {
    // Uruguay: bound since 07.01.2025.
    expect(pctAvailable("UY", "2024-06-01")).toBe(false);
    expect(nationalPhaseDeadline("UY", "2023-06-01", "2024-06-01")).toBeNull();
    expect(pctAvailable("UY", "2025-03-01")).toBe(true);
    expect(pctAvailable("AR", "2025-03-01")).toBe(false);
  });

  it("reinstatement (Rule 49.6) is a conditional window, not an extension; not where incompatibility was notified", () => {
    expect(nationalPhaseDeadline("BR", "2020-02-17", "2021-02-17")!.reinstatementUntil).toBe("2023-08-17");
    expect(nationalPhaseDeadline("NI", "2020-02-17", "2021-02-17")!.reinstatementUntil).toBe("2023-08-17");
    expect(nationalPhaseDeadline("MX", "2020-02-17", "2021-02-17")!.reinstatementUntil).toBeNull();
    // Canada: national late entry up to 42 months instead.
    const ca = nationalPhaseDeadline("CA", "2020-02-17", "2021-02-17")!;
    expect(ca.lateEntry).toBe("2023-08-17");
    expect(ca.reinstatementUntil).toBeNull();
  });

  it("test 22: Paris priority year for direct filings (non-PCT countries too)", () => {
    expect(parisPriorityDeadline("AR", "2026-05-01")).toBe("2027-05-01");
    expect(jurisdiction("AR")!.pctSince).toBeNull();
  });
});
