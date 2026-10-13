import dotenv from "dotenv";

dotenv.config();

export const env = {
  PORT: process.env.PORT || 3000,
  ARBITRUM_RPC_URL: process.env.ARBITRUM_RPC_URL!,
  MONAD_RPC_URL: process.env.MONAD_RPC_URL!,
  PRIVATE_KEY: process.env.PRIVATE_KEY!,
  ARBITRUM_CONTRACT_ADDRESS: process.env.ARBITRUM_CONTRACT_ADDRESS!,
  MONAD_CONTRACT_ADDRESS: process.env.MONAD_CONTRACT_ADDRESS!,
  ARBITRUM_USDC_ADDRESS: process.env.ARBITRUM_USDC_ADDRESS!,
  MONAD_USDC_ADDRESS: process.env.MONAD_USDC_ADDRESS!,
};