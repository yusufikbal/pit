import "server-only";
import nodemailer from "nodemailer";

/**
 * E-mail, set up with Vercel environment variables (values never in code):
 *
 * Gmail (or another mailbox) over SMTP — no domain of our own needed:
 *   SMTP_USER   the mailbox, e.g. pitdata@gmail.com
 *   SMTP_PASS   a Google app password (Google Account → Security → 2-Step Verification → App passwords)
 *   SMTP_HOST   optional, default smtp.gmail.com
 *   SMTP_PORT   optional, default 465 (TLS)
 *   MAIL_FROM   optional sender name and address, default "PIT <SMTP_USER>"
 *
 * Resend (https://resend.com), used when no SMTP mailbox is set; needs a verified domain:
 *   RESEND_API_KEY, MAIL_FROM
 */
const RESEND_URL = "https://api.resend.com/emails";

export interface MailAttachment {
  filename: string;
  content: Uint8Array;
}

export interface Mail {
  to: string[];
  subject: string;
  html: string;
  text: string;
  attachments?: MailAttachment[];
}

const env = (k: string) => process.env[k]?.trim() || null;

function smtp() {
  const user = env("SMTP_USER");
  const pass = env("SMTP_PASS");
  if (!user || !pass) return null;
  const port = Number(env("SMTP_PORT") ?? 465);
  // Google shows app passwords in groups of four ("abcd efgh ijkl mnop"); the spaces are not part of it.
  return { host: env("SMTP_HOST") ?? "smtp.gmail.com", port, secure: port === 465, user, pass: pass.replace(/\s+/g, "") };
}

/** Which way mail goes, or null when nothing is set up. */
export function mailMode(): "smtp" | "resend" | null {
  if (smtp()) return "smtp";
  if (env("RESEND_API_KEY") && env("MAIL_FROM")) return "resend";
  return null;
}

/** What is missing (names only, never values). */
export function mailProblem(): string | null {
  if (mailMode()) return null;
  const half = env("SMTP_USER") ? "SMTP_PASS" : env("SMTP_PASS") ? "SMTP_USER" : "SMTP_USER and SMTP_PASS";
  return `E-mail is not set up: add ${half} (the Gmail address and its app password) in the Vercel project settings, then redeploy.`;
}

export function mailFrom(): string | null {
  const from = env("MAIL_FROM");
  if (from) return from;
  const s = smtp();
  return s ? `PIT <${s.user}>` : null;
}

async function viaSmtp(mail: Mail): Promise<{ id: string | null }> {
  const s = smtp()!;
  const transport = nodemailer.createTransport({
    host: s.host,
    port: s.port,
    secure: s.secure,
    requireTLS: s.port === 587,
    auth: { user: s.user, pass: s.pass },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });
  try {
    const info = await transport.sendMail({
      from: mailFrom()!,
      to: mail.to,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      attachments: mail.attachments?.map((a) => ({
        filename: a.filename,
        content: Buffer.from(a.content),
        contentType: a.filename.endsWith(".xlsx") ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : undefined,
      })),
    });
    return { id: info.messageId ?? null };
  } catch (e) {
    const err = e as Error & { code?: string; responseCode?: number };
    // Gmail answers 535 when the address or app password is wrong.
    if (err.responseCode === 535 || err.code === "EAUTH")
      throw new Error("The mail server refused the sign-in: check SMTP_USER and the app password in SMTP_PASS (a Google app password, not the account password).");
    throw new Error(`The mail server answered: ${err.message}`);
  } finally {
    transport.close();
  }
}

async function viaResend(mail: Mail): Promise<{ id: string | null }> {
  const res = await fetch(RESEND_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: mailFrom(),
      to: mail.to,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      attachments: mail.attachments?.map((a) => ({ filename: a.filename, content: Buffer.from(a.content).toString("base64") })),
    }),
    signal: AbortSignal.timeout(30_000),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
  if (!res.ok) throw new Error(`The mail service answered HTTP ${res.status}${body.message ? `: ${body.message}` : ""}.`);
  return { id: body.id ?? null };
}

export async function sendMail(mail: Mail): Promise<{ id: string | null }> {
  const mode = mailMode();
  if (!mode) throw new Error(mailProblem()!);
  return mode === "smtp" ? viaSmtp(mail) : viaResend(mail);
}
