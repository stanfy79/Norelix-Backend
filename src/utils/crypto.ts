import crypto from "crypto";

export function createMerchant() {
  return {
    apiKey: "pk_" + crypto.randomBytes(24).toString("hex"),
    secret: "sk_" + crypto.randomBytes(32).toString("hex"),
  };
}