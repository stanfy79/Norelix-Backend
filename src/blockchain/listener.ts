import { gatewayContract } from "./contract";
import { updatePaymentIntent } from "../database/controllers/payment/payment.controller";

export function startListener() {
  gatewayContract.on(
    "PaymentReceived",
    async (
      intentId,
      payer,
      merchant,
      amount,
      fee,
      event
    ) => {
      console.log("Payment received:", intentId);

      await updatePaymentIntent(intentId, {
        status: "CONFIRMED",
        payer,
        txHash: event.log.transactionHash,
      });
    }
  );
}