import { Request, Response } from "express";
import {
  ZcashAmountError,
  ZcashFeatureDisabledError,
  ZcashWebhookPayloadError,
  ZcashWebhookSignatureError,
  formatZatoshis,
  zcashPaymentService,
} from "../services/payment.zcash";
import { logger } from "../../../utils/logger";

export function createZcashPaymentControllers(service = zcashPaymentService) {
  return {
    async createZcashPaymentController(req: Request, res: Response) {
      try {
        const result = await service.createZcashIntent(req.body ?? {});
        return res.status(200).json(result);
      } catch (error) {
        if (error instanceof ZcashAmountError) return res.status(400).json({ success: false, error: error.message });
        if (error instanceof ZcashFeatureDisabledError) return res.status(503).json({ success: false, error: error.message });
        logger.error("payment.zcash.create_failed", { error });
        return res.status(502).json({ success: false, error: "Zcash payment service is unavailable" });
      }
    },

    async zcashWebhookController(req: Request, res: Response) {
      if (!Buffer.isBuffer(req.body)) {
        return res.status(400).json({ success: false, error: "Raw JSON body is required" });
      }
      try {
        const outcome = await service.handleZcashScannerWebhook(
          req.body,
          req.get("X-Signature") ?? undefined,
        );
        if (!outcome.found) {
          logger.warn("payment.zcash.webhook_unknown_address", {});
          return res.status(404).json({ success: false, error: "Payment address not found" });
        }
        return res.status(200).json({ success: true, duplicate: outcome.duplicate, completed: outcome.completed });
      } catch (error) {
        if (error instanceof ZcashWebhookSignatureError) return res.status(401).json({ success: false, error: "Invalid scanner signature" });
        if (error instanceof ZcashWebhookPayloadError) return res.status(400).json({ success: false, error: "Invalid scanner webhook payload" });
        if (error instanceof ZcashFeatureDisabledError) return res.status(503).json({ success: false, error: error.message });
        logger.error("payment.zcash.webhook_failed", { error });
        return res.status(500).json({ success: false, error: "Failed to process scanner webhook" });
      }
    },

    async getZcashPaymentStatusController(req: Request, res: Response) {
      try {
        const intent = await service.getZcashPaymentStatus(req.params.intentId);
        if (!intent) return res.status(404).json({ success: false, error: "Payment intent not found" });
        const receivedZatoshis = BigInt(intent.receivedAmountZatoshis ?? "0");
        return res.status(200).json({
          success: true,
          intentId: intent.intentId,
          status: intent.status,
          amount: intent.amount,
          amountZatoshis: intent.expectedAmountZatoshis,
          receivedAmount: formatZatoshis(receivedZatoshis),
          receivedAmountZatoshis: receivedZatoshis.toString(),
          address: intent.receivingWallet,
          paymentUri: intent.paymentUri,
          expiresAt: intent.expiresAt.toISOString(),
          completedAt: intent.completedAt?.toISOString(),
        });
      } catch (error) {
        if (error instanceof ZcashFeatureDisabledError) return res.status(503).json({ success: false, error: error.message });
        logger.error("payment.zcash.status_failed", { error });
        return res.status(500).json({ success: false, error: "Failed to read Zcash payment status" });
      }
    },
  };
}

const controllers = createZcashPaymentControllers();
export const createZcashPaymentController = controllers.createZcashPaymentController;
export const zcashWebhookController = controllers.zcashWebhookController;
export const getZcashPaymentStatusController = controllers.getZcashPaymentStatusController;
