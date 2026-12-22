import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { jsPDF } from "jspdf";
import { formatDate } from "../dates";
import { reportRows, type PatentReport, type RightState } from "./counterparts";

type Rgb = [number, number, number];
const INK: Rgb = [23, 26, 32];
const MUTE: Rgb = [105, 107, 112];
const LINE: Rgb = [222, 222, 222];
const ORANGE: Rgb = [184, 84, 11];
const TONE: Record<RightState, Rgb> = { "in-force": [37, 107, 66], granted: [37, 107, 66], pending: ORANGE, window: ORANGE, unconfirmed: [138, 90, 0], ended: [162, 51, 34], none: MUTE };

const W = 210;
const M = 18;
const BOTTOM = 297 - 20;
const COLS = [
  { title: "Ülke", x: M, w: 32 },
  { title: "Karşılık", x: M + 34, w: 68 },
  { title: "Durum", x: M + 104, w: 38 },
  { title: "Geçerlilik", x: M + 144, w: 30 },
];

/** The counterparts of all patents in one plain PDF: number, status and end of term, then a table per patent. */
export async function reportPdf(patents: PatentReport[], today: string): Promise<Uint8Array> {
  const dir = path.join(process.cwd(), "public", "fonts");
  const [regular, bold] = await Promise.all(["NotoSans-Regular.ttf", "NotoSans-Bold.ttf"].map((f) => readFile(path.join(dir, f))));
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true, putOnlyUsedFonts: true });
  doc.addFileToVFS("r.ttf", regular.toString("base64"));
  doc.addFileToVFS("b.ttf", bold.toString("base64"));
  doc.addFont("r.ttf", "Noto", "normal");
  doc.addFont("b.ttf", "Noto", "bold");
  doc.setProperties({ title: "Patent karşılıkları ve durumları" });

  let y = M;
  const style = (size: number, color: Rgb = INK, weight: "normal" | "bold" = "normal") => {
    doc.setFont("Noto", weight);
    doc.setFontSize(size);
    doc.setTextColor(...color);
  };
  const height = (size: number) => size * 0.46;
  const wrap = (text: string, w: number) => doc.splitTextToSize(text, w) as string[];
  const page = () => {
    doc.addPage();
    y = M;
  };
  const para = (text: string, size: number, color: Rgb = INK, weight: "normal" | "bold" = "normal") => {
    style(size, color, weight);
    for (const l of wrap(text, W - 2 * M)) {
      if (y + height(size) > BOTTOM) page();
      style(size, color, weight);
      doc.text(l, M, y + height(size) * 0.8);
      y += height(size);
    }
  };
  const rule = (color: Rgb, width = 0.2) => {
    doc.setDrawColor(...color);
    doc.setLineWidth(width);
    doc.line(M, y, W - M, y);
  };
  const tableHead = () => {
    style(8, MUTE);
    for (const c of COLS) doc.text(c.title, c.x, y + 3);
    y += 4.6;
    rule(INK, 0.25);
  };

  para("Patent karşılıkları ve durumları", 17, INK, "bold");
  y += 1;
  para(formatDate(today), 9, MUTE);

  for (const p of patents) {
    const rows = reportRows(p);
    y += 8;
    // Heading and the first rows stay together.
    if (y + 46 > BOTTOM) page();
    para(`${p.number}${p.note ? ` — ${p.note}` : ""}`, 12.5, INK, "bold");
    y += 0.8;
    if (p.error) {
      para(`Veri alınamadı: ${p.error}`, 9, TONE.ended);
      continue;
    }
    if (p.title) para(p.title, 9, MUTE);
    y += 0.8;
    const ep = p.ep ? `${p.ep}: ${p.epStatus.label}` : p.epStatus.label;
    para([ep, p.filed ? `Başvuru ${formatDate(p.filed)}` : null, p.expires ? `Bitiş ${formatDate(p.expires)}` : null].filter(Boolean).join("  ·  "), 9.5);
    const year = p.expires?.slice(0, 4);
    if (p.givenYear && year && p.givenYear !== year) para(`Listede ${p.givenYear} yazıyor; başvuru tarihine göre bitiş yılı ${year}.`, 9, ORANGE);
    if (p.familyEps.length) para(`INPADOC family EP: ${p.familyEps.map((e) => `${e.number}${e.label ? ` (${e.label})` : ""}`).join(", ")}`, 9);
    if (p.pctNote) para(p.pctNote, 9, ORANGE);
    y += 2.5;
    if (!rows.length) {
      para("Sorulan ülkelerde EPO verisinde karşılık yok.", 9.5);
      continue;
    }
    const family = rows.filter((r) => r.family).length;
    para(`Toplam karşılık: ${rows.length}${family ? ` (INPADOC family: ${family})` : ""}`, 9.5, INK, "bold");
    y += 1;
    tableHead();
    let last = "";
    for (const r of rows) {
      style(9.5);
      const number = wrap(r.number, COLS[1].w);
      const status = wrap(r.status, COLS[2].w);
      const date = wrap(r.date, COLS[3].w);
      // The family mark stands next to the number, or under it when there is no room.
      const end = doc.getTextWidth(number.at(-1) ?? "") + 2.5;
      const inline = end + 19 <= COLS[1].w;
      const h = Math.max(number.length + (r.family && !inline ? 0.85 : 0), status.length, date.length) * height(9.5) + 2.4;
      if (y + h > BOTTOM) {
        page();
        tableHead();
        last = "";
      }
      const base = y + 1.2 + height(9.5) * 0.8;
      if (r.country !== last) {
        style(9.5, INK, "bold");
        doc.text(r.country, COLS[0].x, base);
      }
      style(9.5);
      doc.text(number, COLS[1].x, base, { lineHeightFactor: 1.3 });
      if (r.family) {
        style(7.5, ORANGE);
        if (inline) doc.text("INPADOC family", COLS[1].x + end, base + (number.length - 1) * height(9.5));
        else doc.text("INPADOC family", COLS[1].x, base + number.length * height(9.5) - 0.3);
      }
      style(9.5, TONE[r.state]);
      doc.text(status, COLS[2].x, base, { lineHeightFactor: 1.3 });
      style(9.5);
      doc.text(date, COLS[3].x, base, { lineHeightFactor: 1.3 });
      y += h;
      rule(LINE);
      last = r.country;
    }
  }

  y += 7;
  if (y + 14 > BOTTOM) page();
  para("Kaynak: EPO (INPADOC, European Patent Register). Bitiş = başvuru tarihi + 20 yıl. EPO verisinde karşılığı olmayan veya EP'nin valide edilmediği ülkeler listelenmedi; ulusal siciller taranmadı.", 8, MUTE);
  if (patents.some((p) => reportRows(p).some((r) => r.state === "unconfirmed")))
    para("Teyit edilmedi / belirsiz: EPO'ya durum bildirimi yok, ulusal sicilden bakılmalı; tarih, hak geçerliyse bitiştir.", 8, MUTE);

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    style(8, MUTE);
    doc.text(`${i} / ${pages}`, W - M, 297 - 10, { align: "right" });
  }
  return new Uint8Array(doc.output("arraybuffer"));
}
