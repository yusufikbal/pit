import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("derToPem", () => {
  it("wraps DER bytes as PEM and keeps PEM as it is", async () => {
    const { derToPem } = await import("../patentRegisterFetch");
    const pem = derToPem(Buffer.from([1, 2, 3, 4]));
    expect(pem).toBe("-----BEGIN CERTIFICATE-----\nAQIDBA==\n-----END CERTIFICATE-----\n");
    expect(derToPem(Buffer.from(pem, "latin1"))).toBe(pem);
  });
});
