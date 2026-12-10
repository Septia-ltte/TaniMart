
import { Request, Response } from "express";
import { AuthRequest } from "../../middleware/auth.middleware";
import { db } from "../../config/db";
import {
    carts,
    cartItems,
    products,
    orders,
    orderItems,
    payments,
    usersTable,
} from "../../config/schema";
import { eq, and, gte, sql, inArray } from "drizzle-orm";
import { randomUUID } from "crypto";
import snap from "../../config/midTrans";

class OrderController {

    // ==========================================
    // GET ALL ORDERS (ADMIN)
    // ==========================================
    getAllOrders = async (req: Request, res: Response) => {
        try {
            const result = await db
                .select({
                    id: orders.id,
                    orderCode: orders.orderCode,
                    userId: orders.userId,
                    totalPrice: orders.totalPrice,
                    deliveryAddress: orders.deliveryAddress,
                    status: orders.status,
                    orderDate: orders.orderDate,
                    username: usersTable.username,
                })
                .from(orders)
                .leftJoin(
                    usersTable,
                    eq(orders.userId, usersTable.id)
                )
                .orderBy(sql`${orders.orderDate} DESC`);

            return res.status(200).json({
                success: true,
                message: "Berhasil mengambil seluruh pesanan",
                data: result,
            });

        } catch (error: any) {
            console.error("Get all orders error:", error);

            return res.status(500).json({
                success: false,
                message: "Gagal mengambil data pesanan",
            });
        }
    };


    // ==========================================
    // GET CUSTOMER ORDERS
    // ==========================================
    getCustomerOrders = async (req: Request, res: Response) => {
        try {
            const authReq = req as AuthRequest;
            const userId = Number(authReq.user?.id);
            const roleId = Number(authReq.user?.roleId);

            if (!userId || roleId !== 3) {
                return res.status(403).json({
                    success: false,
                    message: "Akses khusus customer",
                });
            }

            const result = await db
                .select({
                    id: orders.id,
                    orderCode: orders.orderCode,
                    userId: orders.userId,
                    totalPrice: orders.totalPrice,
                    deliveryAddress: orders.deliveryAddress,
                    status: orders.status,
                    orderDate: orders.orderDate,

                    items: sql<any>`COALESCE(
                        json_agg(
                            json_build_object(
                                'id', ${orderItems.id},
                                'productId', ${orderItems.productId},
                                'farmerId', ${orderItems.farmerId},
                                'productName', ${orderItems.productName},
                                'imageUrl', ${products.imageUrl},
                                'quantity', ${orderItems.quantity},
                                'price', ${orderItems.price},
                                'subtotal', ${orderItems.subtotal},
                                'status', ${orderItems.status}
                            )
                            ORDER BY ${orderItems.id}
                        ) FILTER (WHERE ${orderItems.id} IS NOT NULL),
                        '[]'::json
                    )`,

                    paymentStatus: payments.status,
                    paymentMethod: payments.paymentMethod,
                    paymentDate: payments.paymentDate,

                    // URL untuk melanjutkan pembayaran
                    redirectUrl: payments.redirectUrl,
                })
                .from(orders)
                .leftJoin(
                    orderItems,
                    eq(orders.id, orderItems.orderId)
                )
                .leftJoin(
                    products,
                    eq(orderItems.productId, products.id)
                )
                .leftJoin(
                    payments,
                    eq(orders.id, payments.orderId)
                )
                .where(eq(orders.userId, userId))
                .groupBy(
                    orders.id,
                    orders.orderCode,
                    orders.userId,
                    orders.totalPrice,
                    orders.deliveryAddress,
                    orders.status,
                    orders.orderDate,
                    payments.status,
                    payments.paymentMethod,
                    payments.paymentDate,
                    payments.redirectUrl
                )
                .orderBy(sql`${orders.orderDate} DESC`);

            return res.status(200).json({
                success: true,
                message: "Berhasil mengambil pesanan customer",
                data: result,
            });

        } catch (error: any) {
            console.error("Get customer orders error:", error);

            return res.status(500).json({
                success: false,
                message: "Gagal mengambil pesanan customer",
            });
        }
    };


    // ==========================================
    // GET FARMER ORDERS
    // ==========================================
    getFarmerOrders = async (req: Request, res: Response) => {
        try {
            const authReq = req as AuthRequest;
            const farmerId = authReq.user!.id;

            const result = await db
                .select({
                    id: orders.id,
                    orderCode: orders.orderCode,
                    totalPrice: orders.totalPrice,
                    status: orders.status,
                    orderDate: orders.orderDate,
                    username: usersTable.username,

                    productCount: sql<number>`COUNT(${orderItems.id})`,

                    farmerSubtotal: sql<string>`COALESCE(SUM(${orderItems.subtotal}), 0)`,

                    items: sql<any>`json_agg(
                        json_build_object(
                            'id', ${orderItems.id},
                            'productId', ${orderItems.productId},
                            'productName', ${orderItems.productName},
                            'imageUrl', ${products.imageUrl},
                            'quantity', ${orderItems.quantity},
                            'price', ${orderItems.price},
                            'subtotal', ${orderItems.subtotal},
                            'status', ${orderItems.status}
                        )
                        ORDER BY ${orderItems.id}
                    )`,
                })
                .from(orderItems)
                .innerJoin(orders, eq(orderItems.orderId, orders.id))
                .innerJoin(usersTable, eq(orders.userId, usersTable.id))
                .innerJoin(products, eq(orderItems.productId, products.id))
                .where(eq(orderItems.farmerId, farmerId))
                .groupBy(
                    orders.id,
                    orders.orderCode,
                    orders.totalPrice,
                    orders.status,
                    orders.orderDate,
                    usersTable.username
                )
                .orderBy(sql`${orders.orderDate} DESC`);

            const updatedResult = result.map((order) => {
                const items = Array.isArray(order.items) ? order.items : [];

                return {
                    ...order,
                    status: items.length > 0
                        ? items[0].status
                        : order.status,
                };
            });

            return res.status(200).json({
                success: true,
                message: "Berhasil mengambil pesanan petani",
                data: updatedResult,
            });

        } catch (error: any) {
            console.error("Get farmer orders error:", error);

            return res.status(500).json({
                success: false,
                message: "Gagal mengambil pesanan petani",
            });
        }
    };


    // ==========================================
    // GET FARMER SALES
    // ==========================================
    getFarmerSales = async (req: Request, res: Response) => {
        try {
            const authReq = req as AuthRequest;
            const farmerId = authReq.user!.id;

            const result = await db
                .select({
                    total: sql<string>`COALESCE(SUM(${orderItems.subtotal}), 0)`,
                })
                .from(orderItems)
                .innerJoin(
                    orders,
                    eq(orderItems.orderId, orders.id)
                )
                .innerJoin(
                    payments,
                    eq(payments.orderId, orders.id)
                )
                .where(
                    and(
                        eq(orderItems.farmerId, farmerId),
                        eq(payments.status, "success"),
                        sql`
                            ${orders.orderDate} >= date_trunc('month', CURRENT_DATE)
                            AND ${orders.orderDate} < date_trunc('month', CURRENT_DATE) + interval '1 month'
                        `
                    )
                );

            return res.status(200).json({
                success: true,
                message: "Berhasil mengambil total penjualan",
                data: {
                    total: Number(result[0]?.total ?? 0),
                },
            });

        } catch (error: any) {
            console.error("Get farmer sales error:", error);

            return res.status(500).json({
                success: false,
                message: "Gagal mengambil total penjualan",
            });
        }
    };


    // ==========================================
    // CHECKOUT CART
    // ==========================================
    checkout = async (req: Request, res: Response) => {
        try {
            const authReq = req as AuthRequest;
            const userId = authReq.user!.id;

            if (Number(authReq.user?.roleId) !== 3) {
                return res.status(403).json({
                    success: false,
                    message: "Khusus Customer",
                });
            }

            const { deliveryAddress, cartItemIds } = req.body;

            if (
                !Array.isArray(cartItemIds) ||
                cartItemIds.length === 0 ||
                !cartItemIds.every(
                    (id: any) => Number.isInteger(Number(id)) && Number(id) > 0
                )
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Pilih minimal satu produk untuk checkout",
                });
            }

            const selectedCartItemIds = [
                ...new Set(cartItemIds.map(Number)),
            ];

            if (
                typeof deliveryAddress !== "string" ||
                !deliveryAddress.trim()
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Alamat pengiriman wajib diisi",
                });
            }

            const [cart] = await db
                .select()
                .from(carts)
                .where(eq(carts.userId, userId));

            if (!cart) {
                return res.status(400).json({
                    success: false,
                    message: "Keranjang masih kosong",
                });
            }

            const items = await db
                .select({
                    cartItemId: cartItems.id,
                    productId: products.id,
                    farmerId: products.farmerId,
                    productName: products.title,
                    price: products.price,
                    quantity: cartItems.quantity,
                    stock: products.stock,
                    status: products.status,
                })
                .from(cartItems)
                .innerJoin(
                    products,
                    eq(cartItems.productId, products.id)
                )
                .where(
                    and(
                        eq(cartItems.cartId, cart.id),
                        inArray(cartItems.id, selectedCartItemIds)
                    )
                );

            if (items.length !== selectedCartItemIds.length) {
                return res.status(400).json({
                    success: false,
                    message: "Ada produk keranjang yang tidak valid",
                });
            }

            for (const item of items) {
                if (item.status !== "published") {
                    return res.status(400).json({
                        success: false,
                        message: `Produk ${item.productName} tidak tersedia`,
                    });
                }

                if (item.quantity > item.stock) {
                    return res.status(400).json({
                        success: false,
                        message: `Stok ${item.productName} tidak mencukupi`,
                    });
                }
            }

            const totalPrice = items.reduce(
                (total, item) =>
                    total + Number(item.price) * item.quantity,
                0
            );

            if (!Number.isSafeInteger(totalPrice) || totalPrice <= 0) {
                return res.status(400).json({
                    success: false,
                    message: "Total pembayaran tidak valid",
                });
            }

            const [customer] = await db
                .select()
                .from(usersTable)
                .where(eq(usersTable.id, userId));

            if (!customer) {
                return res.status(404).json({
                    success: false,
                    message: "Customer tidak ditemukan",
                });
            }

            const orderCode =
                `TM-${Date.now()}-${randomUUID().slice(0, 8)}`;

            const transactionParams = {
                transaction_details: {
                    order_id: orderCode,
                    gross_amount: totalPrice,
                },
                customer_details: {
                    first_name: customer.username,
                    email: customer.email,
                },
                item_details: items.map(item => ({
                    id: String(item.productId),
                    price: Math.round(Number(item.price)),
                    quantity: item.quantity,
                    name: item.productName.substring(0, 50),
                })),
            };

            const transaction = await snap.createTransaction(
                transactionParams
            );

            const result = await db.transaction(async (tx) => {

                for (const item of items) {
                    const updated = await tx
                        .update(products)
                        .set({
                            stock: sql`${products.stock} - ${item.quantity}`,
                            updatedAt: new Date(),
                        })
                        .where(
                            and(
                                eq(products.id, item.productId),
                                eq(products.status, "published"),
                                gte(products.stock, item.quantity)
                            )
                        )
                        .returning({ id: products.id });

                    if (updated.length === 0) {
                        throw new Error(
                            `Stok ${item.productName} berubah atau tidak mencukupi`
                        );
                    }
                }

                const [newOrder] = await tx
                    .insert(orders)
                    .values({
                        userId,
                        orderCode,
                        totalPrice: String(totalPrice),
                        deliveryAddress: deliveryAddress.trim(),
                        status: "pending",
                    })
                    .returning();

                await tx.insert(orderItems).values(
                    items.map(item => ({
                        orderId: newOrder.id,
                        productId: item.productId,
                        farmerId: item.farmerId,
                        productName: item.productName,
                        quantity: item.quantity,
                        price: String(item.price),
                        subtotal: String(
                            Number(item.price) * item.quantity
                        ),
                    }))
                );

                await tx.insert(payments).values({
                    orderId: newOrder.id,
                    paymentMethod: "midtrans_snap",
                    amount: String(totalPrice),
                    snapToken: transaction.token,
                    redirectUrl: transaction.redirect_url,
                    status: "pending",
                });

                await tx
                    .delete(cartItems)
                    .where(
                        and(
                            eq(cartItems.cartId, cart.id),
                            inArray(cartItems.id, selectedCartItemIds)
                        )
                    );

                return newOrder;
            });

            return res.status(201).json({
                success: true,
                message: "Checkout berhasil",
                data: {
                    order: result,
                    payment: {
                        snapToken: transaction.token,
                        redirectUrl: transaction.redirect_url,
                        amount: totalPrice,
                    },
                },
            });

        } catch (error: any) {
            console.error("Checkout error:", error);

            return res.status(500).json({
                success: false,
                message: error.message || "Checkout gagal",
                detail: error.cause?.detail,
                code: error.cause?.code,
                constraint: error.cause?.constraint,
            });
        }
    };


    // ==========================================
    // CHECKOUT DIRECT
    // ==========================================
    checkoutDirect = async (req: Request, res: Response) => {
        try {
            const authReq = req as AuthRequest;
            const userId = authReq.user!.id;

            if (Number(authReq.user?.roleId) !== 3) {
                return res.status(403).json({
                    success: false,
                    message: "Khusus Customer",
                });
            }

            const { productId, quantity, deliveryAddress } = req.body;

            if (
                !Number.isInteger(Number(productId)) ||
                Number(productId) <= 0 ||
                !Number.isInteger(Number(quantity)) ||
                Number(quantity) <= 0
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Produk dan jumlah pembelian tidak valid",
                });
            }

            if (
                typeof deliveryAddress !== "string" ||
                !deliveryAddress.trim()
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Alamat pengiriman wajib diisi",
                });
            }

            const [product] = await db
                .select()
                .from(products)
                .where(
                    and(
                        eq(products.id, Number(productId)),
                        eq(products.status, "published")
                    )
                );

            if (!product) {
                return res.status(404).json({
                    success: false,
                    message: "Produk tidak ditemukan",
                });
            }

            if (Number(quantity) > product.stock) {
                return res.status(400).json({
                    success: false,
                    message: "Stok produk tidak mencukupi",
                });
            }

            const totalPrice = Number(product.price) * Number(quantity);

            if (!Number.isSafeInteger(totalPrice) || totalPrice <= 0) {
                return res.status(400).json({
                    success: false,
                    message: "Total pembayaran tidak valid",
                });
            }

            const [customer] = await db
                .select()
                .from(usersTable)
                .where(eq(usersTable.id, userId));

            if (!customer) {
                return res.status(404).json({
                    success: false,
                    message: "Customer tidak ditemukan",
                });
            }

            const orderCode =
                `TM-${Date.now()}-${randomUUID().slice(0, 8)}`;

            const transactionParams = {
                transaction_details: {
                    order_id: orderCode,
                    gross_amount: totalPrice,
                },
                customer_details: {
                    first_name: customer.username,
                    email: customer.email,
                },
                item_details: [
                    {
                        id: String(product.id),
                        price: Math.round(Number(product.price)),
                        quantity: Number(quantity),
                        name: product.title.substring(0, 50),
                    },
                ],
            };

            const transaction = await snap.createTransaction(transactionParams);

            const result = await db.transaction(async (tx) => {
                const updated = await tx
                    .update(products)
                    .set({
                        stock: sql`${products.stock} - ${Number(quantity)}`,
                        updatedAt: new Date(),
                    })
                    .where(
                        and(
                            eq(products.id, product.id),
                            eq(products.status, "published"),
                            gte(products.stock, Number(quantity))
                        )
                    )
                    .returning({ id: products.id });

                if (updated.length === 0) {
                    throw new Error("Stok produk berubah atau tidak mencukupi");
                }

                const [newOrder] = await tx
                    .insert(orders)
                    .values({
                        userId,
                        orderCode,
                        totalPrice: String(totalPrice),
                        deliveryAddress: deliveryAddress.trim(),
                        status: "pending",
                    })
                    .returning();

                await tx.insert(orderItems).values({
                    orderId: newOrder.id,
                    productId: product.id,
                    farmerId: product.farmerId,
                    productName: product.title,
                    quantity: Number(quantity),
                    price: String(product.price),
                    subtotal: String(totalPrice),
                });

                await tx.insert(payments).values({
                    orderId: newOrder.id,
                    paymentMethod: "midtrans_snap",
                    amount: String(totalPrice),
                    snapToken: transaction.token,
                    redirectUrl: transaction.redirect_url,
                    status: "pending",
                });

                return newOrder;
            });

            return res.status(201).json({
                success: true,
                message: "Checkout berhasil",
                data: {
                    order: result,
                    payment: {
                        snapToken: transaction.token,
                        redirectUrl: transaction.redirect_url,
                        amount: totalPrice,
                    },
                },
            });

        } catch (error: any) {
            console.error("Checkout direct error:", error);

            return res.status(500).json({
                success: false,
                message: error.message || "Checkout gagal",
                detail: error.cause?.detail,
                code: error.cause?.code,
            });
        }
    };


    // ==========================================
    // UPDATE FARMER ORDER STATUS
    updateFarmerOrderStatus = async (req: Request, res: Response) => {
        try {
            const authReq = req as AuthRequest;
            const farmerId = Number(authReq.user?.id);
            const roleId = Number(authReq.user?.roleId);
            const orderId = Number(req.params.id);
            const { status } = req.body;

            if (!farmerId || roleId !== 2) {
                return res.status(403).json({
                    success: false,
                    message: "Akses khusus petani",
                });
            }

            if (!Number.isInteger(orderId) || orderId <= 0) {
                return res.status(400).json({
                    success: false,
                    message: "ID pesanan tidak valid",
                });
            }

            const allowedStatuses = [
                "processing",
                "ready_for_pickup",
                "shipped",
            ];

            if (!allowedStatuses.includes(status)) {
                return res.status(400).json({
                    success: false,
                    message: "Status pesanan tidak valid",
                });
            }

            const result = await db.transaction(async (tx) => {
                // Pastikan pesanan sudah dibayar.
                const [payment] = await tx
                    .select()
                    .from(payments)
                    .where(
                        and(
                            eq(payments.orderId, orderId),
                            eq(payments.status, "success")
                        )
                    )
                    .limit(1);

                if (!payment) {
                    throw new Error("PAYMENT_NOT_SUCCESS");
                }

                // Ambil produk milik petani pada pesanan ini.
                const farmerItems = await tx
                    .select({
                        id: orderItems.id,
                        status: orderItems.status,
                    })
                    .from(orderItems)
                    .where(
                        and(
                            eq(orderItems.orderId, orderId),
                            eq(orderItems.farmerId, farmerId)
                        )
                    );

                if (farmerItems.length === 0) {
                    throw new Error("FARMER_ORDER_NOT_FOUND");
                }

                const validTransitions: Record<string, string[]> = {
                    confirmed: ["processing"],
                    processing: ["ready_for_pickup"],
                    ready_for_pickup: ["shipped"],
                };

                const canUpdate = farmerItems.every((item) =>
                    validTransitions[item.status]?.includes(status)
                );

                if (!canUpdate) {
                    throw new Error("INVALID_STATUS_TRANSITION");
                }

                // Update semua produk milik petani tersebut.
                await tx
                    .update(orderItems)
                    .set({ status })
                    .where(
                        and(
                            eq(orderItems.orderId, orderId),
                            eq(orderItems.farmerId, farmerId)
                        )
                    );

                // Ambil status seluruh produk dalam pesanan.
                const allItems = await tx
                    .select({
                        status: orderItems.status,
                    })
                    .from(orderItems)
                    .where(eq(orderItems.orderId, orderId));

                // Status transaksi mengikuti produk yang progresnya paling rendah.
                const statusOrder = [
                    "confirmed",
                    "processing",
                    "ready_for_pickup",
                    "shipped",
                    "completed",
                ];

                const statuses = allItems.map((item) => item.status);

                const overallStatus = statuses.reduce((lowest, current) => {
                    const lowestIndex = statusOrder.indexOf(lowest);
                    const currentIndex = statusOrder.indexOf(current);

                    if (currentIndex === -1) return lowest;
                    if (lowestIndex === -1) return current;

                    return currentIndex < lowestIndex ? current : lowest;
                }, statuses[0]);

                // Perbarui status utama pesanan.
                await tx
                    .update(orders)
                    .set({ status: overallStatus as any })
                    .where(eq(orders.id, orderId));

                return {
                    status: overallStatus,
                    items: allItems,
                };
            });

            return res.status(200).json({
                success: true,
                message: "Status pesanan berhasil diperbarui",
                data: result,
            });

        } catch (error: any) {
            console.error("Update farmer order status error:", error);

            if (error.message === "PAYMENT_NOT_SUCCESS") {
                return res.status(400).json({
                    success: false,
                    message: "Pesanan belum dibayar",
                });
            }

            if (error.message === "FARMER_ORDER_NOT_FOUND") {
                return res.status(404).json({
                    success: false,
                    message: "Pesanan tidak ditemukan untuk petani ini",
                });
            }

            if (error.message === "INVALID_STATUS_TRANSITION") {
                return res.status(400).json({
                    success: false,
                    message: "Perubahan status pesanan tidak diizinkan",
                });
            }

            return res.status(500).json({
                success: false,
                message: "Gagal memperbarui status pesanan",
            });
        }
    };


    // ==========================================
    // CUSTOMER CONFIRM ORDER COMPLETED
    // ==========================================
    confirmOrderCompleted = async (req: Request, res: Response) => {
        try {
            const authReq = req as AuthRequest;
            const userId = Number(authReq.user?.id);
            const roleId = Number(authReq.user?.roleId);
            const orderId = Number(req.params.id);

            if (!userId || roleId !== 3) {
                return res.status(403).json({
                    success: false,
                    message: "Akses khusus customer",
                });
            }

            if (!Number.isInteger(orderId) || orderId <= 0) {
                return res.status(400).json({
                    success: false,
                    message: "ID pesanan tidak valid",
                });
            }

            const [order] = await db
                .select()
                .from(orders)
                .where(
                    and(
                        eq(orders.id, orderId),
                        eq(orders.userId, userId)
                    )
                )
                .limit(1);

            if (!order) {
                return res.status(404).json({
                    success: false,
                    message: "Pesanan tidak ditemukan",
                });
            }

            const [payment] = await db
                .select()
                .from(payments)
                .where(
                    and(
                        eq(payments.orderId, orderId),
                        eq(payments.status, "success")
                    )
                )
                .limit(1);

            if (!payment) {
                return res.status(400).json({
                    success: false,
                    message: "Pembayaran belum berhasil",
                });
            }

            const items = await db
                .select()
                .from(orderItems)
                .where(eq(orderItems.orderId, orderId));

            if (items.length === 0) {
                return res.status(400).json({
                    success: false,
                    message: "Detail pesanan tidak ditemukan",
                });
            }

            const allReady = items.every((item) =>
                item.status === "shipped"
            );

            if (!allReady) {
                return res.status(400).json({
                    success: false,
                    message: "Pesanan belum bisa diselesaikan karena masih ada produk yang belum dikirim",
                });
            }

            await db.transaction(async (tx) => {
                await tx
                    .update(orderItems)
                    .set({ status: "completed" })
                    .where(eq(orderItems.orderId, orderId));

                await tx
                    .update(orders)
                    .set({ status: "completed" })
                    .where(
                        and(
                            eq(orders.id, orderId),
                            eq(orders.userId, userId)
                        )
                    );
            });

            return res.status(200).json({
                success: true,
                message: "Pesanan berhasil diselesaikan",
            });

        } catch (error: any) {
            console.error("Confirm order completed error:", error);

            return res.status(500).json({
                success: false,
                message: "Gagal menyelesaikan pesanan",
            });
        }
    };

    // ==========================================
    // GET FARMER ORDER DETAIL
    // ==========================================
    getFarmerOrderDetail = async (req: Request, res: Response) => {
        try {
            const authReq = req as AuthRequest;
            const farmerId = authReq.user!.id;
            const orderId = Number(req.params.id);

            if (!Number.isInteger(orderId) || orderId <= 0) {
                return res.status(400).json({
                    success: false,
                    message: "ID pesanan tidak valid",
                });
            }

            const [order] = await db
                .select({
                    id: orders.id,
                    orderCode: orders.orderCode,
                    userId: orders.userId,
                    username: usersTable.username,
                    totalPrice: orders.totalPrice,
                    deliveryAddress: orders.deliveryAddress,
                    status: orders.status,
                    orderDate: orders.orderDate,
                })
                .from(orders)
                .innerJoin(usersTable, eq(orders.userId, usersTable.id))
                .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
                .where(
                    and(
                        eq(orders.id, orderId),
                        eq(orderItems.farmerId, farmerId)
                    )
                )
                .limit(1);

            if (!order) {
                return res.status(404).json({
                    success: false,
                    message: "Pesanan tidak ditemukan",
                });
            }

            const items = await db
                .select({
                    id: orderItems.id,
                    productId: orderItems.productId,
                    productName: orderItems.productName,
                    imageUrl: products.imageUrl,
                    quantity: orderItems.quantity,
                    price: orderItems.price,
                    subtotal: orderItems.subtotal,
                    status: orderItems.status,
                })
                .from(orderItems)
                .leftJoin(products, eq(orderItems.productId, products.id))
                .where(
                    and(
                        eq(orderItems.orderId, orderId),
                        eq(orderItems.farmerId, farmerId)
                    )
                );

            const [payment] = await db
                .select({
                    paymentMethod: payments.paymentMethod,
                    amount: payments.amount,
                    transactionId: payments.transactionId,
                    paymentType: payments.paymentType,
                    status: payments.status,
                    paymentDate: payments.paymentDate,
                    createdAt: payments.createdAt,
                })
                .from(payments)
                .where(eq(payments.orderId, orderId));

            const farmerSubtotal = items.reduce(
                (total, item) => total + Number(item.subtotal),
                0
            );

            return res.status(200).json({
                success: true,
                message: "Berhasil mengambil detail pesanan petani",
                data: {
                    ...order,
                    status: items.length > 0
                        ? items[0].status
                        : order.status,
                    productCount: items.length,
                    farmerSubtotal,
                    items,
                    payment: payment ?? null,
                },
            });

        } catch (error: any) {
            console.error("Get farmer order detail error:", error);

            return res.status(500).json({
                success: false,
                message: "Gagal mengambil detail pesanan",
            });
        }
    };

    cancelOrder = async (req: Request, res: Response) => {
        try {
            const authReq = req as AuthRequest;
            const userId = Number(authReq.user?.id);
            const roleId = Number(authReq.user?.roleId);
            const orderId = Number(req.params.id);

            if (!userId || roleId !== 3) {
                return res.status(403).json({
                    success: false,
                    message: "Akses khusus customer",
                });
            }

            if (!Number.isInteger(orderId) || orderId <= 0) {
                return res.status(400).json({
                    success: false,
                    message: "ID pesanan tidak valid",
                });
            }

            await db.transaction(async (tx) => {
                // Pastikan pesanan milik customer dan masih pending.
                const [order] = await tx
                    .select()
                    .from(orders)
                    .where(
                        and(
                            eq(orders.id, orderId),
                            eq(orders.userId, userId)
                        )
                    )
                    .limit(1);

                if (!order) {
                    throw new Error("ORDER_NOT_FOUND");
                }

                if (order.status !== "pending") {
                    throw new Error("ORDER_NOT_PENDING");
                }

                // Pastikan pembayaran juga masih pending.
                const [payment] = await tx
                    .select()
                    .from(payments)
                    .where(eq(payments.orderId, orderId))
                    .limit(1);

                if (!payment) {
                    throw new Error("PAYMENT_NOT_FOUND");
                }

                if (payment.status !== "pending") {
                    throw new Error("PAYMENT_NOT_PENDING");
                }

                // Update status pesanan secara bersyarat.
                const updatedOrder = await tx
                    .update(orders)
                    .set({ status: "cancelled" })
                    .where(
                        and(
                            eq(orders.id, orderId),
                            eq(orders.userId, userId),
                            eq(orders.status, "pending")
                        )
                    )
                    .returning({ id: orders.id });

                if (updatedOrder.length === 0) {
                    throw new Error("ORDER_NOT_PENDING");
                }

                // Update status pembayaran secara bersyarat.
                const updatedPayment = await tx
                    .update(payments)
                    .set({
                        status: "failed",
                        updatedAt: new Date(),
                    })
                    .where(
                        and(
                            eq(payments.orderId, orderId),
                            eq(payments.status, "pending")
                        )
                    )
                    .returning({ id: payments.id });

                if (updatedPayment.length === 0) {
                    // Lempar error agar perubahan order ikut rollback.
                    throw new Error("PAYMENT_NOT_PENDING");
                }

                // Ambil produk dan jumlah yang dipesan.
                const items = await tx
                    .select({
                        productId: orderItems.productId,
                        quantity: orderItems.quantity,
                    })
                    .from(orderItems)
                    .where(eq(orderItems.orderId, orderId));

                // Kembalikan stok produk.
                for (const item of items) {
                    await tx
                        .update(products)
                        .set({
                            stock: sql`${products.stock} + ${item.quantity}`,
                            updatedAt: new Date(),
                        })
                        .where(eq(products.id, item.productId));
                }

                // Samakan status item agar tidak muncul sebagai pesanan aktif petani.
                await tx
                    .update(orderItems)
                    .set({ status: "cancelled" })
                    .where(eq(orderItems.orderId, orderId));
            });

            return res.status(200).json({
                success: true,
                message: "Pesanan berhasil dibatalkan",
            });

        } catch (error: any) {
            console.error("Cancel unpaid order error:", error);

            if (error.message === "ORDER_NOT_FOUND") {
                return res.status(404).json({
                    success: false,
                    message: "Pesanan tidak ditemukan",
                });
            }

            if (error.message === "ORDER_NOT_PENDING") {
                return res.status(400).json({
                    success: false,
                    message: "Pesanan tidak bisa dibatalkan karena statusnya bukan menunggu pembayaran",
                });
            }

            if (error.message === "PAYMENT_NOT_FOUND") {
                return res.status(404).json({
                    success: false,
                    message: "Data pembayaran tidak ditemukan",
                });
            }

            if (error.message === "PAYMENT_NOT_PENDING") {
                return res.status(400).json({
                    success: false,
                    message: "Pesanan tidak bisa dibatalkan karena pembayaran sudah diproses",
                });
            }

            return res.status(500).json({
                success: false,
                message: "Gagal membatalkan pesanan",
            });
        }
    };

}

export default new OrderController();
