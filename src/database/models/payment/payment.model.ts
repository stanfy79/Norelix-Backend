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
      type: String,
      required: true,
    },

    token: {
      type: String,
      required: true,
    },

    network: {
      type: String,
      required: true,
    },

    status: {
      type: String,
      enum: [
        "PENDING",
        "PROCESSING",
        "CONFIRMED",
        "COMPLETED",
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
      required: false,
    },

    expiresAt: {
      type: Date,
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