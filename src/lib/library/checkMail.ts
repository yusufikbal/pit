import "server-only";
import { formatDate, formatDateTime } from "../dates";
import { mailFrom, mailProblem, sendMail } from "../mail/send";
import type { RecordCheck } from "./check";
import { buildCheckWorkbook, checkReportFileName, checkTotals } from "./checkReport";
import { loadCheckReport } from "./checkService";
import { loadLibrary, readRaw, writeRaw } from "./store";

const STORE = "pit-library/mail-settings.json";
export const MAX_RECIPIENTS = 25;

export interface MailSettings {
  recipients: string[];
  /** Send the report when a check of every medicine has finished. */
  afterCheck: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
  lastSent: { at: string; to: number; by: string; error: string | null; test?: boolean } | null;
}

const EMPTY: MailSettings = { recipients: [], afterCheck: false, updatedAt: null, updatedBy: null, lastSent: null };

export async function loadMailSettings(): Promise<MailSettings> {
  const raw = await readRaw(STORE).catch(() => null);
  return raw ? { ...EMPTY, ...(JSON.parse(raw) as Partial<MailSettings>) } : { ...EMPTY };
}

export async function saveMailSettings(s: MailSettings): Promise<void> {
  await writeRaw(STORE, JSON.stringify(s));
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const siteUrl = () => {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  return host ? `https://${host}` : null;
};

function body(results: RecordCheck[], libraryFile: string | null, why: string) {
  const t = checkTotals(results);
  const errors = results
    .flatMap((x) => x.issues.filter((i) => i.severity === "error").map((i) => ({ x, i })))
    .sort((a, b) => a.x.row - b.x.row)
    .slice(0, 25);
  const site = siteUrl();
  const line = `${t.errors} errors · ${t.warnings} to check · in ${t.medicinesWithIssues} of ${t.checked} medicines checked`;
  const text = [
    "PIT library check",
    line,
    t.notFullyChecked ? `${t.notFullyChecked} medicines were not fully checked (EPO or EMA not reachable).` : "",
    t.lastRun ? `Last check: ${formatDateTime(t.lastRun)}` : "",
    "",
    ...errors.map(({ x, i }) => `${x.title} (Excel row ${x.row}) · ${i.region ? `${i.region} ` : ""}${i.field}: ${i.message} Library: ${i.library}. Official: ${i.official}.`),
    errors.length ? "" : "No errors.",
    "The full list is in the attached Excel file.",
    site ? `Uploads page: ${site}/uploads` : "",
    "",
    why,
  ].join("\n");
  const td = 'style="padding:6px 10px;border-top:1px solid #e5e5e5;vertical-align:top;font-size:13px"';
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#171a20;max-width:760px">
<h2 style="font-size:20px;margin:0 0 6px">PIT library check</h2>
<p style="margin:0 0 4px;font-size:15px"><b style="color:#A12F2F">${t.errors} errors</b> · <b style="color:#B8540B">${t.warnings} to check</b> · in ${t.medicinesWithIssues} of ${t.checked} medicines checked</p>
<p style="margin:0 0 14px;font-size:13px;color:#5c5e62">${esc(libraryFile ?? "Library")}${t.lastRun ? ` · last check ${esc(formatDateTime(t.lastRun))}` : ""}${t.notFullyChecked ? ` · ${t.notFullyChecked} not fully checked` : ""}</p>
${
  errors.length
    ? `<table style="border-collapse:collapse;width:100%"><tr style="text-align:left;font-size:12px;color:#5c5e62"><th style="padding:6px 10px">Medicine</th><th style="padding:6px 10px">Problem</th><th style="padding:6px 10px">Library</th><th style="padding:6px 10px">Official</th></tr>
${errors
  .map(
    ({ x, i }) =>
      `<tr><td ${td}><b>${esc(x.title)}</b><br><span style="color:#5c5e62">Excel row ${x.row} · ${esc(i.region ? `${i.region} ` : "")}${esc(i.field)}</span></td><td ${td}>${esc(i.message)}</td><td ${td}>${esc(i.library)}</td><td ${td}>${esc(i.official)}</td></tr>`,
  )
  .join("\n")}</table>`
    : `<p style="font-size:14px;color:#256B42">No errors.</p>`
}
<p style="font-size:13px;margin-top:14px">The full list (errors and items to check) is in the attached Excel file.${site ? ` <a href="${site}/uploads">Open Uploads in PIT</a>.` : ""}</p>
<p style="font-size:12px;color:#5c5e62">${esc(why)} PIT calculation from public sources, not legal advice.</p>
</div>`;
  return { html, text };
}

/** A short test e-mail to the saved recipients: shows whether sending works, without a check report. */
export async function sendTestMail(by: string): Promise<{ to: number }> {
  const problem = mailProblem();
  if (problem) throw new Error(problem);
  const settings = await loadMailSettings();
  if (!settings.recipients.length) throw new Error("No recipients saved.");
  const at = new Date().toISOString();
  let error: string | null = null;
  try {
    await sendMail({
      to: settings.recipients,
      subject: "PIT test e-mail",
      text: `This is a test e-mail from PIT, sent by ${by} at ${formatDateTime(at)}.\nLibrary check reports will come from ${mailFrom()}.`,
      html: `<div style="font-family:Arial,Helvetica,sans-serif;color:#171a20"><p>This is a test e-mail from PIT, sent by ${esc(by)} at ${esc(formatDateTime(at))}.</p><p style="color:#5c5e62">Library check reports will come from ${esc(mailFrom() ?? "")}.</p></div>`,
    });
  } catch (e) {
    error = (e as Error).message;
  }
  await saveMailSettings({ ...settings, lastSent: { at, to: settings.recipients.length, by, error, test: true } }).catch(() => undefined);
  if (error) throw new Error(error);
  return { to: settings.recipients.length };
}

/** Sends the last library check (Excel attached) to the saved recipients. */
/**
 * E-mails a check report to the saved recipients: PIT's library check, or — with `file` — the check
 * of a file that was not published (its results come from the browser; they are not stored).
 */
export async function sendCheckReport(
  by: string,
  why: string,
  file?: { name: string; records: number; results: RecordCheck[] },
): Promise<{ to: number; checked: number }> {
  const problem = mailProblem();
  if (problem) throw new Error(problem);
  const settings = await loadMailSettings();
  if (!settings.recipients.length) throw new Error("No recipients saved.");
  let results: RecordCheck[];
  let meta: { libraryFile: string; libraryUpdatedAt: string | null; libraryRecords: number };
  if (file) {
    if (!file.results.length) throw new Error("No results to send yet: run the check first.");
    results = file.results;
    meta = { libraryFile: `${file.name} (checked file, not published)`, libraryUpdatedAt: null, libraryRecords: file.records };
  } else {
    const lib = await loadLibrary();
    const report = await loadCheckReport(lib);
    if (!lib || !report?.results.length) throw new Error("No library check to send yet: run the check first.");
    results = report.results;
    meta = { libraryFile: lib.meta.fileName, libraryUpdatedAt: lib.meta.updatedAt, libraryRecords: lib.records.length };
  }
  const generatedAt = new Date().toISOString();
  const xlsx = buildCheckWorkbook(results, { ...meta, generatedAt });
  const t = checkTotals(results);
  const { html, text } = body(results, meta.libraryFile, why);
  let error: string | null = null;
  try {
    await sendMail({
      to: settings.recipients,
      subject: `PIT ${file ? `file check (${file.name})` : "library check"} · ${t.errors} ${t.errors === 1 ? "error" : "errors"}, ${t.warnings} to check · ${formatDate(generatedAt.slice(0, 10))}`,
      html,
      text,
      attachments: [{ filename: checkReportFileName(generatedAt), content: xlsx }],
    });
  } catch (e) {
    error = (e as Error).message;
  }
  await saveMailSettings({ ...settings, lastSent: { at: generatedAt, to: settings.recipients.length, by, error } }).catch(() => undefined);
  if (error) throw new Error(error);
  return { to: settings.recipients.length, checked: results.length };
}
