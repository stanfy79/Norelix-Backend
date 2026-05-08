import { ethers } from "ethers";

export function generateIntentId(seed: string) {
  return ethers.keccak256(
    ethers.toUtf8Bytes(seed)
  );
}