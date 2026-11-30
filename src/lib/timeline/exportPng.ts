/**
 * Timeline PNG export.
 *
 * Builds a standalone report graphic as SVG (not a screenshot of the page):
 * PIT logo, patent number, title, proprietor, PIT status classification, the
 * complete horizontal timeline (including events outside the scroll area),
 * legend, data source and retrieval date. Inter is embedded as base64
 * @font-face so the rasterised PNG keeps fonts, colours and layout. The SVG is
 * rasterised on a canvas at 1×/2×/4×.
 */
import { fileDateStamp, formatDate, formatDateTime, todayIso } from "../dates";
import { logoMarkup, LOGO_VIEWBOX } from "../logo";
import type { PatentResult, TimelineEvent } from "../types";
import { computeLayout, wrapText } from "./layout";
import { escapeXml, renderTimelineSvgBody } from "./renderSvg";
import { BRAND, FONT_FAMILY, SERIF_FAMILY, TONE } from "./theme";

export type ExportScale = 1 | 2 | 4;
export type ExportBackground = "white" | "transparent";

export interface ExportOptions {
  scale: ExportScale;
  background: ExportBackground;
  mode: "key" | "all";
}

const FONT_FILES: { family: string; weight: number; file: string; range: string }[] = [
  { family: "IBM Plex Sans", weight: 400, file: "plex-sans-latin-400.woff2", range: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" },
  { family: "IBM Plex Sans", weight: 400, file: "plex-sans-latin-ext-400.woff2", range: "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF" },
  { family: "IBM Plex Sans", weight: 500, file: "plex-sans-latin-500.woff2", range: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" },
  { family: "IBM Plex Sans", weight: 500, file: "plex-sans-latin-ext-500.woff2", range: "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF" },
  { family: "IBM Plex Sans", weight: 600, file: "plex-sans-latin-600.woff2", range: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" },
  { family: "IBM Plex Sans", weight: 600, file: "plex-sans-latin-ext-600.woff2", range: "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF" },
  { family: "IBM Plex Sans", weight: 700, file: "plex-sans-latin-700.woff2", range: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" },
  { family: "IBM Plex Sans", weight: 700, file: "plex-sans-latin-ext-700.woff2", range: "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF" },
  { family: "Source Serif 4", weight: 400, file: "source-serif-latin-400.woff2", range: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" },
  { family: "Source Serif 4", weight: 400, file: "source-serif-latin-ext-400.woff2", range: "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF" },
  { family: "Source Serif 4", weight: 600, file: "source-serif-latin-600.woff2", range: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" },
  { family: "Source Serif 4", weight: 600, file: "source-serif-latin-ext-600.woff2", range: "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF" },
];

let fontCssPromise: Promise<string> | null = null;

async function toBase64(buf: ArrayBuffer): Promise<string> {
  let binary = "";
  const bytes = new Uint8Array(buf);
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** Embedded @font-face rules (fetched once, cached). Falls back to system fonts if unavailable. */
export function loadEmbeddedFontCss(basePath = "/fonts/"): Promise<string> {
  if (!fontCssPromise) {
    fontCssPromise = Promise.all(
      FONT_FILES.map(async (f) => {
        const res = await fetch(basePath + f.file);
        if (!res.ok) throw new Error(`font ${f.file}: HTTP ${res.status}`);
        const b64 = await toBase64(await res.arrayBuffer());
        return `@font-face{font-family:'${f.family}';font-style:normal;font-weight:${f.weight};src:url(data:font/woff2;base64,${b64}) format('woff2');unicode-range:${f.range};}`;
      }),
    )
      .then((rules) => rules.join(""))
      .catch(() => {
        fontCssPromise = null;
        return "";
      });
  }
  return fontCssPromise;
}

export function exportFileName(result: PatentResult, now = new Date()): string {
  const num = result.patent.publicationNumber.replace(/[^A-Z0-9]/gi, "");
  return `PIT_${num}_Timeline_${fileDateStamp(now)}.png`;
}

/** Builds the standalone report SVG. Pure (no DOM), so it can be unit-tested. */
export function buildExportSvg(
  result: PatentResult,
  events: TimelineEvent[],
  opts: { background: ExportBackground; mode: "key" | "all"; fontCss?: string; today?: string | null },
): { svg: string; width: number; height: number } {
  const M = 48; // outer margin
  const layout = computeLayout(events, { today: opts.today ?? null });
  const width = Math.max(1200, layout.width + M * 2);
  const contentW = width - M * 2;
  const navy = BRAND.navy;
  const parts: string[] = [];
  let y = M;

  // Header: logo, document label, rule
  const logoH = 34;
  const logoScale = logoH / LOGO_VIEWBOX.height;
  parts.push(`<g transform="translate(${M} ${y}) scale(${logoScale})">${logoMarkup()}</g>`);
  parts.push(
    `<text x="${M + LOGO_VIEWBOX.width * logoScale + 16}" y="${y + 22}" font-size="12.5" fill="#78716C">Patent İtiraz Takip</text>`,
  );
  parts.push(
    `<text x="${width - M}" y="${y + 22}" text-anchor="end" font-size="13" fill="#57534E">Procedural timeline · ${escapeXml(
      opts.mode === "key" ? "key events" : "all events",
    )}</text>`,
  );
  y += logoH + 22;
  parts.push(`<rect x="${M}" y="${y - 1}" width="${contentW}" height="2" fill="${BRAND.orange}"/>`);
  y += 40;

  // Patent number (left) and status (right, with coloured rule)
  const statusColor = statusTone(result.status.code);
  const statusW = 330;
  const sx = width - M - statusW;
  parts.push(
    `<text x="${M}" y="${y}" font-size="28" font-weight="600" fill="${navy}">${escapeXml(spacedNumber(result.patent.publicationNumber))}</text>`,
  );
  const statusCaption =
    result.dataSource === "manual" ? "Procedural status (from manual entry)" : result.dataSource === "demo" ? "Procedural status (demo data)" : "Procedural status";
  parts.push(
    `<rect x="${sx}" y="${y - 26}" width="3" height="${result.status.detail ? 62 : 44}" fill="${statusColor}"/>`,
    `<text x="${sx + 16}" y="${y - 12}" font-size="12" fill="#78716C">${escapeXml(statusCaption)}</text>`,
    `<text x="${sx + 16}" y="${y + 10}" font-size="19" font-weight="600" fill="${statusColor}">${escapeXml(result.status.label)}</text>`,
  );
  if (result.status.detail) {
    for (const [k, line] of wrapText(result.status.detail, statusW - 20, 12.5).slice(0, 2).entries()) {
      parts.push(`<text x="${sx + 16}" y="${y + 30 + k * 17}" font-size="12.5" fill="#57534E">${escapeXml(line)}</text>`);
    }
  }

  const leftW = contentW - statusW - 48;
  const titleLines = wrapText(result.patent.title ?? "Title not available", leftW, 16, 400);
  y += 10;
  for (const line of titleLines) {
    y += 23;
    parts.push(`<text x="${M}" y="${y}" font-family="${escapeXml(SERIF_FAMILY)}" font-size="16" fill="#292524">${escapeXml(line)}</text>`);
  }
  const proprietor = result.patent.proprietors.map((p) => p.name).join("; ") || "Not available";
  const facts = [
    `Proprietor: ${proprietor}`,
    `Grant ${formatDate(result.patent.grantDate)}`,
    `Opposition deadline ${formatDate(result.patent.oppositionDeadline)} (calculated)`,
    result.dataSource === "manual" ? null : result.patent.applicationNumber ? `Application ${result.patent.applicationNumber}` : null,
  ]
    .filter(Boolean)
    .join("  ·  ");
  y += 12;
  for (const line of wrapText(facts, leftW, 13, 400)) {
    y += 19;
    parts.push(`<text x="${M}" y="${y}" font-size="13" fill="#57534E">${escapeXml(line)}</text>`);
  }
  y = Math.max(y, M + logoH + 22 + 40 + 70) + 28;

  // Timeline
  const tlX = M + Math.max(0, (contentW - layout.width) / 2);
  parts.push(
    `<rect x="${M}" y="${y}" width="${contentW}" height="${layout.height + 24}" rx="6" fill="${opts.background === "white" ? "#FFFFFF" : "none"}" stroke="#E6E2DD"/>`,
  );
  parts.push(
    `<g transform="translate(${tlX} ${y + 12})">${renderTimelineSvgBody(layout, {
      nodeBackground: opts.background === "white" ? "#FFFFFF" : BRAND.white,
    })}</g>`,
  );
  if (events.length === 0) {
    parts.push(`<text x="${width / 2}" y="${y + 40}" text-anchor="middle" font-size="13" fill="#78716C">No timeline events available.</text>`);
  }
  y += layout.height + 24 + 30;

  // Legend
  const legend: [string, string, "fill" | "hollow" | "ring"][] = [
    [TONE.grant.fill, "Grant", "fill"],
    [TONE.opposition.fill, "Opposition", "fill"],
    [TONE.appeal.fill, "Appeal", "fill"],
    [TONE.positive.fill, "Final, favourable", "fill"],
    [TONE.negative.fill, "Final revocation", "fill"],
    ["#78716C", "Scheduled", "hollow"],
    ["#78716C", "Calculated by PIT", "ring"],
  ];
  let lx = M;
  for (const [color, label, kind] of legend) {
    if (kind === "fill") parts.push(`<circle cx="${lx + 6}" cy="${y - 4}" r="6" fill="${color}"/>`);
    else if (kind === "hollow")
      parts.push(`<circle cx="${lx + 6}" cy="${y - 4}" r="5.5" fill="none" stroke="${color}" stroke-width="2" stroke-dasharray="3 2"/>`);
    else parts.push(`<circle cx="${lx + 6}" cy="${y - 4}" r="6" fill="${color}"/><circle cx="${lx + 6}" cy="${y - 4}" r="2.8" fill="#FFFFFF"/>`);
    parts.push(`<text x="${lx + 18}" y="${y}" font-size="12" fill="#44403C">${escapeXml(label)}</text>`);
    lx += 18 + label.length * 6.7 + 26;
  }
  y += 30;
  parts.push(`<line x1="${M}" y1="${y}" x2="${width - M}" y2="${y}" stroke="#E6E2DD"/>`);
  y += 22;

  // Footer: source + retrieval date
  const footer1 =
    result.dataSource === "demo"
      ? `Data source: demo data (${result.demo?.label ?? "not live"}). Not retrieved from the EPO. Generated ${formatDateTime(result.retrievedAt)}.`
      : result.dataSource === "manual"
      ? `Data source: manual entry by the user, not retrieved from or checked against the European Patent Register. Time limits calculated by PIT: ${formatDateTime(result.retrievedAt)}. EPO closing days (Rule 134(1) EPC) not included.`
      : `Data source: European Patent Register (EPO), retrieved via EPO Open Patent Services (OPS). Data retrieved: ${formatDateTime(result.retrievedAt)}.`;
  const footer2 =
    "Procedural status classification, calculated dates and colour coding are derived by PIT and are not official EPO statements. Opposition/appeal status only; national validity is not covered.";
  for (const line of [...wrapText(footer1, contentW, 11.5), ...wrapText(footer2, contentW, 11.5)]) {
    parts.push(`<text x="${M}" y="${y}" font-size="11.5" fill="#78716C">${escapeXml(line)}</text>`);
    y += 17;
  }
  if (result.dataSource === "demo") {
    y += 4;
    const demoLine =
      result.demo?.kind === "register-extract"
        ? `Demo data. ${result.demo.label}, transcribed from Register printouts; not retrieved live from the EPO.`
        : "Demo data. Fictional case for demonstration; not retrieved from the EPO.";
    for (const line of wrapText(demoLine, contentW, 13, 700)) {
      parts.push(`<text x="${M}" y="${y}" font-size="13" font-weight="700" fill="#B8540B">${escapeXml(line)}</text>`);
      y += 18;
    }
  }
  y += M - 17;

  const height = Math.ceil(y);
  const bg = opts.background === "white" ? `<rect width="${width}" height="${height}" fill="#FFFFFF"/>` : "";
  const style = `<style>${opts.fontCss ?? ""} text{font-family:${FONT_FAMILY};}</style>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs>${style}</defs>${bg}<g font-family="${escapeXml(FONT_FAMILY)}">${parts.join("")}</g></svg>`;
  return { svg, width, height };
}

function spacedNumber(n: string) {
  const m = /^EP(\d{7})([AB]\d)?$/.exec(n);
  return m ? `EP ${m[1]}${m[2] ? ` ${m[2]}` : ""}` : n;
}

function statusTone(code: string): string {
  if (code === "FINALLY_REVOKED") return TONE.negative.text;
  if (["MAINTAINED_AS_GRANTED", "MAINTAINED_AS_AMENDED", "NO_OPPOSITION_FILED", "OPPOSITION_REJECTED"].includes(code)) {
    return TONE.positive.text;
  }
  if (code.startsWith("APPEAL") || code === "REMITTED_TO_OPPOSITION_DIVISION") return TONE.appeal.text;
  if (code === "UNKNOWN") return "#5E5A55";
  return TONE.opposition.text;
}

// Browser canvas limits (conservative across Chrome, Firefox, Safari).
const MAX_DIMENSION = 16384;
const MAX_AREA = 120_000_000;

export function effectiveScale(width: number, height: number, requested: ExportScale): number {
  let s: number = requested;
  while (s > 1 && (width * s > MAX_DIMENSION || height * s > MAX_DIMENSION || width * height * s * s > MAX_AREA)) {
    s = s / 2;
  }
  return s;
}

/**
 * An SVG image may report "decoded" before its embedded @font-face data has
 * been loaded; text in a still-loading font is painted invisible. Re-paint a
 * small probe until the result stops changing (fonts settled), max ~2 s.
 */
async function waitForEmbeddedFonts(img: HTMLImageElement, width: number, height: number) {
  const probe = document.createElement("canvas");
  const k = Math.min(1, 600 / width);
  probe.width = Math.max(1, Math.round(width * k));
  probe.height = Math.max(1, Math.round(height * k));
  const ctx = probe.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;
  const checksum = () => {
    ctx.clearRect(0, 0, probe.width, probe.height);
    ctx.drawImage(img, 0, 0, probe.width, probe.height);
    const d = ctx.getImageData(0, 0, probe.width, probe.height).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += d[i] * 3 + d[i + 1] * 5 + d[i + 2] * 7 + d[i + 3];
    return sum;
  };
  let prev = -1;
  let stable = 0;
  for (let i = 0; i < 20 && stable < 2; i++) {
    await new Promise((r) => setTimeout(r, 100));
    const c = checksum();
    stable = c === prev ? stable + 1 : 0;
    prev = c;
  }
}

/** Rasterises the report SVG and triggers the download. Returns the scale actually used. */
export async function downloadTimelinePng(
  result: PatentResult,
  events: TimelineEvent[],
  opts: ExportOptions,
): Promise<{ scaleUsed: number; fileName: string }> {
  const fontCss = await loadEmbeddedFontCss();
  const { svg, width, height } = buildExportSvg(result, events, { ...opts, fontCss, today: todayIso() });
  const scale = effectiveScale(width, height, opts.scale);

  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    await waitForEmbeddedFonts(img, width, height);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not supported in this browser.");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("PNG encoding failed.");
    const fileName = exportFileName(result);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    return { scaleUsed: scale, fileName };
  } finally {
    URL.revokeObjectURL(url);
  }
}
