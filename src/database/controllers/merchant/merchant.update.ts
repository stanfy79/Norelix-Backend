import { User } from "../../models/merchant/merchant";
import express, { Request, Response } from "express";
import { Business } from "../../models/merchant/merchant.business";
import httpStatus from "http-status";

export const updateInfo = async (req: Request, res: Response) => {
    try {
        const { firstName, lastName, id, logoUrl } = req.body;

        if (!id) {
            return res.status(400).json({
                success: false,
                message: "Id is required",
            });
        }

        const update = {
            $set: {
                firstName: firstName,
                lastName: lastName,
            }
        };
        const filter = { id: id };
        const options = { upsert: true };

        const result = await User.findOneAndUpdate(filter, update, options);

        if (!result) {
            return res.status(httpStatus.NOT_FOUND).json({
                success: false,
                message: `User with ID not found.`,
            });
        }

        res.status(httpStatus.OK).json({
            success: true,
            message: "User info updated successfully!",
        });
    } catch (error: unknown) {
        if (error instanceof Error) {
            res.status(httpStatus.INTERNAL_SERVER_ERROR).json({ success: false, message: error.message });
        }
    }
}


export const updateBusinessInfo = async (req: Request, res: Response) => {
    try {
        const { id, businessName, businessLogo, description, tags } = req.body;

        if (!id) {
            return res.status(400).json({
                success: false,
                message: "Id is required",
            });
        }

        const update = {
            $set: {
                businessName: businessName,
                businessLogo: businessLogo,
                description: description,
                tags: tags,
            }
        };
        const filter = { ownerId: id };
        const options = { upsert: true };

        const result = await Business.findOneAndUpdate(filter, update, options);

        if (!result) {
            return res.status(httpStatus.NOT_FOUND).json({
                success: false,
                message: `Found No Business Linked to You!`,
            });
        }

        res.status(httpStatus.OK).json({
            success: true,
            message: "Business info updated successfully!",
        });
    } catch (error: unknown) {
        if (error instanceof Error) {
            res.status(httpStatus.INTERNAL_SERVER_ERROR).json({ success: false, message: error.message });
        }
    }
}