import { gatewayContract } from "../../../blockchain/contract";
import { env } from "../../../config/env";
import { createPaymentIntent } from "../../../database/controllers/payment/payment.controller";
import { CreateIntentParams } from "../../../types/payment";
import { generateIntentId } from "../../../utils/generateIntentId";
import { ethers } from "ethers";
import { wallet } from "../../../config/blockchain";

export async function createIntent({
  amount,
  orderId,
  businessId,
  merchant,
}: CreateIntentParams) {
  const intentId = generateIntentId(
    `${businessId}-${orderId}-${Date.now()}`
  );

  const expiresAt = Math.floor(Date.now() / 1000) + 600;

  const messageHash = ethers.solidityPackedKeccak256(
    ["bytes32", "address", "uint256", "uint256"],
    [intentId, merchant, amount, expiresAt]
  );

  const signature = await wallet.signMessage(
    ethers.getBytes(messageHash)
  );

  await createPaymentIntent({
    intentId,
    orderId,
    businessId,
    amount,
    token: env.USDC_ADDRESS,
    status: "PENDING",
  });

  const tx = await gatewayContract.createIntent(
    intentId,
    merchant,
    amount,
    expiresAt
  );

  await tx.wait();

  return {
    success: true,
    intentId,
    txHash: tx.hash,
  };
}