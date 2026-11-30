import type { TimelineTone } from "../types";

export const BRAND = {
  navy: "#102238",
  blue: "#487DC2",
  lightBlue: "#6CA5E8",
  amber: "#C58A36",
  bg: "#F1F5F9",
  white: "#FFFFFF",
} as const;

/** Node/fill colour and an accessible text colour (≥4.5:1 on white) per tone. */
export const TONE: Record<TimelineTone, { fill: string; text: string; label: string }> = {
  grant: { fill: "#2E7D4F", text: "#256B42", label: "Grant" },
  opposition: { fill: BRAND.amber, text: "#8A5A16", label: "Opposition" },
  appeal: { fill: BRAND.blue, text: "#2F5F9E", label: "Appeal" },
  positive: { fill: "#2E7D4F", text: "#256B42", label: "Maintained" },
  negative: { fill: "#B83A3A", text: "#A12F2F", label: "Revoked" },
  neutral: { fill: "#64748B", text: "#475569", label: "Other" },
};

export const FONT_FAMILY = "'IBM Plex Sans', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";
export const SERIF_FAMILY = "'Source Serif 4', Georgia, 'Times New Roman', serif";
