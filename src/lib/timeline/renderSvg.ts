/**
 * Renders a computed timeline layout to SVG markup. Single source of truth for
 * the on-screen timeline and the PNG export. All dynamic text is XML-escaped.
 */
import type { TimelineLayout } from "./layout";
import { LAYOUT, TODAY_PILL } from "./layout";
import { BRAND, FONT_FAMILY, TONE } from "./theme";

export function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface RenderOptions {
  selectedId?: string | null;
  /** Background behind node centres (to "cut" the axis line). */
  nodeBackground?: string;
}

export function renderTimelineSvgBody(layout: TimelineLayout, opts: RenderOptions = {}): string {
  const L = LAYOUT;
  const { axisY, items } = layout;
  const out: string[] = [];
  const lh = (size: number) => size * L.lineGap;
  const nodeBg = opts.nodeBackground ?? BRAND.white;

  out.push(`<g font-family="${escapeXml(FONT_FAMILY)}">`);

  // Axis: base line, then coloured segments between consecutive nodes.
  if (items.length > 0) {
    const first = items[0].x;
    const last = items[items.length - 1].x;
    out.push(
      `<line x1="${first - 40}" y1="${axisY}" x2="${last + 40}" y2="${axisY}" stroke="#E2E8F0" stroke-width="2" stroke-linecap="round"/>`,
    );
    for (let i = 1; i < items.length; i++) {
      const a = items[i - 1];
      const b = items[i];
      out.push(
        `<line x1="${a.x}" y1="${axisY}" x2="${b.x}" y2="${axisY}" stroke="${b.segmentColor}" stroke-width="2.5"${
          b.segmentDashed ? ' stroke-dasharray="6 5"' : ""
        } stroke-opacity="0.85"/>`,
      );
    }
  }

  // Today marker (own slot, so it never crosses event labels)
  if (layout.today) {
    const t = layout.today;
    const pillW = Math.max(118, t.label.length * 6.9 + 22);
    const lineTop = t.pillY + TODAY_PILL.height;
    out.push(
      `<line x1="${t.x}" y1="${lineTop}" x2="${t.x}" y2="${layout.height - LAYOUT.paddingY / 2}" stroke="${BRAND.navy}" stroke-width="1.5" stroke-dasharray="4 3"/>`,
      `<rect x="${t.x - pillW / 2}" y="${t.pillY}" width="${pillW}" height="${TODAY_PILL.height}" rx="11" fill="${BRAND.navy}"/>`,
      `<text x="${t.x}" y="${t.pillY + 15}" text-anchor="middle" font-size="11" font-weight="700" fill="#FFFFFF" letter-spacing="0.06em">${escapeXml(t.label)}</text>`,
      `<rect x="${t.x - 5}" y="${axisY - 5}" width="10" height="10" fill="${BRAND.navy}" transform="rotate(45 ${t.x} ${axisY})"/>`,
    );
  }

  for (const it of items) {
    const e = it.event;
    const tone = TONE[e.tone];
    const above = it.side === "above";
    const stemFrom = above ? axisY - L.nodeRadius - 3 : axisY + L.nodeRadius + 3;
    const stemTo = above ? it.labelY + it.labelHeight + 2 : it.labelY - 2;

    out.push(
      `<line x1="${it.x}" y1="${stemFrom}" x2="${it.x}" y2="${stemTo}" stroke="${tone.fill}" stroke-width="1" stroke-opacity="0.55"${
        e.scheduled ? ' stroke-dasharray="3 3"' : ""
      }/>`,
    );

    // Node
    const selected = opts.selectedId === e.id;
    if (selected) {
      out.push(`<circle cx="${it.x}" cy="${axisY}" r="${L.nodeRadius + 6}" fill="${tone.fill}" fill-opacity="0.15"/>`);
    }
    if (e.scheduled) {
      out.push(
        `<circle cx="${it.x}" cy="${axisY}" r="${L.nodeRadius}" fill="${nodeBg}" stroke="${tone.fill}" stroke-width="2.25" stroke-dasharray="3.2 2.4"/>`,
      );
    } else {
      out.push(
        `<circle cx="${it.x}" cy="${axisY}" r="${L.nodeRadius + 2.5}" fill="${nodeBg}"/>`,
        `<circle cx="${it.x}" cy="${axisY}" r="${L.nodeRadius}" fill="${tone.fill}"/>`,
      );
      if (e.provenance === "pit-derived") {
        out.push(`<circle cx="${it.x}" cy="${axisY}" r="${L.nodeRadius - 3.2}" fill="${nodeBg}"/>`);
      }
    }

    // Label block (centred on node)
    let y = it.labelY;
    const text = (content: string, size: number, weight: number, color: string, extra = "") => {
      y += lh(size);
      out.push(
        `<text x="${it.x}" y="${(y - size * 0.32).toFixed(2)}" text-anchor="middle" font-size="${size}" font-weight="${weight}" fill="${color}"${extra}>${escapeXml(content)}</text>`,
      );
    };
    text(it.phaseLabel, L.phaseSize, 600, tone.text, ' letter-spacing="0.08em"');
    y += L.blockGap / 2;
    text(it.dateText, L.dateSize, 600, BRAND.navy);
    y += L.blockGap / 2;
    for (const line of it.titleLines) text(line, L.titleSize, 600, "#0F172A");
    if (it.partyLines.length) {
      y += L.blockGap / 2;
      for (const line of it.partyLines) text(line, L.partySize, 400, "#475569");
    }
  }

  out.push("</g>");
  return out.join("");
}
