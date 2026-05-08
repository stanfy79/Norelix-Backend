import { ethers } from "ethers";
import { env } from "../config/env";
import ABI from "./abi/gateway.json";
import { wallet } from "../config/blockchain";

export const gatewayContract = new ethers.Contract(
  env.CONTRACT_ADDRESS,
  ABI,
  wallet
);