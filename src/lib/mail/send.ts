import "server-only";

/**
 * E-mail through Resend (https://resend.com): one HTTPS call, no SMTP.
 *
 *   RESEND_API_KEY  API key from the Resend dashboard (Vercel environment variable, never in code)
 *   MAIL_FROM       sender, e.g. "PIT <pit@example.com>"; its domain must be verified in Resend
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

/** Names of the missing settings (never values). */
export function mailProblem(): string | null {
  const missing = [!process.env.RESEND_API_KEY?.trim() && "RESEND_API_KEY", !process.env.MAIL_FROM?.trim() && "MAIL_FROM"].filter(Boolean);
  return missing.length ? `E-mail is not set up: add ${missing.join(" and ")} in the Vercel project settings.` : null;
}

export function mailFrom(): string | null {
  return process.env.MAIL_FROM?.trim() || null;
}

export async function sendMail(mail: Mail): Promise<{ id: string | null }> {
  const problem = mailProblem();
  if (problem) throw new Error(problem);
  const res = await fetch(RESEND_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`, "Content-Type": "application/json" },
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
