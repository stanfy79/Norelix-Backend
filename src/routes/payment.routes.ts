import express from "express";

import {
  paymentController,
  payController,
  updateController,
  paymentExternalController
} from "../modules/payment/controllers/payment.controller";

const router = express.Router();

router.post("/create", paymentController);
router.post("/pay", payController);
router.post("/pay/external", paymentExternalController);
router.post("/update", updateController);

export default router;