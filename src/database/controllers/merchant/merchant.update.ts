import { User } from "../../models/merchant/merchant";
import express, { Request, Response } from "express";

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
                logoUrl: logoUrl,
            }
        };
        const filter = { id: id };
        const options = { upsert: true };

        const result = await User.findOneAndUpdate(filter, update, options);

        if (!result) {
            return res.status(400).json({
                success: false,
                message: `User with ID not found.`,
            });
        }

        res.status(201).json({
            success: true,
            message: "User info updated successfully!",
        });
    } catch (error: unknown) {
        if (error instanceof Error) {
            res.status(500).json({ success: false, message: error.message });
        }
    }
}