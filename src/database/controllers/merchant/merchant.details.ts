import { Business } from "../../models/merchant/Business";
import express, { Request, Response } from "express";

export const getBusinessDetails = async (req: Request, res: Response) => {
    try {
        const { businessId } = req.body;

        if (!businessId) {
            return res.status(400).json({
                success: false,
                message: "Owner ID is required",
            });
        }

        const business = await Business.findOne({ businessId });
        if (!business) {
            return res.status(404).json({
                success: false,
                message: "Business not found",
            });
        }

        res.status(200).json({
            success: true,
            data: {
                id: business.id,
                ownerId: business.ownerId,
                name: business.businessName,
                businessLogo: business.businessLogo,
                description: business.description,
            },
        });
    } catch (error: unknown) {
        if (error instanceof Error) {
            res.status(500).json({ success: false, message: error.message });
        }
    }
}
