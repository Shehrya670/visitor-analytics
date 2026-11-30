import crypto from "node:crypto";
import { ENV } from "../_core/env";

/**
 * Encrypts webhook signing secrets at rest (AES-256-GCM). The key is derived
 * from JWT_SECRET. Values written before encryption existed (no prefix) are
 * read back as plaintext so existing endpoints keep working.
 */
const PREFIX = "enc:v1:";

function key() {
  const material = ENV.cookieSecret || (ENV.isProduction ? "" : "visitor-signal-dev-only-key");
  if (!material) throw new Error("JWT_SECRET must be set to encrypt webhook secrets");
  return crypto.createHash("sha256").update(`webhook-secret:${material}`).digest();
}

export function sealSecret(plain: string) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64");
}

export function openSecret(stored: string) {
  if (!stored.startsWith(PREFIX)) return stored;
  const raw = Buffer.from(stored.slice(PREFIX.length), "base64");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
}
