import express from "express";
import paymentRoutes from "./routes/payment.routes";
import merchantRoutes from "./routes/merchant.routes";
import cors from "cors";
import { health } from "./routes/health.routes";
import { errorMiddleware } from "./middlewares/error.middleware";

const app = express();

app.use(
    cors({
      origin: ["http://localhost:5173", "https://norelix.vercel.app", "https://norelix-sdk.vercel.app"],
      methods: ["GET", "POST", "PUT", "DELETE"],
      credentials: true,
    })
  );

app.use(express.json());

app.use("/api/payment", paymentRoutes);
app.use("/api/merchant", merchantRoutes);
app.use("/api/health", health)

app.use(errorMiddleware);

export default app;