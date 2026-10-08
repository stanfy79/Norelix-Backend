import { Request, Response, NextFunction } from "express";
import { logger } from "../utils/logger";

export function errorMiddleware(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
) {
  logger.error("http.request.failed", {
    method: req.method,
    path: req.path,
    error: err,
  });

  return res.status(500).json({
    error: "Internal server error",
  });
}