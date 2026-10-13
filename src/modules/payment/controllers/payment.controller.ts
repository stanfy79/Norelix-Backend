import { Request, Response } from "express";

import { createIntent } from "../services/payment.service";
import { getBusinessWallet } from "../services/payment.wallet.";
import { ethers } from "ethers";
import { updatePaymentIntent } from "../../../database/controllers/payment/payment.controller";
import { payIntent } from "../services/payment.contract";
import { generateWalletIntent } from "../services/payment.external";
import { logger } from "../../../utils/logger";
import { isPaymentNetwork } from "../../../config/blockchain";

export async function paymentController(
  req: Request,
  res: Response
) {
  try {
    const {
      amount,
      orderId,
      businessId,
      network,
    } = req.body;

    if (!amount || !orderId || !businessId || !isPaymentNetwork(network)) {
      return res.status(400).json({
        error: "amount, orderId, businessId and a supported network are required",
      });
    }

    console.log("Creating payment intent:", {
      amount,
      network,
    });

    const convertedAmount = ethers.parseUnits(`${amount}`, 6);

    const walletResult = await getBusinessWallet(businessId);

    if (!walletResult?.data?.wallet) {
      return res.status(404).json({
        error: "Business wallet not found",
      });
    }

    const payment = await createIntent({
      amount: convertedAmount,
      orderId,
      businessId,
      merchant: walletResult.data.wallet,
      receivingWallet: "Smart contract as receiving wallet",
      method: "CONNECTED WALLET",
      intentId: "",
      network,
    });

    console.log("Payment intent created:", payment.intentId);

    return res.status(200).json(
      JSON.parse(
        JSON.stringify(
          payment,
          (key, value) =>
            typeof value === "bigint"
              ? value.toString()
              : value
        )
      )
    );
  } catch (error: unknown) {
    logger.error("payment.connected_intent.failed", {
      error,
    });

    console.error("Payment intent creation error:", error);

    return res.status(500).json({
      error: "Failed to create payment intent",
      errorMessage:
        error instanceof Error ? error.message : "Unknown error",
    });
  }
}

export async function paymentExternalController(
  req: Request,
  res: Response
) {
  try {
    const {
      amount,
      orderId,
      businessId,
      intentId,
      network,
    } = req.body;

    if (!amount || !orderId || !businessId || !intentId || !isPaymentNetwork(network)) {
      return res.status(400).json({
        error:
          "amount, orderId, businessId, intentId and a supported network are required",
      });
    }

    const convertedAmount = ethers.parseUnits(`${amount}`, 6);

    const walletResult = await getBusinessWallet(businessId);

    if (!walletResult?.data?.wallet) {
      return res.status(404).json({
        error: "Business wallet not found",
      });
    }

    const payment = await generateWalletIntent({
      amount: convertedAmount,
      orderId,
      businessId,
      merchant: walletResult.data.wallet,
      receivingWallet: "",
      method: "EXTERNAL WALLET",
      intentId,
      network,
    });

    return res.status(200).json(
      JSON.parse(
        JSON.stringify(
          payment,
          (key, value) =>
            typeof value === "bigint"
              ? value.toString()
              : value
        )
      )
    );
  } catch (error: unknown) {
    logger.error("payment.external_intent.failed", {
      error,
    });

    return res.status(500).json({
      error: "Failed to create payment intent",
      errorMessage:
        error instanceof Error ? error.message : "Unknown error",
    });
  }
}

export async function payController(
  req: Request,
  res: Response
) {
  try {
    const { intentId, network } = req.body;

    if (!intentId || !isPaymentNetwork(network)) {
      return res.status(400).json({
        error: "Intent ID and a supported network are required",
      });
    }

    const payment = await payIntent(intentId, network);

    return res.status(200).json(
      JSON.parse(
        JSON.stringify(
          payment,
          (key, value) =>
            typeof value === "bigint"
              ? value.toString()
              : value
        )
      )
    );
  } catch (error: unknown) {
    logger.error("payment.confirmation.failed", {
      error,
    });

    return res.status(500).json({
      error: "Failed to confirm payment",
      errorMessage:
        error instanceof Error ? error.message : "Unknown error",
    });
  }
}

export async function updateController(
  req: Request,
  res: Response
) {
  try {
    const {
      intentId,
      status,
      txHash,
      network,
    } = req.body;

    if (!intentId) {
      return res.status(400).json({
        error: "Intent ID is required",
      });
    }

    const payment = await updatePaymentIntent(intentId, {
      status,
      txHash,
    });

    return res.status(200).json(
      JSON.parse(
        JSON.stringify(
          {
            orderId: payment?.orderId,
            amount: payment?.amount,
            status: payment?.status,
            network,
          },
          (key, value) =>
            typeof value === "bigint"
              ? value.toString()
              : value
        )
      )
    );
  } catch (error: unknown) {
    logger.error("payment.intent_update.failed", {
      error,
    });

    return res.status(500).json({
      error: "Failed to update payment intent",
      errorMessage:
        error instanceof Error ? error.message : "Unknown error",
    });
  }
}