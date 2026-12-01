import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mapOpsHttpError } from "../errors";

describe("mapOpsHttpError", () => {
  it.each([
    [404, '<fault xmlns="http://ops.epo.org"><code>SERVER.EntityNotFound</code><message>No results found</message></fault>', "PATENT_NOT_FOUND"],
    [403, "<error><code>403</code><message>This request has been rejected due to the violation of Fair Use policy</message></error>", "RATE_LIMIT_EXCEEDED"],
    [403, "<fault><code>CLIENT.Forbidden</code></fault>", "AUTHENTICATION_ERROR"],
    [403, "<fault><code>CLIENT.RobotDetected</code></fault>", "RATE_LIMIT_EXCEEDED"],
    [429, "", "RATE_LIMIT_EXCEEDED"],
    [401, "", "AUTHENTICATION_ERROR"],
    [400, "<fault><code>CLIENT.InvalidAccessToken</code></fault>", "AUTHENTICATION_ERROR"],
    [503, "<fault><code>SERVER.LimitedServerResources</code></fault>", "EPO_API_UNAVAILABLE"],
    [500, "", "EPO_API_UNAVAILABLE"],
  ])("HTTP %s → %s", (status, body, code) => {
    expect(mapOpsHttpError(status, body, null).code).toBe(code);
  });

  it("X-Rejection-Reason header → rate limit; Retry-After in ms is converted", () => {
    const e = mapOpsHttpError(403, "", "60000", "RegisteredQuotaPerWeek");
    expect(e.code).toBe("RATE_LIMIT_EXCEEDED");
    expect(e.retryAfterSeconds).toBe(60);
  });
});

function xmlResponse(body: string, status = 200, headers: Record<string, string> = {}) {
  return new Response(body, { status, headers: { "content-type": "application/xml", ...headers } });
}

describe("OPS client + token manager", () => {
  beforeEach(() => {
    vi.resetModules();
    process.env.EPO_CONSUMER_KEY = "key";
    process.env.EPO_CONSUMER_SECRET = "secret";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.EPO_CONSUMER_KEY;
    delete process.env.EPO_CONSUMER_SECRET;
  });

  it("missing credentials → CREDENTIALS_MISSING", async () => {
    delete process.env.EPO_CONSUMER_KEY;
    const { opsGet } = await import("../client");
    await expect(opsGet("/x")).rejects.toMatchObject({ code: "CREDENTIALS_MISSING" });
  });

  it("authenticates with Basic auth, caches token, refreshes on invalid token", async () => {
    const calls: { url: string; auth: string | null }[] = [];
    let tokenN = 0;
    let first = true;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      const auth = new Headers(init.headers).get("authorization");
      calls.push({ url, auth });
      if (url.endsWith("/auth/accesstoken")) {
        tokenN++;
        return new Response(JSON.stringify({ access_token: `tok${tokenN}`, expires_in: "1199" }), { status: 200 });
      }
      if (first) {
        first = false;
        return xmlResponse("<fault><message>invalid_access_token</message></fault>", 400);
      }
      return xmlResponse("<ok/>", 200, { "x-throttling-control": "idle (other=green:1000)" });
    }));
    const { opsGet } = await import("../client");
    const r = await opsGet("/rest-services/register/publication/epodoc/EP1/biblio");
    expect(r.body).toBe("<ok/>");
    expect(calls[0].auth).toBe(`Basic ${Buffer.from("key:secret").toString("base64")}`);
    expect(calls.filter((c) => c.url.endsWith("/auth/accesstoken"))).toHaveLength(2);
    expect(calls.at(-1)?.auth).toBe("Bearer tok2");
    await opsGet("/again");
    expect(calls.filter((c) => c.url.endsWith("/auth/accesstoken"))).toHaveLength(2); // cached
  });

  it("rejected credentials → AUTHENTICATION_ERROR", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response('{"error":"invalid_client"}', { status: 401 })));
    const { opsGet } = await import("../client");
    await expect(opsGet("/x")).rejects.toMatchObject({ code: "AUTHENTICATION_ERROR" });
  });

  it("network failure → EPO_API_UNAVAILABLE", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("fetch failed");
    }));
    const { opsGet } = await import("../client");
    await expect(opsGet("/x")).rejects.toMatchObject({ code: "EPO_API_UNAVAILABLE" });
  });

  it("quota exceeded → RATE_LIMIT_EXCEEDED with retry-after", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      url.endsWith("/auth/accesstoken")
        ? new Response(JSON.stringify({ access_token: "t", expires_in: "1199" }))
        : xmlResponse("<fault><code>CLIENT.RobotDetected</code></fault>", 403, { "retry-after": "60" }),
    ));
    const { opsGet } = await import("../client");
    await expect(opsGet("/x")).rejects.toMatchObject({ code: "RATE_LIMIT_EXCEEDED", retryAfterSeconds: 60 });
    // subsequent call is blocked locally without hitting OPS
    await expect(opsGet("/y")).rejects.toMatchObject({ code: "RATE_LIMIT_EXCEEDED" });
  });
});

describe("GET /api/patent", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllGlobals());

  it("invalid number → 400 INVALID_PATENT_NUMBER", async () => {
    const { GET } = await import("../../../app/api/patent/route");
    const { NextRequest } = await import("next/server");
    const res = await GET(new NextRequest("http://x/api/patent?number=US123"));
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("INVALID_PATENT_NUMBER");
  });

  it("not found → 404 and no data", async () => {
    process.env.EPO_CONSUMER_KEY = "k";
    process.env.EPO_CONSUMER_SECRET = "s";
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      url.endsWith("/auth/accesstoken")
        ? new Response(JSON.stringify({ access_token: "t", expires_in: "1199" }))
        : xmlResponse('<fault xmlns="http://ops.epo.org"><code>SERVER.EntityNotFound</code><message>No results found</message></fault>', 404),
    ));
    const { GET } = await import("../../../app/api/patent/route");
    const { NextRequest } = await import("next/server");
    const res = await GET(new NextRequest("http://x/api/patent?number=EP9999999"));
    const body = await res.json();
    expect(res.status).toBe(404);
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("PATENT_NOT_FOUND");
    expect(body.data).toBeUndefined();
  });

  it("Live mode never returns demo data, even for demo numbers", async () => {
    delete process.env.EPO_CONSUMER_KEY;
    const { GET } = await import("../../../app/api/patent/route");
    const { NextRequest } = await import("next/server");
    const res = await GET(new NextRequest("http://x/api/patent?number=EP2962690"));
    const body = await res.json();
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("CREDENTIALS_MISSING");
  });

  it("Demo data is off by default", async () => {
    const { GET } = await import("../../../app/api/patent/route");
    const { NextRequest } = await import("next/server");
    const res = await GET(new NextRequest("http://x/api/patent?number=EP2962690&mode=demo"));
    expect((await res.json()).error.code).toBe("DEMO_DISABLED");
  });

  it("Demo data (when re-enabled) is labelled; other numbers are refused", async () => {
    vi.stubEnv("PIT_DEMO_MODE", "true");
    const { GET } = await import("../../../app/api/patent/route");
    const { NextRequest } = await import("next/server");
    const ok = await (await GET(new NextRequest("http://x/api/patent?number=EP2962690B1&mode=demo"))).json();
    expect(ok.ok).toBe(true);
    expect(ok.data.dataSource).toBe("demo");
    expect(ok.data.demo.kind).toBe("register-extract");
    const res = await GET(new NextRequest("http://x/api/patent?number=EP3689365&mode=demo"));
    expect(res.status).toBe(404);
    expect((await res.json()).error.code).toBe("NOT_IN_DEMO");
    vi.unstubAllEnvs();
  });

  it("Demo mode can be disabled on the server", async () => {
    vi.stubEnv("PIT_DEMO_MODE", "false");
    const { GET } = await import("../../../app/api/patent/route");
    const { NextRequest } = await import("next/server");
    const res = await GET(new NextRequest("http://x/api/patent?number=EP2962690&mode=demo"));
    expect((await res.json()).error.code).toBe("DEMO_DISABLED");
    vi.unstubAllEnvs();
  });

  it("health endpoint reports configuration without secrets", async () => {
    process.env.EPO_CONSUMER_KEY = "secret-key-value";
    process.env.EPO_CONSUMER_SECRET = "secret-secret-value";
    const { GET } = await import("../../../app/api/health/route");
    const { NextRequest } = await import("next/server");
    const res = await GET(new NextRequest("http://x/api/health"));
    const text = await res.text();
    expect(JSON.parse(text).live.configured).toBe(true);
    expect(text).not.toContain("secret-key-value");
    expect(text).not.toContain("secret-secret-value");
    delete process.env.EPO_CONSUMER_KEY;
    delete process.env.EPO_CONSUMER_SECRET;
  });
});

describe("GET /api/claims", () => {
  beforeEach(() => {
    vi.resetModules();
    process.env.EPO_CONSUMER_KEY = "k";
    process.env.EPO_CONSUMER_SECRET = "s";
  });
  afterEach(() => vi.unstubAllGlobals());

  it("requests the docdb full text and returns parsed claims", async () => {
    const { readFileSync } = await import("node:fs");
    const path = await import("node:path");
    const xml = readFileSync(path.join(__dirname, "../__fixtures__/claims-ep2400812-a1.xml"), "utf8");
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      calls.push(url);
      return url.endsWith("/auth/accesstoken")
        ? new Response(JSON.stringify({ access_token: "t", expires_in: "1199" }))
        : xmlResponse(xml);
    }));
    const { GET } = await import("../../../app/api/claims/route");
    const { NextRequest } = await import("next/server");
    const res = await GET(new NextRequest("http://x/api/claims?number=EP2400812&kind=A1"));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(calls.at(-1)).toMatch(/\/rest-services\/published-data\/publication\/docdb\/EP\.2400812\.A1\/claims$/);
    expect(body.data.publicationNumber).toBe("EP2400812A1");
    expect(body.data.set).toMatchObject({ lang: "EN" });
    expect(body.data.set.claims[0].number).toBe(1);
    expect(body.data.availableLanguages).toEqual(["EN"]);
  });

  it("no full text → 404 CLAIMS_NOT_AVAILABLE (not 'patent not found')", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      url.endsWith("/auth/accesstoken")
        ? new Response(JSON.stringify({ access_token: "t", expires_in: "1199" }))
        : xmlResponse('<fault xmlns="http://ops.epo.org"><code>SERVER.EntityNotFound</code><message>No results found</message></fault>', 404),
    ));
    const { GET } = await import("../../../app/api/claims/route");
    const { NextRequest } = await import("next/server");
    const res = await GET(new NextRequest("http://x/api/claims?number=EP2962690&kind=B2"));
    expect(res.status).toBe(404);
    expect((await res.json()).error).toMatchObject({ code: "CLAIMS_NOT_AVAILABLE", message: expect.stringContaining("EP2962690B2") });
  });

  it("rejects kinds without claims", async () => {
    const { GET } = await import("../../../app/api/claims/route");
    const { NextRequest } = await import("next/server");
    const res = await GET(new NextRequest("http://x/api/claims?number=EP2962690&kind=A3"));
    expect(res.status).toBe(400);
  });
});

describe("RateLimiter and the live OPS throttling header", () => {
  it("does not block when the system is 'overloaded' but the Register service is green", async () => {
    const { RateLimiter } = await import("../rateLimiter");
    const r = new RateLimiter(6, 2);
    r.observeThrottlingHeader("overloaded (images=green:50, inpadoc=green:30, other=green:1000, retrieval=green:50, search=green:5)");
    expect(r.tryAcquire()).toBe(0);
  });
  it("blocks on red / black for the Register service", async () => {
    const { RateLimiter } = await import("../rateLimiter");
    const r = new RateLimiter(6, 2);
    r.observeThrottlingHeader("busy (other=red:10)");
    expect(r.tryAcquire()).toBeGreaterThan(0);
  });
});
