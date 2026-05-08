import dotenv from "dotenv";

dotenv.config();

export const env = {
  PORT: process.env.PORT || 3000,
  DATABASE_URL: process.env.DATABASE_URL!,
  RPC_URL: process.env.RPC_URL!,
  PRIVATE_KEY: process.env.PRIVATE_KEY!,
  CONTRACT_ADDRESS: process.env.CONTRACT_ADDRESS!,
  USDC_ADDRESS: process.env.USDC_ADDRESS!,
};