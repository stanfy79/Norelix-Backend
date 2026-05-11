import express from "express";

import paymentRoutes from "./routes/payment.routes";
import merchantRoutes from "./database/routes/merchant";

import { errorMiddleware } from "./middlewares/error.middleware";

const app = express();

app.use(express.json());

app.use("/api/payment", paymentRoutes);
app.use("/api/merchant", merchantRoutes);

app.use(errorMiddleware);

export default app;