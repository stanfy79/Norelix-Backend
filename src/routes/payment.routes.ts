import express from "express";

import { paymentController } from "../modules/payment/controllers/payment.controller";

const router = express.Router();

router.post("/", paymentController);

export default router;