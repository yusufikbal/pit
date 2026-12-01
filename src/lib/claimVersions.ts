import { compareIso } from "./dates";
import type { LegalStatusCode, PatentPublication } from "./types";

/** Publication kinds that carry claims (A3 = search report only). */
export const CLAIM_BEARING_KINDS = ["A1", "A2", "B1", "B2", "B3"];

export type ClaimVersionState = "latest" | "superseded" | "application" | "revoked";

export interface ClaimVersion extends PatentPublication {
  /** What the claim set is, e.g. "As granted". */
  label: string;
  legalBasis: string | null;
  state: ClaimVersionState;
}

const LABEL: Record<string, { label: string; basis: string | null }> = {
  A1: { label: "Application as published", basis: "Art. 93 EPC" },
  A2: { label: "Application as published", basis: "Art. 93 EPC" },
  B1: { label: "As granted", basis: "Art. 98 EPC" },
  B2: { label: "As amended in opposition", basis: "Art. 103 EPC" },
  B3: { label: "As limited", basis: "Art. 105c EPC" },
};

/**
 * The claim sets of a patent, one per claim-bearing EP publication, with the
 * date each was published. PIT-derived: which text is the latest published
 * one, and which are superseded. The Register's national validity is not
 * covered.
 */
export function claimVersions(publications: PatentPublication[], status: LegalStatusCode): ClaimVersion[] {
  const pubs = publications
    .filter((p) => CLAIM_BEARING_KINDS.includes(p.kind))
    .sort((a, b) => compareIso(a.date, b.date) || a.kind.localeCompare(b.kind));
  const bs = pubs.filter((p) => p.kind.startsWith("B"));
  const latestB = bs.at(-1) ?? null;
  return pubs.map((p) => {
    const { label, basis } = LABEL[p.kind] ?? { label: p.kind, basis: null };
    let state: ClaimVersionState;
    if (p.kind.startsWith("A")) state = bs.length ? "superseded" : "application";
    else if (p !== latestB) state = "superseded";
    else state = status === "FINALLY_REVOKED" ? "revoked" : "latest";
    return { ...p, label, legalBasis: basis, state };
  });
}

/** The version shown first: the latest B publication, else the latest A publication. */
export function defaultClaimVersion(versions: ClaimVersion[]): ClaimVersion | null {
  return versions.filter((v) => v.kind.startsWith("B")).at(-1) ?? versions.at(-1) ?? null;
}

/** A caution about what the claims represent, given the procedural status. */
export function claimsNotice(versions: ClaimVersion[], status: LegalStatusCode): string | null {
  const hasB2 = versions.some((v) => v.kind === "B2");
  switch (status) {
    case "FINALLY_REVOKED":
      return "The patent has been revoked. The claims are shown for reference only.";
    case "MAINTAINED_AS_AMENDED":
      return hasB2
        ? "The patent was maintained in amended form: the B2 claims replace the claims as granted."
        : "The patent was maintained in amended form, but the amended specification (B2) is not in the EPO data yet. The B1 claims are not the maintained text.";
    case "OPPOSITION_PENDING":
    case "APPEAL_PENDING":
    case "REVOKED_APPEAL_PERIOD_OPEN":
    case "REMITTED_TO_OPPOSITION_DIVISION":
      return "Opposition or appeal proceedings are not concluded. The claims may still be amended or the patent revoked.";
    case "UNDER_EXAMINATION":
    case "GRANT_INTENDED":
    case "APPLICATION_PUBLISHED":
      return "Claims of the application as published. They may be amended before grant.";
    case "APPLICATION_REFUSED":
    case "APPLICATION_WITHDRAWN":
      return "The application is no longer pending. The claims are shown for reference only.";
    default:
      return null;
  }
}

export const LANG_NAME: Record<string, string> = { EN: "English", DE: "Deutsch", FR: "Français" };

export function espacenetUrl(publicationNumber: string): string {
  return `https://worldwide.espacenet.com/patent/search?q=pn%3D${encodeURIComponent(publicationNumber)}`;
}
