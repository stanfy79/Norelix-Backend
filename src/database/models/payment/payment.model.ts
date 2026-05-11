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

    payer: {
      type: String,
    },

    txHash: {
      type: String,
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