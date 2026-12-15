import { describe, expect, it } from "vitest";
import { claimExcerpt, claimType } from "../patentType";

describe("patent type from claim 1", () => {
  it.each([
    // Molecule patents
    ["1. A compound of formula (I) wherein R1 is hydrogen or a pharmaceutically acceptable salt thereof.", "compound"],
    ["trans-4-{2-[4-(2,3-dichlorophenyl)-piperazin-1-yl]-ethyl}-N,N-dimethylcarbamoyl-cyclohexylamine or a pharmaceutically acceptable salt thereof.", "compound"],
    ["Compounds of the general formula (I) [[IMG:1]] and their salts.", "compound"],
    ["An isolated antibody that binds to human PD-1 comprising a heavy chain variable region …", "compound"],
    ["Verbindung der Formel (I) oder ein pharmazeutisch annehmbares Salz davon.", "compound"],
    ["Composé de formule (I) ou un sel pharmaceutiquement acceptable de celui-ci.", "compound"],
    // Formulations (cariprazine EP2317852: pharmaceutical formulations containing dopamine receptor ligands)
    ["A pharmaceutical formulation comprising trans-4-{2-[4-(2,3-dichlorophenyl)-piperazin-1-yl]-ethyl}-N,N-dimethylcarbamoyl-cyclohexylamine hydrochloride and a pharmaceutically acceptable excipient.", "formulation"],
    ["A solid oral dosage form comprising 5 mg of apixaban …", "formulation"],
    ["Pharmaceutical composition comprising olopatadine and mometasone furoate.", "formulation"],
    ["Pharmazeutische Zusammensetzung, umfassend …", "formulation"],
    // Salts and crystals
    ["Crystalline form I of compound X characterised by an X-ray powder diffraction pattern …", "salt-crystal"],
    ["A hydrochloride salt of trans-4-… in crystalline form.", "salt-crystal"],
    // Uses
    ["Use of cariprazine for the manufacture of a medicament for the treatment of negative symptoms …", "use"],
    ["Cariprazine or a pharmaceutically acceptable salt thereof for use in the treatment of negative symptoms of schizophrenia.", "use"],
    ["A method of treating schizophrenia comprising administering …", "use"],
    // Processes
    ["A process for the preparation of a compound of formula (I) comprising …", "process"],
    ["Verfahren zur Herstellung einer Verbindung der Formel (I) …", "process"],
  ])("%s → %s", (claim, type) => {
    expect(claimType(claim)).toBe(type);
  });

  it("a composition of a combination", () => {
    expect(claimType("A pharmaceutical composition comprising a combination of olopatadine and mometasone.", true)).toBe("combination");
  });

  it("excerpt", () => {
    const e = claimExcerpt("1. A pharmaceutical formulation comprising [[IMG:1]] a very long text " + "x ".repeat(200), 60);
    expect(e.startsWith("A pharmaceutical formulation comprising a very long text")).toBe(true);
    expect(e.endsWith(" …")).toBe(true);
    expect(e.length).toBeLessThanOrEqual(62);
  });
});
