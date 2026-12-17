import express from "express";
import {
  paymentController,
  payController,
  updateController,
  paymentExternalController
} from "../modules/payment/controllers/payment.controller";
import { getBusinessDetails } from "../modules/payment/controllers/business.details";
import { getBusinessHistory } from "../modules/payment/controllers/paymentTx.controller";
import { getBusinessAnalytics } from "../modules/payment/analytics/dashboard";
import {
  createZcashPaymentController,
  getZcashPaymentStatusController,
  zcashWebhookController,
} from "../modules/payment/controllers/payment.zcash.controller";

const router = express.Router();

router.post("/create", paymentController);
router.post("/pay/external", paymentExternalController);
router.post("/pay", payController);
router.get("/get-business", getBusinessDetails);
router.post("/update", updateController);
router.post("/txhistory", getBusinessHistory);
router.get("/analytics", getBusinessAnalytics);
router.post("/create-zcash", createZcashPaymentController);
router.post("/zcash-webhook", zcashWebhookController);
router.get("/zcash/:intentId", getZcashPaymentStatusController);

export default router;
