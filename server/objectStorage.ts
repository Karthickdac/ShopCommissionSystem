import { createHash, createHmac, randomUUID } from "crypto";
import fs from "fs/promises";
import path from "path";
import { getContext, signFileKey } from "./security";

/**
 * Bill/supplier file storage.
 * Default: local disk under UPLOAD_DIR (default ./uploads), served through the
 * HMAC-signed GET /api/files/:key route (see routes.ts) so WhatsApp can fetch
 * images without exposing the directory.
 * Optional S3/R2: set STORAGE_DRIVER=s3 plus S3_ENDPOINT (R2/MinIO; omit for
 * AWS), S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_REGION and
 * optionally S3_PUBLIC_BASE_URL. Uploads use AWS Signature V4 signed PUTs;
 * returned URLs are SigV4 presigned GETs (or S3_PUBLIC_BASE_URL + key).
 * PUBLIC_BASE_URL prefixes local signed URLs (needed for WhatsApp media).
 */
export class ObjectNotFoundError extends Error {
  constructor() {
    super("Object not found");
    this.name = "ObjectNotFoundError";
    Object.setPrototypeOf(this, ObjectNotFoundError.prototype);
  }
}

const driver = () => (process.env.STORAGE_DRIVER || "local").toLowerCase();
export const uploadDir = () =>
  path.resolve(process.env.UPLOAD_DIR || path.join(process.cwd(), "uploads"));

function safeKey(key: string): string {
  const clean = key.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!clean || clean.includes("..")) throw new Error("Invalid object key");
  return clean;
}
const sha256hex = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");
const hmac = (key: Buffer | string, data: string) =>
  createHmac("sha256", key).update(data).digest();

interface S3Config { endpoint: string; bucket: string; accessKey: string; secretKey: string; region: string }
function s3Config(): S3Config {
  const bucket = process.env.S3_BUCKET || "";
  const accessKey = process.env.S3_ACCESS_KEY_ID || "";
  const secretKey = process.env.S3_SECRET_ACCESS_KEY || "";
  const region = process.env.S3_REGION || "auto";
  if (!bucket || !accessKey || !secretKey) {
    throw new Error(
      "STORAGE_DRIVER=s3 requires S3_BUCKET, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY",
    );
  }
  const endpoint = (process.env.S3_ENDPOINT || `https://s3.${region}.amazonaws.com`).replace(/\/$/, "");
  return { endpoint, bucket, accessKey, secretKey, region };
}
function s3Sign(cfg: S3Config, method: string, key: string, payloadHash: string, extraQuery = "") {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const url = new URL(`${cfg.endpoint}/${cfg.bucket}/${key.split("/").map(encodeURIComponent).join("/")}`);
  const headers: Record<string, string> = {
    host: url.host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  const signedHeaders = Object.keys(headers).sort().join(";");
  const canonicalHeaders = Object.keys(headers).sort().map((h) => `${h}:${headers[h]}\n`).join("");
  const canonicalRequest = [method, url.pathname, extraQuery, canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const scope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256hex(canonicalRequest)].join("\n");
  const kSigning = hmac(hmac(hmac(hmac(`AWS4${cfg.secretKey}`, dateStamp), cfg.region), "s3"), "aws4_request");
  const signature = createHmac("sha256", kSigning).update(stringToSign).digest("hex");
  return { url, headers, amzDate, dateStamp, scope, signedHeaders, signature };
}
async function s3Put(key: string, body: Buffer, contentType: string): Promise<string> {
  const cfg = s3Config();
  const { url, headers, scope, signedHeaders, signature } = s3Sign(cfg, "PUT", key, sha256hex(body));
  const res = await fetch(url, {
    method: "PUT",
    headers: {
      ...headers,
      "content-type": contentType,
      authorization:
        `AWS4-HMAC-SHA256 Credential=${cfg.accessKey}/${scope}, ` +
        `SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
    body: new Uint8Array(body),
  });
  if (!res.ok) throw new Error(`S3 upload failed (${res.status})`);
  if (process.env.S3_PUBLIC_BASE_URL) {
    return `${process.env.S3_PUBLIC_BASE_URL.replace(/\/$/, "")}/${key}`;
  }
  return s3PresignedGet(cfg, key, 7 * 24 * 3600);
}
function s3PresignedGet(cfg: S3Config, key: string, expiresSec: number): string {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const scope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
  const url = new URL(`${cfg.endpoint}/${cfg.bucket}/${key.split("/").map(encodeURIComponent).join("/")}`);
  const params = new URLSearchParams({
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${cfg.accessKey}/${scope}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(expiresSec),
    "X-Amz-SignedHeaders": "host",
  });
  const canonicalRequest = [
    "GET", url.pathname, params.toString(), `host:${url.host}\n`, "host", "UNSIGNED-PAYLOAD",
  ].join("\n");
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256hex(canonicalRequest)].join("\n");
  const kSigning = hmac(hmac(hmac(hmac(`AWS4${cfg.secretKey}`, dateStamp), cfg.region), "s3"), "aws4_request");
  const signature = createHmac("sha256", kSigning).update(stringToSign).digest("hex");
  params.set("X-Amz-Signature", signature);
  return `${url.origin}${url.pathname}?${params.toString()}`;
}

export class ObjectStorageService {
  private async put(key: string, body: Buffer, contentType: string): Promise<string> {
    // New objects are tenant/shop prefixed when a request context exists,
    // so one tenant's files are namespaced away from another's. Signed URLs
    // for older unprefixed keys keep working (read path is unchanged).
    const ctx = getContext();
    const prefixed = ctx?.tenantId && ctx?.shopId && !key.startsWith("tenants/")
      ? `tenants/${ctx.tenantId}/shops/${ctx.shopId}/${key}` : key;
    const clean = safeKey(prefixed);
    if (driver() === "s3") return s3Put(clean, body, contentType);
    const filePath = path.join(uploadDir(), clean);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, body);
    const signed = signFileKey(clean, 7 * 24 * 3600);
    const base = (process.env.PUBLIC_BASE_URL || "").replace(/\/$/, "");
    return base ? `${base}${signed}` : signed;
  }
  /** Read a local object for the signed-file route. Returns null if absent. */
  async readLocal(key: string): Promise<Buffer | null> {
    const clean = safeKey(key);
    try {
      return await fs.readFile(path.join(uploadDir(), clean));
    } catch {
      return null;
    }
  }
  async getObjectEntityUploadURL(): Promise<string> {
    // Direct buffer uploads are used internally; no presigned PUT is exposed
    // to clients. Return a signed GET placeholder key for compatibility.
    return signFileKey(`bills/${randomUUID()}.png`, 900);
  }
  async uploadBillImage(imageBuffer: Buffer, billNo: string): Promise<string> {
    return this.put(`bills/bill-${safeKey(billNo)}-${Date.now()}.jpg`, imageBuffer, "image/jpeg");
  }
  async uploadBillImageSVG(svgBuffer: Buffer, billNo: string): Promise<string> {
    return this.put(`bills/bill-${safeKey(billNo)}-${Date.now()}.svg`, svgBuffer, "image/svg+xml");
  }
  async uploadSupplierBillPdf(pdfBuffer: Buffer, billNo: string, _supplierName: string): Promise<string> {
    return this.put(`supplier-bills/bill-${safeKey(billNo)}-${Date.now()}.pdf`, pdfBuffer, "application/pdf");
  }
  async uploadExpenseAttachment(buffer: Buffer, fileName: string, contentType: string): Promise<string> {
    // Extension from validated type only — never the client filename (SVG XSS).
    const ext = ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" } as Record<string,string>)[contentType] ?? "bin";
    return this.put(`expenses/attachment-${Date.now()}-${randomUUID()}.${ext}`, buffer, contentType);
  }
  async getBillImageUrl(_billNo: string): Promise<string | null> {
    return null; // images are addressed by the URL returned at upload time
  }
}

export const objectStorageService = new ObjectStorageService();
