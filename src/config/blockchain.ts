import { ethers } from "ethers";
import { env } from "./env";

export const provider = new ethers.JsonRpcProvider(env.RPC_URL);

export const wallet = new ethers.Wallet(
  env.PRIVATE_KEY,
  provider
);