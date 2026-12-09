/**
 * Addresses of PIT pages, so that links are real links: Ctrl/Cmd-click, middle-click and
 * "Open in new tab" work, and a plain click stays in the page.
 */
const q = encodeURIComponent;

export const pageUrl = {
  europe: (n: string) => `/?q=${q(n)}`,
  canada: (n: string) => `/?canada=${q(n)}`,
  us: (n: string) => `/?us=${q(n)}`,
  latin: (n: string) => `/?latin=${q(n)}`,
  global: (n: string, regions?: string[]) => `/?global=${q(n)}${regions?.length ? `&regions=${q(regions.join(","))}` : ""}`,
  drug: (query: string, region?: string, record?: string | null) =>
    `/?drug=${q(query || "1")}${record ? `&rec=${q(record)}` : ""}${region && region !== "ALL" ? `&region=${region}` : ""}`,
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
