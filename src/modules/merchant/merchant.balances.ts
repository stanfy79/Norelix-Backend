import { Alchemy, Network } from "alchemy-sdk";
import { Request, Response } from "express";
import httpStatus from "http-status";
import { formatUnits } from "ethers";
import { alchemy } from "../../config/alchemy";
import { logger } from "../../utils/logger";


export const getMerchantBalances = async (req: Request, res: Response) => {
  try {
    const { address } = req.params;

    const { tokenBalances } = await alchemy.core.getTokenBalances(address);

    const formatted = await Promise.all(
      tokenBalances.map(async (token) => {
        const metadata = await alchemy.core.getTokenMetadata(
          token.contractAddress,
        );

        const rawBalance = token.tokenBalance || "0";

        const decimals = metadata.decimals || 18;

        return {
          contract: token.contractAddress,
          name: metadata.name,
          symbol: metadata.symbol,
          balance: formatUnits(rawBalance, decimals),
        };
      }),
    );

    res.status(httpStatus.OK).json({
      success: true,
      data: formatted,
    });
  } catch (error) {
    logger.error("merchant.balances.failed", { error });
    res
      .status(httpStatus.INTERNAL_SERVER_ERROR)
      .json({ error: "Internal server error" });
  }
};
