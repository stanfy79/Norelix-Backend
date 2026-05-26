import { compareHash } from "../../../utils/bcrypt.encrypt";
import httpStatus from "http-status";
import { Request, Response } from "express";
import { User } from "../../models/merchant/merchant";

export const getMerchantDetails = async (req: Request, res: Response) => {
    try {
        const { ownerId } = req.body;

        if (!ownerId) {
            return res.status(400).json({
                success: false,
                message: "Owner ID is required",
            });
        }

        const user = await User.findOne({ ownerId });

        if (!user) {
            return res.status(httpStatus.NOT_FOUND).json({
                success: false,
                message: "User Not Found! Please check your API key and secret key.",
            });
        }

        res.status(httpStatus.OK).json({
            success: true,
            data: {
                firstname: user.firstName,
                lastname: user.lastName,
            },
        });
    } catch (error: unknown) {
        if (error instanceof Error) {
            res.status(httpStatus.INTERNAL_SERVER_ERROR).json({ success: false, message: error.message });
        }
    }
}
