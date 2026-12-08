/**
 * Minimal, dependency-light XLSX reader (fflate + fast-xml-parser): the first
 * worksheet as rows of cell values. Shared strings, inline strings and rich
 * text runs are read; numbers stay numbers (dates are Excel serial numbers).
 *
 * Guards: only the needed zip entries are inflated, and their total
 * uncompressed size is capped (zip-bomb protection).
 */
import { unzipSync } from "fflate";
import { XMLParser } from "fast-xml-parser";

export type CellValue = string | number | boolean | null;

export class XlsxError extends Error {}

const MAX_UNCOMPRESSED = 60 * 1024 * 1024;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: false,
  processEntities: true,
  isArray: (name) => ["si", "r", "row", "c", "sheet", "Relationship"].includes(name),
});

type Node = Record<string, unknown>;

/** Numeric character references (&#252; &#xFC;), which some writers use for non-ASCII text. */
function decodeRefs(s: string): string {
  if (!s.includes("&#")) return s;
  return s.replace(/&#(x[0-9a-fA-F]+|\d+);/g, (m, code: string) => {
    const n = code[0] === "x" || code[0] === "X" ? parseInt(code.slice(1), 16) : parseInt(code, 10);
    return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
  });
}

function textOf(v: unknown): string {
  if (v === undefined || v === null) return "";
  if (typeof v === "string") return decodeRefs(v);
  if (typeof v === "number") return String(v);
  if (Array.isArray(v)) return v.map(textOf).join("");
  if (typeof v === "object") {
    const o = v as Node;
    if ("#text" in o) return textOf(o["#text"]);
  }
  return "";
}

/** Text of a shared-string item or inline string: plain <t> or rich-text runs <r><t>. */
function stringItem(si: Node | undefined): string {
  if (!si) return "";
  if (si.r) return (si.r as Node[]).map((r) => textOf(r.t)).join("");
  return textOf(si.t);
}

/** "AB12" → 27 (zero-based column index). */
export function columnIndex(ref: string): number {
  const letters = /^[A-Z]+/.exec(ref)?.[0] ?? "A";
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** Excel serial date (1900 system) → ISO date. */
export function excelSerialToIso(serial: number): string | null {
  if (!Number.isFinite(serial) || serial < 1 || serial > 2958465) return null;
  const ms = Math.round((serial - 25569) * 86400000);
  return new Date(ms).toISOString().slice(0, 10);
}

export function readXlsx(data: Uint8Array): { sheetName: string; rows: CellValue[][] } {
  if (data.length < 4 || data[0] !== 0x50 || data[1] !== 0x4b) throw new XlsxError("The file is not an Excel workbook (.xlsx).");
  let total = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data, {
      filter: (f) => {
        const wanted =
          f.name === "xl/workbook.xml" ||
          f.name === "xl/_rels/workbook.xml.rels" ||
          f.name === "xl/sharedStrings.xml" ||
          /^xl\/worksheets\/sheet\d+\.xml$/.test(f.name);
        if (!wanted) return false;
        total += f.originalSize;
        if (total > MAX_UNCOMPRESSED) throw new XlsxError("The workbook is too large.");
        return true;
      },
    });
  } catch (e) {
    if (e instanceof XlsxError) throw e;
    throw new XlsxError("The file is not a readable Excel workbook (.xlsx).");
  }
  const dec = new TextDecoder();
  const xml = (name: string) => (files[name] ? (parser.parse(dec.decode(files[name])) as Node) : null);

  // First sheet in workbook order → its part via the relationships.
  const wb = xml("xl/workbook.xml");
  const sheets = (((wb?.workbook as Node | undefined)?.sheets as Node | undefined)?.sheet as Node[] | undefined) ?? [];
  const first = sheets[0];
  if (!first) throw new XlsxError("The workbook has no worksheet.");
  const rid = String(first["@_id"] ?? "");
  const rels = ((xml("xl/_rels/workbook.xml.rels")?.Relationships as Node | undefined)?.Relationship as Node[] | undefined) ?? [];
  const target = String(rels.find((r) => r["@_Id"] === rid)?.["@_Target"] ?? "worksheets/sheet1.xml").replace(/^\/?xl\//, "");
  const sheetPath = `xl/${target.replace(/^\//, "")}`;
  const sheet = xml(sheetPath) ?? xml("xl/worksheets/sheet1.xml");
  if (!sheet) throw new XlsxError("The first worksheet could not be read.");

  const shared = (((xml("xl/sharedStrings.xml")?.sst as Node | undefined)?.si as Node[] | undefined) ?? []).map(stringItem);

  const rowsNode = (((sheet.worksheet as Node | undefined)?.sheetData as Node | undefined)?.row as Node[] | undefined) ?? [];
  const rows: CellValue[][] = [];
  for (const row of rowsNode) {
    const idx = Number(row["@_r"] ?? rows.length + 1) - 1;
    const out: CellValue[] = [];
    for (const c of (row.c as Node[] | undefined) ?? []) {
      const col = columnIndex(String(c["@_r"] ?? ""));
      const t = String(c["@_t"] ?? "n");
      const v = textOf(c.v);
      let value: CellValue;
      if (t === "s") value = shared[Number(v)] ?? "";
      else if (t === "inlineStr") value = stringItem(c.is as Node);
      else if (t === "str" || t === "e") value = v;
      else if (t === "b") value = v === "1";
      else value = v === "" ? null : Number(v);
      out[col] = value;
    }
    if (idx >= 0 && idx < 100000) rows[idx] = out;
  }
  return { sheetName: decodeRefs(String(first["@_name"] ?? "Sheet1")), rows: Array.from(rows, (r) => r ?? []) };
}
