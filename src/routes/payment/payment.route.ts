
import { Router } from "express";
import PaymentController from "../../controllers/payment/payment.controller";
import { authenticate } from "../../middleware/auth.middleware";

const router = Router();

router.post(
    "/continue/:orderCode",
    authenticate,
    PaymentController.continuePayment
);

router.post(
    "/check-status/:orderCode",
    authenticate,
    PaymentController.checkStatus
);

router.post(
    "/notification",
    PaymentController.notification
);

export default router;
