/**
 * Deterministic layout for the horizontal timeline. Pure function shared by
 * the on-screen SVG and the PNG export so both look identical and no text is
 * cut: label heights grow with wrapped text and the canvas grows with them.
 *
 * Events are spaced evenly (readability over a true time scale); labels
 * alternate above/below the axis. Same-side neighbours are 2×pitch apart,
 * which is wider than the label width, so labels never overlap.
 */
import { formatDate } from "../dates";
import type { ISODate, TimelineEvent } from "../types";
import { TONE } from "./theme";

export const LAYOUT = {
  pitch: 150,
  labelWidth: 260,
  paddingX: 150,
  paddingY: 20,
  stem: 26,
  nodeRadius: 7,
  dateSize: 12.5,
  phaseSize: 9.5,
  titleSize: 14,
  partySize: 12,
  lineGap: 1.32,
  blockGap: 4,
} as const;

export interface LaidOutEvent {
  event: TimelineEvent;
  index: number;
  x: number;
  side: "above" | "below";
  phaseLabel: string;
  dateText: string;
  titleLines: string[];
  partyLines: string[];
  labelHeight: number;
  /** Top y of the label block (absolute). */
  labelY: number;
  /** Line segment colour from previous node to this one. */
  segmentColor: string;
  segmentDashed: boolean;
}

export interface TimelineLayout {
  width: number;
  height: number;
  axisY: number;
  items: LaidOutEvent[];
  /** "Today" marker: its own slot between past and future events. */
  today: { x: number; date: ISODate; label: string; pillY: number } | null;
}

/** Extra space above the labels for the "Today" pill. */
export const TODAY_PILL = { height: 22, gap: 10 } as const;

// Approximate Inter advance widths (em). Conservative so wrapped text never exceeds the box.
function charWidth(ch: string): number {
  if (" .,;:!|'`".includes(ch)) return 0.3;
  if ("iljIf()[]{}t".includes(ch)) return 0.34;
  if ("rJ-".includes(ch)) return 0.42;
  if ("mwMW".includes(ch)) return 0.88;
  if ("—–@%&".includes(ch)) return 0.9;
  if (/[0-9]/.test(ch)) return 0.6;
  if (ch >= "A" && ch <= "Z") return 0.7;
  return 0.58;
}

export function measureText(text: string, fontSize: number, weight = 400): number {
  const factor = weight >= 700 ? 1.08 : weight >= 600 ? 1.05 : weight >= 500 ? 1.02 : 1;
  let w = 0;
  for (const ch of text) w += charWidth(ch);
  return w * fontSize * factor;
}

export function wrapText(text: string, maxWidth: number, fontSize: number, weight = 400): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let line = "";
  const push = () => {
    if (line) lines.push(line);
    line = "";
  };
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (measureText(candidate, fontSize, weight) <= maxWidth) {
      line = candidate;
      continue;
    }
    push();
    if (measureText(word, fontSize, weight) <= maxWidth) {
      line = word;
      continue;
    }
    // Hard-break very long tokens.
    let chunk = "";
    for (const ch of word) {
      if (measureText(chunk + ch, fontSize, weight) > maxWidth) {
        lines.push(chunk);
        chunk = ch;
      } else chunk += ch;
    }
    line = chunk;
  }
  push();
  return lines.length ? lines : [""];
}

export function phaseLabelOf(e: TimelineEvent): string {
  if (e.tone === "negative" || e.tone === "positive") {
    return e.phase === "appeal" ? "Appeal" : e.phase === "opposition" ? "Opposition" : TONE[e.tone].label;
  }
  if (e.phase === "appeal") return e.group ? `Appeal ${e.group}` : "Appeal";
  if (e.phase === "opposition") return "Opposition";
  if (e.phase === "grant") return "Grant";
  return "Procedure";
}

function segmentTone(phase: TimelineEvent["phase"]): "appeal" | "opposition" | "neutral" {
  return phase === "appeal" ? "appeal" : phase === "opposition" ? "opposition" : "neutral";
}

export function computeLayout(events: TimelineEvent[], opts: { today?: ISODate | null } = {}): TimelineLayout {
  const L = LAYOUT;
  const textWidth = L.labelWidth;
  const lh = (size: number) => size * L.lineGap;

  const prelim = events.map((event, index) => {
    const titleLines = wrapText(event.title, textWidth, L.titleSize, 600);
    const partyLines = event.party ? wrapText(event.party, textWidth, L.partySize, 400) : [];
    // Label: date (phase colour) · title · party. The phase is shown by colour, not by an extra line.
    const labelHeight =
      lh(L.dateSize) +
      L.blockGap / 2 +
      titleLines.length * lh(L.titleSize) +
      (partyLines.length ? L.blockGap / 2 + partyLines.length * lh(L.partySize) : 0);
    return { event, index, titleLines, partyLines, labelHeight };
  });

  const maxAbove = Math.max(0, ...prelim.filter((p) => p.index % 2 === 0).map((p) => p.labelHeight));
  const maxBelow = Math.max(0, ...prelim.filter((p) => p.index % 2 === 1).map((p) => p.labelHeight));

  const today = opts.today && events.length > 0 ? opts.today : null;
  // Slot of the today marker: after all events dated today or earlier.
  const todaySlot = today ? events.filter((e) => e.date <= today).length : -1;
  const slotOf = (i: number) => (today && i >= todaySlot ? i + 1 : i);
  const slots = events.length + (today ? 1 : 0);

  const top = L.paddingY + (today ? TODAY_PILL.height + TODAY_PILL.gap : 0);
  const axisY = top + maxAbove + L.stem + L.nodeRadius;
  const height = axisY + L.nodeRadius + L.stem + maxBelow + L.paddingY;
  const width = L.paddingX * 2 + Math.max(0, slots - 1) * L.pitch;

  const items: LaidOutEvent[] = prelim.map((p) => {
    const side = p.index % 2 === 0 ? "above" : "below";
    const x = L.paddingX + slotOf(p.index) * L.pitch;
    const labelY =
      side === "above"
        ? axisY - L.nodeRadius - L.stem - p.labelHeight
        : axisY + L.nodeRadius + L.stem;
    return {
      ...p,
      x,
      side,
      labelY,
      phaseLabel: phaseLabelOf(p.event).toUpperCase(),
      dateText:
        formatDate(p.event.date) +
        (p.event.scheduled
          ? p.event.type === "OPPOSITION_DEADLINE" || p.event.provenance === "pit-derived"
            ? " · upcoming"
            : " · scheduled"
          : p.event.provenance === "pit-derived"
            ? " · calculated"
            : ""),
      segmentColor: TONE[segmentTone(p.event.phase)].fill,
      segmentDashed: p.event.scheduled,
    };
  });

  return {
    width,
    height,
    axisY,
    items,
    today: today
      ? { x: L.paddingX + todaySlot * L.pitch, date: today, label: `TODAY · ${formatDate(today)}`, pillY: L.paddingY }
      : null,
  };
}
