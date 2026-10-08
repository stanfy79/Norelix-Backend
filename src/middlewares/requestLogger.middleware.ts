import { randomUUID } from "crypto";
import { Request, Response, NextFunction } from "express";
import { logger } from "../utils/logger";

export function requestLogger(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const requestId = randomUUID();
  const startedAt = Date.now();

  res.setHeader("X-Request-Id", requestId);
  logger.info("http.request.started", {
    requestId,
    method: req.method,
    path: req.path,
  });

  res.on("finish", () => {
    logger.info("http.request.completed", {
      requestId,
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      durationMs: Date.now() - startedAt,
    });
  });

  res.on("close", () => {
    if (!res.writableEnded) {
      logger.warn("http.request.connection_closed", {
        requestId,
        method: req.method,
        path: req.path,
        durationMs: Date.now() - startedAt,
      });
    }
  });

  next();
}
