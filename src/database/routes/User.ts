import express from 'express';
import { signUpUser } from '../controllers/merchant/merchant.signup';
import { CreateBusiness } from '../controllers/merchant/merchant.createBusiness';
import { updateInfo } from '../controllers/merchant/merchant.update';

const router = express.Router();

router.post("/login", signUpUser);
router.put("/update-info", updateInfo);
router.post("/create-business", CreateBusiness);

export default router;