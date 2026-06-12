import { Request, Response, NextFunction } from "express"

export const Validate = (schema: any) => {
    return (req: Request, res: Response, next: NextFunction) => {
        const { error } = schema.validate(req.body, {
            abortEarly: false,
        });

        if (error) {
            const errors = error.details.map((err: any) => err.message);

            return res.status(400).json({
                success: false,
                errors: errors,
            });
        }

        next();
    }
}