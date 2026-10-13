import { CreateIntentParams } from "../../../types/payment";
import { privy } from "../../../config/privy";
import { startTransferListener } from "../../../blockchain/listeners/transfer.listener";
import { logger } from "../../../utils/logger";


export async function generateWalletIntent({
  amount,
  merchant,
  intentId,
  network,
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

    logger.info("payment.deposit_wallet.created", {
      walletAddress: wallet.address,
      intentId,
    });

    const transferListenerResult = await startTransferListener(wallet.address, wallet.id, amount, merchant, intentId, network);

    return {
      success: true,
      intentId,
      status: "PENDING",
      walletAddress: wallet.address,
      transactionStatus: transferListenerResult,
    };
  } catch (error: unknown) {
    logger.error("payment.external_wallet_intent.failed", { intentId, error });
    return {
      success: false,
      error: (error as Error).message,
    };
  }
}