import { Router } from "express";
import OrderController from "../../controllers/orders/orders.controller";
import { authenticate } from "../../middleware/auth.middleware";

const router = Router();

router.get("/", authenticate, OrderController.getAllOrders);
router.get("/my", authenticate, OrderController.getCustomerOrders);
router.get("/farmer/sales", authenticate, OrderController.getFarmerSales);
router.get("/farmer", authenticate, OrderController.getFarmerOrders);
router.get("/farmer/:id", authenticate, OrderController.getFarmerOrderDetail);
router.post("/checkout", authenticate, OrderController.checkout);
router.post("/checkout-direct", authenticate, OrderController.checkoutDirect);
router.patch("/farmer/:id/status",authenticate,OrderController.updateFarmerOrderStatus);
router.patch("/:id/complete",authenticate,OrderController.confirmOrderCompleted);
router.patch("/:id/cancel",authenticate,OrderController.cancelOrder);

export default router;
