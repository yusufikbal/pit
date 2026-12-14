import { afterEach, describe, expect, it, vi } from "vitest";
import { parseRecipients } from "../recipients";
import { mailProblem, sendMail } from "../send";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("mail", () => {
  it("reads recipient lists", () => {
    expect(parseRecipients("A@x.com, b@y.org;\nnot-an-address a@x.com")).toEqual({ valid: ["a@x.com", "b@y.org"], invalid: ["not-an-address"] });
  });

  it("names the missing settings, never values", () => {
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("MAIL_FROM", "PIT <pit@example.com>");
    expect(mailProblem()).toBe("E-mail is not set up: add RESEND_API_KEY in the Vercel project settings.");
  });

  it("sends one request to Resend with the attachment in base64", async () => {
    vi.stubEnv("RESEND_API_KEY", "test-key");
    vi.stubEnv("MAIL_FROM", "PIT <pit@example.com>");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "m1" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const r = await sendMail({ to: ["a@x.com"], subject: "S", html: "<p>h</p>", text: "h", attachments: [{ filename: "r.xlsx", content: new Uint8Array([1, 2, 3]) }] });
    expect(r.id).toBe("m1");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-key");
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({ from: "PIT <pit@example.com>", to: ["a@x.com"], subject: "S", attachments: [{ filename: "r.xlsx", content: "AQID" }] });
  });

  it("reports the service's error", async () => {
    vi.stubEnv("RESEND_API_KEY", "test-key");
    vi.stubEnv("MAIL_FROM", "PIT <pit@example.com>");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ message: "The domain is not verified" }), { status: 403 })));
    await expect(sendMail({ to: ["a@x.com"], subject: "S", html: "", text: "" })).rejects.toThrow("HTTP 403: The domain is not verified");
  });
});
