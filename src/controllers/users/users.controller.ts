import { Request, Response } from "express";
import { usersTable } from "../../config/schema";
import { db } from "../../config/db";
import { createUserSchema } from "../../validation/users.validation";
import { inArray, eq, and} from "drizzle-orm";
import bcrypt from "bcryptjs";

export class UserController {

    getUsers = async (req: Request, res: Response) => {
        try {
            const users = await db
                .select({
                    id: usersTable.id,
                    username: usersTable.username,
                    email: usersTable.email,
                    roleId: usersTable.roleId,
                    createdAt: usersTable.createdAt,
                })
                .from(usersTable)
                .where(inArray(usersTable.roleId, [2, 3]));

            return res.status(200).json({
                success: true,
                message: "Users retrieved successfully",
                data: {
                    users,
                },
            });

        } catch (error) {
            console.error(error);

            return res.status(500).json({
                success: false,
                message: "Internal server error",
            });
        }
    };

    createUser = async (req: Request, res: Response) => {
        try {
            const validation = createUserSchema.parse(req.body);
            const { username, email, password } = validation;
            const hashedPassword = await bcrypt.hash(password, 10);

            const [newUser] = await db
                .insert(usersTable)
                .values({
                    username,
                    email,
                    password: hashedPassword,
                    roleId: 3
                })
                .returning();

            return res.status(201).json({
                success: true,
                message: "User created successfully",
                data: newUser
            });

        } catch (error: any) {
            if (error.code === "23505") {
                return res.status(409).json({
                    success: false,
                    message: "Email already exists"
                });
            }

            console.error(error);

            return res.status(500).json({
                success: false,
                message: "Internal server error"
            });
        }
    }

    deleteUser = async (req: Request, res: Response) => {
        try {
            const userId = Number(req.params.id);

            if (!Number.isInteger(userId) || userId <= 0) {
                return res.status(400).json({
                    success: false,
                    message: "ID pengguna tidak valid",
                });
            }

            const [deletedUser] = await db
                .delete(usersTable)
                .where(
                    and(
                        eq(usersTable.id, userId),
                        inArray(usersTable.roleId, [2, 3])
                    )
                )
                .returning({
                    id: usersTable.id,
                });

            if (!deletedUser) {
                return res.status(404).json({
                    success: false,
                    message: "Pengguna tidak ditemukan",
                });
            }

            return res.status(200).json({
                success: true,
                message: "Pengguna berhasil dihapus",
            });

        } catch (error: any) {
            console.error("Delete user error:", error);

            // Pengguna masih memiliki data yang terhubung
            if (error.code === "23503") {
                return res.status(409).json({
                    success: false,
                    message: "Pengguna tidak dapat dihapus karena masih memiliki data terkait seperti pesanan atau produk.",
                });
            }

            return res.status(500).json({
                success: false,
                message: "Internal server error",
            });
        }
    };
}

export default new UserController();