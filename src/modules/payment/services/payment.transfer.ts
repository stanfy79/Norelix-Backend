import { ethers } from "ethers";
import { privy } from "../../../config/privy";
import { wallet } from "../../../config/blockchain";
import { fundDepositWallet } from "../../../blockchain/listeners/fund.DepositWallet";
import { logger } from "../../../utils/logger";

export const transfer = async (merchant: string, depositAddress: string, amount: bigint, addressId: string, intentId: string) => {
    try {

        const fee = 0.05;
        const merchantAmount = amount - BigInt(fee * 1000000); // Assuming USDC has 6 decimals
        const feeRecipient = wallet.address;

        await fundDepositWallet( depositAddress );

        await privy.wallets().transfer(addressId, {
            source: {
                asset: 'usdc',
                amount: merchantAmount.toString(),
                chain: 'arbitrum_sepolia',
            },
            destination: {
                address: merchant,
            },
            authorization_context: {
                authorization_private_keys: [process.env.PRIVY_AUTHORIZATION_PRIVATE_KEY!],
            },
        });
        logger.info("payment.merchant_transfer.completed", {
            intentId,
            merchant,
            amount: merchantAmount.toString(),
        });


        await privy.wallets().transfer(addressId, {
            source: {
                asset: 'usdc',
                amount: fee.toString(),
                chain: 'arbitrum-sepolia',
            },
            destination: {
                address: feeRecipient,
            },
            authorization_context: {
                authorization_private_keys: [process.env.PRIVY_AUTHORIZATION_PRIVATE_KEY!],
            }
        });
        logger.info("payment.fee_transfer.completed", {
            intentId,
            feeRecipient,
            amount: fee.toString(),
        });

        return {
            success: true,
            message: `Transferred ${merchantAmount} USDC to merchant and ${fee} USDC as fee`,
        }

    } catch (error) {
        logger.error("payment.transfer.failed", { intentId, error });
    }
};