import express from "express";

import paymentRoutes from "./routes/payment.routes";

import { errorMiddleware } from "./middlewares/error.middleware";

const app = express();

app.use(express.json());

app.use("/api/payments", paymentRoutes);

app.use(errorMiddleware);

export default app;