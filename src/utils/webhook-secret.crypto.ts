import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

function readEncryptionKey(keyHex: string): Buffer {
  if (!/^[0-9a-fA-F]{64}$/.test(keyHex)) {
    throw new Error("NORELIX_WEBHOOK_ENCRYPTION_KEY must be 32 bytes encoded as 64 hex characters");
  }
  return Buffer.from(keyHex, "hex");
}

export function encryptWebhookSecret(secret: string, keyHex: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", readEncryptionKey(keyHex), iv);
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString("hex")}.${tag.toString("hex")}.${ciphertext.toString("hex")}`;
}

export function decryptWebhookSecret(encrypted: string, keyHex: string): string {
  const [version, ivHex, tagHex, ciphertextHex, extra] = encrypted.split(".");
  if (version !== "v1" || !ivHex || !tagHex || ciphertextHex === undefined || extra !== undefined) {
    throw new Error("Stored webhook signing secret has an unsupported format");
  }
  const decipher = createDecipheriv(
    "aes-256-gcm",
    readEncryptionKey(keyHex),
    Buffer.from(ivHex, "hex"),
  );
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextHex, "hex")),
    decipher.final(),
  ]).toString("utf8");
}
