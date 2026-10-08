import { gatewayContract } from "../../../blockchain/contract";

import { createPaymentIntent } from "../../../database/controllers/payment/payment.controller";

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
  network,
}: CreateIntentParams & {
  network: string;
}) {
  try {
    console.log("Creating payment intent:", {
      amount: amount.toString(),
      orderId,
      businessId,
      merchant,
      network,
    });

    const generatedIntentId = generateIntentId(
      `${businessId}-${orderId}-${Date.now()}`,
    );

    const expiresAt = Math.floor(Date.now() / 1000) + 600;

    const provider = wallet.provider;

    if (!provider) {
      throw new Error("Wallet provider is not available");
    }

    const networkInfo = await provider.getNetwork();

    const chainId = networkInfo.chainId;

    const messageHash = ethers.solidityPackedKeccak256(
      ["bytes32", "address", "uint256", "uint256"],
      [generatedIntentId, merchant, amount, expiresAt],
    );

    const signature = await wallet.signMessage(ethers.getBytes(messageHash));

    const decimals = 6;

    await createPaymentIntent({
      intentId: generatedIntentId,
      orderId,
      businessId,
      amount: formatUnits(amount, decimals) as any,
      method: method as "CONNECTED WALLET",
      token: "USDC",
      receivingWallet,
      expiresAt,
      status: "PENDING",
      network,
    });

    const tx = await gatewayContract.createIntent(
      generatedIntentId,
      merchant,
      amount,
      expiresAt,
      signature,
    );

    await tx.wait();

    return {
      success: true,
      intentId: generatedIntentId,
      status: "PENDING",
      txHash: tx.hash,
      network,
    };
  } catch (error: unknown) {
    console.error("Create payment intent error:", error);

    return {
      success: false,
      error: (error as Error).message,
    };
  }
}
