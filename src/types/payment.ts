import { PaymentNetwork } from "../config/blockchain";

export interface CreateIntentParams {
  amount: bigint;
  orderId: string;
  merchant: string;
  businessId: string;
  receivingWallet: string;
  method: string;
  intentId: string;
  network: PaymentNetwork;
}