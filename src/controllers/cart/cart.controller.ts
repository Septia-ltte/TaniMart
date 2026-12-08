
import { Request, Response } from "express";
import { db } from "../../config/db";
import {
    carts,
    cartItems,
    products,
    usersTable,
} from "../../config/schema";
import { eq, and } from "drizzle-orm";
import { AuthRequest } from "../../middleware/auth.middleware";

export class CartController {

    // GET CART
    getCart = async (req: Request, res: Response) => {
        try {
            const authReq = req as AuthRequest;
            const userId = authReq.user!.id;

            if (Number(authReq.user?.roleId) !== 3) {
                return res.status(403).json({
                    success: false,
                    message: "Khusus Customer"
                });
            }

            const [cart] = await db
                .select()
                .from(carts)
                .where(eq(carts.userId, userId));

            if (!cart) {
                return res.status(200).json({
                    success: true,
                    message: "Cart masih kosong",
                    data: {
                        items: [],
                        totalPrice: 0
                    }
                });
            }

            const items = await db
                .select({
                    id: cartItems.id,
                    productId: products.id,
                    farmerId: products.farmerId,
                    farmerName: usersTable.username,
                    title: products.title,
                    imageUrl: products.imageUrl,
                    price: products.price,
                    quantity: cartItems.quantity,
                    stock: products.stock,
                    unit: products.unit,
                })
                .from(cartItems)
                .innerJoin(
                    products,
                    eq(cartItems.productId, products.id)
                )
                .innerJoin(
                    usersTable,
                    eq(products.farmerId, usersTable.id)
                )
                .where(eq(cartItems.cartId, cart.id));

            const totalPrice = items.reduce(
                (total, item) =>
                    total + Number(item.price) * item.quantity,
                0
            );

            return res.status(200).json({
                success: true,
                message: "Cart berhasil diambil",
                data: {
                    cartId: cart.id,
                    items,
                    totalPrice
                }
            });

        } catch (error: any) {
            console.log("Get cart error:", error);

            return res.status(500).json({
                success: false,
                message: "Internal server error"
            });
        }
    };


    // ADD TO CART
    addToCart = async (req: Request, res: Response) => {
        try {
            const authReq = req as AuthRequest;
            const userId = authReq.user!.id;

            if (Number(authReq.user?.roleId) !== 3) {
                return res.status(403).json({
                    success: false,
                    message: "Khusus Customer"
                });
            }

            const productId = Number(req.body.productId);
            const quantity = Number(req.body.quantity ?? 1);

            if (
                !Number.isInteger(productId) ||
                productId <= 0 ||
                !Number.isInteger(quantity) ||
                quantity <= 0
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Product ID atau quantity tidak valid"
                });
            }

            const [product] = await db
                .select()
                .from(products)
                .where(
                    and(
                        eq(products.id, productId),
                        eq(products.status, "published")
                    )
                );

            if (!product) {
                return res.status(404).json({
                    success: false,
                    message: "Produk tidak ditemukan"
                });
            }

            const [cart] = await db
                .select()
                .from(carts)
                .where(eq(carts.userId, userId));

            let cartId: number;

            if (!cart) {
                const [newCart] = await db
                    .insert(carts)
                    .values({ userId })
                    .returning();

                cartId = newCart.id;
            } else {
                cartId = cart.id;
            }

            const [existingItem] = await db
                .select()
                .from(cartItems)
                .where(
                    and(
                        eq(cartItems.cartId, cartId),
                        eq(cartItems.productId, productId)
                    )
                );

            const newQuantity =
                (existingItem?.quantity ?? 0) + quantity;

            if (newQuantity > product.stock) {
                return res.status(400).json({
                    success: false,
                    message: "Stok produk tidak mencukupi"
                });
            }

            let item;

            if (existingItem) {
                [item] = await db
                    .update(cartItems)
                    .set({
                        quantity: newQuantity,
                        updatedAt: new Date()
                    })
                    .where(eq(cartItems.id, existingItem.id))
                    .returning();
            } else {
                [item] = await db
                    .insert(cartItems)
                    .values({
                        cartId,
                        productId,
                        quantity
                    })
                    .returning();
            }

            return res.status(201).json({
                success: true,
                message: "Produk berhasil ditambahkan ke cart",
                data: {
                    item
                }
            });

        } catch (error: any) {
            console.log("Add cart error:", error);

            return res.status(500).json({
                success: false,
                message: "Internal server error"
            });
        }
    };


    // UPDATE CART ITEM
    updateCart = async (req: Request, res: Response) => {
        try {
            const authReq = req as AuthRequest;
            const userId = authReq.user!.id;

            if (Number(authReq.user?.roleId) !== 3) {
                return res.status(403).json({
                    success: false,
                    message: "Khusus Customer"
                });
            }

            const itemId = Number(req.params.id);
            const quantity = Number(req.body.quantity);

            if (
                !Number.isInteger(itemId) ||
                itemId <= 0 ||
                !Number.isInteger(quantity) ||
                quantity <= 0
            ) {
                return res.status(400).json({
                    success: false,
                    message: "ID atau quantity tidak valid"
                });
            }

            const [cart] = await db
                .select()
                .from(carts)
                .where(eq(carts.userId, userId));

            if (!cart) {
                return res.status(404).json({
                    success: false,
                    message: "Cart tidak ditemukan"
                });
            }

            const [item] = await db
                .select()
                .from(cartItems)
                .where(
                    and(
                        eq(cartItems.id, itemId),
                        eq(cartItems.cartId, cart.id)
                    )
                );

            if (!item) {
                return res.status(404).json({
                    success: false,
                    message: "Item cart tidak ditemukan"
                });
            }

            const [product] = await db
                .select()
                .from(products)
                .where(eq(products.id, item.productId));

            if (!product || product.status !== "published") {
                return res.status(404).json({
                    success: false,
                    message: "Produk tidak tersedia"
                });
            }

            if (quantity > product.stock) {
                return res.status(400).json({
                    success: false,
                    message: "Stok produk tidak mencukupi"
                });
            }

            const [updatedItem] = await db
                .update(cartItems)
                .set({
                    quantity,
                    updatedAt: new Date()
                })
                .where(eq(cartItems.id, itemId))
                .returning();

            return res.status(200).json({
                success: true,
                message: "Cart berhasil diperbarui",
                data: {
                    item: updatedItem
                }
            });

        } catch (error: any) {
            console.log("Update cart error:", error);

            return res.status(500).json({
                success: false,
                message: "Internal server error"
            });
        }
    };


    // DELETE CART ITEM
    deleteCart = async (req: Request, res: Response) => {
        try {
            const authReq = req as AuthRequest;
            const userId = authReq.user!.id;

            if (Number(authReq.user?.roleId) !== 3) {
                return res.status(403).json({
                    success: false,
                    message: "Khusus Customer"
                });
            }

            const itemId = Number(req.params.id);

            const [cart] = await db
                .select()
                .from(carts)
                .where(eq(carts.userId, userId));

            if (!cart) {
                return res.status(404).json({
                    success: false,
                    message: "Cart tidak ditemukan"
                });
            }

            const [item] = await db
                .select()
                .from(cartItems)
                .where(
                    and(
                        eq(cartItems.id, itemId),
                        eq(cartItems.cartId, cart.id)
                    )
                );

            if (!item) {
                return res.status(404).json({
                    success: false,
                    message: "Item cart tidak ditemukan"
                });
            }

            await db
                .delete(cartItems)
                .where(eq(cartItems.id, itemId));

            return res.status(200).json({
                success: true,
                message: "Produk berhasil dihapus dari cart"
            });

        } catch (error: any) {
            console.log("Delete cart error:", error);

            return res.status(500).json({
                success: false,
                message: "Internal server error"
            });
        }
    };
}

export default new CartController();
