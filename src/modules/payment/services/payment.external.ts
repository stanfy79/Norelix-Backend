// import privy from "@privy-io/privy-js";
import { createIntent } from "./payment.service";
import { Request, Response } from "express";
import { getBusinessWallet } from "../controllers/wallet.controller";
import { ethers } from "ethers";
import { CreateIntentParams } from "../../../types/payment";
import { generateIntentId } from "../../../utils/generateIntentId";
import { createPaymentIntent } from "../../../database/controllers/payment/payment.controller";
import { privy } from "../../../config/privy";
import { startTransferListener } from "../../../blockchain/listeners/transfer.listener";
import { transfer } from "./payment.transfer";


export async function generateWalletIntent({
  amount,
  orderId,
  businessId,
  receivingWallet,
  method,
  merchant,
}: CreateIntentParams) {
  try {

    const wallet = await privy.wallets().create({
      chain_type: "ethereum",
      owner_id: process.env.PRIVY_AUTHORIZATION_KEY_QUORUM_ID!,
      policy_ids: [process.env.PRIVY_POLICY_ID!],
      additional_signers: [
        {
          signer_id: process.env.PRIVY_AUTHORIZATION_KEY_QUORUM_ID!,
          override_policy_ids: [
            process.env.PRIVY_POLICY_ID!,
          ],
        },
      ],
    });

    console.log("Created wallet:", wallet.address);

    const intentId = generateIntentId(
      `${businessId}-${orderId}-${Date.now()}`
    );

    await createPaymentIntent({
      intentId,
      orderId,
      businessId,
      amount,
      method: method as "CONNECTED WALLET" | "EXTERNAL WALLET",
      token: "USDC",
      receivingWallet: wallet.address,
      status: "PENDING",
    });

    const transferListenerResult = await startTransferListener(wallet.address, wallet.id, amount, merchant, intentId);

    return {
      success: true,
      intentId,
      status: "PENDING",
      walletAddress: wallet.address,
      transactionStatus: transferListenerResult,
    };
  } catch (error: unknown) {
    console.error((error as Error).message);
    return {
      success: false,
      error: (error as Error).message,
    };
  }
}