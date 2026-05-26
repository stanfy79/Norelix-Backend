import express from "express";
import { Request, Response } from "express";
import httpStatus from "http-status";

export const health = (req: Request, res: Response) => {
    try {
        return res.status(httpStatus.OK).json({
            statusCode: httpStatus.OK,
            success: true,
            message: "Server working okay!"
        });
    } catch (err) {
        res.status(httpStatus.BAD_GATEWAY).json({
            statusCode: httpStatus.BAD_GATEWAY,
            success: true,
            message: "The server is down!"
        });
    }
}