import { ethers } from "ethers";

import { getChainConfig, PaymentNetwork } from "../../config/blockchain";
import { updatePaymentIntent } from "../../database/controllers/payment/payment.controller";
import { transfer } from "../../modules/payment/services/payment.transfer";
import { PaymentIntent } from "../../database/models/payment/payment.model";
import { logger } from "../../utils/logger";

export async function startTransferListener(address: string, addressId: string, amount: bigint, merchant: string, intentId: string, network: PaymentNetwork) {

    logger.info("payment.transfer_listener.started", { address, intentId });
    const { provider, usdcAddress } = getChainConfig(network);

    provider.on(
        {
            // USDC CONTRACT
            address: usdcAddress,

            topics: [
                ethers.id(
                    "Transfer(address,address,uint256)"
                ),

                null,

                ethers.zeroPadValue(
                    address,
                    32
                ),
            ],
        },

        async (log) => {
            try {
                const iface = new ethers.Interface([
                    "event Transfer(address indexed from,address indexed to,uint256 value)",
                ]);

                const parsed = iface.parseLog(log);

                if (!parsed) return;

                const { from, to, value } = parsed.args;

                logger.info("payment.transfer.detected", {
                    from,
                    to,
                    amount: value.toString(),
                    transactionHash: log.transactionHash,
                    intentId,
                });


                const receipt = await provider.getTransactionReceipt(log.transactionHash);

                if (!receipt || receipt.blockNumber == null) {
                    logger.info("payment.transfer.awaiting_receipt", {
                        transactionHash: log.transactionHash,
                        intentId,
                    });
                    return;
                }

                const latestBlock = await provider.getBlockNumber();

                const confirmations = latestBlock - receipt.blockNumber;

                if (confirmations < 2) {
                    logger.info("payment.transfer.awaiting_confirmations", {
                        transactionHash: log.transactionHash,
                        confirmations,
                        intentId,
                    });
                    return;
                }


                if (
                    value !== BigInt(amount)
                ) {
                    logger.warn("payment.transfer.amount_mismatch", {
                        transactionHash: log.transactionHash,
                        intentId,
                    });
                    return;
                }


                const existing =
                    await PaymentIntent.findOne({
                        txHash: log.transactionHash,
                    });

                if (existing) {
                    logger.warn("payment.transfer.already_processed", {
                        transactionHash: log.transactionHash,
                        intentId,
                    });
                    logger.info("payment.transfer.settled", {
                        transactionHash: log.transactionHash,
                        intentId,
                    });

                    return {
                        success: false,
                        message: "Payment Already Processed"
                    };
                }

                const transferResult = await transfer(
                    merchant,
                    address,
                    BigInt(amount),
                    addressId,
                    intentId,
                    network,
                );


                await updatePaymentIntent(
                    intentId,
                    {
                        status: "COMPLETED",
                        method: "EXTERNAL WALLET",
                        network: network,
                        txHash: log.transactionHash,
                    }
                );

                return {
                    success: true,
                    message: "Payment settled",
                    receipt,
                    transferResult,
                }
            } catch (error) {
                logger.error("payment.transfer_listener.failed", {
                    transactionHash: log.transactionHash,
                    intentId,
                    error,
                });
            }
        }
    );
}