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
      enum: ["CONNECTED WALLET", "EXTERNAL WALLET", "SHIELDED WALLET"],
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
    expectedAmountZatoshis: { type: String },
    receivedAmountZatoshis: { type: String, default: "0" },
    paymentUri: { type: String },
    zcashPaymentId: { type: String },
    memo: { type: String },
    processedScannerEventIds: { type: [String], default: undefined },
    completedAt: { type: Date },
  },
  {
    timestamps: true,
  }
);

paymentIntentSchema.index({ receivingWallet: 1 }, { sparse: true });

export const PaymentIntent = mongoose.model(
  "PaymentIntent",
  paymentIntentSchema
);
