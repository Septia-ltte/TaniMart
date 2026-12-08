import "dotenv/config";
import cors from "cors";

import express from "express";
import authRouter from './routes/auth/auth.route';
import postsRouter from './routes/posts/posts.route';
import farmerRouter from './routes/farmer/farmer.route';
import usersRouter from './routes/users/users.route';
import categoriesRouter from './routes/categories/categories.route';
import cartRouter from './routes/cart/cart.route';
import orderRoutes from "./routes/orders/orders.route";
import paymentRoutes from "./routes/payment/payment.route";


const app = express();
const PORT = 5000;

app.use(cors());
app.use(express.json());

app.use('/api/v1/auth', authRouter);
app.use('/api/v1/farmer', farmerRouter);
app.use('/api/v1/users', usersRouter);
app.use('/api/v1/posts', postsRouter);
app.use("/api/v1/categories", categoriesRouter);
app.use("/api/v1/cart", cartRouter);
app.use("/api/v1/orders", orderRoutes);
app.use("/api/v1/payments", paymentRoutes);

app.get("/", (req, res) => {
    res.send("hello ges");
});

if (process.env.VERCEL !== "1") {
    app.listen(PORT, () => {
        console.log(`server running on http://localhost:${PORT}`);
    });
}

export default app;