/**
 * Addresses of PIT pages, so that links are real links: Ctrl/Cmd-click, middle-click and
 * "Open in new tab" work, and a plain click stays in the page.
 */
const q = encodeURIComponent;

export const pageUrl = {
  /** Every patent number opens PIT Patent Search (one page for all target countries). */
  europe: (n: string) => `/?q=${q(n)}`,
  canada: (n: string) => `/?q=${q(n)}`,
  us: (n: string) => `/?q=${q(n)}`,
  latin: (n: string) => `/?q=${q(n)}`,
  global: (n: string) => `/?q=${q(n)}`,
  patent: (n: string) => `/?q=${q(n)}`,
  drug: (query: string, record?: string | null) => `/?q=${q(query || "")}&m=drug${record ? `&rec=${q(record)}` : ""}`,
  sources: "/sources",
};

/** True for a plain left click: the page handles it. Otherwise (new tab / window) the browser does. */
export function isPlainClick(e: React.MouseEvent): boolean {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}

/** Attributes for a link that opens in a new tab (another PIT page or an outside source). */
export const newTab = { target: "_blank", rel: "noopener noreferrer" } as const;

/** onClick for an <a href>: in-page navigation on a plain click, browser default otherwise. */
export function inPage(go: () => void) {
  return (e: React.MouseEvent) => {
    if (!isPlainClick(e)) return;
    e.preventDefault();
    go();
  };
}
