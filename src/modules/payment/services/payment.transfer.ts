import { ethers } from "ethers";
import { privy } from "../../../config/privy";
import { getChainConfig, PaymentNetwork } from "../../../config/blockchain";
import { fundDepositWallet } from "../../../blockchain/listeners/fund.DepositWallet";
import { logger } from "../../../utils/logger";

export const transfer = async (
  merchant: string,
  depositAddress: string,
  amount: bigint,
  addressId: string,
  intentId: string,
  network: PaymentNetwork,
) => {
  try {
    const fee = 0.05;
    const merchantAmount = amount - BigInt(fee * 1000000); // Assuming USDC has 6 decimals
    const { wallet, privyChain } = getChainConfig(network);
    const feeRecipient = wallet.address;

    await fundDepositWallet(depositAddress, network);

    console.log("Privy transfer request:", {
      addressId, // Use your actual variable name
      privyChain, // Use your actual variable name
      amount,
      merchantAmount,
    });

    await privy.wallets().transfer(addressId, {
      source: {
        asset: "usdc",
        amount: merchantAmount.toString(),
        chain: privyChain,
      },
      destination: {
        address: merchant,
      },
      authorization_context: {
        authorization_private_keys: [
          process.env.PRIVY_AUTHORIZATION_PRIVATE_KEY!,
        ],
      },
    });
    logger.info("payment.merchant_transfer.completed", {
      intentId,
      merchant,
      amount: merchantAmount.toString(),
    });

    await privy.wallets().transfer(addressId, {
      source: {
        asset: "usdc",
        amount: fee.toString(),
        chain: privyChain,
      },
      destination: {
        address: feeRecipient,
      },
      authorization_context: {
        authorization_private_keys: [
          process.env.PRIVY_AUTHORIZATION_PRIVATE_KEY!,
        ],
      },
    });
    logger.info("payment.fee_transfer.completed", {
      intentId,
      feeRecipient,
      amount: fee.toString(),
    });

    return {
      success: true,
      message: `Transferred ${merchantAmount} USDC to merchant and ${fee} USDC as fee`,
    };
  } catch (error) {
    logger.error("payment.transfer.failed", { intentId, error });
    console.error("Payment transfer error:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
};
