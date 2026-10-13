import { ethers } from "ethers";
import { getChainConfig, PaymentNetwork } from "../../../config/blockchain";

export const txHistory = async (walletAddress: string, network: PaymentNetwork) => {
  const { provider, usdcAddress } = getChainConfig(network);
  const transfers = await provider.getLogs({
    fromBlock: 0,
    toBlock: "latest",
    address: usdcAddress,
    topics: [
      ethers.id("Transfer(address,address,uint256)"),
      null,
      ethers.zeroPadValue(walletAddress, 32),
    ],
  });

  return transfers;
};