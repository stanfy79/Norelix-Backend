import { PaymentIntent } from "../../models/payment/payment.model";

interface CreatePaymentIntentInput {
  intentId: string;
  orderId: string;
  businessId: string;
  amount: bigint;
  token: string;
  status: "PENDING";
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