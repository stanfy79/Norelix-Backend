import { User } from "../../models/merchant/merchant";
import express, { Request, Response } from "express";



export const signUpUser = async (req: Request, res: Response) => {
  try {
    const { id, email } = req.body;

    // Validate that required fields are provided
    if (!id || !email) {
      return res.status(400).json({
        success: false,
        message: "Username and email are required",
      });
    }

    // Check if username already exists
    const existingUser = await User.findOne({ id });
    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "User already have an account. Login in",
      });
    }

    // Check if email already exists
    const existingEmail = await User.findOne({ email });
    if (existingEmail) {
      return res.status(409).json({
        success: false,
        message: "User already have an account. Login in",
      });
    }

    // Create new user
    const user = await User.create(req.body);
    res.status(201).json({
      success: true,
      message: "Account stored successfully in DB!",
    });
  } catch (error: unknown) {
    if(error instanceof Error) {
        res.status(500).json({ success: false, message: error.message });
    }
  }
}