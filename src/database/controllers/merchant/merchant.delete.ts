import httpStatus from "http-status";
import { Request, Response } from "express";
import { Business } from "../../models/merchant/merchant.business";

export const deleteBusiness = async (req: Request, res: Response) => {
    try {
        const ownerId = req.headers['x-unique-id'];
        const businessId = req.headers['x-business-id'];

        if (!ownerId || !businessId) {
            return res.status(400).json({
                success: false,
                message: "Owner ID and Business ID are required",
            });
        }

        const business = await Business.findOneAndDelete({ ownerId, id: businessId });

        if (!business) {
            return res.status(httpStatus.NOT_FOUND).json({
                success: false,
                message: "Business Not Found!",
            });
        }

        res.status(httpStatus.OK).json({
            success: true,
            status: httpStatus.OK,
            message: "Business deleted successfully!",
        });
    } catch (error: unknown) {
        if (error instanceof Error) {
            res.status(httpStatus.INTERNAL_SERVER_ERROR).json({ success: false, message: error.message });
        }
    }
}
