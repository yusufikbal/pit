import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { jsPDF } from "jspdf";
import { formatDate } from "../dates";
import { overview, reportRows, type Cell, type PatentReport, type RightState } from "./counterparts";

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
  { title: "Ülke", x: M, w: 60 },
  { title: "Karşılık", x: M + 62, w: 48 },
  { title: "Durum", x: M + 112, w: 37 },
  { title: "Geçerlilik", x: M + 151, w: 23 },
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
    style(9.5);
    const rows = reportRows(p).map((r) => {
      const cells = [r.countries.join(", "), r.number, r.status, r.date].map((t, i) => wrap(t, COLS[i].w));
      const label = "INPADOC family";
      style(7.5);
      const full = r.origin ? `${label} · ${r.origin}` : label;
      const tag = !r.family ? [] : doc.getTextWidth(full) <= COLS[1].w ? [full] : [label, r.origin!];
      style(9.5);
      const lines = Math.max(cells[0].length, cells[1].length + tag.length * 0.85, cells[2].length, cells[3].length);
      return { ...r, cells, tag, h: lines * height(9.5) + 2.4 };
    });
    y += 7;
    // A patent stays on one page when it fits on one.
    const block = 24 + rows.reduce((n, r) => n + r.h, 0) + p.remarks.length * 8;
    if (y + (block <= BOTTOM - M ? block : 40) > BOTTOM) page();
    para(`${p.number}${p.note ? ` — ${p.note}` : ""}`, 12, INK, "bold");
    y += 0.8;
    if (p.error) {
      para(`Veri alınamadı: ${p.error}`, 9, TONE.ended);
      continue;
    }
    const total = rows.reduce((n, r) => n + r.countries.length, 0);
    const family = rows.filter((r) => r.family).reduce((n, r) => n + r.countries.length, 0);
    const year = p.expires?.slice(0, 4);
    para(
      [
        p.ep ? `${p.ep}: ${p.epStatus.label}` : p.epStatus.label,
        p.expires ? `Bitiş ${formatDate(p.expires)}${p.givenYear && year !== p.givenYear ? ` (listede ${p.givenYear})` : ""}` : null,
        total ? `${total} karşılık${family ? ` (${family} INPADOC family)` : ""}` : "Sorulan ülkelerde karşılık yok",
      ]
        .filter(Boolean)
        .join("  ·  "),
      9,
      MUTE,
    );
    if (p.pctNote) para(p.pctNote, 9, MUTE);
    if (!rows.length) continue;
    y += 2;
    tableHead();
    for (const r of rows) {
      if (y + r.h > BOTTOM) {
        page();
        tableHead();
      }
      const base = y + 1.2 + height(9.5) * 0.8;
      r.cells.forEach((c, i) => {
        style(9.5, i === 2 ? TONE[r.state] : INK);
        doc.text(c, COLS[i].x, base, { lineHeightFactor: 1.3 });
      });
      if (r.family) {
        style(7.5, ORANGE);
        doc.text(r.tag, COLS[1].x, base + r.cells[1].length * height(9.5) - 0.3, { lineHeightFactor: 1.3 });
      }
      y += r.h;
      rule(LINE);
    }
    if (p.remarks.length) y += 1.5;
    for (const r of p.remarks) para(r, 8.5, MUTE);
  }

  // Last page: every country against every patent.
  page();
  para("Ülke tablosu", 14, INK, "bold");
  y += 2;
  const FIRST = 25;
  const cw = (W - 2 * M - FIRST) / patents.length;
  const x = (i: number) => M + FIRST + i * cw;
  const fit = (text: string, size: number, w: number) => {
    doc.setFontSize(size);
    return Math.min(size, (size * w) / doc.getTextWidth(text));
  };
  patents.forEach((p, i) => {
    style(8.5, INK, "bold");
    doc.setFontSize(fit(p.number, 8.5, cw - 2));
    doc.text(p.number, x(i), y + 3);
    if (!p.ep) return;
    style(7.5, MUTE);
    doc.setFontSize(fit(p.ep, 7.5, cw - 2));
    doc.text(p.ep, x(i), y + 6.4);
  });
  y += patents.some((p) => p.ep) ? 8.4 : 5;
  rule(INK, 0.25);
  const grid: { country: string; cells: (Cell | null)[] }[] = [
    {
      country: "EP / PCT",
      cells: patents.map((p) => (p.error ? null : { status: p.epStatus.label.replace(/ \(.*\)$/, ""), state: ({ live: "granted", pending: "pending", ended: "ended", unknown: "pending" } as const)[p.epStatus.tone], date: p.expires ? formatDate(p.expires) : "—", spc: null, family: false, alsoFamily: false })),
    },
    ...overview(patents),
  ];
  const inpi = patents.find((p) => p.inpi)?.inpi;
  const legend = [
    "—  Karşılık yok (EPO'da kayıt yok veya EP o ülkede valide edilmemiş).   Ortak rüçhan - INPADOC family: patentin o ülkede geçerli kendi karşılığı yok (sona ermişse üstte yazar); aynı ailedeki, rüçhanı doğrudan veya dolaylı ortak başka bir başvurunun kaydı var. Bitişi o başvurunun kendi tarihinden hesaplandığı için farklıdır.   +  Kendi karşılığının yanında INPADOC family üyesi de var. Listedeki diğer EP'ler kendi sütunlarındadır.",
    "EP İncelemede: EP başvurusu sürüyor, ülkede ancak tescilden sonra valide edilebilir.   Başvuru - incelemede: EPO'da tescil veya ret kaydı olmayan ulusal başvuru; sonuçlanmış ama bildirilmemiş olabilir (Brezilya hariç: INPI kaydı).   Teyit edilmedi: EP tescilli, ülkeden bildirim yok.",
    `Kaynak: EPO (INPADOC, European Patent Register)${inpi ? `; Brezilya: INPI resmî gazetesi, sayı ${inpi.issue} (${formatDate(inpi.asOf)}) dahil` : ""}. Bitiş: başvuru tarihi + 20 yıl. SPC: ülke ofisinin EPO'ya bildirdiği belge veya belge başvurusu; bitişi hesaplama (ilk AEA ruhsatı + 15 yıl, en çok patent + 5 yıl). ${inpi ? "Diğer ulusal" : "Ulusal"} siciller taranmadı.`,
  ];
  style(7);
  const legendHeight = legend.reduce((n, t) => n + wrap(t, W - 2 * M).length, 0) * height(7);
  // Empty rows are low, rows with a family member's three lines high; all on this page.
  const natural = (g: (typeof grid)[number]) => (g.cells.every((c) => !c) ? 6.2 : g.cells.some((c) => c?.family) ? 11 : 8.8);
  const scale = Math.min(1, (BOTTOM - y - 3.5 - legendHeight) / grid.reduce((n, g) => n + natural(g), 0));
  for (const g of grid) {
    const ROW = natural(g) * scale;
    style(8.5, INK, "bold");
    doc.text(g.country, M, y + ROW / 2 + 1);
    g.cells.forEach((c, i) => {
      if (!c) {
        style(8.5, MUTE);
        doc.text(patents[i].error ? "veri yok" : "—", x(i), y + ROW / 2 + 1);
        return;
      }
      // Not the patent's own counterpart: said in the cell, before the status and the dates.
      if (c.family) {
        const line = (text: string, size: number, color: Rgb, dy: number) => {
          style(size, color);
          doc.setFontSize(fit(text, size, cw - 2.5));
          doc.text(text, x(i), y + ROW / 2 + dy);
        };
        // Its own counterpart ended there: that comes first.
        if (c.ended) {
          line(`${c.ended.status} · ${c.ended.date}`, 7.5, TONE.ended, -2.2);
          line("Ortak rüçhan - INPADOC family", 6.5, ORANGE, 1);
          line(`${c.status} · ${c.date}`, 7, TONE[c.state], 4.1);
          return;
        }
        line("Ortak rüçhan - INPADOC family", 6.5, ORANGE, -2.2);
        line(c.status, 7.5, TONE[c.state], 1.1);
        line(c.date, 7, MUTE, 4.1);
        return;
      }
      const label = `${c.status}${c.alsoFamily ? " +" : ""}`;
      style(8, TONE[c.state]);
      doc.setFontSize(fit(label, 8, cw - 4));
      doc.text(label, x(i), y + ROW / 2 - 0.5);
      const date = [c.date, c.spc?.replace(":", "")].filter(Boolean).join(" · ");
      style(7, MUTE);
      doc.setFontSize(fit(date, 7, cw - 4));
      doc.text(date, x(i), y + ROW / 2 + 2.7);
    });
    y += ROW;
    rule(LINE);
  }
  y += 2.5;
  for (const t of legend) para(t, 7, MUTE);

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    style(8, MUTE);
    doc.text(`${i} / ${pages}`, W - M, 297 - 10, { align: "right" });
  }
  return new Uint8Array(doc.output("arraybuffer"));
}
