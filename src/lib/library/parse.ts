/**
 * Excel rows → drug patent library.
 *
 * Built against the library sheet "Patent Kütüphanesi" (columns: Title,
 * Molekül Patenti (TR), Veri Koruma (TR), Earliest Launch Date, Molekül
 * Patenti (EU), Veri Koruma (EU), Açıklama, Rapor Türü, Rapor Tarihi). Column
 * order does not matter; headers are matched by name.
 *
 * The "Açıklama" notes are read line by line. A line naming a patent looks like
 *   [TR status –] [TR2018/16757T4 –] EP3127542B1 (2031[ - SPC]): subject
 * with TR status "Possibly will be valid in TR", "TR Invalid" / "Invalid in
 * TR" or "TR Expired"; a TR number means the EP patent was validated in TR.
 * Lines without a patent number are kept as remarks. The original text is kept
 * on every record.
 */
import { excelSerialToIso, type CellValue } from "./xlsx";
import type { LibraryPatent, LibraryRecord, ProtectionValue, TrValidity } from "./model";

export interface ParseResult {
  records: LibraryRecord[];
  errors: string[];
  warnings: string[];
}

const COLUMNS = {
  title: ["title", "etken madde", "molekul", "active ingredient"],
  trMolecule: ["molekul patenti (tr)"],
  trData: ["veri koruma (tr)"],
  launch: ["earliest launch date"],
  euMolecule: ["molekul patenti (eu)"],
  euData: ["veri koruma (eu)"],
  notes: ["aciklama", "description", "notes"],
  reportType: ["rapor turu", "report type"],
  reportDate: ["rapor tarihi", "report date"],
} as const;
type ColumnKey = keyof typeof COLUMNS;
const REQUIRED: ColumnKey[] = ["title", "trMolecule", "trData", "euMolecule", "euData", "notes"];
const LABEL: Record<ColumnKey, string> = {
  title: "Title",
  trMolecule: "Molekül Patenti (TR)",
  trData: "Veri Koruma (TR)",
  launch: "Earliest Launch Date",
  euMolecule: "Molekül Patenti (EU)",
  euData: "Veri Koruma (EU)",
  notes: "Açıklama",
  reportType: "Rapor Türü",
  reportDate: "Rapor Tarihi",
};

/** Lower case, no diacritics (Turkish dotless/dotted i included), single spaces. */
export function fold(s: string): string {
  return s
    .replace(/İ/g, "i")
    .replace(/I/g, "i")
    .replace(/ı/g, "i")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function cellText(v: CellValue | undefined): string {
  if (v === null || v === undefined) return "";
  return String(v).replace(/\r\n?/g, "\n").trim();
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

/** "24.01.2031", "1.10.2033", "31/08/2030" → ISO; invalid dates → null. */
export function parseDmy(s: string): string | null {
  const m = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(s.trim());
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${pad(mo)}-${pad(d)}`;
}

/** A protection cell: "24.01.2031", "02.10.2033 (SPC)", "Expired", "Invalid", "N/A", "12.12.2030 (orphan)", "*Expired". */
export function parseProtection(v: CellValue | undefined): ProtectionValue {
  const raw = typeof v === "number" ? excelSerialToIso(v) ?? String(v) : cellText(v);
  const out: ProtectionValue = { kind: "empty", date: null, note: null, marked: false, raw };
  if (!raw) return out;
  let s = raw;
  if (s.includes("*")) {
    out.marked = true;
    s = s.replace(/\*/g, "").trim();
  }
  const paren = /\(([^)]*)\)\s*$/.exec(s);
  if (paren) {
    out.note = paren[1].trim() || null;
    s = s.slice(0, paren.index).trim();
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    out.kind = "date";
    out.date = s;
    return out;
  }
  const iso = parseDmy(s);
  if (iso) {
    out.kind = "date";
    out.date = iso;
    return out;
  }
  const f = fold(s);
  if (!f) out.kind = out.marked ? "other" : "empty";
  else if (/^(expired|sona erdi|suresi doldu)$/.test(f)) out.kind = "expired";
  else if (/^(invalid|gecersiz)$/.test(f)) out.kind = "invalid";
  else if (/^(n\/a|na|yok|-)$/.test(f)) out.kind = "na";
  else out.kind = "other";
  return out;
}

const TR_NO = /\bTR\s?\d{3,4}\s?\/\s?\d{2,6}(?:\s?T\d)?\b/gi;
const EP_NO = /\bEP\s?\d{7}(?:\s?[AB]\d)?\b/gi;
const WO_NO = /\bWO\s?\d{4}\s?\/?\s?\d{6}(?:\s?A\d)?\b/gi;
const ANY_NO = /\b(?:TR\s?\d{3,4}\s?\/\s?\d{2,6}|EP\s?\d{7}|WO\s?\d{4}\s?\/?\s?\d{6})/i;

const clean = (s: string) => s.replace(/\s+/g, "").toUpperCase();

const NUMBER_WITH_PAREN = new RegExp(String.raw`(?:TR\s?\d{3,4}\s?\/\s?\d{2,6}(?:\s?T\d)?|EP\s?\d{7}(?:\s?[AB]\d)?|WO\s?\d{4}\s?\/?\s?\d{6}(?:\s?A\d)?)(?:\s*\([^)]*\))?`, "gi");

/**
 * Head (numbers and statuses) and subject of a note line. The subject is the
 * text after the first ":" outside parentheses that follows a patent number;
 * otherwise the text after the last number (and its parenthesis) behind a
 * "-", "–", ";" or "="; otherwise a "Formülasyon Patenti:"-style label in front.
 */
function splitSubject(line: string): { head: string; subject: string | null } {
  const first = ANY_NO.exec(line);
  const from = first ? first.index : 0;
  let depth = 0;
  for (let i = from; i < line.length; i++) {
    const ch = line[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    else if (ch === ":" && depth === 0) {
      return { head: line.slice(0, i).trim(), subject: line.slice(i + 1).trim() || null };
    }
  }
  const matches = [...line.matchAll(NUMBER_WITH_PAREN)];
  const last = matches.at(-1);
  const label = /^\s*([^:]{3,40}):\s*$/.exec(line.slice(0, from))?.[1]?.replace(/^\*\s*/, "").trim() ?? null;
  if (last) {
    const end = (last.index ?? 0) + last[0].length;
    const rest = line.slice(end).replace(/^\s*[-–—;=]\s*/, "").trim();
    // "EP… - Valid in TR until 21.11.2032 - RLD Tuz Patenti", "EP… - Invalid in TR, Valid in EU until 05.10.2037 - …":
    // the status (and its date) belongs to the patent, the text after it is the subject.
    if (/^(?:in)?valid\b|^possibly\b|^poss\w*\b|^expired\b|^revoked\b|^withdrawn\b/i.test(rest)) {
      const m = /^(.*?\b(?:until|till)\s+(?:\d{1,2}[./]){0,2}\d{4}|[^-–—]*?)\s*(?:[-–—]\s*(.*))?$/i.exec(rest);
      if (m) return { head: `${line.slice(0, end).trim()} - ${m[1].trim()}`, subject: m[2]?.trim() || null };
    }
    if (rest && /[A-Za-zÇĞİÖŞÜçğıöşü]/.test(rest) && !/^(ve|and)\b/i.test(rest)) {
      return { head: line.slice(0, end).trim(), subject: rest };
    }
  }
  return { head: line.trim(), subject: label };
}

function trValidityOf(text: string, hasTrNumber: boolean, paren: string): TrValidity {
  const f = fold(text);
  // "Possibly will be valid in TR" and its spellings in the library ("Possbly", "vald", "n TR").
  if (/\bposs\w*\b/.test(f)) return "possibly";
  if (/tr\s+invalid|invalid\s+in\s+tr|tr'?\s?de gecersiz|tr'?\s?de gecerli degil|not valid in tr/.test(f)) return "invalid";
  if (/tr\s+expired/.test(f)) return "expired";
  if (/\bvalid in tr\b|tr'?\s?de gecerli\b/.test(f)) return "validated";
  if (hasTrNumber) return /expired/i.test(paren) ? "expired" : "validated";
  return "unknown";
}

/** "(2031)", "(2032 - SPC)", "(TR: 2028, EU: 2033)", "(Revoked)", "(Possibly valid until 2045)", "(05.11.2041)", "(08.2031)". */
function parseExpiry(paren: string, tail: string): LibraryPatent["expiry"] & { flag: LibraryPatent["flag"] } {
  const text = [paren, tail].filter(Boolean).join(" ").trim();
  const f = fold(text);
  const tr = /\bTR\s*:\s*([^,)]+)/i.exec(text)?.[1]?.trim() ?? null;
  const eu = /\bEU\s*:\s*([^,)]+)/i.exec(text)?.[1]?.trim() ?? null;
  const yearOf = (s: string | null) => (s && /\b(19|20)\d{2}\b/.exec(s) ? Number(/\b(19|20)\d{2}\b/.exec(s)![0]) : null);
  let date: string | null = null;
  let year: number | null = null;
  if (tr || eu) {
    // Separate TR / EU values: the overall year is the EU one (else TR).
    year = yearOf(eu) ?? yearOf(tr);
    const d = eu ? /(\d{1,2}[./]\d{1,2}[./]\d{4})/.exec(eu)?.[1] : null;
    date = d ? parseDmy(d) : null;
  } else {
    const d = /(\d{1,2}[./]\d{1,2}[./]\d{4})/.exec(text)?.[1];
    date = d ? parseDmy(d) : null;
    const years = [...text.matchAll(/\b(19|20)\d{2}\b/g)].map((m) => Number(m[0]));
    year = date ? Number(date.slice(0, 4)) : years.length ? Math.max(...years) : null;
  }
  const flag: LibraryPatent["flag"] = /revok/.test(f)
    ? "revoked"
    : /withdrawn|geri cekil/.test(f)
      ? "withdrawn"
      : /expired/.test(f)
        ? "expired"
        : /^gecersiz$/.test(f)
          ? "invalid"
          : null;
  return { text: text || null, year, date, tr, eu, spc: /\bspc\b/i.test(text), flag };
}

/**
 * One entry per patent: the same EP (or WO / TR) number named on several note lines is merged.
 * Every line and subject is kept (assessment notes are never dropped); the first stated end and TR
 * status are used, and a different value on another line stays readable in `lines`.
 */
export function mergeDuplicatePatents(list: LibraryPatent[]): LibraryPatent[] {
  const out: LibraryPatent[] = [];
  const byKey = new Map<string, LibraryPatent>();
  const keyOf = (p: LibraryPatent) => (p.ep ? p.ep.replace(/[A-Z]\d?$/, "") : (p.wo ?? p.tr ?? ""));
  for (const p of list) {
    const k = keyOf(p);
    const prev = k ? byKey.get(k) : undefined;
    if (!prev) {
      const first = { ...p, lines: p.lines ?? [p.line] };
      if (k) byKey.set(k, first);
      out.push(first);
      continue;
    }
    const lines = [...(prev.lines ?? [prev.line]), ...(p.lines ?? [p.line])].filter((l, i, a) => l && a.indexOf(l) === i);
    const subjects = [prev.subject, p.subject].filter((s, i, a): s is string => !!s && a.indexOf(s) === i);
    Object.assign(prev, {
      ep: prev.ep && p.ep && p.ep.length > prev.ep.length ? p.ep : prev.ep,
      tr: prev.tr ?? p.tr,
      wo: prev.wo ?? p.wo,
      tr_validity: prev.tr_validity === "unknown" ? p.tr_validity : prev.tr_validity,
      expiry: prev.expiry.text || prev.expiry.year ? prev.expiry : p.expiry,
      flag: prev.flag ?? p.flag,
      subject: subjects.join(" / ") || null,
      line: lines.join("\n"),
      lines,
    });
  }
  return out;
}

/** Patents named on one note line (several can be separated by ";", "," or "ve" / "and"). */
export function parsePatentLine(line: string): LibraryPatent[] {
  if (!ANY_NO.test(line)) return [];
  const { head, subject } = splitSubject(line);
  const segments = head
    .split(
      /;\s*|,\s*(?=\*?\s*(?:TR|EP|WO)\s?\d)|\s+(?:ve|and)\s+(?=(?:TR|EP|WO)\s?\d)|(?<=(?:EP|WO)\s?[\dA-Z/]+\s*\([^)]*\))\s*[-–]\s*(?=(?:EP|WO)\s?\d)/i,
    )
    .filter((s) => ANY_NO.test(s));
  const out: LibraryPatent[] = [];
  let prefix = head.slice(0, ANY_NO.exec(head)?.index ?? 0); // status words before the first number apply to all
  // Explicit status words in the subject ("WO…: Withdrawn.", "(PATENT REVOKED)").
  const subjectFlag: LibraryPatent["flag"] = !subject
    ? null
    : /\brevoked\b|hükümsüz/i.test(subject)
      ? "revoked"
      : /^\W*withdrawn\b|\bwithdrawn\W*$|geri çekil/i.test(subject)
        ? "withdrawn"
        : null;
  // A revocation that is under appeal is not final ("Hükümsüz kılındı, temyizde", "revoked, under appeal").
  const underAppeal = /temyiz|under appeal|appeal pending/i.test(line);
  for (const seg of segments) {
    const tr = seg.match(TR_NO)?.[0] ?? null;
    const ep = seg.match(EP_NO)?.[0] ?? null;
    const wo = seg.match(WO_NO)?.[0] ?? null;
    // Parenthesis right after the EP (or WO / TR) number, and any "- Possibly valid until …" tail.
    const main = ep ?? wo ?? tr ?? "";
    const after = seg.slice(seg.indexOf(main) + main.length);
    // First parenthesis after the main number in this segment ("EP… - WO… (Withdrawn)" included).
    const paren = /\(([^)]*)\)/.exec(after)?.[1] ?? "";
    const tail = paren ? "" : /^\s*-\s*((?:possibly|poss\w*|valid|invalid|expired|revoked|withdrawn)[^:]*)/i.exec(after)?.[1] ?? "";
    // TR expiry when written next to the TR number: "TR2019/13031T4 (2035) - EP…", "EP… =TR2021/002477 (2031)"
    const trParen = tr && tr !== main ? /^\s*\(([^)]*)\)/.exec(seg.slice(seg.indexOf(tr) + tr.length))?.[1] ?? null : null;
    const exp = parseExpiry(paren, tail);
    const trYear = trParen && /\b(19|20)\d{2}\b/.test(trParen) ? trParen.trim() : null;
    const statusText = `${prefix} ${seg.replace(main, "")} ${paren} ${tail}`;
    out.push({
      ep: ep ? clean(ep) : null,
      tr: tr ? clean(tr) : null,
      wo: wo ? clean(wo) : null,
      tr_validity: trValidityOf(statusText, !!tr, `${paren} ${trParen ?? ""}`),
      expiry: {
        text: exp.text,
        year: exp.year ?? (trYear ? Number(/\b(19|20)\d{2}\b/.exec(trYear)![0]) : null),
        date: exp.date,
        tr: exp.tr ?? trYear,
        eu: exp.eu,
        spc: exp.spc,
      },
      flag: ((f) => (f === "revoked" && underAppeal ? "revoked-appeal" : f))(exp.flag ?? subjectFlag),
      subject,
      line,
    });
    prefix = "";
  }
  // "EP1 ve EP2 (2039)": a patent without its own date or status shares the one written after the next.
  for (let i = out.length - 2; i >= 0; i--) {
    const cur = out[i];
    const next = out[i + 1];
    if (!cur.expiry.text && !cur.flag && next.expiry.text) {
      cur.expiry = { ...next.expiry };
      cur.flag = next.flag;
    }
  }
  return out;
}

/** Dosage-form words written after a " - " in a title ("Semaglutide - Injection"): not active ingredients. */
const FORM_WORDS =
  /^(injection|injectable|infusion|tablets?|film[- ]coated tablets?|capsules?|cream|gel|ointment|oral|oral solution|solution|suspension|spray|nasal spray|inhaler|inhalation|powder|patch|film|sachets?|drops|eye drops|ophthalmic|topical|iv|sc|im|implant|syrup|emulsion|foam|lotion|suppository|pen|vial|depot|extended[- ]release|er|xr|sr|mr|liposomal)$/i;

/**
 * Title → active ingredients and aliases. Ingredients are separated by "+", "&", "/" or a dash
 * with spaces around it ("Olopatadine - Mometasone"; "L-Lysine" stays one word); a dosage form after
 * a dash ("Semaglutide - Injection") is kept as an alias; names in parentheses are aliases.
 */
export function splitTitle(title: string): { ingredients: string[]; aliases: string[] } {
  const aliases: string[] = [];
  const base = title.replace(/\(([^)]*)\)/g, (_m, inner: string) => {
    aliases.push(...inner.split(/\s*[+&,]\s*/).map((s) => s.trim()).filter(Boolean));
    return " ";
  });
  const ingredients: string[] = [];
  for (const part of base.split(/\s*(?:\+|&|\/)\s*|\s+[-–]\s+/)) {
    const s = part.replace(/\s+/g, " ").trim();
    if (!s) continue;
    if (FORM_WORDS.test(s) && ingredients.length) aliases.push(s);
    else ingredients.push(s);
  }
  return { ingredients, aliases };
}

function stableId(title: string, row: number): string {
  let h = 2166136261;
  for (const ch of `${title}#${row}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h >>> 0).toString(36);
}

export function parseLibraryRows(rows: CellValue[][]): ParseResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const headerRow = rows.findIndex((r) => r.some((c) => typeof c === "string" && c.trim()));
  if (headerRow < 0) return { records: [], errors: ["The sheet is empty."], warnings };
  const header = rows[headerRow].map((c) => fold(cellText(c)));
  const col: Partial<Record<ColumnKey, number>> = {};
  for (const key of Object.keys(COLUMNS) as ColumnKey[]) {
    const idx = header.findIndex((h) => (COLUMNS[key] as readonly string[]).includes(h));
    if (idx >= 0) col[key] = idx;
  }
  const missing = REQUIRED.filter((k) => col[k] === undefined);
  if (missing.length) {
    errors.push(`Missing column(s): ${missing.map((k) => LABEL[k]).join(", ")}.`);
    return { records: [], errors, warnings };
  }

  const records: LibraryRecord[] = [];
  for (let i = headerRow + 1; i < rows.length; i++) {
    const r = rows[i];
    const get = (k: ColumnKey) => (col[k] === undefined ? undefined : r[col[k]!]);
    const title = cellText(get("title"));
    if (!title) {
      if (r.some((c) => cellText(c))) warnings.push(`Row ${i + 1}: no title, skipped.`);
      continue;
    }
    const notes = cellText(get("notes"));
    const lines = notes.split(/\n+/).map((l) => l.replace(/^[•\-–]\s*/, "").trim()).filter(Boolean);
    const patents: LibraryPatent[] = [];
    const remarks: string[] = [];
    for (const l of lines) {
      const p = parsePatentLine(l);
      if (p.length) patents.push(...p);
      else remarks.push(l);
    }
    const rd = get("reportDate");
    const reportDate = typeof rd === "number" ? excelSerialToIso(rd) : parseDmy(cellText(rd)) ?? (/^\d{4}-\d{2}-\d{2}/.exec(cellText(rd))?.[0] ?? null);
    const { ingredients, aliases } = splitTitle(title);
    const rec: LibraryRecord = {
      id: stableId(title, i + 1),
      title,
      ingredients,
      aliases,
      tr: { molecule: parseProtection(get("trMolecule")), dataProtection: parseProtection(get("trData")) },
      eu: { molecule: parseProtection(get("euMolecule")), dataProtection: parseProtection(get("euData")) },
      earliestLaunch: parseProtection(get("launch")),
      patents: mergeDuplicatePatents(patents),
      remarks,
      notes,
      reportTypes: cellText(get("reportType"))
        .split(/;#|;|,/)
        .map((s) => s.trim())
        .filter(Boolean),
      reportDate,
      row: i + 1,
    };
    for (const [label, v] of [
      ["Molekül Patenti (TR)", rec.tr.molecule],
      ["Veri Koruma (TR)", rec.tr.dataProtection],
      ["Molekül Patenti (EU)", rec.eu.molecule],
      ["Veri Koruma (EU)", rec.eu.dataProtection],
    ] as const) {
      if (v.kind === "other") warnings.push(`Row ${i + 1} (${title}): "${v.raw}" in ${label} is not a date or status.`);
    }
    records.push(rec);
  }
  if (!records.length) errors.push("No records found under the header row.");
  return { records, errors, warnings };
}
