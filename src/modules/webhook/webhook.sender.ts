import { createHmac } from "crypto";
import { Business } from "../../database/models/merchant/merchant.business";
import { decryptWebhookSecret } from "../../utils/webhook-secret.crypto";
import { logger } from "../../utils/logger";

const retryDelaysMs = [0, 300, 900];

interface MerchantWebhookBusiness {
  webhookUrl?: string | null;
  webhookSecretEncrypted?: string | null;
}

interface MerchantWebhookSenderDependencies {
  findBusiness(businessId: string): Promise<MerchantWebhookBusiness | null>;
  encryptionKey(): string | undefined;
  fetchImpl?: typeof fetch;
  wait?: (milliseconds: number) => Promise<void>;
}

export function createMerchantWebhookSender(dependencies: MerchantWebhookSenderDependencies) {
  const fetchImpl = dependencies.fetchImpl ?? fetch;
  const wait = dependencies.wait ?? ((milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)));

  return async function sendMerchantWebhook(
    businessId: string,
    event: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const business = await dependencies.findBusiness(businessId);
    if (!business?.webhookUrl) {
      logger.info("merchant.webhook.skipped", { businessId, reason: "webhook_url_missing" });
      return;
    }

    const encryptionKey = dependencies.encryptionKey();
    if (!business.webhookSecretEncrypted || !encryptionKey) {
      logger.warn("merchant.webhook.skipped", {
        businessId,
        reason: "webhook_signing_secret_unavailable",
      });
      return;
    }

    let url: URL;
    let secret: string;
    try {
      url = new URL(business.webhookUrl);
      if (url.protocol !== "http:" && url.protocol !== "https:") {
        throw new Error("Webhook URL must use HTTP or HTTPS");
      }
      secret = decryptWebhookSecret(business.webhookSecretEncrypted, encryptionKey);
    } catch (error) {
      logger.error("merchant.webhook.configuration_invalid", {
        businessId,
        error: error instanceof Error ? error.message : "unknown error",
      });
      return;
    }

    const body = JSON.stringify({ event, ...payload });
    const signature = createHmac("sha256", secret).update(body, "utf8").digest("hex");

    for (let attempt = 0; attempt < retryDelaysMs.length; attempt += 1) {
      const delay = retryDelaysMs[attempt];
      if (delay > 0) await wait(delay);

      try {
        const response = await fetchImpl(url, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "X-Norelix-Signature": signature,
          },
          body,
          signal: AbortSignal.timeout(5000),
        });
        if (response.ok) {
          logger.info("merchant.webhook.delivered", { businessId, event });
          return;
        }
        if (response.status < 500 || attempt === retryDelaysMs.length - 1) {
          logger.warn("merchant.webhook.delivery_failed", {
            businessId,
            event,
            statusCode: response.status,
            attempt: attempt + 1,
          });
          return;
        }
      } catch (error) {
        if (attempt === retryDelaysMs.length - 1) {
          logger.error("merchant.webhook.delivery_failed", {
            businessId,
            event,
            attempt: attempt + 1,
            error: error instanceof Error ? error.message : "unknown error",
          });
        }
      }
    }
  };
}

export const sendMerchantWebhook = createMerchantWebhookSender({
  findBusiness: async (businessId) => await Business.findOne({ id: businessId }).lean(),
  encryptionKey: () => process.env.NORELIX_WEBHOOK_ENCRYPTION_KEY,
});
