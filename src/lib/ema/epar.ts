/**
 * The legal type of a centrally authorised medicine, read from its EPAR overview page on
 * ema.europa.eu ("X is a ‘hybrid medicine’ … The reference medicine for X is Y").
 *
 * A hybrid (Directive 2001/83/EC art. 10(3)) or generic application relies on a reference
 * medicine's data: it does not start a data-protection period of its own, and it can only be
 * filed after the reference medicine's 8-year data exclusivity has ended.
 */
export type EparKind = "hybrid" | "generic" | "biosimilar" | "informed-consent" | "full";

export interface EparType {
  kind: EparKind;
  /** Reference medicine named on the page (hybrid / generic / biosimilar). */
  reference: string | null;
  url: string;
}

export const EPAR_URL = /^https:\/\/www\.ema\.europa\.eu\/en\/medicines\/human\/EPAR\/[a-z0-9-]+$/;

export function parseEparType(html: string, url: string): EparType {
  const text = html
    .replace(/<[^>]*>/g, " ")
    .replace(/&lsquo;|&rsquo;|[‘’]/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ");
  const kind: EparKind = /is an? '?hybrid medicine/i.test(text)
    ? "hybrid"
    : /is an? '?generic medicine/i.test(text)
      ? "generic"
      : /is an? '?biosimilar medicine/i.test(text)
        ? "biosimilar"
        : /informed consent application/i.test(text)
          ? "informed-consent"
          : "full";
  const reference = kind === "full" ? null : (/reference medicine for [^.]*? is ([A-Z][\w\- ]{1,40}?)(?:[.,;]| which| \()/.exec(text)?.[1]?.trim() ?? null);
  return { kind, reference, url };
}
