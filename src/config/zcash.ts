import "./env";

const enabledValue = process.env.ZCASH_ENABLED?.trim().toLowerCase();
const enabled = enabledValue === "true";

function requiredWhenEnabled(name: string): string | undefined {
  const value = process.env[name]?.trim();
  if (enabled && !value) {
    throw new Error(`${name} is required when ZCASH_ENABLED=true`);
  }
  return value || undefined;
}

export const zcashConfig = {
  enabled,
  network: "zcashTestnet" as const,
  scannerBaseUrl: requiredWhenEnabled("ZCASH_SCANNER_BASE_URL") ?? "http://127.0.0.1:8787",
  webhookSecret: requiredWhenEnabled("ZCASH_WEBHOOK_SECRET"),
  paymentExpiryMinutes: (() => {
    const value = Number(process.env.ZCASH_PAYMENT_EXPIRY_MINUTES ?? "30");
    if (!Number.isInteger(value) || value < 1 || value > 1440) {
      throw new Error("ZCASH_PAYMENT_EXPIRY_MINUTES must be an integer from 1 to 1440");
    }
    return value;
  })(),
};

if (enabled) {
  const url = new URL(zcashConfig.scannerBaseUrl);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("ZCASH_SCANNER_BASE_URL must use HTTP or HTTPS");
  }

  const network = process.env.ZCASH_NETWORK?.trim().toLowerCase();
  if (network && network !== "testnet") {
    throw new Error("This prototype only supports Zcash testnet");
  }
}
