/**
 * Links to official EPO pages for human viewing. PIT never scrapes these
 * pages; it only links to them. Data is retrieved exclusively through OPS.
 */

export function registerUrl(applicationNumber: string | null, publicationEpodoc: string): string {
  if (applicationNumber) {
    return `https://register.epo.org/application?number=${encodeURIComponent(applicationNumber)}&lng=en&tab=main`;
  }
  return `https://register.epo.org/smartSearch?searchMode=smart&query=${encodeURIComponent(publicationEpodoc)}`;
}

export function documentListUrl(applicationNumber: string | null): string | null {
  if (!applicationNumber) return null;
  return `https://register.epo.org/application?number=${encodeURIComponent(applicationNumber)}&lng=en&tab=doclist`;
}

/** Boards of Appeal decisions — search/listing page. */
export function boardsOfAppealSearchUrl(): string {
  return "https://www.epo.org/en/boards-of-appeal/decisions";
}
