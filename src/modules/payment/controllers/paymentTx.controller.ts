import express, { Request, Response } from "express";
import { txHistory } from "../services/payment.history";
import { getBusinessWallet } from "../services/payment.wallet.";
import httpStatus from "http-status";
import { PaymentIntent } from "../../../database/models/payment/payment.model";

export async function getBusinessHistory(req: Request, res: Response) {
  try {
    const { businessId } = req.body;

    if (!businessId) {
      return res.status(httpStatus.BAD_REQUEST).json({
        error: "Business ID is required",
      });
    }

    const paymentTx = await PaymentIntent.find({ businessId }).lean();

    return res.status(httpStatus.OK).json({
      success: true,
      data: paymentTx,
    });
  } catch (error: unknown) {
    console.error((error as Error).message);
    return res.status(500).json({
      error: "Failed to fetch business payment history",
    });
  }
}


// export async function getBusinessHistory(req: Request, res: Response) {
//   try {
//     const { businessId } = req.body;

//     if (!businessId) {
//       return res.status(httpStatus.BAD_REQUEST).json({
//         error: "Business ID is required",
//       });
//     }

//     const wallet = await getBusinessWallet(businessId as string);

//     if (!wallet?.success) {
//       return res.status(httpStatus.NOT_FOUND).json({
//         success: false,
//         message: "Failed to fetch business wallet",
//       });
//     };

//     const tx = await txHistory(wallet?.data?.wallet as string);

//     return res.status(httpStatus.OK).json({
//       success: true,
//       data: tx,
//     });
//   } catch (error: unknown) {
//     console.error((error as Error).message);
//     return res.status(500).json({
//       error: "Failed to fetch business paymenr history",
//     });
//   }
// }
