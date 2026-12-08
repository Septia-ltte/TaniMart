
import { Request, Response } from "express";
import { usersTable } from "../../config/schema";
import { db } from "../../config/db";
import { createFarmerSchema } from "../../validation/farmer.validation";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";

export class FarmerController {

    // MENGAMBIL SEMUA DATA PETANI
    getFarmers = async (req: Request, res: Response) => {
        try {
            const farmers = await db
                .select({
                    id: usersTable.id,
                    username: usersTable.username,
                    email: usersTable.email,
                    roleId: usersTable.roleId,
                    createdAt: usersTable.createdAt,
                })
                .from(usersTable)
                .where(eq(usersTable.roleId, 2));

            return res.status(200).json({
                success: true,
                message: "Farmers retrieved successfully",
                data: {
                    farmers,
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

    // MEMBUAT PETANI
    createFarmer = async (req: Request, res: Response) => {
        try {
            const validation = createFarmerSchema.parse(req.body);
            const { username, email, password } = validation;
            const hashedPassword = await bcrypt.hash(password, 10);

            const [newFarmer] = await db
                .insert(usersTable)
                .values({
                    username,
                    email,
                    password: hashedPassword,
                    roleId: 2
                })
                .returning();

            return res.status(201).json({
                success: true,
                message: "Farmer created successfully",
                data: newFarmer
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
}

export default new FarmerController();
