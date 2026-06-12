import { ethers } from "ethers";
import { env } from "../config/env";
const ABI = require("./abi/gateway.json");
import { wallet } from "../config/blockchain";

export const gatewayContract = new ethers.Contract(
  env.CONTRACT_ADDRESS,
  ABI,
  wallet
);