import { AssetTransfersCategory } from "alchemy-sdk";
import { alchemy } from "../../../config/alchemy";
import { env } from "../../../config/env";

export const txHistory = async (walletAddress: string) => {
  const transfers = await alchemy.core.getAssetTransfers({
    fromBlock: "0x0",

    toAddress: walletAddress,

    contractAddresses: [
      env.USDC_ADDRESS!,
    ],

    category: [
      AssetTransfersCategory.ERC20,
    ],
  });

  return transfers;
}