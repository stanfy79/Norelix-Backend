import mongoose from "mongoose";
import { logger } from "../utils/logger";

// connect to MongoDB
const connectDB = async () => {
  try {
    logger.info("database.connection.started", { database: "mongodb" });
    await mongoose.connect(process.env.MONGO_DB_URL as string);
    logger.info("database.connection.completed", { database: "mongodb" });
  } catch (error) {
    logger.error("database.connection.failed", {
      database: "mongodb",
      error,
    });
    process.exit(1);
  }
};

mongoose.connection.on("disconnected", () => {
  logger.warn("database.connection.disconnected", { database: "mongodb" });
});

mongoose.connection.on("reconnected", () => {
  logger.info("database.connection.reconnected", { database: "mongodb" });
});

mongoose.connection.on("error", (error) => {
  logger.error("database.connection.error", {
    database: "mongodb",
    error,
  });
});

export { connectDB };
