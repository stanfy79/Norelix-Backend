import { Business } from "../../models/merchant/merchant.business";
import { createMerchant } from "../../../utils/crypto";
import express, { Request, Response } from "express";
import { generateId } from "../../../utils/generateId";
import { encrypt } from "../../../utils/bcrypt.encrypt";
import httpStatus from "http-status";
import { User } from "../../models/merchant/merchant";
import { encryptWebhookSecret } from "../../../utils/webhook-secret.crypto";

export const CreateBusiness = async (req: Request, res: Response) => {
  try {
    const {
      businessName,
      ownerId,
      tags,
      ownerWallet,
      description,
      businessLogo,
    } = req.body;

    if (!ownerId || !businessName) {
      return res.status(httpStatus.BAD_REQUEST).json({
        success: false,
        message: "Owner ID and business name are required",
      });
    }

    const existingUser = await Business.findOne({ ownerId });
    if (existingUser) {
      return res.status(httpStatus.CONFLICT).json({
        success: false,
        message: "You have already created a business!",
      });
    }

    // Check if business already exists
    const existingBusiness = await Business.findOne({ businessName });
    if (existingBusiness) {
      return res.status(httpStatus.CONFLICT).json({
        success: false,
        message: "Business name already in use!",
      });
    }

    const id = generateId(16);

    const createKeys = createMerchant();
    const apiKey = createKeys.apiKey;
    const secretKey = createKeys.secret;

    const hashedKey = await encrypt(secretKey);
    const encryptionKey = process.env.NORELIX_WEBHOOK_ENCRYPTION_KEY;

    const data = {
      id,
      businessName,
      ownerId,
      tags,
      ownerWallet,
      description,
      businessLogo,
      apiKey,
      secretKey: hashedKey,
      ...(encryptionKey
        ? { webhookSecretEncrypted: encryptWebhookSecret(secretKey, encryptionKey) }
        : {}),
    };

    // Create new user
    const user = await Business.create(data);
    res.status(httpStatus.CREATED).json({
      success: true,
      message: "Business created successfully!",
      businessId: id,
      secretKey: secretKey,
      webhookSecret: encryptionKey ? secretKey : undefined,
    });
  } catch (error: unknown) {
    if (error instanceof Error) {
      res
        .status(httpStatus.INTERNAL_SERVER_ERROR)
        .json({ success: false, message: error.message });
    }
  }
};

export const generateNewSecretKey = async (req: Request, res: Response) => {
  try {
    const ownerId = req.headers["x-unique-id"];
    const businessId = req.headers["x-business-id"];

    if (!ownerId || !businessId) {
      return res.status(httpStatus.BAD_REQUEST).json({
        success: false,
        message: "Owner ID and business ID are required",
      });
    }

    const existingUser = await User.findOne({ id: ownerId });

    if (!existingUser) {
      return res.status(httpStatus.NOT_FOUND).json({
        success: false,
        message: "User not found!",
      });
    }


    const createKeys = createMerchant();
    const secretKey = createKeys.secret;

    const hashedKey = await encrypt(secretKey);
    const encryptionKey = process.env.NORELIX_WEBHOOK_ENCRYPTION_KEY;

    const data = {
      secretKey: hashedKey,
      ...(encryptionKey
        ? { webhookSecretEncrypted: encryptWebhookSecret(secretKey, encryptionKey) }
        : {}),
    };

    // Create new user
    const business = await Business.findOneAndUpdate({ id: businessId }, data, {
      returnDocument: "after",
    });

    if(!business) {
      return res.status(httpStatus.NOT_FOUND).json({
        success: false,
        message: "Business not found!",
      });
    }

    res.status(httpStatus.CREATED).json({
      success: true,
      message: "Secret keys created successfully!",
      secretKey: secretKey,
      webhookSecret: encryptionKey ? secretKey : undefined,
    });
  } catch (error: unknown) {
    if (error instanceof Error) {
      res
        .status(httpStatus.INTERNAL_SERVER_ERROR)
        .json({ success: false, message: error.message });
    }
  }
};
