import { getGatewayContract } from "../../../blockchain/contract";
import { PaymentNetwork } from "../../../config/blockchain";

export async function payIntent(intentId: string, network: PaymentNetwork) {
  const tx = await getGatewayContract(network).pay(intentId);
  await tx.wait();

  return {
    success: true,
    intentId,
    txHash: tx.hash,
  };
}