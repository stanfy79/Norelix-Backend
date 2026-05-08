import { Business } from "../../models/merchant/Business";
import { createMerchant } from "../../../utils/crypto";
import express, { Request, Response } from "express";

export const CreateBusiness = async (req: Request, res: Response) => {
  try {
    const { id, businessName, ownerId, tags, ownerWalletAddress, description, businessLogo } = req.body;

    if (!id || !businessName) {
      return res.status(400).json({
        success: false,
        message: "Id and ownerId are required",
      });
    }

    const existingUser = await Business.findOne({ id });
    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "Business already created!",
      });
    }

    // Check if email already exists
    const existingBusiness = await Business.findOne({ businessName });
    if (existingBusiness) {
      return res.status(409).json({
        success: false,
        message: "Business name already in use!",
      });
    }

    const createKeys = createMerchant();
    const apiKey = createKeys.apiKey;
    const secretKey =createKeys.secret;

    const data = {
      id, 
      businessName, 
      ownerId, 
      tags, 
      ownerWalletAddress, 
      description, 
      businessLogo,
      apiKey,
      secretKey
    };

    // Create new user
    const user = await Business.create(data);
    res.status(201).json({
      success: true,
      message: "Business created successfully!",
    });
  } catch (error: unknown) {
    if (error instanceof Error) {
      res.status(500).json({ success: false, message: error.message });
    }
  }
}