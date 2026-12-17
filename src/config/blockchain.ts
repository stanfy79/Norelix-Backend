import { ethers } from "ethers";
import { env } from "./env";

export const paymentNetworks = ["arbitrumSepolia", "monadTestnet"] as const;
export type PaymentNetwork = (typeof paymentNetworks)[number];

export type ZcashPaymentNetwork = "zcashTestnet";

export function isPaymentNetwork(value: unknown): value is PaymentNetwork {
  return value === "arbitrumSepolia" || value === "monadTestnet";
}

const chains = {
  arbitrumSepolia: {
    provider: new ethers.JsonRpcProvider(env.ARBITRUM_RPC_URL),
    contractAddress: env.ARBITRUM_CONTRACT_ADDRESS,
    usdcAddress: env.ARBITRUM_USDC_ADDRESS,
    privyChain: "arbitrum_sepolia",
  },
  monadTestnet: {
    provider: new ethers.JsonRpcProvider(env.MONAD_RPC_URL),
    contractAddress: env.MONAD_CONTRACT_ADDRESS,
    usdcAddress: env.MONAD_USDC_ADDRESS,
    privyChain: "monad_testnet",
  },
} as const;

export function getChainConfig(network: PaymentNetwork) {
  const chain = chains[network];

  return {
    ...chain,
    wallet: new ethers.Wallet(env.PRIVATE_KEY, chain.provider),
  };
}
