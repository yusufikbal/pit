import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseRecipients } from "../recipients";

// SMTP: nodemailer's real message builder (stream transport) stands in for the Gmail server.
const smtpCalls: { options: Record<string, unknown>; raw: string }[] = [];
let smtpError: (Error & { responseCode?: number; code?: string }) | null = null;
vi.mock("nodemailer", async () => {
  const real = (await vi.importActual<typeof import("nodemailer")>("nodemailer")).default;
  return {
    default: {
      createTransport: (options: Record<string, unknown>) => {
        const stream = real.createTransport({ streamTransport: true, buffer: true, newline: "unix" });
        return {
          sendMail: async (msg: Parameters<typeof stream.sendMail>[0]) => {
            if (smtpError) throw smtpError;
            const info = (await stream.sendMail(msg)) as { message: Buffer; messageId: string };
            smtpCalls.push({ options, raw: info.message.toString() });
            return info;
          },
          close: () => undefined,
        };
      },
    },
  };
});

const { mailFrom, mailMode, mailProblem, sendMail } = await import("../send");

beforeEach(() => {
  smtpCalls.length = 0;
  smtpError = null;
  for (const k of ["SMTP_USER", "SMTP_PASS", "SMTP_HOST", "SMTP_PORT", "MAIL_FROM", "RESEND_API_KEY"]) vi.stubEnv(k, "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const mail = { to: ["a@x.com", "b@y.org"], subject: "PIT library check", html: "<p>Report</p>", text: "Report", attachments: [{ filename: "r.xlsx", content: new Uint8Array([1, 2, 3]) }] };

describe("mail", () => {
  it("reads recipient lists", () => {
    expect(parseRecipients("A@x.com, b@y.org;\nnot-an-address a@x.com")).toEqual({ valid: ["a@x.com", "b@y.org"], invalid: ["not-an-address"] });
  });

  it("names what is missing, never values", () => {
    expect(mailMode()).toBeNull();
    expect(mailProblem()).toMatch(/add SMTP_USER and SMTP_PASS/);
    vi.stubEnv("SMTP_USER", "pitdata@gmail.com");
    expect(mailProblem()).toMatch(/add SMTP_PASS \(/);
  });

  it("Gmail: smtp.gmail.com:465 over TLS, app password without spaces, sender from the address", async () => {
    vi.stubEnv("SMTP_USER", "pitdata@gmail.com");
    vi.stubEnv("SMTP_PASS", "abcd efgh ijkl mnop");
    expect(mailMode()).toBe("smtp");
    expect(mailFrom()).toBe("PIT <pitdata@gmail.com>");
    await sendMail(mail);
    expect(smtpCalls[0].options).toMatchObject({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: "pitdata@gmail.com", pass: "abcdefghijklmnop" } });
    const raw = smtpCalls[0].raw;
    expect(raw).toMatch(/^From: PIT <pitdata@gmail\.com>$/m);
    expect(raw).toMatch(/^To: a@x\.com, b@y\.org$/m);
    expect(raw).toMatch(/^Subject: PIT library check$/m);
    expect(raw).toMatch(/Content-Disposition: attachment; filename=r\.xlsx/);
    expect(raw).toMatch(/spreadsheetml\.sheet/);
    expect(raw).toContain("AQID");
  });

  it("Gmail: a refused sign-in says to check the app password", async () => {
    vi.stubEnv("SMTP_USER", "pitdata@gmail.com");
    vi.stubEnv("SMTP_PASS", "wrong");
    smtpError = Object.assign(new Error("Invalid login: 535-5.7.8 Username and Password not accepted"), { responseCode: 535, code: "EAUTH" });
    await expect(sendMail(mail)).rejects.toThrow(/app password/);
  });

  it("Resend when no mailbox is set", async () => {
    vi.stubEnv("RESEND_API_KEY", "test-key");
    vi.stubEnv("MAIL_FROM", "PIT <pit@example.com>");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "m1" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    expect((await sendMail(mail)).id).toBe("m1");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect(JSON.parse(String(init.body))).toMatchObject({ from: "PIT <pit@example.com>", attachments: [{ filename: "r.xlsx", content: "AQID" }] });
    expect(smtpCalls).toHaveLength(0);
  });
});
