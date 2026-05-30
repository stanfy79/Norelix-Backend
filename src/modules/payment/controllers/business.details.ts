import { compareHash } from "../../../utils/bcrypt.encrypt";
import { Business } from "../../../database/models/merchant/merchant.business";
import httpStatus from "http-status";
import express, { Request, Response } from "express";

export const getBusinessDetails = async (req: Request, res: Response) => {
    try {
        const apiKey = req.headers['x-api-key'];
        const secretKey = req.headers['x-secret-key'];

        if (!apiKey || !secretKey) {
            return res.status(httpStatus.BAD_REQUEST).json({
                success: false,
                message: "API key and secret key are required",
            });
        }

        const business = await Business.findOne({ apiKey });

        if (!business) {
            return res.status(httpStatus.NOT_FOUND).json({
                success: false,
                message: "Business Not Found! Please check your API key and secret key.",
            });
        } 

        const validateReq = await compareHash(secretKey, business.secretKey)
        if (!validateReq) {
            return res.status(httpStatus.UNAUTHORIZED).json({
                statusCode: httpStatus.UNAUTHORIZED,
                success: false,
                message: "Invalid Credentials! Please check your API key and secret key.",
            });
        }

        res.status(httpStatus.OK).json({
            success: true,
            data: {
                businessId: business.id,
                businessName: business.businessName,
                businessLogo: business.businessLogo,
                description: business.description,
                businessTag: business.tags,
            },
        });
    } catch (error: unknown) {
        if (error instanceof Error) {
            res.status(httpStatus.INTERNAL_SERVER_ERROR).json({ success: false, message: error.message });
        }
    }
}



export const getBusinessDashboardDetails = async (req: Request, res: Response) => {
    try {
        const ownerId = req.headers['x-unique-id'];

        if (!ownerId) {
            return res.status(400).json({
                success: false,
                message: "Owner's ID is required",
            });
        }

        const business = await Business.findOne({ ownerId });

        if (!business) {
            return res.status(httpStatus.NOT_FOUND).json({
                statusCode: httpStatus.NOT_FOUND,
                success: false,
                message: "Business Not Found or Invalid Credentials!",
            });
        } 

        res.status(httpStatus.OK).json({
            success: true,
            data: {
                businessId: business.id,
                businessName: business.businessName,
                businessLogo: business.businessLogo,
                description: business.description,
                businessTag: business.tags,
                apiKey: business.apiKey,
            },
        });
    } catch (error: unknown) {
        if (error instanceof Error) {
            res.status(httpStatus.INTERNAL_SERVER_ERROR).json({ success: false, message: error.message });
        }
    }
}
