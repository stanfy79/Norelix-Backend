import { PaymentIntent } from "../../models/payment/payment.model";

interface CreatePaymentIntentInput {
  intentId: string;
  orderId: string;
  businessId: string;
  amount: string;
  token: string;
  expiresAt: any;
  method: "CONNECTED WALLET" | "EXTERNAL WALLET" | "SHIELDED WALLET";
  receivingWallet: string;
  status: "PENDING";
  network: string;
  expectedAmountZatoshis?: string;
  receivedAmountZatoshis?: string;
  paymentUri?: string;
  zcashPaymentId?: string;
  memo?: string;
}

export async function createPaymentIntent(
  data: CreatePaymentIntentInput
) {
  return PaymentIntent.create(data);
}

export async function updatePaymentIntent(
  intentId: string,
  data: any
) {
  return PaymentIntent.findOneAndUpdate(
    {
      intentId,
    },
    data,
    {
      returnDocument: "after",
    }
  );
}
