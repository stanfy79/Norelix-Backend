import { User } from "../../models/merchant/merchant";
import httpStatus from "http-status";
import { Request, Response } from "express";



export const signUpUser = async (req: Request, res: Response) => {
  try {
    const { id, email } = req.body;

    // Validate that required fields are provided
    if (!id) {
      return res.status(httpStatus.BAD_REQUEST).json({
        success: false,
        message: "ID is required",
      });
    }

    // Check if username already exists
    const existingUser = await User.findOne({ id });
    if (existingUser) {
      return res.status(httpStatus.CONFLICT).json({
        success: false,
        message: "User already have an account",
      });
    }

    // Check if email already exists
    const existingEmail = await User.findOne({ email });
    if (existingEmail) {
      return res.status(httpStatus.CONFLICT).json({
        success: false,
        message: "User already have an account",
      });
    }

    // Create new user
    const user = await User.create(req.body);
    res.status(httpStatus.CREATED).json({
      success: true,
      message: "Account stored successfully in DB!",
    });
  } catch (error: unknown) {
    if(error instanceof Error) {
        res.status(httpStatus.INTERNAL_SERVER_ERROR).json({ success: false, message: error.message });
    }
  }
}