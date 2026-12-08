import { Router } from "express";
import CartController from "../../controllers/cart/cart.controller";
import { authenticate } from "../../middleware/auth.middleware";

const router = Router();

router.get("/", authenticate, CartController.getCart);
router.post("/", authenticate, CartController.addToCart);
router.patch("/:id", authenticate, CartController.updateCart);
router.delete("/:id", authenticate, CartController.deleteCart);

export default router;
