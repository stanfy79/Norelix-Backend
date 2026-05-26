import express from "express";
import {
  paymentController,
  payController,
  updateController,
  paymentExternalController
} from "../modules/payment/controllers/payment.controller";
import { getBusinessDetails } from "../modules/payment/controllers/business.details";

const router = express.Router();

router.post("/create", paymentController);
router.post("/pay/external", paymentExternalController);
router.post("/pay", payController);
// router.get("/get-business", getBusinessDetails);
router.post("/update", updateController);

export default router;