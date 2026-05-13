import { ethers } from "ethers";

import { alchemy } from "../alchemy";
import { updatePaymentIntent } from "../../database/controllers/payment/payment.controller";
import { transfer } from "../../modules/payment/services/payment.transfer";
import merchant from "../../database/routes/merchant";
import { PaymentIntent } from "../../database/models/payment/payment.model";

const USDC_ADDRESS = process.env.USDC_ADDRESS!;

export async function startTransferListener(address: string, addressId: string, amount: bigint, merchant: string, intentId: string) {

    console.log(
        "Listening for USDC transfers..."
    );

    alchemy.ws.on(
        {
            // USDC CONTRACT
            address: USDC_ADDRESS,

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

                console.log({
                    from,
                    to,
                    amount: value.toString(),
                });


                const receipt = await alchemy.core.getTransactionReceipt(log.transactionHash);

                if (!receipt || receipt.blockNumber == null) {
                    console.log(
                        "Receipt/blockNumber not available yet"
                    );
                    return;
                }

                const latestBlock = await alchemy.core.getBlockNumber();

                const confirmations = latestBlock - receipt.blockNumber;

                if (confirmations < 2) {
                    console.log(
                        "Waiting for confirmations..."
                    );
                    return;
                }


                if (
                    value !== BigInt(amount)
                ) {
                    console.log(
                        `Invalid amount`
                    );
                    return;
                }


                const existing =
                    await PaymentIntent.findOne({
                        txHash: log.transactionHash,
                    });

                if (existing) {
                    console.log(
                        "Already processed"
                    );
                    return;
                }


                const transferResult = await transfer(
                    merchant,
                    BigInt(amount),
                    addressId,
                    intentId
                );


                await updatePaymentIntent(
                    intentId,
                    {
                        status: "COMPLETED",

                        txHash:
                            log.transactionHash,
                    }
                );

                return {
                    success: true,
                    message: "Payment settled",
                    receipt,
                    transferResult,
                }
            } catch (error) {
                console.error(error);
            }
        }
    );
}