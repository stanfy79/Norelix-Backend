
import { ethers } from "ethers";
import { getChainConfig, PaymentNetwork } from "../config/blockchain";

const ABI = require("./abi/gateway.json");

export function getGatewayContract(network: PaymentNetwork) {
  const { contractAddress, wallet } = getChainConfig(network);

  return new ethers.Contract(contractAddress, ABI, wallet);
}
