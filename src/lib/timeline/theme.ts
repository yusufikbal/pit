import type { TimelineTone } from "../types";

export const BRAND = {
  navy: "#17232D", // ink (kept name for compatibility)
  ink: "#17232D",
  blue: "#087F8C", // timeline accent (kept name for compatibility) = brand orange
  lightBlue: "#9FD3D8",
  amber: "#087F8C",
  orange: "#087F8C",
  orangeText: "#087F8C",
  bg: "#F6F4F1",
  white: "#FFFFFF",
} as const;

/** Node/fill colour and an accessible text colour (≥4.5:1 on white) per tone. */
export const TONE: Record<TimelineTone, { fill: string; text: string; label: string }> = {
  grant: { fill: "#2E7D4F", text: "#256B42", label: "Grant" },
  opposition: { fill: "#087F8C", text: "#087F8C", label: "Opposition" },
  appeal: { fill: "#393C41", text: "#393C41", label: "Appeal" },
  positive: { fill: "#2E7D4F", text: "#256B42", label: "Maintained" },
  negative: { fill: "#B83A3A", text: "#A12F2F", label: "Revoked" },
  neutral: { fill: "#8A8580", text: "#5E5A55", label: "Other" },
};

export const MONO_FAMILY = "'Hanken Grotesk', ui-sans-serif, system-ui, sans-serif";
export const FONT_FAMILY = "'Hanken Grotesk', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";
export const SERIF_FAMILY = FONT_FAMILY;
