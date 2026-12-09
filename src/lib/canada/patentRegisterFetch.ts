import "server-only";
import http from "node:http";
import https from "node:https";
import tls from "node:tls";
import { X509Certificate } from "node:crypto";
import { HC_PATENT_REGISTER_ZIP, parsePatentRegisterZip, type HcPatentRegister } from "./patentRegister";
import { loadPatentRegister, savePatentRegister } from "./patentRegisterStore";

/**
 * Downloads Health Canada's Patent.zip on the server.
 *
 * pr-rdb.hc-sc.gc.ca sends its certificate without the intermediate certificate. Browsers complete
 * such chains themselves from the certificate's "CA Issuers" address (AIA); Node does not. So, as
 * browsers do, the intermediate is fetched from that address and the connection is then verified
 * in full against Node's trusted roots plus that intermediate. Verification is never switched off.
 */

const TIMEOUT = 45_000;

function get(url: string, opts: https.RequestOptions = {}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith("https:") ? https : http;
    const req = lib.get(url, { ...opts, timeout: TIMEOUT }, (res) => {
      if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        resolve(get(new URL(res.headers.location, url).toString(), opts));
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`HTTP ${res.statusCode}`));
        return;
      }
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => resolve(Buffer.concat(chunks)));
      res.on("error", reject);
    });
    req.on("timeout", () => req.destroy(new Error("timed out")));
    req.on("error", reject);
  });
}

/** The certificate's "CA Issuers" address (read only; nothing is sent over this connection). */
function issuerAddress(host: string): Promise<string | null> {
  return new Promise((resolve) => {
    const socket = tls.connect({ host, port: 443, servername: host, rejectUnauthorized: false }, () => {
      const info = socket.getPeerCertificate().infoAccess as Record<string, string[]> | undefined;
      socket.end();
      resolve(info?.["CA Issuers - URI"]?.find((u) => /^https?:\/\//.test(u)) ?? null);
    });
    socket.setTimeout(TIMEOUT, () => {
      socket.destroy();
      resolve(null);
    });
    socket.on("error", () => resolve(null));
  });
}

export function derToPem(der: Buffer): string {
  const text = der.toString("latin1");
  if (text.includes("-----BEGIN CERTIFICATE-----")) return text;
  const b64 = der.toString("base64").match(/.{1,64}/g)!.join("\n");
  return `-----BEGIN CERTIFICATE-----\n${b64}\n-----END CERTIFICATE-----\n`;
}

const CHAIN_ERRORS = new Set(["UNABLE_TO_VERIFY_LEAF_SIGNATURE", "UNABLE_TO_GET_ISSUER_CERT_LOCALLY", "UNABLE_TO_GET_ISSUER_CERT"]);

export async function downloadPatentZip(): Promise<Buffer> {
  try {
    return await get(HC_PATENT_REGISTER_ZIP);
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code ?? "";
    if (!CHAIN_ERRORS.has(code)) throw e;
    const host = new URL(HC_PATENT_REGISTER_ZIP).hostname;
    const aia = await issuerAddress(host);
    if (!aia) throw new Error("The Health Canada server's certificate chain is incomplete and names no issuer address.");
    // Follow the issuer addresses (up to three certificates) until one is issued by a trusted root.
    const roots = tls.rootCertificates.map((r) => new X509Certificate(r));
    const intermediates: string[] = [];
    let next: string | null = aia;
    for (let i = 0; i < 3 && next; i++) {
      const pem = derToPem(await get(next));
      intermediates.push(pem);
      const cert = new X509Certificate(pem);
      if (roots.some((r) => cert.checkIssued(r) && cert.verify(r.publicKey))) break;
      next = /CA Issuers - URI:(\S+)/.exec(cert.infoAccess ?? "")?.[1] ?? null;
    }
    return await get(HC_PATENT_REGISTER_ZIP, { ca: [...tls.rootCertificates, ...intermediates] });
  }
}

let running: Promise<HcPatentRegister["meta"]> | null = null;
let lastAttempt = 0;

/** Downloads, reads and saves the register (one run at a time). */
export function refreshPatentRegister(by = "automatic (Health Canada)"): Promise<HcPatentRegister["meta"]> {
  if (running) return running;
  lastAttempt = Date.now();
  running = (async () => {
    const zip = await downloadPatentZip();
    const parsed = parsePatentRegisterZip(new Uint8Array(zip));
    if (parsed.errors.length) throw new Error(parsed.errors.join(" "));
    const current = await loadPatentRegister().catch(() => null);
    const data: HcPatentRegister = {
      meta: {
        version: (current?.meta.version ?? 0) + 1,
        updatedAt: new Date().toISOString(),
        updatedBy: by,
        fileName: "Patent.zip (downloaded)",
        drugs: parsed.drugs.length,
        patents: parsed.patents.length,
      },
      drugs: parsed.drugs,
      patents: parsed.patents,
    };
    await savePatentRegister(data);
    return data.meta;
  })().finally(() => {
    running = null;
  });
  return running;
}

/** A daily refresh is due: no copy, or the copy is older than 24 hours; at most one attempt per hour. */
export function refreshDue(meta: HcPatentRegister["meta"] | null): boolean {
  if (Date.now() - lastAttempt < 3600_000) return false;
  return !meta || Date.now() - Date.parse(meta.updatedAt) > 24 * 3600_000;
}
