/**
 * PIT reports as real PDF files (text, not screenshots), drawn in the browser with jsPDF.
 * A report is a list of blocks; the renderer wraps text, breaks pages and numbers them.
 * Noto Sans is embedded so Turkish letters (İ ı Ş ş Ğ ğ) print correctly.
 */
export type ReportBlock =
  | { kind: "heading"; text: string }
  | { kind: "facts"; items: { label: string; value: string; sub?: string }[] }
  | { kind: "box"; label: string; value: string; sub?: string[] }
  | { kind: "table"; columns: { title: string; width: number }[]; rows: string[][] }
  | { kind: "list"; items: string[] }
  | { kind: "text"; text: string; muted?: boolean };

export interface Report {
  /** Small line above the title, e.g. "PIT Drug Search". */
  module: string;
  title: string;
  subtitle?: string;
  /** Country or scope, shown in a band under the title. */
  scope?: string;
  blocks: ReportBlock[];
  /** Base name of the file, without ".pdf". */
  fileName: string;
}

const ORANGE: [number, number, number] = [232, 113, 26];
const INK: [number, number, number] = [20, 43, 53];
const MUTE: [number, number, number] = [110, 110, 110];
const LINE: [number, number, number] = [225, 222, 216];

let fonts: Promise<{ regular: string; bold: string }> | null = null;
async function loadFonts() {
  const b64 = async (url: string) => {
    const buf = new Uint8Array(await (await fetch(url)).arrayBuffer());
    let s = "";
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(s);
  };
  fonts ??= Promise.all([b64("/fonts/NotoSans-Regular.ttf"), b64("/fonts/NotoSans-Bold.ttf")]).then(([regular, bold]) => ({ regular, bold }));
  return fonts;
}

export const safeFileName = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ı/g, "i")
    .replace(/İ/g, "I")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);

export async function downloadReport(report: Report): Promise<void> {
  const [{ jsPDF }, f] = await Promise.all([import("jspdf"), loadFonts()]);
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  doc.addFileToVFS("NotoSans-Regular.ttf", f.regular);
  doc.addFileToVFS("NotoSans-Bold.ttf", f.bold);
  doc.addFont("NotoSans-Regular.ttf", "Noto", "normal");
  doc.addFont("NotoSans-Bold.ttf", "Noto", "bold");

  const W = 210;
  const M = 16;
  const CW = W - 2 * M;
  const BOTTOM = 297 - 18;
  let y = M;

  const font = (size: number, bold = false, color: [number, number, number] = INK) => {
    doc.setFont("Noto", bold ? "bold" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(...color);
  };
  const lh = (size: number) => size * 0.42;
  const ensure = (h: number) => {
    if (y + h > BOTTOM) {
      doc.addPage();
      y = M;
    }
  };
  const write = (text: string, x: number, width: number, size: number, bold = false, color: [number, number, number] = INK) => {
    font(size, bold, color);
    const lines = doc.splitTextToSize(text, width) as string[];
    for (const l of lines) {
      ensure(lh(size));
      doc.text(l, x, y + lh(size) * 0.8);
      y += lh(size);
    }
  };
  const rule = () => {
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.2);
    doc.line(M, y, W - M, y);
  };

  // Header
  font(9, true, ORANGE);
  doc.text("PIT", M, y + 3);
  font(9, false, MUTE);
  doc.text(`· ${report.module}`, M + 7, y + 3);
  doc.text(`Generated ${new Date().toLocaleDateString("en-GB").replace(/\//g, ".")}`, W - M, y + 3, { align: "right" });
  y += 7;
  write(report.title, M, CW, 18, true);
  if (report.subtitle) write(report.subtitle, M, CW, 10, false, MUTE);
  y += 2;
  if (report.scope) {
    ensure(9);
    doc.setFillColor(...ORANGE);
    doc.rect(M, y, CW, 8, "F");
    font(11, true, [255, 255, 255]);
    doc.text(report.scope, M + 3, y + 5.5);
    y += 11;
  }

  for (const b of report.blocks) {
    if (b.kind === "heading") {
      y += 3;
      ensure(10);
      write(b.text, M, CW, 12, true);
      y += 1;
      rule();
      y += 2;
    } else if (b.kind === "facts") {
      for (const it of b.items) {
        ensure(10);
        const top = y;
        font(9.5, false, MUTE);
        const labelLines = doc.splitTextToSize(it.label, 44) as string[];
        doc.text(labelLines, M, y + 3.4);
        write(it.value, M + 48, CW - 48, 10.5, true);
        if (it.sub) write(it.sub, M + 48, CW - 48, 8.5, false, MUTE);
        y = Math.max(y, top + labelLines.length * lh(9.5)) + 2;
        rule();
        y += 2;
      }
    } else if (b.kind === "box") {
      font(16, true);
      const valueLines = doc.splitTextToSize(b.value, CW - 8) as string[];
      font(9, false);
      const subLines = (b.sub ?? []).flatMap((s) => doc.splitTextToSize(s, CW - 8) as string[]);
      const h = 7 + valueLines.length * lh(16) + subLines.length * lh(9) + 4;
      ensure(h);
      doc.setFillColor(255, 246, 238);
      doc.setDrawColor(...ORANGE);
      doc.setLineWidth(0.5);
      doc.rect(M, y, CW, h, "FD");
      const x = M + 4;
      y += 2;
      write(b.label.toUpperCase(), x, CW - 8, 8.5, true, ORANGE);
      for (const l of valueLines) write(l, x, CW - 8, 16, true);
      for (const l of subLines) write(l, x, CW - 8, 9, false, MUTE);
      y += 4;
    } else if (b.kind === "table") {
      const total = b.columns.reduce((s, c) => s + c.width, 0);
      const widths = b.columns.map((c) => (c.width / total) * CW);
      const drawRow = (cells: string[], header: boolean) => {
        font(header ? 8 : 8.5, header, header ? MUTE : INK);
        const split = cells.map((c, i) => doc.splitTextToSize(c ?? "", widths[i] - 2) as string[]);
        const h = Math.max(...split.map((s) => s.length)) * lh(header ? 8 : 8.5) + 2.5;
        ensure(h);
        if (header) {
          doc.setFillColor(245, 243, 239);
          doc.rect(M, y, CW, h, "F");
        }
        let x = M;
        split.forEach((lines, i) => {
          font(header ? 8 : 8.5, header || i === 0, header ? MUTE : INK);
          doc.text(lines, x + 1, y + lh(header ? 8 : 8.5) * 0.85 + 0.8);
          x += widths[i];
        });
        y += h;
        rule();
      };
      drawRow(b.columns.map((c) => c.title.toUpperCase()), true);
      for (const r of b.rows) drawRow(r, false);
      y += 3;
    } else if (b.kind === "list") {
      for (const it of b.items) {
        ensure(5);
        font(9);
        doc.text("•", M + 1, y + 3.2);
        write(it, M + 5, CW - 5, 9);
        y += 0.8;
      }
      y += 2;
    } else {
      write(b.text, M, CW, b.muted ? 8.5 : 10, false, b.muted ? MUTE : INK);
      y += 2;
    }
  }

  // Footer on every page
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    font(7.5, false, MUTE);
    doc.text("PIT · Patent Intelligence & Tracking · pitdata.vercel.app · Not legal advice", M, 297 - 9);
    doc.text(`${i} / ${pages}`, W - M, 297 - 9, { align: "right" });
  }
  doc.save(`${safeFileName(report.fileName) || "PIT-report"}.pdf`);
}
