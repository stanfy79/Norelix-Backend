import { required } from "joi";
import mongoose from "mongoose";

const paymentIntentSchema = new mongoose.Schema(
  {
    intentId: {
      type: String,
      required: true,
      unique: true,
    },

    orderId: {
      type: String,
      required: true,
    },

    businessId: {
      type: String,
      required: true,
    },

    amount: {
      type: BigInt,
      required: true,
    },

    token: {
      type: String,
      required: true,
    },

    status: {
      type: String,
      enum: [
        "PENDING",
        "PROCESSING",
        "CONFIRMED",
        "FAILED",
        "EXPIRED",
      ],
      default: "PENDING",
    },

    method: {
      type: String,
      enum: ["CONNECTED WALLET", "EXTERNAL WALLET"],
      required: true,
    },

    receivingWallet: {
      type: String,
    },

    txHash: {
      type: String,
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

export const PaymentIntent = mongoose.model(
  "PaymentIntent",
  paymentIntentSchema
);