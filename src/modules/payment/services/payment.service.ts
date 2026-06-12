import { gatewayContract } from "../../../blockchain/contract";
import { createPaymentIntent, updatePaymentIntent } from "../../../database/controllers/payment/payment.controller";
import { CreateIntentParams } from "../../../types/payment";
import { generateIntentId } from "../../../utils/generateIntentId";
import { ethers, formatUnits } from "ethers";
import { wallet } from "../../../config/blockchain";

export async function createIntent({
  amount,
  orderId,
  businessId,
  receivingWallet,
  method,
  merchant,
  intentId,
}: CreateIntentParams) {
  try {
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

    const decimals = 6;

    await createPaymentIntent({
      intentId,
      orderId,
      businessId,
      amount: formatUnits(amount, decimals) as any,
      method: method as "CONNECTED WALLET",
      token: "USDC",
      receivingWallet,
      expiresAt,
      status: "PENDING",
    });

    const tx = await gatewayContract.createIntent(
      intentId,
      merchant,
      amount,
      expiresAt,
      signature
    );

    await tx.wait();

    return {
      success: true,
      intentId,
      status: "PENDING",
      txHash: tx.hash,
    };
  } catch (error: unknown) {
    return {
      success: false,
      error: (error as Error).message,
    };
  }
}

