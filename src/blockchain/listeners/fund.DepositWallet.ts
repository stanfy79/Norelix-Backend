import { ethers } from "ethers";
import { getChainConfig, PaymentNetwork } from "../../config/blockchain";
import { logger } from "../../utils/logger";

export async function fundDepositWallet(
  depositAddress: string,
  network: PaymentNetwork
) {
  try {
    const { wallet } = getChainConfig(network);
    const gasAmount = ethers.parseEther(
      "0.000002"
    );

    const tx = await wallet.sendTransaction({
      to: depositAddress,
      value: gasAmount,
    });

    const receipt = await tx.wait();

    logger.info("deposit_wallet.funding.completed", {
      transactionHash: receipt?.hash,
      depositAddress,
    });

    return {
      success: true,
      txHash: receipt?.hash,
    };
  } catch (error) {
    logger.error("deposit_wallet.funding.failed", { depositAddress, error });

    console.error("Error funding deposit wallet:", error);

    return {
      success: false,
      error,
    };
  }
}