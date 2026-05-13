import express from 'express';
import { signUpUser } from '../database/controllers/merchant/merchant.signup';
import { CreateBusiness } from '../database/controllers/merchant/merchant.createBusiness';
import { updateInfo } from '../database/controllers/merchant/merchant.update';

const router = express.Router();

router.post("/login", signUpUser);
router.put("/update-info", updateInfo);
router.post("/create-business", CreateBusiness);

export default router;