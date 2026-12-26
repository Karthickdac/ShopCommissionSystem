import crypto from "crypto";
import { requireSecret } from "./security";

const ALGORITHM = "aes-256-gcm";

/** AES-256-GCM for provider tokens at rest. Key from ENCRYPTION_KEY only —
 *  production startup fails without it (see security.requireSecret). */
export class EncryptionService {
  private static instance: EncryptionService;
  public static getInstance(): EncryptionService {
    if (!EncryptionService.instance) EncryptionService.instance = new EncryptionService();
    return EncryptionService.instance;
  }
  private key(): Buffer {
    // Derive a stable 32-byte key from the configured secret (any length).
    return crypto.createHash("sha256").update(requireSecret("ENCRYPTION_KEY")).digest();
  }
  encrypt(text: string): string {
    if (!text) return "";
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv(ALGORITHM, this.key(), iv);
    const encrypted = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
    return [iv.toString("hex"), cipher.getAuthTag().toString("hex"), encrypted.toString("hex")].join(":");
  }
  decrypt(encryptedText: string): string {
    if (!encryptedText) return "";
    const parts = encryptedText.split(":");
    if (parts.length !== 3) throw new Error("Invalid encrypted format");
    const [ivHex, authTagHex, encrypted] = parts;
    const decipher = crypto.createDecipheriv(ALGORITHM, this.key(), Buffer.from(ivHex, "hex"));
    decipher.setAuthTag(Buffer.from(authTagHex, "hex"));
    return Buffer.concat([
      decipher.update(Buffer.from(encrypted, "hex")),
      decipher.final(),
    ]).toString("utf8");
  }
  isEncrypted(text: string): boolean {
    if (!text) return false;
    const parts = text.split(":");
    return parts.length === 3 && parts.every((p) => /^[0-9a-f]+$/i.test(p));
  }
  generateSecureToken(length = 32): string {
    return crypto.randomBytes(length).toString("hex");
  }
}
export const encryptionService = EncryptionService.getInstance();
