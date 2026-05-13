import { gatewayContract } from "../../../blockchain/contract";

export async function payIntent(intentId: string) {
  const tx = await gatewayContract.pay(intentId);
  await tx.wait();

  return {
    success: true,
    intentId,
    txHash: tx.hash,
  };
}