
import { Request, Response } from "express";
import { AuthRequest } from "../../middleware/auth.middleware";
import { db } from "../../config/db";
import {
    orders,
    orderItems,
    payments,
    products,
} from "../../config/schema";
import { eq, and, sql } from "drizzle-orm";
import snap from "../../config/midTrans";

class PaymentController {
    private midtrans = snap as unknown as {
        transaction: {
            notification: (
                notificationJson: Record<string, unknown>
            ) => Promise<{
                order_id: string;
                transaction_status: string;
                fraud_status?: string;
                transaction_id?: string;
                payment_type?: string;
            }>;

            status: (orderId: string) => Promise<Record<string, any>>;
        };
    };


    // ==========================================
    // MELANJUTKAN PEMBAYARAN
    // ==========================================
    continuePayment = async (req: Request, res: Response) => {
        try {
            const authReq = req as AuthRequest;
            const userId = Number(authReq.user?.id);
            const roleId = Number(authReq.user?.roleId);
            const orderCode = String(req.params.orderCode);

            // Validasi customer
            if (!userId || roleId !== 3) {
                return res.status(403).json({
                    success: false,
                    message: "Akses khusus customer",
                });
            }

            // Pastikan pesanan milik customer
            const [order] = await db
                .select()
                .from(orders)
                .where(
                    and(
                        eq(orders.orderCode, orderCode),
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

            // Ambil pembayaran
            const [payment] = await db
                .select()
                .from(payments)
                .where(eq(payments.orderId, order.id))
                .limit(1);

            if (!payment) {
                return res.status(404).json({
                    success: false,
                    message: "Data pembayaran tidak ditemukan",
                });
            }

            // Cek status pembayaran
            if (payment.status === "success") {
                return res.status(400).json({
                    success: false,
                    message: "Pesanan sudah dibayar",
                });
            }

            if (
                payment.status !== "pending" ||
                order.status !== "pending"
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Pesanan tidak dapat melanjutkan pembayaran",
                });
            }

            if (!payment.redirectUrl) {
                return res.status(404).json({
                    success: false,
                    message: "URL pembayaran tidak tersedia",
                });
            }

            // Gunakan URL pembayaran yang sudah tersimpan
            return res.status(200).json({
                success: true,
                message: "Berhasil mengambil URL pembayaran",
                data: {
                    redirectUrl: payment.redirectUrl,
                    orderCode: order.orderCode,
                    amount: payment.amount,
                },
            });

        } catch (error: any) {
            console.error("Continue payment error:", error);

            return res.status(500).json({
                success: false,
                message: "Gagal melanjutkan pembayaran",
            });
        }
    };


    // ==========================================
    // CEK STATUS PEMBAYARAN
    // ==========================================
    checkStatus = async (req: Request, res: Response) => {
        try {
            const authReq = req as AuthRequest;
            const userId = Number(authReq.user?.id);
            const roleId = Number(authReq.user?.roleId);
            const orderCode = String(req.params.orderCode);

            // Validasi customer
            if (!userId || roleId !== 3) {
                return res.status(403).json({
                    success: false,
                    message: "Akses khusus customer",
                });
            }

            // Pastikan pesanan milik customer
            const [order] = await db
                .select()
                .from(orders)
                .where(
                    and(
                        eq(orders.orderCode, orderCode),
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

            // Ambil pembayaran
            const [payment] = await db
                .select()
                .from(payments)
                .where(eq(payments.orderId, order.id))
                .limit(1);

            if (!payment) {
                return res.status(404).json({
                    success: false,
                    message: "Data pembayaran tidak ditemukan",
                });
            }

            // Jika sudah berhasil
            if (payment.status === "success") {
                return res.status(200).json({
                    success: true,
                    message: "Pembayaran sudah berhasil",
                    data: {
                        orderStatus: order.status,
                        paymentStatus: payment.status,
                    },
                });
            }

            // Jika pembayaran sudah gagal atau direfund,
            // tidak perlu menurunkan status atau memproses ulang.
            if (
                payment.status === "failed" ||
                payment.status === "refunded"
            ) {
                return res.status(200).json({
                    success: true,
                    message: "Status pembayaran sudah final",
                    data: {
                        orderStatus: order.status,
                        paymentStatus: payment.status,
                    },
                });
            }

            // Cek status langsung ke Midtrans
            const transaction = await this.midtrans.transaction.status(
                orderCode
            );

            // Validasi transaksi
            if (
                transaction.order_id !== orderCode ||
                Number(transaction.gross_amount) !== Number(payment.amount)
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Data transaksi tidak sesuai",
                });
            }

            const transactionStatus = transaction.transaction_status;
            const fraudStatus = transaction.fraud_status;

            const isSuccessful =
                transactionStatus === "settlement" ||
                (
                    transactionStatus === "capture" &&
                    fraudStatus === "accept"
                );

            let paymentStatus:
                | "pending"
                | "success"
                | "failed"
                | "refunded"
                | null = null;

            let orderStatus:
                | "pending"
                | "confirmed"
                | "cancelled"
                | null = null;

            if (isSuccessful) {
                paymentStatus = "success";
                orderStatus = "confirmed";
            } else if (transactionStatus === "pending") {
                paymentStatus = "pending";
                orderStatus = "pending";
            } else if (
                transactionStatus === "expire" ||
                transactionStatus === "cancel" ||
                transactionStatus === "deny"
            ) {
                paymentStatus = "failed";
                orderStatus = "cancelled";
            } else if (
                transactionStatus === "refund" ||
                transactionStatus === "partial_refund"
            ) {
                paymentStatus = "refunded";
            }

            if (!paymentStatus) {
                return res.status(200).json({
                    success: true,
                    message: "Belum ada perubahan status pembayaran",
                    data: {
                        orderStatus: order.status,
                        paymentStatus: payment.status,
                    },
                });
            }

            // Update database
            await db.transaction(async (tx) => {
                const [currentPayment] = await tx
                    .select()
                    .from(payments)
                    .where(eq(payments.id, payment.id))
                    .limit(1);

                if (!currentPayment) return;

                const isRefund =
                    paymentStatus === "refunded" &&
                    currentPayment.status === "success";

                // Jangan menurunkan status pembayaran yang sudah final
                if (
                    currentPayment.status !== "pending" &&
                    !isRefund
                ) {
                    return;
                }

                const [updatedPayment] = await tx
                    .update(payments)
                    .set({
                        status: paymentStatus,
                        transactionId:
                            transaction.transaction_id ??
                            currentPayment.transactionId,
                        paymentType:
                            transaction.payment_type ??
                            currentPayment.paymentType,
                        ...(isSuccessful
                            ? { paymentDate: new Date() }
                            : {}),
                        updatedAt: new Date(),
                    })
                    .where(
                        and(
                            eq(payments.id, currentPayment.id),
                            eq(payments.status, currentPayment.status)
                        )
                    )
                    .returning({
                        id: payments.id,
                    });

                if (!updatedPayment) return;

                // Update order dan seluruh item
                if (orderStatus) {
                    await tx
                        .update(orders)
                        .set({
                            status: orderStatus,
                            updatedAt: new Date(),
                        })
                        .where(eq(orders.id, order.id));

                    await tx
                        .update(orderItems)
                        .set({
                            status: orderStatus,
                        })
                        .where(eq(orderItems.orderId, order.id));
                }

                // Kembalikan stok jika pembayaran gagal
                if (paymentStatus === "failed") {
                    const details = await tx
                        .select()
                        .from(orderItems)
                        .where(eq(orderItems.orderId, order.id));

                    for (const item of details) {
                        await tx
                            .update(products)
                            .set({
                                stock: sql`${products.stock} + ${item.quantity}`,
                                updatedAt: new Date(),
                            })
                            .where(eq(products.id, item.productId));
                    }
                }
            });

            // Ambil status terbaru
            const [updatedOrder] = await db
                .select({
                    status: orders.status,
                })
                .from(orders)
                .where(eq(orders.id, order.id));

            const [updatedPayment] = await db
                .select({
                    status: payments.status,
                })
                .from(payments)
                .where(eq(payments.id, payment.id));

            return res.status(200).json({
                success: true,
                message: "Status pembayaran berhasil diperiksa",
                data: {
                    orderStatus: updatedOrder.status,
                    paymentStatus: updatedPayment.status,
                },
            });

        } catch (error: any) {
            console.error("Check payment status error:", {
                message: error.message,
                status: error.response?.status,
                data: error.response?.data,
            });

            return res.status(500).json({
                success: false,
                message: "Gagal memeriksa status pembayaran",
            });
        }
    };


    // ==========================================
    // WEBHOOK MIDTRANS
    // ==========================================
    notification = async (req: Request, res: Response) => {
        try {
            const notification =
                await this.midtrans.transaction.notification(req.body);

            const orderCode = notification.order_id;
            const transactionStatus = notification.transaction_status;
            const fraudStatus = notification.fraud_status;

            console.log("Midtrans notification:", {
                orderCode,
                transactionStatus,
                fraudStatus,
            });

            const [order] = await db
                .select()
                .from(orders)
                .where(eq(orders.orderCode, orderCode))
                .limit(1);

            if (!order) {
                return res.status(404).json({
                    success: false,
                    message: "Pesanan tidak ditemukan",
                });
            }

            let paymentStatus:
                | "pending"
                | "success"
                | "failed"
                | "refunded"
                | null = null;

            let orderStatus:
                | "pending"
                | "confirmed"
                | "cancelled"
                | null = null;

            const isSuccessful =
                transactionStatus === "settlement" ||
                (
                    transactionStatus === "capture" &&
                    fraudStatus === "accept"
                );

            if (isSuccessful) {
                paymentStatus = "success";
                orderStatus = "confirmed";
            } else if (transactionStatus === "pending") {
                paymentStatus = "pending";
                orderStatus = "pending";
            } else if (
                transactionStatus === "expire" ||
                transactionStatus === "cancel" ||
                transactionStatus === "deny"
            ) {
                paymentStatus = "failed";
                orderStatus = "cancelled";
            } else if (
                transactionStatus === "refund" ||
                transactionStatus === "partial_refund"
            ) {
                paymentStatus = "refunded";
            }

            if (!paymentStatus) {
                return res.status(200).json({
                    success: true,
                    message: "Status transaksi tidak memerlukan perubahan",
                });
            }

            await db.transaction(async (tx) => {
                const [currentPayment] = await tx
                    .select()
                    .from(payments)
                    .where(eq(payments.orderId, order.id))
                    .limit(1);

                if (!currentPayment) return;

                const isRefund =
                    paymentStatus === "refunded" &&
                    currentPayment.status === "success";

                if (
                    currentPayment.status !== "pending" &&
                    !isRefund
                ) {
                    return;
                }

                const [updatedPayment] = await tx
                    .update(payments)
                    .set({
                        status: paymentStatus!,
                        transactionId:
                            notification.transaction_id ??
                            currentPayment.transactionId,
                        paymentType:
                            notification.payment_type ??
                            currentPayment.paymentType,
                        ...(isSuccessful
                            ? { paymentDate: new Date() }
                            : {}),
                        updatedAt: new Date(),
                    })
                    .where(
                        and(
                            eq(payments.id, currentPayment.id),
                            eq(payments.status, currentPayment.status)
                        )
                    )
                    .returning({
                        id: payments.id,
                    });

                if (!updatedPayment) return;

                if (orderStatus) {
                    await tx
                        .update(orders)
                        .set({
                            status: orderStatus,
                            updatedAt: new Date(),
                        })
                        .where(eq(orders.id, order.id));

                    await tx
                        .update(orderItems)
                        .set({
                            status: orderStatus,
                        })
                        .where(eq(orderItems.orderId, order.id));
                }

                // Kembalikan stok satu kali jika pembayaran gagal
                if (paymentStatus === "failed") {
                    const details = await tx
                        .select()
                        .from(orderItems)
                        .where(eq(orderItems.orderId, order.id));

                    for (const item of details) {
                        await tx
                            .update(products)
                            .set({
                                stock: sql`${products.stock} + ${item.quantity}`,
                                updatedAt: new Date(),
                            })
                            .where(eq(products.id, item.productId));
                    }
                }
            });

            return res.status(200).json({
                success: true,
                message: "Notifikasi pembayaran berhasil diproses",
            });

        } catch (error: any) {
            console.error("Midtrans webhook error:", {
                message: error.message,
                status: error.response?.status,
                data: error.response?.data,
            });

            return res.status(500).json({
                success: false,
                message: "Gagal memproses notifikasi pembayaran",
            });
        }
    };
}

export default new PaymentController();
