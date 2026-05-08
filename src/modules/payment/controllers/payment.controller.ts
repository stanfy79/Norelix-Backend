import { Request, Response } from "express";

import { createIntent } from "../services/payment.service";

export async function paymentController(
  req: Request,
  res: Response
) {
  try {
    const {
      amount,
      orderId,
      businessId,
    } = req.body;

    const payment = await createIntent({
      amount,
      orderId,
      businessId,
      merchant: "",
    });

    return res.status(200).json(payment);
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      error: "Failed to create payment intent",
    });
  }
}