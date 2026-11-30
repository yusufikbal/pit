import type { TimelineTone } from "../types";

export const BRAND = {
  navy: "#1C1C1C", // ink (kept name for compatibility)
  ink: "#1C1C1C",
  blue: "#F07F22", // timeline accent (kept name for compatibility) = brand orange
  lightBlue: "#F9B27A",
  amber: "#F07F22",
  orange: "#F07F22",
  orangeText: "#B8540B",
  bg: "#F6F4F1",
  white: "#FFFFFF",
} as const;

/** Node/fill colour and an accessible text colour (≥4.5:1 on white) per tone. */
export const TONE: Record<TimelineTone, { fill: string; text: string; label: string }> = {
  grant: { fill: "#2E7D4F", text: "#256B42", label: "Grant" },
  opposition: { fill: "#F07F22", text: "#B8540B", label: "Opposition" },
  appeal: { fill: "#2B2B2B", text: "#2B2B2B", label: "Appeal" },
  positive: { fill: "#2E7D4F", text: "#256B42", label: "Maintained" },
  negative: { fill: "#B83A3A", text: "#A12F2F", label: "Revoked" },
  neutral: { fill: "#8A8580", text: "#5E5A55", label: "Other" },
};

export const MONO_FAMILY = "'IBM Plex Mono', ui-monospace, Menlo, monospace";
export const FONT_FAMILY = "'IBM Plex Sans', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";
export const SERIF_FAMILY = "'Source Serif 4', Georgia, 'Times New Roman', serif";
