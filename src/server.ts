import app from "./app";
import { env } from "./config/env";
import { connectDB } from "./config/database";
import { logger } from "./utils/logger";
import { expireUncompletedPaymentIntents } from "./modules/payment/services/payment.expiry";

async function startServer() {
  await connectDB();

  await expireUncompletedPaymentIntents();
  setInterval(() => {
    void expireUncompletedPaymentIntents().catch(() => {
      // The expiry service logs failures; the interval should continue running.
    });
  }, 1000 * 30);

  const server = app.listen(env.PORT, () => {
    logger.info("server.started", { port: env.PORT });
  });
  server.on("error", (error) => {
    logger.error("server.error", { error });
    process.exit(1);
  });

  const healthCheckUrl = "https://api-norelix.onrender.com/api/health";
  setInterval(async () => {
    try {
      const response = await fetch(healthCheckUrl, { method: "GET" });
      logger.info("server.health_check.completed", {
        statusCode: response.status,
        ok: response.ok,
      });
    } catch (error) {
      logger.error("server.health_check.failed", { error });
    }
  }, 1000 * 60 * 10);
}

startServer().catch((error: unknown) => {
  logger.error("server.startup.failed", { error });
  process.exit(1);
});