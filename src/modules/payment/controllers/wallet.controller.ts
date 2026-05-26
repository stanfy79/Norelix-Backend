import { Business } from "../../../database/models/merchant/merchant.business";
import express, { Request, Response } from "express";

export const getBusinessWallet = async (businessId: string) => {
    try {
        if (!businessId) {
            return {
                success: false,
                message: "Business ID is required",
            };
        }

        const business = await Business.findOne({ id: businessId });
        if (!business) {
            return {
                success: false,
                message: "Business not found",
            };
        }

        return {
            success: true,
            data: {
                wallet: business.ownerWallet
            },
        };
    } catch (error: unknown) {
        if (error instanceof Error) {
            return { success: false, message: error.message };
        }
    }
}
