import { ethers } from "ethers";
import { wallet } from "../../config/blockchain";

export async function fundDepositWallet(
  depositAddress: string
) {
  try {
    const gasAmount = ethers.parseEther(
      "0.00002"
    );

    const tx = await wallet.sendTransaction({
      to: depositAddress,
      value: gasAmount,
    });

    const receipt = await tx.wait();

    console.log(
      "Funding confirmed:",
      receipt?.hash
    );

    return {
      success: true,
      txHash: receipt?.hash,
    };
  } catch (error) {
    console.error(
      "Error funding deposit wallet:",
      error
    );

    return {
      success: false,
      error,
    };
  }
}