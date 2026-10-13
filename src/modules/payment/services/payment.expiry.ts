import { PaymentIntent } from "../../../database/models/payment/payment.model";
import { logger } from "../../../utils/logger";

export async function expireUncompletedPaymentIntents() {
  try {
    const result = await PaymentIntent.updateMany(
      {
        status: { $in: ["PENDING", "PROCESSING", "CONFIRMED"] },
        expiresAt: { $lte: new Date() },
      },
      { $set: { status: "EXPIRED" } }
    );

    if (result.modifiedCount > 0) {
      logger.info("payment.intents.expired", {
        count: result.modifiedCount,
      });
    }

    return result.modifiedCount;
  } catch (error) {
    logger.error("payment.intents.expiry_failed", { error });
    throw error;
  }
}
