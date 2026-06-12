import express from 'express';
import { signUpUser } from '../database/controllers/merchant/merchant.signup';
import { CreateBusiness, generateNewSecretKey } from '../database/controllers/merchant/merchant.createBusiness';
import { updateBusinessInfo, updateInfo } from '../database/controllers/merchant/merchant.update';
import { Validate } from '../middlewares/validate.middleware';
import { businessValidation } from '../validators/business.validator';
import { apiLimiter } from '../middlewares/rateLimit.middleware';
import { getBusinessDashboardDetails, getBusinessDetails } from '../modules/payment/controllers/business.details';
import upload from '../middlewares/multer.js';
import { deleteBusiness } from '../database/controllers/merchant/merchant.delete';
import { getMerchantBalances } from '../modules/merchant/merchant.balances';

const router = express.Router();

const parseBusinessUpload = (req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (req.is("multipart/form-data")) {
    return upload.single("businessLogo")(req, res, next);
  }

  return next();
};

router.post("/auth/login", apiLimiter, signUpUser);
router.post("/create-business", apiLimiter, Validate(businessValidation), CreateBusiness);
router.delete("/delete-business", apiLimiter, deleteBusiness);
router.get("/create-new-secret-key", apiLimiter, generateNewSecretKey);
router.get("/get-business-info", getBusinessDetails);
router.get("/get-business-dashboard-info", getBusinessDashboardDetails);
router.get("/get-balances/:address", getMerchantBalances);
router.put("/update-info", apiLimiter, updateInfo);
router.put("/update-business-info", apiLimiter, parseBusinessUpload, updateBusinessInfo);

export default router;
