import { gatewayContract } from "./contract";
import { updatePaymentIntent } from "../database/controllers/payment/payment.controller";

export function startListener() {
  console.log("Starting blockchain event listener...");
  gatewayContract.on(
    "PaymentCompleted",
    async (
      intentId,
      payer,
      amount,
      fee
    ) => {
      console.log("Payment received:", intentId);

      await updatePaymentIntent(intentId, {
        status: "CONFIRMED",
        payer,
        amount: amount.toString(),
        fee: fee.toString(),
      });
      console.log(`Payment intent ${intentId} updated to CONFIRMED with payer ${payer}, amount ${amount.toString()}, fee ${fee.toString()}`);
    }
  );
}