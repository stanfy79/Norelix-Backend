import express from 'express';
import { signUpUser } from '../database/controllers/merchant/merchant.signup';
import { CreateBusiness } from '../database/controllers/merchant/merchant.createBusiness';
import { updateBusinessInfo, updateInfo } from '../database/controllers/merchant/merchant.update';
import { Validate } from '../middlewares/validate.middleware';
import { businessValidation } from '../validators/business.validator';
import { apiLimiter } from '../middlewares/rateLimit.middleware';
import { getBusinessDashboardDetails, getBusinessDetails } from '../modules/payment/controllers/business.details';

const router = express.Router();

router.post("/auth/login", apiLimiter, signUpUser);
router.post("/create-business", apiLimiter, Validate(businessValidation), CreateBusiness);
router.get("/get-business-info", getBusinessDetails);
router.get("/get-business-dashboard-info", getBusinessDashboardDetails);
router.put("/update-info", apiLimiter, updateInfo);
router.put("/update-business-info", apiLimiter, updateBusinessInfo);

export default router;