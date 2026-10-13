import { getGatewayContract } from "../../../blockchain/contract";

import { createPaymentIntent } from "../../../database/controllers/payment/payment.controller";

import { CreateIntentParams } from "../../../types/payment";

import { generateIntentId } from "../../../utils/generateIntentId";

import { ethers, formatUnits } from "ethers";

import { getChainConfig } from "../../../config/blockchain";

const EXPECTED_CHAIN_IDS: Record<string, bigint> = {
  arbitrumSepolia: 421614n,
  monadTestnet: 10143n,
};


export async function createIntent({
  amount,
  orderId,
  businessId,
  receivingWallet,
  method,
  merchant,
  network,
}: CreateIntentParams) {
  try {
    console.log("Creating payment intent:", {
      amount: amount.toString(),
      orderId,
      businessId,
      merchant,
      network,
    });

    // Validate the requested network.
    const expectedChainId = EXPECTED_CHAIN_IDS[network];

    if (expectedChainId === undefined) {
      throw new Error(`Unsupported payment network: ${network}`);
    }

    const config = getChainConfig(network);
    const { wallet } = config;
    const provider = wallet.provider;

    if (!provider) {
      throw new Error(`No provider configured for ${network}`);
    }

    // Verify the actual RPC network, not just the configured network name.
    const actualNetwork = await provider.getNetwork();

    console.log("Network verification:", {
      requestedNetwork: network,
      actualChainId: actualNetwork.chainId.toString(),
      expectedChainId: expectedChainId.toString(),
      wallet: await wallet.getAddress(),
      balance: ethers.formatEther(
        await provider.getBalance(await wallet.getAddress()),
      ),
      gateway: config.contractAddress,
    });

    if (actualNetwork.chainId !== expectedChainId) {
      throw new Error(
        `Wrong RPC network for ${network}. ` +
          `Expected chain ID ${expectedChainId}, ` +
          `received ${actualNetwork.chainId}.`,
      );
    }

    if (!ethers.isAddress(merchant)) {
      throw new Error(`Invalid merchant address: ${merchant}`);
    }

    const amountInBaseUnits = ethers.toBigInt(amount);

    if (amountInBaseUnits <= 0n) {
      throw new Error("Payment amount must be greater than zero");
    }

    const generatedIntentId = generateIntentId(
      `${businessId}-${orderId}-${Date.now()}`,
    );

    if (!ethers.isHexString(generatedIntentId, 32)) {
      throw new Error("Generated intent ID must be a bytes32 value");
    }

    const expiresAt = Math.floor(Date.now() / 1000) + 30 * 60;

    const gateway = getGatewayContract(network);

    // Ensure the backend signing wallet matches the Gateway owner.
    const owner = await gateway.owner();
    const walletAddress = await wallet.getAddress();

    if (owner.toLowerCase() !== walletAddress.toLowerCase()) {
      throw new Error(
        `Gateway owner mismatch. Gateway owner: ${owner}; ` +
          `backend signer: ${walletAddress}`,
      );
    }

    // Match the Solidity contract's existing signature format exactly.
    const messageHash = ethers.solidityPackedKeccak256(
      ["bytes32", "address", "uint256", "uint256"],
      [generatedIntentId, merchant, amountInBaseUnits, expiresAt],
    );

    const signature = await wallet.signMessage(
      ethers.getBytes(messageHash),
    );

    // Simulate the call first so a revert is caught before sending.
    await gateway.createIntent.staticCall(
      generatedIntentId,
      merchant,
      amountInBaseUnits,
      expiresAt,
      signature,
    );

    // Submit and wait for the on-chain transaction.
    const tx = await gateway.createIntent(
      generatedIntentId,
      merchant,
      amountInBaseUnits,
      expiresAt,
      signature,
    );

    console.log("Create-intent transaction submitted:", tx.hash);

    const receipt = await tx.wait();

    if (!receipt || receipt.status !== 1) {
      throw new Error(`Create-intent transaction failed: ${tx.hash}`);
    }

    // Persist the payment only after on-chain confirmation.
    await createPaymentIntent({
      intentId: generatedIntentId,
      orderId,
      businessId,
      amount: formatUnits(amountInBaseUnits, 6) as any,
      method: method as "CONNECTED WALLET",
      token: "USDC",
      receivingWallet,
      expiresAt: new Date(expiresAt * 1000),
      status: "PENDING",
      network,
    });

    console.log("Payment intent created successfully:", {
      intentId: generatedIntentId,
      txHash: receipt.hash,
      network,
    });

    return {
      success: true,
      intentId: generatedIntentId,
      status: "PENDING",
      txHash: receipt.hash,
      network,
    };
  } catch (error: unknown) {
    console.error("Create payment intent error:", error);

    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Failed to create payment intent",
    };
  }
}
