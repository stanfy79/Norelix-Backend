import { randomUUID } from "crypto";
import type {
  PaymentObservation,
  PaymentSession,
  PaymentSessionRequest,
  ZcashPaymentClient,
} from "@nerdcash/zcash-payment-client";
import { zcashConfig } from "../../../config/zcash";
import { PaymentIntent } from "../../../database/models/payment/payment.model";
import { Business } from "../../../database/models/merchant/merchant.business";
import { createPaymentIntent } from "../../../database/controllers/payment/payment.controller";
import { sendMerchantWebhook } from "../../webhook/webhook.sender";
import { logger } from "../../../utils/logger";

export class ZcashAmountError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ZcashAmountError";
  }
}

export class ZcashFeatureDisabledError extends Error {
  constructor() {
    super("Zcash payments are disabled");
    this.name = "ZcashFeatureDisabledError";
  }
}

export class ZcashWebhookSignatureError extends Error {
  constructor() {
    super("invalid scanner webhook signature");
    this.name = "ZcashWebhookSignatureError";
  }
}

export class ZcashWebhookPayloadError extends Error {
  constructor(message = "invalid scanner webhook payload") {
    super(message);
    this.name = "ZcashWebhookPayloadError";
  }
}

function decimalToZatoshis(value: unknown, allowZero: boolean): bigint {
  if (typeof value !== "string" || !/^(?:0|[1-9]\d*)(?:\.\d{1,8})?$/.test(value)) {
    throw new ZcashAmountError("amount must be a decimal string with at most 8 decimal places");
  }
  const [whole, fraction = ""] = value.split(".");
  const zatoshis = BigInt(whole) * 100_000_000n + BigInt((fraction + "00000000").slice(0, 8));
  if (zatoshis < 0n || (!allowZero && zatoshis === 0n)) {
    throw new ZcashAmountError(allowZero ? "amount cannot be negative" : "amount must be greater than zero");
  }
  return zatoshis;
}

export function zecToZatoshis(value: unknown): bigint {
  return decimalToZatoshis(value, false);
}

export function formatZatoshis(zatoshis: bigint): string {
  const whole = zatoshis / 100_000_000n;
  const fraction = (zatoshis % 100_000_000n).toString().padStart(8, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

function scannerAmountToZatoshis(value: string): bigint {
  try {
    return decimalToZatoshis(value, true);
  } catch {
    throw new ZcashWebhookPayloadError("total_received must be a non-negative ZEC decimal with at most 8 decimal places");
  }
}

export interface ZcashIntentRecord {
  intentId: string;
  orderId: string;
  businessId: string;
  amount: string;
  token: "ZEC";
  network: "zcashTestnet";
  status: "PENDING" | "COMPLETED" | "EXPIRED" | "FAILED";
  method: "SHIELDED WALLET";
  receivingWallet: string;
  expiresAt: Date;
  expectedAmountZatoshis: string;
  receivedAmountZatoshis: string;
  paymentUri: string;
  zcashPaymentId?: string;
  memo: string;
  completedAt?: Date;
  processedScannerEventIds?: string[];
}

export interface ZcashIntentRepository {
  businessExists(businessId: string): Promise<boolean>;
  createIntent(intent: ZcashIntentRecord): Promise<ZcashIntentRecord>;
  findByIntentId(intentId: string): Promise<ZcashIntentRecord | null>;
  findByAddress(address: string): Promise<ZcashIntentRecord | null>;
  recordObservation(address: string, eventId: string, receivedZatoshis: string): Promise<boolean>;
  completeIfPaid(address: string, completedAt: Date): Promise<ZcashIntentRecord | null>;
}

export interface ZcashPaymentServiceDependencies {
  enabled: boolean;
  scanner: Pick<ZcashPaymentClient, "createPaymentSession"> & {
    verifyWebhook(rawBody: Uint8Array, signature: string | undefined): PaymentObservation | Promise<PaymentObservation>;
  };
  repository: ZcashIntentRepository;
  sendMerchantWebhook?: (businessId: string, event: string, payload: Record<string, unknown>) => Promise<void>;
  now?: () => Date;
  uuid?: () => string;
}

function mongoRepository(): ZcashIntentRepository {
  return {
    async businessExists(businessId) {
      return Boolean(await Business.findOne({ id: businessId }).select({ _id: 1 }).lean());
    },
    async createIntent(intent) {
      return await createPaymentIntent({ ...intent, status: "PENDING" }) as unknown as ZcashIntentRecord;
    },
    async findByIntentId(intentId) {
      return await PaymentIntent.findOne({ intentId, token: "ZEC", network: "zcashTestnet" }).lean() as ZcashIntentRecord | null;
    },
    async findByAddress(address) {
      return await PaymentIntent.findOne({ receivingWallet: address, token: "ZEC", network: "zcashTestnet" }).lean() as ZcashIntentRecord | null;
    },
    async recordObservation(address, eventId, receivedZatoshis) {
      const result = await PaymentIntent.updateOne(
        {
          receivingWallet: address,
          token: "ZEC",
          network: "zcashTestnet",
          status: { $in: ["PENDING", "COMPLETED"] },
          processedScannerEventIds: { $ne: eventId },
        },
        [
          {
            $set: {
              processedScannerEventIds: {
                $setUnion: [{ $ifNull: ["$processedScannerEventIds", []] }, [eventId]],
              },
              receivedAmountZatoshis: {
                $toString: {
                  $max: [
                    {
                      $convert: {
                        input: { $ifNull: ["$receivedAmountZatoshis", "0"] },
                        to: "long",
                        onError: 0,
                        onNull: 0,
                      },
                    },
                    { $toLong: receivedZatoshis },
                  ],
                },
              },
              updatedAt: new Date(),
            },
          },
        ],
      );
      return result.modifiedCount > 0;
    },
    async completeIfPaid(address, completedAt) {
      return await PaymentIntent.findOneAndUpdate(
        {
          receivingWallet: address,
          token: "ZEC",
          network: "zcashTestnet",
          status: "PENDING",
          expiresAt: { $gt: completedAt },
          $expr: {
            $gte: [
              { $toLong: "$receivedAmountZatoshis" },
              { $toLong: "$expectedAmountZatoshis" },
            ],
          },
        },
        { $set: { status: "COMPLETED", completedAt } },
        { returnDocument: "after" },
      ).lean() as ZcashIntentRecord | null;
    },
  };
}

export function createZcashPaymentService(dependencies: ZcashPaymentServiceDependencies) {
  const now = dependencies.now ?? (() => new Date());
  const uuid = dependencies.uuid ?? randomUUID;
  const sendWebhook = dependencies.sendMerchantWebhook ?? sendMerchantWebhook;

  return {
    async createZcashIntent(input: { amount: unknown; orderId: unknown; businessId: unknown }) {
      if (!dependencies.enabled) throw new ZcashFeatureDisabledError();
      const amount = input.amount;
      const amountZatoshis = zecToZatoshis(amount);
      if (typeof input.orderId !== "string" || !input.orderId.trim() || input.orderId.length > 200) {
        throw new ZcashAmountError("orderId is required and must be at most 200 characters");
      }
      if (typeof input.businessId !== "string" || !input.businessId.trim() || input.businessId.length > 200) {
        throw new ZcashAmountError("businessId is required and must be at most 200 characters");
      }
      if (!(await dependencies.repository.businessExists(input.businessId))) {
        throw new ZcashAmountError("businessId does not match an existing business");
      }

      const intentId = `zec_${uuid()}`;
      let session: PaymentSession;
      try {
        session = await dependencies.scanner.createPaymentSession({
          label: `Norelix order ${input.orderId}`,
          memo: intentId,
          amount: amount as string,
        });
      } catch (error) {
        logger.error("payment.zcash.scanner_session_failed", {
          intentId,
          error: error instanceof Error ? error.message : "unknown error",
        });
        throw error;
      }
      if (!session.address || !session.qr_text.startsWith("zcash:")) {
        throw new Error("Zcash scanner returned an invalid payment session");
      }

      const expiresAt = new Date(now().getTime() + zcashConfig.paymentExpiryMinutes * 60_000);
      await dependencies.repository.createIntent({
        intentId,
        orderId: input.orderId,
        businessId: input.businessId,
        amount: amount as string,
        token: "ZEC",
        network: "zcashTestnet",
        status: "PENDING",
        method: "SHIELDED WALLET",
        receivingWallet: session.address,
        expiresAt,
        expectedAmountZatoshis: amountZatoshis.toString(),
        receivedAmountZatoshis: "0",
        paymentUri: session.qr_text,
        zcashPaymentId: session.payment_id,
        memo: intentId,
      });

      return {
        success: true as const,
        intentId,
        status: "PENDING" as const,
        token: "ZEC" as const,
        network: "zcashTestnet" as const,
        amount,
        amountZatoshis: amountZatoshis.toString(),
        address: session.address,
        paymentUri: session.qr_text,
        expiresAt: expiresAt.toISOString(),
      };
    },

    async handleZcashScannerWebhook(rawBody: Buffer, signature: string | undefined) {
      if (!dependencies.enabled) throw new ZcashFeatureDisabledError();
      let observation: PaymentObservation;
      try {
        observation = await dependencies.scanner.verifyWebhook(rawBody, signature);
      } catch (error) {
        const errorName = error instanceof Error ? error.name : "";
        if (errorName === "WebhookSignatureError") throw new ZcashWebhookSignatureError();
        if (errorName === "WebhookPayloadError") {
          throw new ZcashWebhookPayloadError(error instanceof Error ? error.message : undefined);
        }
        throw new ZcashWebhookPayloadError("scanner webhook could not be verified");
      }

      const receivedZatoshis = scannerAmountToZatoshis(observation.total_received);
      const intent = await dependencies.repository.findByAddress(observation.address);
      if (!intent) return { found: false as const, duplicate: false as const, completed: false as const };
      if (intent.status !== "PENDING" && intent.status !== "COMPLETED") {
        return { found: true as const, duplicate: false as const, completed: false as const };
      }

      const recorded = await dependencies.repository.recordObservation(
        observation.address,
        observation.event_id,
        receivedZatoshis.toString(),
      );
      if (!recorded) return { found: true as const, duplicate: true as const, completed: false as const };

      if (receivedZatoshis < BigInt(intent.expectedAmountZatoshis)) {
        logger.warn("payment.zcash.underpayment_observed", {
          intentId: intent.intentId,
          receivedAmountZatoshis: receivedZatoshis.toString(),
          expectedAmountZatoshis: intent.expectedAmountZatoshis,
        });
      }

      const completedIntent = await dependencies.repository.completeIfPaid(
        observation.address,
        now(),
      );
      if (!completedIntent) {
        return { found: true as const, duplicate: false as const, completed: false as const };
      }

      try {
        await sendWebhook(completedIntent.businessId, "payment.completed", {
          intentId: completedIntent.intentId,
          orderId: completedIntent.orderId,
          businessId: completedIntent.businessId,
          token: "ZEC",
          network: "zcashTestnet",
          amount: completedIntent.amount,
          receivedAmountZatoshis: completedIntent.receivedAmountZatoshis,
          status: "COMPLETED",
          completedAt: completedIntent.completedAt?.toISOString() ?? now().toISOString(),
        });
      } catch (error) {
        logger.error("merchant.webhook.delivery_failed", {
          businessId: completedIntent.businessId,
          intentId: completedIntent.intentId,
          error: error instanceof Error ? error.message : "unknown error",
        });
      }

      return { found: true as const, duplicate: false as const, completed: true as const };
    },

    async getZcashPaymentStatus(intentId: string) {
      if (!dependencies.enabled) throw new ZcashFeatureDisabledError();
      const intent = await dependencies.repository.findByIntentId(intentId);
      if (!intent || intent.token !== "ZEC" || intent.network !== "zcashTestnet") return null;
      return intent;
    },
  };
}

type ZcashClientModule = typeof import("@nerdcash/zcash-payment-client");
const nativeImport = new Function("specifier", "return import(specifier)") as (specifier: string) => Promise<ZcashClientModule>;
let scannerClientPromise: Promise<ZcashPaymentClient> | undefined;

function getScannerClient(): Promise<ZcashPaymentClient> {
  if (!scannerClientPromise) {
    scannerClientPromise = nativeImport("@nerdcash/zcash-payment-client").then(({ createZcashPaymentClient }) =>
      createZcashPaymentClient({
        baseUrl: zcashConfig.scannerBaseUrl,
        webhookSecret: zcashConfig.webhookSecret!,
      }),
    );
  }
  return scannerClientPromise;
}

const scanner = {
  async createPaymentSession(request: PaymentSessionRequest) {
    return (await getScannerClient()).createPaymentSession(request);
  },
  async verifyWebhook(rawBody: Uint8Array, signature: string | undefined) {
    return (await getScannerClient()).verifyWebhook(rawBody, signature);
  },
};

export const zcashPaymentService = createZcashPaymentService({
  enabled: zcashConfig.enabled,
  scanner,
  repository: mongoRepository(),
});
