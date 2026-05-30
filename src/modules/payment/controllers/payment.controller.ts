import { Request, Response } from "express";
import { createIntent } from "../services/payment.service";
import { getBusinessWallet } from "../services/payment.wallet.";
import { ethers } from "ethers";
import { updatePaymentIntent } from "../../../database/controllers/payment/payment.controller";
import { payIntent } from "../services/payment.contract";
import { generateWalletIntent } from "../services/payment.external";

export async function paymentController(
  req: Request,
  res: Response
) {
  try {
    const {
      amount,
      orderId,
      businessId
    } = req.body;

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
    });

    return res.status(200).json(JSON.parse(JSON.stringify(payment, (key, value) => typeof value === 'bigint' ? value.toString() : value)));
  } catch (error: unknown) {
    console.error((error as Error).message);
    return res.status(500).json({
      error: "Failed to create payment intent",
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
    } = req.body;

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
      intentId: intentId,
    });

    return res.status(200).json(JSON.parse(JSON.stringify(payment, (key, value) => typeof value === 'bigint' ? value.toString() : value)));
  } catch (error: unknown) {
    console.error((error as Error).message);
    return res.status(500).json({
      error: "Failed to create payment intent",
    });
  }
}


export async function payController(req: Request, res: Response) {
  try {
    const { intentId } = req.body;

    if (!intentId) {
      return res.status(400).json({
        error: "Intent ID is required",
      });
    }

    const payment = await payIntent(intentId);

    return res.status(200).json(JSON.parse(JSON.stringify(payment, (key, value) => typeof value === 'bigint' ? value.toString() : value)));
  } catch (error: unknown) {
    console.error((error as Error).message);
    return res.status(500).json({
      error: "Failed to confirm payment",
    });
  }
}


export async function updateController(req: Request, res: Response) {
  try {
    const { intentId, status, txHash } = req.body;

    if (!intentId) {
      return res.status(400).json({
        error: "Intent ID is required",
      });
    }

    const payment = await updatePaymentIntent(intentId, {
      status,
      txHash,
    });

    return res.status(200).json(JSON.parse(JSON.stringify({
      orderId: payment?.orderId,
      amount: payment?.amount,
      status: payment?.status,
    }, (key, value) => typeof value === 'bigint' ? value.toString() : value)));
  } catch (error: unknown) {
    return res.status(500).json({
      error: "Failed to update payment intent",
      errorMessage: (error as Error).message,
    });
  }
}